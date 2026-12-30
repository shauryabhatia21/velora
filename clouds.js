import * as THREE from './vendor/three.module.js';

// Volumetric 3D Cloud & Mountain Valley Mist System:
// High-altitude raymarched cloud deck is integrated into atmosphere.js, while
// this module renders actual 3D volumetric cloud clusters in the sky and along
// elevated bridge/mountain passes so the player can drive straight through them.
export function createCloudSystem(scene) {
  const group = new THREE.Group();
  group.name = 'Volumetric 3D Clouds';
  scene.add(group);

  const uniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uCloudCover: { value: 0.45 },
    uMistDensity: { value: 0.35 },
    uSunDir: { value: new THREE.Vector3(-0.66, 0.29, 0.69).normalize() },
    uSunColor: { value: new THREE.Color(0xffe1b1) },
    uAmbientColor: { value: new THREE.Color(0xa6c4d4) },
  };

  // Multi-plane cross-billboard puff geometry lets clouds keep true 3D volume from any angle.
  const p1 = new THREE.PlaneGeometry(1, 1);
  const p2 = new THREE.PlaneGeometry(1, 1);
  p2.rotateY(Math.PI / 2);
  const p3 = new THREE.PlaneGeometry(1, 1);
  p3.rotateX(Math.PI / 2);

  const mergedPos = [];
  const mergedUv = [];
  const mergedNorm = [];
  const mergedIdx = [];
  let vOffset = 0;
  for (const g of [p1, p2, p3]) {
    mergedPos.push(...g.attributes.position.array);
    mergedUv.push(...g.attributes.uv.array);
    mergedNorm.push(...g.attributes.normal.array);
    for (const i of g.index.array) mergedIdx.push(i + vOffset);
    vOffset += g.attributes.position.count;
    g.dispose();
  }
  const puffGeo = new THREE.BufferGeometry();
  puffGeo.setAttribute('position', new THREE.Float32BufferAttribute(mergedPos, 3));
  puffGeo.setAttribute('uv', new THREE.Float32BufferAttribute(mergedUv, 2));
  puffGeo.setAttribute('normal', new THREE.Float32BufferAttribute(mergedNorm, 3));
  puffGeo.setIndex(mergedIdx);

  const cloudMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: `
      attribute float aSeed;
      attribute float aLow;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vCenterWorld;
      varying float vSeed;
      varying float vLow;
      void main() {
        vUv = uv;
        vSeed = aSeed;
        vLow = aLow;
        vec4 center = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        // Gentle wind drift wrapped across the valley.
        vec3 drift = vec3(mod(uTime * mix(2.2, 4.5, aLow) + aSeed * 800.0, 5600.0) - 2800.0, 0.0, 0.0);
        vec4 local = instanceMatrix * vec4(position, 1.0);
        vec4 world = vec4(local.xyz + vec3(drift.x * (1.0 - aLow * 0.7), 0.0, 0.0), 1.0);
        vCenterWorld = center.xyz + vec3(drift.x * (1.0 - aLow * 0.7), 0.0, 0.0);
        vWorldPos = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform float uNight;
      uniform float uCloudCover;
      uniform float uMistDensity;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uAmbientColor;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vCenterWorld;
      varying float vSeed;
      varying float vLow;

      float cHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float cNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(cHash(i), cHash(i + vec2(1.0, 0.0)), u.x), mix(cHash(i + vec2(0.0, 1.0)), cHash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float cFbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 3; i++) {
          v += a * cNoise(p);
          p *= 2.05;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 c = vUv * 2.0 - 1.0;
        float radial = length(c);
        if (radial > 1.0) discard;

        float n = cFbm(vUv * 3.4 + vec2(vSeed * 11.3 + uTime * 0.025, vSeed * 7.1));
        float density = smoothstep(1.0, 0.18, radial + (n - 0.5) * 0.52);

        // Soft camera proximity fade so driving right through clouds never hard-clips.
        float camDist = length(cameraPosition - vWorldPos);
        float nearFade = smoothstep(1.2, 10.5, camDist);
        float farFade = 1.0 - smoothstep(2600.0, 4800.0, camDist);

        // Directional self-shadowing + Mie silver-lining forward scatter.
        vec3 viewDir = normalize(vWorldPos - cameraPosition);
        float cosTheta = dot(viewDir, uSunDir);
        float silverLining = pow(clamp(cosTheta * 0.5 + 0.5, 0.0, 1.0), 6.0);
        float topLight = clamp(dot(normalize(vWorldPos - vCenterWorld + vec3(0.0, 0.1, 0.0)), uSunDir) * 0.5 + 0.55, 0.15, 1.0);

        vec3 baseCol = mix(uAmbientColor * 0.72, uSunColor * 1.15, topLight);
        baseCol += uSunColor * silverLining * 0.65 * (1.0 - uNight * 0.85);
        baseCol *= mix(1.0, 0.25, uNight);

        float layerVisibility = mix(uCloudCover, uMistDensity, vLow);
        float alpha = density * nearFade * farFade * clamp(layerVisibility * 0.55, 0.0, 0.45);
        if (alpha < 0.008) discard;

        gl_FragColor = vec4(baseCol, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

  // 140 volumetric cloud puffs: high mountain cumulus + low drivable ridge/bridge mist clouds.
  const TOTAL = 140;
  const inst = new THREE.InstancedMesh(puffGeo, cloudMat, TOTAL);
  inst.frustumCulled = false;
  inst.renderOrder = 4;

  const seeds = new Float32Array(TOTAL);
  const lows = new Float32Array(TOTAL);
  const dummy = new THREE.Object3D();
  let rng = 29417;
  const rand = () => { rng = (Math.imul(rng, 1664525) + 1013904223) | 0; return (rng >>> 0) / 4294967296; };

  // Drivable low valley/bridge/mountain pass mist clouds (first 44 puffs) + high coastal cloud banks (96 puffs).
  const drivableZones = [
    [-100, 18, 1195],   // Sapphire Bay bridge upper deck mist
    [-500, 11, 350],    // Azure Coast coastal drift
    [1680, 16, 1450],   // North-East coastal ridge
    [-320, 15, 1780],   // North-West headland valley
    [600, 14, -890],    // Southern pine foothills
    [1950, 48, 200],    // Airport approach cloud bank
  ];

  for (let i = 0; i < TOTAL; i++) {
    const isLow = i < 44;
    lows[i] = isLow ? 1 : 0;
    seeds[i] = rand();
    if (isLow) {
      const zc = drivableZones[i % drivableZones.length];
      dummy.position.set(
        zc[0] + (rand() - 0.5) * 320,
        zc[1] + (rand() - 0.5) * 14,
        zc[2] + (rand() - 0.5) * 320
      );
      const s = 34 + rand() * 48;
      dummy.scale.set(s * 1.45, s * 0.42, s * 1.25);
    } else {
      dummy.position.set(
        (rand() - 0.5) * 4600,
        290 + rand() * 340,
        (rand() - 0.5) * 4600
      );
      const s = 210 + rand() * 360;
      dummy.scale.set(s * 1.6, s * 0.48, s * 1.35);
    }
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  puffGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  puffGeo.setAttribute('aLow', new THREE.InstancedBufferAttribute(lows, 1));
  group.add(inst);

  // Subtle projected cloud shadow modulation on sun intensity.
  function sampleCloudShadow(x, z, time, cloudCover) {
    const u = (x - time * 8) * 0.0014;
    const v = z * 0.0014;
    const wave = Math.sin(u * 2.1 + Math.cos(v * 1.7)) * 0.5 + 0.5;
    return 1 - wave * cloudCover * 0.24;
  }

  function update(time, nightAmount, cloudCover, mistDensity, sunDir, sunColor, ambientColor) {
    uniforms.uTime.value = time;
    uniforms.uNight.value = nightAmount;
    uniforms.uCloudCover.value = cloudCover;
    uniforms.uMistDensity.value = mistDensity;
    uniforms.uSunDir.value.copy(sunDir);
    uniforms.uSunColor.value.copy(sunColor);
    uniforms.uAmbientColor.value.copy(ambientColor);
  }

  return { group, sampleCloudShadow, update };
}
