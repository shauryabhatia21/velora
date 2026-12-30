import * as THREE from './vendor/three.module.js';

// Zero-dependency HDR Post-Processing Pipeline:
// - Screen-Space Ambient Occlusion (SSAO) from WebGL2 DepthTexture
// - Multi-pass HDR Bloom
// - Per-pixel Speed-Dependent Velocity Motion Blur
// - Volumetric Sun Shafts (God Rays)
// - ACES Filmic Tone Mapping & Cinematic Color Grading
export function createPostProcessor(renderer, scene, camera) {
  let width = 1;
  let height = 1;
  let quality = 'high';
  let enabled = false;
  let aoEnabled = true;
  let motionBlurEnabled = true;
  let bloomEnabled = true;

  const isWebGL2 = renderer.capabilities?.isWebGL2 !== false;
  const hasFloatTarget = isWebGL2 && (
    renderer.extensions?.has?.('EXT_color_buffer_half_float') ||
    renderer.extensions?.has?.('EXT_color_buffer_float') ||
    renderer.capabilities?.isWebGL2
  );
  const targetType = hasFloatTarget ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const supported = isWebGL2 && typeof THREE.WebGLRenderTarget === 'function';

  let sceneTarget = null;
  let aoTarget = null;
  let bloomA = null;
  let bloomB = null;

  const orthoScene = new THREE.Scene();
  const orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);

  const prevViewProj = new THREE.Matrix4();
  const currViewProj = new THREE.Matrix4();
  const invViewProj = new THREE.Matrix4();
  const invProj = new THREE.Matrix4();
  let hasPrevMatrix = false;

  // 1. SSAO Pass Material
  const aoMat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tDepth: { value: null },
      uInvProj: { value: new THREE.Matrix4() },
      uProj: { value: new THREE.Matrix4() },
      uTexel: { value: new THREE.Vector2(1 / 640, 1 / 360) },
      uSamples: { value: 10 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tDepth;
      uniform mat4 uInvProj;
      uniform mat4 uProj;
      uniform vec2 uTexel;
      uniform int uSamples;
      varying vec2 vUv;

      vec3 getViewPos(vec2 uv, float d) {
        vec4 ndc = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
        vec4 vp = uInvProj * ndc;
        return vp.xyz / vp.w;
      }

      float ign(vec2 p) {
        return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
      }

      void main() {
        float d = texture2D(tDepth, vUv).r;
        if (d >= 0.9997) {
          gl_FragColor = vec4(1.0);
          return;
        }
        vec3 pos = getViewPos(vUv, d);
        vec3 px = getViewPos(vUv + vec2(uTexel.x, 0.0), texture2D(tDepth, vUv + vec2(uTexel.x, 0.0)).r);
        vec3 py = getViewPos(vUv + vec2(0.0, uTexel.y), texture2D(tDepth, vUv + vec2(0.0, uTexel.y)).r);
        vec3 N = normalize(cross(px - pos, py - pos));
        if (N.z < 0.0) N = -N;

        float dist = -pos.z;
        if (dist > 140.0) {
          gl_FragColor = vec4(1.0);
          return;
        }

        float angle0 = ign(gl_FragCoord.xy) * 6.2831853;
        float radius = clamp(1.35 + dist * 0.02, 1.1, 2.8);
        float occ = 0.0;
        float weightSum = 0.0;

        for (int i = 0; i < 14; i++) {
          if (i >= uSamples) break;
          float fi = (float(i) + 0.5) / float(uSamples);
          float a = angle0 + float(i) * 2.3999632;
          float r = sqrt(fi) * radius;
          vec3 sampleOffset = vec3(cos(a) * r, sin(a) * r, 0.25 * r);
          // Orient hemisphere approximately along normal.
          vec3 samplePos = pos + normalize(sampleOffset + N * 0.65) * r;
          vec4 proj = uProj * vec4(samplePos, 1.0);
          vec2 suv = (proj.xy / proj.w) * 0.5 + 0.5;
          if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;

          float sd = texture2D(tDepth, suv).r;
          vec3 sPos = getViewPos(suv, sd);
          vec3 diff = sPos - pos;
          float dLen = length(diff);
          float rangeCheck = smoothstep(radius * 1.45, 0.0, dLen);
          float facing = max(dot(N, diff / max(dLen, 0.001)) - 0.14, 0.0);
          occ += facing * rangeCheck;
          weightSum += 1.0;
        }

        float ao = 1.0 - clamp((occ / max(weightSum, 1.0)) * 1.95, 0.0, 0.72);
        ao = mix(ao, 1.0, smoothstep(75.0, 138.0, dist));
        gl_FragColor = vec4(vec3(ao), 1.0);
      }`,
  });

  // 2. HDR Bloom Extract + Separable Blur Material
  const bloomExtractMat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
      uniforms: {
        tDiffuse: { value: null },
        uThreshold: { value: 1.24 },
      },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uThreshold;
      varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
        float soft = clamp((lum - uThreshold + 0.25) / 0.5, 0.0, 1.0);
        float weight = max(lum - uThreshold, 0.0) + soft * soft * 0.12;
        vec3 outCol = c * (weight / max(lum, 0.0001));
        gl_FragColor = vec4(min(outCol, vec3(6.0)), 1.0);
      }`,
  });

  const blurMat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tDiffuse: { value: null },
      uStep: { value: new THREE.Vector2(1 / 320, 0) },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform vec2 uStep;
      varying vec2 vUv;
      void main() {
        vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
        sum += texture2D(tDiffuse, vUv + uStep * 1.384615).rgb * 0.316216;
        sum += texture2D(tDiffuse, vUv - uStep * 1.384615).rgb * 0.316216;
        sum += texture2D(tDiffuse, vUv + uStep * 3.230769).rgb * 0.070270;
        sum += texture2D(tDiffuse, vUv - uStep * 3.230769).rgb * 0.070270;
        gl_FragColor = vec4(sum, 1.0);
      }`,
  });

  // 3. Final Composite: Velocity Motion Blur + SSAO + Bloom + Sun Shafts + Filmic Color Grading
  const compositeMat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tScene: { value: null },
      tDepth: { value: null },
      tAO: { value: null },
      tBloom: { value: null },
      uInvViewProj: { value: new THREE.Matrix4() },
      uPrevViewProj: { value: new THREE.Matrix4() },
      uSpeedBlur: { value: 0 },
      uUseAO: { value: 1 },
      uUseBloom: { value: 1 },
      uUseMotionBlur: { value: 1 },
      uExposure: { value: 1.08 },
      uNight: { value: 0 },
      uSunUv: { value: new THREE.Vector2(0.5, 0.5) },
      uSunVisible: { value: 0 },
      uSunColor: { value: new THREE.Color(0xffe0ad) },
      uAoTexel: { value: new THREE.Vector2(1 / 640, 1 / 360) },
      uRegionGrade: { value: new THREE.Vector3(1.0, 1.0, 1.0) },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tScene;
      uniform sampler2D tDepth;
      uniform sampler2D tAO;
      uniform sampler2D tBloom;
      uniform mat4 uInvViewProj;
      uniform mat4 uPrevViewProj;
      uniform float uSpeedBlur;
      uniform float uUseAO;
      uniform float uUseBloom;
      uniform float uUseMotionBlur;
      uniform float uExposure;
      uniform float uNight;
      uniform vec2 uSunUv;
      uniform float uSunVisible;
      uniform vec3 uSunColor;
      uniform vec2 uAoTexel;
      uniform vec3 uRegionGrade;
      varying vec2 vUv;

      vec3 acesFilm(vec3 x) {
        x *= 0.92;
        const float a = 2.51;
        const float b = 0.03;
        const float c = 2.43;
        const float d = 0.59;
        const float e = 0.14;
        return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
      }

      void main() {
        float depth = texture2D(tDepth, vUv).r;
        vec3 col = texture2D(tScene, vUv).rgb;

        // Speed-dependent velocity + peripheral radial motion blur.
        if (uUseMotionBlur > 0.5 && uSpeedBlur > 0.02) {
          vec4 ndc = vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
          vec4 world = uInvViewProj * ndc;
          world /= max(world.w, 0.0001);
          vec4 prevClip = uPrevViewProj * world;
          vec2 prevUv = (prevClip.xy / max(prevClip.w, 0.0001)) * 0.5 + 0.5;
          vec2 camVel = vUv - prevUv;
          vec2 radialVel = (vUv - 0.5) * 0.028 * uSpeedBlur;
          // Keep the sky stable while streaking foreground terrain, roads, and roadside objects.
          float depthWeight = depth < 0.9995 ? 1.0 : 0.25;
          vec2 vel = (camVel * 0.65 + radialVel) * uSpeedBlur * depthWeight;
          float vLen = length(vel);
          if (vLen > 0.038) vel *= 0.038 / vLen;

          if (vLen > 0.0008) {
            vec3 acc = col;
            const int TAPS = 6;
            for (int i = 1; i < TAPS; i++) {
              float t = (float(i) / float(TAPS - 1)) - 0.5;
              acc += texture2D(tScene, clamp(vUv + vel * t, vec2(0.001), vec2(0.999))).rgb;
            }
            col = acc / float(TAPS);
          }
        }

        // Soft 4-tap blurred SSAO applied to non-sky scene geometry.
        if (uUseAO > 0.5 && depth < 0.9996) {
          float ao = (
            texture2D(tAO, vUv + vec2(-uAoTexel.x, -uAoTexel.y)).r +
            texture2D(tAO, vUv + vec2(uAoTexel.x, -uAoTexel.y)).r +
            texture2D(tAO, vUv + vec2(-uAoTexel.x, uAoTexel.y)).r +
            texture2D(tAO, vUv + vec2(uAoTexel.x, uAoTexel.y)).r
          ) * 0.25;
          col *= mix(1.0, ao, 0.85);
        }

        // Soft sky-only solar atmospheric corona (zero quantized building projection onto asphalt roads).
        if (uSunVisible > 0.01 && depth > 0.985) {
          float corona = pow(clamp(1.0 - length(vUv - uSunUv) * 1.35, 0.0, 1.0), 3.2);
          float skyMask = smoothstep(0.985, 0.9996, depth);
          col += uSunColor * corona * skyMask * uSunVisible * 0.28;
        }

        if (uUseBloom > 0.5) {
          col += texture2D(tBloom, vUv).rgb * 0.24;
        }

        // Fast luminance-guided edge smoothing (reduces high-contrast mullion/line shimmering without MSAA depth issues).
        vec2 px = uAoTexel * 0.5;
        vec3 cN = texture2D(tScene, clamp(vUv + vec2(0.0, px.y), 0.001, 0.999)).rgb;
        vec3 cS = texture2D(tScene, clamp(vUv - vec2(0.0, px.y), 0.001, 0.999)).rgb;
        vec3 cE = texture2D(tScene, clamp(vUv + vec2(px.x, 0.0), 0.001, 0.999)).rgb;
        vec3 cW = texture2D(tScene, clamp(vUv - vec2(px.x, 0.0), 0.001, 0.999)).rgb;
        vec3 cAvg = (cN + cS + cE + cW) * 0.25;
        float edgeDelta = dot(abs(cAvg - col), vec3(0.333));
        col = mix(col, cAvg, smoothstep(0.08, 0.35, edgeDelta) * 0.42);

        // Cinematic Exposure & ACES Filmic Tone Mapping.
        col = acesFilm(col * uExposure);

        // Region-specific color grading + subtle warm highlight / cool shadow split-tone.
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec3 shadowTint = mix(vec3(0.96, 0.98, 1.03), vec3(0.86, 0.92, 1.08), uNight);
        vec3 highlightTint = vec3(1.04, 0.99, 0.94);
        col *= mix(shadowTint, highlightTint, smoothstep(0.15, 0.85, lum)) * uRegionGrade;
        col = mix(col, col * col * (3.0 - 2.0 * col), 0.16);

        // Subtle optical vignette.
        float vig = smoothstep(1.18, 0.38, length(vUv - 0.5));
        col *= mix(0.86, 1.0, vig);

        // Linear to sRGB output.
        gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
      }`,
  });

  const quadMesh = new THREE.Mesh(quadGeo, compositeMat);
  quadMesh.frustumCulled = false;
  orthoScene.add(quadMesh);

  function allocateTargets(w, h) {
    width = Math.max(2, Math.floor(w));
    height = Math.max(2, Math.floor(h));
    if (sceneTarget) sceneTarget.dispose();
    if (aoTarget) aoTarget.dispose();
    if (bloomA) bloomA.dispose();
    if (bloomB) bloomB.dispose();

    const depthTexture = new THREE.DepthTexture(width, height);
    depthTexture.type = THREE.UnsignedIntType;
    depthTexture.minFilter = THREE.NearestFilter;
    depthTexture.magFilter = THREE.NearestFilter;

    sceneTarget = new THREE.WebGLRenderTarget(width, height, {
      type: targetType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      depthTexture,
    });

    const aoW = Math.max(2, Math.floor(width * 0.5));
    const aoH = Math.max(2, Math.floor(height * 0.5));
    aoTarget = new THREE.WebGLRenderTarget(aoW, aoH, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });
    aoMat.uniforms.uTexel.value.set(1 / aoW, 1 / aoH);
    compositeMat.uniforms.uAoTexel.value.set(1 / aoW, 1 / aoH);

    const blW = Math.max(2, Math.floor(width * 0.25));
    const blH = Math.max(2, Math.floor(height * 0.25));
    bloomA = new THREE.WebGLRenderTarget(blW, blH, {
      type: targetType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });
    bloomB = new THREE.WebGLRenderTarget(blW, blH, {
      type: targetType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });
  }

  function configure(nextQuality, options = {}) {
    quality = nextQuality;
    aoEnabled = options.ao !== false && (quality === 'high' || quality === 'ultra');
    motionBlurEnabled = options.motionBlur !== false && (quality === 'high' || quality === 'ultra');
    bloomEnabled = options.bloom !== false && (quality === 'high' || quality === 'ultra');
    enabled = supported && (quality === 'high' || quality === 'ultra') && (aoEnabled || motionBlurEnabled || bloomEnabled);
    aoMat.uniforms.uSamples.value = quality === 'ultra' ? 14 : 8;
    renderer.toneMapping = enabled ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  }

  function resize(pixelW, pixelH) {
    if (!supported) return;
    if (pixelW === width && pixelH === height && sceneTarget) return;
    allocateTargets(pixelW, pixelH);
    hasPrevMatrix = false;
  }

  const sunWorldPos = new THREE.Vector3();
  const sunNdc = new THREE.Vector3();
  const camFwd = new THREE.Vector3();

  function render(speedKmh, weatherState, regionGrade = null) {
    if (!enabled || !sceneTarget) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = weatherState?.exposure || 1.08;
      renderer.render(scene, camera);
      return;
    }

    camera.updateMatrixWorld();
    currViewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    invViewProj.copy(currViewProj).invert();
    invProj.copy(camera.projectionMatrix).invert();
    if (!hasPrevMatrix) {
      prevViewProj.copy(currViewProj);
      hasPrevMatrix = true;
    }

    // 1. Render main 3D scene into HDR HalfFloat target + DepthTexture.
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(sceneTarget);
    renderer.clear();
    renderer.render(scene, camera);

    // 2. SSAO Pass.
    if (aoEnabled) {
      quadMesh.material = aoMat;
      aoMat.uniforms.tDepth.value = sceneTarget.depthTexture;
      aoMat.uniforms.uInvProj.value.copy(invProj);
      aoMat.uniforms.uProj.value.copy(camera.projectionMatrix);
      renderer.setRenderTarget(aoTarget);
      renderer.render(orthoScene, orthoCam);
    }

    // 3. HDR Bloom Extract + Separable Blur.
    if (bloomEnabled) {
      quadMesh.material = bloomExtractMat;
      bloomExtractMat.uniforms.tDiffuse.value = sceneTarget.texture;
      renderer.setRenderTarget(bloomA);
      renderer.render(orthoScene, orthoCam);

      const stepX = 1 / bloomA.width;
      const stepY = 1 / bloomA.height;
      quadMesh.material = blurMat;
      for (let i = 0; i < (quality === 'ultra' ? 2 : 1); i++) {
        blurMat.uniforms.tDiffuse.value = bloomA.texture;
        blurMat.uniforms.uStep.value.set(stepX * (1 + i), 0);
        renderer.setRenderTarget(bloomB);
        renderer.render(orthoScene, orthoCam);

        blurMat.uniforms.tDiffuse.value = bloomB.texture;
        blurMat.uniforms.uStep.value.set(0, stepY * (1 + i));
        renderer.setRenderTarget(bloomA);
        renderer.render(orthoScene, orthoCam);
      }
    }

    // 4. Composite Pass to Screen.
    camera.getWorldDirection(camFwd);
    const sunDot = camFwd.dot(weatherState.sunDir);
    let sunVis = 0;
    if (sunDot > 0.15) {
      sunWorldPos.copy(camera.position).addScaledVector(weatherState.sunDir, 2500);
      sunNdc.copy(sunWorldPos).project(camera);
      compositeMat.uniforms.uSunUv.value.set(sunNdc.x * 0.5 + 0.5, sunNdc.y * 0.5 + 0.5);
      sunVis = THREE.MathUtils.smoothstep(sunDot, 0.15, 0.72) * (1 - weatherState.night * 0.85) * (1 - weatherState.mistDensity * 0.45);
    }

    quadMesh.material = compositeMat;
    compositeMat.uniforms.tScene.value = sceneTarget.texture;
    compositeMat.uniforms.tDepth.value = sceneTarget.depthTexture;
    compositeMat.uniforms.tAO.value = aoTarget.texture;
    compositeMat.uniforms.tBloom.value = bloomA.texture;
    compositeMat.uniforms.uInvViewProj.value.copy(invViewProj);
    compositeMat.uniforms.uPrevViewProj.value.copy(prevViewProj);
    compositeMat.uniforms.uSpeedBlur.value = THREE.MathUtils.clamp((speedKmh - 45) / 260, 0, 1);
    compositeMat.uniforms.uUseAO.value = aoEnabled ? 1 : 0;
    compositeMat.uniforms.uUseBloom.value = bloomEnabled ? 1 : 0;
    compositeMat.uniforms.uUseMotionBlur.value = motionBlurEnabled ? 1 : 0;
    compositeMat.uniforms.uExposure.value = weatherState.exposure;
    compositeMat.uniforms.uNight.value = weatherState.night;
    compositeMat.uniforms.uSunVisible.value = sunVis;
    compositeMat.uniforms.uSunColor.value.copy(weatherState.sunColor);
    if (regionGrade) compositeMat.uniforms.uRegionGrade.value.set(regionGrade[0], regionGrade[1], regionGrade[2]);
    else compositeMat.uniforms.uRegionGrade.value.set(1, 1, 1);

    renderer.setRenderTarget(null);
    renderer.render(orthoScene, orthoCam);
    prevViewProj.copy(currViewProj);
  }

  function dispose() {
    sceneTarget?.dispose();
    aoTarget?.dispose();
    bloomA?.dispose();
    bloomB?.dispose();
    quadGeo.dispose();
  }

  return {
    configure,
    resize,
    render,
    dispose,
    isEnabled: () => enabled,
  };
}
