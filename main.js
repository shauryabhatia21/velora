import * as THREE from './vendor/three.module.js';
import { createWorld } from './world.js';
import { createCar, CAR_MODELS } from './car.js';
import { DrivingModel } from './driving.js';
import { InputController } from './input.js';
import { EngineAudio } from './audio.js';
import { safeCameraPosition } from './camera-safety.js';
import { Telemetry } from './telemetry.js';
import { readSettings, writeSettings, restoreHandling } from './settings.js';
const telemetry = new Telemetry();

const $ = id => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const timeText = t => `${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const savedSettings = readSettings();
let prefs = savedSettings.prefs, savedBest = savedSettings.best;
let discovered = new Set();
try { const saved = JSON.parse(localStorage.getItem('velora-discoveries-v2') || '[]'); if (Array.isArray(saved)) discovered = new Set(saved.filter(x => typeof x === 'string')); } catch {}
function savePrefs() { writeSettings(prefs, savedBest); }

let renderer, scene, camera, world, car, model, input, audio;
let mode = 'menu', panel = null, selectedRoute = 'free', cameraMode = 0, elapsed = 0, previous = 0, accumulator = 0, frameCount = 0;
let sessionDistance = 0, sessionTop = 0, toastTimer = 0, lastPad = false, lastCollision = -10, lastStatus = { offroad: false };
let lastThrottle = 0, lastBrake = 0, activeRace = null, gateMeshes = [], traffic = [], skidIndex = 0, dustIndex = 0;
let trafficOn = true;
const neutral = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false, horn: false, lookX: 0, lookY: 0, fire: false, sprint: false, jump: false };
const temp = new THREE.Vector3(), desiredCamera = new THREE.Vector3(), target = new THREE.Vector3(), smoothTarget = new THREE.Vector3();
let skidMesh, dustMesh, dustData = [], skidLast = { x: 0, z: 0 };
let cameraShake = 0, launchControl = false, lastShift = false, lastHornPressed = false, sirenManual = false;
let driftComboScore = 0, driftMultiplier = 1, driftDuration = 0, totalDriftBanked = 0, lastSlide = false, driftTier = 'DRIFT';
let trapCooldowns = new Map(), trapHudTimer = 0, nearMissTimer = 0, lastTrafficNearMiss = -10, carBannerTimer = 0, stuntTimer = 0;

// Vice City systems
let currentCarType = 'infernus';
try { const c = localStorage.getItem('velora-car-type'); if (c && CAR_MODELS[c]) currentCarType = c; } catch {}
let cash = 1500;
try { const savedCash = Number(localStorage.getItem('velora-vice-cash') || 1500); if (Number.isFinite(savedCash)) cash = savedCash; } catch {}
let wantedStars = 0, wantedCooldown = 0, health = 100, armor = 100;
let isAirborne = false, airLaunchY = 0, airLaunchPos = { x: 0, z: 0 }, peakAirHeight = 0, airTime = 0;
let tommy, playerMode = 'driving', isWasted = false;
let pedestrians = [], cashPickups = [];
const WEAPONS = [
  { id: 'fists', name: 'FISTS', icon: '👊', count: Infinity, max: Infinity, range: 3.8, damage: 35 },
  { id: 'pistol', name: 'COLT .45', icon: '🔫', count: 17, max: 120, range: 65, damage: 50 },
  { id: 'smg', name: 'TEC-9 SMG', icon: '⚡', count: 30, max: 240, range: 50, damage: 30 }
];
let weaponIndex = 1;
const player = { x: 0, y: 0, z: 0, heading: 0, vy: 0, onGround: true, walkPhase: 0, punchTimer: 0, shootTimer: 0, muzzleTimer: 0 };

const touchDevice = matchMedia('(pointer:coarse)').matches;
if (touchDevice) document.body.classList.add('touch');
function toast(message, seconds = 3.6) { $('toast').textContent = message; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), seconds * 1000); }
function startAudio() { audio?.start(); }
const interactive = el => !!el && (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A'].includes(el.tagName) || !!el.closest?.('button,a,[role="button"],.panel'));

function createCharacter(shirtColor = 0x0099bb, skinColor = 0xf3c4a2, pantsColor = 0x1d4ed8) {
  const group = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.6 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.5 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColor, roughness: 0.7 });
  const shoesMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.8 });
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8, roughness: 0.2 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.72, 0.32), shirtMat);
  torso.position.y = 1.08;
  torso.castShadow = true;
  group.add(torso);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.28), skinMat);
  head.position.y = 1.62;
  head.castShadow = true;
  group.add(head);

  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.3), hairMat);
  hair.position.set(0, 1.76, -0.02);
  group.add(hair);

  const glasses = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.07, 0.06), hairMat);
  glasses.position.set(0, 1.64, 0.15);
  group.add(glasses);

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.36, 1.38, 0);
  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.62, 0.16), skinMat);
  leftArm.position.y = -0.28;
  leftArm.castShadow = true;
  leftArmPivot.add(leftArm);
  group.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.36, 1.38, 0);
  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.62, 0.16), skinMat);
  rightArm.position.y = -0.28;
  rightArm.castShadow = true;
  rightArmPivot.add(rightArm);

  const gunMesh = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.28), gunMat);
  gunMesh.position.set(0, -0.58, 0.14);
  gunMesh.visible = false;
  rightArmPivot.add(gunMesh);
  group.add(rightArmPivot);

  const muzzleFlash = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 5), new THREE.MeshBasicMaterial({ color: 0xffea00, transparent: true, opacity: 0.9 }));
  muzzleFlash.rotation.x = Math.PI / 2;
  muzzleFlash.position.set(0, -0.58, 0.34);
  muzzleFlash.visible = false;
  rightArmPivot.add(muzzleFlash);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.16, 0.74, 0);
  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.68, 0.22), pantsMat);
  leftLeg.position.y = -0.32;
  leftLeg.castShadow = true;
  leftLegPivot.add(leftLeg);
  const leftShoe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.3), shoesMat);
  leftShoe.position.set(0, -0.68, 0.04);
  leftLegPivot.add(leftShoe);
  group.add(leftLegPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.16, 0.74, 0);
  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.68, 0.22), pantsMat);
  rightLeg.position.y = -0.32;
  rightLeg.castShadow = true;
  rightLegPivot.add(rightLeg);
  const rightShoe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.3), shoesMat);
  rightShoe.position.set(0, -0.68, 0.04);
  rightLegPivot.add(rightShoe);
  group.add(rightLegPivot);

  group.userData = { leftArmPivot, rightArmPivot, leftLegPivot, rightLegPivot, gunMesh, muzzleFlash };
  return group;
}

function createPedestrians() {
  const shirtColors = [0xf43f5e, 0x10b981, 0x3b82f6, 0xf59e0b, 0x8b5cf6, 0xec4899, 0xf97316];
  const road = world.roads[0];
  const pts = road?.points || [{ x: 0, z: 0 }];
  for (let i = 0; i < 14; i++) {
    const pt = pts[i % pts.length];
    const ped = createCharacter(shirtColors[i % shirtColors.length], 0xf3c4a2, 0x334155);
    const sideOffset = (i % 2 === 0 ? 1 : -1) * (12 + (i % 4));
    const px = pt.x + sideOffset, pz = pt.z + (i * 35);
    ped.position.set(px, world.heightAt(px, pz), pz);
    ped.rotation.y = Math.random() * Math.PI * 2;
    scene.add(ped);
    pedestrians.push({ group: ped, x: px, z: pz, heading: ped.rotation.y, speed: 1.8 + Math.random() * 0.8, state: 'wandering', walkPhase: Math.random() * Math.PI, health: 40, respawnTimer: 0 });
  }
}

function spawnCashPickup(x, z, amount = 100) {
  const geo = new THREE.BoxGeometry(0.6, 0.1, 0.35);
  const mat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.6 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, world.heightAt(x, z) + 0.3, z);
  scene.add(mesh);
  cashPickups.push({ mesh, x, z, amount, rot: 0, life: 30 });
}

function initialize() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.12, 4200);
    world = createWorld(scene);
    const environment = new THREE.Scene();
    const envSphere = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: {}, vertexShader: 'varying vec3 vPosition; void main(){vPosition=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}', fragmentShader: 'varying vec3 vPosition; void main(){float y=normalize(vPosition).y;vec3 a=vec3(0.22,0.30,0.34);vec3 b=vec3(0.8,0.76,0.63);vec3 c=vec3(0.54,0.69,0.77);vec3 col=y<0.0?mix(b,a,-y):mix(b,c,pow(y,0.4));gl_FragColor=vec4(col,1.0);}' }));
    environment.add(envSphere);
    const pmrem = new THREE.PMREMGenerator(renderer); const envMap = pmrem.fromScene(environment, 0.04); scene.environment = envMap.texture; scene.environmentIntensity = 0.65; pmrem.dispose(); envSphere.geometry.dispose(); envSphere.material.dispose();
    car = createCar(prefs.color, currentCarType); car.rotation.order = 'YXZ'; scene.add(car); model = new DrivingModel(world.spawn);
    tommy = createCharacter(); scene.add(tommy); tommy.visible = false;
    audio = new EngineAudio(); audio.setVolume(prefs.volume); audio.setMuted(prefs.muted);
    input = new InputController(handleAction); input.deadzone = prefs.deadzone;
    createGates(); createTraffic(); createPedestrians(); createEffects(); createDestinations(); bindUI(); syncSettings(); applyQuality(); world.setNight(prefs.night); scene.environmentIntensity = prefs.night ? 0.22 : 0.65;
    updateWantedStarsUI(); updateCashUI(); updateHealthUI(); updateWeaponHUD();
    updateCar(0, neutral); updateCamera(1, neutral, true); world.update(0, 0, car.position); drawMap($('minimap'), false); resize();
    renderer.render(scene, camera);
    telemetry.loaded();
    $('loading').style.opacity = '0'; setTimeout(() => $('loading').hidden = true, 750);
    requestAnimationFrame(frame);
  } catch (error) {
    console.error(error); $('load-message').innerHTML = 'The 3D engine could not start.<br>Please open this game in an updated Chrome or Edge browser with hardware acceleration enabled.';
    document.querySelector('.load-line').hidden = true;
  }
}

function switchCar(type) {
  if (!CAR_MODELS[type]) return;
  currentCarType = type;
  try { localStorage.setItem('velora-car-type', type); } catch {}
  scene.remove(car);
  car.traverse(child => { if (child.geometry) child.geometry.dispose(); });
  car = createCar(prefs.color, type);
  car.rotation.order = 'YXZ';
  scene.add(car);
  $('car-banner').textContent = CAR_MODELS[type].name;
  $('car-banner').hidden = false;
  clearTimeout(carBannerTimer);
  carBannerTimer = setTimeout(() => $('car-banner').hidden = true, 3200);
  closePanel();
  toast(`VICE CITY GARAGE: ${CAR_MODELS[type].name} READY`, 3);
}

function setWantedLevel(stars) {
  const clamped = clamp(stars, 0, 6);
  if (clamped > wantedStars) { audio.copChatter(); toast(`WANTED LEVEL: ${clamped} STARS ★`, 2.5); cameraShake = Math.max(cameraShake, 0.35); }
  wantedStars = clamped; wantedCooldown = wantedStars > 0 ? 14 : 0;
  audio.setSiren(wantedStars > 0 || (currentCarType === 'police' && sirenManual));
  updateWantedStarsUI();
}

function updateWantedStarsUI() {
  const starsContainer = $('wanted-stars');
  const starEls = starsContainer.querySelectorAll('.star');
  starEls.forEach((el, idx) => el.classList.toggle('active', idx < wantedStars));
  starsContainer.classList.toggle('flashing', wantedStars > 0);
}

function addCash(amount) {
  cash = Math.max(0, cash + Math.round(amount));
  try { localStorage.setItem('velora-vice-cash', cash); } catch {}
  updateCashUI();
}

function updateCashUI() {
  $('vice-cash').textContent = '$' + String(cash).padStart(8, '0');
}

function updateHealthUI() {
  $('health-fill').style.width = health + '%';
  $('armor-fill').style.width = armor + '%';
}

function updateWeaponHUD() {
  const w = WEAPONS[weaponIndex];
  $('weapon-name').textContent = w.name;
  $('weapon-icon').textContent = w.icon;
  $('weapon-ammo').textContent = w.count === Infinity ? '∞' : `${w.count} / ${w.max}`;
}

function switchWeapon(dir) {
  weaponIndex = (weaponIndex + dir + WEAPONS.length) % WEAPONS.length;
  updateWeaponHUD();
  if (tommy) tommy.userData.gunMesh.visible = WEAPONS[weaponIndex].id !== 'fists';
  toast(`WEAPON: ${WEAPONS[weaponIndex].name}`, 1.5);
}

function toggleVehicle() {
  if (mode !== 'driving' || panel || isWasted) return;
  if (playerMode === 'driving') {
    playerMode = 'on_foot';
    audio.carDoor();
    const right = new THREE.Vector3(Math.cos(model.heading), 0, -Math.sin(model.heading));
    player.x = model.x - right.x * 2.2;
    player.z = model.z - right.z * 2.2;
    player.y = world.heightAt(player.x, player.z);
    player.heading = model.heading;
    player.vy = 0;
    player.onGround = true;
    tommy.position.set(player.x, player.y, player.z);
    tommy.rotation.y = player.heading;
    tommy.visible = true;
    $('crosshair').hidden = false;
    $('player-mode-badge').textContent = 'ON FOOT';
    $('player-mode-badge').hidden = false;
    $('action-prompt').hidden = true;
    toast('ON FOOT: W A S D Move · Shift Sprint · Space Jump · Click Shoot · F Enter Car', 4);
  } else {
    const distPlayerCar = Math.hypot(player.x - model.x, player.z - model.z);
    if (distPlayerCar < 5.5) {
      playerMode = 'driving';
      audio.carDoor();
      tommy.visible = false;
      $('crosshair').hidden = true;
      $('player-mode-badge').textContent = 'DRIVING';
      $('player-mode-badge').hidden = false;
      $('action-prompt').hidden = false;
      $('action-text').textContent = 'EXIT VEHICLE';
      toast('IN VEHICLE: W Accelerate · S Brake · F Exit Vehicle', 3);
      return;
    }
    const jackCar = traffic.find(t => Math.hypot(player.x - t.group.position.x, player.z - t.group.position.z) < 5.5);
    if (jackCar) {
      playerMode = 'driving';
      audio.carDoor();
      model.reset({ x: jackCar.group.position.x, z: jackCar.group.position.z, heading: jackCar.group.rotation.y });
      jackCar.d = (jackCar.d + 300) % jackCar.length;
      if (jackCar.isPoliceCar) { switchCar('police'); setWantedLevel(wantedStars + 2); toast('★ VCPD CRUISER JACKED! WANTED LEVEL UP! ★', 3.5); }
      else { switchCar(currentCarType === 'infernus' ? 'stallion' : 'infernus'); toast('VEHICLE JACKED!', 2.5); }
      tommy.visible = false;
      $('crosshair').hidden = true;
      $('player-mode-badge').textContent = 'DRIVING';
      $('player-mode-badge').hidden = false;
      $('action-prompt').hidden = false;
      $('action-text').textContent = 'EXIT VEHICLE';
    } else {
      toast('Too far from vehicle! Walk closer to enter.', 1.5);
    }
  }
}

function attack() {
  if (playerMode !== 'on_foot' || isWasted) return;
  const w = WEAPONS[weaponIndex];
  if (w.id === 'fists') {
    player.punchTimer = 0.22;
    audio.punchSound();
    checkHit(w.range, w.damage, true);
  } else {
    if (w.count <= 0) {
      toast('OUT OF AMMO! PRESS Q/E TO SWITCH WEAPON', 2);
      return;
    }
    w.count--;
    player.shootTimer = 0.28;
    player.muzzleTimer = 0.05;
    cameraShake = Math.max(cameraShake, 0.22);
    if (w.id === 'pistol') audio.gunshotPistol();
    else audio.gunshotSMG();
    updateWeaponHUD();
    checkHit(w.range, w.damage, false);
  }
}

function checkHit(range, damage, isMelee) {
  const fwdX = Math.sin(player.heading), fwdZ = Math.cos(player.heading);
  let hit = false;
  for (const ped of pedestrians) {
    if (ped.state === 'dead') continue;
    const dx = ped.x - player.x, dz = ped.z - player.z, dist = Math.hypot(dx, dz);
    if (dist < range) {
      const dot = (dx * fwdX + dz * fwdZ) / dist;
      if (dot > (isMelee ? 0.6 : 0.82)) {
        hit = true;
        ped.health -= damage;
        audio.pedScream();
        if (ped.health <= 0) {
          ped.state = 'dead';
          ped.group.rotation.x = Math.PI / 2;
          spawnCashPickup(ped.x, ped.z, Math.round(60 + Math.random() * 120));
          setWantedLevel(wantedStars + 1);
          toast('★ CRIME COMMITTED: WANTED LEVEL UP! ★', 2.5);
        } else {
          ped.state = 'fleeing';
        }
        break;
      }
    }
  }
  if (!hit) {
    for (const t of traffic) {
      const dx = t.group.position.x - player.x, dz = t.group.position.z - player.z, dist = Math.hypot(dx, dz);
      if (dist < range) {
        const dot = (dx * fwdX + dz * fwdZ) / dist;
        if (dot > 0.8) {
          audio.impact(0.5);
          if (wantedStars === 0) setWantedLevel(1);
          break;
        }
      }
    }
  }
}

function takeDamage(amount) {
  if (isWasted) return;
  cameraShake = Math.max(cameraShake, 0.45);
  input.rumble(0.4, 0.6, 180);
  if (armor > 0) {
    armor = Math.max(0, armor - amount);
    if (armor === 0 && amount > 20) health = Math.max(0, health - (amount - 20));
  } else {
    health = Math.max(0, health - amount);
  }
  updateHealthUI();
  if (health <= 0) triggerWasted();
}

function triggerWasted() {
  if (isWasted) return;
  isWasted = true;
  audio.wastedSound();
  $('wasted-screen').hidden = false;
  $('wasted-sub').textContent = 'HOSPITAL EXPENSES: $100';
  addCash(-100);
  setWantedLevel(0);
  setTimeout(() => {
    health = 100; armor = 100; updateHealthUI();
    const nearest = { x: 80, z: 300, heading: 0 };
    player.x = nearest.x - 2; player.z = nearest.z; player.y = world.heightAt(player.x, player.z); player.heading = 0;
    model.reset({ ...nearest });
    tommy.position.set(player.x, player.y, player.z);
    $('wasted-screen').hidden = true;
    isWasted = false;
    toast('RESPAWNED AT VICE CITY HOSPITAL', 4);
  }, 3500);
}

function applyQuality() {
  const preset = { low: { ratio: 0.8, shadow: 0 }, medium: { ratio: 1.15, shadow: 1024 }, high: { ratio: 1.6, shadow: 2048 }, ultra: { ratio: 2, shadow: 4096 } }[prefs.quality];
  renderer.setPixelRatio(Math.min(devicePixelRatio, preset.ratio)); renderer.shadowMap.enabled = !!preset.shadow;
  if (preset.shadow && world.sun.shadow.mapSize.x !== preset.shadow) { world.sun.shadow.map?.dispose(); world.sun.shadow.map = null; world.sun.shadow.mapSize.set(preset.shadow, preset.shadow); world.sun.shadow.needsUpdate = true; }
  resize();
}
function resize() { if (!renderer) return; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight, false); }
window.addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'driving' && !panel) openPanel('pause'); previous = 0; accumulator = 0; });
window.addEventListener('blur', () => { if (mode === 'driving' && !panel) openPanel('pause'); });

function openPanel(name) {
  panel = name; input.clear(); $('modal-layer').hidden = false;
  for (const el of document.querySelectorAll('.panel')) el.hidden = el.id !== name + '-panel';
  if (name === 'pause') { $('session-km').textContent = (sessionDistance / 1000).toFixed(1); $('session-top').textContent = Math.round(sessionTop); $('session-best').textContent = savedBest ? timeText(savedBest) : '—'; }
  if (name === 'map') drawMap($('big-map'), true);
  $('touch-controls').hidden = true; document.activeElement?.blur();
}
function closePanel() { panel = null; $('modal-layer').hidden = true; input.clear(); $('touch-controls').hidden = !(touchDevice && mode === 'driving'); document.activeElement?.blur(); }

function startDrive(route = selectedRoute) {
  startAudio(); mode = 'driving'; playerMode = 'driving'; closePanel(); document.body.classList.add('driving'); $('menu').hidden = true; $('hud').hidden = false; $('touch-controls').hidden = !touchDevice; input.clear();
  tommy.visible = false; $('crosshair').hidden = true; $('player-mode-badge').textContent = 'DRIVING'; $('player-mode-badge').hidden = false; $('action-prompt').hidden = false; $('action-text').textContent = 'EXIT VEHICLE'; updateWeaponHUD();
  if (route === 'night') { prefs.night = true; syncSettings(); world.setNight(true); scene.environmentIntensity = 0.22; savePrefs(); }
  if (route === 'trial') startRace();
  else { endRace(); toast(input.gamepadConnected ? 'Ready. RT Drive · LT Brake · F Exit Car · G Garage' : 'W/S Drive · F Enter/Exit Car · Click/Ctrl Shoot · G Garage · H Horn', 5); }
  $('car-banner').textContent = CAR_MODELS[currentCarType]?.name || 'INFERNUS'; $('car-banner').hidden = false; setTimeout(() => $('car-banner').hidden = true, 2500);
  updateCamera(1, neutral, true);
}
function returnMenu() { mode = 'menu'; playerMode = 'driving'; tommy.visible = false; endRace(); closePanel(); $('hud').hidden = true; $('menu').hidden = false; document.body.classList.remove('driving'); model.reset(world.spawn); updateCar(0, neutral); $('touch-controls').hidden = true; $('crosshair').hidden = true; $('player-mode-badge').hidden = true; $('action-prompt').hidden = true; }
function resetCar() { if (mode !== 'driving') return; const nearest = nearestRoad(model.x, model.z); const distance = model.distance; model.reset({ ...nearest }); model.distance = distance; input.clear(); if (activeRace) { endRace(); toast('Car recovered. Time trial cancelled — start a fresh run from pause.'); } else toast('Back on the road.'); updateCar(0, neutral); updateCamera(1, neutral, true); }

function handleAction(action) {
  if (action === 'fullscreen') { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => toast('Fullscreen is unavailable in this view.')); else document.exitFullscreen?.(); return; }
  if (action === 'pause') { if (panel) closePanel(); else if (mode === 'menu') startDrive(); else openPanel('pause'); return; }
  if (action === 'start') { if (panel) closePanel(); else if (mode === 'menu') startDrive(); return; }
  if (panel) { if (action === 'map' && panel === 'map') closePanel(); return; }
  if (mode !== 'driving') return;
  if (action === 'camera') { cameraMode = (cameraMode + 1) % 3; toast(['Chase camera', 'Hood camera', 'Wide chase camera'][cameraMode]); updateCamera(1, neutral, true); }
  if (action === 'reset') resetCar();
  if (action === 'map') openPanel('map');
  if (action === 'garage') openPanel('garage');
  if (action === 'enterExit') toggleVehicle();
  if (action === 'prevWeapon') switchWeapon(-1);
  if (action === 'nextWeapon') switchWeapon(1);
}

function bindUI() {
  $('drive-btn').onclick = () => startDrive(); $('menu-controls').onclick = () => openPanel('controls'); $('settings-btn').onclick = () => openPanel('settings'); $('brand').onclick = e => { e.preventDefault(); if (mode === 'driving') openPanel('pause'); };
  for (const b of document.querySelectorAll('.route-card')) b.onclick = () => { selectedRoute = b.dataset.route; document.querySelectorAll('.route-card').forEach(el => el.classList.toggle('selected', el === b)); };
  document.querySelectorAll('.close-panel').forEach(b => b.onclick = closePanel);
  $('resume-btn').onclick = closePanel; $('pause-settings').onclick = () => openPanel('settings'); $('pause-controls').onclick = () => openPanel('controls'); $('exit-btn').onclick = returnMenu; $('pause-trial').onclick = () => { closePanel(); startRace(); }; $('settings-done').onclick = closePanel; $('controls-done').onclick = closePanel;
  $('map-btn').onclick = () => openPanel('map'); $('mobile-pause').onclick = () => openPanel('pause'); $('quit-race').onclick = () => { endRace(); toast('Time trial ended. Keep exploring.'); };
  $('menu-map').onclick = () => openPanel('map');
  $('race-again').onclick = () => { closePanel(); startRace(); }; $('result-free').onclick = closePanel;

  $('garage-btn').onclick = () => openPanel('garage');
  $('select-infernus').onclick = () => switchCar('infernus');
  $('select-stallion').onclick = () => switchCar('stallion');
  $('select-cheetah').onclick = () => switchCar('cheetah');
  $('select-police').onclick = () => switchCar('police');

  $('action-prompt').onclick = () => toggleVehicle();
  $('weapon-hud').onclick = () => switchWeapon(1);

  window.addEventListener('pointerdown', e => {
    if (mode === 'driving' && !panel && playerMode === 'on_foot' && !interactive(e.target)) {
      attack();
    }
  });

  $('sound-btn').onclick = () => { startAudio(); prefs.muted = !prefs.muted; audio.setMuted(prefs.muted); syncSettings(); savePrefs(); toast(prefs.muted ? 'Sound muted.' : 'Engine sound on.'); };
  $('radio-btn').onclick = () => {
    startAudio(); audio.toggleRadio();
    const station = audio.getRadioStationName();
    $('radio-pill').textContent = station; $('radio-pill').hidden = false; setTimeout(() => $('radio-pill').hidden = true, 2500);
    $('station-banner').textContent = station; $('station-banner').hidden = false; setTimeout(() => $('station-banner').hidden = true, 2500);
    toast(station, 2.5);
  };

  const range = (id, key, divide = 1) => $(id).oninput = () => { prefs[key] = Number($(id).value) / divide; syncSettings(); savePrefs(); if (key === 'deadzone') input.deadzone = prefs.deadzone; if (key === 'volume') { startAudio(); audio.setVolume(prefs.volume); } };
  range('max-speed', 'maxSpeed'); range('handling', 'handling', 100); range('deadzone', 'deadzone', 100); range('volume', 'volume', 100);
  $('restore-handling').onclick = () => {
    prefs = restoreHandling(prefs); input.deadzone = prefs.deadzone; input.clear();
    model.steer = 0; model.yawRate = 0; syncSettings(); savePrefs();
    toast('Recommended handling restored · Sport · 100% steering · assists on');
  };
  $('traction').onchange = () => { prefs.traction = $('traction').checked; savePrefs(); }; $('night').onchange = () => { prefs.night = $('night').checked; world.setNight(prefs.night); scene.environmentIntensity = prefs.night ? 0.22 : 0.65; syncSettings(); savePrefs(); };
  $('quality').onchange = () => { prefs.quality = $('quality').value; applyQuality(); savePrefs(); };
  for (const [id, key] of [['driving-mode', 'drivingMode'], ['drivetrain', 'drivetrain']]) $(id).onchange = () => { prefs[key] = $(id).value; syncSettings(); savePrefs(); };
  $('abs').onchange = () => { prefs.abs = $('abs').checked; savePrefs(); };
  $('telemetry-toggle').onchange = () => { prefs.telemetry = $('telemetry-toggle').checked; savePrefs(); };
  document.querySelectorAll('.swatch').forEach(b => b.onclick = () => { prefs.color = b.dataset.color; car.userData.bodyMaterial.color.set(prefs.color); syncSettings(); savePrefs(); });
  document.querySelectorAll('[data-travel]').forEach(b => b.onclick = () => fastTravel(b.dataset.travel));
  let left = false, right = false;
  for (const button of document.querySelectorAll('[data-touch]')) {
    const set = value => { button.classList.toggle('pressed', !!value); const name = button.dataset.touch; if (name === 'left' || name === 'right') { if (name === 'left') left = !!value; else right = !!value; input.setTouch('steer', Number(right) - Number(left)); } else input.setTouch(name, value); };
    button.addEventListener('pointerdown', e => { e.preventDefault(); button.setPointerCapture(e.pointerId); set(1); startAudio(); input.rumble(0.2, 0.1, 40); }); button.addEventListener('pointerup', () => set(0)); button.addEventListener('pointercancel', () => set(0)); button.addEventListener('lostpointercapture', () => set(0));
  }
  document.addEventListener('pointerdown', startAudio, { once: true });
  document.addEventListener('keydown', e => { if (e.code === 'Enter' || e.code === 'KeyW' || e.code === 'Space') startAudio(); });
}

function syncSettings() {
  $('driving-mode').value = prefs.drivingMode; $('drivetrain').value = prefs.drivetrain; $('abs').checked = prefs.abs; $('telemetry-toggle').checked = prefs.telemetry;
  $('hero-drivetrain').textContent = prefs.drivetrain.toUpperCase();
  $('max-speed').value = prefs.maxSpeed; $('speed-output').textContent = prefs.maxSpeed + ' km/h'; $('limit-label').textContent = prefs.maxSpeed; $('hero-top-speed').innerHTML = prefs.maxSpeed + '<small>TOP SPEED · KM/H</small>';
  $('handling').value = prefs.handling * 100; $('handling-output').textContent = Math.round(prefs.handling * 100) + '%'; $('deadzone').value = prefs.deadzone * 100; $('deadzone-output').textContent = Math.round(prefs.deadzone * 100) + '%'; $('volume').value = prefs.volume * 100; $('volume-output').textContent = Math.round(prefs.volume * 100) + '%';
  $('traction').checked = prefs.traction; $('night').checked = prefs.night; $('quality').value = prefs.quality; $('day-label').textContent = prefs.night ? 'AFTER HOURS' : 'GOLDEN HOUR'; $('sound-btn').textContent = prefs.muted ? '♫̸' : '♪'; $('sound-btn').setAttribute('aria-pressed', String(!prefs.muted));
  document.querySelectorAll('.swatch').forEach(b => b.classList.toggle('active', b.dataset.color === prefs.color));
}

function nearestRoad(x, z) {
  let best = { x: world.spawn.x, z: world.spawn.z, heading: 0, distance: Infinity };
  for (const road of world.roads) for (let i = 1; i < road.points.length; i++) { const a = road.points[i - 1], b = road.points[i], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz; const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1); const px = a.x + t * dx, pz = a.z + t * dz, d = Math.hypot(x - px, z - pz); if (d < best.distance) best = { x: px, z: pz, heading: Math.atan2(dx, dz), distance: d, name: road.name }; }
  return best;
}

const placeCodes = { bridge: 'BR', mall: 'SH', station: 'RA', airport: 'AIR', oldtown: 'OT', skyline: 'SKY', coast: 'SEA', city: 'CTY' };
function createDestinations() {
  const list = $('travel-list'); list.replaceChildren();
  const order = ['bridge', 'mall', 'station', 'airport', 'oldtown', 'skyline', 'coast', 'city'];
  for (const id of order) { const place = world.landmarks.find(p => p.id === id); if (!place) continue; const b = document.createElement('button'); b.dataset.travel = id; b.className = 'destination'; b.setAttribute('aria-label', 'Travel to ' + place.name); const icon = document.createElement('span'); icon.className = 'destination-icon'; icon.textContent = placeCodes[id]; const text = document.createElement('span'); const title = document.createElement('strong'); title.textContent = place.name; const detail = document.createElement('small'); detail.textContent = place.description; const arrow = document.createElement('i'); arrow.textContent = '↗'; text.append(title, detail); b.append(icon, text, arrow); list.append(b); }
  updateDiscoveries();
}
function updateDiscoveries() { const count = world.landmarks.filter(p => discovered.has(p.id)).length; $('places-discovered').textContent = `${count} / ${world.landmarks.length} DISCOVERED`; document.querySelectorAll('[data-travel]').forEach(b => b.classList.toggle('discovered', discovered.has(b.dataset.travel))); }
function fastTravel(id) {
  const place = world.landmarks.find(p => p.id === id); if (!place) return;
  if (mode !== 'driving') startDrive('free');
  model.reset(place.arrival); endRace(); closePanel(); updateCar(0, neutral); updateCamera(1, neutral, true); toast('Arrived at ' + place.name + ' · ' + place.description, 5);
  discovered.add(place.id); updateDiscoveries(); try { localStorage.setItem('velora-discoveries-v2', JSON.stringify([...discovered])); } catch {}
}

function createGates() {
  const geometry = new THREE.BoxGeometry(0.28, 8, 0.28), cross = new THREE.BoxGeometry(22, 0.28, 0.28);
  world.checkpoints.forEach((point, i) => {
    const group = new THREE.Group(); const mat = new THREE.MeshBasicMaterial({ color: 0xc9ef69, transparent: true, opacity: 0.85 });
    for (const x of [-11, 11]) { const post = new THREE.Mesh(geometry, mat); post.position.set(x, 4, 0); group.add(post); const base = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.12, 16), mat); base.position.set(x, 0.16, 0); group.add(base); }
    const top = new THREE.Mesh(cross, mat); top.position.y = 8; group.add(top);
    const nearest = nearestRoad(point.x, point.z); group.position.set(point.x, 0.1, point.z); group.rotation.y = nearest.heading; group.visible = false; scene.add(group); gateMeshes.push({ group, mat });
  });
}
function startRace() {
  startAudio(); model.reset(world.spawn); input.clear(); activeRace = { index: 0, time: 0, countdown: 3, lastSecond: 3 }; $('race-panel').hidden = false; $('mode-label').textContent = 'TIME TRIAL'; $('race-state').textContent = 'GET READY'; $('race-time').textContent = '3'; $('race-progress').textContent = 'FOLLOW THE LIME GATES';
  gateMeshes.forEach((g, i) => { g.group.visible = i < 2; g.mat.opacity = i === 0 ? 0.9 : 0.22; }); updateCar(0, neutral); updateCamera(1, neutral, true); toast('Coastal time trial · Follow every gate in order', 4);
}
function endRace() { activeRace = null; $('race-panel').hidden = true; $('mode-label').textContent = 'FREE ROAM'; $('objective').textContent = 'Find your own horizon.'; gateMeshes.forEach(g => g.group.visible = false); }
function updateRace(dt) {
  if (!activeRace) return;
  const r = activeRace;
  if (r.countdown > 0) { r.countdown -= dt; const s = Math.ceil(r.countdown); if (s !== r.lastSecond) { r.lastSecond = s; audio.chime(s === 0); input.rumble(s === 0 ? 0.6 : 0.25, s === 0 ? 0.8 : 0.2, 180); } $('race-time').textContent = s > 0 ? s : 'GO'; if (r.countdown <= 0) { $('race-state').textContent = 'COASTAL TIME TRIAL'; toast('GO. Make this one count.', 2); } return; }
  r.time += dt; const point = world.checkpoints[r.index], distance = Math.hypot(model.x - point.x, model.z - point.z); $('race-time').textContent = timeText(r.time); $('race-progress').textContent = `GATE ${r.index + 1} / ${world.checkpoints.length}`; $('objective').textContent = `Next gate · ${Math.round(distance)} m`;
  if (distance < 15) { audio.chime(true); input.rumble(0.4, 0.2, 140); r.index++; if (r.index >= world.checkpoints.length) { const completed = r.time, isBest = !savedBest || completed < savedBest; if (isBest) { savedBest = completed; savePrefs(); } endRace(); addCash(2000); $('result-title').textContent = isBest ? 'A new personal best.' : 'What a drive.'; $('result-time').textContent = timeText(completed); $('result-detail').textContent = `Reward: +$2000 · Personal best: ${timeText(savedBest)}`; openPanel('result'); } else { gateMeshes.forEach((g, i) => { g.group.visible = i === r.index || i === r.index + 1; g.mat.opacity = i === r.index ? 0.9 : 0.22; }); toast(`GATE ${r.index} CLEARED`, 1.2); } }
}

function createTraffic() {
  const paints = [0xe8e3d8, 0x547983, 0xc27e5c, 0x596a59, 0xc8c6af, 0x7898ad];
  const box = new THREE.BoxGeometry(1, 1, 1); const tireGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.25, 10); tireGeo.rotateZ(Math.PI / 2);
  const dark = new THREE.MeshStandardMaterial({ color: 0x182329, roughness: 0.7 }), glass = new THREE.MeshStandardMaterial({ color: 0x334e5a, metalness: 0.35, roughness: 0.18 }), red = new THREE.MeshBasicMaterial({ color: 0xee6459 }), white = new THREE.MeshBasicMaterial({ color: 0xffefd0 });
  const road = world.roads.find(r => r.points.length > 8) || world.roads[0];
  if (!road) return;
  const segments = []; let length = 0;
  const loop = [...road.points]; if (loop[0].x !== loop.at(-1).x || loop[0].z !== loop.at(-1).z) loop.push(loop[0]);
  for (let i = 1; i < loop.length; i++) { const a = loop[i - 1], b = loop[i], l = Math.hypot(b.x - a.x, b.z - a.z); segments.push({ a, b, l, start: length }); length += l; }
  for (let i = 0; i < 6; i++) {
    const isPoliceCar = i === 0;
    const group = new THREE.Group(), body = new THREE.MeshStandardMaterial({ color: isPoliceCar ? 0x111820 : paints[i], metalness: 0.4, roughness: 0.3 });
    const add = (mat, x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(box, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; group.add(m); };
    add(body, 0, 0.65, 0, 1.85, 0.55, 4.3); add(glass, 0, 1.08, -0.2, 1.55, 0.6, 2.2); add(body, 0, 1.4, -0.2, 1.6, 0.09, 2.2); add(dark, 0, 0.35, -1.85, 1.8, 0.15, 0.4);
    for (const x of [-0.94, 0.94]) for (const z of [-1.3, 1.3]) { const w = new THREE.Mesh(tireGeo, dark); w.position.set(x, 0.38, z); group.add(w); }
    for (const x of [-0.64, 0.64]) { add(red, x, 0.7, -2.16, 0.4, 0.13, 0.05); add(white, x, 0.75, 2.16, 0.4, 0.13, 0.05); }
    if (isPoliceCar) {
      add(new THREE.MeshBasicMaterial({ color: 0xff0022 }), -0.22, 1.46, -0.15, 0.35, 0.08, 0.18);
      add(new THREE.MeshBasicMaterial({ color: 0x0066ff }), 0.22, 1.46, -0.15, 0.35, 0.08, 0.18);
    }
    scene.add(group); traffic.push({ group, segments, length, d: 160 + i * length / 6, speed: 10 + i % 3 * 2.5, isPoliceCar });
  }
}

function updateTraffic(dt) {
  const targetX = playerMode === 'on_foot' ? player.x : model.x;
  const targetZ = playerMode === 'on_foot' ? player.z : model.z;
  for (const t of traffic) {
    if (t.isPoliceCar && wantedStars > 0 && mode === 'driving' && !panel) {
      const toPlayerX = targetX - t.group.position.x, toPlayerZ = targetZ - t.group.position.z;
      const angle = Math.atan2(toPlayerX, toPlayerZ);
      t.group.rotation.y = angle;
      const dist = Math.hypot(toPlayerX, toPlayerZ);
      if (playerMode === 'on_foot' && dist < 26) {
        if (Math.random() < 0.025) {
          audio.gunshotPistol(); takeDamage(12 + wantedStars * 3);
          toast('VCPD: CEASE FIRE AND SURRENDER!', 1.6);
        }
      } else {
        const chaseSpeed = clamp(Math.abs(model.speed) + 4, 15, 45);
        t.group.position.x += Math.sin(angle) * chaseSpeed * dt;
        t.group.position.z += Math.cos(angle) * chaseSpeed * dt;
      }
    } else {
      t.d = (t.d + dt * t.speed) % t.length; const seg = t.segments.find(s => t.d >= s.start && t.d < s.start + s.l) || t.segments[0]; const a = (t.d - seg.start) / seg.l, heading = Math.atan2(seg.b.x - seg.a.x, seg.b.z - seg.a.z); t.group.position.set(lerp(seg.a.x, seg.b.x, a) + Math.cos(heading) * 4, 0.12, lerp(seg.a.z, seg.b.z, a) - Math.sin(heading) * 4); t.group.rotation.y = heading;
    }
    t.group.visible = Math.hypot(t.group.position.x - targetX, t.group.position.z - targetZ) < 600;

    const dx = model.x - t.group.position.x, dz = model.z - t.group.position.z, dist = Math.hypot(dx, dz);
    const heading = t.group.rotation.y;
    const localSide = dx * Math.cos(heading) - dz * Math.sin(heading), localLong = dx * Math.sin(heading) + dz * Math.cos(heading);
    if (mode === 'driving' && !panel && playerMode === 'driving' && Math.abs(localSide) < 1.95 && Math.abs(localLong) < 4.5 && dist > 0.001) {
      const sidePen = 1.95 - Math.abs(localSide), longPen = 4.5 - Math.abs(localLong);
      if (sidePen < longPen) { const push = Math.sign(localSide) || 1; model.x += Math.cos(heading) * push * sidePen; model.z -= Math.sin(heading) * push * sidePen; }
      else { const push = Math.sign(localLong) || 1; model.x += Math.sin(heading) * push * longPen; model.z += Math.cos(heading) * push * longPen; }
      model.vx *= 0.45; model.vz *= 0.45; cameraShake = Math.max(cameraShake, 0.65); input.rumble(0.6, 0.8, 220);
      if (elapsed - lastCollision > 1) {
        audio.impact(0.6); lastCollision = elapsed;
        if (t.isPoliceCar) setWantedLevel(wantedStars + 2); else if (wantedStars === 0) setWantedLevel(1);
      }
    } else if (mode === 'driving' && !panel && playerMode === 'driving' && dist < 3.8 && dist > 1.95 && Math.abs(model.speed) * 3.6 > 80 && elapsed - lastTrafficNearMiss > 2.5) {
      lastTrafficNearMiss = elapsed; audio.nearMiss(); input.rumble(0.25, 0.3, 120); addCash(150);
      $('near-miss-hud').hidden = false; clearTimeout(nearMissTimer); nearMissTimer = setTimeout(() => $('near-miss-hud').hidden = true, 2000);
    }
  }

  if (wantedStars > 0 && mode === 'driving' && !panel) {
    const nearestCopDist = Math.min(...traffic.filter(t => t.isPoliceCar).map(t => Math.hypot(targetX - t.group.position.x, targetZ - t.group.position.z)), 999);
    if (nearestCopDist > 160) {
      wantedCooldown -= dt;
      if (wantedCooldown <= 0) { setWantedLevel(0); toast('★ WANTED LEVEL CLEARED ★', 3.5); }
    } else wantedCooldown = 14;
  }
}

function updatePedestrians(dt) {
  const targetX = playerMode === 'on_foot' ? player.x : model.x;
  const targetZ = playerMode === 'on_foot' ? player.z : model.z;
  for (const ped of pedestrians) {
    if (ped.state === 'dead') {
      ped.respawnTimer += dt;
      if (ped.respawnTimer > 25) {
        ped.state = 'wandering'; ped.health = 40; ped.respawnTimer = 0; ped.group.rotation.x = 0;
        ped.x = targetX + (Math.random() - 0.5) * 120; ped.z = targetZ + (Math.random() - 0.5) * 120;
        ped.group.position.set(ped.x, world.heightAt(ped.x, ped.z), ped.z);
      }
      continue;
    }
    const distPlayer = Math.hypot(ped.x - targetX, ped.z - targetZ);
    if (distPlayer < 14 && (player.shootTimer > 0 || Math.abs(model.speed) > 15)) {
      if (ped.state !== 'fleeing') { ped.state = 'fleeing'; audio.pedScream(); }
    }
    const speed = ped.state === 'fleeing' ? ped.speed * 2.6 : ped.speed;
    if (ped.state === 'fleeing') {
      const awayX = ped.x - targetX, awayZ = ped.z - targetZ;
      ped.heading = Math.atan2(awayX, awayZ);
    } else if (Math.random() < 0.015) {
      ped.heading += (Math.random() - 0.5) * 1.2;
    }
    ped.x += Math.sin(ped.heading) * speed * dt;
    ped.z += Math.cos(ped.heading) * speed * dt;
    ped.walkPhase += dt * speed * 4;
    const gy = world.heightAt(ped.x, ped.z);
    ped.group.position.set(ped.x, gy, ped.z);
    ped.group.rotation.y = ped.heading;
    const swing = Math.sin(ped.walkPhase) * 0.5;
    ped.group.userData.leftLegPivot.rotation.x = swing;
    ped.group.userData.rightLegPivot.rotation.x = -swing;
    ped.group.userData.leftArmPivot.rotation.x = -swing;
    ped.group.userData.rightArmPivot.rotation.x = swing;

    if (playerMode === 'driving' && distPlayer < 2.6 && Math.abs(model.speed) > 6) {
      ped.state = 'dead';
      ped.group.rotation.x = Math.PI / 2;
      audio.impact(0.7); audio.pedScream();
      spawnCashPickup(ped.x, ped.z, Math.round(75 + Math.random() * 100));
      setWantedLevel(wantedStars + 1);
      toast('★ PEDESTRIAN RUN OVER: WANTED LEVEL UP! ★', 2.5);
    }
  }
}

function updateCashPickups(dt) {
  const targetX = playerMode === 'on_foot' ? player.x : model.x;
  const targetZ = playerMode === 'on_foot' ? player.z : model.z;
  for (let i = cashPickups.length - 1; i >= 0; i--) {
    const cp = cashPickups[i];
    cp.rot += dt * 3; cp.mesh.rotation.y = cp.rot; cp.life -= dt;
    const dist = Math.hypot(targetX - cp.x, targetZ - cp.z);
    if (dist < 2.8) {
      addCash(cp.amount); audio.cashPickup();
      scene.remove(cp.mesh); cp.mesh.geometry.dispose(); cp.mesh.material.dispose();
      cashPickups.splice(i, 1);
      toast(`+$${cp.amount} CASH PICKED UP!`, 1.5);
    } else if (cp.life <= 0) {
      scene.remove(cp.mesh); cp.mesh.geometry.dispose(); cp.mesh.material.dispose();
      cashPickups.splice(i, 1);
    }
  }
}

function updateOnFoot(dt, control) {
  if (isWasted) return;
  const speed = control.sprint ? 10.5 : 5.8;
  const moveZ = control.throttle - control.brake;
  const turn = control.steer;
  player.heading -= turn * dt * 2.8;
  if (Math.abs(moveZ) > 0.05) {
    player.x += Math.sin(player.heading) * moveZ * speed * dt;
    player.z += Math.cos(player.heading) * moveZ * speed * dt;
    player.walkPhase += dt * (control.sprint ? 14 : 8);
  }
  if (control.jump && player.onGround) {
    player.vy = 7.5; player.onGround = false;
  }
  player.vy -= 22 * dt;
  player.y += player.vy * dt;
  const groundY = world.heightAt(player.x, player.z);
  if (player.y <= groundY) {
    player.y = groundY; player.vy = 0; player.onGround = true;
  }
  tommy.position.set(player.x, player.y, player.z);
  tommy.rotation.y = player.heading;

  if (player.punchTimer > 0) player.punchTimer = Math.max(0, player.punchTimer - dt);
  if (player.shootTimer > 0) player.shootTimer = Math.max(0, player.shootTimer - dt);
  if (player.muzzleTimer > 0) player.muzzleTimer = Math.max(0, player.muzzleTimer - dt);

  const moving = Math.abs(moveZ) > 0.05;
  const swing = moving ? Math.sin(player.walkPhase) * 0.65 : 0;
  tommy.userData.leftLegPivot.rotation.x = swing;
  tommy.userData.rightLegPivot.rotation.x = -swing;
  if (player.punchTimer > 0) {
    tommy.userData.rightArmPivot.rotation.x = -Math.PI / 2;
    tommy.userData.leftArmPivot.rotation.x = 0;
  } else if (player.shootTimer > 0) {
    tommy.userData.rightArmPivot.rotation.x = -Math.PI / 2.2;
    tommy.userData.leftArmPivot.rotation.x = 0;
  } else {
    tommy.userData.rightArmPivot.rotation.x = swing;
    tommy.userData.leftArmPivot.rotation.x = -swing;
  }
  tommy.userData.gunMesh.visible = WEAPONS[weaponIndex].id !== 'fists';
  tommy.userData.muzzleFlash.visible = player.muzzleTimer > 0;

  if (control.fire && player.shootTimer <= 0 && player.punchTimer <= 0) {
    attack();
  }

  const distCar = Math.hypot(player.x - model.x, player.z - model.z);
  const nearTraffic = traffic.find(t => Math.hypot(player.x - t.group.position.x, player.z - t.group.position.z) < 5.2);
  if (distCar < 5.2 || nearTraffic) {
    $('action-prompt').hidden = false;
    $('action-text').textContent = nearTraffic ? (nearTraffic.isPoliceCar ? 'JACK VCPD CRUISER' : 'JACK VEHICLE') : 'ENTER VEHICLE';
  } else {
    $('action-prompt').hidden = true;
  }
}

function createEffects() {
  const skidGeo = new THREE.PlaneGeometry(0.25, 1.6); skidGeo.rotateX(-Math.PI / 2); skidMesh = new THREE.InstancedMesh(skidGeo, new THREE.MeshBasicMaterial({ color: 0x252b28, transparent: true, opacity: 0.48, depthWrite: false }), 220); skidMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); skidMesh.frustumCulled = false;
  const m = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < 220; i++) skidMesh.setMatrixAt(i, m); scene.add(skidMesh);
  dustMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xd4d8d1, transparent: true, opacity: 0.18, depthWrite: false }), 64); dustMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); dustMesh.frustumCulled = false; for (let i = 0; i < 64; i++) { dustMesh.setMatrixAt(i, m); dustData.push({ life: 0, x: 0, z: 0, y: 0, size: 0 }); } scene.add(dustMesh);
}
const effectDummy = new THREE.Object3D();
function updateEffects(dt, control) {
  const slide = mode === 'driving' && !panel && (control.handbrake || model.drift > 0.16) && Math.abs(model.speed) > 8;
  if (slide && Math.hypot(model.x - skidLast.x, model.z - skidLast.z) > 0.55) {
    for (const side of [-0.82, 0.82]) { const sx = model.x + Math.cos(model.heading) * side - Math.sin(model.heading) * 1.35, sz = model.z - Math.sin(model.heading) * side - Math.cos(model.heading) * 1.35; effectDummy.position.set(sx, world.heightAt(sx, sz) + 0.045, sz); effectDummy.rotation.set(0, model.heading, 0); effectDummy.scale.set(1, 1, 1); effectDummy.updateMatrix(); skidMesh.setMatrixAt(skidIndex++ % 220, effectDummy.matrix); }
    skidMesh.instanceMatrix.needsUpdate = true; skidLast = { x: model.x, z: model.z };
    driftDuration += dt;
    if (driftDuration > 4.5) { driftMultiplier = 4; driftTier = 'DRIFT KING'; }
    else if (driftDuration > 2.8) { driftMultiplier = 3; driftTier = 'INSANE ANGLE'; }
    else if (driftDuration > 1.2) { driftMultiplier = 2; driftTier = 'GREAT DRIFT'; }
    else { driftMultiplier = 1; driftTier = 'DRIFT'; }
    driftComboScore += Math.round(Math.abs(model.speed) * dt * 15 * driftMultiplier);
    input.rumble(0.18, 0.1, 40);
  }
  if (slide) {
    $('drift-indicator').hidden = false; $('drift-tier').textContent = driftTier; $('drift-score').textContent = driftComboScore; $('drift-mult').textContent = 'x' + driftMultiplier;
  } else if (lastSlide) {
    if (driftComboScore > 50) {
      totalDriftBanked += driftComboScore; addCash(Math.round(driftComboScore * 0.1)); audio.bankDrift(); input.rumble(0.3, 0.15, 100); toast(`+${driftComboScore} PTS BANKED! (${driftTier})`, 2.4);
    }
    driftComboScore = 0; driftDuration = 0; driftMultiplier = 1; $('drift-indicator').hidden = true;
  }
  lastSlide = slide;
  if (mode === 'driving' && !panel && (lastStatus.offroad || slide || launchControl) && Math.abs(model.speed) > 6) {
    const p = dustData[dustIndex++ % 64]; p.life = launchControl ? 1.2 : 0.85; p.x = model.x - Math.sin(model.heading) * 2 + (Math.random() - 0.5) * 1.8; p.z = model.z - Math.cos(model.heading) * 2 + (Math.random() - 0.5) * 0.6; p.y = world.heightAt(p.x, p.z) + 0.35; p.size = launchControl ? 0.55 : 0.32;
  }
  for (let i = 0; i < dustData.length; i++) { const p = dustData[i]; p.life = Math.max(0, p.life - dt); p.y += dt * 0.9; p.size += dt * 1.1; effectDummy.position.set(p.x, p.y, p.z); effectDummy.rotation.set(0, 0, 0); effectDummy.scale.setScalar(p.life > 0 ? p.size : 0); effectDummy.updateMatrix(); dustMesh.setMatrixAt(i, effectDummy.matrix); } dustMesh.instanceMatrix.needsUpdate = true;
}

function updateSpeedTraps(dt) {
  for (const [id, time] of trapCooldowns) if (time > 0) trapCooldowns.set(id, time - dt); else trapCooldowns.delete(id);
  if (mode !== 'driving' || panel || !world.speedTraps) return;
  for (const trap of world.speedTraps) {
    const dist = Math.hypot(model.x - trap.x, model.z - trap.z);
    if (dist < 15 && (!trapCooldowns.has(trap.id) || trapCooldowns.get(trap.id) <= 0) && Math.abs(model.speed) * 3.6 > 75) {
      trapCooldowns.set(trap.id, 12);
      const kmh = Math.round(Math.abs(model.speed) * 3.6);
      $('speed-flash').classList.add('flash'); setTimeout(() => $('speed-flash').classList.remove('flash'), 110);
      audio.shutter(); input.rumble(0.75, 0.85, 320); cameraShake = Math.max(cameraShake, 0.45);
      const key = 'velora-trap-' + trap.id; let best = 0; try { best = Number(localStorage.getItem(key) || 0); } catch {}
      const isNew = kmh > best; if (isNew) { try { localStorage.setItem(key, kmh); } catch {} addCash(500); }
      $('trap-name').textContent = trap.name.toUpperCase(); $('trap-speed').textContent = kmh + ' KM/H'; $('trap-record').textContent = isNew ? '★ NEW SPEED RECORD! (+$500) ★' : `RECORD: ${best} KM/H`;
      $('speed-trap-hud').hidden = false; clearTimeout(trapHudTimer); trapHudTimer = setTimeout(() => $('speed-trap-hud').hidden = true, 4200);
      if (kmh > 220 && wantedStars === 0) setWantedLevel(1);
    }
  }

  if (world.payAndSpray && mode === 'driving' && !panel) {
    const p = world.payAndSpray; const dist = Math.hypot(model.x - p.x, model.z - p.z);
    if (dist < 12 && wantedStars > 0) {
      setWantedLevel(0); audio.cashPickup();
      prefs.color = '#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0');
      car.userData.bodyMaterial.color.set(prefs.color);
      toast("PAY 'N' SPRAY: RESPRIVED · WANTED LEVEL CLEARED! $100", 4);
      addCash(-100);
    }
  }
}

function updateStunts(dt) {
  const ground = world.heightAt?.(model.x, model.z) || 0;
  const heightAbove = car.position.y - ground;
  const speed = Math.abs(model.speed);
  if (heightAbove > 1.4 && speed > 16) {
    if (!isAirborne) { isAirborne = true; airLaunchY = ground; airLaunchPos = { x: model.x, z: model.z }; peakAirHeight = 0; airTime = 0; }
    airTime += dt; peakAirHeight = Math.max(peakAirHeight, heightAbove);
  } else if (isAirborne) {
    isAirborne = false;
    const airDist = Math.hypot(model.x - airLaunchPos.x, model.z - airLaunchPos.z);
    if (airDist > 25 && airTime > 0.6) {
      const reward = Math.round(150 + airDist * 8 + peakAirHeight * 25);
      addCash(reward); audio.stuntBonus(); audio.cashPickup(); input.rumble(0.6, 0.7, 250);
      $('stunt-details').textContent = `Distance: ${Math.round(airDist)}m · Peak Height: ${Math.round(peakAirHeight)}m · Air Time: ${airTime.toFixed(1)}s`;
      $('stunt-cash').textContent = `REWARD $${reward}`;
      $('stunt-hud').hidden = false; clearTimeout(stuntTimer); stuntTimer = setTimeout(() => $('stunt-hud').hidden = true, 3800);
    }
  }
}

function updateCar(dt, control) {
  const ground = world.heightAt?.(model.x, model.z) || 0, fx = Math.sin(model.heading), fz = Math.cos(model.heading);
  const slope = -Math.atan2(world.heightAt(model.x + fx * 1.4, model.z + fz * 1.4) - world.heightAt(model.x - fx * 1.4, model.z - fz * 1.4), 2.8);
  car.position.set(model.x, ground + 0.025, model.z); car.rotation.y = model.heading; car.rotation.z = model.bodyRoll; car.rotation.x = slope + model.bodyPitch;
  for (const wheel of car.userData.wheels || []) wheel.rotation.x += model.speed * dt / 0.37;
  for (const pivot of car.userData.frontWheels || []) pivot.rotation.y = -model.steer * 0.38;
  for (const mat of car.userData.brakeMaterials || []) mat.emissiveIntensity = model.braking ? 3.6 : prefs.night ? 1.2 : 0.65;
  if (car.userData.headlights) for (const l of car.userData.headlights) l.intensity = prefs.night ? 5.5 : 0;
  if (car.userData.rearGlow) car.userData.rearGlow.intensity = model.braking ? 4.5 : prefs.night ? 1.2 : 0;
  if (car.userData.headlightMaterial) car.userData.headlightMaterial.emissiveIntensity = prefs.night ? 4.0 : 2.0;

  if (car.userData.sirenLights) {
    const sirenOn = (currentCarType === 'police' && sirenManual) || wantedStars > 0;
    const phase = Math.sin(elapsed * 16) > 0;
    car.userData.sirenLights[0].intensity = sirenOn && phase ? 12 : 0;
    car.userData.sirenLights[1].intensity = sirenOn && !phase ? 12 : 0;
  }

  if (car.userData.exhaustFlames) {
    const boosting = model.boosting;
    const shiftPop = model.shifting && model.rpm > 4400;
    const showFlames = boosting || shiftPop;
    for (const flame of car.userData.exhaustFlames) {
      flame.visible = showFlames;
      if (showFlames) {
        const s = boosting ? 1.2 + Math.random() * 0.7 : 1.1 + Math.random() * 0.5;
        flame.scale.set(1 + Math.random() * 0.3, 1 + Math.random() * 0.3, s);
      }
    }
    if (car.userData.flameMat) car.userData.flameMat.color.setHex(boosting ? 0x38bdf8 : 0xff6600);
    if (shiftPop && !lastShift) { audio.pop(0.75); input.rumble(0.35, 0.45, 90); }
    lastShift = model.shifting;
  }
}

function updateCamera(dt, control, snap = false) {
  if (playerMode === 'on_foot' && mode === 'driving') {
    const fwd = new THREE.Vector3(Math.sin(player.heading), 0, Math.cos(player.heading));
    const right = new THREE.Vector3(Math.cos(player.heading), 0, -Math.sin(player.heading));
    desiredCamera.copy(tommy.position).addScaledVector(fwd, -4.5).addScaledVector(right, -control.lookX * 3);
    desiredCamera.y = Math.max(desiredCamera.y, world.heightAt(desiredCamera.x, desiredCamera.z) + 1.2) + 2.0;
    target.copy(tommy.position).addScaledVector(fwd, 6);
    target.y += 1.4;
    camera.fov = 62;
    if (snap) { camera.position.copy(desiredCamera); smoothTarget.copy(target); } else { camera.position.lerp(desiredCamera, 1 - Math.exp(-dt * 10)); smoothTarget.lerp(target, 1 - Math.exp(-dt * 12)); }
    if (cameraShake > 0) {
      const sx = (Math.random() - 0.5) * cameraShake * 0.4, sy = (Math.random() - 0.5) * cameraShake * 0.3;
      camera.position.x += sx; camera.position.y += sy; smoothTarget.x += sx * 0.5; smoothTarget.y += sy * 0.5;
      cameraShake = Math.max(0, cameraShake - dt * 3.8);
    }
    camera.lookAt(smoothTarget);
    camera.updateProjectionMatrix();
    return;
  }

  const h = model.heading, forward = new THREE.Vector3(Math.sin(h), 0, Math.cos(h)), right = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h));
  if (mode === 'menu') {
    const orbit = Math.sin(elapsed * 0.09) * 0.14; desiredCamera.set(model.x - 8 + orbit * 8, 3.0, model.z - 10); target.set(model.x + 4, 1.1, model.z + 4.8); camera.fov = 54; car.visible = true;
  } else if (cameraMode === 1) {
    desiredCamera.copy(car.position).addScaledVector(forward, 1.12); desiredCamera.y = world.heightAt(desiredCamera.x, desiredCamera.z) + 1.24; target.copy(desiredCamera).addScaledVector(forward, 30).addScaledVector(right, control.lookX * 15); target.y = world.heightAt(target.x, target.z) + 1.14 - control.lookY * 8; camera.fov = lerp(camera.fov, 74 + Math.abs(model.speed) * 0.1 + (model.boosting ? 6 : 0), 0.1); car.visible = true;
  } else {
    const distance = cameraMode === 2 ? 15 : 8.3; desiredCamera.copy(car.position).addScaledVector(forward, -distance - Math.min(Math.abs(model.speed) * 0.024, 2.5)); desiredCamera.y += cameraMode === 2 ? 7.0 : 3.3; desiredCamera.addScaledVector(right, -control.lookX * 5);
    desiredCamera.y = Math.max(desiredCamera.y, world.heightAt(desiredCamera.x, desiredCamera.z) + 1.5);
    target.copy(car.position).addScaledVector(forward, 8 + Math.abs(model.speed) * 0.08); target.y = world.heightAt(target.x, target.z) + 1.175; camera.fov = lerp(camera.fov, 59 + Math.min(Math.abs(model.speed) * 0.17, 15) + (model.boosting ? 6 : 0), 1 - Math.exp(-dt * 3)); car.visible = true;
  }
  if (snap || cameraMode === 1) { camera.position.copy(desiredCamera); smoothTarget.copy(target); } else { camera.position.lerp(desiredCamera, 1 - Math.exp(-dt * (mode === 'menu' ? 2.5 : 6))); smoothTarget.lerp(target, 1 - Math.exp(-dt * 8)); }
  if (mode === 'driving') {
    const safe = safeCameraPosition({ x: model.x, y: car.position.y + 1.2, z: model.z }, camera.position, world);
    camera.position.set(safe.x, safe.y, safe.z);
    if (cameraShake > 0) {
      const sx = (Math.random() - 0.5) * cameraShake * 0.5, sy = (Math.random() - 0.5) * cameraShake * 0.4;
      camera.position.x += sx; camera.position.y += sy; smoothTarget.x += sx * 0.5; smoothTarget.y += sy * 0.5;
      cameraShake = Math.max(0, cameraShake - dt * 3.8);
    }
  }
  camera.lookAt(smoothTarget);
  if (mode === 'driving') camera.rotation.z += -model.steer * 0.016 * clamp(Math.abs(model.speed) / 18, 0, 1);
  camera.updateProjectionMatrix();
}

function districtName() { return nearestRoad(model.x, model.z).name || 'The open coast'; }
function updateHUD(control) {
  if (playerMode === 'on_foot') {
    const spd = Math.round(control.sprint ? 36 : 18);
    $('speed').textContent = String(spd).padStart(3, '0');
    $('gear').textContent = 'P';
    $('rpm-fill').style.width = '0%';
    $('rpm-label').textContent = 'ON FOOT';
    $('boost-fill').style.width = '100%';
    $('boost-label').textContent = control.sprint ? 'SPRINT' : 'READY';
    $('camera-label').textContent = '3RD PERSON';
    $('throttle-label').textContent = control.sprint ? 'SPRINTING' : 'ON FOOT';
    $('road-state').textContent = 'TOMMY VERCETTI';
  } else {
    const speed = Math.round(Math.abs(model.speed) * 3.6);
    $('speed').textContent = String(speed).padStart(3, '0');
    $('gear').textContent = model.gear < 0 ? 'R' : model.gear === 0 ? 'N' : String(model.gear);
    $('rpm-fill').style.width = clamp((model.rpm - 900) / 6300 * 100, 0, 100) + '%';
    $('rpm-label').textContent = Math.round(model.rpm / 100) * 100 + ' RPM' + (model.shifting ? ' · SHIFT' : '');
    $('boost-fill').style.width = model.boost * 100 + '%';
    $('boost-label').textContent = model.boosting ? 'ENGAGED' : model.boost > 0.95 ? 'READY' : Math.round(model.boost * 100) + '%';
    $('camera-label').textContent = ['CHASE CAM', 'HOOD CAM', 'WIDE CAM'][cameraMode];
    $('throttle-label').textContent = control.brake > 0.1 ? 'BRAKING' : control.throttle > 0.1 ? `THROTTLE ${Math.round(control.throttle * 100)}%` : 'VXR GT';
    $('road-state').textContent = lastStatus.offroad ? 'OFF THE BEATEN PATH' : 'ON THE ROAD';
  }
  $('distance').textContent = (sessionDistance / 1000).toFixed(1) + ' KM';
  const redline = playerMode === 'driving' && model.rpm > 6400; $('shift-alert').hidden = !redline; $('gear').style.color = redline ? '#ff3344' : 'var(--lime)';
  $('launch-badge').hidden = !launchControl;
  if (frameCount % 20 === 0) {
    const posX = playerMode === 'on_foot' ? player.x : model.x;
    const posZ = playerMode === 'on_foot' ? player.z : model.z;
    const place = world.landmarks.find(p => Math.hypot(posX - p.x, posZ - p.z) < 175);
    $('district').textContent = place?.name || districtName();
    if (mode === 'driving' && !panel && !activeRace) {
      $('objective').textContent = place ? place.description : 'M · Discover the bridge, mall, station and airport.';
      if (place && !discovered.has(place.id)) {
        discovered.add(place.id); updateDiscoveries(); try { localStorage.setItem('velora-discoveries-v2', JSON.stringify([...discovered])); } catch {}
        toast('NEW PLACE DISCOVERED · ' + place.name);
      }
    }
    drawMap($('minimap'), false); $('input-name').textContent = input.gamepadConnected ? 'CONTROLLER CONNECTED' : 'WASD READY'; $('controller-status').classList.toggle('connected', input.gamepadConnected);
    if (input.gamepadConnected !== lastPad) {
      toast(input.gamepadConnected ? 'Controller connected · RT drive · LT brake · Left stick steer' : 'Controller disconnected · Keyboard is ready');
      lastPad = input.gamepadConnected;
    }
  }
  $('speed-lines').style.opacity = playerMode === 'driving' && model.boosting ? '.8' : (Math.abs(model.speed) * 3.6 > 220 ? String((Math.abs(model.speed) * 3.6 - 220) / 200) : '0');
}

function drawMap(canvas, full) {
  const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height; ctx.fillStyle = '#102c34'; ctx.fillRect(0, 0, w, h);
  const bounds = world.bounds, padding = full ? 80 : 15;
  const scale = full ? Math.min((w - padding * 2) / (bounds.maxX - bounds.minX), (h - padding * 2) / (bounds.maxZ - bounds.minZ)) : 0.34;
  const pX = playerMode === 'on_foot' ? player.x : model.x;
  const pZ = playerMode === 'on_foot' ? player.z : model.z;
  const pH = playerMode === 'on_foot' ? player.heading : model.heading;
  const centerX = full ? (bounds.minX + bounds.maxX) / 2 : pX, centerZ = full ? (bounds.minZ + bounds.maxZ) / 2 : pZ;
  const project = (x, z) => [w / 2 + (x - centerX) * scale, h / 2 - (z - centerZ) * scale];
  ctx.fillStyle = '#263d3b'; const a = project(bounds.minX, bounds.maxZ), b = project(bounds.maxX, bounds.minZ); ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
  for (const water of world.mapWater || []) { const a = project(water.minX, water.maxZ), b = project(water.maxX, water.minZ); ctx.fillStyle = '#174853'; ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); }
  ctx.strokeStyle = '#bcc5ad'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const road of world.roads) { ctx.beginPath(); road.points.forEach((p, i) => { const [x, y] = project(p.x, p.z); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.lineWidth = Math.max(full ? 2 : 3, (road.width || 22) * scale * 0.65); ctx.globalAlpha = 0.52; ctx.stroke(); } ctx.globalAlpha = 1;
  if (world.railwayRoute) { ctx.strokeStyle = '#dfad89'; ctx.lineWidth = full ? 2 : 1.5; ctx.setLineDash([3, 4]); ctx.beginPath(); world.railwayRoute.forEach((p, i) => { const [x, y] = project(p.x, p.z); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); ctx.setLineDash([]); }
  if (full || activeRace) { ctx.strokeStyle = '#6cb9ae'; ctx.lineWidth = full ? 2 : 1.5; ctx.setLineDash([4, 5]); ctx.beginPath(); world.checkpoints.forEach((p, i) => { const [x, y] = project(p.x, p.z); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); ctx.setLineDash([]); world.checkpoints.forEach((p, i) => { const [x, y] = project(p.x, p.z); ctx.beginPath(); ctx.arc(x, y, i === activeRace?.index ? 6 : 3, 0, Math.PI * 2); ctx.fillStyle = i === activeRace?.index ? '#dbf38b' : '#63b9ae'; ctx.fill(); }); }
  for (const place of world.landmarks) { const [x, y] = project(place.x, place.z); if (x < -15 || x > w + 15 || y < -15 || y > h + 15) continue; ctx.fillStyle = discovered.has(place.id) ? '#d2ef80' : '#8fcfc6'; ctx.beginPath(); ctx.arc(x, y, full ? 5 : 3, 0, Math.PI * 2); ctx.fill(); if (full) { ctx.font = 'bold 11px Arial'; ctx.textAlign = 'center'; const label = place.id === 'bridge' ? 'SAPPHIRE BRIDGE' : place.name.toUpperCase(); ctx.lineWidth = 4; ctx.strokeStyle = '#142c30'; ctx.strokeText(label, x, y - 12); ctx.fillStyle = '#e4eddb'; ctx.fillText(label, x, y - 12); } }
  if (full && world.speedTraps) { ctx.fillStyle = '#5fe2d4'; for (const trap of world.speedTraps) { const [tx, ty] = project(trap.x, trap.z); ctx.beginPath(); ctx.arc(tx, ty, 4, 0, Math.PI * 2); ctx.fill(); ctx.font = '9px Arial'; ctx.fillText('⚡ RADAR', tx, ty - 7); } }
  if (full && world.payAndSpray) { const [px, py] = project(world.payAndSpray.x, world.payAndSpray.z); ctx.fillStyle = '#f43f5e'; ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2); ctx.fill(); ctx.fillText("★ PAY 'N' SPRAY", px, py - 9); }
  const [px, py] = project(pX, pZ); ctx.save(); ctx.translate(px, py); ctx.rotate(pH); ctx.fillStyle = playerMode === 'on_foot' ? '#38bdf8' : '#d5f078'; ctx.shadowColor = playerMode === 'on_foot' ? '#38bdf8' : '#d5f078'; ctx.shadowBlur = 10; ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 4); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill(); ctx.restore();
  ctx.fillStyle = '#b6c7bd'; ctx.font = (full ? '12' : '10') + 'px Arial'; ctx.textAlign = 'center'; ctx.fillText('N', w - 15, 19); ctx.fillStyle = '#d2eea1'; ctx.fillRect(w - 16, 25, 2, 10);
  if (full) { ctx.font = '11px Arial'; ctx.fillStyle = '#679697'; ctx.save(); ctx.translate(45, h / 2); ctx.rotate(-Math.PI / 2); ctx.fillText('T H E   A Z U R E   S E A', 0, 0); ctx.restore(); }
}

function frame(now) {
  requestAnimationFrame(frame); const frameMs = previous ? now - previous : 1000 / 60; const dt = Math.min(frameMs / 1000, 0.075); previous = now; elapsed += dt; frameCount++;
  const control = input.sample(), active = mode === 'driving' && !panel;
  if (active) {
    if (playerMode === 'on_foot') {
      updateOnFoot(dt, control);
    } else {
      if (control.horn) {
        if (currentCarType === 'police') {
          if (!lastHornPressed) { sirenManual = !sirenManual; audio.setSiren(sirenManual || wantedStars > 0); toast(sirenManual ? 'VCPD SIREN ACTIVE' : 'VCPD SIREN OFF', 1.8); }
        } else { audio.setHorn(true); }
      } else {
        if (currentCarType !== 'police') audio.setHorn(false);
      }
      lastHornPressed = !!control.horn;

      const stopped = Math.abs(model.speed) < 0.6;
      if (stopped && control.throttle > 0.75 && control.brake > 0.75) {
        launchControl = true; input.rumble(0.25, 0.15, 40); if (Math.random() < 0.08) audio.pop(0.4);
      } else if (launchControl) {
        launchControl = false; cameraShake = Math.max(cameraShake, 0.55); audio.pop(0.9); input.rumble(0.6, 0.8, 240);
      }
      accumulator += dt; while (accumulator >= 1 / 120) { const raceHold = activeRace?.countdown > 0, oldDistance = model.distance; lastStatus = model.update(1 / 120, raceHold ? neutral : control, prefs, world); sessionDistance += Math.max(0, model.distance - oldDistance); sessionTop = Math.max(sessionTop, Math.abs(model.speed) * 3.6); if (lastStatus.collision && elapsed - lastCollision > 0.6) { audio.impact(Math.min(1, Math.abs(model.speed) / 25)); lastCollision = elapsed; cameraShake = Math.min(1.2, cameraShake + 0.55); input.rumble(0.7, 0.8, 240); if (wantedStars === 0 && Math.abs(model.speed) * 3.6 > 60) setWantedLevel(1); } updateRace(1 / 120); accumulator -= 1 / 120; if (panel) { accumulator = 0; break; } }
    }
  } else accumulator = 0;

  updateCar(active && playerMode === 'driving' ? dt : 0, active && playerMode === 'driving' ? control : neutral);
  updateCamera(dt, control);
  world.update(panel ? 0 : dt, elapsed, playerMode === 'on_foot' ? tommy.position : car.position);
  if (!panel) updateTraffic(dt);
  if (!panel) updatePedestrians(dt);
  if (!panel) updateCashPickups(dt);
  if (!panel && playerMode === 'driving') updateEffects(dt, control);
  if (!panel && playerMode === 'driving') updateSpeedTraps(dt);
  if (!panel && playerMode === 'driving') updateStunts(dt);
  audio.update(dt, { speed: playerMode === 'driving' ? model.speed : 0, rpm: playerMode === 'driving' ? (launchControl ? 5400 + Math.random() * 600 : model.rpm) : 900, shifting: playerMode === 'driving' ? model.shifting : false, throttle: active && playerMode === 'driving' ? control.throttle : 0, brake: active && playerMode === 'driving' ? control.brake : 0, drift: model.drift, boost: playerMode === 'driving' ? model.boosting : false }, active && playerMode === 'driving');
  updateHUD(control);
  renderer.render(scene, camera);
  telemetry.sample(document.hidden ? 0 : frameMs, renderer, $('telemetry'), prefs.telemetry);
}

window.addEventListener('error', event => { console.error('VELORA error:', event.message); });
initialize();
