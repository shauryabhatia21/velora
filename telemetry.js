export class Telemetry {
  constructor(){this.samples=[];this.started=performance.now();this.loadMs=0;this.lastReport=0;}
  loaded(){this.loadMs=performance.now()-this.started;}
  sample(ms,renderer,node,enabled){
    if(ms>0&&ms<2000){this.samples.push(ms);if(this.samples.length>300)this.samples.shift();}
    node.hidden=!enabled;
    if(!enabled||performance.now()-this.lastReport<1000)return;
    this.lastReport=performance.now();const sorted=[...this.samples].sort((a,b)=>a-b);
    const p=q=>sorted[Math.floor((sorted.length-1)*q)]||0;
    const memory=performance.memory?.usedJSHeapSize;
    node.textContent=`FRAME median ${p(.5).toFixed(1)} ms · p95 ${p(.95).toFixed(1)} ms\n${renderer.info.render.calls} draws · ${Math.round(renderer.info.render.triangles/1000)}k triangles\n${renderer.info.memory.geometries} geometries · ${renderer.info.memory.textures} textures\nStartup ${Math.round(this.loadMs)} ms · JS heap ${memory?Math.round(memory/1048576)+' MB':'unavailable'}`;
  }
}
