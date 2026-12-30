import * as THREE from './vendor/three.module.js';

export const WEATHER_MODES = Object.freeze(['golden', 'fog', 'dusk', 'dynamic']);

export const WEATHER_LABELS = Object.freeze({
  golden: 'GOLDEN HOUR',
  fog: 'MORNING MIST',
  dusk: 'AFTER HOURS',
  dynamic: 'DYNAMIC SKY',
});

const PRESETS = {
  daylight: {
    night: 0,
    sunElevation: 0.72,
    sunAzimuth: 1.92,
    turbidity: 0.65,
    fogDensity: 0.00018,
    fogColor: new THREE.Color(0x9acced),
    skyZenith: new THREE.Color(0x14539e),
    skyHorizon: new THREE.Color(0x8ec5ed),
    sunColor: new THREE.Color(0xfff8ec),
    hemiSky: new THREE.Color(0xbce4ff),
    hemiGround: new THREE.Color(0x7c7b6a),
    hemiIntensity: 1.85,
    sunIntensity: 3.95,
    ambientIntensity: 0.24,
    mistWetness: 0.0,
    cloudCover: 0.34,
    mistDensity: 0.08,
    exposure: 1.04,
    headlightAuto: 0.0,
  },
  golden: {
    night: 0,
    sunElevation: 0.25,
    sunAzimuth: 2.34,
    turbidity: 0.98,
    fogDensity: 0.00029,
    fogColor: new THREE.Color(0xdcc29e),
    skyZenith: new THREE.Color(0x285678),
    skyHorizon: new THREE.Color(0xf0ba7c),
    sunColor: new THREE.Color(0xffdfa6),
    hemiSky: new THREE.Color(0xb4daea),
    hemiGround: new THREE.Color(0x80725b),
    hemiIntensity: 1.75,
    sunIntensity: 3.72,
    ambientIntensity: 0.22,
    mistWetness: 0.0,
    cloudCover: 0.38,
    mistDensity: 0.12,
    exposure: 1.05,
    headlightAuto: 0.0,
  },
  fog: {
    night: 0.06,
    sunElevation: 0.20,
    sunAzimuth: 2.22,
    turbidity: 1.85,
    fogDensity: 0.00142,
    fogColor: new THREE.Color(0xc2c7c8),
    skyZenith: new THREE.Color(0x526f82),
    skyHorizon: new THREE.Color(0xd4cfca),
    sunColor: new THREE.Color(0xffdcb2),
    hemiSky: new THREE.Color(0xc6d6de),
    hemiGround: new THREE.Color(0x828988),
    hemiIntensity: 1.70,
    sunIntensity: 2.15,
    ambientIntensity: 0.32,
    mistWetness: 0.65,
    cloudCover: 0.72,
    mistDensity: 0.92,
    exposure: 1.04,
    headlightAuto: 0.9,
  },
  dusk: {
    night: 1.0,
    sunElevation: -0.04,
    sunAzimuth: 2.48,
    turbidity: 1.25,
    fogDensity: 0.00054,
    fogColor: new THREE.Color(0x131e30),
    skyZenith: new THREE.Color(0x07101f),
    skyHorizon: new THREE.Color(0x2d2842),
    sunColor: new THREE.Color(0x8eb1e8),
    hemiSky: new THREE.Color(0x617eb5),
    hemiGround: new THREE.Color(0x202a38),
    hemiIntensity: 0.82,
    sunIntensity: 0.85,
    ambientIntensity: 0.22,
    mistWetness: 0.22,
    cloudCover: 0.42,
    mistDensity: 0.28,
    exposure: 1.14,
    headlightAuto: 1.0,
  },
};

export function createWeatherController() {
  let mode = 'golden';
  let nightOverride = false;
  let cycleClock = 0;

  const current = {
    night: PRESETS.golden.night,
    sunElevation: PRESETS.golden.sunElevation,
    sunAzimuth: PRESETS.golden.sunAzimuth,
    turbidity: PRESETS.golden.turbidity,
    fogDensity: PRESETS.golden.fogDensity,
    fogColor: PRESETS.golden.fogColor.clone(),
    skyZenith: PRESETS.golden.skyZenith.clone(),
    skyHorizon: PRESETS.golden.skyHorizon.clone(),
    sunColor: PRESETS.golden.sunColor.clone(),
    hemiSky: PRESETS.golden.hemiSky.clone(),
    hemiGround: PRESETS.golden.hemiGround.clone(),
    hemiIntensity: PRESETS.golden.hemiIntensity,
    sunIntensity: PRESETS.golden.sunIntensity,
    ambientIntensity: PRESETS.golden.ambientIntensity,
    mistWetness: PRESETS.golden.mistWetness,
    cloudCover: PRESETS.golden.cloudCover,
    mistDensity: PRESETS.golden.mistDensity,
    exposure: PRESETS.golden.exposure,
    headlightAuto: PRESETS.golden.headlightAuto,
    sunDir: new THREE.Vector3(),
  };

  function computeTarget() {
    if (nightOverride) return PRESETS.dusk;
    if (mode !== 'dynamic') return PRESETS[mode] || PRESETS.golden;

    // Smooth 4-stage coastal sky loop starting in crisp midday daylight (~180 s full cycle).
    const order = [PRESETS.daylight, PRESETS.golden, PRESETS.fog, PRESETS.dusk];
    const phase = (cycleClock / 45) % order.length;
    const i0 = Math.floor(phase);
    const i1 = (i0 + 1) % order.length;
    const f = phase - i0;
    const t = f * f * (3 - 2 * f);
    const a = order[i0];
    const b = order[i1];
    return {
      night: THREE.MathUtils.lerp(a.night, b.night, t),
      sunElevation: THREE.MathUtils.lerp(a.sunElevation, b.sunElevation, t),
      sunAzimuth: THREE.MathUtils.lerp(a.sunAzimuth, b.sunAzimuth, t),
      turbidity: THREE.MathUtils.lerp(a.turbidity, b.turbidity, t),
      fogDensity: THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, t),
      fogColor: a.fogColor.clone().lerp(b.fogColor, t),
      skyZenith: a.skyZenith.clone().lerp(b.skyZenith, t),
      skyHorizon: a.skyHorizon.clone().lerp(b.skyHorizon, t),
      sunColor: a.sunColor.clone().lerp(b.sunColor, t),
      hemiSky: a.hemiSky.clone().lerp(b.hemiSky, t),
      hemiGround: a.hemiGround.clone().lerp(b.hemiGround, t),
      hemiIntensity: THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, t),
      sunIntensity: THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, t),
      ambientIntensity: THREE.MathUtils.lerp(a.ambientIntensity, b.ambientIntensity, t),
      mistWetness: THREE.MathUtils.lerp(a.mistWetness, b.mistWetness, t),
      cloudCover: THREE.MathUtils.lerp(a.cloudCover, b.cloudCover, t),
      mistDensity: THREE.MathUtils.lerp(a.mistDensity, b.mistDensity, t),
      exposure: THREE.MathUtils.lerp(a.exposure, b.exposure, t),
      headlightAuto: THREE.MathUtils.lerp(a.headlightAuto, b.headlightAuto, t),
    };
  }

  function update(dt) {
    const step = Math.min(Math.max(dt || 0, 0), 0.1);
    cycleClock += step;
    const target = computeTarget();
    const rate = step > 0 ? 1 - Math.exp(-step * 2.6) : 1;

    current.night = THREE.MathUtils.lerp(current.night, nightOverride ? Math.max(target.night, 0.92) : target.night, rate);
    current.sunElevation = THREE.MathUtils.lerp(current.sunElevation, target.sunElevation, rate);
    current.sunAzimuth = THREE.MathUtils.lerp(current.sunAzimuth, target.sunAzimuth, rate);
    current.turbidity = THREE.MathUtils.lerp(current.turbidity, target.turbidity, rate);
    current.fogDensity = THREE.MathUtils.lerp(current.fogDensity, target.fogDensity, rate);
    current.fogColor.lerp(target.fogColor, rate);
    current.skyZenith.lerp(target.skyZenith, rate);
    current.skyHorizon.lerp(target.skyHorizon, rate);
    current.sunColor.lerp(target.sunColor, rate);
    current.hemiSky.lerp(target.hemiSky, rate);
    current.hemiGround.lerp(target.hemiGround, rate);
    current.hemiIntensity = THREE.MathUtils.lerp(current.hemiIntensity, target.hemiIntensity, rate);
    current.sunIntensity = THREE.MathUtils.lerp(current.sunIntensity, target.sunIntensity, rate);
    current.ambientIntensity = THREE.MathUtils.lerp(current.ambientIntensity, target.ambientIntensity, rate);
    current.mistWetness = THREE.MathUtils.lerp(current.mistWetness, target.mistWetness, rate);
    current.cloudCover = THREE.MathUtils.lerp(current.cloudCover, target.cloudCover, rate);
    current.mistDensity = THREE.MathUtils.lerp(current.mistDensity, target.mistDensity, rate);
    current.exposure = THREE.MathUtils.lerp(current.exposure, target.exposure, rate);
    current.headlightAuto = THREE.MathUtils.lerp(current.headlightAuto, target.headlightAuto, rate);

    const elev = Math.max(0.11, current.sunElevation);
    current.sunDir.set(
      Math.cos(elev) * Math.cos(current.sunAzimuth),
      Math.sin(elev),
      Math.cos(elev) * Math.sin(current.sunAzimuth)
    ).normalize();

    return current;
  }

  update(0);

  return {
    state: current,
    setMode(next) {
      if (WEATHER_MODES.includes(next)) {
        mode = next;
        if (next === 'dynamic') cycleClock = 0;
      }
    },
    getMode() {
      return mode;
    },
    setNight(flag) {
      nightOverride = !!flag;
    },
    update,
  };
}
