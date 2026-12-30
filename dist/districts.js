import * as THREE from './vendor/three.module.js';

// Northern destinations. All shared props are instanced; all lettering shares
// one atlas. Driving space is flat and every solid building has a footprint.
export function createDistricts(scene, textures = null, sharedChunks = null) {
  const group=new THREE.Group();group.name='VELORA • Galleria, Skyline & Old Town';scene.add(group);
  const colliders=[];
  const CHUNK_SIZE=512;
  const chunkMap=sharedChunks||new Map();
  const getChunk=(cx,cz)=>{
    const k=`${cx}:${cz}`;
    let c=chunkMap.get(k);
    if(!c){
      const cg=new THREE.Group();cg.name=`Chunk_${cx}_${cz}`;scene.add(cg);
      const dg=new THREE.Group();cg.add(dg);
      c={cx,cz,centerX:(cx+.5)*CHUNK_SIZE,centerZ:(cz+.5)*CHUNK_SIZE,group:cg,detailGroup:dg};
      chunkMap.set(k,c);
    }
    return c;
  };
  let seed=62981;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return(seed>>>0)/4294967296;};
  const range=(a,b)=>a+(b-a)*random();
  const geom={box:new THREE.BoxGeometry(1,1,1),cylinder:new THREE.CylinderGeometry(1,1,1,32),orb:new THREE.IcosahedronGeometry(1,1),roof:new THREE.ConeGeometry(1,1,4)};
  const mats={
    facade:new THREE.MeshStandardMaterial({color:0xffffff,roughness:.74,...(textures?{normalMap:textures.stone.normalMap,roughnessMap:textures.stone.roughnessMap,normalScale:new THREE.Vector2(.3,.3)}:{})}),
    stone:new THREE.MeshStandardMaterial({color:0xe1d4be,roughness:.88,...(textures?{map:textures.stone.map,normalMap:textures.stone.normalMap,roughnessMap:textures.stone.roughnessMap,normalScale:new THREE.Vector2(.4,.4)}:{})}),
    glass:new THREE.MeshStandardMaterial({color:0xaecad2,metalness:.68,roughness:.24,envMapIntensity:1.4,...(textures?{map:textures.curtainGlass.map,roughnessMap:textures.curtainGlass.roughnessMap,normalMap:textures.curtainGlass.normalMap,emissiveMap:textures.curtainGlass.emissiveMap,emissive:0xffd89e,emissiveIntensity:.08}:{})}),
    metal:new THREE.MeshStandardMaterial({color:0x66777b,metalness:.72,roughness:.32}),
    road:new THREE.MeshStandardMaterial({color:0x969b98,roughness:.94,...(textures?{map:textures.asphalt.map,normalMap:textures.asphalt.normalMap,roughnessMap:textures.asphalt.roughnessMap,normalScale:new THREE.Vector2(.26,.26)}:{})}),
    line:new THREE.MeshStandardMaterial({color:0xe9eadc,roughness:.82}),
    dark:new THREE.MeshStandardMaterial({color:0x24323a,roughness:.6}),
    foliage:new THREE.MeshStandardMaterial({color:0xffffff,roughness:.9,side:THREE.DoubleSide,...(textures?{map:textures.foliage.map,roughnessMap:textures.foliage.roughnessMap}:{})}),
    wood:new THREE.MeshStandardMaterial({color:0x9b8668,roughness:.92,...(textures?{map:textures.wood.map,normalMap:textures.wood.normalMap,roughnessMap:textures.wood.roughnessMap}:{})}),
    roof:new THREE.MeshStandardMaterial({color:0xd08962,roughness:.9,...(textures?{map:textures.roofTile.map,normalMap:textures.roofTile.normalMap,roughnessMap:textures.roofTile.roughnessMap}:{})}),
    car:new THREE.MeshPhysicalMaterial({color:0xffffff,metalness:.65,roughness:.22,clearcoat:1,clearcoatRoughness:.1}),
    light:new THREE.MeshStandardMaterial({color:0xffe7b5,emissive:0xffcc84,emissiveIntensity:.65,roughness:.5}),
  };
  const batches=new Map(),dummy=new THREE.Object3D();
  const add=(geometry,material,x,y,z,sx=1,sy=1,sz=1,ry=0,color=null,rx=0,rz=0)=>{
    const cx=Math.floor(x/CHUNK_SIZE),cz=Math.floor(z/CHUNK_SIZE);
    const isDetail=material===mats.line||material===mats.light||(Math.max(sx,sy,sz)<3.8&&sy<1.1);
    const key=`${cx}:${cz}:${isDetail?1:0}:${geometry.uuid}:${material.uuid}`;
    if(!batches.has(key))batches.set(key,{cx,cz,isDetail,geometry,material,items:[]});
    dummy.position.set(x,y,z);dummy.rotation.set(rx,ry,rz);dummy.scale.set(sx,sy,sz);dummy.updateMatrix();
    batches.get(key).items.push({matrix:dummy.matrix.clone(),color});
  };
  const box=(material,x,y,z,w,h,d,ry=0,color=null)=>add(geom.box,material,x,y,z,w,h,d,ry,color);
  const cylinder=(material,x,y,z,radius,height,ry=0,color=null)=>add(geom.cylinder,material,x,y,z,radius,height,radius,ry,color);
  const collider=(x,z,w,d)=>colliders.push({x,z,halfX:w/2,halfZ:d/2});

  // A single emissive signage atlas, cropped to each sign's physical aspect.
  const atlas=document.createElement('canvas');atlas.width=2048;atlas.height=2048;
  const ctx=atlas.getContext('2d');ctx.fillStyle='#163b40';ctx.fillRect(0,0,2048,2048);
  const signPositions=[],signUV=[],signIndices=[];let slot=0;
  function sign(title,subtitle,x,y,z,w,h,rotation=Math.PI,background='#193d40') {
    if(slot>=32)throw new Error('District sign atlas capacity exceeded');
    const col=slot%4,row=Math.floor(slot/4),px=col*512,py=row*256;
    const ph=Math.max(40,Math.min(248,Math.round(512*h/w)));
    ctx.fillStyle=background;ctx.fillRect(px,py,512,ph);
    ctx.strokeStyle='#b4c0a0';ctx.lineWidth=2;ctx.strokeRect(px+5,py+5,502,ph-10);
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#f7eed9';
    let font=ph*(subtitle?.length ? .48 : .61);
    ctx.font=`600 ${font}px Arial`;
    while(ctx.measureText(title).width>470&&font>10){font-=1;ctx.font=`600 ${font}px Arial`;}
    ctx.fillText(title,px+256,py+ph*(subtitle?.length ? .40 : .51));
    if(subtitle){ctx.fillStyle='#c5d1b6';ctx.font=`500 ${ph*.16}px Arial`;ctx.fillText(subtitle,px+256,py+ph*.78);}
    const base=signPositions.length/3,cs=Math.cos(rotation),sn=Math.sin(rotation);
    for(const [lx,ly] of [[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]])signPositions.push(x+lx*cs,y+ly,z-lx*sn);
    const u0=px/2048,u1=(px+512)/2048,v0=1-(py+ph)/2048,v1=1-py/2048;
    signUV.push(u0,v0,u1,v0,u1,v1,u0,v1);signIndices.push(base,base+1,base+2,base,base+2,base+3);slot++;
  }

  function tree(x,z,size=1) {
    cylinder(mats.wood,x,3.1*size,z,.3*size,6.2*size);
    const green=new THREE.Color().setHSL(range(.2,.26),.23,range(.3,.41)).getHex();
    add(geom.orb,mats.foliage,x,7.1*size,z,3.4*size,3.6*size,3.4*size,random()*6,green);
    add(geom.orb,mats.foliage,x+2*size,6.5*size,z+.4*size,2.5*size,2.7*size,2.5*size,random()*6,green);
    add(geom.orb,mats.foliage,x-1.8*size,6.2*size,z+1.2*size,2.5*size,2.4*size,2.5*size,random()*6,green);
  }
  function planter(x,z,w=6,d=6) {
    box(mats.stone,x,.5,z,w,1,d);
    box(mats.foliage,x,1.05,z,w-.5,.1,d-.5,0,0x687b4c);
  }
  function bench(x,z,ry=0) {
    box(mats.wood,x,.8,z,3.4,.18,1.1,ry);
    box(mats.wood,x-Math.sin(ry)*.5,1.4,z-Math.cos(ry)*.5,3.4,.95,.13,ry);
    for(const s of [-1,1])box(mats.metal,x+Math.cos(ry)*s*1.25,.4,z-Math.sin(ry)*s*1.25,.13,.8,1,ry);
  }
  function lamp(x,z,h=8) {
    cylinder(mats.metal,x,h/2,z,.13,h);
    box(mats.metal,x,h,z,.85,.15,.85);
    box(mats.light,x,h-.13,z,.72,.09,.72);
  }
  function parkedCar(x,z,color,heading=0) {
    const local=(material,lx,y,lz,w,h,d)=>box(material,x+lx*Math.cos(heading)+lz*Math.sin(heading),y,z-lx*Math.sin(heading)+lz*Math.cos(heading),w,h,d,heading,color===null?null:material===mats.car?color:null);
    local(mats.car,0,.73,0,1.86,.55,4.25);local(mats.glass,0,1.12,-.15,1.55,.55,2.25);local(mats.car,0,1.43,-.18,1.54,.09,2.1);
    local(mats.dark,0,.39,0,1.72,.18,3.8);
    for(const side of [-.94,.94])for(const lz of [-1.3,1.3])add(geom.cylinder,mats.dark,x+side*Math.cos(heading)+lz*Math.sin(heading),.43,z-side*Math.sin(heading)+lz*Math.cos(heading),.38,.22,.38,heading,null,0,Math.PI/2);
    for(const side of [-.62,.62]){local(mats.light,side,.76,2.13,.4,.12,.05);local(mats.facade,side,.76,-2.13,.4,.12,.05);}
    collider(x,z,heading===0||heading===Math.PI?2:4.4,heading===0||heading===Math.PI?4.4:2);
  }

  // AZURE GALLERIA: a large retail destination with a curved glass atrium,
  // upper terrace, flagship stores and a genuinely usable parking forecourt.
  box(mats.stone,500,.022,1613,326,.044,246);
  box(mats.road,500,.035,1487,326,.07,54);
  box(mats.stone,500,.12,1520,326,.24,17);
  for(const side of [-1,1])box(mats.stone,500+side*90,.11,1464,145,.22,2);
  // Keep a 24 m clear entry from the access road to the central parking aisle.
  for(const side of [-1,1])box(mats.stone,500+side*89,.16,1510,146,.32,1.1);
  for(let x=347;x<=653;x+=6) {
    if(x>480&&x<520)continue;
    box(mats.line,x,.082,1470,.12,.018,7.3);
    box(mats.line,x,.082,1503,.12,.018,7.3);
  }
  for(const z of [1474,1499]){box(mats.line,411,.082,z,134,.018,.12);box(mats.line,589,.082,z,134,.018,.12);}
  for(let z=1463;z<1512;z+=6)box(mats.line,500,.083,z,.17,.018,2.8);
  for(let x=487;x<=513;x+=3)box(mats.line,x,.255,1515,1.5,.018,6);
  const carPaints=[0xe8e0d0,0x67858c,0x42596c,0xa5684d,0xeee8da,0x6c7864,0x233d4d];
  for(let i=0;i<24;i++) {
    const x=i<12?353+i*10.5:532+(i-12)*10.5;
    if(x>648)continue;
    parkedCar(x,i%2?1470:1503,carPaints[i%carPaints.length],i%2?0:Math.PI);
  }
  // Two pale limestone wings, a deep retail block and a transparent central hall.
  box(mats.facade,395,15,1570,90,30,80,0,0xd9ccb5);
  box(mats.facade,605,15,1570,90,30,80,0,0xe7dcc7);
  box(mats.facade,500,17,1680,300,34,120,0,0xdbd4bf);
  collider(500,1635,300,210);
  box(mats.glass,500,18,1580,116,36,100);
  box(mats.dark,500,1.2,1529.8,115,2.4,.3);
  for(const x of [445,460,475,490,505,520,535,555])box(mats.stone,x,18,1529.3,.6,36,.7);
  for(const y of [6,15,24,33])box(mats.stone,500,y,1529.1,116,.5,.9);
  // Barrel-vault roof assembled from slim strips, creating an airy atrium crown.
  for(let i=0;i<24;i++) {
    const theta=-Math.PI/2+(i+.5)*Math.PI/24;
    const x=500+Math.sin(theta)*58,y=35+Math.cos(theta)*12;
    const length=Math.hypot(58*Math.cos(theta),12*Math.sin(theta))*Math.PI/24*1.025;
    add(geom.box,mats.glass,x,y,1580,length,.26,102,0,null,0,Math.atan2(-12*Math.sin(theta),58*Math.cos(theta)));
  }
  for(let z=1530;z<=1630;z+=20)for(let i=0;i<24;i++) {
    const theta=-Math.PI/2+(i+.5)*Math.PI/24;
    const x=500+Math.sin(theta)*58,y=35+Math.cos(theta)*12;
    const length=Math.hypot(58*Math.cos(theta),12*Math.sin(theta))*Math.PI/24*1.03;
    add(geom.box,mats.stone,x,y+.25,z,length,.23,.4,0,null,0,Math.atan2(-12*Math.sin(theta),58*Math.cos(theta)));
  }
  for(const x of [352,438,562,648])box(mats.stone,x,16,1530,.9,32,2);
  for(const x of [395,605])for(const y of [11,22,30])box(mats.stone,x,y,1529.7,92,.8,1.7);
  for(const wing of [395,605]) {
    box(mats.glass,wing,6,1529.6,84,8,.3);
    box(mats.glass,wing,17,1529.6,84,8,.3);
    box(mats.glass,wing,26,1529.6,84,5,.3);
    for(let x=wing-39;x<=wing+39;x+=13)box(mats.facade,x,15,1529.1,.45,29,1.1,0,0xe9e0cf);
    for(const side of [-1,1])box(mats.glass,wing+side*45.05,15,1570,.14,22,74);
    box(mats.stone,wing,30.4,1570,94,.8,84);
  }
  // Entrance canopy and its thin bronze supports frame the glass doors.
  box(mats.stone,500,11.5,1521,120,1,20);
  box(mats.dark,500,10.9,1520,118,.12,18);
  for(const x of [443,557]){cylinder(mats.metal,x,5.5,1514,.32,11);box(mats.light,x,10.7,1515,.5,.12,9);}
  for(const x of [485,495,505,515]){box(mats.dark,x,4.2,1529.3,.23,8.4,.35);box(mats.metal,x+1,3.7,1528.95,.07,1.2,.08);}
  sign('AZURE GALLERIA','SHOPPING  /  DINING  /  CINEMA',500,26.7,1528.6,89,7.4);
  sign('P  GALLERIA','PARKING  •  WELCOME',519,4.4,1463,14,5);
  cylinder(mats.metal,519,2.1,1463,.12,4.2);
  const stores=[['NOVA','DESIGN & LIFESTYLE'],['ATELIER','CONTEMPORARY FASHION'],['AUREL','WATCHES & JEWELLERY'],['FORM','SPORT & MOVEMENT'],['LUMA','BEAUTY & WELLNESS'],['ORBIT','TECH & SOUND']];
  [363,395,427,573,605,637].forEach((x,i)=>sign(stores[i][0],stores[i][1],x,9.1,1528.8,26,3.3,Math.PI,i%2?'#59605a':'#29464c'));
  // Rooftop cinema and outdoor dining are visible from the skyline road.
  box(mats.dark,588,43,1686,100,18,82);
  box(mats.roof,588,52.3,1686,102,.6,84);
  sign('PRISM CINEMA','IMAX  •  THE BIG SCREEN',588,44,1644.8,76,9);
  for(let x=365;x<450;x+=14)for(let z=1655;z<1710;z+=18){
    cylinder(mats.wood,x,35.2,z,2,1.2);cylinder(mats.metal,x,37,z,.1,4.8);
    add(geom.roof,mats.facade,x,39.8,z,4.4,1,4.4,Math.PI/4,0xe2cfaa);
    for(const side of [-1,1])box(mats.wood,x+side*2.9,35.1,z,1.3,1.2,1.4);
  }
  sign('THE TERRACE','COFFEE  /  KITCHEN  /  VIEWS',405,39,1620,72,7);
  for(const z of [1630,1734])box(mats.metal,405,35.8,z,105,1.8,.12);
  for(const x of [354,454])box(mats.metal,x,35.8,1680,.12,1.8,108);
  for(let x=353;x<650;x+=25)box(mats.light,x,31,1528.8,15,.12,.2);
  for(const x of [337,663])for(const z of [1471,1503,1550,1600,1650,1700]){planter(x,z,7,7);tree(x,z,.9);}
  for(const x of [365,415,585,635]){planter(x,1520,9,5);tree(x,1520,.75);bench(x+9,1519);}
  for(const x of [345,465,535,655])lamp(x,1487,9);

  // Skyline hotels: a tapered office landmark, a rounded hotel and stepped wings.
  function tower(x,z,w,d,h,color,style=0) {
    box(mats.stone,x,.12,z,w+28,.24,d+28);
    box(mats.facade,x,4,z,w+10,8,d+10,0,0xdcd4bf);
    box(mats.glass,x,4.2,z-d/2-5.08,w+4,6,.14);
    box(mats.glass,x,(h+8)/2,z,w,h-8,d);
    collider(x,z,w+10,d+10);
    for(let y=10;y<h;y+=4.5) {
      box(mats.facade,x,y,z,w+.6,.28,d+.6,0,color);
      if(style===1&&Math.floor(y/4.5)%3===0)box(mats.stone,x,y,z-d/2-1.8,w+3,.35,4);
    }
    for(let xx=-w/2;xx<=w/2;xx+=w/8)for(const side of [-1,1])box(mats.facade,x+xx,(h+8)/2,z+side*(d/2+.15),.5,h-8,.3,0,color);
    for(let zz=-d/2;zz<=d/2;zz+=d/8)for(const side of [-1,1])box(mats.facade,x+side*(w/2+.15),(h+8)/2,z+zz,.3,h-8,.5,0,color);
    box(mats.stone,x,h+.5,z,w+3,1,d+3);
    box(mats.facade,x,h+5,z,w*.6,9,d*.6,0,color);
    box(mats.metal,x,h+10,z,w*.5,1,d*.5);
    for(const side of [-1,1])for(let q=-2;q<=2;q++){planter(x+side*(w/2+15),z+q*d/4,5,5);tree(x+side*(w/2+15),z+q*d/4,.7);}
  }
  tower(850,1650,94,112,142,0xd9ddcf);
  tower(1008,1607,80,78,82,0xe6dcc7,1);
  tower(790,1840,96,96,108,0xc2ccc6,1);
  tower(1090,1853,112,92,74,0xd4d7c7);
  // Sapphire Hotel: circular floors with an open, projecting porte-cochere.
  box(mats.stone,1200,.12,1750,139,.24,151);
  cylinder(mats.glass,1200,88,1750,55,176);
  collider(1200,1750,112,112);
  for(let y=4;y<178;y+=4.5)cylinder(mats.stone,1200,y,1750,56,.28);
  for(let i=0;i<24;i++) {
    const angle=i*Math.PI/12;
    cylinder(mats.facade,1200+Math.sin(angle)*55.6,88,1750+Math.cos(angle)*55.6,.24,176,0,0xd6dacc);
  }
  cylinder(mats.stone,1200,178,1750,58,2);
  cylinder(mats.glass,1200,184,1750,39,10);
  cylinder(mats.stone,1200,190,1750,41,1.2);
  box(mats.stone,1200,10,1684,78,1.2,28);
  for(const x of [1164,1236])cylinder(mats.metal,x,4.8,1673,.35,9.6);
  sign('SAPPHIRE','HOTEL  &  RESIDENCES',1200,14,1693.6,64,8);
  sign('CROWN FINANCIAL','THE SKYLINE COLLECTION',850,17,1588.8,76,8);
  for(const x of [750,950,1115,1280])for(const z of [1550,1650,1850]){tree(x,z,1.1);lamp(x+7,z-7,10);}
  box(mats.road,1000,.035,1510,540,.07,56);
  for(let x=747;x<1260;x+=10)if(x<960||x>1040)box(mats.line,x,.082,1528,.12,.02,8);
  for(let i=0;i<12;i++)parkedCar(762+i*42,1527,carPaints[(i+2)%carPaints.length],Math.PI);
  // The arrival plaza remains open directly north of the skyline road.
  box(mats.stone,1000,.09,1480,110,.18,25);
  for(const x of [955,1045]){planter(x,1478,7,7);tree(x,1478,.9);}

  // Old Town: warm individual shopfronts, tiled hip roofs and a market square.
  box(mats.stone,550,.04,2080,760,.08,225);
  box(mats.facade,450,.09,2085,112,.18,205,0,0xc7b995);
  box(mats.facade,550,.095,1980,744,.19,9,0,0xd2c19d);
  const oldPalette=[0xe4bf87,0xc78f70,0xe8d3a7,0xc3b69b,0xe0c8b1,0xc9ab7f,0xe6d5a9,0xd3a984];
  const oldShops=[['CASA','HOME & OBJECTS'],['PANETTO','BAKERY & COFFEE'],['SOLE','HANDMADE GOODS'],['BOTANICA','FLOWERS & GARDEN'],['STUDIO 08','ART & CERAMICS'],['MERCATO','LOCAL MARKET'],['VIA ROMA','ITALIAN KITCHEN'],['VELO','CYCLE & REPAIR']];
  function oldBuilding(x,z,w,d,h,index) {
    const color=oldPalette[index%oldPalette.length];
    box(mats.facade,x,h/2,z,w,h,d,0,color);collider(x,z,w,d);
    add(geom.roof,mats.roof,x,h+3,z,w*.75,6,d*.75,Math.PI/4);
    box(mats.stone,x,h-.25,z,w+1,.6,d+1);
    for(const side of [-1,1])box(mats.stone,x+side*(w/2-.6),h/2,z-d/2-.1,1.2,h,.7);
    box(mats.glass,x,3.4,z-d/2-.05,w-4,5.8,.15);
    for(let xx=-w/2+6;xx<w/2;xx+=7.5)for(let y=10;y<h-2;y+=6) {
      box(mats.dark,x+xx,y,z-d/2-.15,3.1,3.5,.25);
      for(const side of [-1,1])box(mats.facade,x+xx+side*2.1,y,z-d/2-.4,.95,3.8,.4,0,index%2?0x586f69:0x94775a);
      box(mats.stone,x+xx,y-2,z-d/2-.55,3.9,.35,1.1);
      if(index%2===0)box(mats.metal,x+xx,y-1,z-d/2-1.4,4.1,1.3,.09);
    }
    box(mats.facade,x,6.6,z-d/2-2.4,w-2,.22,4.7,0,index%2?0x647c6c:0xcfaf7b);
    for(let xx=-w/2+1;xx<w/2;xx+=3.8)box(mats.stone,x+xx,6.55,z-d/2-2.4,1.7,.24,4.7);
    const label=oldShops[index%oldShops.length];sign(label[0],label[1],x,8,z-d/2-.3,w-3,2.8,Math.PI,index%2?'#5b6a58':'#685345');
    box(mats.roof,x+w*.28,h+4,z+d*.22,2.5,7,2.5);
  }
  const oldSites=[[227,2027,54,65,19],[295,2032,54,75,24],[363,2028,56,67,21],[538,2032,54,74,25],[606,2028,56,65,20],[674,2033,54,77,23],[755,2030,70,70,25],[846,2030,73,70,20]];
  oldSites.forEach((s,i)=>oldBuilding(...s,i));
  // Town hall and clock tower terminate the axial approach from the boulevard.
  box(mats.facade,450,16,2180,84,32,70,0,0xe1cda7);collider(450,2180,84,70);
  add(geom.roof,mats.roof,450,36,2180,64,9,52,Math.PI/4);
  box(mats.facade,450,28,2150,18,56,18,0,0xe7d3ae);collider(450,2150,18,18);
  add(geom.roof,mats.roof,450,59,2150,15,8,15,Math.PI/4);
  cylinder(mats.metal,450,65,2150,.12,6);
  sign('OLD TOWN','THE MARKET SQUARE',450,11,2140.8,65,7,Math.PI,'#786449');
  // Clock face built from geometry so it reads clearly at street distance.
  add(geom.cylinder,mats.stone,450,48,2140.9,5.2,.12,5.2,0,null,Math.PI/2);
  for(let k=0;k<12;k++){const a=k*Math.PI/6;box(mats.dark,450+Math.sin(a)*4.3,48+Math.cos(a)*4.3,2140.77,.3,.7,.08);}
  box(mats.dark,450,49.25,2140.65,.24,2.5,.11);
  add(geom.box,mats.dark,451,47.7,2140.6,2.5,.22,.12,0,null,0,-.3);
  // Fountain, cafe furniture and a central promenade; leave the axial gap open.
  cylinder(mats.stone,450,.45,2087,15,.9);
  cylinder(mats.dark,450,.95,2087,13.5,.15);
  cylinder(mats.glass,450,1.05,2087,13,.08);
  cylinder(mats.stone,450,2.3,2087,2.6,3.2);
  add(geom.orb,mats.stone,450,4.8,2087,1.8,2.6,1.8);
  collider(450,2087,29,29);
  for(const x of [404,496])for(const z of [1984,2050,2125]){planter(x,z,6,6);tree(x,z,.85);lamp(x+7,z,7);}
  for(const x of [420,480])for(const z of [2060,2113])bench(x,z,x<450?-Math.PI/2:Math.PI/2);
  for(const x of [281,346,604,684,770,855]) {
    cylinder(mats.wood,x,1,1985,1.6,1.2);
    cylinder(mats.metal,x,2.4,1985,.07,4.8);
    add(geom.roof,mats.facade,x,4.9,1985,4.2,.8,4.2,Math.PI/4,0xdfd1b1);
    for(const side of [-1,1])box(mats.wood,x+side*2.2,.75,1985,1,1.1,1.1);
  }
  for(let x=190;x<=900;x+=35){if(x>390&&x<510)continue;tree(x,1974,.72);lamp(x+9,1974,7);}
  // Rear gardens, decorative hedges and service buildings fill the silhouette.
  for(const x of [240,310,600,670,750,840]) {
    box(mats.facade,x,11,2151,45,22,45,0,oldPalette[Math.floor(x)%8]);collider(x,2151,45,45);
    add(geom.roof,mats.roof,x,25,2151,34,7,34,Math.PI/4);
    for(const zz of [2112,2190])tree(x,zz,range(.8,1.2));
  }

  const atlasTexture=new THREE.CanvasTexture(atlas);atlasTexture.colorSpace=THREE.SRGBColorSpace;atlasTexture.anisotropy=8;
  const signMaterial=new THREE.MeshStandardMaterial({map:atlasTexture,emissiveMap:atlasTexture,emissive:0xffffff,emissiveIntensity:.035,roughness:.65,side:THREE.DoubleSide});
  const signGeometry=new THREE.BufferGeometry();signGeometry.setAttribute('position',new THREE.Float32BufferAttribute(signPositions,3));signGeometry.setAttribute('uv',new THREE.Float32BufferAttribute(signUV,2));signGeometry.setIndex(signIndices);signGeometry.computeVertexNormals();
  const lettering=new THREE.Mesh(signGeometry,signMaterial);lettering.name='District signage atlas';group.add(lettering);
  for(const {cx,cz,isDetail,geometry,material,items} of batches.values()) {
    const inst=new THREE.InstancedMesh(geometry,material,items.length);
    for(let i=0;i<items.length;i++){inst.setMatrixAt(i,items[i].matrix);if(items[i].color!==null)inst.setColorAt(i,new THREE.Color(items[i].color));}
    inst.instanceMatrix.needsUpdate=true;if(inst.instanceColor)inst.instanceColor.needsUpdate=true;
    inst.receiveShadow=true;inst.castShadow=!isDetail&&material!==mats.road;inst.computeBoundingSphere();
    if(isDetail)inst.layers.set(1);
    const chunk=getChunk(cx,cz);
    (isDetail?chunk.detailGroup:chunk.group).add(inst);
  }
  const landmarks=[
    {id:'mall',name:'Azure Galleria',kind:'Shopping & entertainment',x:500,z:1630,arrival:{x:500,z:1480,heading:0},description:'A glass-roofed shopping destination with flagship stores, cinema, rooftop dining and a spacious parking plaza.'},
    {id:'oldtown',name:'Old Town',kind:'Shops & market square',x:450,z:2050,arrival:{x:450,z:1950,heading:0},description:'Terracotta rooftops, independent shops, pavement cafes and a fountain beneath the old clock tower.'},
    {id:'skyline',name:'Skyline District',kind:'Hotels & city views',x:1000,z:1700,arrival:{x:1000,z:1450,heading:0},description:'Modern towers, the Sapphire Hotel and wide boulevards beneath the northern skyline.'},
  ];
  function update(dt,time,nightAmount=0) {
    const night=THREE.MathUtils.clamp(Number(nightAmount)||0,0,1);
    mats.light.emissiveIntensity=THREE.MathUtils.lerp(.65,3.2,night);
    mats.glass.emissive.setHex(0xffce94);mats.glass.emissiveIntensity=night*.12;
    signMaterial.emissiveIntensity=THREE.MathUtils.lerp(.035,.7,night);
  }
  return {colliders,landmarks,update,group};
}
