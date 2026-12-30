import * as THREE from './vendor/three.module.js';
import { createBridge, bridgeHeight } from './bridge.js';
import { createDistricts } from './districts.js';
import { createRailway } from './railway.js';
import { createAirport } from './airport.js';
import { createPBRTextures } from './textures.js';
import { createSurfaceSystem } from './surface.js';
import { createTerrainSystem } from './terrain.js';
import { createWaterSystem } from './water.js';
import { createAtmosphereSystem } from './atmosphere.js';
import { createCloudSystem } from './clouds.js';
import { createWeatherController } from './weather.js';
import {
  REGIONS, EXPANSION_ROADS, EXPANSION_LANDMARKS, TUNNELS, WATER_POOLS,
  getRegionAt, evaluateTunnelFloor, sampleSplineRoadElevation, buildInternationalRegions,
} from './regions.js';

// World dimensions are metres; the bridge supplies a continuous elevated surface.
export function createWorld(scene) {
  let seed = 74291;
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
  const range = (a, b) => a + rand() * (b - a);
  const group = new THREE.Group();
  group.name = 'VELORA • Coast & Crown District';
  scene.add(group);
  const colliders = [];
  const roads = [
    {name:'Ocean Drive', width:28, points:[{x:-500,z:-740},{x:-500,z:940}]},
    {name:'Crown Highway', width:26, points:[{x:-500,z:-740},{x:-150,z:-820},{x:300,z:-740},{x:650,z:-550},{x:780,z:-200},{x:780,z:250},{x:650,z:650},{x:600,z:940},{x:-500,z:940}]},
    {name:'Marina Avenue', width:26, points:[{x:-500,z:300},{x:763.75,z:300}]},
    {name:'Palm Avenue', width:24, points:[{x:-500,z:-200},{x:780,z:-200}]},
    {name:'Grand Avenue', width:26, points:[{x:-100,z:-808.57},{x:-100,z:940}]},
    {name:'Crown Street', width:24, points:[{x:280,z:-743.55},{x:280,z:940}]},
    {name:'Arts Boulevard', width:24, points:[{x:-500,z:650},{x:650,z:650}]},
    {name:'Garden Way', width:22, points:[{x:-500,z:80},{x:280,z:80}]},
    {name:'Sapphire Bay Bridge',width:30,elevated:true,points:[{x:-100,z:940},{x:-100,z:1450}]},
    {name:'Galleria Boulevard',width:30,points:[{x:-100,z:1450},{x:1350,z:1450}]},
    {name:'Skyline Avenue',width:28,points:[{x:1350,z:300},{x:1350,z:1950}]},
    {name:'Old Town Promenade',width:26,points:[{x:-100,z:1950},{x:1350,z:1950}]},
    {name:'Bay Gardens Road',width:24,points:[{x:-100,z:1450},{x:-100,z:1950}]},
    {name:'Galleria Entrance',width:32,points:[{x:500,z:1450},{x:500,z:1505}]},
    {name:'Airport Parkway',width:30,points:[{x:763.75,z:300},{x:1500,z:300}]},
    {name:'Central Station Drive',width:26,points:[{x:1030,z:300},{x:1030,z:530}]},
    {name:'Airport Service Road',width:24,points:[{x:1450,z:300},{x:1450,z:100},{x:2020,z:100}]},
    {name:'Azure Airport Runway',width:65,points:[{x:2020,z:-500},{x:2020,z:900}]},
    ...EXPANSION_ROADS,
  ];
  const segments = [];
  for (const road of roads) for (let i=1; i<road.points.length; i++) {
    const a=road.points[i-1], b=road.points[i];
    const dx=b.x-a.x, dz=b.z-a.z, length=Math.hypot(dx,dz);
    segments.push({a,b,dx,dz,length,road});
  }
  const distanceToSegment = (x,z,s) => {
    const t=Math.max(0,Math.min(1,((x-s.a.x)*s.dx+(z-s.a.z)*s.dz)/(s.length*s.length)));
    return Math.hypot(x-s.a.x-s.dx*t,z-s.a.z-s.dz*t);
  };
  const CELL_SIZE=64;
  const segGrid=new Map();
  const segKey=(cx,cz)=>(cx+1024)*4096+(cz+1024);
  for(const s of segments) {
    const pad=s.road.width*.5+28;
    const minCx=Math.floor((Math.min(s.a.x,s.b.x)-pad)/CELL_SIZE), maxCx=Math.floor((Math.max(s.a.x,s.b.x)+pad)/CELL_SIZE);
    const minCz=Math.floor((Math.min(s.a.z,s.b.z)-pad)/CELL_SIZE), maxCz=Math.floor((Math.max(s.a.z,s.b.z)+pad)/CELL_SIZE);
    for(let cx=minCx;cx<=maxCx;cx++)for(let cz=minCz;cz<=maxCz;cz++){
      const k=segKey(cx,cz);if(!segGrid.has(k))segGrid.set(k,[]);segGrid.get(k).push(s);
    }
  }
  const roadDistance = (x,z) => {
    const list=segGrid.get(segKey(Math.floor(x/CELL_SIZE),Math.floor(z/CELL_SIZE)));
    if(!list)return Infinity;
    let d=Infinity;
    for(let i=0;i<list.length;i++)d=Math.min(d,distanceToSegment(x,z,list[i])-list[i].road.width/2);
    return d;
  };
  const isRoad = (x,z) => roadDistance(x,z)<1.6;
  const isJunction = (x,z,own,extra=0) => segments.some(s=>s.road!==own && distanceToSegment(x,z,s)<s.road.width/2+extra);

  // Shared geometry/material batches keep the richly dressed world inexpensive.
  const textures=createPBRTextures();
  const batches=new Map();
  const box=new THREE.BoxGeometry(1,1,1);
  const trunk=new THREE.CylinderGeometry(.65,1,1,7);
  const pole=new THREE.CylinderGeometry(1,1,1,7);
  const orb=new THREE.IcosahedronGeometry(1,1);
  const cone=new THREE.ConeGeometry(1,1,7);
  const disk=new THREE.CylinderGeometry(1,1,1,32);
  const materials={
    stone: new THREE.MeshStandardMaterial({color:0xe2d3ba,map:textures.stone.map,normalMap:textures.stone.normalMap,roughnessMap:textures.stone.roughnessMap,normalScale:new THREE.Vector2(.45,.45),roughness:.9}),
    concrete:new THREE.MeshStandardMaterial({color:0xb5b2a5,normalMap:textures.stone.normalMap,roughnessMap:textures.stone.roughnessMap,normalScale:new THREE.Vector2(.3,.3),roughness:.94}),
    white:new THREE.MeshStandardMaterial({color:0xf2edda,normalMap:textures.stone.normalMap,roughnessMap:textures.stone.roughnessMap,normalScale:new THREE.Vector2(.22,.22),roughness:.62}),
    dark:new THREE.MeshStandardMaterial({color:0x35434b,roughness:.64,metalness:.2}),
    metal:new THREE.MeshStandardMaterial({color:0x778184,roughness:.36,metalness:.72}),
    glass:new THREE.MeshStandardMaterial({color:0xaecad2,map:textures.curtainGlass.map,normalMap:textures.curtainGlass.normalMap,roughnessMap:textures.curtainGlass.roughnessMap,emissiveMap:textures.curtainGlass.emissiveMap,emissive:0xffd89e,emissiveIntensity:.08,roughness:.24,metalness:.68,envMapIntensity:1.4}),
    facade:new THREE.MeshStandardMaterial({color:0xffffff,normalMap:textures.stone.normalMap,roughnessMap:textures.stone.roughnessMap,normalScale:new THREE.Vector2(.28,.28),roughness:.74}),
    bark:new THREE.MeshStandardMaterial({color:0x9c8b70,map:textures.wood.map,normalMap:textures.wood.normalMap,roughnessMap:textures.wood.roughnessMap,roughness:.96}),
    foliage:new THREE.MeshStandardMaterial({color:0xffffff,map:textures.foliage.map,roughnessMap:textures.foliage.roughnessMap,roughness:.88}),
    palm:new THREE.MeshStandardMaterial({color:0x4f7836,map:textures.foliage.map,roughnessMap:textures.foliage.roughnessMap,roughness:.85,side:THREE.DoubleSide}),
    warmLight:new THREE.MeshStandardMaterial({color:0xffdfa0,emissive:0xffc66b,emissiveIntensity:.7,roughness:.5}),
    line:new THREE.MeshStandardMaterial({color:0xe9e6d7,roughness:.85}),
    yellow:new THREE.MeshStandardMaterial({color:0xe8ba62,roughness:.8}),
    terracotta:new THREE.MeshStandardMaterial({color:0xd08962,map:textures.roofTile.map,normalMap:textures.roofTile.normalMap,roughnessMap:textures.roofTile.roughnessMap,normalScale:new THREE.Vector2(.4,.4),roughness:.86}),
  };
  const CHUNK_SIZE=512;
  const chunkMap=new Map();
  const getChunk=(cx,cz)=>{
    const k=`${cx}:${cz}`;
    let c=chunkMap.get(k);
    if(!c){
      const cg=new THREE.Group();cg.name=`WorldChunk_${cx}_${cz}`;scene.add(cg);
      const dg=new THREE.Group();cg.add(dg);
      c={cx,cz,centerX:(cx+.5)*CHUNK_SIZE,centerZ:(cz+.5)*CHUNK_SIZE,group:cg,detailGroup:dg};
      chunkMap.set(k,c);
    }
    return c;
  };
  const transform=new THREE.Object3D();
  const add=(geom,mat,x,y,z,sx=1,sy=1,sz=1,ry=0,color=null,rx=0,rz=0) => {
    const cx=Math.floor(x/CHUNK_SIZE),cz=Math.floor(z/CHUNK_SIZE);
    const isDetail=mat===materials.line||mat===materials.yellow||mat===materials.warmLight||(mat===materials.dark&&Math.max(sx,sy,sz)<3.4)||(mat===materials.stone&&Math.max(sx,sy,sz)<4.5&&sy<.6);
    const key=`${cx}:${cz}:${isDetail?1:0}:${geom.uuid}:${mat.uuid}`;
    if(!batches.has(key)) batches.set(key,{cx,cz,isDetail,geom,mat,items:[]});
    transform.position.set(x,y,z); transform.rotation.set(rx,ry,rz); transform.scale.set(sx,sy,sz); transform.updateMatrix();
    batches.get(key).items.push({matrix:transform.matrix.clone(),color});
  };
  const block=(mat,x,y,z,w,h,d,rotation=0,color=null) => add(box,mat,x,y,z,w,h,d,rotation,color);
  const mesh=(geometry,material) => { const m=new THREE.Mesh(geometry,material); m.receiveShadow=true; group.add(m); return m; };

  // Advanced atmospheric scattering sky, weather state, volumetric clouds, erosion terrain, surface tracks & reflective bay water.
  const weather=createWeatherController();
  const atmosphere=createAtmosphereSystem(scene);
  const clouds=createCloudSystem(scene);
  const surfaceSystem=createSurfaceSystem(scene,textures);
  const terrain=createTerrainSystem(roads,segments,surfaceSystem);
  group.add(terrain.group);
  const waterSystem=createWaterSystem(scene);

  scene.background=new THREE.Color(0xd7c1a2);
  scene.fog=new THREE.FogExp2(0xd9c7ab,.00052);
  const hemisphere=new THREE.HemisphereLight(0xc7e3e7,0x958267,2.1);
  scene.add(hemisphere);
  const sun=new THREE.DirectionalLight(0xffe1b1,3.2);
  sun.position.set(-320,420,330); sun.castShadow=true;
  sun.shadow.mapSize.set(2048,2048);
  sun.shadow.camera.left=-125; sun.shadow.camera.right=125;
  sun.shadow.camera.top=125; sun.shadow.camera.bottom=-125;
  sun.shadow.camera.near=10; sun.shadow.camera.far=1000;
  sun.shadow.normalBias=.045; sun.shadow.bias=-.00015;
  sun.shadow.radius=3;
  scene.add(sun); scene.add(sun.target);
  const ambient=new THREE.AmbientLight(0xffe8cc,.24); scene.add(ambient);

  const beachMat=new THREE.MeshStandardMaterial({color:0xc8b48e,map:textures.sand.map,normalMap:textures.sand.normalMap,roughnessMap:textures.sand.roughnessMap,normalScale:new THREE.Vector2(.35,.35),roughness:.92});
  const beach=mesh(new THREE.PlaneGeometry(110,6000,1,40),beachMat);
  beach.rotation.x=-Math.PI/2; beach.position.set(-605,.005,0);
  // Narrow bands of wet sand and segmented boardwalk ground the waterfront cleanly within 512m chunks.
  for(let z=-1150;z<=1150;z+=256)block(materials.stone,-653,.018,z,14,.03,256,0,0xc2b99c);
  for(let z=-950;z<=1050;z+=256) {
    block(materials.concrete,-553,.055,z,13,.11,256,0,0xc9c4ad);
    block(materials.stone,-563,.16,z,1.1,.32,256);
    block(materials.stone,-543,.16,z,.8,.32,256);
  }

  // A few offshore sails and a low marina pier add distant visual landmarks.
  const sailGeo=new THREE.BufferGeometry();
  sailGeo.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,0,13,0,6,0,0],3));sailGeo.computeVertexNormals();
  const sailMat=new THREE.MeshStandardMaterial({color:0xf3e8d1,roughness:.6,side:THREE.DoubleSide});
  for(let i=0;i<7;i++) {
    const x=range(-1300,-790), z=range(-1000,1600);
    add(box,materials.white,x,.15,z,3,1.2,12,range(-.7,.7));
    add(pole,materials.dark,x,7,z,.1,14,.1);
    add(sailGeo,sailMat,x,1,z,1,1,1,range(-.5,.5));
  }
  block(materials.bark,-704,.8,360,130,1.5,12);
  for(let i=0;i<11;i++) {add(pole,materials.bark,-650-i*10,.15,355,.5,3,.5);add(pole,materials.bark,-650-i*10,.15,365,.5,3,.5);}
  block(materials.stone,-770,2,360,18,1,28);

  // Roads use PBR asphalt & stone aggregate maps plus coastal mist sheen.
  const asphalt=new THREE.MeshStandardMaterial({map:textures.asphalt.map,normalMap:textures.asphalt.normalMap,roughnessMap:textures.asphalt.roughnessMap,normalScale:new THREE.Vector2(.28,.28),color:0xcecfcd,roughness:.94});
  surfaceSystem.attachRoadSurfaceShader(asphalt,terrain.terrainUniforms);
  const shoulder=new THREE.MeshStandardMaterial({color:0xc4b798,normalMap:textures.rock.normalMap,roughnessMap:textures.rock.roughnessMap,normalScale:new THREE.Vector2(.15,.15),roughness:.98});
  function ribbon(points,width,y,mat) {
    const pos=[],uv=[],idx=[];let distance=0;
    for(let i=0;i<points.length;i++) {
      const p=points[i],prev=points[Math.max(0,i-1)],next=points[Math.min(points.length-1,i+1)];
      if(i)distance+=Math.hypot(p.x-prev.x,p.z-prev.z);
      let ax=p.x-prev.x,az=p.z-prev.z,bx=next.x-p.x,bz=next.z-p.z;
      if(i===0){ax=bx;az=bz;}if(i===points.length-1){bx=ax;bz=az;}
      let al=Math.hypot(ax,az),bl=Math.hypot(bx,bz);ax/=al;az/=al;bx/=bl;bz/=bl;
      let nx=-(az+bz),nz=ax+bx,nl=Math.hypot(nx,nz);nx/=nl;nz/=nl;
      const miter=Math.min(1.5,1/Math.max(.5,nx*-az+nz*ax));
      for(const side of [-1,1]){pos.push(p.x+nx*side*width*.5*miter,y,p.z+nz*side*width*.5*miter);uv.push(side===-1?0:width/12,distance/12);}
        if(i){const k=i*2;idx.push(k-2,k-1,k,k-1,k+1,k);}
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return mesh(g,mat);
  }
  roads.forEach((road,i)=>{if(road.elevated||road.region)return;ribbon(road.points,road.width+8,.034+i*.0002,shoulder);ribbon(road.points,road.width,.07+i*.00045,asphalt);});
  for(const s of segments) {
    if(s.road.elevated||s.road.region||s.road.name==='Azure Airport Runway')continue;
    const nx=-s.dz/s.length,nz=s.dx/s.length,angle=Math.atan2(s.dx,s.dz);
    for(let d=6;d<s.length-3;d+=10) {
      const x=s.a.x+s.dx*d/s.length,z=s.a.z+s.dz*d/s.length;
      if(isJunction(x,z,s.road,7))continue;
      for(const offset of [-s.road.width*.25,s.road.width*.25]) block(materials.line,x+nx*offset,.084,z+nz*offset,.16,.016,4.4,angle);
    }
    for(let d=2;d<s.length;d+=4) {
      const x=s.a.x+s.dx*d/s.length,z=s.a.z+s.dz*d/s.length;
      if(isJunction(x,z,s.road,3))continue;
      for(const offset of [-.15,.15])block(materials.yellow,x+nx*offset,.085,z+nz*offset,.09,.018,4.03,angle);
      for(const sign of [-1,1]) {
        const offset=sign*(s.road.width/2-.55);
        block(materials.line,x+nx*offset,.084,z+nz*offset,.14,.016,4.03,angle);
        if(s.road.name!=='Crown Highway') {
          const curb=sign*(s.road.width/2+1.2);
          block(materials.stone,x+nx*curb,.20,z+nz*curb,1.1,.28,3.98,angle);
          block(materials.concrete,x+nx*(curb+sign*1.55),.12,z+nz*(curb+sign*1.55),2,.15,3.98,angle);
        }
      }
    }
  }
  // Zebra crossings & signal gantries at main city intersections, clear of lanes.
  for(const x of [-500,-100,280]) for(const z of [-200,80,300,650]) {
    if(x===280&&z===650)continue;
    for(const edge of [-19,19]) for(let i=-5;i<=5;i++) block(materials.line,x+i*1.8,.093,z+edge,1.05,.018,3.7);
    if(roadDistance(x+17.5,z+17.5)>2) {
      add(pole,materials.dark,x+17.5,3.5,z+17.5,.18,7,.18);
      block(materials.dark,x+14.5,6.8,z+17.5,6.2,.2,.2);
      block(materials.dark,x+13,6.4,z+17.4,.55,1.2,.4);
      block(materials.warmLight,x+13,6.65,z+17.15,.22,.22,.08);
      block(materials.yellow,x+13,6.25,z+17.15,.22,.22,.08);
    }
  }
  // Beachfront sunshades & pier deck lanterns along Ocean Drive sand strip.
  for(const bz of [-280,-80,220,560,720]) {
    add(pole,materials.bark,-586,1.65,bz,.07,3.3,.07);
    add(cone,materials.terracotta,-586,3.35,bz,2.6,.75,2.6,0,0xe6be8a);
    block(materials.white,-584,.28,bz-1.4,1.9,.18,.8,0,0xf0eadb);
    block(materials.white,-584,.28,bz+1.4,1.9,.18,.8,0,0xd5c7ab);
  }
  for(let i=0;i<11;i++) {
    block(materials.dark,-650-i*10,2.0,355,.16,.9,.16);
    block(materials.warmLight,-650-i*10,2.52,355,.18,.18,.18);
  }

  // Palm foliage: serrated, arched ribbons rather than geometric leaf cones.
  const leafPositions=[],leafIndices=[];
  for(let i=0;i<=18;i++) {
    const t=i/18,x=t*8.5,y=Math.sin(t*Math.PI)*1.1-t*t*3.1;
    const width=Math.pow(Math.sin(t*Math.PI),.65)*(.66+(i%2)*.15);
    leafPositions.push(x,y,-width,x,y+.045,width);
    if(i){const k=i*2;leafIndices.push(k-2,k,k-1,k-1,k,k+1);}
  }
  const leafGeo=new THREE.BufferGeometry();leafGeo.setAttribute('position',new THREE.Float32BufferAttribute(leafPositions,3));leafGeo.setIndex(leafIndices);leafGeo.computeVertexNormals();
  function palm(x,z,size=1) {
    const h=range(12,17)*size,tilt=range(-.055,.055);
    add(trunk,materials.bark,x,h/2,z,.52*size,h,.52*size,0,null,tilt,tilt);
    add(orb,materials.foliage,x+tilt*h,h-.15,z,.9*size,.7*size,.9*size,0,0x6a7244);
    const phase=rand()*Math.PI;
    for(let k=0;k<9;k++)add(leafGeo,materials.palm,x+tilt*h,h,z,.9*size,range(.8,1.25)*size,.85*size,phase+k*Math.PI*2/9,null,range(-.16,.1));
  }
  for(let z=-890;z<1070;z+=31)for(const x of [-526,-474])if(roadDistance(x,z)>7)palm(x+range(-1,1),z,range(.85,1.12));
  for(let z=-900;z<1100;z+=72)palm(-586+range(-8,8),z,range(.7,1.05));
  for(let x=-425;x<660;x+=42)for(const z of [276,324])if(roadDistance(x,z)>7)palm(x,z,range(.8,1));

  function broadleaf(x,z,size=1) {
    const gy=Math.max(0,terrain.sampleTerrainHeight(x,z));
    const h=7*size; add(trunk,materials.bark,x,gy+h*.45,z,.38*size,h*.9,.38*size);
    const color=new THREE.Color().setHSL(range(.19,.25),range(.15,.26),range(.30,.43)).getHex();
    add(orb,materials.foliage,x,gy+h,z,3.8*size,3.2*size,3.8*size,rand()*6,color);
    add(orb,materials.foliage,x+2*size,gy+h-.8*size,z,2.8*size,2.6*size,2.8*size,rand()*6,color);
    add(orb,materials.foliage,x-1.6*size,gy+h-.7*size,z+1.4*size,2.6*size,2.4*size,2.6*size,rand()*6,color);
  }
  function pine(x,z,size=1) {
    const gy=Math.max(0,terrain.sampleTerrainHeight(x,z));
    add(trunk,materials.bark,x,gy+4*size,z,.3*size,8*size,.3*size);
    const color=new THREE.Color().setHSL(.29,range(.1,.22),range(.22,.34)).getHex();
    for(let n=0;n<3;n++)add(cone,materials.foliage,x,gy+(5.7+n*2.3)*size,z,(3.5-n*.8)*size,6*size,(3.5-n*.8)*size,rand()*6,color);
  }

  // Compact urban districts: stepped towers, recessed canopies, roof equipment, detailed curtain glass.
  function building(x,z,w,d,h,tone,style=0) {
    const baseH=5.2;
    block(materials.concrete,x,.14,z,w+10,.28,d+10,0,0xbfb9a7);
    block(materials.dark,x,.32,z,w+2.4,.64,d+2.4);
    block(materials.facade,x,baseH/2,z,w+2,baseH,d+2,0,tone);
    // Street-facing storefront glazing + aluminum door framing + cantilevered entrance canopies.
    for(const sign of [-1,1]) {
      block(materials.glass,x,2.5,z+sign*(d/2+1.02),w-4,3.6,.07);
      block(materials.glass,x+sign*(w/2+1.02),2.5,z,.07,3.6,d-4);
      block(materials.warmLight,x,2.4,z+sign*(d/2+.86),w*.52,2.6,.06);
      block(materials.metal,x,2.5,z+sign*(d/2+1.06),.22,3.6,.12);
      block(materials.metal,x-2.4,2.5,z+sign*(d/2+1.06),.14,3.6,.12);
      block(materials.metal,x+2.4,2.5,z+sign*(d/2+1.06),.14,3.6,.12);
      block(materials.dark,x,4.75,z+sign*(d/2+2.3),w*.68,.24,2.8);
      block(materials.warmLight,x,4.58,z+sign*(d/2+1.6),w*.55,.06,.35);
      for(const mx of [-w*.3,w*.3])block(materials.metal,x+mx,2.4,z+sign*(d/2+3.4),.18,4.8,.18);
    }
    block(materials.facade,x,(h+baseH)/2,z,w,h-baseH,d,0,tone);
    colliders.push({x,z,halfX:w/2+1,halfZ:d/2+1});
    const floors=Math.max(2,Math.floor((h-baseH)/3.8));
    for(let floor=0;floor<floors;floor++) {
      const y=baseH+2+floor*(h-baseH-2)/floors;
      const wh=style===1?2.85:2.05;
      for(const sign of [-1,1]) {
        block(materials.glass,x,y,z+sign*(d/2+.03),w-2.6,wh,.07);
        block(materials.glass,x+sign*(w/2+.03),y,z,.07,wh,d-2.6);
        if(style===1)block(materials.white,x,y-1.5,z+sign*(d/2+.48),w+1.2,.28,.95);
        else if(style===2)block(materials.stone,x,y-1.2,z+sign*(d/2+.22),w-1.4,.22,.42);
        else block(materials.dark,x,y-1.15,z+sign*(d/2+.12),w-2.2,.16,.22);
      }
    }
    for(let xx=-w/2+4;xx<w/2;xx+=style===2?5:9)for(const sign of [-1,1])block(style===2?materials.facade:materials.dark,x+xx,(h+baseH)/2,z+sign*(d/2+.12),style===2?.42:.18,h-baseH,.24,0,style===2?tone:null);
    for(let zz=-d/2+4;zz<d/2;zz+=9)for(const sign of [-1,1])block(materials.facade,x+sign*(w/2+.12),(h+baseH)/2,z+zz,.24,h-baseH,.42,0,tone);
    block(materials.white,x,h+.25,z,w+1.6,.55,d+1.6);
    block(materials.concrete,x,h+.68,z,w-2,.85,d-2,0,0x9aa49b);
    block(materials.metal,x+w*.2,h+1.95,z+d*.17,w*.24,2.1,d*.22);
    block(materials.dark,x+w*.2,h+2.0,z+d*.17,w*.25,1.1,d*.23);
    block(materials.dark,x-w*.22,h+1.45,z+d*.2,w*.14,1.1,d*.14);
    if(h>45) {
      block(materials.facade,x-w*.18,h+3.2,z-d*.14,w*.36,5.4,d*.4,0,tone);
      block(materials.white,x-w*.18,h+6.0,z-d*.14,w*.38,.45,d*.42);
      block(materials.white,x+w*.08,h+1.16,z-d*.18,12,.14,12);
      block(materials.dark,x+w*.08,h+1.25,z-d*.18,7,.1,7);
      add(pole,materials.metal,x-w*.18,h+11,z-d*.14,.14,10,.14);
      add(orb,materials.warmLight,x-w*.18,h+16.2,z-d*.14,.35,.35,.35);
    }
    if(style===1)for(const sign of [-1,1])for(let i=0;i<3;i++) {
      block(materials.terracotta,x+sign*(w/2+2.6),.55,z+(i-1)*d*.3,2.3,1.1,3.5);
      add(orb,materials.foliage,x+sign*(w/2+2.6),1.25,z+(i-1)*d*.3,1.25,.75,1.65,0,0x556b40);
    }
  }
  const palette=[0xe5ddc9,0xd3c8b4,0xf0e6d3,0xbcbcaf,0xc9c0ac,0xd5d5c7,0xe7d7bd];
  const buildingSites=[
    [-375,400,58,63,31],[-275,390,49,56,40],[-180,415,47,82,26],
    [-370,540,62,68,48],[-265,550,53,62,67],[-178,555,49,60,43],
    [-365,740,68,85,35],[-250,745,58,72,72],[-165,780,44,61,55],
    [-360,860,66,57,42],[-260,855,49,51,58],
    [5,400,69,72,57],[115,405,66,64,81],[205,402,43,62,46],
    [0,540,62,75,84],[110,545,68,73,111],[210,550,42,65,63],
    [0,750,66,87,70],[115,755,63,88,98],[208,745,45,73,56],
    [0,865,66,55,45],[115,869,61,52,76],[209,870,45,55,41],
    [373,403,64,66,47],[490,408,65,65,34],[615,408,68,67,26],
    [375,540,69,78,66],[490,547,67,75,44],[608,540,62,76,30],
    [376,760,69,83,61],[490,770,65,83,42],
    [-370,-67,58,58,16],[-260,-69,61,58,20],[-173,-69,42,53,15],
    [0,189,66,75,29],[113,190,66,73,37],[208,190,41,71,24],
    [0,-65,63,64,27],[115,-65,65,63,32],[208,-67,43,60,22],
    [390,120,78,75,22],[540,121,76,78,30],[668,120,62,73,19],
    [-365,-337,68,84,20],[-250,-339,62,85,17],[-170,-338,40,72,14],
    [-358,-560,76,85,18],[-225,-564,73,88,24],
    [0,-355,66,88,23],[120,-350,65,85,29],[212,-351,42,79,18],
    [0,-570,67,85,18],[120,-572,67,85,22],[210,-565,42,74,16],
    [408,-349,88,85,17],[552,-346,80,83,24],
  ];
  buildingSites.forEach((b,i)=>building(...b,palette[i%palette.length],i%3));

  // Seafront pavilions and cafe terraces leave the first driving vista open.
  for(const z of [-420,160,480,810]) {
    const x=-585;
    block(materials.white,x,2.3,z,18,4.6,14);
    block(materials.glass,x+9.03,2.6,z,.05,2.8,11);
    block(materials.terracotta,x,5,z,21,.45,17);
    block(materials.stone,x+16,.11,z,13,.22,24);
    for(let k=-1;k<=1;k++) {
      add(pole,materials.metal,x+16,2,z+k*7,.06,4,.06);
      add(cone,materials.white,x+16,4.1,z+k*7,3.3,.7,3.3,0,0xead8b5);
      add(disk,materials.bark,x+16,.9,z+k*7,1.1,.12,1.1);
    }
    colliders.push({x,z,halfX:9,halfZ:7});
  }

  // The central garden is a distinct, navigable landmark off Garden Way.
  block(materials.foliage,-300,.04,185,260,.08,150,0,0x959b73);
  block(materials.stone,-300,.10,185,250,.12,7);
  block(materials.stone,-300,.11,185,7,.14,140);
  add(disk,materials.stone,-300,.4,185,18,.8,18);
  add(disk,materials.dark,-300,.85,185,15,.2,15);
  const fountainMat=new THREE.MeshStandardMaterial({color:0x719fa2,roughness:.18,metalness:.12});
  add(disk,fountainMat,-300,.96,185,14.5,.06,14.5);
  add(disk,materials.white,-300,2,185,3.2,2.1,3.2);
  add(orb,materials.white,-300,4,185,1.5,2,1.5);
  for(let x=-407;x<=-193;x+=35)for(const z of [125,245])broadleaf(x,z,range(.8,1.25));
  for(let k=0;k<8;k++) {
    const a=k*Math.PI/4,x=-300+Math.sin(a)*43,z=185+Math.cos(a)*43;
    add(orb,materials.foliage,x,.85,z,5,1.5,5,0,0x637a4f);
  }

  // Street furniture. Shared batches include every post, lamp, bench and bollard.
  function lamp(x,z,angle=0) {
    add(pole,materials.metal,x,4.7,z,.12,9.4,.12);
    block(materials.metal,x+Math.sin(angle)*1.3,9.4,z+Math.cos(angle)*1.3,.17,.15,2.8,angle);
    block(materials.dark,x+Math.sin(angle)*2.6,9.35,z+Math.cos(angle)*2.6,.6,.2,1.4,angle);
    block(materials.warmLight,x+Math.sin(angle)*2.6,9.23,z+Math.cos(angle)*2.6,.42,.055,1.1,angle);
    add(disk,materials.dark,x,.3,z,.4,.6,.4);
  }
  for(let z=-700;z<940;z+=62)for(const sign of [-1,1])if(roadDistance(-500+sign*18,z)>2)lamp(-500+sign*18,z,sign===1?-Math.PI/2:Math.PI/2);
  for(let x=-430;x<720;x+=80)for(const z of [282,318])if(roadDistance(x,z)>2)lamp(x,z,z===282?0:Math.PI);
  for(let z=-700;z<1000;z+=55) {
    block(materials.bark,-555,1,z,1.5,.18,4);
    block(materials.bark,-555.6,1.65,z,.15,1.1,4);
    for(const q of [-1.5,1.5])block(materials.dark,-555,.5,z+q,1.3,1,.12);
    add(pole,materials.metal,-564,.9,z,.07,1.8,.07);
    add(pole,materials.metal,-564,.9,z+27.5,.07,1.8,.07);
    block(materials.metal,-564,1.65,z+13.75,.065,.065,27.5);
    block(materials.metal,-564,.7,z+13.75,.045,.045,27.5);
    // Warm boardwalk bollard lights & roadside storm drain grates along Ocean Drive.
    block(materials.dark,-546,.42,z,.24,.84,.24);
    block(materials.warmLight,-546,.88,z,.20,.14,.20);
    add(disk,materials.dark,-488,.082,z,.45,.02,.45);
    add(disk,materials.dark,-512,.082,z+28,.45,.02,.45);
  }
  // Small lane reflectors along the sweeping highway create a strong night route.
  for(const s of segments.filter(s=>s.road.name==='Crown Highway'))for(let d=12;d<s.length;d+=28){
    const x=s.a.x+s.dx*d/s.length,z=s.a.z+s.dz*d/s.length,nx=-s.dz/s.length,nz=s.dx/s.length;
    for(const sign of [-1,1]){const xx=x+nx*16*sign,zz=z+nz*16*sign;block(materials.white,xx,.65,zz,.2,1.3,.2);block(materials.warmLight,xx,1.12,zz,.23,.2,.23);}
  }

  function sign(text,sub,x,z,heading=0,w=13,h=4.6) {
    const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=384;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#173d40';ctx.fillRect(0,0,1024,384);
    ctx.strokeStyle='#a4b7a4';ctx.lineWidth=5;ctx.strokeRect(20,20,984,344);
    ctx.fillStyle='#f8f1de';ctx.font='600 74px Arial';ctx.fillText(text,60,150);
    ctx.fillStyle='#d3d9c2';ctx.font='40px Arial';ctx.fillText(sub,62,260);
    const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
    const m=mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshStandardMaterial({map:tex,roughness:.7,side:THREE.DoubleSide}));
    m.position.set(x,6.8,z);m.rotation.y=heading;m.castShadow=true;
    for(const dx of [-w*.38,w*.38])add(pole,materials.metal,x+Math.cos(heading)*dx,3.5,z-Math.sin(heading)*dx,.1,7,.1);
    block(materials.dark,x,6.8,z,w+.3,h+.3,.16,heading);
    m.position.x+=Math.sin(heading)*.1;m.position.z+=Math.cos(heading)*.1;
  }
  sign('OCEAN DRIVE','COASTLINE  /  CROWN DISTRICT',-523,245,Math.PI,13,4.6);
  sign('CROWN DISTRICT','MARINA  ←     CITY CENTRE  →',-125,274,Math.PI,14,4.8);
  sign('SCENIC ROUTE','CROWN HIGHWAY   •   8.4 KM',623,-552,-2.2,13,4.6);
  sign('VELORA','WELCOME TO THE COAST',-533,-665,Math.PI,14,5.2);
  sign('MARINA','BEACH CLUB  •  PROMENADE',-545,390,Math.PI/2,10,4.2);
  sign('NEW DISTRICTS','BRIDGE  ↑    GALLERIA  ↑',-120,890,Math.PI,15,5);
  sign('AIRPORT  →','CENTRAL STATION  •  SKYLINE',740,322,-Math.PI/2,16,5);
  sign('AZURE CENTRAL','STATION FORECOURT  ↑',1011,425,Math.PI,13,4.5);
  sign('GALLERIA  →','OLD TOWN  ↑',-122,1490,Math.PI,13,4.5);

  // Secluded southern villa gardens and the eastern pine reserve.
  for(let i=0;i<260;i++) {
    const x=range(-430,1100),z=range(-1010,1180);
    if(z>1040||x>850)continue;
    if(roadDistance(x,z)<20)continue;
    if(buildingSites.some(b=>Math.abs(x-b[0])<b[2]/2+14&&Math.abs(z-b[1])<b[3]/2+14))continue;
    if(x>-440&&x<-140&&z>95&&z<275)continue;
    if(x>620||z<-850||z>1000)pine(x,z,range(.8,1.7));else broadleaf(x,z,range(.7,1.2));
  }
  for(let i=0;i<350;i++) {
    const x=range(-580,1200),z=range(-1100,1300);
    if(z>1040||x>850)continue;
    if(roadDistance(x,z)<18)continue;
    if(buildingSites.some(b=>Math.abs(x-b[0])<b[2]/2+10&&Math.abs(z-b[1])<b[3]/2+10))continue;
    const size=range(1.2,4.5);
    const gy=Math.max(0,terrain.sampleTerrainHeight(x,z));
    add(orb,materials.foliage,x,gy+size*.35,z,size,size*.5,size*.8,rand()*6,rand()<.7?0x899065:0xa3a180);
  }

  // Coastal pine groves along rolling hills and valley edges.
  for(let i=0;i<140;i++) {
    const zone=i%3;
    const x=zone===0?range(1395,2210):zone===1?range(-580,110):range(-420,1340);
    const z=zone===0?range(1010,2210):zone===1?range(1530,2210):range(-1070,-855);
    if(roadDistance(x,z)<24)continue;
    pine(x,z,range(.95,1.85));
  }

  // Lighthouse on the northern headland perched cleanly above eroded rock terrain.
  add(trunk,materials.white,-650,43,1540,5,42,5);
  add(disk,materials.terracotta,-650,57,1540,4.3,8,4.3);
  add(disk,materials.white,-650,65,1540,6,1.2,6);
  add(disk,materials.glass,-650,69,1540,4,7,4);
  add(cone,materials.dark,-650,74,1540,6,4,6);
  add(orb,materials.warmLight,-650,70,1540,2,2,2);

  // Flush repeated props into 512m spatial chunks with Layer 0/1 LOD separation for frustum & reflection culling.
  for(const {cx,cz,isDetail,geom,mat,items} of batches.values()) {
    const inst=new THREE.InstancedMesh(geom,mat,items.length);
    items.forEach((item,i)=>{inst.setMatrixAt(i,item.matrix);if(item.color!==null)inst.setColorAt(i,new THREE.Color(item.color));});
    inst.instanceMatrix.needsUpdate=true;
    if(inst.instanceColor)inst.instanceColor.needsUpdate=true;
    inst.castShadow=!isDetail&&mat!==materials.line&&mat!==materials.yellow&&mat!==materials.warmLight;
    inst.receiveShadow=true;inst.computeBoundingSphere();
    if(isDetail)inst.layers.set(1);
    const chunk=getChunk(cx,cz);
    (isDetail?chunk.detailGroup:chunk.group).add(inst);
  }
  const regionSystem=buildInternationalRegions(scene,textures,terrain,roadDistance,chunkMap,colliders,materials);
  const places=[createBridge(scene),createDistricts(scene,textures,chunkMap),createRailway(scene),createAirport(scene)];
  const chunks=[...chunkMap.values()];
  function updateChunks(camPos,quality='high',isTouch=false) {
    if(!camPos)return;
    const scale=isTouch?.78:1;
    const baseDist=(quality==='low'?820:quality==='medium'?1180:quality==='high'?1750:2650)*scale;
    const detDist=(quality==='low'?260:quality==='medium'?440:quality==='high'?760:1150)*scale;
    const maxC2=baseDist*baseDist,maxD2=detDist*detDist;
    for(let i=0;i<chunks.length;i++) {
      const c=chunks[i],dx=c.centerX-camPos.x,dz=c.centerZ-camPos.z,d2=dx*dx+dz*dz;
      const vis=d2<=maxC2;
      c.group.visible=vis;
      if(vis)c.detailGroup.visible=d2<=maxD2;
    }
  }
  const landmarks=[
    {id:'coast',name:'Ocean Drive',kind:'coast',x:-494,z:0,arrival:{x:-494,z:0,heading:0},description:'Palm-lined coastline, seaside cafes and reflective bay.'},
    {id:'city',name:'Crown Downtown',kind:'city',x:80,z:300,arrival:{x:80,z:300,heading:Math.PI/2},description:'The original city centre, towers and marina.'},
    ...places.flatMap(place=>place.landmarks)
  ];
  colliders.push(...places.flatMap(place=>place.colliders));
  // Build spatial hash index over all colliders for O(1) 120 Hz physics queries.
  const colliderGrid=new Map();
  let colQueryStamp=0;
  const colQueryOut=[];
  for(const b of colliders) {
    const minCx=Math.floor((b.x-b.halfX)/CELL_SIZE), maxCx=Math.floor((b.x+b.halfX)/CELL_SIZE);
    const minCz=Math.floor((b.z-b.halfZ)/CELL_SIZE), maxCz=Math.floor((b.z+b.halfZ)/CELL_SIZE);
    for(let cx=minCx;cx<=maxCx;cx++)for(let cz=minCz;cz<=maxCz;cz++){
      const k=segKey(cx,cz);if(!colliderGrid.has(k))colliderGrid.set(k,[]);colliderGrid.get(k).push(b);
    }
  }
  function queryColliders(x,z,radius=12) {
    colQueryOut.length=0;
    colQueryStamp=(colQueryStamp+1)|0;
    const minCx=Math.floor((x-radius)/CELL_SIZE), maxCx=Math.floor((x+radius)/CELL_SIZE);
    const minCz=Math.floor((z-radius)/CELL_SIZE), maxCz=Math.floor((z+radius)/CELL_SIZE);
    for(let cx=minCx;cx<=maxCx;cx++)for(let cz=minCz;cz<=maxCz;cz++){
      const list=colliderGrid.get(segKey(cx,cz));
      if(!list)continue;
      for(let i=0;i<list.length;i++){
        const b=list[i];
        if(b._qs!==colQueryStamp){b._qs=colQueryStamp;colQueryOut.push(b);}
      }
    }
    return colQueryOut;
  }
  const sunOffset=new THREE.Vector3();
  let lastViewportH=720;

  function heightAt(x,z,curY=0) {
    const tf=evaluateTunnelFloor(x,z);
    if(tf)return tf.floorY;
    const splineY=sampleSplineRoadElevation(x,z,curY);
    const base=Math.max(bridgeHeight(x,z),terrain.sampleTerrainHeight(x,z));
    return splineY!==null?Math.max(base,splineY):base;
  }

  function surfaceAt(x,z,curY=0) {
    if(isRoad(x,z))return {surface:'asphalt',softness:0};
    const info=terrain.sampleSurfaceInfo(x,z);
    if(x>=2250&&z>=2100&&info.height>16)return {surface:'snow',softness:.74};
    if(info.sand>.5)return {surface:'sand',softness:.95};
    return {surface:'offroad',softness:.68};
  }

  const regFogTemp=new THREE.Color();
  const regSkyTemp=new THREE.Color();
  function update(dt,time,carPosition,extra={}) {
    const w=weather.update(dt);
    const nightAmount=w.night;
    if(extra.viewportHeight)lastViewportH=extra.viewportHeight;

    const region=carPosition?getRegionAt(carPosition.x,carPosition.z):REGIONS.usa;
    const biomeBlend=(1-nightAmount)*.22;
    if(biomeBlend>.01){
      regFogTemp.setHex(region.fogTint);
      regSkyTemp.setHex(region.skyHorizon);
      w.fogColor.lerp(regFogTemp,biomeBlend);
      w.skyHorizon.lerp(regSkyTemp,biomeBlend*.85);
    }

    const cloudMod=clouds.sampleCloudShadow(carPosition?.x||0,carPosition?.z||0,time,w.cloudCover);
    scene.fog.color.copy(w.fogColor);
    scene.fog.density=w.fogDensity;
    hemisphere.color.copy(w.hemiSky);
    hemisphere.groundColor.copy(w.hemiGround);
    hemisphere.intensity=w.hemiIntensity;
    ambient.intensity=w.ambientIntensity;
    sun.color.copy(w.sunColor);
    sun.intensity=w.sunIntensity*cloudMod;

    materials.warmLight.emissiveIntensity=THREE.MathUtils.lerp(.75,3.8,nightAmount);
    materials.glass.emissiveIntensity=THREE.MathUtils.lerp(.08,1.18,nightAmount);

    atmosphere.update(time,w);
    clouds.update(time,nightAmount,w.cloudCover,w.mistDensity,w.sunDir,w.sunColor,w.hemiSky);
    terrain.update(carPosition,time,w.mistWetness);
    updateChunks(extra.cameraPosition||carPosition,extra.quality||'high',!!extra.isTouch);
    waterSystem.update(dt,time,nightAmount,w.fogColor,w.fogDensity,w.sunDir,w.sunColor,w.skyHorizon,w.skyZenith,extra.headlights);
    surfaceSystem.update(dt,lastViewportH,nightAmount,w.sunColor,extra.active!==false);

    for(const place of places)place.update(dt,time,nightAmount);
    if(carPosition) {
      // Quantize shadow target to world texels to eliminate edge shimmer at speed.
      const x=Math.round(carPosition.x/8)*8,z=Math.round(carPosition.z/8)*8;
      sun.target.position.set(x,0,z);
      sunOffset.copy(w.sunDir).multiplyScalar(560);
      sun.position.copy(sunOffset).add(sun.target.position);
    }
    return w;
  }
  return {
    roads,colliders,queryColliders,chunks,updateChunks,sun,landmarks,
    extraLandmarks:EXPANSION_LANDMARKS,regions:REGIONS,getRegionAt,tunnels:TUNNELS,
    streamRegionAssets:(assetManager,quality)=>regionSystem.streamAssets(assetManager,quality),
    textures,weather,atmosphere,clouds,terrain,water:waterSystem,surfaceSystem,
    mapWater:[{minX:-625,maxX:645,minZ:1090,maxZ:1290},...WATER_POOLS],
    railwayRoute:[{x:910,z:-600},{x:910,z:1150},{x:1280,z:1150},{x:1280,z:-600},{x:910,z:-600}],
    spawn:{x:-494,z:0,heading:0},
    checkpoints:[{x:-500,z:180},{x:-500,z:600},{x:-500,z:910},{x:-100,z:940},{x:550,z:940},{x:670,z:590},{x:780,z:150},{x:760,z:-254},{x:595,z:-580},{x:240,z:-751},{x:-170,z:-815},{x:-500,z:-680},{x:-500,z:-240}],
    bounds:{minX:-625,maxX:5200,minZ:-3450,maxZ:5150},
    isRoad,heightAt,surfaceAt,update,
    setNight:(value)=>{weather.setNight(value);},
    setWeather:(mode)=>{weather.setMode(mode);},
    setQuality:(quality)=>{waterSystem.setQuality(quality);},
  };
}
