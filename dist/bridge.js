import * as THREE from './vendor/three.module.js';

export function bridgeHeight(x,z){
  if(Math.abs(x+100)>18||z<940||z>1450)return .07;
  const t=z<1070?(z-940)/130:z>1320?(1450-z)/130:1;
  return .07+18*(.5-.5*Math.cos(Math.PI*Math.max(0,Math.min(1,t))));
}

export function createBridge(scene){
  const group=new THREE.Group();group.name='Sapphire Bay suspension bridge';scene.add(group);
  const colliders=[],batches=new Map(),box=new THREE.BoxGeometry(1,1,1),dummy=new THREE.Object3D();
  const mats={deck:new THREE.MeshStandardMaterial({color:0x4b585b,roughness:.94}),stone:new THREE.MeshStandardMaterial({color:0xc5cabd,roughness:.8}),tower:new THREE.MeshStandardMaterial({color:0xdadfd2,metalness:.18,roughness:.56}),cable:new THREE.MeshStandardMaterial({color:0x47656b,metalness:.6,roughness:.35}),line:new THREE.MeshStandardMaterial({color:0xf2dfb4,roughness:.8}),light:new THREE.MeshStandardMaterial({color:0xf7ddaa,emissive:0xffd492,emissiveIntensity:1.2}),water:new THREE.MeshStandardMaterial({color:0x28656c,metalness:.38,roughness:.22})};
  function add(mat,x,y,z,sx,sy,sz,rx=0){if(!batches.has(mat))batches.set(mat,[]);dummy.position.set(x,y,z);dummy.rotation.set(rx,0,0);dummy.scale.set(sx,sy,sz);dummy.updateMatrix();batches.get(mat).push(dummy.matrix.clone());}
  const water=new THREE.Mesh(new THREE.PlaneGeometry(1270,200),mats.water);water.rotation.x=-Math.PI/2;water.position.set(10,.021,1190);water.name='Sapphire Bay canal';group.add(water);
  for(const edge of [1088,1292])add(mats.stone,10,.4,edge,1270,.75,4);
  for(let z=942.5;z<1450;z+=5){
    const y=bridgeHeight(-100,z),slope=Math.atan2(bridgeHeight(-100,z+2.5)-bridgeHeight(-100,z-2.5),5);
    add(mats.deck,-100,y-.7,z,32,1.4,5.08,-slope);
    if(z>=955&&z<=1435)for(const x of [-115.5,-84.5]){add(mats.stone,x,y+.4,z,.65,.8,5.1,-slope);add(mats.cable,x,y+1.05,z,.12,.15,5.1,-slope);}
    for(const x of [-100.15,-99.85,-114,-86])add(mats.line,x,y+.025,z,.12,.04,5.04,-slope);
    if(Math.floor((z-940)/5)%3===0)for(const x of [-107.5,-92.5])add(mats.line,x,y+.035,z,.16,.05,3.3,-slope);
  }
  for(const x of [-116,-84])colliders.push({x,z:1195,halfX:.55,halfZ:240});
  colliders.push({x:-375,z:1190,halfX:249,halfZ:97},{x:290,z:1190,halfX:372,halfZ:97});
  for(const z of [1095,1295]){
    for(const x of [-121,-79]){add(mats.stone,x,2,z,9,4,13);add(mats.tower,x,38,z,4.4,76,6);add(mats.light,x,72,z-3.06,2.5,2,.12);}
    add(mats.tower,-100,71,z,46,3,5);add(mats.tower,-100,28,z,46,3,4);
    add(mats.tower,-100,58,z,46,2,4);
  }
  const cableY=z=>{
    if(z<1095)return 5+68*(z-950)/145;
    if(z>1295)return 73-68*(z-1295)/145;
    return 35+38*((z-1195)/100)**2;
  };
  for(const x of [-118,-82]){
    const points=[];for(let z=950;z<=1440;z+=5)points.push(new THREE.Vector3(x,cableY(z),z));
    const cable=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),120,.24,6,false),mats.cable);group.add(cable);
    for(let z=970;z<1430;z+=13){const low=bridgeHeight(-100,z)+1.3,high=cableY(z);if(high>low)add(mats.cable,x,(low+high)/2,z,.10,high-low,.10);}
  }
  for(let z=970;z<1430;z+=42)for(const x of [-114.9,-85.1]){const y=bridgeHeight(-100,z);add(mats.cable,x,y+4.2,z,.12,8.4,.12);add(mats.light,x,y+8.45,z,.85,.15,1.5);}
  // Visitor promenade and lookout at the far bank.
  add(mats.stone,-185,.12,1420,100,.24,90);for(let z=1385;z<=1460;z+=15){add(mats.cable,-232,.8,z,.1,1.6,.1);add(mats.cable,-232,1.5,z+7.5,.1,.1,15);}
  const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=256;const ctx=canvas.getContext('2d');ctx.fillStyle='#173b41';ctx.fillRect(0,0,1024,256);ctx.fillStyle='#dcf0af';ctx.font='bold 64px Arial';ctx.textAlign='center';ctx.fillText('SAPPHIRE BAY BRIDGE',512,110);ctx.fillStyle='#e7e8d8';ctx.font='28px Arial';ctx.fillText('GALLERIA  •  OLD TOWN  •  SKYLINE DISTRICT',512,174);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  const sign=new THREE.Mesh(new THREE.PlaneGeometry(26,6.5),new THREE.MeshStandardMaterial({map:texture,roughness:.8}));sign.position.set(-100,10,937);sign.rotation.y=Math.PI;group.add(sign);for(const x of [-116,-84])add(mats.cable,x,5,937,.25,10,.25);
  for(const [material,matrices] of batches){const inst=new THREE.InstancedMesh(box,material,matrices.length);matrices.forEach((m,i)=>inst.setMatrixAt(i,m));inst.castShadow=material!==mats.line&&material!==mats.light;inst.receiveShadow=true;group.add(inst);}
  return {group,colliders,landmarks:[{id:'bridge',name:'Sapphire Bay Bridge',kind:'bridge',x:-100,z:1195,arrival:{x:-106,z:972,heading:0},description:'A suspension bridge over the bay. Drive north to the new districts.'}],update(dt,time,night){mats.light.emissiveIntensity=.7+night*2.5;mats.water.color.setHex(night>.5?0x163841:0x28656c);}};
}
