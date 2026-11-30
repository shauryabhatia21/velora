// Synthesized Vice City audio: Police Sirens, Car Horns, Flash FM Radio, V8 Growl & Sound FX.
const clamp = (n, low, high) => Math.min(high, Math.max(low, Number.isFinite(n) ? n : 0));

export const RADIO_STATIONS = [
  { id: 'off', name: 'RADIO OFF' },
  { id: 'flash', name: 'FLASH FM · 80s POP' },
  { id: 'wave', name: 'WAVE 103 · SYNTH' },
  { id: 'vrock', name: 'V-ROCK · HARD DRIVE' }
];

export class EngineAudio {
  constructor() {
    this.context = null;
    this.volume = 0.35;
    this.muted = false;
    this._active = false;
    this._lastImpact = -Infinity;
    this._lastChime = -Infinity;
    this._lastPop = -Infinity;
    this._sources = [];
    this.radioMode = 'off';
    this._radioStep = 0;
    this._radioTimer = 0;
    this._sirenActive = false;
    this._hornActive = false;
    this._sirenPhase = 0;

    this._onVisibility = () => {
      if (document.hidden && this.context) this._target(this.engineBus.gain, 0, 0.035);
      this._applyVolume();
    };
    document.addEventListener('visibilitychange', this._onVisibility);
  }

  async start() {
    if (globalThis.navigator?.userActivation && !navigator.userActivation.isActive) return false;
    const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContextClass) return false;
    try {
      if (!this.context || this.context.state === 'closed') {
        this.context = new AudioContextClass({ latencyHint: 'interactive' });
        this._build();
      }
      if (this.context.state !== 'running') await this.context.resume();
      this._applyVolume();
      return this.context.state === 'running';
    } catch {
      return false;
    }
  }

  _build() {
    const c = this.context;
    this._sources = [];
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.compressor = c.createDynamicsCompressor();
    this.compressor.threshold.value = -13;
    this.compressor.knee.value = 15;
    this.compressor.ratio.value = 5;
    this.compressor.attack.value = 0.006;
    this.compressor.release.value = 0.18;
    this.master.connect(this.compressor);
    this.compressor.connect(c.destination);

    this.engineBus = c.createGain();
    this.engineBus.gain.value = 0;
    this.engineBus.connect(this.master);

    this.effectsBus = c.createGain();
    this.effectsBus.gain.value = 0.75;
    this.effectsBus.connect(this.master);

    this.radioBus = c.createGain();
    this.radioBus.gain.value = 0.28;
    this.radioBus.connect(this.master);

    this.sirenBus = c.createGain();
    this.sirenBus.gain.value = 0;
    this.sirenBus.connect(this.master);

    this.hornBus = c.createGain();
    this.hornBus.gain.value = 0;
    this.hornBus.connect(this.master);

    // Engine filter & harmonics
    this.engineFilter = c.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 700;
    this.engineFilter.Q.value = 0.55;
    this.engineFilter.connect(this.engineBus);

    this.engineLevel = c.createGain();
    this.engineLevel.gain.value = 0.45;
    this.engineLevel.connect(this.engineFilter);

    this.harmonics = [
      this._oscillator('triangle', 47, 0.30, this.engineLevel),
      this._oscillator('sawtooth', 94, 0.09, this.engineLevel),
      this._oscillator('sine', 23.5, 0.12, this.engineLevel),
    ];

    const length = Math.floor(c.sampleRate * 2.5);
    this.noise = c.createBuffer(1, length, c.sampleRate);
    const samples = this.noise.getChannelData(0);
    let seed = 37991;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      samples[i] = ((seed >>> 0) / 4294967296) * 2 - 1;
    }
    for (let i = 0; i < 256; i++) {
      samples[i] *= i / 256;
      samples[length - i - 1] *= i / 256;
    }

    this.windFilter = c.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 800;
    this.windFilter.Q.value = 0.35;
    this.windGain = c.createGain();
    this.windGain.gain.value = 0;
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.engineBus);
    this._noiseLoop(this.windFilter, 0);

    this.tireFilter = c.createBiquadFilter();
    this.tireFilter.type = 'bandpass';
    this.tireFilter.frequency.value = 1300;
    this.tireFilter.Q.value = 0.65;
    this.tireGain = c.createGain();
    this.tireGain.gain.value = 0;
    this.tireFilter.connect(this.tireGain);
    this.tireGain.connect(this.engineBus);
    this._noiseLoop(this.tireFilter, 1.2);
    this.squeal = this._oscillator('sine', 540, 0, this.engineBus);

    // Nitro jet whoosh
    this.nitroFilter = c.createBiquadFilter();
    this.nitroFilter.type = 'bandpass';
    this.nitroFilter.frequency.value = 2200;
    this.nitroFilter.Q.value = 1.1;
    this.nitroGain = c.createGain();
    this.nitroGain.gain.value = 0;
    this.nitroFilter.connect(this.nitroGain);
    this.nitroGain.connect(this.effectsBus);
    this._noiseLoop(this.nitroFilter, 0.5);

    // Police Siren oscillators
    this.sirenOsc1 = this._oscillator('sawtooth', 720, 0.4, this.sirenBus);
    this.sirenOsc2 = this._oscillator('triangle', 725, 0.3, this.sirenBus);

    // Dual horn oscillators
    this.hornOsc1 = this._oscillator('sawtooth', 440, 0.35, this.hornBus);
    this.hornOsc2 = this._oscillator('triangle', 554.37, 0.32, this.hornBus);

    this._applyVolume();
  }

  _oscillator(type, frequency, level, destination) {
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.value = level;
    oscillator.connect(gain);
    gain.connect(destination);
    oscillator.start();
    this._sources.push(oscillator);
    return { oscillator, gain };
  }

  _noiseLoop(destination, offset) {
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    source.connect(destination);
    source.start(0, offset);
    this._sources.push(source);
  }

  _target(param, value, time = 0.07) {
    if (!this.context || !Number.isFinite(value)) return;
    const now = this.context.currentTime;
    param.cancelScheduledValues(now);
    param.setTargetAtTime(value, now, Math.max(0.008, time));
  }

  _applyVolume() {
    if (this.master) this._target(this.master.gain, this.muted || document.hidden ? 0 : this.volume, 0.045);
  }

  setVolume(value) {
    this.volume = clamp(Number(value), 0, 1);
    this._applyVolume();
  }

  setMuted(muted) {
    this.muted = !!muted;
    this._applyVolume();
  }

  toggleRadio() {
    const modes = RADIO_STATIONS.map(s => s.id);
    const idx = modes.indexOf(this.radioMode);
    this.radioMode = modes[(idx + 1) % modes.length];
    this._radioStaticBurst();
    return this.radioMode;
  }

  getRadioStationName() {
    return (RADIO_STATIONS.find(s => s.id === this.radioMode) || RADIO_STATIONS[0]).name;
  }

  setSiren(active) {
    this._sirenActive = !!active;
  }

  setHorn(active) {
    this._hornActive = !!active;
  }

  update(dt, state = {}, active = true) {
    this._active = !!active && !document.hidden;
    if (!this.context || this.context.state !== 'running') return;
    this._target(this.engineBus.gain, this._active ? 1 : 0, this._active ? 0.12 : 0.035);
    if (!this._active) return;
    const speed = clamp(Math.abs(state.speed ?? 0), 0, 120);
    const throttle = clamp(state.throttle ?? 0, 0, 1);
    const brake = clamp(state.brake ?? 0, 0, 1);
    const drift = clamp(state.drift ?? 0, 1);
    const boost = state.boost ? 1 : 0;
    const rpm = clamp(state.rpm ?? 900 + speed * 55, 900, 7200);
    const progress = (rpm - 900) / 6300;
    const pitch = 32 + rpm / 60 * 0.9 + throttle * 8 + boost * 7;
    const response = clamp(Number(dt), 0.01, 0.1) + 0.075;
    this._target(this.harmonics[0].oscillator.frequency, pitch, response);
    this._target(this.harmonics[1].oscillator.frequency, pitch * 2.008, response);
    this._target(this.harmonics[2].oscillator.frequency, pitch * 0.5, response);
    this._target(this.engineLevel.gain, (0.34 + throttle * 0.27 + Math.min(speed / 100, 0.12)) * (state.shifting ? 0.45 : 1), 0.065);
    this._target(this.engineFilter.frequency, 550 + throttle * 950 + progress * 500 + boost * 450, 0.1);
    this._target(this.windGain.gain, Math.pow(Math.min(speed / 85, 1), 1.65) * 0.15 + boost * 0.035, 0.22);
    this._target(this.windFilter.frequency, 420 + speed * 22, 0.2);
    const friction = Math.max(0, drift - 0.09) * Math.min(speed / 9, 1) + brake * Math.min(speed / 50, 1) * 0.16;
    this._target(this.tireGain.gain, Math.min(friction * 0.28, 0.26), 0.055);
    this._target(this.tireFilter.frequency, 950 + speed * 7 + drift * 450, 0.08);
    this._target(this.squeal.gain.gain, Math.max(0, drift - 0.25) * Math.min(speed / 10, 1) * 0.038, 0.09);
    this._target(this.squeal.oscillator.frequency, 480 + speed * 2.4 + drift * 150, 0.11);
    if (this.nitroGain) {
      this._target(this.nitroGain.gain, boost ? 0.18 : 0, 0.08);
      this._target(this.nitroFilter.frequency, 1800 + speed * 12, 0.1);
    }

    // Police Siren modulation (wailing 650Hz - 1050Hz)
    if (this.sirenBus) {
      this._target(this.sirenBus.gain, this._sirenActive ? 0.42 : 0, 0.08);
      if (this._sirenActive) {
        this._sirenPhase += dt * 2.6;
        const sirenFreq = 780 + Math.sin(this._sirenPhase) * 220;
        this._target(this.sirenOsc1.oscillator.frequency, sirenFreq, 0.04);
        this._target(this.sirenOsc2.oscillator.frequency, sirenFreq + 6, 0.04);
      }
    }

    // Car Horn
    if (this.hornBus) {
      this._target(this.hornBus.gain, this._hornActive ? 0.48 : 0, 0.03);
    }

    this._updateRadio(dt);
  }

  _radioStaticBurst() {
    if (!this.context || this.muted) return;
    const c = this.context, now = c.currentTime;
    const staticSrc = c.createBufferSource();
    staticSrc.buffer = this.noise;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = 2400; filter.Q.value = 1.2;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    staticSrc.connect(filter); filter.connect(gain); gain.connect(this.master);
    staticSrc.start(now); staticSrc.stop(now + 0.15);
  }

  _updateRadio(dt) {
    if (this.radioMode === 'off' || !this.context || this.muted || document.hidden) return;
    this._radioTimer += dt;
    const interval = this.radioMode === 'vrock' ? 0.12 : this.radioMode === 'wave' ? 0.14 : 0.165;
    if (this._radioTimer >= interval) {
      this._radioTimer -= interval;
      this._radioStep = (this._radioStep + 1) % 16;
      this._playRadioStep(this._radioStep);
    }
  }

  _playRadioStep(step) {
    const c = this.context, now = c.currentTime;
    // Station specific synthesizer patterns
    let note = 0;
    if (this.radioMode === 'flash') {
      // Funky upbeat Michael Jackson / synthpop style bass
      const pattern = [110, 0, 110, 130.81, 146.83, 0, 130.81, 110, 164.81, 0, 146.83, 130.81, 110, 110, 123.47, 98];
      note = pattern[step % pattern.length];
    } else if (this.radioMode === 'wave') {
      // New Order / Depeche Mode darkwave bass
      const pattern = [65.41, 65.41, 82.41, 65.41, 87.31, 87.31, 98, 87.31, 65.41, 65.41, 110, 98, 87.31, 65.41, 73.42, 65.41];
      note = pattern[step % pattern.length];
    } else if (this.radioMode === 'vrock') {
      // Heavy 80s Rock guitar power riff simulation
      const pattern = [73.42, 73.42, 110, 73.42, 98, 73.42, 87.31, 73.42, 73.42, 73.42, 123.47, 110, 98, 87.31, 73.42, 82.41];
      note = pattern[step % pattern.length];
    }

    if (note > 0) {
      const osc = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
      osc.type = this.radioMode === 'vrock' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(note, now);
      f.type = 'lowpass';
      f.frequency.setValueAtTime(this.radioMode === 'vrock' ? 850 : 500, now);
      f.frequency.exponentialRampToValueAtTime(140, now + 0.12);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.09, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
      osc.connect(f); f.connect(g); g.connect(this.radioBus);
      osc.start(now); osc.stop(now + 0.16);
      osc.onended = () => { osc.disconnect(); f.disconnect(); g.disconnect(); };
    }

    // Snare / Hi-hat on steps
    if (step === 4 || step === 12) {
      const snare = c.createBufferSource();
      snare.buffer = this.noise;
      const f = c.createBiquadFilter();
      f.type = 'highpass'; f.frequency.value = 1800;
      const g = c.createGain();
      g.gain.setValueAtTime(0.045, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
      snare.connect(f); f.connect(g); g.connect(this.radioBus);
      snare.start(now); snare.stop(now + 0.09);
      snare.onended = () => { snare.disconnect(); f.disconnect(); g.disconnect(); };
    }
  }

  pop(strength = 0.5) {
    if (!this.context || this.context.state !== 'running' || !this._active || this.muted || document.hidden) return;
    const c = this.context, t = c.currentTime;
    if (t - this._lastPop < 0.07) return;
    this._lastPop = t;
    const amount = clamp(Number(strength), 0.1, 1);
    const noise = c.createBufferSource();
    noise.buffer = this.noise;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 650 + Math.random() * 500;
    filter.Q.value = 3.5;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.05 + amount * 0.22, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08 + Math.random() * 0.04);
    noise.connect(filter); filter.connect(gain); gain.connect(this.effectsBus);
    noise.start(t); noise.stop(t + 0.14);
    noise.onended = () => { noise.disconnect(); filter.disconnect(); gain.disconnect(); };
  }

  copChatter() {
    if (!this.context || this.context.state !== 'running' || this.muted || document.hidden) return;
    const c = this.context, now = c.currentTime;
    // Police radio squelch + chirp
    this._tone(1320, now, 0.03, 0.12, 880);
    this._tone(880, now + 0.04, 0.04, 0.15, 440);
  }

  cashPickup() {
    if (!this.context || this.context.state !== 'running' || this.muted || document.hidden) return;
    const c = this.context, now = c.currentTime;
    this._tone(987.77, now, 0.08, 0.22, 1318.51);
    this._tone(1318.51, now + 0.07, 0.16, 0.28);
  }

  stuntBonus() {
    if (!this.context || this.context.state !== 'running' || this.muted || document.hidden) return;
    const now = this.context.currentTime;
    // Vice City iconic stunt triumphant chords
    [523.25, 659.25, 783.99, 1046.5].forEach((note, i) => this._tone(note, now + i * 0.08, 0.28, 0.22));
  }

  shutter() {
    if (!this.context || this.context.state !== 'running' || this.muted || document.hidden) return;
    const c = this.context, now = c.currentTime;
    this._tone(1760, now, 0.04, 0.18, 2200);
    this._tone(880, now + 0.05, 0.08, 0.22, 440);
  }

  nearMiss() {
    if (!this.context || this.context.state !== 'running' || this.muted || document.hidden) return;
    const c = this.context, now = c.currentTime;
    this._tone(680, now, 0.15, 0.22, 240);
  }

  bankDrift() {
    if (!this.context || this.context.state !== 'running' || this.muted || document.hidden) return;
    const now = this.context.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((note, i) => this._tone(note, now + i * 0.07, 0.22, 0.14));
  }

  impact(strength = 0.5) {
    if (!this.context || this.context.state !== 'running' || !this._active || this.muted || document.hidden) return;
    const c = this.context;
    const t = c.currentTime;
    if (t - this._lastImpact < 0.16) return;
    this._lastImpact = t;
    const amount = clamp(Number(strength), 0, 1);
    if (amount <= 0) return;
    const noise = c.createBufferSource();
    noise.buffer = this.noise;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 300 + amount * 1100;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.06 + amount * 0.32, t + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.effectsBus);
    noise.start(t);
    noise.stop(t + 0.25);
    noise.onended = () => { noise.disconnect(); filter.disconnect(); gain.disconnect(); };
    this._tone(80 + amount * 25, t, 0.16, 0.07 + amount * 0.08, 36);
  }

  chime(success = true) {
    if (!this.context || this.context.state !== 'running' || this.muted || document.hidden) return;
    const now = this.context.currentTime;
    if (now - this._lastChime < 0.25) return;
    this._lastChime = now;
    const notes = success ? [523.25, 659.25, 783.99] : [329.63, 246.94];
    notes.forEach((note, i) => this._tone(note, now + i * 0.105, success ? 0.34 : 0.25, success ? 0.10 : 0.07));
  }

  _tone(frequency, time, duration, level, endFrequency) {
    const c = this.context;
    const oscillator = c.createOscillator();
    const gain = c.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(frequency, time);
    if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, time + duration);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    oscillator.connect(gain);
    gain.connect(this.effectsBus);
    oscillator.start(time);
    oscillator.stop(time + duration + 0.02);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  }

  gunshotPistol() {
    if (!this.context || this.context.state !== 'running' || this.muted || document.hidden) return;
    const c = this.context, t = c.currentTime;
    // Sharp explosive noise burst
    const noise = c.createBufferSource();
    noise.buffer = this.noise;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400;
    filter.Q.value = 2.2;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.48, t + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    noise.connect(filter); filter.connect(gain); gain.connect(this.effectsBus);
    noise.start(t); noise.stop(t + 0.14);
    noise.onended = () => { noise.disconnect(); filter.disconnect(); gain.disconnect(); };
    // Punchy low transient pop
    this._tone(220, t, 0.11, 0.35, 45);
  }

  gunshotSMG() {
    if (!this.context || this.context.state !== 'running' || this.muted || document.hidden) return;
    const c = this.context, t = c.currentTime;
    const noise = c.createBufferSource();
    noise.buffer = this.noise;
    const filter = c.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1800;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.42, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    noise.connect(filter); filter.connect(gain); gain.connect(this.effectsBus);
    noise.start(t); noise.stop(t + 0.09);
    noise.onended = () => { noise.disconnect(); filter.disconnect(); gain.disconnect(); };
    this._tone(280, t, 0.07, 0.28, 60);
  }

  punchSound() {
    if (!this.context || this.context.state !== 'running' || this.muted || document.hidden) return;
    const c = this.context, t = c.currentTime;
    const noise = c.createBufferSource();
    noise.buffer = this.noise;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 450;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.38, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    noise.connect(filter); filter.connect(gain); gain.connect(this.effectsBus);
    noise.start(t); noise.stop(t + 0.16);
    noise.onended = () => { noise.disconnect(); filter.disconnect(); gain.disconnect(); };
    this._tone(130, t, 0.12, 0.25, 38);
  }

  carDoor() {
    if (!this.context || this.context.state !== 'running' || this.muted || document.hidden) return;
    const c = this.context, t = c.currentTime;
    // Latch click followed by heavy door thunk
    this._tone(1200, t, 0.025, 0.18, 600);
    this._tone(95, t + 0.06, 0.14, 0.32, 35);
  }

  pedScream() {
    if (!this.context || this.context.state !== 'running' || this.muted || document.hidden) return;
    const c = this.context, t = c.currentTime;
    // Downward vocal pitch squeal
    this._tone(750 + Math.random() * 200, t, 0.32, 0.22, 280);
  }

  wastedSound() {
    if (!this.context || this.context.state !== 'running' || this.muted || document.hidden) return;
    const c = this.context, t = c.currentTime;
    // Heavy ominous GTA Vice City wasted drop
    this._tone(110, t, 0.8, 0.45, 30);
    this._tone(73.4, t + 0.15, 1.2, 0.38, 28);
  }

  destroy() {
    document.removeEventListener('visibilitychange', this._onVisibility);
    for (const source of this._sources) { try { source.stop(); } catch { /* already stopped */ } }
    this._sources = [];
    if (this.context && this.context.state !== 'closed') this.context.close().catch(() => {});
  }
}
