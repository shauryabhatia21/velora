// Deterministic, frame-rate independent arcade vehicle dynamics. Units: metres, seconds.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const approach = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const finite = (v, fallback = 0) => Number.isFinite(v) ? v : fallback;
export const DRIVING_MODES = Object.freeze({
  arcade: {grip:13, response:14, yaw:1.65, steeringSpeed:50},
  sport: {grip:10.8, response:12, yaw:1.5, steeringSpeed:45},
  simulation: {grip:7.8, response:10, yaw:1.25, steeringSpeed:40},
});
const RATIOS=[4.1,2.85,2.05,1.55,1.2,.94,.70];

export class DrivingModel {
  constructor(spawn = {}) { this.reset(spawn); }

  reset(spawn = {}) {
    this.x = finite(spawn.x);
    this.y = finite(spawn.y);
    this.z = finite(spawn.z);
    this.heading = finite(spawn.heading);
    this.speed = 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.steer = 0;
    this.yawRate = 0;
    this.distance = 0;
    this.drift = 0;
    this.boost = 1;
    this.boosting = false;
    this.braking = false;
    this.reverse = false;
    this.grounded = true;
    this.airborneTime = 0;
    this.slope = 0;
    this.bank = 0;
    this.wheelCompression = [0.25, 0.25, 0.25, 0.25];
    this._reverseHold = 0;
    this._collisionCooldown = 0;
    this._nitroRecovery = 0;
    this._landingCompression = 0;
    this.gear=0;this.rpm=900;this.shiftTimer=0;this.shiftCooldown=0;this.shifting=false;
    this.bodyPitch=0;this.bodyRoll=0;this.pitchVelocity=0;this.rollVelocity=0;
  }

  update(dt, input = {}, settings = {}, world = {}) {
    // Discard a tab-resume gap instead of teleporting across the map.
    dt = clamp(finite(dt), 0, 0.10);
    if (dt === 0) return { collision: false, offroad: world.isRoad ? !world.isRoad(this.x, this.z) : false };
    const steps = Math.max(1, Math.ceil(dt * 120));
    const h = dt / steps;
    const controls = {
      throttle: clamp(finite(input.throttle), 0, 1),
      brake: clamp(finite(input.brake), 0, 1),
      steer: clamp(finite(input.steer), -1, 1),
      handbrake: !!input.handbrake,
      boost: !!input.boost,
    };
    const topSpeed = clamp(finite(settings.maxSpeed, 360), 80, 400) / 3.6;
    const handling = clamp(finite(settings.handling, 1), 0.5, 1.5);
    const traction = settings.traction !== false;
    const profile=DRIVING_MODES[settings.drivingMode]||DRIVING_MODES.sport;
    const drivetrain=['rwd','fwd','awd'].includes(settings.drivetrain)?settings.drivetrain:'rwd';
    const hasHeight = typeof world.heightAt === 'function';
    let collision = false;
    let offroad = false;
    for (let step = 0; step < steps; step++) {
      offroad = world.isRoad ? !world.isRoad(this.x, this.z) : false;
      this._collisionCooldown = Math.max(0, this._collisionCooldown - h);
      this._nitroRecovery = Math.max(0, this._nitroRecovery - h);
      this._landingCompression = Math.max(0, this._landingCompression - h * 3.8);
      const recentring = Math.abs(controls.steer) < .001;
      const countersteering = controls.steer * this.steer < 0;
      this.steer = approach(this.steer, controls.steer, recentring || countersteering ? 18 : profile.response, h);

      // 4-wheel terrain contact & vertical slope sampling.
      const sinH = Math.sin(this.heading), cosH = Math.cos(this.heading);
      let hC = this.y, hF = this.y, hB = this.y, hL = this.y, hR = this.y;
      if (hasHeight) {
        hC = finite(world.heightAt(this.x, this.z, this.y), 0);
        hF = finite(world.heightAt(this.x + sinH * 1.38, this.z + cosH * 1.38, this.y), hC);
        hB = finite(world.heightAt(this.x - sinH * 1.35, this.z - cosH * 1.35, this.y), hC);
        hL = finite(world.heightAt(this.x + cosH * 0.94, this.z - sinH * 0.94, this.y), hC);
        hR = finite(world.heightAt(this.x - cosH * 0.94, this.z + sinH * 0.94, this.y), hC);
        this.slope = Math.atan2(hF - hB, 2.73);
        this.bank = Math.atan2(hL - hR, 1.88);
      } else {
        this.slope = 0;
        this.bank = 0;
      }

      if (hasHeight) {
        if (!this.grounded || this.y > hC + 0.08) {
          this.grounded = false;
          this.airborneTime += h;
          this.vy -= 9.81 * h;
          this.y += this.vy * h;
        }
        if (this.y <= hC + 0.02) {
          if (!this.grounded && this.vy < -0.9) {
            const impactLoad = clamp(-this.vy / 12, 0.08, 0.75);
            this._landingCompression = Math.max(this._landingCompression, impactLoad);
            this.pitchVelocity -= impactLoad * 0.55;
            if (this._collisionCooldown === 0 && -this.vy > 4.5) {
              collision = true;
              this._collisionCooldown = 0.25;
            }
          }
          this.y = hC;
          this.vy = 0;
          this.grounded = true;
          this.airborneTime = 0;
        } else if (this.grounded) {
          // Track road/bridge crest; launch cleanly if crest drops faster than vy threshold.
          const riseDelta = hC - this.y;
          const absF = Math.abs(this.vx * sinH + this.vz * cosH);
          if (riseDelta < -0.05 && absF > 14 && (hC - hF) / 1.38 > 0.22) {
            this.grounded = false;
            this.vy = Math.sin(-this.slope) * absF * 0.45;
          } else {
            this.y = hC;
          }
        }
      }

      const groundScale = this.grounded ? 1 : 0.16;

      let forward = this.vx * sinH + this.vz * cosH;
      if (controls.brake > 0.08 && controls.throttle < 0.08 && forward < 0.65) {
        this._reverseHold += h;
      } else {
        this._reverseHold = 0;
      }
      this.reverse = this._reverseHold > 0.32 || (forward < -0.3 && controls.brake > 0.08 && controls.throttle < 0.08);
      this._transmission(h,forward,controls);
      this.braking = controls.brake > 0.03 && forward > 0.5 || controls.handbrake;
      this.boosting = controls.boost && controls.throttle > 0.25 && this.boost > 0.01 && forward > 4 && !this.reverse;
      if (this.boosting) {
        this.boost = Math.max(0, this.boost - h * 0.16);
        this._nitroRecovery = 1.4;
      } else if (this._nitroRecovery === 0) {
        this.boost = Math.min(1, this.boost + h * 0.085);
      }

      // Nitro improves acceleration while respecting the player's speed governor.
      const limit = topSpeed;
      const absSpeed = Math.abs(forward);
      let acceleration = 0;
      if (controls.throttle > 0) {
        // The accelerator also brakes a reversing car before driving forward.
        if (forward < -0.2) acceleration += controls.throttle * 19 * groundScale;
        else acceleration += controls.throttle * (18.6 - 5.8 * clamp(forward / limit, 0, 1)) * (offroad ? 0.68 : 1)
          * (this.shifting ? .28 : .92+.16*Math.sin(clamp(this.rpm/7200,0,1)*Math.PI))
          * (drivetrain==='fwd'?1-Math.abs(this.steer)*.15:drivetrain==='awd'?1.04:1) * groundScale;
      }
      if (controls.brake > 0) {
        if (this.reverse) acceleration -= controls.brake * 6.8 * (1 - clamp(-forward / 15, 0, 1)) * groundScale;
        else if (forward > 0) acceleration -= Math.min(forward / Math.max(h, 0.001), controls.brake * 30 * groundScale);
      }
      if (this.boosting) acceleration += 15 * groundScale;
      // Slope-aware gravity force along travel vector (zero on level roads).
      if (this.grounded && Math.abs(this.slope) > 0.002) {
        acceleration -= 9.81 * Math.sin(this.slope);
      }
      if (absSpeed > 0.01) {
        const dragBase = this.grounded ? (0.23 + (offroad ? absSpeed * 0.16 : 0)) : 0.04;
        const resistance = dragBase + absSpeed * absSpeed * 0.00075;
        acceleration -= Math.sign(forward) * Math.min(resistance, absSpeed / Math.max(h, 0.001));
      }
      if (controls.handbrake && absSpeed > 0.05 && this.grounded) acceleration -= Math.sign(forward) * Math.min(6.0, absSpeed / Math.max(h, 0.001));
      // Configurable maximum speed is a governor, so the slider controls actual road speed.
      if (forward >= limit) acceleration = Math.min(acceleration, -Math.min(30, (forward - limit) * 3));
      if (forward < -15 && acceleration < 0) acceleration = 0;

      // With the nose along +Z, screen-right is local -X: right input needs negative yaw.
      // Limit full-lock authority BEFORE applying the stick amount.
      const geometricYaw = absSpeed / 2.72 * Math.tan(.51 / (1 + absSpeed * .041));
      const speedYaw = profile.yaw / (1 + Math.pow(absSpeed / profile.steeringSpeed, 1.7));
      const fullLockYaw = Math.min(geometricYaw, speedYaw) * (this.grounded ? 1 : 0.25);
      const desiredYaw = -Math.sign(forward) * fullLockYaw * this.steer * handling * (controls.handbrake ? 1.55 : 1);
      const yawResponse = controls.handbrake ? 6 : recentring || countersteering ? 18 : 14;
      this.yawRate = approach(this.yawRate, desiredYaw, yawResponse, h);
      this.heading += this.yawRate * h;
      // Keep the heading bounded even after hours of driving.
      if (this.heading > Math.PI) this.heading -= Math.PI * 2;
      if (this.heading < -Math.PI) this.heading += Math.PI * 2;
      const sin = Math.sin(this.heading), cos = Math.cos(this.heading);
      forward = this.vx * sin + this.vz * cos;
      let lateral = this.vx * cos - this.vz * sin;
      forward += acceleration * h;
      const brakeGrip=settings.abs===false&&controls.brake>.75&&absSpeed>8?.55:1;
      const driveGrip=drivetrain==='awd'?1.12:drivetrain==='rwd'&&!traction?1-controls.throttle*.18:1;
      const grip = (this.grounded ? (controls.handbrake ? 1.35 : traction ? profile.grip : profile.grip*.43) * (offroad ? 0.62 : 1) * brakeGrip * driveGrip : 0.6);
      lateral *= Math.exp(-grip * h);
      if (Math.abs(forward) < 0.035 && !controls.throttle && !this.reverse && Math.abs(this.slope) < 0.01) forward = 0;
      this.vx = sin * forward + cos * lateral;
      this.vz = cos * forward - sin * lateral;
      const oldX = this.x, oldZ = this.z;
      this.x += this.vx * h;
      this.z += this.vz * h;
      const hit = this._collide(world);
      // Prevent climbing sheer eroded cliffs off-road (> ~32 deg slope).
      if (hasHeight && offroad) {
        const nextY = finite(world.heightAt(this.x, this.z), this.y);
        const stepDist = Math.hypot(this.x - oldX, this.z - oldZ);
        if (stepDist > 0.005 && (nextY - hC) / stepDist > 0.62) {
          this.x = oldX;
          this.z = oldZ;
          this.vx *= -0.25;
          this.vz *= -0.25;
          if (this._collisionCooldown === 0) { collision = true; this._collisionCooldown = 0.4; }
        }
      }
      if (hit && this._collisionCooldown === 0) {
        collision = true;
        this._collisionCooldown = 0.5;
      }
      this.distance += Math.hypot(this.x - oldX, this.z - oldZ);
      this.speed = this.vx * sin + this.vz * cos;
      const slip = Math.abs(lateral) / Math.max(5, Math.abs(this.speed));
      this.drift = approach(this.drift, this.grounded ? clamp(slip * 2.9, 0, 1) : 0, 7, h);
      // Damped sprung-body response + 4-wheel suspension travel.
      const pitchTarget=clamp(-acceleration*.0022,-.05,.055);
      const rollTarget=clamp(this.yawRate*this.speed*.003,-.065,.065);
      this.pitchVelocity+=(90*(pitchTarget-this.bodyPitch)-17*this.pitchVelocity)*h;
      this.rollVelocity+=(75*(rollTarget-this.bodyRoll)-15*this.rollVelocity)*h;
      this.bodyPitch+=this.pitchVelocity*h;this.bodyRoll+=this.rollVelocity*h;
      const lComp = this._landingCompression;
      this.wheelCompression[0] = clamp(0.25 + lComp - this.bodyPitch * 4.5 + this.bodyRoll * 3.8 + (hF + hL - 2 * hC) * 0.25, 0, 1);
      this.wheelCompression[1] = clamp(0.25 + lComp - this.bodyPitch * 4.5 - this.bodyRoll * 3.8 + (hF + hR - 2 * hC) * 0.25, 0, 1);
      this.wheelCompression[2] = clamp(0.25 + lComp + this.bodyPitch * 4.5 + this.bodyRoll * 3.8 + (hB + hL - 2 * hC) * 0.25, 0, 1);
      this.wheelCompression[3] = clamp(0.25 + lComp + this.bodyPitch * 4.5 - this.bodyRoll * 3.8 + (hB + hR - 2 * hC) * 0.25, 0, 1);
    }
    return { collision, offroad };
  }

  _transmission(dt,speed,controls){
    this.shiftTimer=Math.max(0,this.shiftTimer-dt);this.shiftCooldown=Math.max(0,this.shiftCooldown-dt);
    const wheelRPM=Math.abs(speed)*60/(2*Math.PI*.37)*3.5;
    if(this.reverse||speed<-.3)this.gear=-1;
    else if(Math.abs(speed)<.2&&controls.throttle<.05)this.gear=0;
    else if(this.gear<1)this.gear=1;
    if(this.gear>0&&this.shiftCooldown===0){
      const coupled=wheelRPM*RATIOS[this.gear-1];let next=this.gear;
      if(coupled>6500&&this.gear<7)next++;
      else if(coupled<(controls.throttle>.6?3100:2100)&&this.gear>1)next--;
      if(next!==this.gear){this.gear=next;this.shiftTimer=.18;this.shiftCooldown=.55;}
    }
    this.shifting=this.shiftTimer>0;
    const ratio=this.gear<0?3.2:RATIOS[Math.max(0,this.gear-1)];
    const coupled=wheelRPM*ratio;
    const launch=900+controls.throttle*1700;
    this.rpm=approach(this.rpm,clamp(Math.max(coupled,launch),900,7200),this.shifting?15:10,dt);
  }

  _collide(world) {
    // Three overlapping circles approximate the coupe's footprint. 120 Hz substeps
    // prevent a thin wall from being skipped even at full nitro speed.
    const radius = 1.02;
    const sin = Math.sin(this.heading), cos = Math.cos(this.heading);
    const extentX = Math.abs(sin) * 1.14 + radius;
    const extentZ = Math.abs(cos) * 1.14 + radius;
    let hit = false;
    const resolve = (nx, nz, depth) => {
      this.x += nx * (depth + 0.002);
      this.z += nz * (depth + 0.002);
      const into = this.vx * nx + this.vz * nz;
      if (into < -0.15) {
        this.vx -= nx * into * 1.12;
        this.vz -= nz * into * 1.12;
        // Preserve sliding along a wall, dissipate a little impact energy.
        this.vx *= 0.84;
        this.vz *= 0.84;
        this.yawRate *= 0.45;
        hit = true;
      }
    };
    if (world.bounds) {
      const b = world.bounds;
      if (this.x < b.minX + extentX) resolve(1, 0, b.minX + extentX - this.x);
      if (this.x > b.maxX - extentX) resolve(-1, 0, this.x - b.maxX + extentX);
      if (this.z < b.minZ + extentZ) resolve(0, 1, b.minZ + extentZ - this.z);
      if (this.z > b.maxZ - extentZ) resolve(0, -1, this.z - b.maxZ + extentZ);
    }
    const candidates = world.queryColliders ? world.queryColliders(this.x, this.z, extentX + extentZ + 8) : (world.colliders || []);
    for (const b of candidates) {
      if ((b.maxY !== undefined && this.y >= b.maxY) || (b.minY !== undefined && this.y + 1.35 <= b.minY)) continue;
      if (Math.abs(this.x-b.x) > b.halfX+extentX || Math.abs(this.z-b.z) > b.halfZ+extentZ) continue;
      for (const offset of [-1.14, 0, 1.14]) {
        const circleX=this.x+sin*offset, circleZ=this.z+cos*offset;
        const dx=circleX-b.x, dz=circleZ-b.z;
        const closestX = clamp(circleX, b.x - b.halfX, b.x + b.halfX);
        const closestZ = clamp(circleZ, b.z - b.halfZ, b.z + b.halfZ);
        const nx = circleX - closestX, nz = circleZ - closestZ;
        const length = Math.hypot(nx, nz);
        if (length >= radius) continue;
        if (length > 0.0001) resolve(nx / length, nz / length, radius - length);
        else {
          const escapeX = b.halfX - Math.abs(dx), escapeZ = b.halfZ - Math.abs(dz);
          if (escapeX < escapeZ) resolve(dx < 0 ? -1 : 1, 0, escapeX + radius);
          else resolve(0, dz < 0 ? -1 : 1, escapeZ + radius);
        }
      }
    }
    return hit;
  }
}
