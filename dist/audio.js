// Synthesized vehicle sound. No downloads, autoplay or microphone access.
const clamp = (n, low, high) => Math.min(high, Math.max(low, Number.isFinite(n) ? n : 0));

export class EngineAudio {
  constructor() {
    this.context = null;
    this.volume = 0.35;
    this.muted = false;
    this._active = false;
    this._lastImpact = -Infinity;
    this._lastChime = -Infinity;
    this._sources = [];
    this._onVisibility = () => {
      if (document.hidden && this.context) this._target(this.engineBus.gain, 0, 0.035);
      this._applyVolume();
    };
    document.addEventListener('visibilitychange', this._onVisibility);
  }

  /** Call directly from click, pointerdown or a keyboard gesture. */
  async start() {
    // Do not silently create/resume an AudioContext from the render loop.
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
    this.effectsBus.gain.value = 0.7;
    this.effectsBus.connect(this.master);

    this.engineFilter = c.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 700;
    this.engineFilter.Q.value = 0.55;
    this.engineFilter.connect(this.engineBus);
    this.engineLevel = c.createGain();
    this.engineLevel.gain.value = 0.45;
    this.engineLevel.connect(this.engineFilter);

    // Low harmonics provide body; the quiet saw adds an engine-like texture.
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
    // Bring the boundary to zero so the short loop has no sharp discontinuity.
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

  /** speed is metres/second; throttle, brake and drift are normalized 0..1. */
  update(dt, state = {}, active = true) {
    this._active = !!active && !document.hidden;
    if (!this.context || this.context.state !== 'running') return;
    this._target(this.engineBus.gain, this._active ? 1 : 0, this._active ? 0.12 : 0.035);
    if (!this._active) return;
    const speed = clamp(Math.abs(state.speed ?? 0), 0, 120);
    const throttle = clamp(state.throttle ?? 0, 0, 1);
    const brake = clamp(state.brake ?? 0, 0, 1);
    const drift = clamp(state.drift ?? 0, 0, 1);
    const boost = state.boost ? 1 : 0;
    const isSand = state.surface === 'sand' || state.surface === 'offroad';
    const rpm=clamp(state.rpm ?? 900+speed*55,900,7200);
    const progress=(rpm-900)/6300;
    const pitch=32+rpm/60*.9+throttle*8+boost*6;
    const response = clamp(Number(dt), 0.01, 0.1) + 0.075;
    this._target(this.harmonics[0].oscillator.frequency, pitch, response);
    this._target(this.harmonics[1].oscillator.frequency, pitch * 2.008, response);
    this._target(this.harmonics[2].oscillator.frequency, pitch * 0.5, response);
    this._target(this.engineLevel.gain, (0.34 + throttle * 0.27 + Math.min(speed / 100, 0.12))*(state.shifting?.45:1), 0.065);
    this._target(this.engineFilter.frequency, 550 + throttle * 950 + progress * 500 + boost * 450, 0.1);
    this._target(this.windGain.gain, Math.pow(Math.min(speed / 85, 1), 1.65) * 0.15 + boost * 0.055, 0.22);
    this._target(this.windFilter.frequency, 420 + speed * 22 + boost * 420, 0.2);
    const surfaceNoise = (isSand ? 0.12 : 0) * Math.min(speed / 12, 1);
    const friction = Math.max(0, drift - 0.09) * Math.min(speed / 9, 1) + brake * Math.min(speed / 50, 1) * 0.16 + surfaceNoise;
    this._target(this.tireGain.gain, Math.min(friction * 0.25, 0.26), 0.055);
    this._target(this.tireFilter.frequency, isSand ? 740 + speed * 5 + drift * 220 : 950 + speed * 7 + drift * 450, 0.08);
    this._target(this.squeal.gain.gain, isSand ? 0 : Math.max(0, drift - 0.28) * Math.min(speed / 10, 1) * 0.032, 0.09);
    this._target(this.squeal.oscillator.frequency, 480 + speed * 2.3 + drift * 130, 0.11);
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

  destroy() {
    document.removeEventListener('visibilitychange', this._onVisibility);
    for (const source of this._sources) { try { source.stop(); } catch { /* already stopped */ } }
    this._sources = [];
    if (this.context && this.context.state !== 'closed') this.context.close().catch(() => {});
  }
}
