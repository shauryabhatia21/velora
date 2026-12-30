import * as THREE from './vendor/three.module.js';

// Five connected international biomes across a 7.4 km x 10.0 km continuous world.
// Coordinates preserve the original USA Coast/Crown/Airport hub (-650..2200, -1100..2300).

export const REGIONS = Object.freeze({
  usa: {
    id: 'usa',
    name: 'UNITED STATES',
    subtitle: 'California Coast · Downtown · Mojave Desert',
    accent: '#d2f06b',
    fogTint: 0xdec7a6,
    skyHorizon: 0xf0c99a,
  },
  italy: {
    id: 'italy',
    name: 'ITALY',
    subtitle: 'Riviera Corniche · Portofino Harbour · Vineyards',
    accent: '#f0b66b',
    fogTint: 0xe6cdb2,
    skyHorizon: 0xf5d4a6,
  },
  germany: {
    id: 'germany',
    name: 'GERMANY',
    subtitle: 'Autobahn A9 · Euro Business Quarter · Black Forest',
    accent: '#78d2f0',
    fogTint: 0xcfd7dc,
    skyHorizon: 0xd9e4eb,
  },
  switzerland: {
    id: 'switzerland',
    name: 'SWITZERLAND',
    subtitle: 'Sustenna Alpine Pass · Glacier Lake · Snow Peaks',
    accent: '#bce8ff',
    fogTint: 0xd4e2ed,
    skyHorizon: 0xe4eff8,
  },
  japan: {
    id: 'japan',
    name: 'JAPAN',
    subtitle: 'Neo-Tokyo Neon Bay · Shuto Expressway · Hakone Touge',
    accent: '#ff66b2',
    fogTint: 0xc5bcd8,
    skyHorizon: 0xe8b5d8,
  },
});

export function getRegionAt(x, z) {
  if (x >= 2250 && z >= 2100) return REGIONS.switzerland;
  if (x >= 2250 && z < 2100) return REGIONS.germany;
  if (z >= 2320) return REGIONS.japan;
  if (z < -850 && x < 480) return REGIONS.italy;
  return REGIONS.usa;
}

export const EXPANSION_ROADS = [
  {
    name: 'Mojave Desert Highway',
    region: 'usa',
    width: 28,
    points: [
      { x: 300, z: -740, y: 0.07 },
      { x: 800, z: -1450, y: 0.07 },
      { x: 1450, z: -2250, y: 0.07 },
      { x: 1850, z: -3050, y: 0.07 },
      { x: 2700, z: -3100, y: 0.07 },
    ],
  },
  {
    name: 'Desert Coast Link',
    region: 'usa',
    width: 26,
    points: [
      { x: 1450, z: -2250, y: 0.07 },
      { x: 500, z: -2450, y: 0.07 },
      { x: -440, z: -2450, y: 0.07 },
    ],
  },
  {
    name: 'Amalfi Coastal Corniche',
    region: 'italy',
    width: 24,
    points: [
      { x: -500, z: -740, y: 0.07 },
      { x: -460, z: -1350, y: 0.07 },
      { x: -440, z: -1620, y: 0.07 },
      { x: -440, z: -1850, y: 9.5, elevated: true },
      { x: -440, z: -2100, y: 0.07 },
      { x: -440, z: -2450, y: 0.07 },
      { x: -420, z: -3100, y: 0.07 },
      { x: 180, z: -3150, y: 0.07 },
      { x: 850, z: -3100, y: 0.07 },
      { x: 1850, z: -3050, y: 0.07 },
    ],
  },
  {
    name: 'Piazza di Portofino',
    region: 'italy',
    width: 22,
    points: [
      { x: -440, z: -2700, y: 0.07 },
      { x: -120, z: -2700, y: 0.07 },
      { x: -120, z: -2450, y: 0.07 },
    ],
  },
  {
    name: 'Southern Interstate Link',
    region: 'usa',
    width: 28,
    points: [
      { x: 650, z: -550, y: 0.07 },
      { x: 650, z: -980, y: 0.07 },
      { x: 1600, z: -1040, y: 0.07 },
      { x: 2500, z: -1060, y: 0.07 },
      { x: 3450, z: -1080, y: 0.07 },
    ],
  },
  {
    name: 'Northern Alpine Link',
    region: 'germany',
    width: 28,
    points: [
      { x: 1350, z: 1450, y: 0.07 },
      { x: 1350, z: 1950, y: 0.07 },
      { x: 2550, z: 1950, y: 0.07 },
      { x: 3550, z: 1950, y: 0.07 },
    ],
  },
  {
    name: 'A9 Autobahn Corridor',
    region: 'germany',
    width: 36,
    points: [
      { x: 2700, z: -3100, y: 0.07 },
      { x: 3450, z: -2450, y: 0.07 },
      { x: 3450, z: -1080, y: 0.07 },
      { x: 3680, z: -150, y: 0.07 },
      { x: 3720, z: 820, y: 0.07 },
      { x: 3550, z: 1950, y: 0.07 },
    ],
  },
  {
    name: 'Euro City Ring',
    region: 'germany',
    width: 26,
    points: [
      { x: 3720, z: 820, y: 0.07 },
      { x: 4450, z: 820, y: 0.07 },
      { x: 4450, z: -200, y: 0.07 },
      { x: 3680, z: -150, y: 0.07 },
    ],
  },
  {
    name: 'Sustenna Alpine Pass',
    region: 'switzerland',
    width: 26,
    points: [
      { x: 3550, z: 1950, y: 0.07 },
      { x: 3600, z: 2320, y: 0.07 },
      { x: 3650, z: 2650, y: 9.0, elevated: true },
      { x: 3750, z: 3050, y: 12.0 },
      { x: 3950, z: 3380, y: 13.0 },
      { x: 4080, z: 3920, y: 22.0 },
      { x: 4350, z: 4420, y: 34.0 },
      { x: 3550, z: 4580, y: 24.0 },
      { x: 2550, z: 4250, y: 12.0 },
      { x: 2050, z: 4050, y: 16.0 },
    ],
  },
  {
    name: 'Tokyo Bay Rainbow Bridge',
    region: 'japan',
    width: 28,
    points: [
      { x: 1350, z: 1950, y: 0.07 },
      { x: 1350, z: 2260, y: 0.07 },
      { x: 450, z: 2260, y: 0.07 },
      { x: 450, z: 2650, y: 15.0, elevated: true },
      { x: 450, z: 3020, y: 0.07 },
      { x: 450, z: 3700, y: 0.07 },
    ],
  },
  {
    name: 'Neo-Tokyo Neon Avenue',
    region: 'japan',
    width: 26,
    points: [
      { x: -300, z: 3250, y: 0.07 },
      { x: 450, z: 3250, y: 0.07 },
      { x: 1150, z: 3250, y: 0.07 },
      { x: 1150, z: 3980, y: 0.07 },
      { x: 450, z: 3980, y: 0.07 },
      { x: -300, z: 3980, y: 0.07 },
      { x: -300, z: 3250, y: 0.07 },
    ],
  },
  {
    name: 'Shuto C1 Elevated Expressway',
    region: 'japan',
    width: 22,
    elevated: true,
    points: [
      { x: -300, z: 3700, y: 0.07 },
      { x: -80, z: 3700, y: 11.0 },
      { x: 150, z: 3550, y: 11.0 },
      { x: 820, z: 3550, y: 11.0 },
      { x: 950, z: 3980, y: 11.0 },
      { x: 950, z: 4300, y: 0.07 },
    ],
  },
  {
    name: 'Hakone Touge Pass',
    region: 'japan',
    width: 24,
    points: [
      { x: 1150, z: 3980, y: 0.07 },
      { x: 1320, z: 4240, y: 7.5 },
      { x: 1450, z: 4450, y: 14.0 },
      { x: 1750, z: 4850, y: 28.0 },
      { x: 2120, z: 4550, y: 24.0 },
      { x: 2050, z: 4050, y: 16.0 },
    ],
  },
];

export const TUNNELS = [
  {
    id: 'sustenna-tunnel',
    name: 'Sustenna Alpine Tunnel',
    ax: 3950, az: 3380, ay: 13.0,
    bx: 4080, bz: 3920, by: 22.0,
    halfW: 15.0,
    height: 8.6,
  },
  {
    id: 'hakone-tunnel',
    name: 'Hakone Chuo Tunnel',
    ax: 1320, az: 4240, ay: 7.5,
    bx: 1450, bz: 4450, by: 14.0,
    halfW: 14.0,
    height: 8.4,
  },
];

export const WATER_POOLS = [
  { id: 'riviera-cove', minX: -660, maxX: -340, minZ: -2140, maxZ: -1580 },
  { id: 'tokyo-bay', minX: -660, maxX: 1950, minZ: 2300, maxZ: 2980 },
  { id: 'swiss-lake', minX: 3060, maxX: 4080, minZ: 2300, maxZ: 3020 },
];

export const EXPANSION_LANDMARKS = [
  { id: 'mojave', region: 'usa', name: 'Mojave Route Stop', kind: 'USA Desert', x: 1450, z: -2250, arrival: { x: 1450, z: -2250, heading: Math.PI }, description: 'Red sandstone mesas, desert highway & Route roadside diner.' },
  { id: 'portofino', region: 'italy', name: 'Portofino Riviera', kind: 'Italy Coast', x: -300, z: -2550, arrival: { x: -440, z: -2450, heading: Math.PI }, description: 'Pastel cliffside villas, cobblestone piazza, cypresses & yachts.' },
  { id: 'autobahn', region: 'germany', name: 'Autobahn A9 Plaza', kind: 'Germany', x: 3720, z: 820, arrival: { x: 3720, z: 820, heading: 0 }, description: 'Six-lane unlimited German Autobahn, overhead gantries & Euro quarter.' },
  { id: 'sustenna', region: 'switzerland', name: 'Sustenna Alpine Summit', kind: 'Switzerland', x: 4350, z: 4420, arrival: { x: 4350, z: 4420, heading: -1.4 }, description: 'Snow-capped Swiss Alpine peaks, mountain tunnel, chalets & glacial lake.' },
  { id: 'shibuya', region: 'japan', name: 'Neo-Tokyo Shibuya', kind: 'Japan', x: 450, z: 3600, arrival: { x: 450, z: 3250, heading: 0 }, description: 'Neon skyscrapers, Shuto C1 elevated expressway, Sakura park & Hakone Touge.' },
];

export function evaluateTunnelFloor(x, z) {
  for (let i = 0; i < TUNNELS.length; i++) {
    const t = TUNNELS[i];
    const dx = t.bx - t.ax, dz = t.bz - t.az;
    const len2 = dx * dx + dz * dz;
    const u = ((x - t.ax) * dx + (z - t.az) * dz) / len2;
    if (u < 0 || u > 1) continue;
    const px = t.ax + dx * u, pz = t.az + dz * u;
    const dist = Math.hypot(x - px, z - pz);
    if (dist <= t.halfW + 1.0) {
      const st = u * u * (3 - 2 * u);
      const floorY = t.ay + (t.by - t.ay) * st;
      return { inTunnel: true, floorY, roofY: floorY + t.height };
    }
  }
  return null;
}

const _splineSegments = EXPANSION_ROADS.flatMap(road => {
  const out = [];
  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1], b = road.points[i];
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    if (len < 0.01) continue;
    const ay = a.y ?? 0.07, by = b.y ?? 0.07;
    out.push({
      road,
      a, b, dx, dz, len, ay, by,
      isSloped: Math.abs(ay - by) > 0.1 || ay > 0.5 || by > 0.5 || !!road.elevated,
      halfW: road.width * 0.5,
      minX: Math.min(a.x, b.x) - road.width,
      maxX: Math.max(a.x, b.x) + road.width,
      minZ: Math.min(a.z, b.z) - road.width,
      maxZ: Math.max(a.z, b.z) + road.width,
    });
  }
  return out;
});

/**
 * Sample road deck height for elevated highways, bridges, viaducts, and mountain passes.
 * For two-level overpasses (Shuto C1), uses currentY to separate lower street from +11m deck.
 */
export function sampleSplineRoadElevation(x, z, currentY = 0) {
  let bestY = null;
  for (let i = 0; i < _splineSegments.length; i++) {
    const s = _splineSegments[i];
    if (!s.isSloped) continue;
    if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
    const t = Math.max(0, Math.min(1, ((x - s.a.x) * s.dx + (z - s.a.z) * s.dz) / (s.len * s.len)));
    const dist = Math.hypot(x - s.a.x - s.dx * t, z - s.a.z - s.dz * t);
    if (dist > s.halfW + 1.5) continue;
    const smoothT = t * t * (3 - 2 * t);
    const deckY = s.ay + (s.by - s.ay) * smoothT;
    if (s.road.elevated && deckY > 4.5 && currentY < deckY - 3.6) continue;
    if (bestY === null || deckY > bestY) bestY = deckY;
  }
  return bestY;
}

export function buildInternationalRegions(scene, textures, terrain, roadDistance, chunkMap, colliders, materials) {
  const group = new THREE.Group();
  group.name = 'VELORA • International Five-Region Expansion';
  scene.add(group);

  const CHUNK_SIZE = 512;
  const localBatches = new Map();
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 12);
  const dummy = new THREE.Object3D();

  const getChunk = (cx, cz) => {
    const k = `${cx}:${cz}`;
    let c = chunkMap.get(k);
    if (!c) {
      const cg = new THREE.Group(); cg.name = `WorldChunk_${cx}_${cz}`; scene.add(cg);
      const dg = new THREE.Group(); cg.add(dg);
      c = { cx, cz, centerX: (cx + 0.5) * CHUNK_SIZE, centerZ: (cz + 0.5) * CHUNK_SIZE, group: cg, detailGroup: dg };
      chunkMap.set(k, c);
    }
    return c;
  };

  const addInst = (geom, mat, x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, color = null, rx = 0, rz = 0, isDetail = false) => {
    const cx = Math.floor(x / CHUNK_SIZE), cz = Math.floor(z / CHUNK_SIZE);
    const key = `${cx}:${cz}:${isDetail ? 1 : 0}:${geom.uuid}:${mat.uuid}`;
    if (!localBatches.has(key)) localBatches.set(key, { cx, cz, isDetail, geom, mat, items: [] });
    dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz); dummy.scale.set(sx, sy, sz); dummy.updateMatrix();
    localBatches.get(key).items.push({ matrix: dummy.matrix.clone(), color });
  };

  // Regional neon & Euro signage emissive materials
  const neonPink = new THREE.MeshStandardMaterial({ color: 0xff52aa, emissive: 0xff2b93, emissiveIntensity: 2.2, roughness: 0.25 });
  const neonCyan = new THREE.MeshStandardMaterial({ color: 0x55ebff, emissive: 0x22d9ff, emissiveIntensity: 2.2, roughness: 0.25 });
  const tunnelStone = new THREE.MeshStandardMaterial({ color: 0x4b5156, normalMap: textures.rock.normalMap, roughnessMap: textures.rock.roughnessMap, roughness: 0.94 });
  const jerseyMat = new THREE.MeshStandardMaterial({ color: 0xc2c5bf, roughness: 0.9 });
  const roadAsphalt = new THREE.MeshStandardMaterial({ map: textures.asphalt.map, normalMap: textures.asphalt.normalMap, roughnessMap: textures.asphalt.roughnessMap, normalScale: new THREE.Vector2(0.36, 0.36), color: 0xbcbeba, roughness: 0.94 });
  const roadShoulderMat = new THREE.MeshStandardMaterial({ map: textures.sand.map, normalMap: textures.rock.normalMap, roughnessMap: textures.rock.roughnessMap, normalScale: new THREE.Vector2(0.3, 0.3), color: 0x9b9280, roughness: 0.96 });
  const curbStoneMat = new THREE.MeshStandardMaterial({ map: textures.stone.map, normalMap: textures.stone.normalMap, roughnessMap: textures.stone.roughnessMap, color: 0xd4ccbc, roughness: 0.90 });
  const guardrailMat = new THREE.MeshStandardMaterial({ color: 0x89949b, metalness: 0.72, roughness: 0.38 });
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x1e2428, roughness: 0.7 });
  const poleDarkMat = materials.dark;

  let seed = 88317;
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
  const range = (a, b) => a + rand() * (b - a);

  // 1. Build continuous 3D road ribbons (with smooth Y slopes, viaduct decks, Shuto elevated structure, lane markings)
  function build3DRoadRibbon(road, width, yOffset, mat) {
    const stepLen = 14;
    const pts = [];
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1], b = road.points[i];
      const segL = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.max(1, Math.ceil(segL / stepLen));
      const ay = a.y ?? 0.07, by = b.y ?? 0.07;
      for (let k = (i === 1 ? 0 : 1); k <= steps; k++) {
        const t = k / steps;
        const st = t * t * (3 - 2 * t);
        pts.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: ay + (by - ay) * st });
      }
    }
    const pos = [], uv = [], idx = [];
    let dist = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
      if (i) dist += Math.hypot(p.x - prev.x, p.z - prev.z);
      let ax = p.x - prev.x, az = p.z - prev.z, bx = next.x - p.x, bz = next.z - p.z;
      if (i === 0) { ax = bx; az = bz; } if (i === pts.length - 1) { bx = ax; bz = az; }
      const al = Math.hypot(ax, az) || 1, bl = Math.hypot(bx, bz) || 1;
      ax /= al; az /= al; bx /= bl; bz /= bl;
      let nx = -(az + bz), nz = ax + bx, nl = Math.hypot(nx, nz) || 1;
      nx /= nl; nz /= nl;
      const miter = Math.min(1.4, 1 / Math.max(0.5, nx * -az + nz * ax));
      for (const side of [-1, 1]) {
        pos.push(p.x + nx * side * width * 0.5 * miter, p.y + yOffset, p.z + nz * side * width * 0.5 * miter);
        uv.push(side === -1 ? 0 : width / 12, dist / 12);
      }
      if (i) {
        const k = i * 2;
        idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  for (const road of EXPANSION_ROADS) {
    if (!road.elevated) build3DRoadRibbon(road, road.width + 6.5, -0.025, roadShoulderMat);
    build3DRoadRibbon(road, road.width, 0.0, roadAsphalt);
    const isUrban = road.name === 'Neo-Tokyo Neon Avenue' || road.name === 'Piazza di Portofino' || road.name === 'Euro City Ring';
    const isAutobahn = road.name === 'A9 Autobahn Corridor';
    const isMountain = road.name === 'Hakone Touge Pass' || road.name === 'Sustenna Alpine Pass' || road.name === 'Amalfi Coastal Corniche';

    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1], b = road.points[i];
      const segL = Math.hypot(b.x - a.x, b.z - a.z);
      const dx = b.x - a.x, dz = b.z - a.z;
      const angle = Math.atan2(dx, dz);
      const nx = -dz / segL, nz = dx / segL;
      const ay = a.y ?? 0.07, by = b.y ?? 0.07;
      const spanOverWater = WATER_POOLS.some(wp => {
        const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5;
        return mx > wp.minX && mx < wp.maxX && mz > wp.minZ && mz < wp.maxZ;
      });
      const isActualBridge = !!road.elevated || !!a.elevated || !!b.elevated || spanOverWater;

      for (let d = 10; d < segL - 6; d += 14) {
        const t = d / segL;
        const st = t * t * (3 - 2 * t);
        const y = ay + (by - ay) * st;
        const px = a.x + dx * t, pz = a.z + dz * t;

        // Crisp center markings + outer white edge lines (+ Autobahn 6-lane dividers & center guardrail)
        addInst(boxGeo, road.region === 'germany' ? materials.white : materials.yellow, px, y + 0.03, pz, 0.22, 0.02, 5.4, angle, null, 0, 0, true);
        for (const side of [-1, 1]) {
          addInst(boxGeo, materials.line, px + nx * side * (road.width * 0.46), y + 0.028, pz + nz * side * (road.width * 0.46), 0.16, 0.02, 13.8, angle, null, 0, 0, true);
        }
        if (isAutobahn && d > 26 && d < segL - 26) {
          for (const laneX of [-6.4, 6.4]) {
            addInst(boxGeo, materials.line, px + nx * laneX, y + 0.028, pz + nz * laneX, 0.16, 0.02, 5.2, angle, null, 0, 0, true);
          }
          for (const side of [-1, 1]) {
            const gx = px + nx * side * (road.width * 0.5 + 1.0), gz = pz + nz * side * (road.width * 0.5 + 1.0);
            if (roadDistance(gx, gz) > 0.6) {
              addInst(boxGeo, guardrailMat, gx, y + 0.52, gz, 0.18, 0.34, 13.9, angle, null, 0, 0, true);
              addInst(boxGeo, materials.dark, gx, y + 0.34, gz, 0.14, 0.68, 0.14, angle, null, 0, 0, true);
            }
          }
        } else if (isUrban && d > 22 && d < segL - 22) {
          for (const side of [-1, 1]) {
            const sx = px + nx * side * (road.width * 0.5 + 2.3), sz = pz + nz * side * (road.width * 0.5 + 2.3);
            if (roadDistance(sx, sz) > 0.8) {
              addInst(boxGeo, curbStoneMat, sx, y + 0.13, sz, 4.4, 0.26, 14.0, angle);
            }
          }
        } else if (isMountain && !isActualBridge && !evaluateTunnelFloor(px, pz) && d > 28 && d < segL - 28) {
          for (const side of [-1, 1]) {
            const gx = px + nx * side * (road.width * 0.5 + 0.85), gz = pz + nz * side * (road.width * 0.5 + 0.85);
            if (roadDistance(gx, gz) > 0.5) {
              addInst(boxGeo, guardrailMat, gx, y + 0.48, gz, 0.16, 0.28, 13.8, angle, null, 0, 0, true);
              addInst(boxGeo, materials.dark, gx, y + 0.28, gz, 0.12, 0.56, 0.12, angle, null, 0, 0, true);
            }
          }
        }

        if (isActualBridge && y > 2.2) {
          addInst(boxGeo, materials.concrete, px, y - 0.65, pz, road.width + 1.2, 1.25, 14.3, angle);
          for (const side of [-1, 1]) {
            addInst(boxGeo, guardrailMat, px + nx * side * (road.width * 0.5 + 0.4), y + 0.52, pz + nz * side * (road.width * 0.5 + 0.4), 0.32, 0.96, 14.2, angle);
          }
          if (Math.floor(d / 14) % 4 === 0) {
            if (road.name === 'Shuto C1 Elevated Expressway') {
              for (const sgn of [-1, 1]) {
                const colX = px + nx * sgn * (road.width * 0.45);
                const colZ = pz + nz * sgn * (road.width * 0.45);
                const pierBase = Math.max(-2, terrain.sampleTerrainHeight(colX, colZ) - 0.5);
                const h = y - pierBase;
                if (h > 3) addInst(cylGeo, materials.concrete, colX, pierBase + h * 0.5, colZ, 0.9, h, 0.9);
              }
            } else if (roadDistance(px, pz) < road.width) {
              const pierBase = Math.max(-4, terrain.sampleTerrainHeight(px, pz) - 0.5);
              const h = y - pierBase;
              if (h > 3) addInst(cylGeo, materials.concrete, px, pierBase + h * 0.5, pz, 1.6, h, 1.6);
            }
          }
        }

        // Streetlights, Japanese overhead utility wires & Mojave desert power poles
        if ((road.region === 'japan' || road.region === 'germany' || road.region === 'italy') && Math.floor(d / 14) % 4 === 0) {
          const lx = px + nx * (road.width * 0.5 + 2.2), lz = pz + nz * (road.width * 0.5 + 2.2);
          if (roadDistance(lx, lz) > 1.5) {
            addInst(cylGeo, poleDarkMat, lx, y + 4.4, lz, 0.14, 8.8, 0.14);
            addInst(boxGeo, poleDarkMat, lx - nx * 0.9, y + 8.7, lz - nz * 0.9, 1.8, 0.14, 0.22, angle);
            addInst(boxGeo, materials.warmLight, lx - nx * 1.4, y + 8.58, lz - nz * 1.4, 1.2, 0.12, 0.38, angle, null, 0, 0, true);
          }
        }
        if (road.name === 'Neo-Tokyo Neon Avenue' && Math.floor(d / 14) % 3 === 0) {
          const ux = px - nx * (road.width * 0.5 + 3.2), uz = pz - nz * (road.width * 0.5 + 3.2);
          if (roadDistance(ux, uz) > 1.8) {
            addInst(cylGeo, poleDarkMat, ux, y + 5.2, uz, 0.16, 10.4, 0.16);
            addInst(boxGeo, poleDarkMat, ux + nx * 1.1, y + 9.2, uz + nz * 1.1, 2.6, 0.12, 0.12, angle);
            addInst(boxGeo, wireMat, ux + nx * 1.4, y + 9.0, uz + nz * 1.4, 0.05, 0.05, 42.0, angle, null, 0, 0, true);
          }
        }
        if (road.name === 'Mojave Desert Highway' && Math.floor(d / 14) % 5 === 0) {
          const ux = px + nx * (road.width * 0.5 + 8.5), uz = pz + nz * (road.width * 0.5 + 8.5);
          if (roadDistance(ux, uz) > 4) {
            addInst(cylGeo, materials.bark, ux, y + 4.8, uz, 0.18, 9.6, 0.18);
            addInst(boxGeo, materials.bark, ux, y + 9.1, uz, 2.8, 0.16, 0.16, angle);
            addInst(boxGeo, wireMat, ux + nx * 1.0, y + 8.95, uz + nz * 1.0, 0.05, 0.05, 70.0, angle, null, 0, 0, true);
          }
        }
      }
    }
  }

  // 2. Mountain Tunnels (3D stone vaults, sodium lighting strips, safe side-wall colliders)
  for (const t of TUNNELS) {
    const dx = t.bx - t.ax, dz = t.bz - t.az;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const pitch = -Math.atan2(t.by - t.ay, len);
    const nx = -dz / len, nz = dx / len;
    const slices = Math.ceil(len / 12);
    for (let i = 0; i < slices; i++) {
      const u = (i + 0.5) / slices;
      const st = u * u * (3 - 2 * u);
      const cx = t.ax + dx * u, cz = t.az + dz * u, cy = t.ay + (t.by - t.ay) * st;
      // Overhead rock ceiling slab & ceiling sodium lights
      addInst(boxGeo, tunnelStone, cx, cy + t.height + 1.2, cz, t.halfW * 2 + 4, 2.6, 12.6, angle, null, pitch, 0);
      addInst(boxGeo, materials.warmLight, cx, cy + t.height - 0.18, cz, 4.2, 0.22, 4.8, angle, null, pitch, 0, true);
      for (const side of [-1, 1]) {
        const wx = cx + nx * side * (t.halfW + 1.4), wz = cz + nz * side * (t.halfW + 1.4);
        addInst(boxGeo, tunnelStone, wx, cy + t.height * 0.5, wz, 2.8, t.height + 1.5, 12.6, angle, null, pitch, 0);
        // Side wall colliders keep center roadway clear for driving and checks.mjs
        colliders.push({ x: wx, z: wz, halfX: 1.5, halfZ: 6.2, minY: cy - 1, maxY: cy + t.height + 2 });
      }
    }
  }

  // 3. Collect Blender GLB placement queues (with min-corner terrain sampling so zero hillside buildings float!)
  const glbPlacements = [];
  const queueGLB = (id, x, z, scale = 1, ry = 0, radiusCheck = 10, fixedY = null, checkRoad = true, footprint = 0) => {
    if (checkRoad && roadDistance(x, z) < radiusCheck) return false;
    let y = fixedY;
    if (y === null) {
      y = terrain.sampleTerrainHeight(x, z);
      if (footprint > 0) {
        y = Math.min(
          y,
          terrain.sampleTerrainHeight(x - footprint, z - footprint),
          terrain.sampleTerrainHeight(x + footprint, z - footprint),
          terrain.sampleTerrainHeight(x - footprint, z + footprint),
          terrain.sampleTerrainHeight(x + footprint, z + footprint)
        );
      }
      y = Math.max(-0.2, y);
    }
    glbPlacements.push({ id, x, y, z, scale, ry });
    return true;
  };
  const safeCollider = (x, z, halfX, halfZ) => {
    if (roadDistance(x, z) > Math.max(halfX, halfZ) + 2.8) {
      colliders.push({ x, z, halfX, halfZ });
    }
  };

  // --- JAPAN Placements (Dense Neo-Tokyo Skyscrapers, Konbini Arcade Streets, Sakura Groves, Shibuya Lights) ---
  for (let gx = -220; gx <= 1080; gx += 85) {
    for (let gz = 3110; gz <= 4140; gz += 95) {
      if (roadDistance(gx, gz) < 20) continue;
      if (gx > 375 && gx < 525 && gz > 3380 && gz < 3720) continue;
      if (queueGLB('jp_neon_tower', gx, gz, range(0.88, 1.38), ((Math.floor(gx + gz)) % 4) * Math.PI * 0.5, 20, null, true, 12)) {
        safeCollider(gx, gz, 12, 12);
      }
    }
  }
  for (let gz = 3080; gz <= 3950; gz += 38) {
    for (const sx of [419, 481]) {
      if (queueGLB('jp_street_shop', sx, gz, range(0.95, 1.12), sx < 450 ? Math.PI / 2 : -Math.PI / 2, 12, null, true, 6)) {
        safeCollider(sx, gz, 6.5, 8);
      }
    }
  }
  for (const gx of [-180, -60, 120, 260, 620, 780, 960]) {
    for (const sz of [3218, 3282, 3948, 4012]) {
      queueGLB('jp_street_shop', gx, sz, 1.0, sz > 3500 ? 0 : Math.PI, 12, null, true, 6);
    }
  }
  // Shibuya overhead light truss & Sakura avenue groves
  addInst(boxGeo, neonPink, 450, 12.5, 3440, 26, 2.4, 0.5, 0, null, 0, 0, true);
  addInst(boxGeo, neonCyan, 450, 9.5, 3440, 20, 1.8, 0.5, 0, null, 0, 0, true);
  for (let i = 0; i < 165; i++) {
    const sx = range(-450, 1850), sz = range(3040, 4980);
    queueGLB('tree_sakura', sx, sz, range(0.85, 1.5), rand() * Math.PI * 2, 14);
  }

  // --- SWITZERLAND Placements (Grounded Alpine Chalets, Dense Snow Spruce Forests on Ridges & Glacier Lake) ---
  for (const [cx, cz] of [[3710, 3020], [3810, 3140], [3680, 3160], [3840, 2980], [4260, 4340], [4390, 4495], [4290, 4470], [3620, 4510], [2850, 4190]]) {
    for (let k = -1; k <= 1; k++) {
      const px = cx + k * 34 + range(-6, 6), pz = cz + range(-22, 22);
      if (queueGLB('ch_chalet', px, pz, range(0.95, 1.25), rand() * Math.PI * 2, 18, null, true, 7)) {
        safeCollider(px, pz, 7.5, 6.5);
      }
    }
  }
  for (let i = 0; i < 290; i++) {
    const sx = i < 90 ? range(4100, 4680) : range(2350, 5100);
    const sz = i < 90 ? range(4180, 4720) : range(2150, 5100);
    if (sx > 3020 && sx < 4100 && sz > 2280 && sz < 3040) continue;
    // Skip ultra-steep rock cliff faces so spruce trunks never overhang sheer walls
    const hC = terrain.sampleTerrainHeight(sx, sz);
    const slopeEst = Math.abs(terrain.sampleTerrainHeight(sx + 5, sz) - hC) + Math.abs(terrain.sampleTerrainHeight(sx, sz + 5) - hC);
    if (slopeEst > 5.5) continue;
    queueGLB('tree_alpine_spruce', sx, sz, range(0.95, 1.95), rand() * Math.PI * 2, 16, null, true, 1.8);
  }

  // --- GERMANY Placements (Grounded Euro Urban Quarter, Autobahn Gantries, Black Forest Spruce Ridge) ---
  for (const [gx, gz] of [[3980, 220], [4180, 220], [4120, 560], [4280, 980], [3980, 1020], [3560, 620], [3820, 740], [3820, 900], [4620, 140], [4620, 560]]) {
    if (queueGLB('de_euro_block', gx, gz, range(0.95, 1.25), ((gx + gz) % 2) * Math.PI * 0.5, 22, null, true, 16)) {
      safeCollider(gx, gz, 16, 11);
    }
  }
  // Dense Black Forest conifers covering the German ridge hills visible beside Autobahn A9!
  for (let i = 0; i < 240; i++) {
    const fx = i < 120 ? range(2550, 3550) : range(3350, 4950);
    const fz = i < 120 ? range(-750, 1400) : range(-2300, 1750);
    queueGLB('tree_alpine_spruce', fx, fz, range(0.9, 1.75), rand() * Math.PI * 2, 18);
  }
  const a9 = EXPANSION_ROADS.find(r => r.name === 'A9 Autobahn Corridor');
  for (let i = 1; i < a9.points.length; i++) {
    const a = a9.points[i - 1], b = a9.points[i];
    const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5;
    const ang = Math.atan2(b.x - a.x, b.z - a.z);
    queueGLB('autobahn_gantry', mx, mz, 1.0, ang, 0, 0.05, false);
    queueGLB('roadside_sign', a.x + 21, a.z + 40, 1.2, ang, 0, terrain.sampleTerrainHeight(a.x + 21, a.z + 40), false);
  }
  for (const [fx, fz, rot] of [[3765, 340, Math.PI * 0.5], [1408, -2310, Math.PI * 0.5]]) {
    if (queueGLB('us_diner_stop', fx, fz, 1.15, rot, 16, null, true, 12)) {
      safeCollider(fx, fz, 11, 9);
    }
  }

  // --- ITALY Placements (Portofino Townhouses, Cobblestone Piazza, Harbour Pier, Olive & Cypress Groves) ---
  addInst(boxGeo, curbStoneMat, -280, -0.02, -2580, 240, 0.14, 190);  // Portofino terraced courtyard pad cleanly east of corniche roadway
  queueGLB('it_harbour_pier', -520, -2560, 1.0, 0.0, 0, 0.1, false);
  queueGLB('it_harbour_pier', -520, -2420, 1.0, 0.0, 0, 0.1, false);
  for (let pz = -2980; pz <= -2180; pz += 42) {
    for (const px of [-382, -245, -172]) {
      const kind = ((Math.floor(pz / 42) + (px > -300 ? 1 : 0)) % 2 === 0) ? 'it_villa_ochre' : 'it_villa_coral';
      if (queueGLB(kind, px, pz, range(0.95, 1.22), px < -250 ? Math.PI * 0.5 : -Math.PI * 0.5, 15, null, true, 7)) {
        safeCollider(px, pz, 7.5, 7.5);
      }
    }
  }
  for (let i = 0; i < 180; i++) {
    const cx = range(-475, 440), cz = range(-3350, -950);
    if (cx < -320 && cz > -2150 && cz < -1550) continue;
    queueGLB(i % 2 === 0 ? 'tree_cypress' : 'tree_olive', cx, cz, range(0.9, 1.55), rand() * Math.PI * 2, 14);
  }
  for (const [bx, bz, yaw] of [[-580, -2520, 0.3], [-610, -2640, -0.25], [-555, -2460, 0.12], [-640, -1820, 0.5], [3400, 2680, 0.8], [3250, 2550, -0.4], [120, 2620, 0.2], [750, 2580, -0.3]]) {
    queueGLB('boat_riviera', bx, bz, 1.15, yaw, 0, -0.04, false);
  }

  // --- MOJAVE DESERT Mesa Rocks, Saguaro Cacti & Tunnel Portals ---
  for (let i = 0; i < 190; i++) {
    const rx = i < 40 ? range(1300, 1780) : range(480, 2650);
    const rz = i < 40 ? range(-2950, -2150) : range(-3450, -950);
    queueGLB('mojave_boulder', rx, rz, range(1.1, 3.0), rand() * Math.PI * 2, 18, null, true, 3);
  }
  for (let i = 0; i < 230; i++) {
    const rx = i < 50 ? range(1340, 1820) : range(520, 2650);
    const rz = i < 50 ? range(-2900, -2150) : range(-3420, -980);
    queueGLB('mojave_cactus', rx, rz, range(0.9, 1.65), rand() * Math.PI * 2, 14);
  }
  for (const t of TUNNELS) {
    const ang = Math.atan2(t.bx - t.ax, t.bz - t.az);
    queueGLB('tunnel_portal', t.ax, t.az, 1.0, ang, 0, t.ay, false);
    queueGLB('tunnel_portal', t.bx, t.bz, 1.0, ang + Math.PI, 0, t.by, false);
  }

  // Flush synchronous architectural/road detail batches into 512m chunk registry
  for (const { cx, cz, isDetail, geom, mat, items } of localBatches.values()) {
    const inst = new THREE.InstancedMesh(geom, mat, items.length);
    for (let i = 0; i < items.length; i++) {
      inst.setMatrixAt(i, items[i].matrix);
      if (items[i].color !== null) inst.setColorAt(i, new THREE.Color(items[i].color));
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.castShadow = !isDetail && mat !== roadAsphalt;
    inst.receiveShadow = true;
    inst.computeBoundingSphere();
    if (isDetail) inst.layers.set(1);
    const chunk = getChunk(cx, cz);
    (isDetail ? chunk.detailGroup : chunk.group).add(inst);
  }

  // Asynchronous Blender GLB instanced streaming into 512m spatial chunks (zero blocking at boot!)
  let streamed = false;
  async function streamAssets(assetManager, quality = 'high') {
    if (streamed || !assetManager || typeof fetch !== 'function') return;
    streamed = true;
    const byId = new Map();
    for (const p of glbPlacements) {
      if (!byId.has(p.id)) byId.set(p.id, []);
      byId.get(p.id).push(p);
    }
    const lodTag = quality === 'low' || quality === 'medium' ? 'lod1' : 'lod0';

    // Load regional GLBs concurrently in bounded priority waves
    const ids = [...byId.keys()];
    await Promise.all(ids.map(async id => {
      try {
        const gltf = await assetManager.loadGLB(`./assets/models/world/${id}_${lodTag}.glb`);
        const placements = byId.get(id);
        // Group placements by 512m chunk first, then emit one InstancedMesh per sub-mesh per chunk
        const chunkBuckets = new Map();
        for (const item of placements) {
          const cx = Math.floor(item.x / CHUNK_SIZE), cz = Math.floor(item.z / CHUNK_SIZE);
          const ck = `${cx}:${cz}`;
          if (!chunkBuckets.has(ck)) chunkBuckets.set(ck, { cx, cz, list: [] });
          chunkBuckets.get(ck).list.push(item);
        }
        const enhanceMat = mat => {
          if (!mat || mat.userData._pbrEnhanced) return mat;
          mat.userData._pbrEnhanced = true;
          const n = mat.name || '';
          if (n.includes('W_Stone') || n.includes('W_Concrete')) {
            mat.normalMap = textures.stone.normalMap;
            mat.roughnessMap = textures.stone.roughnessMap;
            if (n.includes('W_Stone')) { mat.map = textures.stone.map; mat.color.setHex(0xdfd4c2); }
          } else if (n.includes('W_OchreWall') || n.includes('W_CoralWall')) {
            mat.normalMap = textures.plaster.normalMap;
            mat.roughnessMap = textures.plaster.roughnessMap;
          } else if (n.includes('W_Terracotta')) {
            mat.normalMap = textures.roofTile.normalMap;
            mat.roughnessMap = textures.roofTile.roughnessMap;
          } else if (n.includes('W_Timber')) {
            mat.map = textures.wood.map;
            mat.normalMap = textures.wood.normalMap;
            mat.roughnessMap = textures.wood.roughnessMap;
            mat.color.setHex(0xd2b394);
          } else if (n.includes('W_CurtainGlass')) {
            mat.map = textures.curtainGlass.map;
            mat.normalMap = textures.curtainGlass.normalMap;
            mat.roughnessMap = textures.curtainGlass.roughnessMap;
            mat.emissiveMap = textures.curtainGlass.emissiveMap;
            mat.color.setHex(0xc8dadf);
            mat.emissive = new THREE.Color(0xffd79a);
            mat.emissiveIntensity = 0.25;
          } else if (n.includes('W_SnowCap')) {
            mat.normalMap = textures.alpineSnow.normalMap;
            mat.roughnessMap = textures.alpineSnow.roughnessMap;
          } else if (n.includes('W_Sandstone')) {
            mat.normalMap = textures.rock.normalMap;
            mat.roughnessMap = textures.rock.roughnessMap;
          } else if (n.includes('W_DeepLeaf') || n.includes('W_OliveLeaf') || n.includes('W_Sakura')) {
            mat.roughnessMap = textures.foliage.roughnessMap;
          }
          mat.needsUpdate = true;
          return mat;
        };
        const protoParts = [];
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse(obj => {
          if (obj.isMesh && obj.geometry && obj.material) {
            protoParts.push({ geometry: obj.geometry, material: enhanceMat(obj.material), localMatrix: obj.matrixWorld.clone() });
          }
        });
        const instMat4 = new THREE.Matrix4();
        const itemMat4 = new THREE.Matrix4();
        const itemQuat = new THREE.Quaternion();
        const itemPos = new THREE.Vector3();
        const itemScale = new THREE.Vector3();
        const euler = new THREE.Euler();

        for (const { cx, cz, list } of chunkBuckets.values()) {
          const chunk = getChunk(cx, cz);
          for (const part of protoParts) {
            const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
            for (let i = 0; i < list.length; i++) {
              const p = list[i];
              euler.set(0, p.ry, 0);
              itemQuat.setFromEuler(euler);
              itemPos.set(p.x, p.y, p.z);
              itemScale.setScalar(p.scale);
              itemMat4.compose(itemPos, itemQuat, itemScale);
              instMat4.multiplyMatrices(itemMat4, part.localMatrix);
              inst.setMatrixAt(i, instMat4);
            }
            inst.instanceMatrix.needsUpdate = true;
            inst.castShadow = quality !== 'low' && part.geometry.attributes.position.count < 800;
            inst.receiveShadow = true;
            inst.computeBoundingSphere();
            const isSmall = id.startsWith('tree_') || id === 'boat_riviera' || id === 'mojave_boulder';
            if (isSmall && quality === 'low') inst.layers.set(1);
            chunk.group.add(inst);
          }
        }
      } catch (err) {
        console.warn(`Region GLB stream skipped for ${id}:`, err);
      }
    }));
  }

  return {
    group,
    glbPlacementCount: glbPlacements.length,
    streamAssets,
  };
}
