import * as THREE from './vendor/three.module.js';
import { createWorld } from './world.js';
import { createCar } from './car.js';
import { DrivingModel } from './driving.js';
import { InputController } from './input.js';
import { EngineAudio } from './audio.js';
import { safeCameraPosition } from './camera-safety.js';
import { Telemetry } from './telemetry.js';
import { readSettings, writeSettings, restoreHandling } from './settings.js';
import { WEATHER_MODES, WEATHER_LABELS } from './weather.js';
import { createPostProcessor } from './postprocess.js';
import { AssetManager } from './assets.js';

const telemetry = new Telemetry();
const $ = id => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const timeText = t => `${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(2).padStart(5, '0')}`;

const savedSettings = readSettings();
let prefs = savedSettings.prefs, savedBest = savedSettings.best;
let discovered = new Set();
try {
  const saved = JSON.parse(localStorage.getItem('velora-discoveries-v2') || '[]');
  if (Array.isArray(saved)) discovered = new Set(saved.filter(x => typeof x === 'string'));
} catch {}
function savePrefs() { writeSettings(prefs, savedBest); }

let renderer, scene, camera, world, car, model, input, audio, postProcessor, assetManager;
let mode = 'menu', panel = null, selectedRoute = 'free', cameraMode = 0;
let elapsed = 0, previous = 0, accumulator = 0, frameCount = 0;
let sessionDistance = 0, sessionTop = 0, driftScore = 0, driftComboTimer = 0;
let toastTimer = 0, lastPad = false, lastCollision = -10;
let lastStatus = { offroad: false }, lastSurface = { surface: 'asphalt', softness: 0 };
let activeRace = null, gateMeshes = [], traffic = [], skidIndex = 0;

const neutral = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false, lookX: 0, lookY: 0 };
const desiredCamera = new THREE.Vector3(), target = new THREE.Vector3(), smoothTarget = new THREE.Vector3();
const headlightWorld = { left: new THREE.Vector3(), right: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), intensity: 0 };
let skidMesh, skidLast = { x: 0, z: 0 }, lastRutPos = { x: 1e6, z: 1e6 };

const touchDevice = matchMedia('(pointer:coarse)').matches || (navigator.maxTouchPoints || 0) > 0;
if (touchDevice) document.body.classList.add('touch');

const VEHICLES = {
  velora_gt: { brand: 'VELORA', model: 'VXR GT', url: './assets/models/vehicles/velora_gt_lod0.glb', origin: 'USA · GRAND TOURER', defaultColor: '#c5e85b' },
  kurama_rs: { brand: 'KURAMA', model: 'RS COUPE', url: './assets/models/vehicles/kurama_rs_lod0.glb', origin: 'JAPAN · TWIN-TURBO JDM', defaultColor: '#db383a' },
  kaiser_s8: { brand: 'KAISER', model: 'S8 AUTOBAHN', url: './assets/models/vehicles/kaiser_s8_lod0.glb', origin: 'GERMANY · V8 SPORT SEDAN', defaultColor: '#365872' },
  alpin_x7: { brand: 'ALPIN', model: 'X7 ALLROAD', url: './assets/models/vehicles/alpin_x7_lod0.glb', origin: 'SWITZERLAND · ALPINE AWD', defaultColor: '#d9dcd6' },
  monza_spider: { brand: 'MONZA', model: 'SPIDER', url: './assets/models/vehicles/monza_spider_lod0.glb', origin: 'ITALY · RIVIERA ROADSTER', defaultColor: '#c92328' },
};
const REGION_GRADES = {
  usa: [1.03, 1.00, 0.96],
  italy: [1.05, 1.01, 0.93],
  germany: [0.98, 1.00, 1.03],
  switzerland: [0.97, 1.01, 1.05],
  japan: [0.99, 0.98, 1.04],
};
let gpsTarget = null;
let lastRegionId = 'usa';
let bannerTimer = 0;

function needsLandscape() {
  return touchDevice && innerHeight > innerWidth;
}

function checkLandscapeGate() {
  const locked = needsLandscape();
  $('landscape-gate').hidden = !locked;
  document.body.classList.toggle('portrait-locked', locked);
  if (locked && mode === 'driving' && !panel) {
    input?.clear();
  }
  updateTouchVisibility();
}

async function selectVehicle(id, applyFactoryPaint = true) {
  if (!VEHICLES[id]) return;
  const v = VEHICLES[id];
  prefs.vehicle = id;
  if (applyFactoryPaint && v.defaultColor) prefs.color = v.defaultColor;
  syncSettings();
  savePrefs();
  const ok = await car?.userData?.attachBlenderModel?.(assetManager, v.url);
  if (ok) {
    car.userData.setColor?.(prefs.color);
    toast(`VEHICLE · ${v.brand} ${v.model}`);
  }
}
// Default fresh mobile/touch devices to balanced Medium preset for high FPS and thermals.
try {
  if (touchDevice && !localStorage.getItem('velora-settings-v2') && !localStorage.getItem('velora-v1')) {
    prefs.quality = 'medium';
  }
} catch {}
const vibrate = (ms = 8) => { try { navigator.vibrate?.(ms); } catch {} };

function shouldShowTouch() {
  if (prefs.touchMode === 'off') return false;
  if (prefs.touchMode === 'buttons' || prefs.touchMode === 'slider') return true;
  return touchDevice;
}

function updateTouchVisibility() {
  const show = shouldShowTouch() && mode === 'driving' && !panel;
  $('touch-controls').hidden = !show;
  const useSlider = prefs.touchMode === 'slider';
  $('touch-steer-buttons').hidden = useSlider;
  $('touch-steer-pad').hidden = !useSlider;
}

function toast(message, seconds = 3.6) {
  $('toast').textContent = message;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), seconds * 1000);
}
function startAudio() { audio?.start(); }

function initialize() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: !touchDevice, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.12, 5200);
    camera.layers.enableAll();
    world = createWorld(scene);
    car = createCar(prefs.color, world.textures);
    car.rotation.order = 'YXZ';
    scene.add(car);
    model = new DrivingModel(world.spawn);
    audio = new EngineAudio();
    audio.setVolume(prefs.volume);
    audio.setMuted(prefs.muted);
    input = new InputController(handleAction);
    input.deadzone = prefs.deadzone;
    postProcessor = createPostProcessor(renderer, scene, camera);
    assetManager = new AssetManager();

    createGates();
    createTraffic();
    createEffects();
    createDestinations();
    bindUI();

    world.setWeather(prefs.weather);
    world.setNight(prefs.night);
    syncSettings();
    applyQuality();
    world.atmosphere.updatePMREM(renderer, 0, world.weather.state, true);

    updateCar(0, neutral);
    updateCamera(1, neutral, true);
    world.update(0, 0, car.position, { cameraPosition: camera.position, viewportHeight: innerHeight, headlights: headlightWorld, active: true, quality: prefs.quality, isTouch: touchDevice });
    drawMap($('minimap'), false);
    resize();
    world.water.renderPlanarReflection(renderer, scene, camera, prefs.quality);
    postProcessor.render(0, world.weather.state);
    telemetry.loaded();

    // Non-blocking background upgrade to selected Blender Draco GLB vehicle + traffic + 5-region streaming.
    const activeVeh = VEHICLES[prefs.vehicle] || VEHICLES.velora_gt;
    car.userData.attachBlenderModel?.(assetManager, activeVeh.url);
    upgradeTrafficModels?.();
    world.streamRegionAssets?.(assetManager, prefs.quality);
    checkLandscapeGate();

    $('loading').style.opacity = '0';
    setTimeout(() => { $('loading').hidden = true; }, 750);
    requestAnimationFrame(frame);
  } catch (error) {
    console.error(error);
    $('load-message').innerHTML = 'The 3D engine could not start.<br>Please open this game in an updated Chrome or Edge browser with hardware acceleration enabled.';
    document.querySelector('.load-line').hidden = true;
  }
}

function applyQuality() {
  const preset = {
    low: { ratio: 0.85, shadow: 0, frustum: 60 },
    medium: { ratio: touchDevice ? 1.1 : 1.3, shadow: 1024, frustum: 85 },
    high: { ratio: touchDevice ? 1.3 : 1.55, shadow: 2048, frustum: 125 },
    ultra: { ratio: 2.0, shadow: 4096, frustum: 155 },
  }[prefs.quality] || { ratio: 1.55, shadow: 2048, frustum: 125 };
  const pr = Math.min(devicePixelRatio || 1, preset.ratio);
  renderer.setPixelRatio(pr);
  renderer.shadowMap.enabled = !!preset.shadow;
  const f = preset.frustum;
  if (world.sun.shadow.camera.right !== f) {
    world.sun.shadow.camera.left = -f; world.sun.shadow.camera.right = f;
    world.sun.shadow.camera.top = f; world.sun.shadow.camera.bottom = -f;
    world.sun.shadow.camera.updateProjectionMatrix();
  }
  if (preset.shadow && world.sun.shadow.mapSize.x !== preset.shadow) {
    world.sun.shadow.map?.dispose();
    world.sun.shadow.map = null;
    world.sun.shadow.mapSize.set(preset.shadow, preset.shadow);
    world.sun.shadow.needsUpdate = true;
  }
  world.setQuality(prefs.quality);
  postProcessor.configure(prefs.quality, prefs);
  resize();
}

function resize() {
  if (!renderer) return;
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
  const pr = renderer.getPixelRatio();
  postProcessor?.resize(Math.max(2, Math.floor(innerWidth * pr)), Math.max(2, Math.floor(innerHeight * pr)));
  checkLandscapeGate();
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(checkLandscapeGate, 120));
screen.orientation?.addEventListener?.('change', checkLandscapeGate);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'driving' && !panel) openPanel('pause');
  previous = 0;
  accumulator = 0;
});
window.addEventListener('blur', () => {
  if (mode === 'driving' && !panel) openPanel('pause');
});

function openPanel(name) {
  panel = name;
  input.clear();
  $('modal-layer').hidden = false;
  for (const el of document.querySelectorAll('.panel')) el.hidden = el.id !== name + '-panel';
  if (name === 'pause') {
    $('session-km').textContent = (sessionDistance / 1000).toFixed(1);
    $('session-top').textContent = Math.round(sessionTop);
    $('session-best').textContent = savedBest ? timeText(savedBest) : '—';
  }
  if (name === 'map') drawMap($('big-map'), true);
  updateTouchVisibility();
  document.activeElement?.blur();
}

function closePanel() {
  panel = null;
  $('modal-layer').hidden = true;
  input.clear();
  updateTouchVisibility();
  document.activeElement?.blur();
}

function startDrive(route = selectedRoute) {
  if (needsLandscape()) {
    checkLandscapeGate();
    toast('Rotate phone to landscape before starting the drive.');
    return;
  }
  startAudio();
  mode = 'driving';
  closePanel();
  document.body.classList.add('driving');
  $('menu').hidden = true;
  $('hud').hidden = false;
  updateTouchVisibility();
  input.clear();
  if (route === 'night') {
    prefs.weather = 'dusk';
    prefs.night = true;
    world.setWeather('dusk');
    world.setNight(true);
    syncSettings();
    savePrefs();
  }
  if (route === 'trial') startRace();
  else {
    endRace();
    toast(input.gamepadConnected
      ? 'Ready. RT to accelerate · Off-road trails & beach sand carve 3D ruts.'
      : touchDevice
        ? 'Tap GO to drive · Use top icons for weather, lights & camera'
        : 'W Drive · L Headlights · V Weather · Off-road for 3D sand & trail ruts', 5);
  }
  updateCamera(1, neutral, true);
}

function returnMenu() {
  mode = 'menu';
  endRace();
  closePanel();
  $('hud').hidden = true;
  $('menu').hidden = false;
  document.body.classList.remove('driving');
  model.reset(world.spawn);
  updateCar(0, neutral);
  updateTouchVisibility();
}

function resetCar() {
  if (mode !== 'driving') return;
  const nearest = nearestRoad(model.x, model.z);
  const distance = model.distance;
  model.reset({ ...nearest });
  model.distance = distance;
  input.clear();
  if (activeRace) {
    endRace();
    toast('Car recovered. Time trial cancelled — start a fresh run from pause.');
  } else {
    toast('Back on the road.');
  }
  updateCar(0, neutral);
  updateCamera(1, neutral, true);
}

function cycleWeather() {
  const idx = WEATHER_MODES.indexOf(prefs.weather);
  const next = WEATHER_MODES[(idx + 1) % WEATHER_MODES.length];
  prefs.weather = next;
  prefs.night = next === 'dusk';
  world.setWeather(next);
  world.setNight(prefs.night);
  syncSettings();
  savePrefs();
  toast('WEATHER · ' + WEATHER_LABELS[next]);
}

function cycleHeadlights() {
  const order = ['auto', 'on', 'off'];
  const next = order[(order.indexOf(prefs.headlights) + 1) % order.length];
  prefs.headlights = next;
  syncSettings();
  savePrefs();
  toast(`HEADLIGHTS · ${next.toUpperCase()}`);
}

function handleAction(action) {
  if (action === 'fullscreen') {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => toast('Fullscreen is unavailable in this view.'));
    else document.exitFullscreen?.();
    return;
  }
  if (action === 'pause') {
    if (panel) closePanel();
    else if (mode === 'menu') startDrive();
    else openPanel('pause');
    return;
  }
  if (action === 'start') {
    if (panel) closePanel();
    else if (mode === 'menu') startDrive();
    return;
  }
  if (action === 'weather') { cycleWeather(); return; }
  if (action === 'headlights') { cycleHeadlights(); return; }
  if (panel) {
    if (action === 'map' && panel === 'map') closePanel();
    return;
  }
  if (mode !== 'driving') return;
  if (action === 'camera') {
    cameraMode = (cameraMode + 1) % 4;
    toast(['Chase camera', 'Hood camera', 'Cockpit camera', 'Wide chase camera'][cameraMode]);
    updateCamera(1, neutral, true);
  }
  if (action === 'reset') resetCar();
  if (action === 'map') openPanel('map');
}

function bindUI() {
  $('drive-btn').onclick = () => startDrive();
  $('landscape-btn').onclick = () => {
    startAudio();
    document.documentElement.requestFullscreen?.().catch(() => {});
    screen.orientation?.lock?.('landscape').catch(() => {
      toast('Please unlock auto-rotate and turn your phone sideways.');
    });
    setTimeout(checkLandscapeGate, 220);
  };
  $('menu-controls').onclick = () => openPanel('controls');
  $('settings-btn').onclick = () => openPanel('settings');
  $('brand').onclick = e => { e.preventDefault(); if (mode === 'driving') openPanel('pause'); };
  $('weather-btn').onclick = () => cycleWeather();
  $('lights-btn').onclick = () => cycleHeadlights();
  $('cam-btn').onclick = () => handleAction('camera');
  $('reset-btn').onclick = () => handleAction('reset');

  for (const b of document.querySelectorAll('.route-card')) {
    b.onclick = () => {
      selectedRoute = b.dataset.route;
      document.querySelectorAll('.route-card').forEach(el => el.classList.toggle('selected', el === b));
    };
  }
  document.querySelectorAll('.close-panel').forEach(b => b.onclick = closePanel);
  $('resume-btn').onclick = closePanel;
  $('pause-settings').onclick = () => openPanel('settings');
  $('pause-controls').onclick = () => openPanel('controls');
  $('exit-btn').onclick = returnMenu;
  $('pause-trial').onclick = () => { closePanel(); startRace(); };
  $('settings-done').onclick = closePanel;
  $('controls-done').onclick = closePanel;
  $('map-btn').onclick = () => openPanel('map');
  $('mobile-pause').onclick = () => openPanel('pause');
  $('quit-race').onclick = () => { endRace(); toast('Time trial ended. Keep exploring.'); };
  $('menu-map').onclick = () => openPanel('map');
  $('race-again').onclick = () => { closePanel(); startRace(); };
  $('result-free').onclick = closePanel;

  $('sound-btn').onclick = () => {
    startAudio();
    prefs.muted = !prefs.muted;
    audio.setMuted(prefs.muted);
    syncSettings();
    savePrefs();
    toast(prefs.muted ? 'Sound muted.' : 'Engine sound on.');
  };

  const range = (id, key, divide = 1) => $(id).oninput = () => {
    prefs[key] = Number($(id).value) / divide;
    syncSettings();
    savePrefs();
    if (key === 'deadzone') input.deadzone = prefs.deadzone;
    if (key === 'volume') { startAudio(); audio.setVolume(prefs.volume); }
  };
  range('max-speed', 'maxSpeed');
  range('handling', 'handling', 100);
  range('deadzone', 'deadzone', 100);
  range('volume', 'volume', 100);

  $('restore-handling').onclick = () => {
    prefs = restoreHandling(prefs);
    input.deadzone = prefs.deadzone;
    input.clear();
    model.steer = 0;
    model.yawRate = 0;
    syncSettings();
    savePrefs();
    toast('Recommended handling restored · Sport · 100% steering · assists on');
  };

  $('traction').onchange = () => { prefs.traction = $('traction').checked; savePrefs(); };
  $('night').onchange = () => {
    prefs.night = $('night').checked;
    if (prefs.night && prefs.weather === 'golden') prefs.weather = 'dusk';
    else if (!prefs.night && prefs.weather === 'dusk') prefs.weather = 'golden';
    world.setWeather(prefs.weather);
    world.setNight(prefs.night);
    syncSettings();
    savePrefs();
  };
  $('weather-select').onchange = () => {
    prefs.weather = $('weather-select').value;
    prefs.night = prefs.weather === 'dusk';
    world.setWeather(prefs.weather);
    world.setNight(prefs.night);
    syncSettings();
    savePrefs();
  };
  $('headlights-mode').onchange = () => { prefs.headlights = $('headlights-mode').value; syncSettings(); savePrefs(); };
  $('touch-mode').onchange = () => { prefs.touchMode = $('touch-mode').value; updateTouchVisibility(); savePrefs(); };
  $('ao-toggle').onchange = () => { prefs.ao = $('ao-toggle').checked; postProcessor.configure(prefs.quality, prefs); savePrefs(); };
  $('motion-blur-toggle').onchange = () => { prefs.motionBlur = $('motion-blur-toggle').checked; postProcessor.configure(prefs.quality, prefs); savePrefs(); };
  $('bloom-toggle').onchange = () => { prefs.bloom = $('bloom-toggle').checked; postProcessor.configure(prefs.quality, prefs); savePrefs(); };
  $('quality').onchange = () => { prefs.quality = $('quality').value; applyQuality(); savePrefs(); };
  $('vehicle-select').onchange = () => selectVehicle($('vehicle-select').value);
  document.querySelectorAll('[data-car]').forEach(b => b.onclick = () => selectVehicle(b.dataset.car));
  for (const [id, key] of [['driving-mode', 'drivingMode'], ['drivetrain', 'drivetrain']]) {
    $(id).onchange = () => { prefs[key] = $(id).value; syncSettings(); savePrefs(); };
  }
  $('abs').onchange = () => { prefs.abs = $('abs').checked; savePrefs(); };
  $('telemetry-toggle').onchange = () => { prefs.telemetry = $('telemetry-toggle').checked; savePrefs(); };
  document.querySelectorAll('.swatch').forEach(b => b.onclick = () => {
    prefs.color = b.dataset.color;
    car.userData.setColor ? car.userData.setColor(prefs.color) : car.userData.bodyMaterial.color.set(prefs.color);
    syncSettings();
    savePrefs();
  });
  document.querySelectorAll('[data-travel]').forEach(b => b.onclick = () => fastTravel(b.dataset.travel));

  // Touch buttons + Analog slider steering.
  let left = false, right = false;
  for (const button of document.querySelectorAll('[data-touch]')) {
    const set = value => {
      button.classList.toggle('pressed', !!value);
      const name = button.dataset.touch;
      if (name === 'left' || name === 'right') {
        if (name === 'left') left = !!value;
        else right = !!value;
        input.setTouch('steer', Number(right) - Number(left));
      } else {
        input.setTouch(name, value);
      }
    };
    button.addEventListener('pointerdown', e => {
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      set(1);
      vibrate(8);
      startAudio();
    });
    button.addEventListener('pointerup', () => set(0));
    button.addEventListener('pointercancel', () => set(0));
    button.addEventListener('lostpointercapture', () => set(0));
  }

  const steerPad = $('touch-steer-pad');
  const steerKnob = $('steer-knob');
  let steerPointer = null;
  const applyPadSteer = clientX => {
    const rect = steerPad.getBoundingClientRect();
    const norm = clamp(((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1, -1, 1);
    steerKnob.style.transform = `translateX(${(norm * 46).toFixed(1)}px)`;
    input.setTouch('steer', norm);
  };
  steerPad.addEventListener('pointerdown', e => {
    e.preventDefault();
    steerPointer = e.pointerId;
    steerPad.setPointerCapture(e.pointerId);
    applyPadSteer(e.clientX);
    vibrate(6);
    startAudio();
  });
  steerPad.addEventListener('pointermove', e => {
    if (e.pointerId === steerPointer) applyPadSteer(e.clientX);
  });
  const endSteerPad = e => {
    if (e.pointerId !== steerPointer) return;
    steerPointer = null;
    steerKnob.style.transform = 'translateX(0)';
    input.setTouch('steer', 0);
  };
  steerPad.addEventListener('pointerup', endSteerPad);
  steerPad.addEventListener('pointercancel', endSteerPad);
  steerPad.addEventListener('lostpointercapture', endSteerPad);

  document.addEventListener('pointerdown', startAudio, { once: true });
  document.addEventListener('keydown', e => { if (e.code === 'Enter' || e.code === 'KeyW' || e.code === 'Space') startAudio(); });
}

function syncSettings() {
  $('driving-mode').value = prefs.drivingMode;
  $('drivetrain').value = prefs.drivetrain;
  $('abs').checked = prefs.abs;
  $('telemetry-toggle').checked = prefs.telemetry;
  $('weather-select').value = prefs.weather;
  $('headlights-mode').value = prefs.headlights;
  $('touch-mode').value = prefs.touchMode;
  $('ao-toggle').checked = prefs.ao;
  $('motion-blur-toggle').checked = prefs.motionBlur;
  $('bloom-toggle').checked = prefs.bloom;
  $('hero-drivetrain').textContent = prefs.drivetrain.toUpperCase();
  $('max-speed').value = prefs.maxSpeed;
  $('speed-output').textContent = prefs.maxSpeed + ' km/h';
  $('limit-label').textContent = prefs.maxSpeed;
  $('hero-top-speed').innerHTML = prefs.maxSpeed + '<small>TOP SPEED · KM/H</small>';
  $('handling').value = prefs.handling * 100;
  $('handling-output').textContent = Math.round(prefs.handling * 100) + '%';
  $('deadzone').value = prefs.deadzone * 100;
  $('deadzone-output').textContent = Math.round(prefs.deadzone * 100) + '%';
  $('volume').value = prefs.volume * 100;
  $('volume-output').textContent = Math.round(prefs.volume * 100) + '%';
  $('traction').checked = prefs.traction;
  $('night').checked = prefs.night;
  $('quality').value = prefs.quality;
  $('vehicle-select').value = prefs.vehicle;
  const veh = VEHICLES[prefs.vehicle] || VEHICLES.velora_gt;
  $('car-origin').textContent = veh.origin;
  $('car-title').innerHTML = `${veh.brand} <i>${veh.model}</i>`;
  document.querySelectorAll('[data-car]').forEach(b => b.classList.toggle('active', b.dataset.car === prefs.vehicle));
  $('day-label').textContent = WEATHER_LABELS[prefs.weather] || 'GOLDEN HOUR';
  $('lights-btn').classList.toggle('active', prefs.headlights !== 'off');
  $('sound-btn').textContent = prefs.muted ? '♫̸' : '♪';
  $('sound-btn').setAttribute('aria-pressed', String(!prefs.muted));
  document.querySelectorAll('.swatch').forEach(b => b.classList.toggle('active', b.dataset.color === prefs.color));
}

function nearestRoad(x, z) {
  let best = { x: world.spawn.x, z: world.spawn.z, heading: 0, distance: Infinity };
  for (const road of world.roads) {
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1], b = road.points[i], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
      const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1);
      const px = a.x + t * dx, pz = a.z + t * dz, d = Math.hypot(x - px, z - pz);
      if (d < best.distance) best = { x: px, z: pz, heading: Math.atan2(dx, dz), distance: d, name: road.name };
    }
  }
  return best;
}

const placeCodes = {
  bridge: 'BR', mall: 'SH', station: 'RA', airport: 'AIR', oldtown: 'OT', skyline: 'SKY', coast: 'SEA', city: 'CTY',
  mojave: 'USA', portofino: 'ITA', autobahn: 'GER', sustenna: 'CHE', shibuya: 'JPN',
};
const allPlaces = () => [...world.landmarks, ...(world.extraLandmarks || [])];

function createDestinations() {
  const list = $('travel-list');
  list.replaceChildren();
  const order = ['bridge', 'mall', 'station', 'airport', 'oldtown', 'skyline', 'coast', 'city', 'mojave', 'portofino', 'autobahn', 'sustenna', 'shibuya'];
  const placesList = allPlaces();
  for (const id of order) {
    const place = placesList.find(p => p.id === id);
    if (!place) continue;
    const b = document.createElement('button');
    b.dataset.travel = id;
    b.className = 'destination';
    b.setAttribute('aria-label', 'Travel to ' + place.name);
    const icon = document.createElement('span');
    icon.className = 'destination-icon';
    icon.textContent = placeCodes[id] || 'LOC';
    const text = document.createElement('span');
    const title = document.createElement('strong');
    title.textContent = place.name;
    const detail = document.createElement('small');
    detail.textContent = place.description;
    const gpsBtn = document.createElement('span');
    gpsBtn.className = 'gps-tag';
    gpsBtn.title = 'Set GPS route';
    gpsBtn.textContent = 'GPS ⌖';
    gpsBtn.onclick = e => {
      e.stopPropagation();
      gpsTarget = { id: place.id, name: place.name, x: place.arrival.x, z: place.arrival.z };
      closePanel();
      if (mode === 'menu') startDrive('free');
      toast(`GPS ROUTE SET · ${place.name.toUpperCase()}`, 4);
    };
    text.append(title, detail);
    b.append(icon, text, gpsBtn);
    list.append(b);
  }
  updateDiscoveries();
}

function updateDiscoveries() {
  const placesList = allPlaces();
  const count = placesList.filter(p => discovered.has(p.id)).length;
  $('places-discovered').textContent = `${count} / ${placesList.length} DISCOVERED`;
  document.querySelectorAll('[data-travel]').forEach(b => b.classList.toggle('discovered', discovered.has(b.dataset.travel)));
}

function fastTravel(id) {
  const place = allPlaces().find(p => p.id === id);
  if (!place) return;
  if (needsLandscape()) {
    checkLandscapeGate();
    toast('Rotate phone to landscape before driving.');
    return;
  }
  if (mode !== 'driving') startDrive('free');
  model.reset(place.arrival);
  if (gpsTarget?.id === id) gpsTarget = null;
  endRace();
  closePanel();
  updateCar(0, neutral);
  updateCamera(1, neutral, true);
  toast('Arrived at ' + place.name + ' · ' + place.description, 5);
  discovered.add(place.id);
  updateDiscoveries();
  try { localStorage.setItem('velora-discoveries-v2', JSON.stringify([...discovered])); } catch {}
}

function createGates() {
  const geometry = new THREE.BoxGeometry(0.28, 8, 0.28), cross = new THREE.BoxGeometry(22, 0.28, 0.28);
  world.checkpoints.forEach(point => {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xc9ef69, transparent: true, opacity: 0.85 });
    for (const x of [-11, 11]) {
      const post = new THREE.Mesh(geometry, mat);
      post.position.set(x, 4, 0);
      group.add(post);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.12, 16), mat);
      base.position.set(x, 0.16, 0);
      group.add(base);
    }
    const top = new THREE.Mesh(cross, mat);
    top.position.y = 8;
    group.add(top);
    const nearest = nearestRoad(point.x, point.z);
    group.position.set(point.x, 0.1, point.z);
    group.rotation.y = nearest.heading;
    group.visible = false;
    scene.add(group);
    gateMeshes.push({ group, mat });
  });
}

function startRace() {
  startAudio();
  model.reset(world.spawn);
  input.clear();
  activeRace = { index: 0, time: 0, countdown: 3, lastSecond: 3 };
  $('race-panel').hidden = false;
  $('mode-label').textContent = 'TIME TRIAL';
  $('race-state').textContent = 'GET READY';
  $('race-time').textContent = '3';
  $('race-progress').textContent = 'FOLLOW THE LIME GATES';
  gateMeshes.forEach((g, i) => { g.group.visible = i < 2; g.mat.opacity = i === 0 ? 0.9 : 0.22; });
  updateCar(0, neutral);
  updateCamera(1, neutral, true);
  toast('Coastal time trial · Follow every gate in order', 4);
}

function endRace() {
  activeRace = null;
  $('race-panel').hidden = true;
  $('mode-label').textContent = 'FREE ROAM';
  $('objective').textContent = 'Find your own horizon.';
  gateMeshes.forEach(g => { g.group.visible = false; });
}

function updateRace(dt) {
  if (!activeRace) return;
  const r = activeRace;
  if (r.countdown > 0) {
    r.countdown -= dt;
    const s = Math.ceil(r.countdown);
    if (s !== r.lastSecond) { r.lastSecond = s; audio.chime(s === 0); }
    $('race-time').textContent = s > 0 ? s : 'GO';
    if (r.countdown <= 0) { $('race-state').textContent = 'COASTAL TIME TRIAL'; toast('GO. Make this one count.', 2); }
    return;
  }
  r.time += dt;
  const point = world.checkpoints[r.index];
  const distance = Math.hypot(model.x - point.x, model.z - point.z);
  $('race-time').textContent = timeText(r.time);
  $('race-progress').textContent = `GATE ${r.index + 1} / ${world.checkpoints.length}`;
  $('objective').textContent = `Next gate · ${Math.round(distance)} m`;
  if (distance < 15) {
    audio.chime(true);
    r.index++;
    if (r.index >= world.checkpoints.length) {
      const completed = r.time, isBest = !savedBest || completed < savedBest;
      if (isBest) { savedBest = completed; savePrefs(); }
      endRace();
      $('result-title').textContent = isBest ? 'A new personal best.' : 'What a drive.';
      $('result-time').textContent = timeText(completed);
      $('result-detail').textContent = `Personal best: ${timeText(savedBest)} · Saved on this device.`;
      openPanel('result');
    } else {
      gateMeshes.forEach((g, i) => { g.group.visible = i === r.index || i === r.index + 1; g.mat.opacity = i === r.index ? 0.9 : 0.22; });
      toast(`GATE ${r.index} CLEARED`, 1.2);
    }
  }
}

const TRAFFIC_ARCHETYPES = [
  { id: 'kurama_rs', w: 1.86, l: 4.42, h: 1.29, wR: 0.36, wBase: 1.34, cruise: 15.5 },
  { id: 'kaiser_s8', w: 1.90, l: 4.78, h: 1.42, wR: 0.37, wBase: 1.42, cruise: 17.5 },
  { id: 'alpin_x7', w: 2.00, l: 4.76, h: 1.69, wR: 0.42, wBase: 1.44, cruise: 14.0 },
  { id: 'monza_spider', w: 1.92, l: 4.34, h: 1.18, wR: 0.36, wBase: 1.30, cruise: 16.5 },
];

function createTraffic() {
  const paints = [0xe8e3d8, 0x3f6776, 0xbe4a39, 0x2f3b44, 0xc8b996, 0x4b7496, 0x8f3442, 0x4a6955, 0xd8c39b, 0x5c6878, 0xd65b3e, 0x7b8894];
  const box = new THREE.BoxGeometry(1, 1, 1);
  const tireGeo = new THREE.CylinderGeometry(0.37, 0.37, 0.25, 16);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.26, 10);
  rimGeo.rotateZ(Math.PI / 2);
  const dark = new THREE.MeshStandardMaterial({ color: 0x161f24, metalness: 0.35, roughness: 0.52 });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x14181b, roughness: 0.9,
    ...(world.textures.tireTread ? { normalMap: world.textures.tireTread.normalMap, roughnessMap: world.textures.tireTread.roughnessMap } : {}),
  });
  const alloyMat = new THREE.MeshStandardMaterial({ color: 0xc5cdd1, metalness: 0.94, roughness: 0.22 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x15272e, metalness: 0.45, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.4 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf4fbff, emissive: 0xdceeff, emissiveIntensity: 2.0, roughness: 0.15 });

  // Soft contact AO shadow plane shared across traffic vehicles.
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = 64; aoCanvas.height = 64;
  const actx = aoCanvas.getContext('2d');
  const agrad = actx.createRadialGradient(32, 32, 6, 32, 32, 31);
  agrad.addColorStop(0, 'rgba(6, 10, 12, 0.72)');
  agrad.addColorStop(0.65, 'rgba(6, 10, 12, 0.36)');
  agrad.addColorStop(1, 'rgba(6, 10, 12, 0)');
  actx.fillStyle = agrad;
  actx.fillRect(0, 0, 64, 64);
  const aoMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(aoCanvas), transparent: true, depthWrite: false });
  const aoGeo = new THREE.PlaneGeometry(2.5, 5.1);
  aoGeo.rotateX(-Math.PI / 2);

  function extrudeProfile(pts, width) {
    const s = new THREE.Shape();
    s.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: true, bevelThickness: 0.11, bevelSize: 0.06, bevelSegments: 2 });
    g.translate(0, 0, -width / 2);
    g.rotateY(-Math.PI / 2);
    g.computeVertexNormals();
    return g;
  }

  const variants = [
    { hull: extrudeProfile([[-2.2, 0.3], [2.21, 0.28], [2.25, 0.56], [2.0, 0.78], [0.98, 0.85], [0.22, 1.29], [-0.95, 1.28], [-2.0, 0.88], [-2.2, 0.78]], 1.72), cabin: extrudeProfile([[-1.7, 0.86], [0.9, 0.85], [0.18, 1.24], [-0.92, 1.23]], 1.48), yOff: 0 },
    { hull: extrudeProfile([[-2.38, 0.34], [2.38, 0.32], [2.4, 0.64], [2.1, 0.86], [1.08, 0.94], [0.44, 1.40], [-1.0, 1.40], [-1.85, 0.98], [-2.36, 0.88]], 1.70), cabin: extrudeProfile([[-1.65, 0.96], [0.98, 0.95], [0.38, 1.35], [-0.96, 1.35]], 1.48), yOff: 0 },
    { hull: extrudeProfile([[-2.38, 0.38], [2.36, 0.38], [2.38, 0.76], [2.1, 1.04], [1.05, 1.10], [0.55, 1.66], [-1.85, 1.64], [-2.26, 1.12], [-2.36, 0.88]], 1.78), cabin: extrudeProfile([[-2.05, 1.10], [0.96, 1.10], [0.5, 1.58], [-1.78, 1.56]], 1.56), yOff: 0.05 },
    { hull: extrudeProfile([[-2.16, 0.28], [2.17, 0.27], [2.2, 0.56], [1.94, 0.76], [0.95, 0.82], [0.22, 1.18], [-0.88, 1.18], [-1.92, 0.86], [-2.16, 0.76]], 1.74), cabin: extrudeProfile([[0.15, 0.84], [0.85, 0.84], [0.25, 1.16], [0.05, 1.16]], 1.48), yOff: -0.02 },
  ];

  const mainLoop = world.roads.find(r => r.points.length > 8) || world.roads[0];
  const bridgeCorridor = {
    name: 'Bridge & Galleria Loop',
    width: 26,
    points: [
      { x: -100, z: 300 }, { x: -100, z: 1450 }, { x: 1350, z: 1450 },
      { x: 1350, z: 300 }, { x: 780, z: 300 }, { x: 780, z: -200 }, { x: -100, z: -200 }, { x: -100, z: 300 },
    ],
  };
  const euroRing = world.roads.find(r => r.name === 'Euro City Ring');
  const tokyoRing = world.roads.find(r => r.name === 'Neo-Tokyo Neon Avenue');
  const pathData = [mainLoop, bridgeCorridor, euroRing, tokyoRing].filter(Boolean).map((road, rIdx) => {
    const segs = [];
    let len = 0;
    const loop = [...road.points];
    if (loop[0].x !== loop.at(-1).x || loop[0].z !== loop.at(-1).z) loop.push(loop[0]);
    for (let i = 1; i < loop.length; i++) {
      const a = loop[i - 1], b = loop[i], l = Math.hypot(b.x - a.x, b.z - a.z);
      if (l > 0.1) { segs.push({ a, b, l, start: len }); len += l; }
    }
    return { id: rIdx, width: road.width || 26, segs, len };
  }).filter(r => r.len > 100);
  if (!pathData.length) return;

  for (let i = 0; i < 16; i++) {
    const archIdx = i % TRAFFIC_ARCHETYPES.length;
    const arch = TRAFFIC_ARCHETYPES[archIdx];
    const v = variants[archIdx];
    const route = pathData[i % pathData.length];
    const dir = (i % 3 === 0) ? -1 : 1; // Two-way opposing traffic lanes!
    const paintHex = paints[i % paints.length];

    const group = new THREE.Group();
    group.rotation.order = 'YXZ';
    const fallbackGroup = new THREE.Group();
    group.add(fallbackGroup);

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: paintHex, metalness: 0.68, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.45,
      ...(world.textures.carFlake ? { normalMap: world.textures.carFlake.normalMap, roughnessMap: world.textures.carFlake.roughnessMap, normalScale: new THREE.Vector2(0.08, 0.08) } : {}),
    });
    const brakeMat = new THREE.MeshStandardMaterial({ color: 0xff3048, emissive: 0xff2238, emissiveIntensity: 0.85, roughness: 0.2 });

    const shadow = new THREE.Mesh(aoGeo, aoMat);
    shadow.position.set(0, 0.028, 0);
    shadow.scale.set(arch.w / 1.9, 1, arch.l / 4.5);
    group.add(shadow);

    const addM = (geo, mat, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true; m.receiveShadow = true;
      fallbackGroup.add(m);
      return m;
    };
    const addB = (mat, x, y, z, sx, sy, sz) => {
      const m = addM(box, mat, x, y, z);
      m.scale.set(sx, sy, sz);
      return m;
    };

    addM(v.hull, bodyMat);
    addM(v.cabin, glass);
    addB(dark, 0, 0.48 + v.yOff, arch.l * 0.49, arch.w * 0.62, 0.24, 0.1);
    addB(dark, 0, 0.24 + v.yOff, arch.l * 0.485, arch.w * 0.90, 0.07, 0.22);
    addB(dark, 0, 0.34 + v.yOff, -arch.l * 0.485, arch.w * 0.86, 0.22, 0.14);
    for (const sx of [-arch.w * 0.49, arch.w * 0.49]) addB(bodyMat, sx, 0.94 + v.yOff, 0.72, 0.2, 0.1, 0.14);
    addB(brakeMat, 0, 0.76 + v.yOff, -arch.l * 0.49, arch.w * 0.82, 0.1, 0.06);
    for (const sx of [-0.66, 0.66]) addB(white, sx, 0.66 + v.yOff, arch.l * 0.49, 0.36, 0.11, 0.06);

    const wheels = [];
    for (const wx of [-arch.w * 0.46, arch.w * 0.46]) {
      for (const wz of [-arch.wBase, arch.wBase]) {
        const wg = new THREE.Group();
        wg.position.set(wx, arch.wR, wz);
        const tire = new THREE.Mesh(tireGeo, tireMat);
        const rim = new THREE.Mesh(rimGeo, alloyMat);
        tire.castShadow = true;
        wg.add(tire, rim);
        fallbackGroup.add(wg);
        wheels.push(wg);
      }
    }
    scene.add(group);
    traffic.push({
      id: i,
      archId: arch.id,
      paintHex,
      group,
      fallbackGroup,
      lod: null,
      wheels,
      brakeMats: [brakeMat],
      tireMat,
      bodyMat,
      wheelR: arch.wR,
      halfW: arch.w * 0.5,
      halfL: arch.l * 0.5,
      route,
      dir,
      baseLane: dir * 4.4,
      avoidOffset: 0,
      d: (420 + i * (route.len / 12)) % route.len,
      cruiseSpeed: arch.cruise + (i % 3) * 1.4,
      speed: arch.cruise,
      yieldTimer: 0,
      x: 0,
      z: 0,
    });
  }
}

async function upgradeTrafficModels() {
  if (!assetManager || typeof fetch !== 'function') return;
  for (const t of traffic) {
    try {
      const base = `./assets/models/vehicles/${t.archId}`;
      const lod = await assetManager.loadLOD([
        { url: `${base}_lod0.glb`, distance: 0 },
        { url: `${base}_lod1.glb`, distance: 55 },
        { url: `${base}_lod2.glb`, distance: 145 },
      ], { cloneMaterials: true });

      const newWheels = [];
      const newBrakeMats = [];
      lod.levels.forEach(lvl => {
        lvl.object.traverse(obj => {
          if (obj.name.startsWith('Wheel_')) newWheels.push(obj);
          if (!obj.isMesh || !obj.material) return;
          obj.castShadow = true;
          obj.receiveShadow = true;
          if (obj.name === 'BodyShell' || obj.name === 'RoofAndPillars') {
            obj.material = t.bodyMat;
          } else if (obj.name.startsWith('Tire_')) {
            obj.material = t.tireMat;
          } else if (obj.name === 'Taillights') {
            obj.material.color.setHex(0xff3048);
            obj.material.emissive.setHex(0xff2238);
            obj.material.emissiveIntensity = 0.85;
            newBrakeMats.push(obj.material);
          }
        });
      });

      t.fallbackGroup.visible = false;
      t.fallbackGroup.traverse(o => { if (o.geometry && o.geometry.type !== 'CylinderGeometry' && o.geometry.type !== 'BoxGeometry') o.geometry.dispose(); });
      t.group.remove(t.fallbackGroup);
      t.group.add(lod);
      t.lod = lod;
      if (newWheels.length) t.wheels = newWheels;
      if (newBrakeMats.length) t.brakeMats = newBrakeMats;
    } catch {
      // Keep fallback procedural model seamlessly if GLB decode fails.
    }
  }
}

function updateTraffic(dt) {
  for (const t of traffic) {
    // 1. Sample current road tangent before stepping to evaluate ahead traffic & player gaps.
    let seg = t.route.segs.find(s => t.d >= s.start && t.d < s.start + s.l) || t.route.segs[0];
    let a = (t.d - seg.start) / seg.l;
    let segHeading = Math.atan2(seg.b.x - seg.a.x, seg.b.z - seg.a.z);
    let travelHeading = t.dir > 0 ? segHeading : segHeading + Math.PI;
    const fx = Math.sin(travelHeading), fz = Math.cos(travelHeading);
    const rx = Math.cos(travelHeading), rz = -Math.sin(travelHeading);

    // 2. Distance-based AI braking & safe headway following (vs AI vehicles & player).
    let targetSpeed = t.yieldTimer > 0 ? 0 : t.cruiseSpeed;
    let desiredAvoid = 0;
    if (t.yieldTimer > 0) t.yieldTimer = Math.max(0, t.yieldTimer - dt);

    // Check player ahead in our forward corridor.
    const pdx = model.x - t.x, pdz = model.z - t.z;
    const pFwd = pdx * fx + pdz * fz;
    const pSide = pdx * rx + pdz * rz;
    const pStopDist = t.halfL + 4.8;
    if (pFwd > 0 && pFwd < 36 && Math.abs(pSide) < t.halfW + 1.55) {
      const gapRatio = clamp((pFwd - pStopDist) / (36 - pStopDist), 0, 1);
      targetSpeed = Math.min(targetSpeed, t.cruiseSpeed * gapRatio * gapRatio);
      if (Math.abs(pSide) < t.halfW + 1.35 && pFwd > t.halfL + 2.5) {
        desiredAvoid = (pSide >= 0 ? -1 : 1) * Math.min(1.9, t.route.width * 0.14);
      }
    }

    // Check leading traffic cars on the same route & travel direction.
    for (const other of traffic) {
      if (other === t || other.route !== t.route || other.dir !== t.dir) continue;
      let arcGap = t.dir > 0 ? other.d - t.d : t.d - other.d;
      if (arcGap < 0) arcGap += t.route.len;
      const safeTail = t.halfL + other.halfL + 6.0;
      if (arcGap > 0 && arcGap < 34 && Math.abs(t.avoidOffset - other.avoidOffset) < t.halfW + other.halfW + 0.6) {
        const leaderSpeed = Math.max(0, other.speed);
        const followT = clamp((arcGap - safeTail) / (34 - safeTail), 0, 1);
        const matchSpeed = lerp(leaderSpeed * 0.75, t.cruiseSpeed, followT);
        targetSpeed = Math.min(targetSpeed, arcGap <= safeTail ? 0 : matchSpeed);
      }
    }

    const accelRate = targetSpeed < t.speed ? 14.0 : 4.5;
    const brakingNow = targetSpeed < t.speed - 0.8 || t.speed < 0.5;
    t.speed = lerp(t.speed, targetSpeed, 1 - Math.exp(-dt * accelRate));
    t.avoidOffset = lerp(t.avoidOffset, desiredAvoid, 1 - Math.exp(-dt * 3.2));

    // 3. Advance along route polyline and orient to road/bridge terrain slope.
    t.d = ((t.d + dt * t.speed * t.dir) % t.route.len + t.route.len) % t.route.len;
    seg = t.route.segs.find(s => t.d >= s.start && t.d < s.start + s.l) || t.route.segs[0];
    a = (t.d - seg.start) / seg.l;
    segHeading = Math.atan2(seg.b.x - seg.a.x, seg.b.z - seg.a.z);
    travelHeading = t.dir > 0 ? segHeading : segHeading + Math.PI;
    const laneShift = t.baseLane + t.avoidOffset * t.dir;
    const tx = lerp(seg.a.x, seg.b.x, a) + Math.cos(segHeading) * laneShift;
    const tz = lerp(seg.a.z, seg.b.z, a) - Math.sin(segHeading) * laneShift;
    const sinT = Math.sin(travelHeading), cosT = Math.cos(travelHeading);
    const curY = t.group.position.y || 0;
    const gy = world.heightAt ? world.heightAt(tx, tz, curY) : 0;
    const hF = world.heightAt ? world.heightAt(tx + sinT * 1.4, tz + cosT * 1.4, curY) : gy;
    const hB = world.heightAt ? world.heightAt(tx - sinT * 1.4, tz - cosT * 1.4, curY) : gy;
    const pitch = -Math.atan2(hF - hB, 2.8);

    t.x = tx;
    t.z = tz;
    t.group.position.set(tx, gy + 0.02, tz);
    t.group.rotation.y = travelHeading;
    t.group.rotation.x = pitch;

    for (const w of t.wheels) w.rotation.x += (t.speed * dt) / t.wheelR;
    for (const bm of t.brakeMats) bm.emissiveIntensity = brakingNow ? 3.2 : 0.75;

    const camDist = Math.hypot(tx - camera.position.x, tz - camera.position.z);
    t.group.visible = camDist < 760;
    if (t.lod && t.group.visible) t.lod.update(camera);

    // 4. Vehicle-specific OBB collision against player car.
    const dx = model.x - tx, dz = model.z - tz, dist = Math.hypot(dx, dz);
    const localSide = dx * cosT - dz * sinT;
    const localLong = dx * sinT + dz * cosT;
    const hitSide = t.halfW + 0.96;
    const hitLong = t.halfL + 2.26;
    if (mode === 'driving' && !panel && Math.abs(model.y - gy) < 2.4 && Math.abs(localSide) < hitSide && Math.abs(localLong) < hitLong && dist > 0.001) {
      const sidePen = hitSide - Math.abs(localSide), longPen = hitLong - Math.abs(localLong);
      if (sidePen < longPen) {
        const push = Math.sign(localSide) || 1;
        model.x += cosT * push * sidePen;
        model.z -= sinT * push * sidePen;
      } else {
        const push = Math.sign(localLong) || 1;
        model.x += sinT * push * longPen;
        model.z += cosT * push * longPen;
      }
      model.vx *= 0.45;
      model.vz *= 0.45;
      t.speed *= 0.25;
      t.yieldTimer = 1.4;
      if (elapsed - lastCollision > 1) { audio.impact(0.5); vibrate(25); lastCollision = elapsed; }
    }
  }
}

function createEffects() {
  const skidGeo = new THREE.PlaneGeometry(0.25, 1.6);
  skidGeo.rotateX(-Math.PI / 2);
  skidMesh = new THREE.InstancedMesh(skidGeo, new THREE.MeshBasicMaterial({ color: 0x252b28, transparent: true, opacity: 0.48, depthWrite: false }), 240);
  skidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  skidMesh.frustumCulled = false;
  const m = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < 240; i++) skidMesh.setMatrixAt(i, m);
  scene.add(skidMesh);
}

const effectDummy = new THREE.Object3D();
const wheelOffsets = [
  [-0.94, 1.35], [0.94, 1.35],
  [-0.94, -1.34], [0.94, -1.34],
];

function updateEffects(dt, control) {
  world.surfaceSystem.recenter(model.x, model.z);
  lastSurface = world.surfaceAt(model.x, model.z);

  const absSpeed = Math.abs(model.speed);
  const slide = mode === 'driving' && !panel && (control.handbrake || model.drift > 0.16) && absSpeed > 8;
  const softGround = lastSurface.softness > 0.15;

  // Stamp 3D sunken tire ruts & displaced berms on beach sand and coastal off-road trails.
  if (softGround && mode === 'driving' && Math.hypot(model.x - lastRutPos.x, model.z - lastRutPos.z) > 0.25) {
    const sin = Math.sin(model.heading), cos = Math.cos(model.heading);
    const slip = clamp(model.drift + (control.handbrake ? 0.5 : 0), 0, 1);
    for (let i = 0; i < wheelOffsets.length; i++) {
      const [lx, lz] = wheelOffsets[i];
      const wx = model.x + cos * lx + sin * lz;
      const wz = model.z - sin * lx + cos * lz;
      const load = clamp(1 + (lz > 0 ? model.bodyPitch * 4 : -model.bodyPitch * 4) + (lx > 0 ? model.bodyRoll * 4 : -model.bodyRoll * 4), 0.7, 1.35);
      world.surfaceSystem.stampWheel(wx, wz, model.heading, slip, load, lastSurface.softness);
    }
    lastRutPos = { x: model.x, z: model.z };
  }

  // Emit beach sand spray, off-road dirt dust, or hot drift tire smoke.
  if (mode === 'driving' && !panel && absSpeed > 4.5 && (softGround || lastStatus.offroad || slide)) {
    const sin = Math.sin(model.heading), cos = Math.cos(model.heading);
    const kind = lastSurface.surface === 'sand' ? 1 : softGround || lastStatus.offroad ? 0 : 2;
    const intensity = clamp((absSpeed / 32) * (softGround ? 1.15 : 0.75) + (slide ? 0.9 : 0), 0, 1.6);
    const count = softGround || slide ? 2 : 1;
    for (let c = 0; c < count; c++) {
      if (Math.random() > intensity * 0.85) continue;
      const rearIdx = Math.random() < 0.78 ? (Math.random() < 0.5 ? 2 : 3) : (Math.random() < 0.5 ? 0 : 1);
      const [lx, lz] = wheelOffsets[rearIdx];
      const wx = model.x + cos * lx + sin * lz + (Math.random() - 0.5) * 0.25;
      const wz = model.z - sin * lx + cos * lz + (Math.random() - 0.5) * 0.25;
      const wy = world.heightAt(wx, wz, model.y) + 0.16;
      const backSpeed = Math.max(2.5, absSpeed * 0.28);
      const sideKick = (Math.random() - 0.5) * (2.2 + model.drift * 5.0) + Math.sign(lx) * model.drift * 2.5;
      const vx = -sin * backSpeed + cos * sideKick;
      const vz = -cos * backSpeed - sin * sideKick;
      const vy = 1.2 + Math.random() * (1.6 + absSpeed * 0.07 + model.drift * 2.4);
      world.surfaceSystem.emitPlume(wx, wy, wz, vx, vy, vz, 0.34 + Math.random() * 0.5 + model.drift * 0.45, 0.45 + Math.random() * 0.55, kind);
    }
  }

  // Pavement tire skid marks & Forza-style drift combo multiplier.
  if (slide && !softGround && Math.hypot(model.x - skidLast.x, model.z - skidLast.z) > 0.6) {
    for (const side of [-0.82, 0.82]) {
      const sx = model.x + Math.cos(model.heading) * side - Math.sin(model.heading) * 1.35;
      const sz = model.z - Math.sin(model.heading) * side - Math.cos(model.heading) * 1.35;
      effectDummy.position.set(sx, world.heightAt(sx, sz, model.y) + 0.045, sz);
      effectDummy.rotation.set(0, model.heading, 0);
      effectDummy.scale.set(1, 1, 1);
      effectDummy.updateMatrix();
      skidMesh.setMatrixAt(skidIndex++ % 240, effectDummy.matrix);
    }
    skidMesh.instanceMatrix.needsUpdate = true;
    skidLast = { x: model.x, z: model.z };
  }

  if (slide) {
    driftComboTimer += dt;
    const mult = Math.min(4, 1 + Math.floor(driftComboTimer / 2.2));
    driftScore += Math.round(absSpeed * dt * 12 * mult);
    $('drift-mult').textContent = `x${mult}`;
  } else {
    driftComboTimer = Math.max(0, driftComboTimer - dt * 1.4);
  }
  $('drift-indicator').hidden = !slide;
  $('drift-score').textContent = driftScore;
}

const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _steerAxisZ = new THREE.Vector3(0, 0, 1);
const _steerQuat = new THREE.Quaternion();

function updateCar(dt, control) {
  const ground = Number.isFinite(model.y) ? model.y : (world.heightAt?.(model.x, model.z) || 0);
  const fx = Math.sin(model.heading), fz = Math.cos(model.heading);
  const rx = Math.cos(model.heading), rz = -Math.sin(model.heading);
  const slope = Number.isFinite(model.slope)
    ? -model.slope
    : -Math.atan2(world.heightAt(model.x + fx * 1.4, model.z + fz * 1.4) - world.heightAt(model.x - fx * 1.4, model.z - fz * 1.4), 2.8);
  const bank = Number.isFinite(model.bank)
    ? model.bank
    : Math.atan2(world.heightAt(model.x + rx * 0.9, model.z + rz * 0.9) - world.heightAt(model.x - rx * 0.9, model.z - rz * 0.9), 1.8);

  const squash = (model._landingCompression || 0) * 0.06;
  car.position.set(model.x, ground + 0.02 - squash, model.z);
  car.rotation.y = model.heading;
  car.rotation.z = bank + model.bodyRoll;
  car.rotation.x = slope + model.bodyPitch;

  for (const wheel of car.userData.wheels || []) wheel.rotation.x += model.speed * dt / (car.userData.wheelRadius || 0.37);
  for (const pivot of car.userData.frontWheels || []) pivot.rotation.y = -model.steer * 0.38;
  if (car.userData.steeringWheel && car.userData.steeringWheelBaseQuat) {
    _steerQuat.setFromAxisAngle(_steerAxisZ, model.steer * 1.9);
    car.userData.steeringWheel.quaternion.copy(car.userData.steeringWheelBaseQuat).multiply(_steerQuat);
  }
  for (const mat of car.userData.brakeMaterials || []) mat.emissiveIntensity = model.braking ? 3.2 : 0.65;

  const wState = world.weather.state;
  const headIntensity = prefs.headlights === 'on' ? 1 : prefs.headlights === 'off' ? 0 : wState.headlightAuto;
  const fogBoost = clamp(wState.mistDensity * 0.85 + wState.night * 0.55, 0.15, 1);
  car.userData.updateEffects?.(dt, elapsed, { headlights: headIntensity, fogBoost, boosting: model.boosting });
  car.userData.getHeadlightWorld?.(headlightWorld);
  car.updateMatrixWorld();
}

function updateCamera(dt, control, snap = false) {
  const h = model.heading;
  const forward = new THREE.Vector3(Math.sin(h), 0, Math.cos(h));
  const right = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h));
  const isFirstPerson = cameraMode === 1 || cameraMode === 2;

  if (mode === 'menu') {
    const orbit = Math.sin(elapsed * 0.09) * 0.16;
    desiredCamera.set(model.x - 8.2 + orbit * 8.5, 2.85, model.z - 10.2);
    target.set(model.x + 3.8, 1.1, model.z + 4.8);
    camera.fov = 54;
    car.visible = true;
  } else if (cameraMode === 1 || cameraMode === 2) {
    // Fixed Hood Cam (1) and Cockpit Driver Cam (2) rigidly anchored in car space (preserving slope/pitch/roll).
    car.updateMatrixWorld();
    _camFwd.set(0, 0, 1).transformDirection(car.matrixWorld).normalize();
    _camRight.set(1, 0, 0).transformDirection(car.matrixWorld).normalize();
    _camUp.set(0, 1, 0).transformDirection(car.matrixWorld).normalize();
    const anchor = cameraMode === 2 ? car.userData.cockpitAnchor : car.userData.hoodAnchor;
    if (anchor) {
      anchor.getWorldPosition(desiredCamera);
    } else {
      desiredCamera.set(cameraMode === 2 ? 0.34 : 0, cameraMode === 2 ? 1.01 : 1.18, cameraMode === 2 ? -0.14 : 0.82).applyMatrix4(car.matrixWorld);
    }
    const lookYaw = cameraMode === 2 ? control.lookX * 14 : control.lookX * 16;
    const lookPitch = control.lookY * 8 + (cameraMode === 2 ? 0.65 : 0.25);
    target.copy(desiredCamera)
      .addScaledVector(_camFwd, 30)
      .addScaledVector(_camRight, -lookYaw)
      .addScaledVector(_camUp, -lookPitch);
    const targetFov = (cameraMode === 2 ? 68 : 74) + Math.min(12, Math.abs(model.speed) * 0.1) + (model.boosting ? 4 : 0);
    camera.fov = snap ? targetFov : lerp(camera.fov, targetFov, 0.14);
    car.visible = true;
  } else {
    const distance = cameraMode === 3 ? 14.5 : 8.1;
    desiredCamera.copy(car.position).addScaledVector(forward, -distance - Math.min(Math.abs(model.speed) * 0.024, 2.5));
    desiredCamera.y += cameraMode === 3 ? 6.6 : 3.15;
    desiredCamera.addScaledVector(right, -control.lookX * 5 - model.steer * 0.65);
    desiredCamera.y = Math.max(desiredCamera.y, world.heightAt(desiredCamera.x, desiredCamera.z, car.position.y) + 1.5);
    target.copy(car.position).addScaledVector(forward, 8 + Math.abs(model.speed) * 0.08);
    target.y = Math.max(car.position.y + 1.0, world.heightAt(target.x, target.z, car.position.y) + 1.18);
    camera.fov = lerp(camera.fov, 59 + Math.min(Math.abs(model.speed) * 0.17, 15) + (model.boosting ? 4.5 : 0), 1 - Math.exp(-dt * 3));
    car.visible = true;
  }

  if (snap || isFirstPerson) {
    camera.position.copy(desiredCamera);
    smoothTarget.copy(target);
  } else {
    camera.position.lerp(desiredCamera, 1 - Math.exp(-dt * (mode === 'menu' ? 2.5 : 6.2)));
    smoothTarget.lerp(target, 1 - Math.exp(-dt * 8.2));
  }

  // Subtle chassis vibration on soft sand/off-road terrain at speed.
  if (mode === 'driving' && !panel && (lastSurface.softness > 0.2 || lastStatus.offroad) && Math.abs(model.speed) > 10) {
    const vib = Math.min(cameraMode === 2 ? 0.014 : 0.03, Math.abs(model.speed) * 0.0005);
    camera.position.y += Math.sin(elapsed * 42) * vib;
  }

  if (mode === 'driving' && !isFirstPerson) {
    const safe = safeCameraPosition({ x: model.x, y: car.position.y + 1.2, z: model.z }, camera.position, world);
    camera.position.set(safe.x, safe.y, safe.z);
  }
  camera.lookAt(smoothTarget);
  camera.updateProjectionMatrix();
}

function districtName() {
  if (lastSurface.surface === 'snow') return 'Sustenna Alpine Slopes';
  if (lastSurface.surface === 'sand') return model.z < -1100 ? 'Mojave Desert Dunes' : 'Azure Shoreline';
  if (lastSurface.softness > 0.3 && !world.isRoad(model.x, model.z)) return 'Countryside & Highlands';
  return nearestRoad(model.x, model.z).name || 'The open road';
}

function updateHUD(control) {
  const speed = Math.round(Math.abs(model.speed) * 3.6);
  const veh = VEHICLES[prefs.vehicle] || VEHICLES.velora_gt;
  const rpmFrac = clamp((model.rpm - 900) / 6300, 0, 1);
  const boostFrac = clamp(model.boost, 0, 1);
  $('speed').textContent = String(speed).padStart(3, '0');
  $('gear').textContent = model.gear < 0 ? 'R' : model.gear === 0 ? 'N' : String(model.gear);
  $('rpm-arc').style.strokeDashoffset = (343.48 * (1 - rpmFrac)).toFixed(2);
  $('boost-arc').style.strokeDashoffset = (297.4 * (1 - boostFrac)).toFixed(2);
  $('rpm-fill').style.width = rpmFrac * 100 + '%';
  $('rpm-label').textContent = Math.round(model.rpm / 100) * 100 + ' RPM' + (model.shifting ? ' · SHIFT' : '');
  $('boost-fill').style.width = boostFrac * 100 + '%';
  $('boost-label').textContent = model.boosting ? 'ENGAGED' : boostFrac > 0.95 ? 'READY' : Math.round(boostFrac * 100) + '%';
  $('camera-label').textContent = ['CHASE CAM', 'HOOD CAM', 'COCKPIT CAM', 'WIDE CAM'][cameraMode];
  $('throttle-label').textContent = control.brake > 0.1 ? 'BRAKING' : control.throttle > 0.1 ? `THROTTLE ${Math.round(control.throttle * 100)}%` : veh.model;
  $('road-state').textContent = lastSurface.surface === 'snow' ? 'ALPINE SNOW' : lastSurface.surface === 'sand' ? 'DESERT / SAND' : lastStatus.offroad ? 'OFF-ROAD TRAIL' : 'ON THE ROAD';
  $('distance').textContent = (sessionDistance / 1000).toFixed(1) + ' KM';

  const badge = $('surface-badge');
  const isSnow = lastSurface.surface === 'snow';
  const isSand = lastSurface.surface === 'sand';
  const isTrail = !isSand && !isSnow && lastStatus.offroad;
  badge.textContent = isSnow ? 'SNOW' : isSand ? 'SAND' : isTrail ? 'OFF-ROAD' : 'ASPHALT';
  badge.classList.toggle('snow', isSnow);
  badge.classList.toggle('sand', isSand);
  badge.classList.toggle('trail', isTrail);

  if (frameCount % 20 === 0) {
    const reg = world.getRegionAt?.(model.x, model.z);
    if (reg) {
      $('world-region-label').textContent = reg.name;
      $('hud-region-tag').textContent = reg.id.toUpperCase();
      if (mode === 'driving' && !panel && reg.id !== lastRegionId) {
        lastRegionId = reg.id;
        $('region-banner-title').textContent = reg.name;
        $('region-banner-sub').textContent = reg.subtitle;
        $('region-banner').hidden = false;
        clearTimeout(bannerTimer);
        bannerTimer = setTimeout(() => { $('region-banner').hidden = true; }, 3800);
      }
    }

    const place = allPlaces().find(p => Math.hypot(model.x - p.x, model.z - p.z) < 175);
    $('district').textContent = place?.name || districtName();
    if (mode === 'driving' && !panel && !activeRace) {
      $('objective').textContent = place ? place.description : (reg ? `${reg.subtitle} · Press M for World Map` : 'Explore the open world.');
      if (place && !discovered.has(place.id)) {
        discovered.add(place.id);
        updateDiscoveries();
        try { localStorage.setItem('velora-discoveries-v2', JSON.stringify([...discovered])); } catch {}
        toast('NEW PLACE DISCOVERED · ' + place.name);
      }
    }
    if (gpsTarget) {
      const distM = Math.hypot(gpsTarget.x - model.x, gpsTarget.z - model.z);
      if (distM < 45) {
        toast(`ARRIVED AT ${gpsTarget.name.toUpperCase()}`);
        gpsTarget = null;
        $('gps-readout').textContent = 'WORLD RADAR';
      } else {
        $('gps-readout').textContent = `GPS · ${gpsTarget.name.split(' ')[0].toUpperCase()} ${distM >= 1000 ? (distM / 1000).toFixed(1) + 'KM' : Math.round(distM) + 'M'}`;
      }
    } else {
      $('gps-readout').textContent = reg ? reg.id.toUpperCase() + ' RADAR' : 'WORLD RADAR';
    }
    drawMap($('minimap'), false);
    $('input-name').textContent = input.gamepadConnected ? 'CONTROLLER CONNECTED' : touchDevice ? 'TOUCH READY' : 'WASD READY';
    $('controller-status').classList.toggle('connected', input.gamepadConnected);
    if (input.gamepadConnected !== lastPad) {
      toast(input.gamepadConnected ? 'Controller connected · RT accelerate · LT brake · Left stick steer' : 'Controller disconnected · Keyboard is ready');
      lastPad = input.gamepadConnected;
    }
  }
  $('speed-lines').style.opacity = model.boosting ? '0.85' : '0';
}

function drawMap(canvas, full) {
  const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  ctx.fillStyle = '#0f2730';
  ctx.fillRect(0, 0, w, h);
  const bounds = world.bounds, padding = full ? 56 : 15;
  const scale = full ? Math.min((w - padding * 2) / (bounds.maxX - bounds.minX), (h - padding * 2) / (bounds.maxZ - bounds.minZ)) : 0.22;
  const centerX = full ? (bounds.minX + bounds.maxX) / 2 : model.x;
  const centerZ = full ? (bounds.minZ + bounds.maxZ) / 2 : model.z;
  const project = (x, z) => [w / 2 + (x - centerX) * scale, h / 2 - (z - centerZ) * scale];

  ctx.fillStyle = '#223836';
  const a = project(bounds.minX, bounds.maxZ), b = project(bounds.maxX, bounds.minZ);
  ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);

  // Biome zone highlights on world map
  const fillZone = (x0, x1, z0, z1, col) => {
    const p0 = project(x0, z1), p1 = project(x1, z0);
    ctx.fillStyle = col;
    ctx.fillRect(p0[0], p0[1], p1[0] - p0[0], p1[1] - p0[1]);
  };
  fillZone(500, 2600, -3450, -850, 'rgba(196, 128, 86, 0.22)');   // Mojave
  fillZone(-625, 500, -3450, -850, 'rgba(218, 174, 114, 0.2)');   // Italy
  fillZone(2250, 5200, -3450, 2100, 'rgba(72, 124, 92, 0.22)');   // Germany
  fillZone(2250, 5200, 2100, 5150, 'rgba(165, 215, 240, 0.24)');  // Switzerland snow
  fillZone(-625, 2250, 2320, 5150, 'rgba(148, 92, 168, 0.22)');   // Japan

  // Highlight golden coastal shoreline strip on the map.
  ctx.fillStyle = 'rgba(216, 185, 124, 0.2)';
  const s1 = project(-660, 2240), s2 = project(-555, -1100);
  ctx.fillRect(s1[0], s1[1], s2[0] - s1[0], s2[1] - s1[1]);

  for (const water of world.mapWater || []) {
    const wa = project(water.minX, water.maxZ), wb = project(water.maxX, water.minZ);
    ctx.fillStyle = '#154652';
    ctx.fillRect(wa[0], wa[1], wb[0] - wa[0], wb[1] - wa[1]);
  }

  ctx.strokeStyle = '#bcc5ad';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const road of world.roads) {
    ctx.beginPath();
    road.points.forEach((p, i) => {
      const [x, y] = project(p.x, p.z);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    });
    ctx.lineWidth = Math.max(full ? 1.8 : 2.6, (road.width || 22) * scale * 0.65);
    ctx.globalAlpha = 0.56;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  if (gpsTarget) {
    const [gx0, gy0] = project(model.x, model.z);
    const [gx1, gy1] = project(gpsTarget.x, gpsTarget.z);
    ctx.strokeStyle = '#66e0d4';
    ctx.lineWidth = full ? 2.5 : 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(gx0, gy0);
    ctx.lineTo(gx1, gy1);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#66e0d4';
    ctx.beginPath();
    ctx.arc(gx1, gy1, full ? 7 : 4, 0, Math.PI * 2);
    ctx.fill();
  }

  if (world.railwayRoute) {
    ctx.strokeStyle = '#dfad89';
    ctx.lineWidth = full ? 2 : 1.5;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    world.railwayRoute.forEach((p, i) => { const [x, y] = project(p.x, p.z); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (full || activeRace) {
    ctx.strokeStyle = '#6cb9ae';
    ctx.lineWidth = full ? 2 : 1.5;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    world.checkpoints.forEach((p, i) => { const [x, y] = project(p.x, p.z); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke();
    ctx.setLineDash([]);
    world.checkpoints.forEach((p, i) => {
      const [x, y] = project(p.x, p.z);
      ctx.beginPath();
      ctx.arc(x, y, i === activeRace?.index ? 6 : 3, 0, Math.PI * 2);
      ctx.fillStyle = i === activeRace?.index ? '#dbf38b' : '#63b9ae';
      ctx.fill();
    });
  }

  for (const place of allPlaces()) {
    const [x, y] = project(place.x, place.z);
    if (x < -15 || x > w + 15 || y < -15 || y > h + 15) continue;
    ctx.fillStyle = discovered.has(place.id) ? '#d2ef80' : '#8fcfc6';
    ctx.beginPath();
    ctx.arc(x, y, full ? 5 : 3, 0, Math.PI * 2);
    ctx.fill();
    if (full) {
      ctx.font = 'bold 11px Arial';
      ctx.textAlign = 'center';
      const label = place.id === 'bridge' ? 'SAPPHIRE BRIDGE' : place.name.toUpperCase();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#142c30';
      ctx.strokeText(label, x, y - 12);
      ctx.fillStyle = '#e4eddb';
      ctx.fillText(label, x, y - 12);
    }
  }

  const [px, py] = project(model.x, model.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(model.heading);
  ctx.fillStyle = '#d5f078';
  ctx.shadowColor = '#d5f078';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6, 7);
  ctx.lineTo(0, 4);
  ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#b6c7bd';
  ctx.font = (full ? '12' : '10') + 'px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('N', w - 15, 19);
  ctx.fillStyle = '#d2eea1';
  ctx.fillRect(w - 16, 25, 2, 10);
  if (full) {
    ctx.font = '11px Arial';
    ctx.fillStyle = '#679697';
    ctx.save();
    ctx.translate(45, h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('T H E   A Z U R E   S E A', 0, 0);
    ctx.restore();
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const frameMs = previous ? now - previous : 1000 / 60;
  const dt = Math.min(frameMs / 1000, 0.075);
  previous = now;
  elapsed += dt;
  frameCount++;

  const control = input.sample();
  const active = mode === 'driving' && !panel;
  if (active && !needsLandscape()) {
    accumulator += dt;
    while (accumulator >= 1 / 120) {
      const raceHold = activeRace?.countdown > 0;
      const oldDistance = model.distance;
      lastStatus = model.update(1 / 120, raceHold ? neutral : control, prefs, world);
      sessionDistance += Math.max(0, model.distance - oldDistance);
      sessionTop = Math.max(sessionTop, Math.abs(model.speed) * 3.6);
      if (lastStatus.collision && elapsed - lastCollision > 0.6) {
        audio.impact(Math.min(1, Math.abs(model.speed) / 25));
        vibrate(25);
        lastCollision = elapsed;
      }
      updateRace(1 / 120);
      accumulator -= 1 / 120;
      if (panel) { accumulator = 0; break; }
    }
  } else {
    accumulator = 0;
  }

  updateCar(active ? dt : 0, active ? control : neutral);
  updateCamera(dt, control);
  const wState = world.update(panel ? 0 : dt, elapsed, car.position, {
    cameraPosition: camera.position,
    viewportHeight: innerHeight,
    headlights: headlightWorld,
    active: !panel,
    quality: prefs.quality,
    isTouch: touchDevice,
  });
  world.atmosphere.updatePMREM(renderer, elapsed, wState);
  if (!panel) updateTraffic(dt);
  updateEffects(panel ? 0 : dt, active ? control : neutral);
  audio.update(dt, {
    speed: model.speed,
    rpm: model.rpm,
    shifting: model.shifting,
    throttle: active ? control.throttle : 0,
    brake: active ? control.brake : 0,
    drift: model.drift,
    boost: model.boosting,
    surface: lastSurface.surface,
  }, active);
  updateHUD(control);

  const regId = world.getRegionAt?.(model.x, model.z)?.id || 'usa';
  world.water.renderPlanarReflection(renderer, scene, camera, prefs.quality);
  postProcessor.render(Math.abs(model.speed) * 3.6, wState, REGION_GRADES[regId]);
  telemetry.sample(document.hidden ? 0 : frameMs, renderer, $('telemetry'), prefs.telemetry);
}

window.addEventListener('beforeunload', () => {
  assetManager?.disposeAll();
  postProcessor?.dispose();
  world?.atmosphere?.dispose();
  audio?.destroy();
});
window.addEventListener('error', event => { console.error('VELORA error:', event.message); });
initialize();
