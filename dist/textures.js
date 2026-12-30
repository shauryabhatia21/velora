import * as THREE from './vendor/three.module.js';

// Deterministic seamless procedural PBR textures (albedo, normal, roughness).
// Uses DataTexture so maps generate identically in browsers and Node tests.
function makeRng(seed) {
  let s = seed | 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
}

function hash2(ix, iy, mask, seed) {
  const x = ix & mask;
  const y = iy & mask;
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function periodicNoise(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const mask = period - 1;
  const a = hash2(ix, iy, mask, seed);
  const b = hash2(ix + 1, iy, mask, seed);
  const c = hash2(ix, iy + 1, mask, seed);
  const d = hash2(ix + 1, iy + 1, mask, seed);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

function fbmTile(u, v, basePeriod, octaves, seed) {
  let sum = 0, amp = 0.5, norm = 0, period = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += amp * periodicNoise(u, v, period, seed + i * 97);
    norm += amp;
    amp *= 0.5;
    period <<= 1;
  }
  return sum / norm;
}

function buildTexturesFromHeight(size, heightFn, colorFn, roughFn, normalStrength, repeat = 1) {
  const total = size * size;
  const heights = new Float32Array(total);
  const albedo = new Uint8Array(total * 4);
  const normal = new Uint8Array(total * 4);
  const rough = new Uint8Array(total * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const h = heightFn(u, v);
      heights[idx] = h;
      const [r, g, b] = colorFn(u, v, h);
      const rg = Math.max(0, Math.min(255, Math.round(roughFn(u, v, h) * 255)));
      const p = idx * 4;
      albedo[p] = r; albedo[p + 1] = g; albedo[p + 2] = b; albedo[p + 3] = 255;
      rough[p] = rg; rough[p + 1] = rg; rough[p + 2] = rg; rough[p + 3] = 255;
    }
  }

  const mask = size - 1;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1) & mask, yp = (y + 1) & mask;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1) & mask, xp = (x + 1) & mask;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * normalStrength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * normalStrength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const p = (y * size + x) * 4;
      normal[p] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      normal[p + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      normal[p + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      normal[p + 3] = 255;
    }
  }

  const configure = (data, srgb) => {
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = 8;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: configure(albedo, true),
    normalMap: configure(normal, false),
    roughnessMap: configure(rough, false),
  };
}

export function createPBRTextures() {
  const rand = makeRng(91243);

  // 1. High-resolution 512x512 Asphalt: fine mineral aggregate, subtle lane tire wear, sealed cracks & matte roughness (no dry plastic glare)
  const asphalt = buildTexturesFromHeight(
    512,
    (u, v) => {
      const fine = fbmTile(u, v, 32, 3, 11);
      const grit = periodicNoise(u, v, 128, 53);
      const micro = periodicNoise(u, v, 256, 79);
      const seam = Math.abs(v - 0.5) < 0.004 ? -0.11 : 0;
      const crack = Math.abs(fbmTile(u, v, 4, 3, 211) - 0.5) < 0.009 ? -0.18 : 0;
      const patch = fbmTile(u * 0.5, v * 0.5, 4, 2, 319) > 0.68 ? 0.05 : 0;
      return fine * 0.22 + grit * 0.44 + micro * 0.30 + seam + crack + patch;
    },
    (u, v, h) => {
      const wear = Math.pow(Math.sin(u * Math.PI * 2), 2) * 0.032;
      const edgeWear = Math.max(0, 0.12 - Math.min(u, 1 - u)) * 1.9;
      const patchTint = fbmTile(u * 0.5, v * 0.5, 4, 2, 319) > 0.68 ? -6 : 0;
      const base = Math.max(36, Math.min(110, Math.round(54 + h * 28 - wear * 110 + edgeWear * 15 + patchTint)));
      return [base + Math.round(edgeWear * 6), base + 2, base + 4];
    },
    (u, v, h) => {
      const lanePolish = Math.pow(Math.sin(u * Math.PI * 2) * 0.5 + 0.5, 2) * 0.05;
      return Math.max(0.82, Math.min(0.98, 0.96 - h * 0.08 - lanePolish));
    },
    0.85,
    4
  );

  // 2. Coastal Sand & Dirt: wind-rippled beach sand & granular silica roughness
  const sand = buildTexturesFromHeight(
    128,
    (u, v) => {
      const ripple = Math.sin(u * Math.PI * 16 + fbmTile(u, v, 4, 2, 307) * 3.2) * 0.5 + 0.5;
      const grain = periodicNoise(u, v, 64, 409);
      return ripple * 0.45 + grain * 0.55;
    },
    (u, v, h) => [
      Math.round(184 + h * 36),
      Math.round(166 + h * 34),
      Math.round(128 + h * 28),
    ],
    (u, v, h) => Math.max(0.76, Math.min(0.96, 0.92 - h * 0.14)),
    1.5,
    24
  );

  // 3. Stratified Himalayan Rock / Cliff
  const rock = buildTexturesFromHeight(
    128,
    (u, v) => {
      const strata = fbmTile(u, v * 2.0, 4, 4, 503);
      const fracture = Math.abs(fbmTile(u, v, 8, 3, 617) - 0.5);
      return strata * 0.68 + fracture * 0.62;
    },
    (u, v, h) => {
      const moss = h > 0.66 ? 12 : 0;
      const r = Math.max(46, Math.min(165, Math.round(74 + h * 76 - moss * 0.5)));
      const g = Math.max(48, Math.min(168, Math.round(74 + h * 74 + moss * 0.3)));
      const b = Math.max(48, Math.min(166, Math.round(72 + h * 70 - moss * 0.4)));
      return [r, g, b];
    },
    (u, v, h) => Math.max(0.72, Math.min(0.98, 0.96 - h * 0.2)),
    3.6,
    18
  );

  // 4. Limestone / Stone Masonry (for buildings, promenades, bridge)
  const stone = buildTexturesFromHeight(
    128,
    (u, v) => {
      const blockX = (u * 4) % 1;
      const blockY = (v * 8) % 1;
      const mortar = blockX < 0.04 || blockY < 0.05 ? -0.25 : 0;
      return fbmTile(u, v, 8, 3, 701) * 0.7 + mortar;
    },
    (u, v, h) => {
      const v8 = Math.max(155, Math.min(238, Math.round(196 + h * 36)));
      return [v8, v8 - 6, v8 - 16];
    },
    (u, v, h) => Math.max(0.68, Math.min(0.96, 0.88 - h * 0.14)),
    2.4,
    3
  );

  // 5. Cedar Wood (pier, benches, marine trim)
  const wood = buildTexturesFromHeight(
    128,
    (u, v) => {
      const ring = Math.sin((u * 12 + fbmTile(u, v, 4, 2, 811) * 2.4) * Math.PI * 2) * 0.5 + 0.5;
      return ring * 0.75 + periodicNoise(u, v, 32, 829) * 0.25;
    },
    (u, v, h) => [
      Math.round(96 + h * 54),
      Math.round(68 + h * 40),
      Math.round(44 + h * 26),
    ],
    (u, v, h) => Math.max(0.62, Math.min(0.94, 0.86 - h * 0.18)),
    2.1,
    2
  );

  // 6. Metallic Flake Car Paint Normal + Roughness
  const flakeSize = 64;
  const flakeNormal = new Uint8Array(flakeSize * flakeSize * 4);
  const flakeRough = new Uint8Array(flakeSize * flakeSize * 4);
  for (let i = 0; i < flakeSize * flakeSize; i++) {
    const p = i * 4;
    const angle = rand() * Math.PI * 2;
    const tilt = rand() * 0.12;
    flakeNormal[p] = Math.round((Math.cos(angle) * tilt * 0.5 + 0.5) * 255);
    flakeNormal[p + 1] = Math.round((Math.sin(angle) * tilt * 0.5 + 0.5) * 255);
    flakeNormal[p + 2] = 254;
    flakeNormal[p + 3] = 255;
    const rv = Math.round((0.16 + rand() * 0.14) * 255);
    flakeRough[p] = flakeRough[p + 1] = flakeRough[p + 2] = rv;
    flakeRough[p + 3] = 255;
  }
  const makeFlakeTex = (arr) => {
    const tex = new THREE.DataTexture(arr, flakeSize, flakeSize, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(22, 22);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  };
  const carFlake = {
    normalMap: makeFlakeTex(flakeNormal),
    roughnessMap: makeFlakeTex(flakeRough),
  };

  // 7. Architectural Curtain-Wall Glass (256x256 bronze/slate mullions, interior depth & subtle warm lit windows)
  const glassSize = 256;
  const gAlbedo = new Uint8Array(glassSize * glassSize * 4);
  const gRough = new Uint8Array(glassSize * glassSize * 4);
  const gEmissive = new Uint8Array(glassSize * glassSize * 4);
  const gNormal = new Uint8Array(glassSize * glassSize * 4);
  for (let y = 0; y < glassSize; y++) {
    const gy = (y % 64) / 64;
    const rowIdx = Math.floor(y / 64);
    for (let x = 0; x < glassSize; x++) {
      const gx = (x % 64) / 64;
      const colIdx = Math.floor(x / 64);
      const mullion = gx < 0.06 || gx > 0.94 || gy < 0.07 || gy > 0.93;
      const spandrel = gy < 0.24;
      const roomHash = hash2(colIdx + 17, rowIdx + 31, 63, 733);
      const lit = !mullion && !spandrel && roomHash > 0.56;
      const blinds = Math.sin(gy * Math.PI * 10) * 0.06;
      const shade = mullion ? 0.34 : spandrel ? 0.42 : 0.66 + roomHash * 0.26 + blinds;
      const p = (y * glassSize + x) * 4;
      gAlbedo[p] = Math.round(54 * shade);
      gAlbedo[p + 1] = Math.round(78 * shade);
      gAlbedo[p + 2] = Math.round(92 * shade);
      gAlbedo[p + 3] = 255;

      const rv = mullion ? 120 : spandrel ? 102 : 34;
      gRough[p] = gRough[p + 1] = gRough[p + 2] = rv;
      gRough[p + 3] = 255;

      const eBoost = lit ? (0.38 + roomHash * 0.48) : 0.02;
      gEmissive[p] = Math.round(255 * eBoost);
      gEmissive[p + 1] = Math.round(202 * eBoost);
      gEmissive[p + 2] = Math.round(132 * eBoost);
      gEmissive[p + 3] = 255;

      const nx = gx < 0.07 ? -0.3 : gx > 0.93 ? 0.3 : 0;
      const ny = gy < 0.08 ? -0.3 : gy > 0.92 ? 0.3 : 0;
      gNormal[p] = Math.round((nx * 0.5 + 0.5) * 255);
      gNormal[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      gNormal[p + 2] = 250;
      gNormal[p + 3] = 255;
    }
  }
  const makeGlassTex = (arr, srgb) => {
    const tex = new THREE.DataTexture(arr, glassSize, glassSize, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 2);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = 8;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  };
  const curtainGlass = {
    map: makeGlassTex(gAlbedo, true),
    roughnessMap: makeGlassTex(gRough, false),
    emissiveMap: makeGlassTex(gEmissive, true),
    normalMap: makeGlassTex(gNormal, false),
  };

  // 8. Old Town Barrel Roof Tiles
  const roofTile = buildTexturesFromHeight(
    128,
    (u, v) => {
      const rib = Math.sin(u * Math.PI * 16) * 0.5 + 0.5;
      const course = ((v * 8) % 1) < 0.12 ? -0.25 : 0;
      return rib * 0.65 + fbmTile(u, v, 8, 2, 911) * 0.35 + course;
    },
    (u, v, h) => [
      Math.round(156 + h * 46),
      Math.round(94 + h * 30),
      Math.round(62 + h * 20),
    ],
    (u, v, h) => Math.max(0.72, Math.min(0.96, 0.9 - h * 0.14)),
    2.4,
    3
  );

  // 9. Leaf Canopy Dappled Foliage Variation
  const foliage = buildTexturesFromHeight(
    128,
    (u, v) => fbmTile(u, v, 16, 3, 977),
    (u, v, h) => {
      const bright = Math.round(168 + h * 85);
      return [bright - 12, bright, bright - 24];
    },
    (u, v, h) => Math.max(0.76, Math.min(0.98, 0.94 - h * 0.14)),
    1.8,
    2
  );

  // 10. Rubber Tire Tread Normal & Roughness
  const tireTread = buildTexturesFromHeight(
    64,
    (u, v) => {
      const rib = Math.abs(((u * 6) % 1) - 0.5) < 0.12 ? -0.4 : 0.2;
      const siping = Math.sin(v * Math.PI * 24 + u * 6) * 0.25;
      return rib + siping + 0.5;
    },
    (u, v, h) => {
      const c = Math.round(22 + h * 16);
      return [c, c + 2, c + 4];
    },
    (u, v, h) => Math.max(0.72, Math.min(0.96, 0.92 - h * 0.12)),
    2.2,
    4
  );

  // 11. Alpine Snow & Glazed Wind-Packed Ice (for Switzerland Alpine peaks biome)
  const alpineSnow = buildTexturesFromHeight(
    128,
    (u, v) => fbmTile(u, v, 8, 3, 991) * 0.65 + periodicNoise(u, v, 64, 997) * 0.35,
    (u, v, h) => [
      Math.round(216 + h * 36),
      Math.round(224 + h * 30),
      Math.round(234 + h * 21),
    ],
    (u, v, h) => Math.max(0.32, Math.min(0.86, 0.78 - h * 0.34)),
    1.1,
    18
  );

  // 12. Subtle Stucco Plaster Micro-Normal & Roughness (for villas & concrete facades)
  const plaster = buildTexturesFromHeight(
    128,
    (u, v) => fbmTile(u, v, 16, 3, 1021) * 0.7 + periodicNoise(u, v, 64, 1039) * 0.3,
    (u, v, h) => {
      const c = Math.round(228 + h * 24);
      return [c, c - 2, c - 4];
    },
    (u, v, h) => Math.max(0.74, Math.min(0.95, 0.90 - h * 0.12)),
    1.2,
    4
  );

  return { asphalt, sand, rock, stone, wood, carFlake, curtainGlass, roofTile, foliage, tireTread, alpineSnow, plaster };
}
