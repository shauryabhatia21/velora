import * as THREE from './vendor/three.module.js';

/** A driveable airport district. Aircraft are scenery; the player keeps car control. */
export function createAirport(scene) {
  const group = new THREE.Group();
  group.name = 'Velora International Airport';
  scene.add(group);
  const buildings = new THREE.Group();
  group.add(buildings);
  const colliders = [], aircraft = [];
  const standard = (color, extra = {}) => new THREE.MeshStandardMaterial({color, roughness:.62, ...extra});
  const mats = {
    white:standard('#eeeae0',{metalness:.25,roughness:.3}),
    stone:standard('#c3c6c2'),
    metal:standard('#75858a',{metalness:.75,roughness:.32}),
    glass:standard('#335d6b',{metalness:.55,roughness:.2}),
    dark:standard('#1c2b32',{roughness:.7}),
    asphalt:standard('#465355',{roughness:.94}),
    concrete:standard('#aeb9b1',{roughness:.92}),
    blue:standard('#214e63',{metalness:.32,roughness:.38}),
    lime:standard('#c8e870',{metalness:.2,roughness:.4}),
    yellow:standard('#e2c570'),
    foliage:standard('#6d805a',{roughness:1}),
    light:standard('#fcf2d3',{emissive:'#ffe9bd',emissiveIntensity:.65}),
    blueLight:standard('#71c8ed',{emissive:'#4da9ff',emissiveIntensity:1}),
    red:standard('#f74b50',{emissive:'#ff2339',emissiveIntensity:.8}),
    green:standard('#6ae9b7',{emissive:'#45f0a0',emissiveIntensity:.7}),
  };
  const boxGeometry = new THREE.BoxGeometry(1,1,1);
  function mesh(geometry,material,x=0,y=0,z=0,parent=buildings) {
    const object=new THREE.Mesh(geometry,material);
    object.position.set(x,y,z);object.castShadow=true;object.receiveShadow=true;parent.add(object);
    return object;
  }
  function box(w,h,d,material,x,y,z,parent=buildings) {
    const object=mesh(boxGeometry,material,x,y,z,parent);object.scale.set(w,h,d);return object;
  }
  function cylinder(radius,height,material,x,y,z,parent=buildings,sides=16) {
    return mesh(new THREE.CylinderGeometry(radius,radius,height,sides),material,x,y,z,parent);
  }
  function prism(points,thickness,material,parent=buildings) {
    // Extrude a planar XY/Z polygon vertically; used for swept wings and roofs.
    let signedArea=0;for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];signedArea+=a[0]*b[2]-b[0]*a[2];}
    if(signedArea>0)points=[...points].reverse();
    const positions=[],indices=[],n=points.length;
    for(const dy of [-thickness/2,thickness/2])for(const p of points)positions.push(p[0],p[1]+dy,p[2]);
    for(let i=1;i<n-1;i++){indices.push(0,i+1,i,n,n+i,n+i+1);}
    for(let i=0;i<n;i++){const j=(i+1)%n;indices.push(i,j,n+i,j,n+j,n+i);}
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setIndex(indices);geometry.computeVertexNormals();
    return mesh(geometry,material,0,0,0,parent);
  }
  function textMaterial(title,subtitle='',color='#eef5e9',background=null) {
    if(typeof document==='undefined')return null;
    const short=title.length<=3;
    const canvas=document.createElement('canvas');canvas.width=short?256:1024;canvas.height=192;
    const c=canvas.getContext('2d');
    if(background){c.fillStyle=background;c.fillRect(0,0,canvas.width,192);}
    c.textAlign='center';c.fillStyle=color;c.font=`700 ${short?(subtitle?90:135):66}px Arial`;c.fillText(title,canvas.width/2,short?(subtitle?100:145):(subtitle?83:118));
    if(subtitle){c.fillStyle='#bbd0cc';c.font='25px Arial';c.fillText(subtitle,canvas.width/2,153);}
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({map:texture,transparent:true,alphaTest:.025,side:THREE.DoubleSide,depthWrite:false});
  }
  function label(material,w,h,x,y,z,rotationY=0,parent=buildings) {
    if(!material)return null;
    const object=mesh(new THREE.PlaneGeometry(w,h),material,x,y,z,parent);object.rotation.y=rotationY;object.castShadow=false;return object;
  }

  // Level pavements connect to the city road at x=1500, z=300 and z=100.
  box(130,.08,246,mats.asphalt,1475,.025,300);
  box(352,.08,850,mats.concrete,1795,.026,350);
  box(72,.08,1430,mats.concrete,2020,.025,200);
  box(66,.035,1400,mats.asphalt,2020,.0655,200);
  box(548,.08,29,mats.asphalt,1760,.035,100);
  box(29,.08,1110,mats.asphalt,1880,.035,220);
  box(166,.08,28,mats.asphalt,1950,.035,670);
  box(166,.08,28,mats.asphalt,1950,.035,-275);
  box(520,.012,.5,mats.yellow,1760,.088,100);
  box(.5,.012,1090,mats.yellow,1880,.088,220);
  box(144,.012,.5,mats.yellow,1950,.088,670);
  box(144,.012,.5,mats.yellow,1950,.088,-275);
  for(const x of [1989,2051])box(1,.014,1360,mats.white,x,.109,200);
  for(let z=-420;z<=820;z+=85)box(1.7,.014,32,mats.white,2020,.109,z);
  for(const z of [-447,847])for(const offset of [-25,-18,-11,11,18,25])box(3.6,.014,42,mats.white,2020+offset,.109,z);
  for(const z of [-300,700])for(const x of [2000,2040])box(4.5,.014,45,mats.white,x,.109,z);
  const runway18=textMaterial('18','', '#f8f8e9');
  const runway36=textMaterial('36','', '#f8f8e9');
  const northNumber=label(runway18,22,10,2020,.115,765);
  const southNumber=label(runway36,22,10,2020,.115,-365);
  if(northNumber)northNumber.rotation.set(-Math.PI/2,0,Math.PI);
  if(southNumber)southNumber.rotation.set(-Math.PI/2,0,0);
  const lampGeo=new THREE.SphereGeometry(.45,7,5);
  for(let z=-485;z<=885;z+=65)for(const x of [1984,2056])mesh(lampGeo,mats.light,x,.62,z);
  for(let x=1505;x<2010;x+=38)for(const z of [84,116])mesh(lampGeo,mats.blueLight,x,.55,z);
  for(let z=-315;z<=750;z+=60)for(const x of [1864,1896])mesh(lampGeo,mats.blueLight,x,.55,z);
  for(const z of [-490,890])for(let x=1991;x<=2049;x+=7)mesh(lampGeo,z<0?mats.green:mats.red,x,.4,z);

  // Terminal: a folded roof, shaded west facade, glass atrium and covered arrivals.
  box(120,20,180,mats.stone,1600,10.1,300);
  box(1,15,174,mats.glass,1539.35,11.5,300);
  box(1,15,174,mats.glass,1660.65,11.5,300);
  box(118,15,.7,mats.glass,1600,11.5,209.6);
  box(118,15,.7,mats.glass,1600,11.5,390.4);
  for(let z=214;z<=386;z+=12){box(.8,17,.6,mats.white,1538.7,11,z);box(.8,17,.6,mats.white,1661.2,11,z);}
  for(const y of [4,10,17]){box(.9,.35,174,mats.metal,1538.5,y,300);box(.9,.35,174,mats.metal,1661.3,y,300);}
  prism([[1529,21.5,203],[1600,28,203],[1600,28,397],[1529,21.5,397]],1.2,mats.white);
  prism([[1600,28,203],[1671,21.5,203],[1671,21.5,397],[1600,28,397]],1.2,mats.white);
  box(116,1,160,mats.dark,1600,20.5,300);
  box(38,.8,192,mats.white,1522,9.6,300);
  box(30,.14,184,mats.blue,1521,10.08,300);
  for(const z of [212,246,354,388]){
    cylinder(.42,9,mats.metal,1507,4.55,z);
    box(10,.32,.45,mats.metal,1512,9,z);
    colliders.push({x:1507,z,halfX:.6,halfZ:.6});
  }
  box(13,.23,184,mats.stone,1532.5,.11,300);
  box(.4,5,19,mats.dark,1538.1,2.7,300);
  for(const z of [295,300,305])box(.48,4.8,.12,mats.metal,1537.85,2.6,z);
  label(textMaterial('VELORA INTERNATIONAL','COAST & CROWN  /  TERMINAL 01'),94,13.5,1538,14.8,300,-Math.PI/2);
  colliders.push({x:1600,z:300,halfX:61,halfZ:91});

  // Arrival lanes and parking keep the central east-west access open.
  for(const z of [219,381]){
    box(22,.45,37,mats.stone,1476,.25,z);
    box(19,.5,34,mats.foliage,1476,.65,z);
    for(const x of [1470,1482])cylinder(.24,5,mats.metal,x,2.7,z);
    colliders.push({x:1476,z,halfX:11,halfZ:18.5});
  }
  for(const x of [1425,1485])for(const z of [197,211,225,239,361,375,389,403])box(14,.015,.28,mats.white,x,.078,z);
  for(const x of [1450,1495])for(let z=190;z<=410;z+=18){if(z>265&&z<335)continue;box(.3,.015,9,mats.white,x,.08,z);}
  for(const z of [196,404]){
    cylinder(.35,15,mats.metal,1480,7.5,z);box(13,.35,.45,mats.metal,1480,15,z);
    for(const x of [1474,1486])box(2,.22,1.3,mats.light,x,14.8,z);
  }
  for(const z of [240,355]){
    box(4,1.5,4,mats.blue,1515,.85,z);
    label(textMaterial(z<300?'ARRIVALS':'DEPARTURES','', '#d4ee96','#203b42'),14,2.8,1514.5,4.3,z,-Math.PI/2);
  }

  // Two transparent elevated jet bridges lead to nose-in passenger stands.
  for(const [z,number] of [[245,'01'],[355,'02']]){
    box(49,4.4,5.8,mats.blue,1685,6.2,z);
    box(48,2.8,.12,mats.glass,1685,6.6,z-2.96);
    box(48,2.8,.12,mats.glass,1685,6.6,z+2.96);
    box(50,.3,6.3,mats.white,1685,8.55,z);
    for(let x=1665;x<1710;x+=6)for(const dz of [-3,3])box(.2,3,.14,mats.white,x,6.6,z+dz);
    cylinder(.55,4.1,mats.metal,1696,2.1,z);
    box(7,5,7,mats.dark,1712,5.9,z);
    label(textMaterial(number,'GATE', '#d5ee8e','#244957'),5,3.8,1662,12,z,Math.PI/2);
    box(88,.015,.45,mats.yellow,1744,.08,z);
    box(.45,.015,38,mats.yellow,1778,.08,z);
  }
  for(const z of [180,470,625]){
    cylinder(.4,24,mats.metal,1838,12,z);
    box(12,.5,1,mats.metal,1838,24,z);
    for(const x of [1833,1838,1843])box(2.1,.6,1.6,mats.light,x,23.8,z);
  }

  // Control tower and maintenance hangar remain visible across the district.
  box(19,54,19,mats.stone,1720,27,800);
  box(6,50,.5,mats.blue,1720,26,790.1);
  for(const y of [9,19,29,39,49])box(20,.8,20,mats.white,1720,y,800);
  cylinder(17,11,mats.glass,1720,60,800,buildings,8);
  cylinder(18.4,1.2,mats.white,1720,54.5,800,buildings,8);
  cylinder(20,1.7,mats.white,1720,66.2,800,buildings,8);
  for(let i=0;i<8;i++){const a=i/8*Math.PI*2;cylinder(.32,11,mats.metal,1720+Math.sin(a)*16.8,60,800+Math.cos(a)*16.8);}
  cylinder(.4,13,mats.metal,1720,73,800);mesh(new THREE.SphereGeometry(.8,8,6),mats.red,1720,80,800);
  box(16,1,2,mats.metal,1720,75,800);
  colliders.push({x:1720,z:800,halfX:11,halfZ:11});
  box(150,31,110,mats.stone,1820,15.5,-700);
  box(132,24,.5,mats.blue,1820,12.3,-644.6);
  for(let x=1760;x<=1880;x+=12)box(.45,24,.8,mats.metal,x,12.4,-644.2);
  prism([[1742,31,-758],[1820,38,-758],[1820,38,-642],[1742,31,-642]],1,mats.white);
  prism([[1820,38,-758],[1898,31,-758],[1898,31,-642],[1820,38,-642]],1,mats.white);
  label(textMaterial('VELORA AIR','ENGINEERING  /  HANGAR 02'),72,12,1820,27,-643.8);
  box(166,.08,86,mats.concrete,1820,.025,-602);
  colliders.push({x:1820,z:-700,halfX:76,halfZ:56});

  const airline=textMaterial('VELORA AIR','', '#1b5060');
  function passengerJet() {
    const jet=new THREE.Group();jet.name='Velora Air · V-220';
    const body=new THREE.Group();jet.add(body);
    const gear=new THREE.Group();jet.add(gear);
    const profile=[[-22,.15],[-19,1.1],[-14,2.15],[-9,2.5],[12,2.5],[16,2.2],[19,1.45],[21,.55],[21.8,.05]];
    const fuselage=new THREE.LatheGeometry(profile.map(([z,r])=>new THREE.Vector2(r,z)),32);fuselage.rotateX(Math.PI/2);
    mesh(fuselage,mats.white,0,4.7,0,body);
    for(const side of [-1,1]){
      box(.055,.42,25,mats.blue,side*2.43,4.15,1,body);
      box(.06,.14,25,mats.lime,side*2.47,4.44,1,body);
      for(let z=-10;z<=13;z+=1.15)box(.075,.47,.42,mats.dark,side*2.41,5.35,z,body);
      label(airline,15,2.15,side*2.34,6.0,3.6,side*Math.PI/2,body);
      for(const z of [-10.8,13.4]){box(.065,1.65,.85,mats.stone,side*2.37,4.85,z,body);box(.08,.4,.42,mats.dark,side*2.42,5.3,z,body);}
      const cockpit=box(.08,.68,2.4,mats.dark,side*1.34,6.04,18.1,body);cockpit.rotation.y=side*.33;cockpit.rotation.z=side*.35;
      prism([[side*2,4.15,5],[side*19.8,4.3,-4.9],[side*20.6,4.4,-7.1],[side*8,4.05,-7.2],[side*2,4,-6.1]],.28,mats.white,body);
      const flap=box(12,.07,.18,mats.metal,side*12.6,4.29,-6.65,body);flap.rotation.y=side*.035;
      const winglet=box(.16,3.2,1.8,mats.blue,side*20.45,5.8,-6.25,body);winglet.rotation.z=side*-.15;
      mesh(new THREE.SphereGeometry(.23,7,5),side<0?mats.red:mats.green,side*20.6,4.65,-6.5,body);
      prism([[side*.8,5.25,-15],[side*7.8,5.6,-18.4],[side*8.1,5.6,-20.5],[side*1,5.15,-19.4]],.22,mats.white,body);
      const engineProfile=[[-2.5,.77],[-1.5,1.08],[1.7,1.2],[2.35,1.02]];
      const engineGeo=new THREE.LatheGeometry(engineProfile.map(([z,r])=>new THREE.Vector2(r,z)),24);engineGeo.rotateX(Math.PI/2);
      mesh(engineGeo,mats.white,side*6.3,2.8,.7,body);
      box(.6,1.2,2,mats.metal,side*6.3,3.75,-.3,body);
      mesh(new THREE.CircleGeometry(.98,24),mats.dark,side*6.3,2.8,3.065,body);
      mesh(new THREE.TorusGeometry(1.02,.105,8,24),mats.metal,side*6.3,2.8,3.08,body);
      for(let n=0;n<10;n++){const a=n/10*Math.PI*2;const blade=box(.12,.73,.065,mats.metal,side*6.3+Math.sin(a)*.5,2.8+Math.cos(a)*.5,3.12,body);blade.rotation.z=-a-.18;}
      mesh(new THREE.SphereGeometry(.25,10,8),mats.metal,side*6.3,2.8,3.17,body);
    }
    // Swept vertical fin, extruded across X instead of using a flat decal.
    const finGeo=new THREE.BufferGeometry();
    const finPts=[[-.16,5.3,-14],[-.16,12.9,-19],[-.16,12.9,-21.5],[-.16,5.3,-20],[.16,5.3,-14],[.16,12.9,-19],[.16,12.9,-21.5],[.16,5.3,-20]];
    finGeo.setAttribute('position',new THREE.Float32BufferAttribute(finPts.flat(),3));finGeo.setIndex([0,2,1,0,3,2,4,5,6,4,6,7,0,1,4,1,5,4,1,2,5,2,6,5,2,3,6,3,7,6,3,0,7,0,4,7].reverse());finGeo.computeVertexNormals();mesh(finGeo,mats.blue,0,0,0,body);
    for(const side of [-1,1]){const stripe=box(.025,4.2,.65,mats.lime,side*.172,9.1,-18.6,body);stripe.rotation.x=-.48;}
    mesh(new THREE.SphereGeometry(.23,7,5),mats.red,0,7.24,-1,body);
    mesh(new THREE.SphereGeometry(.23,7,5),mats.light,0,5.1,-22,body);
    for(const [x,z] of [[0,12],[-2.15,-3.8],[2.15,-3.8]]){
      cylinder(.13,1.7,mats.metal,x,1.65,z,gear,8);
      for(const side of [-1,1]){const wheel=cylinder(.58,.32,mats.dark,x+side*.35,.6,z,gear,14);wheel.rotation.z=Math.PI/2;}
    }
    batch(body);batch(gear);
    jet.userData.gear=gear;
    return jet;
  }
  const parkedA=passengerJet(),parkedB=passengerJet(),flying=passengerJet();
  parkedA.position.set(1740,.065,245);parkedA.rotation.y=-Math.PI/2;
  parkedB.position.set(1740,.065,355);parkedB.rotation.y=-Math.PI/2;
  group.add(parkedA,parkedB,flying);aircraft.push(parkedA,parkedB,flying);
  colliders.push({x:1740,z:245,halfX:23,halfZ:21},{x:1740,z:355,halfX:23,halfZ:21});
  // Ground-service equipment makes the stands feel occupied.
  for(const [x,z] of [[1766,220],[1770,388],[1690,405]]){
    box(3.4,2.1,6.6,mats.white,x,1.8,z);box(3.5,.65,2,mats.blue,x,2.5,z+1.7);
    for(const dx of [-1.65,1.65])for(const dz of [-2.15,2.15]){const w=cylinder(.54,.33,mats.dark,x+dx,.57,z+dz);w.rotation.z=Math.PI/2;}
    box(3.45,.23,5.6,mats.lime,x,1.7,z);
    box(3.3,.13,2.4,mats.glass,x,2.93,z+1.6);
  }
  for(const [x,z] of [[1780,225],[1780,395]])for(let n=0;n<3;n++){box(2.1,1.15,2.7,mats.metal,x+n*3,1,z);box(2.3,.3,2.9,mats.blue,x+n*3,.4,z);}
  batch(buildings);

  // A continuous circuit approaches from the south, touches down, accelerates,
  // then climbs from the north runway end. Its initial position is above the terminal.
  const flightCurve=new THREE.CatmullRomCurve3([
    [1740,110,380],[1600,140,100],[1450,155,-450],[1640,130,-1050],
    [1900,65,-1150],[2020,12,-750],[2020,.065,-420],[2020,.065,0],
    [2020,6,430],[2020,45,820],[2000,125,1200],[1740,175,1400],
    [1500,165,1100],[1530,130,700],
  ].map(p=>new THREE.Vector3(...p)),true,'centripetal');
  flightCurve.arcLengthDivisions=700;flightCurve.updateArcLengths();
  let flightTime=0;
  const point=new THREE.Vector3(),tangent=new THREE.Vector3(),nextTangent=new THREE.Vector3();
  function update(dt,time,nightAmount=0){
    flightTime+=Math.max(0,Math.min(dt||0,.1));
    const u=(flightTime/132)%1;
    flightCurve.getPointAt(u,point);flightCurve.getTangentAt(u,tangent);flightCurve.getTangentAt((u+.004)%1,nextTangent);
    const heading=Math.atan2(tangent.x,tangent.z),nextHeading=Math.atan2(nextTangent.x,nextTangent.z);
    let turn=nextHeading-heading;if(turn>Math.PI)turn-=2*Math.PI;if(turn< -Math.PI)turn+=2*Math.PI;
    const altitude=Math.max(.065,point.y);
    flying.position.set(point.x,altitude,point.z);
    flying.rotation.set(altitude<1?0:-Math.atan2(tangent.y,Math.hypot(tangent.x,tangent.z)),heading,altitude<8?0:THREE.MathUtils.clamp(-turn*6,-.28,.28),'YXZ');
    flying.userData.gear.visible=altitude<42;
    const night=THREE.MathUtils.clamp(nightAmount,0,1),blink=Math.sin((time||flightTime)*5.5)>.65?1:0;
    mats.light.emissiveIntensity=.6+night*3.5;mats.blueLight.emissiveIntensity=.8+night*3.5;
    mats.red.emissiveIntensity=.8+night*1.8+blink*1.2;mats.green.emissiveIntensity=.8+night*2;
    mats.glass.emissive.set('#a9c8d1');mats.glass.emissiveIntensity=night*.11;
  }
  update(0,0,0);
  return {
    group,colliders,aircraft,update,
    landmarks:[{id:'airport',name:'Velora International Airport',kind:'airport',x:1600,z:300,arrival:{x:1450,z:300,heading:Math.PI/2},description:'Glass terminal, live aircraft circuit, runway, control tower and apron. Drive in and explore.'}],
  };

  // Merge static pieces without losing the moving jet or retractable gear groups.
  function batch(parent){
    const buckets=new Map();
    for(const child of parent.children){if(!child.isMesh)continue;if(!buckets.has(child.material))buckets.set(child.material,[]);buckets.get(child.material).push(child);}
    for(const [material,children] of buckets){
      if(children.length<2)continue;
      const pos=[],normal=[],uv=[];let includeUv=true;
      for(const child of children){
        child.updateMatrix();const geo=child.geometry.index?child.geometry.toNonIndexed():child.geometry.clone();geo.applyMatrix4(child.matrix);
        pos.push(...geo.attributes.position.array);normal.push(...geo.attributes.normal.array);
        if(geo.attributes.uv)uv.push(...geo.attributes.uv.array);else includeUv=false;
        parent.remove(child);geo.dispose();
      }
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));
      if(includeUv)geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.computeBoundingSphere();mesh(geo,material,0,0,0,parent);
    }
  }
}
