import * as THREE from './vendor/three.module.js';

// A purpose-built grand-touring coupe; front is +Z and tyre contact is y=0.
export function createCar(color = '#c6ed59', carTextures = null) {
  const carFlake = carTextures?.carFlake || (carTextures?.normalMap ? carTextures : null);
  const tireTread = carTextures?.tireTread || null;
  const car = new THREE.Group();
  const fallbackBody = new THREE.Group();
  car.add(fallbackBody);
  const paint = new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.74,
    roughness: 0.21,
    clearcoat: 1,
    clearcoatRoughness: 0.07,
    envMapIntensity: 1.45,
    ...(carFlake ? { normalMap: carFlake.normalMap, roughnessMap: carFlake.roughnessMap, normalScale: new THREE.Vector2(0.09, 0.09) } : {}),
  });
  const black = new THREE.MeshStandardMaterial({ color: '#11191e', metalness: 0.58, roughness: 0.3 });
  const carbon = new THREE.MeshStandardMaterial({ color: '#172226', metalness: 0.32, roughness: 0.53 });
  const rubber = new THREE.MeshStandardMaterial({
    color: '#14181b',
    roughness: 0.9,
    ...(tireTread ? { normalMap: tireTread.normalMap, roughnessMap: tireTread.roughnessMap, normalScale: new THREE.Vector2(0.4, 0.4) } : {}),
  });
  const alloy = new THREE.MeshStandardMaterial({ color: '#bdc6ca', metalness: 0.96, roughness: 0.22 });
  const smoked = new THREE.MeshPhysicalMaterial({ color: '#15272e', metalness: 0.45, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.45 });
  const rotor = new THREE.MeshStandardMaterial({ color: '#566269', metalness: 0.9, roughness: 0.48 });
  const caliper = new THREE.MeshStandardMaterial({ color: '#e6ef70', metalness: 0.6, roughness: 0.32 });
  const headlight = new THREE.MeshStandardMaterial({ color: '#e8faff', emissive: '#ceecff', emissiveIntensity: 2.2, roughness: 0.15 });
  const taillight = new THREE.MeshStandardMaterial({ color: '#fc3657', emissive: '#ff2440', emissiveIntensity: 1.15, roughness: 0.2 });
  const wheelSpins = [], frontPivots = [];

  function mesh(geometry, material, x = 0, y = 0, z = 0, parent = fallbackBody) {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function box(w, h, d, material, x, y, z, parent = fallbackBody) {
    return mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z, parent);
  }
  function loft(sections, material, profile) {
    const points = [], indices = [];
    for (const section of sections) {
      for (const [x, y] of profile) points.push(x * section.w, section.low + y * (section.high - section.low), section.z);
    }
    const n = profile.length;
    for (let s = 0; s < sections.length - 1; s++) {
      for (let p = 0; p < n; p++) {
        const a = s * n + p, b = s * n + (p + 1) % n, c = (s + 1) * n + p, d = (s + 1) * n + (p + 1) % n;
        indices.push(a, c, b, b, c, d);
      }
    }
    for (let p = 1; p < n - 1; p++) {
      indices.push(0, p, p + 1);
      const base = (sections.length - 1) * n;
      indices.push(base, base + p + 1, base + p);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return mesh(geometry, material);
  }
  const bodyProfile = [[-.78,0],[-1,.23],[-1,.62],[-.87,.9],[-.55,1],[.55,1],[.87,.9],[1,.62],[1,.23],[.78,0]];
  loft([
    {z:-2.18,w:.76,low:.3,high:.68}, {z:-1.91,w:.96,low:.3,high:.83},
    {z:-1.35,w:1.0,low:.34,high:.92}, {z:-.65,w:.96,low:.32,high:.92},
    {z:.45,w:.92,low:.32,high:.86}, {z:1.28,w:.98,low:.34,high:.89},
    {z:1.85,w:.94,low:.31,high:.72}, {z:2.22,w:.81,low:.32,high:.60},
  ], paint, bodyProfile);
  box(1.73,.1,3.92,carbon,0,.24,0);
  // Tinted wrap-around greenhouse, with a separate painted roof and pillars.
  const cabinProfile = [[-1,0],[-.93,.3],[-.72,1],[.72,1],[.93,.3],[1,0]];
  loft([
    {z:-1.24,w:.78,low:.86,high:.88}, {z:-.63,w:.78,low:.88,high:1.31},
    {z:.27,w:.72,low:.86,high:1.34}, {z:.98,w:.73,low:.84,high:.9},
  ], smoked, cabinProfile);
  loft([
    {z:-.66,w:.57,low:1.295,high:1.315}, {z:-.45,w:.58,low:1.32,high:1.35},
    {z:.24,w:.53,low:1.32,high:1.35}, {z:.34,w:.51,low:1.285,high:1.31},
  ], paint, bodyProfile);
  // Window divider and sculpted side sills.
  for (const side of [-1, 1]) {
    const pillar = box(.046,.39,.055,black,side*.665,1.105,-.38);
    pillar.rotation.z = side * .18;
    const sill = box(.065,.115,2.67,carbon,side*.94,.31,-.03);
    sill.rotation.y = side*.012;
    box(.08,.19,.72,black,side*.96,.59,-.64);
    const intakeLip = box(.06,.07,.68,paint,side*.995,.705,-.62);
    intakeLip.rotation.x = -.12;
    box(.023,.027,.24,black,side*.964,.78,-.15);
    // Compact aerodynamic mirrors with dark lower shells.
    const stem = box(.18,.035,.035,carbon,side*.83,.96,.64);
    stem.rotation.y = side*.25;
    const mirror = box(.22,.105,.17,paint,side*.96,1.0,.62);
    mirror.rotation.y = side*.16;
    box(.17,.065,.013,smoked,side*.96,1.0,.525);
    // Hood pressure vents, vertical DRL fangs, and distinctive twin LED signatures.
    const vent = box(.19,.014,.52,carbon,side*.6,.878,1.23);
    vent.rotation.x = .1;
    const lampCase = box(.53,.075,.11,black,side*.56,.61,2.07);
    lampCase.rotation.y = side*.09;
    const lamp = box(.46,.024,.025,headlight,side*.56,.625,2.133);
    lamp.rotation.y = side*.09;
    box(.4,.018,.027,headlight,side*.56,.591,2.136);
    box(.022,.085,.028,headlight,side*.76,.46,2.21);
    box(.38,.115,.04,black,side*.59,.43,2.19);
    // Front splitter aero winglets, flared carbon skirts & metallic door handles.
    box(.045,.11,.24,carbon,side*.91,.31,2.05);
    box(.095,.035,2.45,carbon,side*.97,.265,-.02);
    box(.024,.025,.19,alloy,side*.98,.81,.06);
    // Rear LED light blades + quad titanium exhausts.
    box(.64,.045,.03,taillight,side*.48,.65,-2.147);
    box(.56,.02,.03,taillight,side*.51,.60,-2.152);
    for (const ex of [.54, .69]) {
      const pipe = mesh(new THREE.CylinderGeometry(.062,.062,.16,14),alloy,side*ex,.315,-2.15);
      pipe.rotation.x = Math.PI/2;
      const pipeInside = mesh(new THREE.CircleGeometry(.048,14),black,side*ex,.315,-2.236);
      pipeInside.rotation.y = Math.PI;
    }
  }
  // Cockpit interior silhouette (bucket seats, dashboard cowl & steering wheel) visible through smoked glass.
  for (const sx of [-.36, .36]) {
    box(.38,.44,.12,black,sx,.76,-.45);
    box(.24,.16,.09,carbon,sx,1.03,-.48);
  }
  box(1.18,.18,.34,black,0,.84,.48);
  const wheelRim = mesh(new THREE.TorusGeometry(.14,.022,8,18),carbon,-.35,.91,.30);
  wheelRim.rotation.x = -.32;

  box(.65,.15,.05,black,0,.43,2.23);
  box(.62,.025,.055,carbon,0,.43,2.24);
  box(1.84,.052,.26,carbon,0,.263,2.12);
  box(1.77,.18,.14,carbon,0,.345,-2.13);
  for (let i=-2;i<=2;i++) box(.035,.13,.31,carbon,i*.24,.264,-2.08);
  // Rear deck louvers and sculpted swan-neck wing.
  for (let i=0;i<5;i++) box(.95,.017,.045,carbon,0,.89-i*.028,-1.29-i*.12);
  box(.06,.22,.1,black,-.55,.9,-1.87);
  box(.06,.22,.1,black,.55,.9,-1.87);
  const wing = box(1.88,.048,.26,carbon,0,1.025,-1.92);
  wing.rotation.x = -.1;
  box(.044,.14,.28,paint,-.94,1.045,-1.92);
  box(.044,.14,.28,paint,.94,1.045,-1.92);
  // Metallic badges, recessed plates, and full-width rear brake light strip.
  box(.11,.012,.09,alloy,0,.667,1.96);
  box(.42,.108,.024,black,0,.5,-2.19);
  box(.31,.057,.026,alloy,0,.5,-2.205);
  box(.34,.02,.03,taillight,0,.875,-1.275);
  box(1.1,.022,.028,taillight,0,.655,-2.152);

  const tireGeometry = new THREE.CylinderGeometry(.37,.37,.255,40,1);
  tireGeometry.rotateZ(Math.PI/2);
  const rimGeometry = new THREE.CylinderGeometry(.275,.275,.262,32,1);
  rimGeometry.rotateZ(Math.PI/2);
  const discGeometry = new THREE.CylinderGeometry(.222,.222,.018,32);
  discGeometry.rotateZ(Math.PI/2);
  const hubGeometry = new THREE.CylinderGeometry(.064,.064,.025,20);
  hubGeometry.rotateZ(Math.PI/2);
  const ringGeometry = new THREE.TorusGeometry(.264,.013,6,32);
  ringGeometry.rotateY(Math.PI/2);
  const spokeGeometry = new THREE.BoxGeometry(.027,.23,.026);
  for (const side of [-1,1]) {
    for (const z of [-1.34,1.35]) {
      const pivot = new THREE.Group();
      pivot.position.set(side*.94,.37,z);
      fallbackBody.add(pivot);
      const spin = new THREE.Group();
      pivot.add(spin);
      wheelSpins.push(spin);
      if (z > 0) frontPivots.push(pivot);
      mesh(tireGeometry,rubber,0,0,0,spin);
      mesh(rimGeometry,black,0,0,0,spin);
      mesh(discGeometry,rotor,side*.136,0,0,spin);
      mesh(ringGeometry,alloy,side*.15,0,0,spin);
      for (let spoke=0;spoke<10;spoke++) {
        const a=spoke/10*Math.PI*2;
        const s=mesh(spokeGeometry,alloy,side*.153,Math.cos(a)*.146,Math.sin(a)*.146,spin);
        s.rotation.x=a;
      }
      mesh(hubGeometry,alloy,side*.169,0,0,spin);
      const brake = box(.06,.16,.09,caliper,side*.126,.03,-.16,pivot);
      brake.rotation.x=-.2;
      // A dark lip makes the wheel aperture read against the painted fender.
      const points=[];
      for(let n=0;n<=20;n++) {
        const a=n/20*Math.PI;
        points.push(new THREE.Vector3(side*1.004,.37+Math.sin(a)*.408,z+Math.cos(a)*.408));
      }
      const curve=new THREE.CatmullRomCurve3(points);
      mesh(new THREE.TubeGeometry(curve,20,.023,5,false),carbon);
    }
  }
  // Batch meshes per material within each articulated group. Wheels and steering
  // pivots stay independent, while body trim and repeated alloy spokes use one draw.
  function batch(group) {
    for (const child of [...group.children]) if (child.isGroup) batch(child);
    const buckets = new Map();
    for (const child of group.children) {
      if (!child.isMesh) continue;
      if (!buckets.has(child.material)) buckets.set(child.material, []);
      buckets.get(child.material).push(child);
    }
    for (const [material, children] of buckets) {
      if (children.length < 2) continue;
      const positions = [], normals = [], uvs = [];
      for (const child of children) {
        child.updateMatrix();
        const geometry = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
        geometry.applyMatrix4(child.matrix);
        const posArr = geometry.attributes.position.array;
        positions.push(...posArr);
        normals.push(...geometry.attributes.normal.array);
        if (geometry.attributes.uv) {
          uvs.push(...geometry.attributes.uv.array);
        } else {
          for (let i = 0; i < posArr.length; i += 3) {
            uvs.push((posArr[i] + posArr[i + 2]) * 0.45, posArr[i + 1] * 0.45);
          }
        }
        group.remove(child);
        geometry.dispose();
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geometry.computeBoundingSphere();
      mesh(geometry, material, 0, 0, 0, group);
    }
  }
  batch(fallbackBody);

  // Soft grounded ambient occlusion shadow beneath the chassis (keeps <45 car draw budget).
  const aoW = 64, aoH = 64;
  const aoData = new Uint8Array(aoW * aoH * 4);
  for (let y = 0; y < aoH; y++) {
    const ny = (y / (aoH - 1)) * 2 - 1;
    for (let x = 0; x < aoW; x++) {
      const nx = (x / (aoW - 1)) * 2 - 1;
      const d = Math.hypot(nx * 1.15, ny * 0.96);
      const alpha = Math.pow(Math.max(0, 1 - d), 1.85) * 0.72;
      const idx = (y * aoW + x) * 4;
      aoData[idx] = 6; aoData[idx + 1] = 10; aoData[idx + 2] = 14;
      aoData[idx + 3] = Math.round(alpha * 255);
    }
  }
  const aoTex = new THREE.DataTexture(aoData, aoW, aoH, THREE.RGBAFormat);
  aoTex.minFilter = THREE.LinearFilter;
  aoTex.magFilter = THREE.LinearFilter;
  aoTex.needsUpdate = true;
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.65, 5.15),
    new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false, opacity: 0.88 })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.032, 0.02);
  car.add(contactShadow);

  // Volumetric headlight cones + real SpotLights for dusk, mist & night visibility.
  const beamUniforms = {
    uIntensity: { value: 0.25 },
    uFogBoost: { value: 0.2 },
    uTime: { value: 0 },
  };
  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: beamUniforms,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uIntensity;
      uniform float uFogBoost;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        // ConeGeometry uv.y = 1 at apex (headlight lens), 0 at far base.
        float distFade = smoothstep(0.0, 0.82, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
        float fresnel = pow(abs(dot(normalize(vNormalV), normalize(vViewPos))), 1.75);
        float motes = 0.84 + 0.16 * sin(vUv.y * 28.0 - uTime * 3.8 + vUv.x * 16.0);
        float alpha = distFade * fresnel * uIntensity * (0.14 + uFogBoost * 0.28) * motes;
        vec3 col = mix(vec3(0.84, 0.94, 1.0), vec3(1.0, 0.97, 0.88), vUv.y);
        gl_FragColor = vec4(col, alpha);
      }`,
  });

  const beamGeo = new THREE.ConeGeometry(3.4, 30, 18, 1, true);
  beamGeo.translate(0, -15, 0);
  beamGeo.rotateX(-Math.PI / 2);

  const spotLights = [];
  const beamMeshes = [];
  for (const side of [-1, 1]) {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(side * 0.56, 0.44, 2.24);
    beam.rotation.set(0.08, side * 0.035, 0);
    beam.renderOrder = 5;
    car.add(beam);
    beamMeshes.push(beam);

    const spot = new THREE.SpotLight(0xeef6ff, 0, 82, 0.56, 0.68, 1.45);
    spot.position.set(side * 0.56, 0.68, 2.15);
    spot.target.position.set(side * 1.1, -0.35, 28);
    car.add(spot);
    car.add(spot.target);
    spotLights.push(spot);
  }

  // Animated nitro plasma exhaust cones at twin tailpipes.
  const flameUniforms = { uNitro: { value: 0 }, uTime: { value: 0 } };
  const flameMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: flameUniforms,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uNitro;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float flicker = 0.78 + 0.22 * sin(uTime * 48.0 + vUv.y * 14.0);
        float lenFade = smoothstep(0.0, 0.88, vUv.y);
        vec3 core = mix(vec3(0.18, 0.58, 1.0), vec3(0.88, 0.96, 1.0), vUv.y);
        gl_FragColor = vec4(core * (1.8 + uNitro * 1.5), lenFade * uNitro * flicker * 0.85);
      }`,
  });
  const flameGeo = new THREE.ConeGeometry(0.11, 1.15, 10, 1, true);
  flameGeo.translate(0, -0.575, 0);
  flameGeo.rotateX(Math.PI / 2);
  const nitroFlames = [];
  for (const side of [-1, 1]) {
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(side * 0.6, 0.315, -2.23);
    flame.visible = false;
    car.add(flame);
    nitroFlames.push(flame);
  }

  const headPosL = new THREE.Vector3();
  const headPosR = new THREE.Vector3();
  const headDir = new THREE.Vector3();

  function updateEffects(dt, time, state = {}) {
    const headIntensity = THREE.MathUtils.clamp(state.headlights ?? 0, 0, 1);
    const fogBoost = THREE.MathUtils.clamp(state.fogBoost ?? 0.2, 0, 1);
    const nitro = state.boosting ? 1 : 0;

    headlight.emissiveIntensity = 1.4 + headIntensity * 3.2;
    beamUniforms.uIntensity.value = headIntensity;
    beamUniforms.uFogBoost.value = fogBoost;
    beamUniforms.uTime.value = time;

    for (const beam of beamMeshes) beam.visible = headIntensity > 0.28;
    for (const spot of spotLights) spot.intensity = headIntensity * 42;

    flameUniforms.uTime.value = time;
    flameUniforms.uNitro.value = THREE.MathUtils.lerp(flameUniforms.uNitro.value, nitro, Math.min(1, dt * 16));
    const showFlame = flameUniforms.uNitro.value > 0.03;
    for (const flame of nitroFlames) {
      flame.visible = showFlame;
      flame.scale.set(1, 1, 0.65 + flameUniforms.uNitro.value * 0.8 + Math.sin(time * 42) * 0.14);
    }
  }

  function getHeadlightWorld(out) {
    car.updateMatrixWorld();
    headPosL.set(-0.56, 0.65, 2.2).applyMatrix4(car.matrixWorld);
    headPosR.set(0.56, 0.65, 2.2).applyMatrix4(car.matrixWorld);
    headDir.set(0, -0.05, 1).transformDirection(car.matrixWorld).normalize();
    out.left.copy(headPosL);
    out.right.copy(headPosR);
    out.dir.copy(headDir);
    out.intensity = beamUniforms.uIntensity.value;
    return out;
  }

  async function attachBlenderModel(assetManager, url = './assets/models/vehicles/velora_gt_lod0.glb') {
    if (!assetManager || typeof fetch !== 'function') return false;
    try {
      const root = await assetManager.loadGLB(url, { clone: true, cloneMaterials: true });
      const required = [
        'BodyShell', 'SteeringWheel', 'CockpitCamAnchor', 'HoodCamAnchor',
        'WheelPivot_FL', 'WheelPivot_FR', 'Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR',
      ];
      for (const name of required) {
        if (!root.getObjectByName(name)) return false;
      }

      const paintList = [paint];
      const brakeList = [taillight];
      let glbHeadlightMat = headlight;
      root.traverse(obj => {
        if (!obj.isMesh || !obj.material) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        if (obj.name === 'BodyShell' || obj.name === 'RoofAndPillars') {
          obj.material = paint;
        } else if (obj.name.startsWith('Tire_')) {
          obj.material = rubber;
        } else if (obj.name === 'CabinGlass') {
          obj.material.transparent = true;
          obj.material.opacity = 0.24;
          obj.material.depthWrite = false;
          obj.material.roughness = 0.06;
          obj.material.metalness = 0.18;
        } else if (obj.name === 'Taillights') {
          obj.material.color.setHex(0xfc3657);
          obj.material.emissive.setHex(0xff2440);
          obj.material.emissiveIntensity = 0.9;
          brakeList.push(obj.material);
        } else if (obj.name === 'Headlights') {
          obj.material.color.setHex(0xe8faff);
          obj.material.emissive.setHex(0xceecff);
          obj.material.emissiveIntensity = 2.2;
          glbHeadlightMat = obj.material;
        }
      });

      if (car.userData.blenderRoot) {
        car.remove(car.userData.blenderRoot);
        car.userData.blenderRoot = null;
      }

      const steeringWheel = root.getObjectByName('SteeringWheel');
      car.userData.wheels = [
        root.getObjectByName('Wheel_FL'),
        root.getObjectByName('Wheel_FR'),
        root.getObjectByName('Wheel_RL'),
        root.getObjectByName('Wheel_RR'),
      ];
      car.userData.frontWheels = [
        root.getObjectByName('WheelPivot_FL'),
        root.getObjectByName('WheelPivot_FR'),
      ];
      car.userData.steeringWheel = steeringWheel;
      car.userData.steeringWheelBaseQuat = steeringWheel.quaternion.clone();
      car.userData.cockpitAnchor = root.getObjectByName('CockpitCamAnchor');
      car.userData.hoodAnchor = root.getObjectByName('HoodCamAnchor');
      car.userData.brakeMaterials = brakeList;
      car.userData.headlightMaterial = glbHeadlightMat;
      car.userData.bodyMaterials = paintList;
      car.userData.blenderLoaded = true;
      car.userData.blenderRoot = root;

      if (fallbackBody.parent) {
        fallbackBody.visible = false;
        fallbackBody.traverse(o => { if (o.geometry) o.geometry.dispose(); });
        car.remove(fallbackBody);
      }
      car.add(root);
      return true;
    } catch (err) {
      console.warn('VELORA GT GLB load skipped, keeping fallback model:', err);
      return false;
    }
  }

  car.userData = {
    wheels: wheelSpins,
    frontWheels: frontPivots,
    brakeMaterials: [taillight],
    bodyMaterial: paint,
    bodyMaterials: [paint],
    setColor(hex) { for (const m of car.userData.bodyMaterials) m.color?.set(hex); },
    headlightMaterial: headlight,
    wheelRadius: .37,
    updateEffects,
    getHeadlightWorld,
    attachBlenderModel,
    blenderLoaded: false,
  };
  return car;
}
