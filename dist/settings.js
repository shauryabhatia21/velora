export const DEFAULTS=Object.freeze({
  maxSpeed:360,
  handling:1,
  traction:true,
  deadzone:.12,
  volume:.35,
  night:false,
  quality:'high',
  color:'#c5e85b',
  vehicle:'velora_gt',
  muted:false,
  drivingMode:'sport',
  drivetrain:'rwd',
  abs:true,
  telemetry:false,
  weather:'golden',
  headlights:'auto',
  ao:true,
  motionBlur:true,
  bloom:true,
  touchMode:'auto',
});
const KEY='velora-settings-v2';
export function restoreHandling(prefs){
  return {...prefs,...Object.fromEntries(['handling','traction','deadzone','drivingMode','drivetrain','abs'].map(key=>[key,DEFAULTS[key]]))};
}
export function sanitizeSettings(raw={}){
  if(!raw||typeof raw!=='object')raw={};const prefs={...DEFAULTS};
  for(const key of Object.keys(prefs))if(typeof raw[key]===typeof prefs[key])prefs[key]=raw[key];
  for(const [key,lo,hi] of [['maxSpeed',80,400],['handling',.5,1.5],['deadzone',.03,.3],['volume',0,1]])prefs[key]=Number.isFinite(prefs[key])?Math.max(lo,Math.min(hi,prefs[key])):DEFAULTS[key];
  for(const [key,values] of [
    ['quality',['low','medium','high','ultra']],
    ['vehicle',['velora_gt','kurama_rs','kaiser_s8','alpin_x7','monza_spider']],
    ['drivingMode',['arcade','sport','simulation']],
    ['drivetrain',['rwd','fwd','awd']],
    ['weather',['golden','fog','dusk','dynamic']],
    ['headlights',['auto','on','off']],
    ['touchMode',['auto','buttons','slider','off']],
  ])if(!values.includes(prefs[key]))prefs[key]=DEFAULTS[key];
  if(!/^#[a-f\d]{6}$/i.test(prefs.color))prefs.color=DEFAULTS.color;
  return prefs;
}
export function readSettings(storage){
  try{storage??=globalThis.localStorage;const data=JSON.parse(storage.getItem(KEY)||'null');const legacy=JSON.parse(storage.getItem('velora-v1')||'{}');const record=data?.version===2?data:{prefs:legacy,best:legacy?.best};return {prefs:sanitizeSettings(record.prefs),best:Number.isFinite(record.best)&&record.best>0?record.best:0};}catch{return {prefs:{...DEFAULTS},best:0};}
}
export function writeSettings(prefs,best,storage){
  try{storage??=globalThis.localStorage;const old=JSON.parse(storage.getItem(KEY)||'null');if(old?.version>2)return false;storage.setItem(KEY,JSON.stringify({version:2,prefs:sanitizeSettings(prefs),best:Number.isFinite(best)&&best>0?best:0}));return true;}catch{return false;}
}
