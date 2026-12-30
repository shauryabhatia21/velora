import * as THREE from './vendor/three.module.js';
import { TUNNELS, WATER_POOLS, evaluateTunnelFloor, sampleSplineRoadElevation } from './regions.js';

// Analytical gradient-warped erosion noise + multi-biome international terrain system.
// Preserves flat elevation under all existing roads, districts, airport, and canal while adding
// USA Mojave mesas, Italian Riviera cliffs, German hills, Swiss Alpine peaks & Japanese Touge.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

function hash2(ix, iz) {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noiseGrad(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const du = 6 * fx * (1 - fx);
  const dv = 6 * fz * (1 - fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  const k0 = a;
  const k1 = b - a;
  const k2 = c - a;
  const k3 = a - b - c + d;

  return [
    k0 + k1 * u + k2 * v + k3 * u * v,
    (k1 + k3 * v) * du,
    (k2 + k3 * u) * dv,
  ];
}

// Gradient-attenuated ridged erosion FBM: carves dendritic gullies and natural coastal ridges.
export function erosionNoise(x, z, octaves = 5) {
  let value = 0;
  let amp = 0.55;
  let freq = 1;
  let gx = 0;
  let gz = 0;
  let norm = 0;

  for (let i = 0; i < octaves; i++) {
    const rx = (x * 0.8 - z * 0.6) * freq;
    const rz = (x * 0.6 + z * 0.8) * freq;
    const [n, dnx, dnz] = noiseGrad(rx, rz);
    const ridge = 1 - Math.abs(n * 2 - 1);
    const shaped = ridge * ridge;
    gx += dnx * amp;
    gz += dnz * amp;
    const erosionFactor = 1 / (1 + 2.4 * (gx * gx + gz * gz));
    value += shaped * amp * erosionFactor;
    norm += amp;
    amp *= 0.48;
    freq *= 2.08;
  }
  return value / norm;
}

function boxDist(x, z, minX, maxX, minZ, maxZ) {
  const dx = Math.max(minX - x, 0, x - maxX);
  const dz = Math.max(minZ - z, 0, z - maxZ);
  if (dx > 0 || dz > 0) return Math.hypot(dx, dz);
  return -Math.min(x - minX, maxX - x, z - minZ, maxZ - z);
}

function segDist(x, z, s) {
  const t = clamp(((x - s.a.x) * s.dx + (z - s.a.z) * s.dz) / (s.length * s.length), 0, 1);
  return Math.hypot(x - s.a.x - s.dx * t, z - s.a.z - s.dz * t);
}

export function createTerrainSystem(roads, segments, surfaceSystem) {
  const BOUNDS = { minX: -1800, maxX: 6400, minZ: -4000, maxZ: 6200 };
  const SPAN_X = BOUNDS.maxX - BOUNDS.minX;
  const SPAN_Z = BOUNDS.maxZ - BOUNDS.minZ;

  const flatBoxes = [
    [-555, 805, -835, 985],     // Coastal & Crown Downtown + Garden
    [-130, 1385, 1425, 2235],   // Galleria, Skyline & Old Town
    [875, 1315, -630, 1180],    // Elevated Metro loop
    [1420, 2130, -780, 950],    // Velora International Airport
    [-656, -528, -1080, 1080],  // Ocean beach & boardwalk
    [-656, 650, 1080, 1300],    // Sapphire Bay canal
    [-250, -50, 1365, 1475],    // Bridge north visitor promenade
    [3490, 4610, -340, 960],    // Germany: Euro City Ring urban deck
    [-430, 1270, 3110, 4120],   // Japan: Neo-Tokyo city plateau
    [-520, 60, -2860, -2340],   // Italy: Portofino piazza & harbour
    [1320, 1580, -2380, -2120], // USA: Mojave Route 66 Plaza
  ];

  // Exclude over-water elevated bridges and deep mountain tunnel bores so basins & mountain ridges stay authentic.
  const segBounds = [];
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (s.road.elevated || (s.a.elevated && s.b.elevated)) continue;
    const midX = (s.a.x + s.b.x) * 0.5;
    const midZ = (s.a.z + s.b.z) * 0.5;
    if (evaluateTunnelFloor(midX, midZ)) continue;
    const overPool = WATER_POOLS.some(p => midX > p.minX + 18 && midX < p.maxX - 18 && midZ > p.minZ + 18 && midZ < p.maxZ - 18);
    if (overPool) continue;
    const pad = s.road.width * 0.5 + 14;
    segBounds.push({
      s,
      minX: Math.min(s.a.x, s.b.x) - pad,
      maxX: Math.max(s.a.x, s.b.x) + pad,
      minZ: Math.min(s.a.z, s.b.z) - pad,
      maxZ: Math.max(s.a.z, s.b.z) + pad,
    });
  }

  function flatClearance(x, z) {
    let minD = Infinity;
    for (let i = 0; i < flatBoxes.length; i++) {
      const b = flatBoxes[i];
      const d = boxDist(x, z, b[0], b[1], b[2], b[3]);
      if (d < minD) minD = d;
      if (minD <= -8) return minD;
    }
    for (let i = 0; i < segBounds.length; i++) {
      const sb = segBounds[i];
      if (x < sb.minX || x > sb.maxX || z < sb.minZ || z > sb.maxZ) continue;
      const d = segDist(x, z, sb.s) - (sb.s.road.width * 0.5 + 14);
      if (d < minD) minD = d;
    }
    return minD;
  }

  // Rolling drivable coastal hills inside open off-road valleys.
  function rollingHillsMask(x, z) {
    const nePlateau = smoothstep(-30, 40, -boxDist(x, z, 1390, 2240, 970, 2240));
    const nwMeadow = smoothstep(-30, 40, -boxDist(x, z, -600, 140, 1495, 2240));
    const southFoothills = smoothstep(-20, 40, -boxDist(x, z, -460, 1360, -1085, -835));
    return Math.max(nePlateau, nwMeadow, southFoothills);
  }

  function tunnelOverburdenHeight(x, z) {
    let extra = 0;
    for (let i = 0; i < TUNNELS.length; i++) {
      const t = TUNNELS[i];
      const dx = t.bx - t.ax, dz = t.bz - t.az;
      const len2 = dx * dx + dz * dz;
      const u = ((x - t.ax) * dx + (z - t.az) * dz) / len2;
      if (u <= 0.03 || u >= 0.97) continue;
      const px = t.ax + dx * u, pz = t.az + dz * u;
      const perp = Math.hypot(x - px, z - pz);
      const roof = t.ay + (t.by - t.ay) * u + t.height;
      const arch = Math.sin(clamp((u - 0.03) / 0.94, 0, 1) * Math.PI);
      const hump = roof + (14 + arch * (i === 0 ? 74 : 46)) * smoothstep(115, 6, perp);
      if (perp < 115 && hump > extra) extra = hump;
    }
    return extra;
  }

  function sampleTerrainHeight(x, z) {
    // Azure Sea, Sapphire Bay canal, Italian Riviera cove, Tokyo Bay, and Swiss Glacier Lake underwater basins.
    const seaBand = x < -650;
    const canalBand = x >= -655 && x <= 650 && z > 1086 && z < 1294;
    if (seaBand || canalBand) {
      const shoreEast = Math.max(0, -650 - x);
      const canalShore = canalBand ? Math.min(z - 1086, 1294 - z, 650 - x) : 0;
      const d = Math.max(seaBand ? shoreEast : 0, canalShore);
      const bed = erosionNoise(x * 0.0025 + 7.1, z * 0.0025 - 3.4, 3);
      return -smoothstep(0, 120, d) * (8.5 + bed * 6.5) - 0.12;
    }

    for (let i = 0; i < WATER_POOLS.length; i++) {
      const wp = WATER_POOLS[i];
      if (x >= wp.minX && x <= wp.maxX && z >= wp.minZ && z <= wp.maxZ) {
        const edgeX = i === 0 ? (-340 - x) : Math.min(x - wp.minX, wp.maxX - x);
        const edgeZ = Math.min(z - wp.minZ, wp.maxZ - z);
        const shore = Math.max(0, Math.min(edgeX, edgeZ));
        const bed = erosionNoise(x * 0.0025 + 4.3, z * 0.0025 + 1.9, 3);
        return -smoothstep(0, 48, shore) * (7.5 + bed * 5.0) - 0.14;
      }
    }

    const inTun = evaluateTunnelFloor(x, z);
    const overTun = tunnelOverburdenHeight(x, z);
    const d = flatClearance(x, z);
    const splineDeckY = inTun ? null : sampleSplineRoadElevation(x, z, 0);
    const isSlopedPass = splineDeckY !== null && splineDeckY > 0.5 && !(x >= -400 && x <= 1100 && z >= 3400 && z <= 4350);

    if (d <= 0 && !inTun && overTun <= 0.1) {
      return isSlopedPass ? splineDeckY - 0.14 : -0.03;
    }

    // Lighthouse headland smoothly preserves the northern cliff perch at (-650, 1540).
    const lighthouseD = Math.hypot(x + 570, z - 1580);
    const headland = smoothstep(320, 90, lighthouseD) * 41.5;

    const macro = erosionNoise(x * 0.00058 + 1.4, z * 0.00058 + 2.7, 5);
    const detail = erosionNoise(x * 0.0021 - 4.2, z * 0.0021 + 5.1, 3);

    // Core valley hills around original USA hub + expansion biomes.
    const inCore = x > -660 && x < 2350 && z > -1080 && z < 2300;
    const coreEastRidge = inCore ? smoothstep(2180, 2550, x) * 28 : 0;

    // 1. Switzerland Alpine snow mountains (east & south-east, up to ~410m peaks around Swiss Lake & Sustenna Pass)
    const inSwiss = smoothstep(2350, 3100, x) * smoothstep(2100, 2850, z);
    const swissPeaks = inSwiss * (58 + macro * 295 + detail * 65);

    // 2. Japan Hakone volcanic mountains south of Neo-Tokyo Bay
    const inHakone = smoothstep(-500, 400, x) * (1 - smoothstep(2350, 3000, x)) * smoothstep(3920, 4550, z);
    const hakonePeaks = inHakone * (32 + macro * 135 + detail * 35);

    // 3. Germany: Harz / Black Forest border ridge separating USA from Euro A9 corridor, plus rolling eastern woods
    const inGermany = smoothstep(2350, 3050, x) * (1 - smoothstep(1850, 2400, z)) * smoothstep(-2700, -1400, z);
    const borderRidge = smoothstep(2450, 2950, x) * (1 - smoothstep(3320, 3600, x)) * smoothstep(-850, -350, z) * (1 - smoothstep(1150, 1750, z));
    const germanHills = inGermany * (14 + macro * 68 + detail * 16) + borderRidge * (155 + macro * 155 + detail * 35);

    // 4. USA Mojave Desert layered sandstone mesas south-east
    const inMojave = smoothstep(550, 1200, x) * smoothstep(-1050, -1650, z) * (1 - smoothstep(2750, 3450, x));
    const mesaRaw = clamp((macro - 0.34) * 2.6, 0, 1);
    const mesaPlateau = Math.floor(mesaRaw * 3.0) / 3.0 + smoothstep(0.15, 0.85, (mesaRaw * 3.0) % 1) / 3.0;
    const mojaveMesas = inMojave * (14 + mesaPlateau * 82 + detail * 10);

    // 5. Italy Amalfi limestone cliffs overlooking Riviera Cove
    const inItaly = (1 - smoothstep(450, 950, x)) * smoothstep(-950, -1550, z);
    const italyCliffs = inItaly * (18 + macro * 110 + detail * 24) * smoothstep(-490, -200, x);

    const rallyHills = inCore ? rollingHillsMask(x, z) * (2.5 + detail * 15.5 + Math.sin(x * 0.011) * Math.cos(z * 0.011) * 2.0) : 0;
    const ramp = smoothstep(0, 115, Math.max(0, d));
    const hill = inCore ? smoothstep(10, 260, Math.max(0, d)) * (12 + macro * 42 + detail * 12) : 0;

    let h = -0.03 + ramp * Math.max(headland, coreEastRidge, swissPeaks, hakonePeaks, germanHills, mojaveMesas, italyCliffs, hill, rallyHills);
    if (isSlopedPass && splineDeckY !== null) {
      const roadBed = splineDeckY - 0.14;
      const shoulderBlend = smoothstep(22, 0, Math.max(0, d));
      h = h * (1 - shoulderBlend) + roadBed * shoulderBlend;
    }
    if (overTun > 0.1) h = Math.max(h, overTun);
    return h;
  }

  function sampleSurfaceInfo(x, z) {
    const h = sampleTerrainHeight(x, z);
    const d = flatClearance(x, z);
    const sand = (x < -545 && x > -658 && z > -1080 && z < 1080) ||
                 (x > 550 && x < 2800 && z < -1180)
      ? 1 : 0;
    return { height: h, sand, flatDist: d };
  }

  const MAP_SIZE = 512;
  const H_MIN = -25;
  const H_MAX = 650;
  const mapData = new Uint8Array(MAP_SIZE * MAP_SIZE * 4);
  for (let py = 0; py < MAP_SIZE; py++) {
    const z = BOUNDS.minZ + (py / (MAP_SIZE - 1)) * SPAN_Z;
    for (let px = 0; px < MAP_SIZE; px++) {
      const x = BOUNDS.minX + (px / (MAP_SIZE - 1)) * SPAN_X;
      const info = sampleSurfaceInfo(x, z);
      const normH = clamp((info.height - H_MIN) / (H_MAX - H_MIN), 0, 1);
      const h16 = Math.round(normH * 65535);
      const idx = (py * MAP_SIZE + px) * 4;
      mapData[idx] = (h16 >> 8) & 255;
      mapData[idx + 1] = h16 & 255;
      mapData[idx + 2] = Math.round(info.sand * 255);
      mapData[idx + 3] = Math.round(smoothstep(-4, 24, info.flatDist) * 255);
    }
  }

  const heightTexture = new THREE.DataTexture(mapData, MAP_SIZE, MAP_SIZE, THREE.RGBAFormat);
  heightTexture.minFilter = THREE.LinearFilter;
  heightTexture.magFilter = THREE.LinearFilter;
  heightTexture.wrapS = THREE.ClampToEdgeWrapping;
  heightTexture.wrapT = THREE.ClampToEdgeWrapping;
  heightTexture.needsUpdate = true;

  const terrainUniforms = {
    uHeightMap: { value: heightTexture },
    uBoundsMin: { value: new THREE.Vector2(BOUNDS.minX, BOUNDS.minZ) },
    uBoundsInvSpan: { value: new THREE.Vector2(1 / SPAN_X, 1 / SPAN_Z) },
    uHeightRange: { value: new THREE.Vector2(H_MIN, H_MAX - H_MIN) },
    uMistWetness: { value: 0.0 },
    uTime: { value: 0 },
    uTrackMap: { value: surfaceSystem.texture },
    uTrackOrigin: { value: surfaceSystem.origin },
    uTrackInvSize: { value: 1 / surfaceSystem.worldSize },
    uTrackTexel: { value: 1 / surfaceSystem.resolution },
  };

  function createTerrainMaterial(textures, isNearPatch) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.0,
    });
    mat.userData.isNearPatch = isNearPatch;
    mat.onBeforeCompile = (shader) => {
      const snowSet = textures.alpineSnow || textures.sand;
      const t0 = TUNNELS[0], t1 = TUNNELS[1];
      Object.assign(shader.uniforms, terrainUniforms, {
        uRockTex: { value: textures.rock.map },
        uRockNormal: { value: textures.rock.normalMap },
        uRockRough: { value: textures.rock.roughnessMap },
        uSandTex: { value: textures.sand.map },
        uSandNormal: { value: textures.sand.normalMap },
        uSandRough: { value: textures.sand.roughnessMap },
        uSnowTex: { value: snowSet.map },
        uSnowRough: { value: snowSet.roughnessMap },
        uTun0A: { value: new THREE.Vector2(t0.ax, t0.az) },
        uTun0B: { value: new THREE.Vector2(t0.bx, t0.bz) },
        uTun0P: { value: new THREE.Vector4(t0.halfW, t0.ay, t0.by, t0.height) },
        uTun1A: { value: new THREE.Vector2(t1.ax, t1.az) },
        uTun1B: { value: new THREE.Vector2(t1.bx, t1.bz) },
        uTun1P: { value: new THREE.Vector4(t1.halfW, t1.ay, t1.by, t1.height) },
        uNearCenter: { value: new THREE.Vector2() },
        uNearHalfClip: { value: isNearPatch ? 0 : 77 },
      });
      mat.userData.shader = shader;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uHeightMap;
          uniform vec2 uBoundsMin;
          uniform vec2 uBoundsInvSpan;
          uniform vec2 uHeightRange;
          uniform sampler2D uTrackMap;
          uniform vec2 uTrackOrigin;
          uniform float uTrackInvSize;
          varying vec3 vTerrainWorld;
          varying vec3 vTerrainNormalW;
          varying float vSandMask;
          varying float vFlatMask;
          varying float vRutDepth;

          vec4 sampleWorldHeightData(vec2 xz) {
            vec2 uv = clamp((xz - uBoundsMin) * uBoundsInvSpan, 0.001, 0.999);
            return texture2D(uHeightMap, uv);
          }
          float decodeWorldHeight(vec4 d) {
            float h01 = (d.r * 255.0 * 256.0 + d.g * 255.0) / 65535.0;
            return uHeightRange.x + h01 * uHeightRange.y;
          }`
        )
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
          vec4 worldPosBase = modelMatrix * vec4(position, 1.0);
          float eps = ${isNearPatch ? '1.35' : '16.0'};
          float hL = decodeWorldHeight(sampleWorldHeightData(worldPosBase.xz - vec2(eps, 0.0)));
          float hR = decodeWorldHeight(sampleWorldHeightData(worldPosBase.xz + vec2(eps, 0.0)));
          float hD = decodeWorldHeight(sampleWorldHeightData(worldPosBase.xz - vec2(0.0, eps)));
          float hU = decodeWorldHeight(sampleWorldHeightData(worldPosBase.xz + vec2(0.0, eps)));
          vec3 terrainNormal = normalize(vec3(hL - hR, 2.0 * eps, hD - hU));
          objectNormal = terrainNormal;
          vTerrainNormalW = terrainNormal;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec4 hData = sampleWorldHeightData(worldPosBase.xz);
          float baseH = decodeWorldHeight(hData);
          vSandMask = hData.b;
          vFlatMask = hData.a;
          float rutDisp = 0.0;
          ${isNearPatch ? `
          vec2 tUV = (worldPosBase.xz - uTrackOrigin) * uTrackInvSize + 0.5;
          if (tUV.x > 0.01 && tUV.x < 0.99 && tUV.y > 0.01 && tUV.y < 0.99) {
            vec4 tSample = texture2D(uTrackMap, tUV);
            float trackActive = step(-0.08, baseH);
            rutDisp = (-tSample.r * 0.16 + tSample.g * 0.08) * trackActive;
            vRutDepth = tSample.r * trackActive;
          } else {
            vRutDepth = 0.0;
          }` : 'vRutDepth = 0.0;'}
          transformed.y = baseH + rutDisp;
          vTerrainWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uRockTex;
          uniform sampler2D uRockNormal;
          uniform sampler2D uRockRough;
          uniform sampler2D uSandTex;
          uniform sampler2D uSandNormal;
          uniform sampler2D uSandRough;
          uniform sampler2D uSnowTex;
          uniform sampler2D uSnowRough;
          uniform vec2 uTun0A;
          uniform vec2 uTun0B;
          uniform vec4 uTun0P;
          uniform vec2 uTun1A;
          uniform vec2 uTun1B;
          uniform vec4 uTun1P;
          uniform sampler2D uTrackMap;
          uniform vec2 uTrackOrigin;
          uniform float uTrackInvSize;
          uniform float uTrackTexel;
          uniform float uMistWetness;
          uniform vec2 uNearCenter;
          uniform float uNearHalfClip;
          varying vec3 vTerrainWorld;
          varying vec3 vTerrainNormalW;
          varying float vSandMask;
          varying float vFlatMask;
          varying float vRutDepth;

          bool isInsideTunnelCut(vec3 wp, vec2 a, vec2 b, vec4 p) {
            vec2 ab = b - a;
            float len2 = dot(ab, ab);
            float u = dot(wp.xz - a, ab) / max(len2, 1.0);
            if (u < -0.045 || u > 1.045) return false;
            float cu = clamp(u, 0.0, 1.0);
            vec2 closest = a + ab * cu;
            float lat = length(wp.xz - closest);
            float st = cu * cu * (3.0 - 2.0 * cu);
            float floorY = mix(p.y, p.z, st);
            return lat < (p.x - 0.8) && wp.y > (floorY + 0.08) && wp.y < (floorY + p.w - 0.25);
          }
          vec3 sampleTriplanar(sampler2D tex, vec3 wp, vec3 wN, float sc) {
            vec3 b = pow(abs(wN), vec3(4.0));
            b /= max(b.x + b.y + b.z, 0.001);
            vec3 cx = texture2D(tex, wp.zy * sc).rgb;
            vec3 cy = texture2D(tex, wp.xz * sc).rgb;
            vec3 cz = texture2D(tex, wp.xy * sc).rgb;
            return cx * b.x + cy * b.y + cz * b.z;
          }`
        )
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
          if (isInsideTunnelCut(vTerrainWorld, uTun0A, uTun0B, uTun0P) || isInsideTunnelCut(vTerrainWorld, uTun1A, uTun1B, uTun1P)) discard;
          ${isNearPatch ? '' : `
          if (abs(vTerrainWorld.x - uNearCenter.x) < uNearHalfClip && abs(vTerrainWorld.z - uNearCenter.y) < uNearHalfClip) discard;`}`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec3 baseWorldN = normalize(vTerrainNormalW);
          float slope = clamp(1.0 - abs(baseWorldN.y), 0.0, 1.0);
          float cliffExpose = smoothstep(0.14, 0.44, slope);

          // Multi-scale ground grass & scrub micro-detail (no flat plastic matte green!)
          float turfMacro = sampleTriplanar(uRockTex, vTerrainWorld, baseWorldN, 0.008).r;
          float turfMicro = texture2D(uSandTex, vTerrainWorld.xz * 0.11).r;
          float turfVar = clamp(turfMacro * 0.68 + turfMicro * 0.32, 0.0, 1.0);
          vec3 meadowCol = mix(vec3(0.24, 0.25, 0.13), vec3(0.36, 0.35, 0.18), turfVar);
          vec3 ridgeScrub = mix(vec3(0.28, 0.26, 0.17), vec3(0.22, 0.25, 0.15), turfVar);

          // True triplanar rock & snow sampling eliminates stretched textures on vertical Alpine/Mojave/Italy cliffs!
          vec3 rockCol = sampleTriplanar(uRockTex, vTerrainWorld, baseWorldN, 0.036) * vec3(0.76, 0.72, 0.66);
          float strataBand = sin(vTerrainWorld.y * 0.42 + turfMacro * 3.2) * 0.09;
          vec3 sandCol = texture2D(uSandTex, vTerrainWorld.xz * 0.095).rgb;
          vec3 snowCol = sampleTriplanar(uSnowTex, vTerrainWorld, baseWorldN, 0.048);

          // Regional ground biome tint weights (smooth transitions across 5 countries).
          float wSwiss = smoothstep(2250.0, 2900.0, vTerrainWorld.x) * smoothstep(2000.0, 2600.0, vTerrainWorld.z);
          float wGermany = smoothstep(2250.0, 2900.0, vTerrainWorld.x) * (1.0 - smoothstep(1800.0, 2350.0, vTerrainWorld.z));
          float wItaly = (1.0 - smoothstep(380.0, 820.0, vTerrainWorld.x)) * (1.0 - smoothstep(-1050.0, -700.0, vTerrainWorld.z));
          float wMojave = smoothstep(420.0, 950.0, vTerrainWorld.x) * (1.0 - smoothstep(-1250.0, -750.0, vTerrainWorld.z));
          float wJapan = (1.0 - smoothstep(2150.0, 2750.0, vTerrainWorld.x)) * smoothstep(2250.0, 2850.0, vTerrainWorld.z);

          meadowCol = mix(meadowCol, mix(vec3(0.14, 0.27, 0.12), vec3(0.24, 0.36, 0.17), turfVar), wGermany);
          meadowCol = mix(meadowCol, mix(vec3(0.32, 0.31, 0.16), vec3(0.42, 0.37, 0.21), turfVar), wItaly);
          meadowCol = mix(meadowCol, mix(vec3(0.56, 0.35, 0.20), vec3(0.68, 0.44, 0.26), turfVar), wMojave);
          meadowCol = mix(meadowCol, mix(vec3(0.13, 0.23, 0.15), vec3(0.21, 0.30, 0.18), turfVar), wJapan);
          rockCol = mix(rockCol, (rockCol + strataBand) * vec3(1.18, 0.76, 0.56), wMojave);
          rockCol = mix(rockCol, rockCol * vec3(0.76, 0.80, 0.88), wSwiss);

          float highRock = clamp(smoothstep(14.0, 62.0, vTerrainWorld.y) * 0.70 + cliffExpose * 0.96, 0.0, 1.0);
          vec3 valleyCol = mix(meadowCol, ridgeScrub, smoothstep(4.0, 35.0, vTerrainWorld.y));
          vec3 groundAlbedo = mix(valleyCol, rockCol, highRock);
          groundAlbedo = mix(groundAlbedo, mix(sandCol, vec3(0.68, 0.46, 0.29), wMojave * 0.62), vSandMask);

          // Swiss Alpine snowline: settles on gentler slopes & ridges while steep cliffs expose craggy granite.
          float snowMask = wSwiss * smoothstep(22.0, 56.0, vTerrainWorld.y) * (1.0 - smoothstep(0.24, 0.54, slope + turfMacro * 0.12));
          groundAlbedo = mix(groundAlbedo, snowCol, clamp(snowMask, 0.0, 1.0));

          // Darker compressed soil/damp sand inside 3D off-road tire tracks.
          diffuseColor.rgb = mix(groundAlbedo, groundAlbedo * 0.56, clamp(vRutDepth * 0.85, 0.0, 0.85));`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          vec3 rWorldN = normalize(vTerrainNormalW);
          float rockR = sampleTriplanar(uRockRough, vTerrainWorld, rWorldN, 0.036).r;
          float sandR = texture2D(uSandRough, vTerrainWorld.xz * 0.095).r;
          float snowR = sampleTriplanar(uSnowRough, vTerrainWorld, rWorldN, 0.048).r;
          float wSwissR = smoothstep(2250.0, 2900.0, vTerrainWorld.x) * smoothstep(2000.0, 2600.0, vTerrainWorld.z);
          float tSlope = clamp(1.0 - abs(rWorldN.y), 0.0, 1.0);
          float cliffBlend = smoothstep(0.16, 0.46, tSlope);
          float snowCover = wSwissR * smoothstep(22.0, 56.0, vTerrainWorld.y) * (1.0 - smoothstep(0.24, 0.54, tSlope));
          float rVal = mix(0.94, rockR, cliffBlend);
          rVal = mix(rVal, sandR, vSandMask);
          rVal = mix(rVal, snowR, snowCover);
          rVal = mix(rVal, 0.68, uMistWetness * 0.45);
          roughnessFactor = mix(rVal, 0.64, clamp(vRutDepth * 0.6, 0.0, 0.6));`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          vec3 worldN = normalize(vTerrainNormalW);
          float cliffN = smoothstep(0.14, 0.45, 1.0 - abs(worldN.y));
          vec3 rockPerturb = (sampleTriplanar(uRockNormal, vTerrainWorld, worldN, 0.036) * 2.0 - 1.0) * cliffN * 0.56;
          vec3 sandPerturb = (texture2D(uSandNormal, vTerrainWorld.xz * 0.095).xyz * 2.0 - 1.0) * vSandMask * 0.25;
          worldN = normalize(worldN + vec3(rockPerturb.x + sandPerturb.x, 0.0, rockPerturb.y + sandPerturb.y));
          normal = normalize((viewMatrix * vec4(worldN, 0.0)).xyz);
          ${isNearPatch ? `
          vec2 rutUv = (vTerrainWorld.xz - uTrackOrigin) * uTrackInvSize + 0.5;
          if (rutUv.x > 0.01 && rutUv.x < 0.99 && rutUv.y > 0.01 && rutUv.y < 0.99) {
            vec4 rL = texture2D(uTrackMap, rutUv - vec2(uTrackTexel, 0.0));
            vec4 rR = texture2D(uTrackMap, rutUv + vec2(uTrackTexel, 0.0));
            vec4 rD = texture2D(uTrackMap, rutUv - vec2(0.0, uTrackTexel));
            vec4 rU = texture2D(uTrackMap, rutUv + vec2(0.0, uTrackTexel));
            float hRL = -rL.r * 0.16 + rL.g * 0.08;
            float hRR = -rR.r * 0.16 + rR.g * 0.08;
            float hRD = -rD.r * 0.16 + rD.g * 0.08;
            float hRU = -rU.r * 0.16 + rU.g * 0.08;
            vec3 rutWorldN = normalize(vec3((hRL - hRR) * 2.2, 1.0, (hRD - hRU) * 2.2));
            vec3 rutViewN = normalize((viewMatrix * vec4(rutWorldN, 0.0)).xyz);
            normal = normalize(mix(normal, rutViewN, 0.58));
          }` : ''}`
        );
    };
    return mat;
  }

  const group = new THREE.Group();
  group.name = 'Coastal Erosion Terrain';

  const outerGeo = new THREE.PlaneGeometry(SPAN_X, SPAN_Z, 260, 260);
  outerGeo.rotateX(-Math.PI / 2);
  outerGeo.translate((BOUNDS.minX + BOUNDS.maxX) * 0.5, 0, (BOUNDS.minZ + BOUNDS.maxZ) * 0.5);
  const outerMat = createTerrainMaterial(surfaceSystem.textures, false);
  const outerMesh = new THREE.Mesh(outerGeo, outerMat);
  outerMesh.receiveShadow = true;
  outerMesh.castShadow = true;
  outerMesh.frustumCulled = false;
  group.add(outerMesh);

  const NEAR_SIZE = 156;
  const NEAR_SEGS = 148;
  const nearGeo = new THREE.PlaneGeometry(NEAR_SIZE, NEAR_SIZE, NEAR_SEGS, NEAR_SEGS);
  nearGeo.rotateX(-Math.PI / 2);
  const nearMat = createTerrainMaterial(surfaceSystem.textures, true);
  const nearMesh = new THREE.Mesh(nearGeo, nearMat);
  nearMesh.receiveShadow = true;
  nearMesh.castShadow = false;
  nearMesh.frustumCulled = false;
  group.add(nearMesh);

  const GRID_STEP = NEAR_SIZE / NEAR_SEGS;

  function update(carPos, time, mistWetness) {
    terrainUniforms.uTime.value = time;
    terrainUniforms.uMistWetness.value = mistWetness;
    if (carPos) {
      const sx = Math.round(carPos.x / GRID_STEP) * GRID_STEP;
      const sz = Math.round(carPos.z / GRID_STEP) * GRID_STEP;
      nearMesh.position.set(sx, 0, sz);
      if (outerMat.userData.shader) {
        outerMat.userData.shader.uniforms.uNearCenter.value.set(sx, sz);
      }
    }
  }

  return {
    group,
    sampleTerrainHeight,
    sampleSurfaceInfo,
    terrainUniforms,
    update,
  };
}
