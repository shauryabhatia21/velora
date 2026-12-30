import * as THREE from './vendor/three.module.js';

// Real-time 3D off-road/sand tire rut deformation, wet-mist road sheen, and tire dust/sand plumes.
export function createSurfaceSystem(scene, textures) {
  const resolution = 256;
  const worldSize = 144;
  const texelWorld = worldSize / resolution;
  const origin = new THREE.Vector2(0, 0);

  let data = new Uint8Array(resolution * resolution * 4);
  let scratch = new Uint8Array(resolution * resolution * 4);

  const texture = new THREE.DataTexture(data, resolution, resolution, THREE.RGBAFormat);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;

  let originTexX = 0;
  let originTexZ = 0;

  function recenter(wx, wz) {
    const targetTx = Math.round(wx / texelWorld);
    const targetTz = Math.round(wz / texelWorld);
    const dx = targetTx - originTexX;
    const dz = targetTz - originTexZ;
    if (dx === 0 && dz === 0) return;

    if (Math.abs(dx) >= resolution || Math.abs(dz) >= resolution) {
      data.fill(0);
    } else {
      scratch.fill(0);
      const yStart = Math.max(0, -dz);
      const yEnd = Math.min(resolution, resolution - dz);
      const xStart = Math.max(0, -dx);
      const xEnd = Math.min(resolution, resolution - dx);
      for (let ny = yStart; ny < yEnd; ny++) {
        const oy = ny + dz;
        const copyLen = (xEnd - xStart) * 4;
        if (copyLen > 0) {
          scratch.set(
            data.subarray((oy * resolution + xStart) * 4, (oy * resolution + xEnd) * 4),
            (ny * resolution + (xStart + dx)) * 4
          );
        }
      }
      const tmp = data;
      data = scratch;
      scratch = tmp;
      texture.image.data = data;
    }

    originTexX = targetTx;
    originTexZ = targetTz;
    origin.set(originTexX * texelWorld, originTexZ * texelWorld);
    texture.needsUpdate = true;
  }

  function stampWheel(wx, wz, heading, slip, load = 1, strength = 1) {
    const u = (wx - origin.x) / worldSize + 0.5;
    const v = (wz - origin.y) / worldSize + 0.5;
    if (u < 0.03 || u > 0.97 || v < 0.03 || v > 0.97) return;

    const cx = u * resolution;
    const cy = v * resolution;
    const sideX = Math.cos(heading);
    const sideZ = -Math.sin(heading);
    const widthTex = 1.1 + slip * 1.05;
    const reach = Math.ceil(widthTex + 2);
    const rutStrength = Math.min(255, Math.round((125 + load * 50 + slip * 65) * strength));
    const bermStrength = Math.min(255, Math.round((75 + slip * 120) * strength));

    const x0 = Math.max(0, Math.floor(cx - reach));
    const x1 = Math.min(resolution - 1, Math.ceil(cx + reach));
    const y0 = Math.max(0, Math.floor(cy - reach));
    const y1 = Math.min(resolution - 1, Math.ceil(cy + reach));

    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const dx = px - cx;
        const dy = py - cy;
        const distSq = dx * dx + dy * dy;
        if (distSq > reach * reach) continue;

        const idx = (py * resolution + px) * 4;
        const lateral = Math.abs(dx * sideX + dy * sideZ);
        const along = Math.abs(-dx * sideZ + dy * sideX);

        const centerMask = Math.exp(-distSq / (widthTex * widthTex * 0.72));
        const depth = Math.round(centerMask * rutStrength);
        if (depth > data[idx]) data[idx] = depth;

        const bermDist = Math.abs(lateral - (widthTex + 0.75));
        const bermMask = Math.exp(-(bermDist * bermDist * 1.6 + along * along * 0.45));
        const berm = Math.round(bermMask * bermStrength * (1 - centerMask * 0.8));
        if (berm > data[idx + 1]) data[idx + 1] = berm;

        const compact = Math.round(centerMask * 210 * strength);
        if (compact > data[idx + 2]) data[idx + 2] = compact;
      }
    }
    texture.needsUpdate = true;
  }

  // Subtle coastal mist moisture sheen on asphalt roads during misty weather.
  function attachRoadSurfaceShader(material, terrainUniforms) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uMistWetness = terrainUniforms.uMistWetness;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRoadWorld;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvRoadWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');

      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uMistWetness;\nvarying vec3 vRoadWorld;')
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          if (uMistWetness > 0.02) {
            float dampPatch = sin(vRoadWorld.x * 0.07) * cos(vRoadWorld.z * 0.05) * 0.5 + 0.5;
            roughnessFactor = mix(roughnessFactor, mix(0.68, 0.28, dampPatch), uMistWetness * 0.75);
          }`
        );
    };
  }

  // Dynamic Tire Sand Spray, Dirt Dust & Tire Smoke Plumes (240 points)
  const PLUME_COUNT = 240;
  const plumePos = new Float32Array(PLUME_COUNT * 3);
  const plumeAge = new Float32Array(PLUME_COUNT);
  const plumeLife = new Float32Array(PLUME_COUNT);
  const plumeSize = new Float32Array(PLUME_COUNT);
  const plumeKind = new Float32Array(PLUME_COUNT); // 0=dirt/dust, 1=sand, 2=smoke
  const plumeVel = new Float32Array(PLUME_COUNT * 3);
  let plumeCursor = 0;

  const plumeGeo = new THREE.BufferGeometry();
  plumeGeo.setAttribute('position', new THREE.BufferAttribute(plumePos, 3));
  plumeGeo.setAttribute('aAge', new THREE.BufferAttribute(plumeAge, 1));
  plumeGeo.setAttribute('aLife', new THREE.BufferAttribute(plumeLife, 1));
  plumeGeo.setAttribute('aSize', new THREE.BufferAttribute(plumeSize, 1));
  plumeGeo.setAttribute('aKind', new THREE.BufferAttribute(plumeKind, 1));

  const plumeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uScale: { value: 650 },
      uSunColor: { value: new THREE.Color(0xffe1b1) },
      uNight: { value: 0 },
    },
    vertexShader: `
      attribute float aAge;
      attribute float aLife;
      attribute float aSize;
      attribute float aKind;
      uniform float uScale;
      varying float vAlpha;
      varying float vKind;
      void main() {
        float t = clamp(aAge / max(aLife, 0.01), 0.0, 1.0);
        vAlpha = aLife > 0.0 ? (1.0 - t) * smoothstep(0.0, 0.14, t) : 0.0;
        vKind = aKind;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = (aSize * (1.0 + t * 2.2)) * uScale / max(-mv.z, 1.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uSunColor;
      uniform float uNight;
      varying float vAlpha;
      varying float vKind;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c) * 2.0;
        if (r > 1.0 || vAlpha <= 0.004) discard;
        float soft = pow(1.0 - r, 1.85);
        vec3 dustCol = mix(vec3(0.70, 0.65, 0.52), uSunColor * 0.85, 0.25);
        vec3 sandCol = mix(vec3(0.84, 0.76, 0.58), uSunColor * 0.92, 0.25);
        vec3 smokeCol = mix(vec3(0.78, 0.80, 0.82), uSunColor * 0.9, 0.18);
        vec3 col = vKind > 1.5 ? smokeCol : vKind > 0.5 ? sandCol : dustCol;
        col *= mix(1.0, 0.32, uNight);
        gl_FragColor = vec4(col, soft * vAlpha * 0.36);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const plumePoints = new THREE.Points(plumeGeo, plumeMat);
  plumePoints.frustumCulled = false;
  plumePoints.renderOrder = 3;
  scene.add(plumePoints);

  function emitPlume(x, y, z, vx, vy, vz, size, life, kind = 0) {
    const i = plumeCursor++ % PLUME_COUNT;
    plumePos[i * 3] = x;
    plumePos[i * 3 + 1] = y;
    plumePos[i * 3 + 2] = z;
    plumeVel[i * 3] = vx;
    plumeVel[i * 3 + 1] = vy;
    plumeVel[i * 3 + 2] = vz;
    plumeAge[i] = 0;
    plumeLife[i] = life;
    plumeSize[i] = size;
    plumeKind[i] = kind;
  }

  function update(dt, viewportHeight, nightAmount, sunColor, activePlumes) {
    plumeMat.uniforms.uScale.value = Math.max(260, viewportHeight * 0.85);
    plumeMat.uniforms.uSunColor.value.copy(sunColor);
    plumeMat.uniforms.uNight.value = nightAmount;

    if (activePlumes && dt > 0) {
      for (let i = 0; i < PLUME_COUNT; i++) {
        if (plumeLife[i] <= 0) continue;
        plumeAge[i] += dt;
        if (plumeAge[i] >= plumeLife[i]) {
          plumeLife[i] = 0;
          continue;
        }
        const b = i * 3;
        plumeVel[b] *= Math.exp(-dt * 2.2);
        plumeVel[b + 1] -= dt * 3.8;
        plumeVel[b + 2] *= Math.exp(-dt * 2.2);
        plumePos[b] += plumeVel[b] * dt;
        plumePos[b + 1] = Math.max(0.05, plumePos[b + 1] + plumeVel[b + 1] * dt);
        plumePos[b + 2] += plumeVel[b + 2] * dt;
      }
      plumeGeo.attributes.position.needsUpdate = true;
      plumeGeo.attributes.aAge.needsUpdate = true;
      plumeGeo.attributes.aLife.needsUpdate = true;
      plumeGeo.attributes.aSize.needsUpdate = true;
      plumeGeo.attributes.aKind.needsUpdate = true;
    }
  }

  return {
    textures,
    texture,
    origin,
    resolution,
    worldSize,
    recenter,
    stampWheel,
    attachRoadSurfaceShader,
    emitPlume,
    update,
  };
}
