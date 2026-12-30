// Conservative swept camera boom against solid footprints (supporting optional minY/maxY height bounds).
export function safeCameraPosition(anchor,desired,world,clearance=.4){
  const dx=desired.x-anchor.x,dz=desired.z-anchor.z,dy=desired.y-anchor.y;let fraction=1;
  const list=world.queryColliders?world.queryColliders((anchor.x+desired.x)*.5,(anchor.z+desired.z)*.5,Math.hypot(dx,dz)*.5+clearance+32):world.colliders||[];
  for(const b of list){
    let enter=0,leave=1;
    for(const [p,d,lo,hi] of [[anchor.x,dx,b.x-b.halfX-clearance,b.x+b.halfX+clearance],[anchor.z,dz,b.z-b.halfZ-clearance,b.z+b.halfZ+clearance]]){
      if(Math.abs(d)<1e-8){if(p<lo||p>hi){enter=2;break;}}
      else{const a=(lo-p)/d,c=(hi-p)/d;enter=Math.max(enter,Math.min(a,c));leave=Math.min(leave,Math.max(a,c));}
    }
    if(enter<=leave&&enter>=0&&enter<=1){
      const hitY=anchor.y+dy*enter;
      if((b.maxY!==undefined&&hitY>=b.maxY)||(b.minY!==undefined&&hitY<=b.minY-clearance))continue;
      fraction=Math.min(fraction,Math.max(0,enter-.025));
    }
  }
  const x=anchor.x+dx*fraction,z=anchor.z+dz*fraction;
  let y=anchor.y+dy*fraction;
  y=Math.max(y,(world.heightAt?.(x,z)||0)+clearance);
  return {x,y,z};
}
