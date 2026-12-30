import * as THREE from './vendor/three.module.js';

// Azure Sea & Sapphire Bay Water System:
// Gerstner 3D wave displacement, capillary normals, Beer-Lambert depth tint,
// shoreline foam, and real-time mirrored planar reflection with oblique clipping.
export function createWaterSystem(scene) {
  const WATER_Y = -0.06;
  const group = new THREE.Group();
  group.name = 'Azure Sea & Sapphire Bay Water';
  scene.add(group);

  // Fallback 1x1 dark-sky texture so water shader always samples valid texture even on Low quality or Node checks.
  const fallbackData = new Uint8Array([36, 58, 72, 255]);
  const fallbackTex = new THREE.DataTexture(fallbackData, 1, 1, THREE.RGBAFormat);
  fallbackTex.needsUpdate = true;

  const uniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uFogDensity: { value: 0.00052 },
    uFogColor: { value: new THREE.Color(0xd9c7ab) },
    uSunDir: { value: new THREE.Vector3(-0.66, 0.29, 0.69).normalize() },
    uSunColor: { value: new THREE.Color(0xffe1b1) },
    uSkyHorizon: { value: new THREE.Color(0xe6c8a2) },
    uSkyZenith: { value: new THREE.Color(0x46768c) },
    uReflectionMap: { value: fallbackTex },
    uTextureMatrix: { value: new THREE.Matrix4() },
    uUsePlanar: { value: 0 },
    uWaveScale: { value: 1.0 },
    uHeadlightPosL: { value: new THREE.Vector3() },
    uHeadlightPosR: { value: new THREE.Vector3() },
    uHeadlightDir: { value: new THREE.Vector3(0, 0, 1) },
    uHeadlightOn: { value: 0 },
  };

  const waterMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      uniform float uTime;
      uniform float uWaveScale;
      uniform mat4 uTextureMatrix;
      varying vec3 vWorldPos;
      varying vec3 vWaveNormal;
      varying vec4 vReflCoord;
      varying float vShoreDist;
      varying float vCrest;

      // Directional Gerstner wave helper.
      vec3 gerstner(vec2 pos, vec2 dir, float steepness, float wavelength, float speed, inout vec3 tangent, inout vec3 binormal) {
        float k = 6.2831853 / wavelength;
        float c = sqrt(9.8 / k) * speed;
        vec2 d = normalize(dir);
        float f = k * (dot(d, pos) - c * uTime);
        float a = steepness / k;
        float s = sin(f);
        float cs = cos(f);

        tangent += vec3(-d.x * d.x * steepness * s, d.x * steepness * cs, -d.x * d.y * steepness * s);
        binormal += vec3(-d.x * d.y * steepness * s, d.y * steepness * cs, -d.y * d.y * steepness * s);
        return vec3(d.x * a * cs, a * s, d.y * a * cs);
      }

      void main() {
        vec4 baseWorld = modelMatrix * vec4(position, 1.0);
        vec2 p = baseWorld.xz;

        // Compute distance to shore/canal/bay/alpine-lake banks to damp waves smoothly on beaches.
        float inCanal = step(-655.0, p.x) * step(p.x, 650.0) * step(1085.0, p.y) * step(p.y, 1295.0);
        float inCove = step(-665.0, p.x) * step(p.x, -335.0) * step(-2145.0, p.y) * step(p.y, -1575.0);
        float inTokyo = step(-665.0, p.x) * step(p.x, 1955.0) * step(2295.0, p.y) * step(p.y, 2985.0);
        float inSwiss = step(3055.0, p.x) * step(p.x, 4085.0) * step(2295.0, p.y) * step(p.y, 3025.0);
        float lakeShore = max(0.0, -650.0 - p.x);
        float canalShore = inCanal > 0.5 ? min(p.y - 1088.0, 1292.0 - p.y) : 0.0;
        float coveShore = inCove > 0.5 ? max(0.0, min(-340.0 - p.x, min(p.y - (-2140.0), -1580.0 - p.y))) : 0.0;
        float tokyoShore = inTokyo > 0.5 ? max(0.0, min(1950.0 - p.x, min(p.y - 2300.0, 2980.0 - p.y))) : 0.0;
        float swissShore = inSwiss > 0.5 ? max(0.0, min(min(p.x - 3060.0, 4080.0 - p.x), min(p.y - 2300.0, 3020.0 - p.y))) : 0.0;
        float shoreD = max(max(lakeShore, canalShore), max(coveShore, max(tokyoShore, swissShore)));
        vShoreDist = shoreD;

        float ampMask = smoothstep(0.0, 22.0, shoreD) * uWaveScale;
        vec3 tangent = vec3(1.0, 0.0, 0.0);
        vec3 binormal = vec3(0.0, 0.0, 1.0);
        vec3 disp = vec3(0.0);

        if (ampMask > 0.01) {
          disp += gerstner(p, vec2(0.85, 0.52), 0.14 * ampMask, 26.0, 0.95, tangent, binormal);
          disp += gerstner(p, vec2(-0.58, 0.81), 0.10 * ampMask, 14.5, 1.15, tangent, binormal);
          disp += gerstner(p, vec2(0.32, -0.94), 0.06 * ampMask, 8.2, 1.25, tangent, binormal);
        }

        vec3 finalWorld = baseWorld.xyz + disp;
        vWorldPos = finalWorld;
        vWaveNormal = normalize(cross(binormal, tangent));
        vCrest = clamp(disp.y * 2.6, 0.0, 1.0);
        vReflCoord = uTextureMatrix * vec4(finalWorld, 1.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(finalWorld, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform float uNight;
      uniform float uFogDensity;
      uniform vec3 uFogColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSkyZenith;
      uniform sampler2D uReflectionMap;
      uniform float uUsePlanar;
      uniform float uWaveScale;
      uniform vec3 uHeadlightPosL;
      uniform vec3 uHeadlightPosR;
      uniform vec3 uHeadlightDir;
      uniform float uHeadlightOn;
      varying vec3 vWorldPos;
      varying vec3 vWaveNormal;
      varying vec4 vReflCoord;
      varying float vShoreDist;
      varying float vCrest;

      float waveHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float waveNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(waveHash(i), waveHash(i + vec2(1.0, 0.0)), u.x),
          mix(waveHash(i + vec2(0.0, 1.0)), waveHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 p = vWorldPos.xz;
        float camDist = length(cameraPosition - vWorldPos);
        vec3 eye = (cameraPosition - vWorldPos) / max(camDist, 0.001);

        // Multi-octave capillary micro-ripples attenuated cleanly at long distance.
        float detailFade = 1.0 - smoothstep(140.0, 950.0, camDist);
        vec2 uv1 = p * 0.24 + vec2(uTime * 0.14, uTime * 0.09);
        vec2 uv2 = p * 0.57 + vec2(-uTime * 0.19, uTime * 0.13);
        float n1 = waveNoise(uv1) * 2.0 - 1.0;
        float n2 = waveNoise(uv2) * 2.0 - 1.0;
        float n3 = sin(p.x * 0.9 + p.y * 0.65 - uTime * 1.65) * 0.35;
        vec3 ripple = vec3((n1 * 0.055 + n2 * 0.038 + n3 * 0.025) * detailFade * uWaveScale, 0.0, (n2 * 0.055 - n1 * 0.038) * detailFade * uWaveScale);
        vec3 N = normalize(vWaveNormal + ripple);

        // Beer-Lambert shallow-to-deep coastal ocean & bay color absorption.
        float depthFactor = smoothstep(0.0, 85.0, vShoreDist);
        vec3 shallowCol = mix(vec3(0.11, 0.38, 0.37), vec3(0.03, 0.11, 0.14), uNight);
        vec3 deepCol = mix(vec3(0.025, 0.115, 0.185), vec3(0.012, 0.032, 0.068), uNight);
        vec3 bodyCol = mix(shallowCol, deepCol, depthFactor);

        // Subtle subsurface turquoise scatter through wave crests.
        float scatter = pow(clamp(dot(eye, -uSunDir + N * 0.6), 0.0, 1.0), 3.0) * vCrest;
        bodyCol += vec3(0.05, 0.24, 0.22) * scatter * (1.0 - uNight * 0.8);

        // Real-time planar reflection lookup with wave distortion + fallback sky gradient.
        vec3 reflDir = reflect(-eye, N);
        float skyH = pow(clamp(reflDir.y, 0.0, 1.0), 0.52);
        vec3 fallbackRefl = mix(uSkyHorizon, uSkyZenith, skyH);

        vec3 envRefl = fallbackRefl;
        if (uUsePlanar > 0.5 && vReflCoord.w > 0.001) {
          vec2 projUv = vReflCoord.xy / vReflCoord.w;
          float distortScale = (0.042 / (1.0 + camDist * 0.0025)) * uWaveScale;
          vec2 reflUv = clamp(projUv + N.xz * distortScale, vec2(0.002), vec2(0.998));
          vec3 planarCol = texture2D(uReflectionMap, reflUv).rgb;
          float edgeFade = smoothstep(0.0, 0.04, projUv.x) * smoothstep(1.0, 0.96, projUv.x) * smoothstep(0.0, 0.04, projUv.y);
          envRefl = mix(fallbackRefl, planarCol, edgeFade * 0.92);
        }

        // Physical Schlick Fresnel (water IOR 1.33 -> F0 ~ 0.02).
        float NdotV = clamp(dot(N, eye), 0.0, 1.0);
        float fresnel = 0.02 + 0.98 * pow(1.0 - NdotV, 4.5);
        vec3 col = mix(bodyCol, envRefl, clamp(fresnel * 1.08, 0.06, 0.96));

        // Crisp sun/moon specular glint path across waves.
        vec3 halfVec = normalize(uSunDir + eye);
        float specTight = pow(clamp(dot(N, halfVec), 0.0, 1.0), 260.0);
        float specBroad = pow(clamp(dot(N, halfVec), 0.0, 1.0), 28.0);
        col += uSunColor * (specTight * 2.4 + specBroad * 0.14);

        // Headlight glint on lake surface when driving along the coast at night/fog.
        if (uHeadlightOn > 0.05) {
          vec3 hMid = (uHeadlightPosL + uHeadlightPosR) * 0.5;
          vec3 toFrag = vWorldPos - hMid;
          float hd = length(toFrag);
          if (hd < 90.0) {
            vec3 lDir = -toFrag / max(hd, 0.1);
            float cone = smoothstep(0.65, 0.94, dot(-lDir, uHeadlightDir));
            float hSpec = pow(clamp(dot(N, normalize(lDir + eye)), 0.0, 1.0), 48.0);
            col += vec3(0.95, 0.98, 1.0) * hSpec * cone * (1.0 - smoothstep(15.0, 90.0, hd)) * 1.6 * uHeadlightOn;
          }
        }

        // Shoreline & wave crest foam.
        float shoreZone = 1.0 - smoothstep(0.0, 18.0, vShoreDist);
        float shoreWave = sin(vShoreDist * 0.72 - uTime * 1.65 + n1 * 2.5);
        float shoreFoam = pow(max(shoreWave, 0.0), 10.0) * shoreZone;
        float crestFoam = smoothstep(0.55, 0.95, vCrest + n2 * 0.25) * 0.35;
        float foam = clamp(shoreFoam * 0.75 + crestFoam, 0.0, 1.0);
        vec3 foamColor = mix(vec3(0.88, 0.92, 0.94), vec3(0.32, 0.39, 0.48), uNight * 0.78);
        col = mix(col, foamColor, foam * 0.72);

        // Exponential aerial perspective fog synced with scene fog.
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

  // Near-shore/mid Azure Sea + canal + Riviera Cove + Tokyo Bay + Swiss Glacier Lake + outer sea skirt.
  const lakeGeo = new THREE.PlaneGeometry(1850, 10200, 140, 300);
  lakeGeo.rotateX(-Math.PI / 2);
  const lakeMesh = new THREE.Mesh(lakeGeo, waterMaterial);
  lakeMesh.position.set(-1520, WATER_Y, 1100);
  lakeMesh.name = 'Azure Sea';
  group.add(lakeMesh);

  const canalGeo = new THREE.PlaneGeometry(1310, 214, 100, 24);
  canalGeo.rotateX(-Math.PI / 2);
  const canalMesh = new THREE.Mesh(canalGeo, waterMaterial);
  canalMesh.position.set(-5, WATER_Y, 1190);
  canalMesh.name = 'Sapphire Bay Canal';
  group.add(canalMesh);

  const rivieraMesh = new THREE.Mesh(new THREE.PlaneGeometry(360, 600, 40, 64).rotateX(-Math.PI / 2), waterMaterial);
  rivieraMesh.position.set(-500, WATER_Y, -1860);
  rivieraMesh.name = 'Riviera Cove';
  group.add(rivieraMesh);

  const tokyoBayMesh = new THREE.Mesh(new THREE.PlaneGeometry(2640, 700, 120, 64).rotateX(-Math.PI / 2), waterMaterial);
  tokyoBayMesh.position.set(645, WATER_Y, 2640);
  tokyoBayMesh.name = 'Tokyo Bay';
  group.add(tokyoBayMesh);

  const swissLakeMesh = new THREE.Mesh(new THREE.PlaneGeometry(1040, 740, 88, 64).rotateX(-Math.PI / 2), waterMaterial);
  swissLakeMesh.position.set(3570, WATER_Y, 2660);
  swissLakeMesh.name = 'Swiss Glacier Lake';
  group.add(swissLakeMesh);

  const farGeo = new THREE.PlaneGeometry(9000, 12000, 16, 16);
  farGeo.rotateX(-Math.PI / 2);
  const farMesh = new THREE.Mesh(farGeo, waterMaterial);
  farMesh.position.set(-5150, WATER_Y - 0.02, 1100);
  farMesh.name = 'Outer Sea Skirt';
  group.add(farMesh);

  // Coastal motor cruisers moored gracefully near the marina promenade.
  const coastalBoats = [];
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.35, metalness: 0.25 });
  const teakMat = new THREE.MeshStandardMaterial({ color: 0x7b5638, roughness: 0.85 });
  const cabinGlassMat = new THREE.MeshStandardMaterial({ color: 0x223842, roughness: 0.14, metalness: 0.55 });
  const lanternMat = new THREE.MeshStandardMaterial({ color: 0xffe49e, emissive: 0xffba52, emissiveIntensity: 0.8, roughness: 0.35 });

  function addCoastalBoat(x, z, yaw, phase) {
    const boat = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.72, 9.2), hullMat);
    hull.position.y = 0.26;
    hull.castShadow = true;
    boat.add(hull);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.1, 8.2), teakMat);
    deck.position.set(0, 0.65, -0.1);
    boat.add(deck);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.95, 3.8), cabinGlassMat);
    cabin.position.set(0, 1.15, 0.35);
    cabin.castShadow = true;
    boat.add(cabin);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.14, 4.1), hullMat);
    roof.position.set(0, 1.68, 0.2);
    boat.add(roof);
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), lanternMat);
    lantern.position.set(0, 1.88, -1.5);
    boat.add(lantern);

    boat.position.set(x, WATER_Y + 0.05, z);
    boat.rotation.y = yaw;
    group.add(boat);
    coastalBoats.push({ boat, x, z, yaw, phase });
  }

  const boatSpots = [
    [-705, -240, 0.35], [-740, -60, -0.22], [-695, 140, 0.18],
    [-760, 460, -0.4], [-720, 740, 0.52], [-780, 1020, -0.15],
    [-540, -1860, 0.28], [-580, -2520, -0.32], [260, 2540, 0.65], [640, 2760, -0.45],
  ];
  boatSpots.forEach(([x, z, yaw], i) => addCoastalBoat(x, z, yaw, i * 1.37));

  // Planar reflection state (created lazily in browser when renderer is available).
  let reflectionTarget = null;
  let reflectionSize = 0;
  let frameToggle = 0;
  const virtualCamera = new THREE.PerspectiveCamera();
  const textureMatrix = new THREE.Matrix4();
  const clipPlane = new THREE.Plane();
  const normal = new THREE.Vector3(0, 1, 0);
  const reflectorWorldPos = new THREE.Vector3(0, WATER_Y, 0);
  const cameraWorldPos = new THREE.Vector3();
  const rotationMatrix = new THREE.Matrix4();
  const lookAtPos = new THREE.Vector3();
  const target = new THREE.Vector3();
  const view = new THREE.Vector3();
  const q = new THREE.Vector4();
  const clipVec = new THREE.Vector4();

  function setQuality(quality) {
    const targetRes = (quality === 'low' || quality === 'medium') ? 0 : quality === 'high' ? 512 : 768;
    uniforms.uWaveScale.value = quality === 'low' ? 0.55 : quality === 'medium' ? 0.85 : 1.0;
    if (targetRes === reflectionSize) return;
    reflectionSize = targetRes;
    if (reflectionTarget) {
      reflectionTarget.dispose();
      reflectionTarget = null;
    }
    if (targetRes > 0) {
      reflectionTarget = new THREE.WebGLRenderTarget(targetRes, targetRes, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
      });
      uniforms.uReflectionMap.value = reflectionTarget.texture;
      uniforms.uUsePlanar.value = 1;
    } else {
      uniforms.uReflectionMap.value = fallbackTex;
      uniforms.uUsePlanar.value = 0;
    }
  }

  function renderPlanarReflection(renderer, scene, camera, quality) {
    if (!reflectionTarget || uniforms.uUsePlanar.value < 0.5 || quality === 'low' || quality === 'medium') return;
    frameToggle = (frameToggle + 1) & 1;
    // Render planar reflection every 2nd frame on High to cut GPU pass cost cleanly.
    if (quality === 'high' && frameToggle === 1) return;

    camera.updateMatrixWorld();
    cameraWorldPos.setFromMatrixPosition(camera.matrixWorld);
    if (cameraWorldPos.y <= WATER_Y + 0.05) return;
    // Distance/frustum skip when camera is far inland away from sea, Riviera Cove, Tokyo Bay, or Swiss Lake.
    const nearWestCoast = cameraWorldPos.x <= 820 && cameraWorldPos.z < 2050;
    const nearCanal = cameraWorldPos.x <= 820 && cameraWorldPos.z >= 920 && cameraWorldPos.z <= 1490;
    const nearTokyoBay = cameraWorldPos.x <= 2200 && cameraWorldPos.z >= 2050 && cameraWorldPos.z <= 3250;
    const nearSwissLake = cameraWorldPos.x >= 2800 && cameraWorldPos.x <= 4300 && cameraWorldPos.z >= 2050 && cameraWorldPos.z <= 3300;
    if (!nearWestCoast && !nearCanal && !nearTokyoBay && !nearSwissLake) return;

    view.subVectors(reflectorWorldPos, cameraWorldPos);
    if (view.dot(normal) > 0) return;

    rotationMatrix.extractRotation(camera.matrixWorld);
    lookAtPos.set(0, 0, -1).applyMatrix4(rotationMatrix).add(cameraWorldPos);

    view.reflect(normal).negate().add(reflectorWorldPos);
    target.subVectors(reflectorWorldPos, lookAtPos).reflect(normal).negate().add(reflectorWorldPos);

    virtualCamera.position.copy(view);
    virtualCamera.up.set(0, 1, 0).applyMatrix4(rotationMatrix).reflect(normal);
    virtualCamera.lookAt(target);
    virtualCamera.fov = camera.fov;
    virtualCamera.aspect = camera.aspect;
    virtualCamera.near = camera.near;
    virtualCamera.far = camera.far;
    // Reflection layer culling: render only Layer 0 primary scenery, skip fine Layer 1 street details.
    virtualCamera.layers.set(0);
    virtualCamera.updateMatrixWorld();
    virtualCamera.updateProjectionMatrix();

    // Build projective UV matrix before applying oblique clip plane.
    textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    textureMatrix.multiply(virtualCamera.projectionMatrix);
    textureMatrix.multiply(virtualCamera.matrixWorldInverse);
    uniforms.uTextureMatrix.value.copy(textureMatrix);

    // Oblique near-plane clipping (Lengyel) prevents submerged geometry leaking into reflections.
    clipPlane.setFromNormalAndCoplanarPoint(normal, reflectorWorldPos);
    clipPlane.applyMatrix4(virtualCamera.matrixWorldInverse);
    clipVec.set(clipPlane.normal.x, clipPlane.normal.y, clipPlane.normal.z, clipPlane.constant);
    const proj = virtualCamera.projectionMatrix;
    q.x = (Math.sign(clipVec.x) + proj.elements[8]) / proj.elements[0];
    q.y = (Math.sign(clipVec.y) + proj.elements[9]) / proj.elements[5];
    q.z = -1.0;
    q.w = (1.0 + proj.elements[10]) / proj.elements[14];
    clipVec.multiplyScalar(2.0 / clipVec.dot(q));
    proj.elements[2] = clipVec.x;
    proj.elements[6] = clipVec.y;
    proj.elements[10] = clipVec.z + 1.0 - 0.004;
    proj.elements[14] = clipVec.w;

    const prevTarget = renderer.getRenderTarget();
    const prevXr = renderer.xr.enabled;
    const prevShadow = renderer.shadowMap.autoUpdate;
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;

    const waterMeshes = [lakeMesh, canalMesh, rivieraMesh, tokyoBayMesh, swissLakeMesh, farMesh];
    const prevVis = waterMeshes.map(m => m.visible);
    waterMeshes.forEach(m => { m.visible = false; });

    renderer.setRenderTarget(reflectionTarget);
    renderer.clear();
    renderer.render(scene, virtualCamera);

    waterMeshes.forEach((m, i) => { m.visible = prevVis[i]; });
    renderer.shadowMap.autoUpdate = prevShadow;
    renderer.xr.enabled = prevXr;
    renderer.setRenderTarget(prevTarget);
  }

  function update(dt, time, nightAmount, fogColor, fogDensity, sunDir, sunColor, skyHorizon, skyZenith, headlights) {
    uniforms.uTime.value = time;
    uniforms.uNight.value = nightAmount;
    uniforms.uFogColor.value.copy(fogColor);
    uniforms.uFogDensity.value = fogDensity;
    uniforms.uSunDir.value.copy(sunDir);
    uniforms.uSunColor.value.copy(sunColor);
    uniforms.uSkyHorizon.value.copy(skyHorizon);
    uniforms.uSkyZenith.value.copy(skyZenith);
    if (headlights) {
      uniforms.uHeadlightPosL.value.copy(headlights.left);
      uniforms.uHeadlightPosR.value.copy(headlights.right);
      uniforms.uHeadlightDir.value.copy(headlights.dir);
      uniforms.uHeadlightOn.value = headlights.intensity;
    }

    lanternMat.emissiveIntensity = 0.6 + nightAmount * 2.8;
    for (const s of coastalBoats) {
      const bob = Math.sin(time * 1.35 + s.phase) * 0.08;
      const roll = Math.sin(time * 1.1 + s.phase * 1.4) * 0.045;
      const pitch = Math.cos(time * 0.95 + s.phase) * 0.025;
      s.boat.position.y = WATER_Y + 0.06 + bob;
      s.boat.rotation.set(pitch, s.yaw, roll);
    }
  }

  return {
    group,
    uniforms,
    setQuality,
    renderPlanarReflection,
    update,
  };
}
