import * as THREE from './vendor/three.module.js';

// Atmospheric Rayleigh/Mie Scattering Sky Dome + Volumetric Cloud Deck + Dynamic HDRI PMREM.
export function createAtmosphereSystem(scene) {
  const skyUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.66, 0.29, 0.69).normalize() },
    uSunColor: { value: new THREE.Color(0xffe0ad) },
    uSkyZenith: { value: new THREE.Color(0x3a6782) },
    uSkyHorizon: { value: new THREE.Color(0xf0c99a) },
    uTurbidity: { value: 1.15 },
    uCloudCover: { value: 0.42 },
  };

  const skyShader = {
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w * 0.99999;
      }`,
    fragmentShader: `
      varying vec3 vDirection;
      uniform float uTime;
      uniform float uNight;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyZenith;
      uniform vec3 uSkyHorizon;
      uniform float uTurbidity;
      uniform float uCloudCover;

      float skyHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float skyNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), u.x),
          mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float skyFbm(vec2 p) {
        float v = 0.0, a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * skyNoise(p);
          p = rot * p * 2.05;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDirection);
        float horizonT = pow(clamp(d.y, 0.0, 1.0), 0.44);

        // Rayleigh atmospheric zenith-to-horizon scatter.
        vec3 sky = mix(uSkyHorizon, uSkyZenith, horizonT);
        float horizonBand = pow(1.0 - clamp(abs(d.y), 0.0, 1.0), 7.5);
        sky = mix(sky, uSkyHorizon * 1.08, horizonBand * 0.55);

        // Mie forward scattering solar aureole and crisp solar/lunar disc.
        float cosTheta = max(dot(d, uSunDir), 0.0);
        float mie = pow(cosTheta, mix(14.0, 5.0, clamp(uTurbidity - 1.0, 0.0, 1.0)));
        float aureole = pow(cosTheta, 64.0);
        float disc = smoothstep(0.99945, 0.99986, cosTheta);

        vec3 sunGlow = uSunColor * (mie * 0.34 * uTurbidity + aureole * 0.48) * (1.0 - uNight * 0.78);
        sky += sunGlow;
        sky += uSunColor * disc * mix(3.4, 1.2, uNight);

        // Starfield and subtle mountain twilight glow at dusk.
        if (uNight > 0.05 && d.y > 0.02) {
          vec2 starUv = floor(d.xz / max(d.y + 0.15, 0.15) * 190.0);
          float star = smoothstep(0.9968, 0.9999, skyHash(starUv));
          float twinkle = 0.65 + 0.35 * sin(uTime * 2.4 + skyHash(starUv * 1.7) * 50.0);
          sky += vec3(0.85, 0.91, 1.0) * star * twinkle * uNight * smoothstep(0.02, 0.28, d.y) * 1.1;
        }

        // High-altitude procedural cloud deck with silver-lining forward scattering.
        if (d.y > 0.02) {
          vec2 cloudUv = d.xz / (d.y + 0.16) * 1.35 + vec2(uTime * 0.008, uTime * 0.003);
          float f1 = skyFbm(cloudUv);
          float f2 = skyFbm(cloudUv * 2.1 + vec2(2.4, -1.7));
          float cov = clamp(uCloudCover * 0.85 + 0.12, 0.0, 1.0);
          float cloudDensity = smoothstep(1.0 - cov * 0.68, 1.08 - cov * 0.36, f1 * 0.72 + f2 * 0.38);
          float litSide = clamp(f1 - skyFbm(cloudUv + uSunDir.xz * 0.12) + 0.55, 0.1, 1.0);
          vec3 cloudShadowCol = mix(uSkyZenith * 0.65, uSkyHorizon * 0.72, 0.45);
          vec3 cloudLitCol = mix(vec3(0.96, 0.95, 0.94), uSunColor * 1.18, 0.52);
          cloudLitCol += uSunColor * pow(cosTheta, 8.0) * 0.65 * (1.0 - uNight * 0.8);
          vec3 cloudCol = mix(cloudShadowCol, cloudLitCol, litSide) * mix(1.0, 0.26, uNight);
          float horizonFade = smoothstep(0.02, 0.18, d.y);
          sky = mix(sky, cloudCol, cloudDensity * horizonFade * 0.82);
        }

        // Below horizon bounce so PMREM captures realistic warm valley / cool lake reflections.
        if (d.y < 0.0) {
          vec3 groundBounce = mix(uSkyHorizon * 0.42, vec3(0.08, 0.14, 0.18), clamp(-d.y * 3.0, 0.0, 1.0));
          sky = mix(sky, groundBounce, smoothstep(0.0, -0.18, d.y));
        }

        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  };

  const skyMaterial = new THREE.ShaderMaterial(skyShader);
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(6800, 36, 20), skyMaterial);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -10;
  skyMesh.name = 'Atmospheric Scattering Sky';
  scene.add(skyMesh);

  // Separate un-tonemapped sky sphere for HDRI PMREM generation.
  const envScene = new THREE.Scene();
  const envMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: skyUniforms,
    vertexShader: skyShader.vertexShader,
    fragmentShader: skyShader.fragmentShader
      .replace('#include <tonemapping_fragment>', '')
      .replace('#include <colorspace_fragment>', ''),
  });
  const envSphere = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 14), envMaterial);
  envScene.add(envSphere);

  let pmremGenerator = null;
  let currentEnvMap = null;
  let lastEnvSig = '';
  let lastEnvUpdate = -10;

  function updatePMREM(renderer, time, weatherState, force = false) {
    if (!renderer) return;
    const sig = `${Math.round(weatherState.night * 12)}:${Math.round(weatherState.mistDensity * 8)}:${Math.round(weatherState.cloudCover * 6)}:${Math.round(weatherState.sunElevation * 15)}`;
    if (!force && sig === lastEnvSig && time - lastEnvUpdate < 2.0) return;
    if (!force && time - lastEnvUpdate < 1.2) return;

    if (!pmremGenerator) pmremGenerator = new THREE.PMREMGenerator(renderer);
    const nextEnv = pmremGenerator.fromScene(envScene, 0.04);
    if (currentEnvMap) currentEnvMap.dispose();
    currentEnvMap = nextEnv;
    scene.environment = currentEnvMap.texture;
    scene.environmentIntensity = THREE.MathUtils.lerp(0.76, 0.28, weatherState.night);
    lastEnvSig = sig;
    lastEnvUpdate = time;
  }

  function update(time, weatherState) {
    skyUniforms.uTime.value = time;
    skyUniforms.uNight.value = weatherState.night;
    skyUniforms.uSunDir.value.copy(weatherState.sunDir);
    skyUniforms.uSunColor.value.copy(weatherState.sunColor);
    skyUniforms.uSkyZenith.value.copy(weatherState.skyZenith);
    skyUniforms.uSkyHorizon.value.copy(weatherState.skyHorizon);
    skyUniforms.uTurbidity.value = weatherState.turbidity;
    skyUniforms.uCloudCover.value = weatherState.cloudCover;
  }

  function dispose() {
    if (currentEnvMap) currentEnvMap.dispose();
    if (pmremGenerator) pmremGenerator.dispose();
    envSphere.geometry.dispose();
    envMaterial.dispose();
  }

  return {
    skyMesh,
    skyUniforms,
    update,
    updatePMREM,
    dispose,
  };
}
