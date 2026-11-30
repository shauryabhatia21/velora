import * as THREE from './vendor/three.module.js';

/** Elevated Azure Loop metro. World units are metres; forward is local +Z. */
export function createRailway(scene) {
  const group = new THREE.Group();
  group.name = 'Azure Central • elevated metro';
  scene.add(group);
  const colliders = [];
  const materials = {
    concrete: new THREE.MeshStandardMaterial({ color: 0xaeb7b7, roughness: 0.88 }),
    cream: new THREE.MeshStandardMaterial({ color: 0xe8e7da, roughness: 0.68 }),
    white: new THREE.MeshStandardMaterial({ color: 0xecf2ee, roughness: 0.34, metalness: 0.34 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x243640, roughness: 0.48, metalness: 0.48 }),
    rail: new THREE.MeshStandardMaterial({ color: 0x788a90, roughness: 0.29, metalness: 0.82 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x315e69, roughness: 0.20, metalness: 0.55, emissive: 0x548782, emissiveIntensity: 0 }),
    teal: new THREE.MeshStandardMaterial({ color: 0x168f92, roughness: 0.42, metalness: 0.24 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xe8d575, roughness: 0.69 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x17262b, roughness: 0.83 }),
    green: new THREE.MeshStandardMaterial({ color: 0x6b8964, roughness: 0.96 }),
    glow: new THREE.MeshStandardMaterial({ color: 0xd9f7ee, emissive: 0xb7f3e6, emissiveIntensity: 0.55, roughness: 0.25 }),
    red: new THREE.MeshStandardMaterial({ color: 0xfc5952, emissive: 0xff2d26, emissiveIntensity: 1.2 }),
    trainWindow: new THREE.MeshStandardMaterial({ color: 0x183943, roughness: 0.14, metalness: 0.53, emissive: 0xc3e4d5, emissiveIntensity: 0.04 }),
  };
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitCylinder = new THREE.CylinderGeometry(1, 1, 1, 10);
  const unitSphere = new THREE.IcosahedronGeometry(1, 1);
  const unitPlane = new THREE.PlaneGeometry(1, 1);
  const scratch = new THREE.Object3D();
  const batches = new Map();
  const add = (geometry, material, x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, rz = 0, rx = 0) => {
    const key = geometry.uuid + material.uuid;
    if (!batches.has(key)) batches.set(key, { geometry, material, matrices: [] });
    scratch.position.set(x, y, z);
    scratch.rotation.set(rx, ry, rz);
    scratch.scale.set(sx, sy, sz);
    scratch.updateMatrix();
    batches.get(key).matrices.push(scratch.matrix.clone());
  };
  const box = (mat, x, y, z, w, h, d, ry = 0, rz = 0, rx = 0) => add(unitBox, mat, x, y, z, w, h, d, ry, rz, rx);
  const collider = (x, z, halfX, halfZ) => colliders.push({ x, z, halfX, halfZ });

  // A continuously differentiable rounded rectangle avoids corner teleports.
  const radius = 80;
  const segments = [
    { kind: 'line', x: 910, z: -520, dx: 0, dz: 1, length: 1590 },
    { kind: 'arc', x: 990, z: 1070, a: Math.PI, length: Math.PI * radius / 2 },
    { kind: 'line', x: 990, z: 1150, dx: 1, dz: 0, length: 210 },
    { kind: 'arc', x: 1200, z: 1070, a: Math.PI / 2, length: Math.PI * radius / 2 },
    { kind: 'line', x: 1280, z: 1070, dx: 0, dz: -1, length: 1590 },
    { kind: 'arc', x: 1200, z: -520, a: 0, length: Math.PI * radius / 2 },
    { kind: 'line', x: 1200, z: -600, dx: -1, dz: 0, length: 210 },
    { kind: 'arc', x: 990, z: -520, a: -Math.PI / 2, length: Math.PI * radius / 2 },
  ];
  const loopLength = segments.reduce((sum, segment) => sum + segment.length, 0);
  function pointAt(distance) {
    let d = ((distance % loopLength) + loopLength) % loopLength;
    let segment = segments[segments.length - 1];
    for (const candidate of segments) {
      if (d < candidate.length) { segment = candidate; break; }
      d -= candidate.length;
    }
    if (segment.kind === 'line') return { x: segment.x + segment.dx * d, z: segment.z + segment.dz * d, heading: Math.atan2(segment.dx, segment.dz) };
    const a = segment.a - d / radius;
    return { x: segment.x + Math.cos(a) * radius, z: segment.z + Math.sin(a) * radius, heading: Math.atan2(Math.sin(a), -Math.cos(a)) };
  }
  const offsetPoint = (p, offset) => ({ x: p.x + Math.cos(p.heading) * offset, z: p.z - Math.sin(p.heading) * offset });
  const stationTrack = p => p.x < 914 && p.z > 570 && p.z < 730;

  const deckCount = Math.ceil(loopLength / 11.5);
  const deckStep = loopLength / deckCount;
  for (let i = 0; i < deckCount; i++) {
    const p = pointAt((i + 0.5) * deckStep);
    box(materials.concrete, p.x, 13.04, p.z, 7.1, 1.15, deckStep + 0.15, p.heading);
    for (const side of [-1, 1]) {
      const rail = offsetPoint(p, side * 0.94);
      box(materials.rail, rail.x, 13.98, rail.z, 0.15, 0.26, deckStep + 0.17, p.heading);
      if (!stationTrack(p)) {
        const edge = offsetPoint(p, side * 3.32);
        box(materials.concrete, edge.x, 14.08, edge.z, 0.22, 0.95, deckStep + 0.13, p.heading);
        box(materials.teal, edge.x, 14.6, edge.z, 0.16, 0.10, deckStep + 0.16, p.heading);
      }
    }
  }
  for (let d = 0; d < loopLength; d += 2.2) {
    const p = pointAt(d);
    box(materials.dark, p.x, 13.73, p.z, 3.1, 0.20, 0.29, p.heading);
  }
  // Road crossing gaps are deliberate; overhead deck never becomes a collider.
  for (let d = 26; d < loopLength; d += 72) {
    const p = pointAt(d);
    if (Math.abs(p.z + 200) < 34 || Math.abs(p.z - 300) < 34 || (Math.abs(p.x - 1030) < 20 && p.z > 275 && p.z < 555)) continue;
    add(unitCylinder, materials.concrete, p.x, 6.28, p.z, 1.45, 12.5, 1.45);
    box(materials.concrete, p.x, 11.85, p.z, 6.1, 1.2, 2.7, p.heading);
    box(materials.cream, p.x, 0.27, p.z, 4.6, 0.5, 4.6, p.heading);
    collider(p.x, p.z, 2.3, 2.3);
  }

  // Arrival plaza and clear car forecourt: no obstacles across x1000..1130,z490..550.
  box(materials.cream, 1060, 0.055, 532, 196, 0.08, 98);
  for (let x = 980; x <= 1150; x += 17) box(materials.concrete, x, 0.104, 532, 0.12, 0.02, 96);
  for (let z = 494; z < 578; z += 14) box(materials.concrete, 1060, 0.105, z, 194, 0.02, 0.12);
  // Long planted edges frame the arrival without constricting the drive.
  for (const x of [980, 1153]) {
    box(materials.concrete, x, 0.75, 535, 9, 1.5, 65);
    box(materials.green, x, 1.48, 535, 7.8, 0.55, 63);
    collider(x, 535, 4.5, 32.5);
    for (const z of [510, 535, 560]) {
      add(unitCylinder, materials.dark, x, 3.4, z, 0.33, 5.5, 0.33);
      add(unitSphere, materials.green, x, 6.4, z, 4.2, 3.4, 4.2);
    }
  }

  // A grand concourse with a high glass hall, stone wings and a floating roof.
  box(materials.cream, 1060, 1.15, 644, 184, 2.2, 142);
  box(materials.glass, 1060, 12.05, 642, 177, 19.7, 132);
  box(materials.cream, 985, 12.4, 646, 24, 24, 128);
  box(materials.cream, 1134, 12.4, 646, 35, 24, 128);
  box(materials.dark, 1060, 23.3, 644, 194, 1.0, 148);
  box(materials.white, 1060, 24.12, 644, 200, 0.58, 154);
  collider(1060, 644, 92, 71);
  for (let x = 1003; x < 1119; x += 11.5) {
    box(materials.white, x, 12.3, 575.8, 0.32, 20, 0.45);
    box(materials.white, x, 12.3, 708.2, 0.32, 20, 0.45);
  }
  for (const y of [7, 14, 20.4]) box(materials.rail, 1055, y, 575.4, 126, 0.22, 0.40);
  for (let z = 587; z < 704; z += 15) box(materials.white, 969.7, 12.3, z, 0.4, 20, 0.34);
  // Entry portals remain visibly distinct from the upper glass curtain wall.
  for (const x of [1023, 1045, 1067, 1089]) {
    box(materials.dark, x, 4.65, 574.8, 13.7, 8.7, 0.85);
    box(materials.glass, x, 4.5, 574.25, 12.8, 8.0, 0.12);
    box(materials.rail, x, 4.6, 574.05, 0.13, 8.0, 0.10);
  }
  // Cantilevered entrance roof and geometric supports sit behind the forecourt.
  box(materials.white, 1055, 10.1, 566, 140, 0.55, 20);
  box(materials.teal, 1055, 9.73, 556.3, 139, 0.35, 0.32);
  for (const x of [995, 1117]) {
    box(materials.rail, x, 5.1, 563, 0.75, 10, 0.75, 0, 0, 0.14);
    collider(x, 563, 0.9, 1.6);
  }
  // Flat rooftop clerestories catch the low coastal sun.
  for (let x = 1008; x <= 1098; x += 18) {
    box(materials.dark, x, 25.45, 650, 11, 2.4, 85);
    box(materials.glass, x, 26.72, 650, 10.2, 0.2, 83, 0, 0.12);
  }

  // The platform straddles the line; the elevated bridge reaches the main hall.
  box(materials.concrete, 921.7, 13.8, 650, 15.2, 1.9, 144);
  box(materials.cream, 921.7, 14.81, 650, 15.4, 0.17, 144);
  box(materials.concrete, 899.4, 13.8, 650, 10.1, 1.9, 144);
  box(materials.cream, 899.4, 14.81, 650, 10.3, 0.17, 144);
  box(materials.yellow, 914.43, 14.92, 650, 0.55, 0.035, 140);
  box(materials.yellow, 904.1, 14.92, 650, 0.55, 0.035, 140);
  box(materials.concrete, 979, 14.2, 650, 108, 1.2, 14);
  box(materials.cream, 979, 14.88, 650, 108, 0.16, 14);
  for (const z of [643.3, 656.7]) {
    box(materials.glass, 979, 17, z, 108, 4, 0.20);
    box(materials.white, 979, 19.25, z, 108, 0.34, 0.35);
    for (let x = 930; x < 1032; x += 10.5) box(materials.white, x, 17, z, 0.22, 4.6, 0.24);
  }
  box(materials.white, 979, 19.55, 650, 111, 0.42, 16);
  for (const x of [943, 962]) {
    box(materials.concrete, x, 6.8, 650, 1.7, 13.5, 2.2);
    collider(x, 650, 0.85, 1.1);
  }
  // Folded butterfly roof over the station, with slender repeated supports.
  for (const side of [-1, 1]) {
    box(materials.white, 911 + side * 10.1, 20.1, 650, 21, 0.48, 155, 0, side * 0.12);
    box(materials.teal, 911 + side * 20.6, 21.3, 650, 0.42, 0.65, 155);
  }
  for (const x of [895, 927]) for (let z = 585; z <= 715; z += 26) {
    box(materials.rail, x, 17.3, z, 0.42, 4.7, 0.42);
    box(materials.glow, x < 910 ? x + 2 : x - 2, 19.7, z, 3.4, 0.10, 0.35);
  }
  for (let z = 595; z < 718; z += 32) {
    box(materials.teal, 922.4, 15.5, z, 1.2, 0.34, 5.4);
    box(materials.dark, 923.0, 16, z, 0.18, 1.0, 5.4);
    for (const dz of [-1.9, 1.9]) box(materials.dark, 922.4, 15.2, z + dz, 0.8, 0.5, 0.22);
  }

  function textMaterial(title, subtitle = '', width = 1536, height = 256) {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#123b42'; ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#cceb85'; ctx.fillRect(0, height - 12, width, 12);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f2f5e8'; ctx.font = `600 ${Math.floor(height * (subtitle ? 0.45 : 0.55))}px Arial,sans-serif`;
    ctx.fillText(title, width / 2, height * (subtitle ? 0.39 : 0.48), width * 0.94);
    if (subtitle) {
      ctx.fillStyle = '#a7d8cf'; ctx.font = `500 ${Math.floor(height * 0.16)}px Arial,sans-serif`;
      ctx.fillText(subtitle, width / 2, height * 0.79, width * 0.92);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, toneMapped: false });
  }
  const stationSign = textMaterial('AZURE CENTRAL', 'M1   AZURE LOOP     /     COAST & CROWN');
  add(unitPlane, stationSign, 1056, 18.7, 574.95, 105, 9, 1, Math.PI);
  add(unitPlane, stationSign, 929.1, 17.8, 614, 20, 3.35, 1, Math.PI / 2);
  add(unitPlane, stationSign, 929.1, 17.8, 691, 20, 3.35, 1, Math.PI / 2);
  const wayfinding = textMaterial('M1', 'AZURE LOOP', 256, 256);
  for (const x of [986, 1141]) {
    box(materials.teal, x, 5.9, 573, 6, 11.6, 3);
    add(unitPlane, wayfinding, x, 6.3, 571.45, 5.5, 5.5, 1, Math.PI);
  }

  // A large, functional station clock anchors the centre of the entrance.
  const clockCanvas = document.createElement('canvas');
  clockCanvas.width = clockCanvas.height = 512;
  const cc = clockCanvas.getContext('2d');
  cc.fillStyle = '#163c43'; cc.fillRect(0, 0, 512, 512);
  cc.strokeStyle = '#d9e2cd'; cc.lineWidth = 10; cc.beginPath(); cc.arc(256, 256, 234, 0, Math.PI * 2); cc.stroke();
  cc.fillStyle = '#edf0dc'; cc.textAlign = 'center'; cc.textBaseline = 'middle'; cc.font = '500 45px Arial';
  for (let n = 1; n <= 12; n++) { const a = n / 12 * Math.PI * 2; cc.fillText(String(n), 256 + Math.sin(a) * 188, 256 - Math.cos(a) * 188); }
  const clockTexture = new THREE.CanvasTexture(clockCanvas); clockTexture.colorSpace = THREE.SRGBColorSpace;
  const clock = new THREE.Group(); clock.name = 'Azure station clock'; clock.position.set(1056, 30.9, 574.5); clock.rotation.y = Math.PI; group.add(clock);
  const clockFace = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 9.2), new THREE.MeshBasicMaterial({ map: clockTexture, toneMapped: false })); clock.add(clockFace);
  box(materials.cream, 1056, 29.8, 578.2, 12, 12, 5.5);
  box(materials.teal, 1056, 36.1, 578.2, 13.8, 0.7, 7);
  function hand(length, width, z) { const geometry = new THREE.BoxGeometry(width, length, 0.08); geometry.translate(0, length * 0.37, z); const m = new THREE.Mesh(geometry, materials.glow); clock.add(m); return m; }
  const minuteHand = hand(3.0, 0.12, 0.10);
  const hourHand = hand(2.0, 0.22, 0.17);

  // Flush static scenery into material/geometry instance batches.
  for (const { geometry, material, matrices } of batches.values()) {
    const instance = new THREE.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((matrix, i) => instance.setMatrixAt(i, matrix));
    instance.instanceMatrix.needsUpdate = true;
    instance.castShadow = material !== materials.glow && material !== materials.yellow;
    instance.receiveShadow = true;
    instance.computeBoundingSphere();
    group.add(instance);
  }

  // A car has six merged material surfaces, shared between all four carriages.
  const carBags = new Map();
  function part(geometry, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
    scratch.position.set(x, y, z); scratch.rotation.set(rx, ry, rz); scratch.scale.set(sx, sy, sz); scratch.updateMatrix();
    const g = geometry.clone().applyMatrix4(scratch.matrix);
    const flat = g.index ? g.toNonIndexed() : g;
    if (!carBags.has(material)) carBags.set(material, []);
    carBags.get(material).push(flat);
    if (flat !== g) g.dispose();
  }
  const pb = (mat, x, y, z, w, h, d) => part(unitBox, mat, x, y, z, w, h, d);
  const profile = new THREE.Shape();
  profile.moveTo(-1.55, 0.8); profile.lineTo(1.55, 0.8);
  profile.quadraticCurveTo(1.78, 0.8, 1.78, 1.15); profile.lineTo(1.78, 2.95);
  profile.quadraticCurveTo(1.78, 3.68, 1.10, 3.68); profile.lineTo(-1.10, 3.68);
  profile.quadraticCurveTo(-1.78, 3.68, -1.78, 2.95); profile.lineTo(-1.78, 1.15);
  profile.quadraticCurveTo(-1.78, 0.8, -1.55, 0.8);
  const bodyGeometry = new THREE.ExtrudeGeometry(profile, { depth: 17.4, bevelEnabled: true, bevelThickness: 0.27, bevelSize: 0.10, bevelSegments: 3, steps: 1, curveSegments: 6 });
  bodyGeometry.translate(0, 0, -8.7);
  part(bodyGeometry, materials.white); bodyGeometry.dispose();
  pb(materials.dark, 0, 0.72, 0, 2.8, 0.50, 16.1);
  for (const z of [-5.7, 5.7]) {
    pb(materials.dark, 0, 0.48, z, 2.9, 0.33, 2.0);
    for (const x of [-1.34, 1.34]) part(unitCylinder, materials.rubber, x, 0.52, z, 0.52, 0.30, 0.52, 0, 0, Math.PI / 2);
  }
  for (const x of [-1.895, 1.895]) {
    pb(materials.teal, x, 1.42, 0, 0.025, 0.42, 16.7);
    for (const z of [-6.5, -1.3, 1.3, 6.5]) pb(materials.trainWindow, x, 2.62, z, 0.035, 1.18, 1.95);
    for (const z of [-3.85, 3.85]) {
      pb(materials.dark, x, 2.02, z, 0.045, 2.35, 2.14);
      pb(materials.white, x * 1.006, 2.04, z, 0.035, 2.22, 1.99);
      for (const dz of [-0.52, 0.52]) pb(materials.trainWindow, x * 1.02, 2.56, z + dz, 0.026, 1.08, 0.75);
      pb(materials.dark, x * 1.02, 2.05, z, 0.025, 2.12, 0.035);
    }
  }
  // Rounded ends, large cab windscreens and inter-car flexible connections.
  for (const z of [-9.0, 9.0]) {
    pb(materials.trainWindow, 0, 2.62, z, 2.80, 1.08, 0.035);
    pb(materials.teal, 0, 1.40, z, 2.92, 0.43, 0.035);
    pb(materials.dark, 0, 0.90, z, 1.20, 0.33, 0.85);
  }
  for (const z of [-4.2, 4.2]) {
    pb(materials.dark, 0, 3.88, z, 2.4, 0.34, 2.5);
    for (let zz = z - 0.9; zz <= z + 0.95; zz += 0.3) pb(materials.white, 0, 4.06, zz, 2.15, 0.05, 0.06);
  }
  const carSurfaces = [];
  for (const [material, geometries] of carBags) {
    const merged = new THREE.BufferGeometry();
    for (const attribute of ['position', 'normal', 'uv']) {
      const length = geometries.reduce((n, g) => n + g.getAttribute(attribute).array.length, 0);
      const array = new Float32Array(length); let offset = 0;
      for (const geometry of geometries) { const values = geometry.getAttribute(attribute).array; array.set(values, offset); offset += values.length; }
      merged.setAttribute(attribute, new THREE.BufferAttribute(array, attribute === 'uv' ? 2 : 3));
    }
    merged.computeBoundingSphere(); geometries.forEach(geometry => geometry.dispose());
    carSurfaces.push({ geometry: merged, material });
  }
  const train = new THREE.Group(); train.name = 'M1 Azure Loop • four-car metro'; group.add(train);
  const carriages = [];
  for (let i = 0; i < 4; i++) {
    const carriage = new THREE.Group(); carriage.name = `Metro carriage ${i + 1}`;
    for (const { geometry, material } of carSurfaces) { const mesh = new THREE.Mesh(geometry, material); mesh.castShadow = true; mesh.receiveShadow = true; carriage.add(mesh); }
    train.add(carriage); carriages.push(carriage);
  }
  for (const [index, direction, material] of [[0, 1, materials.glow], [3, -1, materials.red]]) {
    const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.52, 0.17, 0.09), material, 2);
    for (let i = 0; i < 2; i++) { scratch.position.set(i ? 1.05 : -1.05, 1.13, direction * 9.04); scratch.rotation.set(0, 0, 0); scratch.scale.set(1, 1, 1); scratch.updateMatrix(); lamps.setMatrixAt(i, scratch.matrix); }
    carriages[index].add(lamps);
  }
  const routeSign = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.32), textMaterial('M1  AZURE LOOP', '', 1024, 128));
  routeSign.position.set(0, 3.38, 9.05); carriages[0].add(routeSign);
  let distance = 1214;
  let clockTime = 10 * 60 + 10;
  function placeTrain() {
    for (let i = 0; i < carriages.length; i++) {
      const p = pointAt(distance - i * 19.6);
      carriages[i].position.set(p.x, 14.11, p.z);
      carriages[i].rotation.y = p.heading;
    }
  }
  function update(dt, time = 0, nightAmount = 0) {
    const step = Number.isFinite(dt) ? Math.max(0, Math.min(dt, 0.2)) : 0;
    if (step > 0) { distance = (distance + step * 25) % loopLength; clockTime += step / 12; placeTrain(); }
    minuteHand.rotation.z = -(clockTime % 60) / 60 * Math.PI * 2;
    hourHand.rotation.z = -(clockTime % 720) / 720 * Math.PI * 2;
    const night = Number.isFinite(nightAmount) ? THREE.MathUtils.clamp(nightAmount, 0, 1) : 0;
    materials.glow.emissiveIntensity = 0.55 + night * 2.4;
    materials.glass.emissiveIntensity = night * 0.20;
    materials.trainWindow.emissiveIntensity = 0.04 + night * 0.42;
  }
  placeTrain(); update(0, 0, 0);
  const landmarks = [{ id: 'station', name: 'Azure Central', kind: 'station', x: 1050, z: 650, arrival: { x: 1030, z: 505, heading: 0 }, description: 'A grand coastal rail terminal with an elevated concourse and a moving four-car Azure Loop metro.' }];
  return { colliders, landmarks, update, group, trains: [train] };
}
