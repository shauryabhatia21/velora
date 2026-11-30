import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {DrivingModel} from './dist/driving.js';

const road={isRoad:()=>true,colliders:[]};
const settings={maxSpeed:320,handling:1,traction:true,drivingMode:'sport'};
// A controlled-speed fixture isolates steering authority from drag and throttle.
function tick(car,kmh,steer,dt=1/120,prefs={}){
  const speed=kmh/3.6;
  car.vx=Math.sin(car.heading)*speed;car.vz=Math.cos(car.heading)*speed;car.speed=speed;
  car.update(dt,{steer},{...settings,...prefs},road);
}
function settle(Model,kmh,steer,prefs={}){
  const car=new Model();
  for(let i=0;i<240;i++)tick(car,kmh,steer,1/120,prefs);
  return car;
}
function measure(Model){
  const curves=[50,100,200].map(kmh=>{
    const yaw=[.2,.5,1].map(input=>Math.abs(settle(Model,kmh,input).yawRate));
    return {kmh,yaw,halfInputRatio:yaw[1]/yaw[2],fullLockRadius:kmh/3.6/yaw[2]};
  });
  const car=settle(Model,100,1),heading=car.heading;
  for(let i=0;i<60;i++)tick(car,100,0);
  const releaseAngle=Math.abs(Math.atan2(Math.sin(car.heading-heading),Math.cos(car.heading-heading)))*180/Math.PI;
  const counter=settle(Model,100,1);let counterSeconds=0;
  while(counter.yawRate<0&&counterSeconds<1){tick(counter,100,-1);counterSeconds+=1/120;}
  return {curves,releaseAngle,counterSeconds};
}

if(process.argv.includes('--baseline')){
  const source=execFileSync('git',['show','checkpoint/steering-before-20261104:dist/driving.js'],{encoding:'utf8'});
  const {DrivingModel:Baseline}=await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  console.log(JSON.stringify({baseline:measure(Baseline)},null,2));
}

const measured=measure(DrivingModel);
for(const {kmh,yaw,halfInputRatio,fullLockRadius} of measured.curves){
  assert.ok(halfInputRatio>.47&&halfInputRatio<.53,`${kmh}: half stick should give half turning authority, got ${halfInputRatio}`);
  assert.ok(yaw[0]/yaw[2]>.18&&yaw[0]/yaw[2]<.22,`${kmh}: small inputs must remain precise`);
  const limits=kmh===50?[8,15]:kmh===100?[20,35]:[65,110];
  assert.ok(fullLockRadius>limits[0]&&fullLockRadius<limits[1],`${kmh}: controllable turn radius, got ${fullLockRadius}`);
}
assert.ok(measured.curves[0].yaw[2]>measured.curves[1].yaw[2]&&measured.curves[1].yaw[2]>measured.curves[2].yaw[2],'Full-lock authority tapers as speed rises');
assert.ok(measured.releaseAngle<9,'Releasing a key must not keep pulling into the turn');
assert.ok(measured.counterSeconds<=.14,'Countersteering should change direction within 140 ms');
for(const drivingMode of ['arcade','sport','simulation']){
  const gentle=settle(DrivingModel,100,.5,{drivingMode,handling:.5});
  const strong=settle(DrivingModel,100,.5,{drivingMode,handling:1.5});
  assert.ok(Math.abs(strong.yawRate/gentle.yawRate)>2.9,`${drivingMode}: steering strength slider must affect actual cornering`);
}
const straight=new DrivingModel();
for(let i=0;i<1200;i++)straight.update(1/120,{throttle:1},settings,road);
assert.equal(straight.x,0);assert.equal(straight.heading,0);
const parked=new DrivingModel();for(let i=0;i<240;i++)parked.update(1/120,{steer:1},settings,road);
assert.equal(parked.heading,0,'Steering at rest does not rotate the body');
const left=settle(DrivingModel,80,-.6),right=settle(DrivingModel,80,.6);
assert.ok(Math.abs(left.x+right.x)<1e-9&&Math.abs(left.z-right.z)<1e-9,'Left/right steering remains symmetric');
const released=settle(DrivingModel,100,1);for(let i=0;i<120;i++)tick(released,100,0);
assert.ok(Math.abs(released.yawRate)<.0001&&Math.abs(released.steer)<.0001,'Released steering fully recentres');
let steeringReference;
for(const fps of [30,60,120]){
  const c=new DrivingModel();
  for(const [seconds,input] of [[3,{throttle:1}],[1,{throttle:1,steer:1}],[.5,{throttle:1,steer:-1}],[1,{}]]){
    for(let i=0;i<seconds*fps;i++)c.update(1/fps,input,settings,road);
  }
  if(fps===30)steeringReference=c;
  else assert.ok(Math.hypot(c.x-steeringReference.x,c.z-steeringReference.z)<.001,'Mixed steering must be frame-rate independent');
}
console.log(JSON.stringify({steeringRegression:'passed',...measured},null,2));
