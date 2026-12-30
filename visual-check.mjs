import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import * as THREE from './dist/vendor/three.module.js';
import { createWorld } from './dist/world.js';
import { createCar } from './dist/car.js';
import { DrivingModel } from './dist/driving.js';
import { AssetManager } from './dist/assets.js';
import { WEATHER_MODES } from './dist/weather.js';
import { sanitizeSettings, DEFAULTS } from './dist/settings.js';

const extraModules = ['textures', 'terrain', 'surface', 'water', 'atmosphere', 'clouds', 'weather', 'postprocess', 'assets', 'regions'];
for (const mod of extraModules) {
  const res = spawnSync(process.execPath, ['--check', `dist/${mod}.js`]);
  assert.equal(res.status, 0, res.stderr.toString());
}

const context = new Proxy(
  {
    measureText: () => ({ width: 220 }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  },
  { get: (target, key) => target[key] || (() => {}) }
);
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => context }) };

const scene = new THREE.Scene();
const world = createWorld(scene);
const car = createCar('#c5e85b', world.textures);
assert.ok(car.userData.updateEffects && car.userData.getHeadlightWorld && car.userData.attachBlenderModel, 'Car FX/GLB helpers missing');
assert.ok(world.textures.curtainGlass && world.textures.roofTile && world.textures.tireTread && world.textures.sand, 'PBR surface textures missing');

// Phase 1 Blender GLB + offline Draco decoder + MIME checks.
const am = new AssetManager();
assert.ok(typeof am.loadGLB === 'function' && typeof am.loadLOD === 'function' && typeof am.disposeAll === 'function');
for (const vendorFile of [
  'dist/vendor/loaders/GLTFLoader.js',
  'dist/vendor/loaders/DRACOLoader.js',
  'dist/vendor/utils/BufferGeometryUtils.js',
  'dist/vendor/draco/gltf/draco_decoder.js',
  'dist/vendor/draco/gltf/draco_decoder.wasm',
  'dist/vendor/draco/gltf/draco_wasm_wrapper.js',
]) await access(vendorFile);

for (const vid of ['velora_gt', 'kurama_rs', 'kaiser_s8', 'alpin_x7', 'monza_spider']) {
  for (const lod of ['lod0', 'lod1', 'lod2']) {
    const buf = await readFile(`dist/assets/models/vehicles/${vid}_${lod}.glb`);
    assert.equal(buf.subarray(0, 4).toString('utf8'), 'glTF', `${vid}_${lod}.glb invalid header`);
  }
}

const worldAssetIds = [
  'jp_neon_tower', 'jp_street_shop', 'ch_chalet', 'it_villa_ochre', 'it_villa_coral',
  'de_euro_block', 'us_diner_stop', 'tree_sakura', 'tree_alpine_spruce', 'tree_cypress',
  'tree_olive', 'mojave_boulder', 'mojave_cactus', 'autobahn_gantry', 'tunnel_portal',
  'boat_riviera', 'it_harbour_pier', 'roadside_sign',
];
for (const wid of worldAssetIds) {
  for (const lod of ['lod0', 'lod1']) {
    const buf = await readFile(`dist/assets/models/world/${wid}_${lod}.glb`);
    assert.equal(buf.subarray(0, 4).toString('utf8'), 'glTF', `${wid}_${lod}.glb invalid header`);
  }
}

const serveSrc = await readFile('serve.mjs', 'utf8');
for (const mime of ['.glb', '.gltf', '.wasm', '.ktx2', '.webp', '.png']) {
  assert.ok(serveSrc.includes(mime), `serve.mjs missing MIME type ${mime}`);
}

// 512m chunking & culling check.
assert.ok(world.chunks && world.chunks.length > 8, '512m spatial chunks must exist');
world.updateChunks(new THREE.Vector3(-494, 0, 0), 'medium', false);
const visMedium = world.chunks.filter(c => c.group.visible).length;
assert.ok(visMedium > 0 && visMedium < world.chunks.length, `Medium culling must hide distant chunks (${visMedium}/${world.chunks.length})`);

// Spatial collider query + 3D minY/maxY overpass pass-through & slope/jump physics check.
const nearCols = world.queryColliders(-375, 400, 40);
assert.ok(nearCols.length > 0 && nearCols.length < world.colliders.length, 'Spatial collider query must narrow checks');

const overpassWorld = {
  isRoad: () => true,
  heightAt: x => (x > 20 ? (x - 20) * 0.15 : 0),
  colliders: [{ x: 12, z: 0, halfX: 2, halfZ: 20, minY: 4.5, maxY: 7.5 }],
  bounds: { minX: -1e4, maxX: 1e4, minZ: -1e4, maxZ: 1e4 },
};
const passCar = new DrivingModel({ x: 0, z: 0, heading: Math.PI / 2 });
for (let i = 0; i < 240; i++) passCar.update(1 / 120, { throttle: 1 }, { maxSpeed: 320 }, overpassWorld);
assert.ok(passCar.x > 16, `Car should drive cleanly under elevated overpass collider (x=${passCar.x})`);
assert.ok(passCar.slope > 0.05, 'Slope must update on inclined terrain');

const jumpCar = new DrivingModel({ x: 0, y: 3.5, z: 0, heading: 0 });
for (let i = 0; i < 200; i++) jumpCar.update(1 / 120, {}, { maxSpeed: 320 }, { isRoad: () => true, colliders: [], heightAt: () => 0 });
assert.ok(jumpCar.grounded && Math.abs(jumpCar.y) < 0.05 && jumpCar.wheelCompression.every(w => Number.isFinite(w)), 'Jump landing must stabilize onto ground');

// Erosion terrain: flat on roads/districts, elevated mountains & headland hills off-road.
assert.ok(world.terrain.sampleTerrainHeight(-494, 0) <= 0, 'Spawn road must remain flat');
assert.ok(world.terrain.sampleTerrainHeight(2020, 200) <= 0, 'Runway must remain flat');
assert.ok(world.terrain.sampleTerrainHeight(-1100, 0) < -1, 'Azure Sea basin must have underwater depth');
assert.ok(world.terrain.sampleTerrainHeight(3100, 0) > 150, 'Eastern coastal mountains must rise along the horizon');
assert.ok(world.terrain.sampleTerrainHeight(1750, 1550) > 1, 'NE coastal highland must have sculpted hills');

// Off-road/sand surface deformation stamps real rut depth (R) and displaced berms (G).
world.surfaceSystem.recenter(1750, 1550);
world.surfaceSystem.stampWheel(1750, 1550, 0, 0.5, 1.0, 1.0);
const surfaceBytes = world.surfaceSystem.texture.image.data;
let maxRut = 0, maxBerm = 0;
for (let i = 0; i < surfaceBytes.length; i += 4) {
  if (surfaceBytes[i] > maxRut) maxRut = surfaceBytes[i];
  if (surfaceBytes[i + 1] > maxBerm) maxBerm = surfaceBytes[i + 1];
}
assert.ok(maxRut > 120 && maxBerm > 60, `Surface deformation must write rut (${maxRut}) and berm (${maxBerm})`);

// All 4 coastal weather modes converge cleanly with finite lighting & fog.
for (const mode of WEATHER_MODES) {
  world.setWeather(mode);
  const st = world.update(0.5, 10, new THREE.Vector3(1750, 0, 1550));
  assert.ok(Number.isFinite(st.fogDensity) && Number.isFinite(st.sunIntensity) && Number.isFinite(st.mistDensity));
}
assert.deepEqual(WEATHER_MODES, ['golden', 'fog', 'dusk', 'dynamic']);

// Phase 3 checks: 5-region reachability, tunnel continuity, Shuto 2-level overpass, Alpine snow & UI upgrades.
assert.equal(world.extraLandmarks.length, 5, 'All 5 international region landmarks must exist');
for (const place of world.extraLandmarks) {
  assert.ok(world.isRoad(place.arrival.x, place.arrival.z), `${place.id} arrival must sit on drivable road`);
  assert.equal(world.getRegionAt(place.arrival.x, place.arrival.z).id, place.region, `${place.id} region mismatch`);
}
for (const tun of world.tunnels) {
  const mx = (tun.ax + tun.bx) * 0.5, mz = (tun.az + tun.bz) * 0.5;
  const hMid = world.heightAt(mx, mz, tun.ay);
  const expectedMid = (tun.ay + tun.by) * 0.5;
  assert.ok(Math.abs(hMid - expectedMid) < 0.25, `${tun.id} tunnel floor mismatch (${hMid} vs ${expectedMid})`);
}
assert.ok(world.heightAt(450, 3550, 0.1) < 1.0, 'Shuto lower street must stay at ground level');
assert.ok(world.heightAt(450, 3550, 10.5) > 9.5, 'Shuto elevated deck must carry cars at +11m');
assert.equal(world.surfaceAt(4400, 3800).surface, 'snow', 'Swiss alpine slope must detect snow surface');
assert.equal(world.surfaceAt(1200, -1800).surface, 'sand', 'Mojave desert offroad must detect sand surface');

const htmlSrc = await readFile('dist/index.html', 'utf8');
for (const uiToken of ['id="landscape-gate"', 'id="landscape-btn"', 'id="rpm-arc"', 'id="boost-arc"', 'id="car-switcher"', 'id="vehicle-select"', 'id="region-banner"']) {
  assert.ok(htmlSrc.includes(uiToken), `index.html missing Phase 3 UI element ${uiToken}`);
}

const bad = sanitizeSettings({ weather: 'lava', headlights: 'laser', touchMode: 'telepathy', vehicle: 'ufo', ao: 'yes' });
assert.equal(bad.weather, DEFAULTS.weather);
assert.equal(bad.headlights, DEFAULTS.headlights);
assert.equal(bad.touchMode, DEFAULTS.touchMode);
assert.equal(bad.vehicle, DEFAULTS.vehicle);
assert.equal(bad.ao, DEFAULTS.ao);

console.log(JSON.stringify({
  visualChecks: 'passed',
  extraModules: extraModules.length,
  worldGLBs: worldAssetIds.length * 2,
  chunksTotal: world.chunks.length,
  chunksVisibleMediumCoast: visMedium,
  easternPeakM: Math.round(world.terrain.sampleTerrainHeight(3100, 0)),
  swissPeakM: Math.round(world.terrain.sampleTerrainHeight(4350, 3600)),
  lakeDepthM: Number(world.terrain.sampleTerrainHeight(-1100, 0).toFixed(2)),
  rutMax: maxRut,
  bermMax: maxBerm,
}));
