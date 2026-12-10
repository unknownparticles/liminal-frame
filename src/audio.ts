/** Tiny procedural sound engine — all sounds are synthesised, no assets. */
export class AudioEngine {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private ambientStarted = false;
  private creakTimer = 0;
  private volume = 0.62;

  /** 章节配乐：public/music/{chapterId}.mp3。 */
  private musicId: string | null = null;
  private music: { source: AudioBufferSourceNode; gain: GainNode } | null = null;

  init() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 22;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.25;
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);
    this.noise = this.makeNoise(2.0);
    if (this.musicId) void this.applyMusic(this.musicId);
  }

  /**
   * 切换章节配乐。约定路径 `public/music/{id}.mp3`。
   * 文件缺失时静默降级（不影响游戏）。
   */
  setMusic(id: string | null) {
    if (id === this.musicId) return;
    this.musicId = id;
    if (!this.ctx || !this.master) return;
    void this.applyMusic(id);
  }

  private async applyMusic(id: string | null) {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;

    // fade out whatever is playing
    const old = this.music;
    this.music = null;
    if (old) {
      const g = old.gain;
      g.gain.cancelScheduledValues(ctx.currentTime);
      g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
      g.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 1.2);
      window.setTimeout(() => {
        try {
          old.source.stop();
        } catch {
          // already stopped
        }
        old.source.disconnect();
        g.disconnect();
      }, 1400);
    }

    if (!id) return;
    let buffer: AudioBuffer | null = null;
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}music/${id}.mp3`);
      if (response.ok) buffer = await ctx.decodeAudioData(await response.arrayBuffer());
    } catch {
      // 缺失的配乐文件静默降级。
    }
    // 加载期间可能已经切换到别的章节了。
    if (!buffer || this.musicId !== id || !this.ctx || !this.master) return;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(this.master);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    source.start();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.32, ctx.currentTime + 1.6);
    this.music = { source, gain };
  }

  private makeNoise(seconds: number) {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  private tone(
    freq: number,
    type: OscillatorType,
    dur: number,
    gain: number,
    opts: { delay?: number; slide?: number; filter?: number; q?: number; pan?: number } = {},
  ) {
    if (!this.ctx || !this.master) return;
    const t0 = this.now() + (opts.delay ?? 0);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (opts.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node: AudioNode = osc;
    if (opts.filter) {
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = opts.filter;
      f.Q.value = opts.q ?? 0.7;
      node.connect(f);
      node = f;
    }
    if (opts.pan !== undefined && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = opts.pan;
      node.connect(p);
      node = p;
    }
    node.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  private noiseBurst(
    dur: number,
    gain: number,
    opts: { delay?: number; type?: BiquadFilterType; freq?: number; q?: number; slide?: number; pan?: number } = {},
  ) {
    if (!this.ctx || !this.master || !this.noise) return;
    const t0 = this.now() + (opts.delay ?? 0);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = opts.type ?? 'bandpass';
    f.frequency.setValueAtTime(opts.freq ?? 1200, t0);
    if (opts.slide) f.frequency.exponentialRampToValueAtTime(Math.max(40, opts.slide), t0 + dur);
    f.Q.value = opts.q ?? 1.1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node: AudioNode = src;
    src.connect(f);
    node = f;
    if (opts.pan !== undefined && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = opts.pan;
      node.connect(p);
      node = p;
    }
    node.connect(g);
    g.connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  startAmbient() {
    if (!this.ctx || !this.master || this.ambientStarted) return;
    this.ambientStarted = true;
    const ctx = this.ctx;
    const bus = ctx.createGain();
    bus.gain.value = 0.0001;
    bus.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 3.5);
    bus.connect(this.master);

    // room tone
    if (this.noise) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 240;
      lp.Q.value = 0.4;
      const g = ctx.createGain();
      g.gain.value = 0.055;
      src.connect(lp).connect(g).connect(bus);
      src.start();

      // air / hiss layer
      const src2 = ctx.createBufferSource();
      src2.buffer = this.noise;
      src2.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2600;
      bp.Q.value = 0.35;
      const g2 = ctx.createGain();
      g2.gain.value = 0.012;
      src2.connect(bp).connect(g2).connect(bus);
      src2.start();
    }

    // low electrical drone
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.035;
    droneGain.connect(bus);
    for (const [f, det] of [
      [46, 0],
      [46.4, 0.4],
      [92, -0.5],
      [138.2, 0.7],
    ]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.detune.value = det * 12;
      const g = ctx.createGain();
      g.gain.value = f > 100 ? 0.22 : 0.7;
      o.connect(g).connect(droneGain);
      o.start();
    }

    // slow filter breathing
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.045;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.012;
    lfo.connect(lfoGain);
    if (this.master) lfoGain.connect(this.master.gain);
    lfo.start();

    // occasional distant hotel noises
    const schedule = () => {
      this.creakTimer = window.setTimeout(() => {
        if (this.ctx && this.ctx.state === 'running') {
          const r = Math.random();
          if (r < 0.4) {
            this.tone(60 + Math.random() * 40, 'sine', 0.55, 0.05, { slide: 40, filter: 300 });
          } else if (r < 0.7) {
            this.noiseBurst(0.45, 0.03, { freq: 300, q: 0.8, slide: 110 });
          } else {
            this.tone(220 + Math.random() * 100, 'sine', 1.2, 0.012, { slide: 190, pan: Math.random() * 2 - 1 });
          }
        }
        schedule();
      }, 9000 + Math.random() * 16000);
    };
    schedule();
  }

  setMuted(m: boolean) {
    if (this.master && this.ctx) {
      this.master.gain.cancelScheduledValues(this.now());
      this.master.gain.linearRampToValueAtTime(m ? 0.0001 : this.volume, this.now() + 0.25);
    }
  }

  footstep(hard = false) {
    if (!this.ctx) return;
    const f = 220 + Math.random() * 90;
    this.noiseBurst(0.09, hard ? 0.16 : 0.09, { type: 'lowpass', freq: f, q: 0.8 });
    this.tone(70, 'sine', 0.08, hard ? 0.09 : 0.045, { slide: 45, filter: 220 });
  }

  shutter() {
    if (!this.ctx) return;
    this.noiseBurst(0.02, 0.24, { freq: 3200, q: 0.8 });
    this.noiseBurst(0.035, 0.2, { delay: 0.045, freq: 1600, q: 1.2 });
    this.noiseBurst(0.02, 0.1, { delay: 0.11, freq: 2600, q: 1.6 });
    this.tone(3200, 'sine', 0.18, 0.018, { slide: 4800, delay: 0.02 });
    this.tone(65, 'sine', 0.13, 0.16, { slide: 40, delay: 0.03 });
  }

  print() {
    if (!this.ctx) return;
    for (let i = 0; i < 7; i++) {
      this.noiseBurst(0.07, 0.045, { delay: i * 0.13, freq: 900 + i * 120, q: 2.2 });
      this.tone(160 + i * 12, 'sawtooth', 0.13, 0.012, { delay: i * 0.13, filter: 600 });
    }
    this.noiseBurst(0.9, 0.025, { delay: 0.1, type: 'highpass', freq: 2400 });
  }

  develop() {
    this.tone(523.25, 'sine', 2.4, 0.012, { filter: 1200 });
    this.tone(783.99, 'sine', 2.2, 0.008, { delay: 0.4, filter: 1600 });
  }

  pickup() {
    this.noiseBurst(0.06, 0.08, { freq: 1400 });
    this.tone(620, 'sine', 0.18, 0.05, { slide: 820 });
    this.tone(930, 'sine', 0.28, 0.025, { delay: 0.08, slide: 1040 });
  }

  door() {
    this.noiseBurst(0.9, 0.055, { freq: 500, q: 2.4, slide: 120 });
    this.tone(90, 'sawtooth', 0.9, 0.02, { slide: 55, filter: 320 });
    this.noiseBurst(0.08, 0.16, { delay: 0.75, freq: 400, q: 1.4 });
    this.tone(120, 'sine', 0.16, 0.08, { delay: 0.76, slide: 60 });
  }

  portal() {
    if (!this.ctx) return;
    // reverse riser
    this.noiseBurst(1.7, 0.12, { freq: 180, q: 1.6, slide: 4000 });
    this.tone(120, 'sawtooth', 1.7, 0.035, { slide: 1400, filter: 900 });
    // impact
    this.tone(52, 'sine', 2.2, 0.32, { delay: 1.55, slide: 30 });
    this.tone(104, 'sine', 1.6, 0.09, { delay: 1.56, slide: 58 });
    this.noiseBurst(1.4, 0.16, { delay: 1.55, freq: 600, q: 0.7, slide: 120 });
    // shimmer chord
    for (const [i, f] of [523.25, 659.25, 783.99, 1046.5].entries()) {
      this.tone(f, 'sine', 2.6, 0.018, { delay: 1.7 + i * 0.06, filter: 2200 });
    }
  }

  /** 照片贴上墙、墙纸一条条剥落的声音（比 portal() 的冲击早约 1 秒）。 */
  peel() {
    if (!this.ctx) return;
    // 照片拍在墙上
    this.noiseBurst(0.09, 0.14, { delay: 0.55, freq: 1800, q: 1.2 });
    this.tone(140, 'sine', 0.12, 0.06, { delay: 0.55, slide: 90, filter: 300 });
    // 墙纸从中间向两侧撕开
    for (let i = 0; i < 6; i++) {
      this.noiseBurst(0.16, 0.05, { delay: 0.9 + i * 0.11, freq: 2400 - i * 220, q: 1.8, slide: 900 });
    }
  }

  sightStart() {
    this.tone(110, 'sine', 2.5, 0.03, { slide: 146, filter: 500 });
    this.noiseBurst(2.2, 0.03, { freq: 900, q: 1.2, slide: 2200 });
  }

  alignTick(progress: number) {
    this.tone(600 + progress * 420, 'sine', 0.07, 0.028);
  }

  bridge() {
    if (!this.ctx) return;
    this.tone(130.81, 'sine', 3.2, 0.06, { filter: 400 });
    for (const [i, f] of [392, 523.25, 659.25, 987.77, 1318.5].entries()) {
      this.tone(f, 'sine', 2.8, 0.024, { delay: 0.06 * i, filter: 3200 });
    }
    this.noiseBurst(1.2, 0.09, { freq: 2200, q: 0.8, slide: 4200 });
  }

  loop() {
    this.noiseBurst(0.7, 0.12, { freq: 1200, q: 0.5, slide: 90 });
    this.tone(300, 'sine', 0.6, 0.04, { slide: 70 });
    this.tone(60, 'sine', 0.9, 0.1, { delay: 0.3, slide: 40 });
  }

  error() {
    this.tone(90, 'triangle', 0.22, 0.05, { slide: 60, filter: 300 });
  }

  ui() {
    this.tone(880, 'sine', 0.04, 0.02, { filter: 2000 });
  }

  ending() {
    if (!this.ctx) return;
    this.noiseBurst(4.0, 0.06, { freq: 400, q: 0.7, slide: 2400 });
    const notes = [130.81, 196, 261.63, 329.63, 392, 523.25];
    notes.forEach((f, i) => {
      this.tone(f, 'sine', 7.0, 0.045, { delay: i * 0.18, filter: 2400 });
      this.tone(f * 2, 'sine', 5.5, 0.012, { delay: 0.3 + i * 0.18, filter: 3000 });
    });
    this.tone(65.4, 'sine', 6.0, 0.1, { filter: 200 });
  }

  dispose() {
    window.clearTimeout(this.creakTimer);
    void this.ctx?.close();
    this.ctx = null;
  }
}
