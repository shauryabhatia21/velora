/** Keyboard, touch and standard-layout Gamepad API input for VELORA. */
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(value) ? value : 0));
const neutral = () => ({ throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false, horn: false, lookX: 0, lookY: 0, fire: false, sprint: false, jump: false });
const ACTION_KEYS = Object.freeze({ Escape: 'pause', KeyC: 'camera', KeyR: 'reset', KeyM: 'map', KeyF: 'enterExit', Enter: 'start', KeyG: 'garage', KeyQ: 'prevWeapon', KeyE: 'nextWeapon' });
const DRIVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyH', 'ControlLeft', 'ControlRight']);
const PAD_ACTIONS = Object.freeze({ camera: 3, reset: 2, pause: 9, map: 8 });
const ACTIONS = new Set(['pause', 'camera', 'reset', 'map', 'fullscreen', 'start', 'garage', 'horn', 'enterExit', 'prevWeapon', 'nextWeapon']);
const editable = target => !!target && (['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName) || target.isContentEditable || !!target.closest?.('[contenteditable="true"]'));
const interactive = target => editable(target) || !!target?.closest?.('button,a,[role="button"],[role="slider"]');

function buttonValue(pad, index) {
  const button = pad?.buttons?.[index];
  if (typeof button === 'number') return clamp(button, 0, 1);
  return clamp(button?.value ?? (button?.pressed ? 1 : 0), 0, 1);
}

/** Rescale the surviving range so a full stick always remains a full input. */
export function applyDeadzone(value, deadzone = 0.12) {
  const v = clamp(value, -1, 1);
  const zone = clamp(deadzone, 0, 0.95);
  return Math.abs(v) <= zone ? 0 : Math.sign(v) * (Math.abs(v) - zone) / (1 - zone);
}

/** Pure standard-layout mapping; analog triggers preserve their full precision. */
export function mapGamepad(pad, deadzone = 0.12) {
  const state = neutral();
  const actions = { camera: false, reset: false, pause: false, map: false };
  if (!pad || pad.connected === false) return { ...state, actions };
  state.throttle = buttonValue(pad, 7);
  state.brake = buttonValue(pad, 6);
  state.steer = applyDeadzone(pad.axes?.[0] ?? 0, deadzone);
  // D-pad is a useful accessible alternative to the left stick.
  const dpad = Number(buttonValue(pad, 15) > 0.5) - Number(buttonValue(pad, 14) > 0.5);
  if (dpad) state.steer = dpad;
  state.lookX = applyDeadzone(pad.axes?.[2] ?? 0, deadzone);
  state.lookY = applyDeadzone(pad.axes?.[3] ?? 0, deadzone);
  state.handbrake = buttonValue(pad, 0) > 0.5;
  state.boost = buttonValue(pad, 1) > 0.5;
  for (const [action, index] of Object.entries(PAD_ACTIONS)) actions[action] = buttonValue(pad, index) > 0.5;
  return { ...state, actions };
}

export class InputController {
  constructor(onAction = () => {}) {
    this.onAction = onAction;
    this.deadzone = 0.12;
    this.gamepadName = '';
    this.gamepadConnected = false;
    this.gamepadMapping = '';
    this._keys = new Set();
    this._touch = neutral();
    this._touchActions = {};
    this._padActions = {};
    this._padToken = '';
    this._padIndex = -1;
    this._suspended = false;
    this._neutralRequired = false;
    this._destroyed = false;

    this._keydown = event => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || editable(event.target)) return;
      const action = ACTION_KEYS[event.code];
      // A focused button keeps its native Enter/Space behavior.
      if (interactive(event.target) && (event.code === 'Enter' || event.code === 'Space')) return;
      if (!DRIVE_KEYS.has(event.code) && !action) return;
      if (!interactive(event.target)) event.preventDefault();
      if (this._keys.has(event.code) || event.repeat) return;
      this._keys.add(event.code);
      if (action) this.onAction(action);
    };
    this._keyup = event => { this._keys.delete(event.code); };
    this._blur = () => { this._suspended = true; this.clear(); };
    this._focus = () => { this._suspended = false; this.clear(); };
    this._visibility = () => { this.clear(); };
    this._focusin = event => { if (editable(event.target)) this.clear(); };
    this._connect = () => { this._pollGamepad(); };
    this._disconnect = event => {
      if (event.gamepad.index === this._padIndex) {
        this.gamepadName = '';
        this.gamepadConnected = false;
        this.gamepadMapping = '';
        this._padToken = '';
        this._padIndex = -1;
        this._padActions = {};
      }
    };
    window.addEventListener('keydown', this._keydown);
    window.addEventListener('keyup', this._keyup);
    window.addEventListener('blur', this._blur);
    window.addEventListener('focus', this._focus);
    window.addEventListener('gamepadconnected', this._connect);
    window.addEventListener('gamepaddisconnected', this._disconnect);
    document.addEventListener('visibilitychange', this._visibility);
    document.addEventListener('focusin', this._focusin);
  }

  _pollGamepad() {
    let pads = [];
    // Some embedded or insecure pages deny the API; keyboard remains functional.
    try { pads = Array.from(navigator.getGamepads?.() ?? []); } catch { /* policy denial */ }
    let pad = pads.find(candidate => candidate?.connected && candidate.index === this._padIndex);
    if (!pad) pad = pads.find(candidate => candidate?.connected);
    this.gamepadConnected = !!pad;
    this.gamepadName = pad?.id || '';
    this.gamepadMapping = pad?.mapping || '';
    this._padIndex = pad?.index ?? -1;
    const token = pad ? `${pad.index}:${pad.id}` : '';
    if (token !== this._padToken) this._padActions = {};
    this._padToken = token;
    return pad;
  }

  sample() {
    if (this._destroyed) return neutral();
    const pad = mapGamepad(this._pollGamepad(), this.deadzone);
    if (this._suspended || document.hidden) {
      this._padActions = pad.actions;
      return neutral();
    }
    if (this._neutralRequired) {
      const held = pad.throttle > 0.05 || pad.brake > 0.05 || pad.steer !== 0 || pad.handbrake || pad.boost || Object.values(pad.actions).some(Boolean);
      this._padActions = pad.actions;
      if (held) return neutral();
      this._neutralRequired = false;
    }
    // Update all edges before invoking callbacks; callbacks may clear input.
    const edges = Object.keys(pad.actions).filter(action => pad.actions[action] && !this._padActions[action]);
    this._padActions = pad.actions;
    for (const action of edges) this.onAction(action);
    if (this._neutralRequired) return neutral();
    const keys = editable(document.activeElement) ? new Set() : this._keys;
    const held = (...codes) => codes.some(code => keys.has(code));
    const keyboardSteer = Number(held('KeyD', 'ArrowRight')) - Number(held('KeyA', 'ArrowLeft'));
    const touch = this._touch;
    const strongest = (...values) => values.reduce((a, b) => Math.abs(b) > Math.abs(a) ? b : a, 0);
    return {
      throttle: Math.max(Number(held('KeyW', 'ArrowUp')), pad.throttle, touch.throttle),
      brake: Math.max(Number(held('KeyS', 'ArrowDown')), pad.brake, touch.brake),
      steer: strongest(keyboardSteer, pad.steer, touch.steer),
      handbrake: held('Space') || pad.handbrake || touch.handbrake,
      boost: held('ShiftLeft', 'ShiftRight') || pad.boost || touch.boost,
      horn: held('KeyH'),
      fire: held('ControlLeft', 'ControlRight'),
      sprint: held('ShiftLeft', 'ShiftRight') || pad.boost || touch.boost,
      jump: held('Space') || pad.handbrake || touch.handbrake,
      lookX: strongest(pad.lookX, touch.lookX),
      lookY: strongest(pad.lookY, touch.lookY),
    };
  }

  /** Names: throttle, brake, steer, handbrake, boost, lookX, lookY or action. */
  setTouch(name, value) {
    if (this._destroyed) return;
    if (ACTIONS.has(name)) {
      const active = !!value;
      const edge = active && !this._touchActions[name];
      this._touchActions[name] = active;
      if (edge) this.onAction(name);
    } else if (name === 'handbrake' || name === 'boost') {
      this._touch[name] = !!value;
    } else if (Object.hasOwn(this._touch, name)) {
      this._touch[name] = clamp(Number(value), name === 'throttle' || name === 'brake' ? 0 : -1, 1);
    }
  }

  rumble(weak = 0.3, strong = 0.4, duration = 120) {
    if (this._destroyed || this._suspended || document.hidden) return;
    try {
      const pad = this._pollGamepad();
      if (pad?.vibrationActuator?.playEffect) {
        pad.vibrationActuator.playEffect('dual-rumble', {
          startDelay: 0,
          duration: clamp(duration, 10, 600),
          weakMagnitude: clamp(weak, 0, 1),
          strongMagnitude: clamp(strong, 0, 1),
        }).catch(() => {});
      }
    } catch {}
    try {
      if (matchMedia('(pointer:coarse)').matches && navigator.vibrate) {
        navigator.vibrate(Math.min(duration, 100));
      }
    } catch {}
  }

  clear() {
    this._keys.clear();
    this._touch = neutral();
    this._touchActions = {};
    // A held trigger must be released after focus returns or a menu opens.
    this._neutralRequired = true;
  }

  destroy() {
    this.clear();
    this._destroyed = true;
    window.removeEventListener('keydown', this._keydown);
    window.removeEventListener('keyup', this._keyup);
    window.removeEventListener('blur', this._blur);
    window.removeEventListener('focus', this._focus);
    window.removeEventListener('gamepadconnected', this._connect);
    window.removeEventListener('gamepaddisconnected', this._disconnect);
    document.removeEventListener('visibilitychange', this._visibility);
    document.removeEventListener('focusin', this._focusin);
  }
}
