import * as THREE from './vendor/three.module.js';

export const CAR_MODELS = Object.freeze({
  infernus: { name: 'VXR INFERNUS', type: 'Supercar', topSpeedMult: 1.05, handlingMult: 1.05, desc: 'Countach-inspired wedge supercar' },
  stallion: { name: 'STALLION 454', type: 'Muscle V8', topSpeedMult: 0.98, handlingMult: 0.92, desc: 'Roaring American V8 muscle with high torque' },
  cheetah: { name: 'CHEETAH GT', type: '80s Exotic', topSpeedMult: 1.02, handlingMult: 1.02, desc: 'Low-slung Italian exotic with wide strakes' },
  police: { name: 'VCPD INTERCEPTOR', type: 'Squad Car', topSpeedMult: 1.00, handlingMult: 1.00, desc: 'Vice City Police Department pursuit unit' }
});

// A purpose-built grand-touring coupe; front is +Z and tyre contact is y=0.
export function createCar(color = '#c6ed59', carType = 'infernus') {
  const type = CAR_MODELS[carType] ? carType : 'infernus';
  const car = new THREE.Group();
  car.name = CAR_MODELS[type].name;

  const bodyPaint = type === 'police' ? '#111820' : color;
  const paint = new THREE.MeshPhysicalMaterial({ color: bodyPaint, metalness: 0.68, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.16 });
  const whitePaint = new THREE.MeshPhysicalMaterial({ color: '#f0f4f8', metalness: 0.5, roughness: 0.3, clearcoat: 1 });
  const black = new THREE.MeshStandardMaterial({ color: '#11191e', metalness: 0.58, roughness: 0.3 });
  const carbon = new THREE.MeshStandardMaterial({ color: '#172226', metalness: 0.32, roughness: 0.53 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#14181b', roughness: 0.92 });
  const alloy = new THREE.MeshStandardMaterial({ color: '#bdc6ca', metalness: 0.96, roughness: 0.22 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#eef2f5', metalness: 0.98, roughness: 0.08 });
  const smoked = new THREE.MeshPhysicalMaterial({ color: '#15272e', metalness: 0.42, roughness: 0.12, clearcoat: 1 });
  const rotor = new THREE.MeshStandardMaterial({ color: '#566269', metalness: 0.9, roughness: 0.48 });
  const caliper = new THREE.MeshStandardMaterial({ color: '#e6ef70', metalness: 0.6, roughness: 0.32 });
  const headlight = new THREE.MeshStandardMaterial({ color: '#e8faff', emissive: '#ceecff', emissiveIntensity: 2.2, roughness: 0.15 });
  const taillight = new THREE.MeshStandardMaterial({ color: '#fc3657', emissive: '#ff2440', emissiveIntensity: 1.15, roughness: 0.2 });
  const sirenRed = new THREE.MeshStandardMaterial({ color: '#ff2233', emissive: '#ff0022', emissiveIntensity: 3.5, roughness: 0.2 });
  const sirenBlue = new THREE.MeshStandardMaterial({ color: '#1188ff', emissive: '#0066ff', emissiveIntensity: 3.5, roughness: 0.2 });
  const wheelSpins = [], frontPivots = [];

  function mesh(geometry, material, x = 0, y = 0, z = 0, parent = car) {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function box(w, h, d, material, x, y, z, parent = car) {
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

  // Tinted greenhouse
  const cabinProfile = [[-1,0],[-.93,.3],[-.72,1],[.72,1],[.93,.3],[1,0]];
  loft([
    {z:-1.24,w:.78,low:.86,high:.88}, {z:-.63,w:.78,low:.88,high:1.31},
    {z:.27,w:.72,low:.86,high:1.34}, {z:.98,w:.73,low:.84,high:.9},
  ], smoked, cabinProfile);
  loft([
    {z:-.66,w:.57,low:1.295,high:1.315}, {z:-.45,w:.58,low:1.32,high:1.35},
    {z:.24,w:.53,low:1.32,high:1.35}, {z:.34,w:.51,low:1.285,high:1.31},
  ], type === 'police' ? whitePaint : paint, bodyProfile);

  // Side features
  for (const side of [-1, 1]) {
    const pillar = box(.046,.39,.055,black,side*.665,1.105,-.38);
    pillar.rotation.z = side * .18;
    const sill = box(.065,.115,2.67,type === 'stallion' ? chrome : carbon,side*.94,.31,-.03);
    sill.rotation.y = side*.012;
    box(.08,.19,.72,black,side*.96,.59,-.64);
    const intakeLip = box(.06,.07,.68,paint,side*.995,.705,-.62);
    intakeLip.rotation.x = -.12;
    box(.023,.027,.24,black,side*.964,.78,-.15);

    // Mirrors
    const stem = box(.18,.035,.035,carbon,side*.83,.96,.64);
    stem.rotation.y = side*.25;
    const mirror = box(.22,.105,.17,paint,side*.96,1.0,.62);
    mirror.rotation.y = side*.16;
    box(.17,.065,.013,smoked,side*.96,1.0,.525);

    // Hood & lights
    const vent = box(.19,.014,.52,carbon,side*.6,.878,1.23);
    vent.rotation.x = .1;
    const lampCase = box(.53,.075,.11,black,side*.56,.61,2.07);
    lampCase.rotation.y = side*.09;
    const lamp = box(.46,.024,.025,headlight,side*.56,.625,2.133);
    lamp.rotation.y = side*.09;
    box(.4,.018,.027,headlight,side*.56,.591,2.136);
    box(.38,.115,.04,black,side*.59,.43,2.19);

    // Taillights & exhaust tips
    box(.64,.045,.03,taillight,side*.48,.65,-2.147);
    const pipe = mesh(new THREE.CylinderGeometry(.075,.075,.15,16),type === 'stallion' ? chrome : alloy,side*.6,.315,-2.15);
    pipe.rotation.x = Math.PI/2;
    const pipeInside = mesh(new THREE.CircleGeometry(.058,16),black,side*.6,.315,-2.232);
    pipeInside.rotation.y = Math.PI;

    // Police white door panels
    if (type === 'police') {
      box(.02, .45, 1.35, whitePaint, side * .985, .58, -.05);
    }
  }

  box(.65,.15,.05,black,0,.43,2.23);
  box(1.84,.052,.26,type === 'stallion' ? chrome : carbon,0,.263,2.12);
  box(1.77,.18,.14,type === 'stallion' ? chrome : carbon,0,.345,-2.13);
  for (let i=-2;i<=2;i++) box(.035,.13,.31,black,i*.24,.264,-2.08);

  // Model-specific styling additions
  if (type === 'stallion') {
    // Muscle hood scoop & chrome grille
    box(.55, .11, .75, black, 0, .92, 1.15);
    box(.48, .07, .04, chrome, 0, .89, 1.54);
    box(1.65, .08, .08, chrome, 0, .44, 2.22);
  } else if (type === 'cheetah') {
    // 80s Ferrari side strakes
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        box(.03, .025, 1.1, paint, side * .99, .52 + i * .065, -.15);
      }
    }
  } else if (type === 'police') {
    // VCPD Roof Lightbar
    box(.92, .06, .26, black, 0, 1.38, -.15);
    box(.38, .09, .22, sirenRed, -.24, 1.45, -.15);
    box(.38, .09, .22, sirenBlue, .24, 1.45, -.15);
    box(.12, .09, .22, chrome, 0, 1.45, -.15);
  } else {
    // Infernus rear deck louvers and signature wing
    for (let i=0;i<5;i++) box(.95,.017,.045,carbon,0,.89-i*.028,-1.29-i*.12);
    box(.06,.22,.1,black,-.55,.9,-1.87);
    box(.06,.22,.1,black,.55,.9,-1.87);
    const wing = box(1.84,.048,.25,carbon,0,1.025,-1.92);
    wing.rotation.x = -.1;
    box(.044,.12,.26,paint,-.92,1.045,-1.92);
    box(.044,.12,.26,paint,.92,1.045,-1.92);
  }

  // Badges & plates
  box(.11,.012,.09,alloy,0,.667,1.96);
  box(.42,.108,.024,black,0,.5,-2.19);
  box(.31,.057,.026,alloy,0,.5,-2.205);
  box(.34,.02,.03,taillight,0,.875,-1.275);

  // Wheels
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
      car.add(pivot);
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
      const points=[];
      for(let n=0;n<=20;n++) {
        const a=n/20*Math.PI;
        points.push(new THREE.Vector3(side*1.004,.37+Math.sin(a)*.408,z+Math.cos(a)*.408));
      }
      const curve=new THREE.CatmullRomCurve3(points);
      mesh(new THREE.TubeGeometry(curve,20,.023,5,false),carbon);
    }
  }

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
      const positions = [], normals = [];
      for (const child of children) {
        child.updateMatrix();
        const geometry = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
        geometry.applyMatrix4(child.matrix);
        positions.push(...geometry.attributes.position.array);
        normals.push(...geometry.attributes.normal.array);
        group.remove(child);
        geometry.dispose();
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geometry.computeBoundingSphere();
      mesh(geometry, material, 0, 0, 0, group);
    }
  }
  batch(car);

  // Twin exhaust flames
  const flameGeo = new THREE.ConeGeometry(0.08, 0.52, 8);
  flameGeo.rotateX(-Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xff6600, transparent: true, opacity: 0.95 });
  const exhaustFlames = [];
  for (const side of [-1, 1]) {
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(side * 0.6, 0.315, -2.48);
    flame.visible = false;
    car.add(flame);
    exhaustFlames.push(flame);
  }

  // Dual Spotlights
  const headL = new THREE.SpotLight(0xf2f8ff, 0, 130, Math.PI / 5, 0.35, 1.2);
  headL.position.set(-0.56, 0.62, 2.15);
  headL.target.position.set(-0.56, 0.1, 45);
  car.add(headL); car.add(headL.target);
  const headR = new THREE.SpotLight(0xf2f8ff, 0, 130, Math.PI / 5, 0.35, 1.2);
  headR.position.set(0.56, 0.62, 2.15);
  headR.target.position.set(0.56, 0.1, 45);
  car.add(headR); car.add(headR.target);

  // Taillight glow
  const rearGlow = new THREE.PointLight(0xff1122, 0, 12, 1.5);
  rearGlow.position.set(0, 0.65, -2.4);
  car.add(rearGlow);

  // Police rooftop strobe lights
  const sirenLightRed = new THREE.PointLight(0xff1122, 0, 24, 1.8);
  sirenLightRed.position.set(-0.25, 1.55, -0.15);
  car.add(sirenLightRed);
  const sirenLightBlue = new THREE.PointLight(0x0088ff, 0, 24, 1.8);
  sirenLightBlue.position.set(0.25, 1.55, -0.15);
  car.add(sirenLightBlue);

  car.userData = {
    wheels: wheelSpins,
    frontWheels: frontPivots,
    brakeMaterials: [taillight],
    bodyMaterial: paint,
    headlightMaterial: headlight,
    wheelRadius: .37,
    exhaustFlames,
    flameMat,
    headlights: [headL, headR],
    rearGlow,
    sirenLights: [sirenLightRed, sirenLightBlue],
    sirenMaterials: [sirenRed, sirenBlue],
    carType: type,
    carConfig: CAR_MODELS[type],
  };

  return car;
}
