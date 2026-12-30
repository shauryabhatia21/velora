import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import * as THREE from './dist/vendor/three.module.js';
import {createWorld} from './dist/world.js';
import {createCar} from './dist/car.js';
import {mapGamepad,applyDeadzone} from './dist/input.js';
import {createRailway} from './dist/railway.js';
import {createAirport} from './dist/airport.js';
const files=['main','world','car','driving','input','audio','bridge','districts','railway','airport','camera-safety','telemetry','settings'];
for(const file of files){const result=spawnSync(process.execPath,['--check',`dist/${file}.js`]);assert.equal(result.status,0,result.stderr.toString());}
const html=await readFile('dist/index.html','utf8'),main=await readFile('dist/main.js','utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length,'DOM IDs must be unique');
for(const match of main.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(match[1]),`UI element missing: ${match[1]}`);
for(const file of files){const source=await readFile(`dist/${file}.js`,'utf8');for(const match of source.matchAll(/from ['"]\.\/([^'"]+)['"]/g))await access(`dist/${match[1]}`);}
const context=new Proxy({measureText:()=>({width:220}),createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4)}),createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}})}, {get:(target,key)=>target[key]||(()=>{})});
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>context})};
const scene=new THREE.Scene(),world=createWorld(scene),car=createCar();
assert.ok(world.isRoad(world.spawn.x,world.spawn.z));
for(const point of world.checkpoints){assert.ok(world.isRoad(point.x,point.z),'Every trial gate must be on a road');assert.ok(point.x>world.bounds.minX&&point.x<world.bounds.maxX&&point.z>world.bounds.minZ&&point.z<world.bounds.maxZ);assert.ok(!world.colliders.some(b=>Math.abs(b.x-point.x)<b.halfX+2&&Math.abs(b.z-point.z)<b.halfZ+2),'No gate inside obstacle');}
for(const p of [{x:80,z:300},{x:780,z:20}])assert.ok(world.isRoad(p.x,p.z),'Fast travel must land on road');
assert.equal(world.landmarks.length,8,'All eight destinations are available');
assert.equal(new Set(world.landmarks.map(p=>p.id)).size,8);
for(const place of world.landmarks){const p=place.arrival;assert.ok(world.isRoad(p.x,p.z),`${place.id} arrival is connected to roads`);assert.ok(!world.colliders.some(b=>Math.abs(b.x-p.x)<b.halfX+2.4&&Math.abs(b.z-p.z)<b.halfZ+2.4),`${place.id} arrival is clear of obstacles`);assert.ok(p.x>world.bounds.minX&&p.x<world.bounds.maxX&&p.z>world.bounds.minZ&&p.z<world.bounds.maxZ);}
let roadSamples=0;
for(const road of world.roads.slice(8))for(let i=1;i<road.points.length;i++){const a=road.points[i-1],b=road.points[i],length=Math.hypot(b.x-a.x,b.z-a.z);for(let d=0;d<=length;d+=3){const p={x:a.x+(b.x-a.x)*d/length,z:a.z+(b.z-a.z)*d/length};assert.ok(!world.colliders.some(c=>Math.abs(c.x-p.x)<c.halfX+2.4&&Math.abs(c.z-p.z)<c.halfZ+2.4),`${road.name} is blocked at ${p.x.toFixed(1)},${p.z.toFixed(1)}`);roadSamples++;}}
assert.ok(world.heightAt(-100,1195)>18,'Bridge deck is elevated');
for(let z=939;z<1451;z+=.5)assert.ok(Math.abs(world.heightAt(-100,z+.5)-world.heightAt(-100,z))<.12,'Bridge ramps have no height jumps');
const mobileScene=new THREE.Scene(),rail=createRailway(mobileScene),airport=createAirport(mobileScene);
function sampleActors(){mobileScene.updateMatrixWorld(true);return [...rail.trains.flatMap(train=>train.children.filter(child=>child.name.startsWith('Metro carriage'))),...airport.aircraft].map(object=>object.getWorldPosition(new THREE.Vector3()));}
const beforeActors=sampleActors();for(let i=0;i<120;i++){rail.update(1/60,i/60,0);airport.update(1/60,i/60,0);}const afterActors=sampleActors();assert.ok(afterActors[0].distanceTo(beforeActors[0])>1,'Metro must animate');assert.ok(afterActors.slice(4).some((p,i)=>p.distanceTo(beforeActors[i+4])>1),'Aircraft must animate');rail.update(0,10000,0);airport.update(0,10000,0);const pausedActors=sampleActors();assert.ok(pausedActors.every((p,i)=>p.distanceTo(afterActors[i])<1e-6),'Transport must freeze while paused');
world.update(1/60,1,new THREE.Vector3(-500,0,0));world.setNight(true);world.update(1/60,2,new THREE.Vector3(-500,0,0));assert.ok(Number.isFinite(scene.fog.density));
assert.equal(car.userData.wheels.length,4);assert.equal(car.userData.frontWheels.length,2);let meshCount=0;car.traverse(m=>{if(m.isMesh){meshCount++;const pos=m.geometry.attributes.position;for(const n of pos.array)assert.ok(Number.isFinite(n));}});assert.ok(meshCount<45,'Vehicle draw budget');
const pad={connected:true,axes:[.56,0,0,0],buttons:Array.from({length:17},()=>({value:0,pressed:false}))};pad.buttons[7].value=.37;pad.buttons[6].value=.16;let mapped=mapGamepad(pad,.12);assert.equal(mapped.throttle,.37);assert.equal(mapped.brake,.16);assert.ok(Math.abs(mapped.steer-.5)<1e-8);assert.equal(applyDeadzone(.1,.12),0);pad.axes[0]=-1;assert.equal(mapGamepad(pad).steer,-1);pad.buttons[0].value=1;assert.ok(mapGamepad(pad).handbrake);pad.buttons[1].value=1;assert.ok(mapGamepad(pad).boost);
const physics=spawnSync(process.execPath,['physics-check.mjs'],{encoding:'utf8'});assert.equal(physics.status,0,physics.stderr);console.log(physics.stdout.trim());console.log(JSON.stringify({sourceModules:files.length,uiElements:ids.length,roads:world.roads.length,landmarks:world.landmarks.length,roadClearanceSamples:roadSamples,trialGates:world.checkpoints.length,carDraws:meshCount,worldAndInputChecks:'passed'}));

const upgrade=spawnSync(process.execPath,['upgrade-check.mjs'],{encoding:'utf8'});assert.equal(upgrade.status,0,upgrade.stderr);console.log(upgrade.stdout.trim());
const steering=spawnSync(process.execPath,['steering-check.mjs'],{encoding:'utf8'});assert.equal(steering.status,0,steering.stderr);console.log(steering.stdout.trim());
const visual=spawnSync(process.execPath,['visual-check.mjs'],{encoding:'utf8'});assert.equal(visual.status,0,visual.stderr);console.log(visual.stdout.trim());
