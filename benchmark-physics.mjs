import {execFileSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {DrivingModel as Current} from './dist/driving.js';
const old=execFileSync('git',['show','checkpoint/ultimate-baseline-20261104:dist/driving.js'],{encoding:'utf8'});
const {DrivingModel:Baseline}=await import('data:text/javascript;base64,'+Buffer.from(old).toString('base64'));
const world={isRoad:()=>true,colliders:[]};
for(const [name,Model] of [['baseline',Baseline],['driverUpdate',Current]]){
 const times=[];for(let n=0;n<6;n++){const car=new Model();const start=performance.now();for(let i=0;i<100000;i++)car.update(1/120,{throttle:.8,steer:.2},{maxSpeed:280},world);if(n)times.push(performance.now()-start);}
 times.sort((a,b)=>a-b);console.log(JSON.stringify({name,steps:100000,medianMs:times[2],microsecondsPerStep:times[2]/100,warmupRuns:1,measuredRuns:5,scope:'Node CPU only; empty road, not browser/GPU FPS'}));
}
