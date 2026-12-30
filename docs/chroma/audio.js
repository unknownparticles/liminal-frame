/**
 * Procedural Web Audio Engine (Tone.js) for LIMINAL FRAME v4.
 * 100% original procedural synthesis — zero external samples.
 * Supports live playback + deterministic event logging for trailer offline rendering.
 */

const LEVEL_THEMES = [
  { bpm: 84, chords: [['C3','G3','B3','E4'], ['F3','A3','C4','E4'], ['A2','E3','G3','C4'], ['G2','D3','F#3','B3']], scale: ['C5','D5','E5','G5','A5','B5','D6'] },
  { bpm: 88, chords: [['D3','A3','C4','F4'], ['G3','B3','D4','F4'], ['C3','G3','B3','E4'], ['A2','E3','G3','C4']], scale: ['D5','E5','F5','A5','B5','C6','E6'] },
  { bpm: 80, chords: [['G2','D3','F#3','B3'], ['C3','G3','B3','E4'], ['E3','B3','D4','G4'], ['D3','A3','C#4','F#4']], scale: ['G4','A4','B4','D5','E5','F#5','A5'] },
  { bpm: 78, chords: [['F3','C4','E4','A4'], ['G3','B3','D4','G4'], ['A2','E3','G3','B3'], ['C3','G3','B3','E4']], scale: ['F5','G5','A5','B5','C6','D6','E6'] },
  { bpm: 92, chords: [['A2','E3','G3','C4'], ['F3','A3','C4','E4'], ['D3','A3','C4','F4'], ['E3','B3','D4','G4']], scale: ['A4','C5','D5','E5','G5','A5','C6'] },
  { bpm: 86, chords: [['E3','B3','D4','G4'], ['A2','E3','G3','C#4'], ['D3','A3','C4','F#4'], ['B2','F#3','A3','D4']], scale: ['E5','F#5','G5','A5','B5','C#6','D6'] },
  { bpm: 90, chords: [['Bb2','F3','A3','D4'], ['C3','G3','Bb3','E4'], ['D3','A3','C4','F4'], ['G2','D3','F3','A3']], scale: ['Bb4','C5','D5','E5','F5','A5','C6'] },
];

const MUSIC = {
  bpm: 84,
  chords: [
    ['C3', 'G3', 'B3', 'E4'],
    ['F3', 'A3', 'C4', 'E4'],
    ['A2', 'E3', 'G3', 'C4'],
    ['G2', 'D3', 'F#3', 'B3'],
  ],
  scale: ['C5', 'D5', 'E5', 'G5', 'A5', 'B5', 'D6'],
};

const MELODY_PATTERN = [
  { step: 0, idx: 0, dur: '4n', vel: 0.40 },
  { step: 3, idx: 2, dur: '8n', vel: 0.32 },
  { step: 5, idx: 3, dur: '4n', vel: 0.36 },
  { step: 8, idx: 4, dur: '2n', vel: 0.38 },
  { step: 12, idx: 3, dur: '8n', vel: 0.30 },
  { step: 14, idx: 1, dur: '4n', vel: 0.34 },
];

class SoundEngine {
  constructor() {
    this.initialized = false;
    this.muted = false;
    this.themeIdx = 0;
    this.recordingLog = null;
    this._recordStart = 0;
    this._lastStepSound = 0;
    this._lastRewindSound = 0;
  }

  startRecordingLog(startTimeSec = 0) {
    this.recordingLog = [];
    this._recordStart = startTimeSec;
  }

  logEvent(type, data = {}) {
    if (!this.recordingLog) return;
    const t = Math.max(0, (performance.now() / 1000) - this._recordStart);
    this.recordingLog.push({ t, type, ...data });
  }

  async init() {
    if (this.initialized || typeof window.Tone === 'undefined') return;
    try {
      await window.Tone.start();
    } catch {
      return;
    }
    const T = window.Tone;
    this.master = new T.Gain(this.muted ? 0 : 0.78).toDestination();
    this.reverb = new T.Reverb({ decay: 2.4, wet: 0.28 }).connect(this.master);

    this.pad = new T.PolySynth(T.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.7, decay: 0.5, sustain: 0.55, release: 1.8 },
    }).connect(this.reverb);
    this.pad.volume.value = -19;

    this.bell = new T.PolySynth(T.Synth, {
      oscillator: { type: 'sine' },
      envelope: { attack: 0.015, decay: 0.45, sustain: 0.08, release: 0.9 },
    }).connect(this.reverb);
    this.bell.volume.value = -15;

    this.shutterClick = new T.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.002, decay: 0.045, sustain: 0 },
    }).connect(this.master);
    this.shutterClick.volume.value = -8;

    this.shutterBody = new T.MembraneSynth({
      pitchDecay: 0.03, octaves: 3,
      envelope: { attack: 0.002, decay: 0.11, sustain: 0 },
    }).connect(this.master);
    this.shutterBody.volume.value = -9;

    this.thump = new T.MembraneSynth({
      pitchDecay: 0.06, octaves: 4,
      envelope: { attack: 0.004, decay: 0.24, sustain: 0 },
    }).connect(this.master);
    this.thump.volume.value = -5;

    this.crumble = new T.NoiseSynth({
      noise: { type: 'brown' },
      envelope: { attack: 0.01, decay: 0.34, sustain: 0 },
    }).connect(this.reverb);
    this.crumble.volume.value = -8;

    this.chime = new T.PolySynth(T.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.01, decay: 0.32, sustain: 0.1, release: 0.65 },
    }).connect(this.reverb);
    this.chime.volume.value = -11;

    this.rewindSynth = new T.Synth({
      oscillator: { type: 'sawtooth' },
      envelope: { attack: 0.03, decay: 0.09, sustain: 0, release: 0.04 },
    }).connect(this.reverb);
    this.rewindSynth.volume.value = -16;

    this.initialized = true;
    this._startMusic();
  }

  _startMusic() {
    if (!this.initialized) return;
    const T = window.Tone;
    T.Transport.bpm.value = MUSIC.bpm;
    let bar = 0;
    this.chordLoop = new T.Loop((time) => {
      const th = LEVEL_THEMES[this.themeIdx] || MUSIC;
      const chord = th.chords[bar % th.chords.length];
      this.pad.triggerAttackRelease(chord, '1m', time, 0.32);
      bar++;
    }, '1m').start(0);

    let step = 0;
    this.melodyLoop = new T.Loop((time) => {
      const s = step % 16;
      const hit = MELODY_PATTERN.find((m) => m.step === s);
      if (hit) {
        const th = LEVEL_THEMES[this.themeIdx] || MUSIC;
        const note = th.scale[(hit.idx + Math.floor(step / 16)) % th.scale.length];
        this.bell.triggerAttackRelease(note, hit.dur, time, hit.vel);
      }
      step++;
    }, '8n').start(0);

    if (T.Transport.state !== 'started') T.Transport.start();
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.78;
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  playShutter() {
    this.logEvent('shutter');
    if (!this.initialized || this.muted) return;
    const now = window.Tone.now();
    this.shutterClick.triggerAttackRelease('32n', now);
    this.shutterBody.triggerAttackRelease('G3', '32n', now + 0.012);
    this.chime.triggerAttackRelease(['E5', 'B5'], '16n', now + 0.04, 0.25);
  }

  playPickup(isCamera = false) {
    this.logEvent('pickup', { isCamera });
    if (!this.initialized || this.muted) return;
    const now = window.Tone.now();
    if (isCamera) {
      this.chime.triggerAttackRelease('C5', '8n', now, 0.45);
      this.chime.triggerAttackRelease('E5', '8n', now + 0.08, 0.45);
      this.chime.triggerAttackRelease('G5', '8n', now + 0.16, 0.5);
      this.chime.triggerAttackRelease('C6', '4n', now + 0.24, 0.55);
    } else {
      this.chime.triggerAttackRelease(['G4', 'D5'], '8n', now, 0.36);
      this.shutterBody.triggerAttackRelease('C3', '32n', now);
    }
  }

  playPlacement() {
    this.logEvent('place');
    if (!this.initialized || this.muted) return;
    const now = window.Tone.now();
    this.thump.triggerAttackRelease('C2', '8n', now);
    this.chime.triggerAttackRelease(['C4', 'G4', 'E5'], '8n', now + 0.03, 0.35);
  }

  playCut() {
    this.logEvent('cut');
    if (!this.initialized || this.muted) return;
    const now = window.Tone.now();
    this.thump.triggerAttackRelease('A1', '8n', now);
    this.crumble.triggerAttackRelease('4n', now + 0.01);
    this.chime.triggerAttackRelease(['D5', 'A5'], '16n', now + 0.06, 0.28);
  }

  playBump() {
    this.logEvent('bump');
    if (!this.initialized || this.muted) return;
    const now = window.Tone.now();
    this.thump.triggerAttackRelease('F1', '16n', now);
    this.shutterBody.triggerAttackRelease('A1', '32n', now + 0.04);
  }

  playRewindTick() {
    const tNow = performance.now();
    if (tNow - this._lastRewindSound < 110) return;
    this._lastRewindSound = tNow;
    this.logEvent('rewind');
    if (!this.initialized || this.muted) return;
    const now = window.Tone.now();
    this.rewindSynth.triggerAttackRelease('A4', '32n', now, 0.22);
    this.rewindSynth.triggerAttackRelease('E4', '32n', now + 0.04, 0.16);
  }

  playCollectible() {
    this.logEvent('collectible');
    if (!this.initialized || this.muted) return;
    const now = window.Tone.now();
    ['E5', 'G#5', 'B5', 'E6'].forEach((n, i) => {
      this.chime.triggerAttackRelease(n, '4n', now + i * 0.075, 0.5);
    });
  }

  playFootstep() {
    const tNow = performance.now();
    if (tNow - this._lastStepSound < 380) return;
    this._lastStepSound = tNow;
    if (!this.initialized || this.muted) return;
    this.shutterBody.triggerAttackRelease('E2', '64n', window.Tone.now(), 0.14);
  }

  playDevelop() {
    this.logEvent('develop');
    if (!this.initialized || this.muted) return;
    const now = window.Tone.now();
    this.shutterClick.triggerAttackRelease('32n', now);
    this.thump.triggerAttackRelease('D2', '8n', now + 0.04);
    this.chime.triggerAttackRelease(['D4', 'A4', 'F#5'], '8n', now + 0.05, 0.38);
  }

  playNarratorBlip(mood = 'snark', syllables = 6) {
    this.logEvent('narrator', { mood });
    if (!this.initialized || this.muted) return;
    const now = window.Tone.now();
    const scales = {
      snark: ['D4', 'E4', 'G4', 'A4', 'F4'],
      mock: ['C4', 'Eb4', 'F4', 'G4', 'D4'],
      impressed: ['E4', 'G4', 'B4', 'D5', 'A4'],
    };
    const notes = scales[mood] || scales.snark;
    const base = Math.max(now + 0.01, (this._lastNarEnd || 0) + 0.02);
    for (let i = 0; i < syllables; i++) {
      const note = notes[(i * 2 + Math.floor(Math.random() * 3)) % notes.length];
      try {
        this.narratorSynth.triggerAttackRelease(note, '64n', base + i * 0.072, 0.22);
      } catch (_) {}
    }
    this._lastNarEnd = base + syllables * 0.072;
  }

  setLevelTheme(idx = 0) {
    this.themeIdx = idx % LEVEL_THEMES.length;
    if (this.initialized && window.Tone) {
      window.Tone.Transport.bpm.value = LEVEL_THEMES[this.themeIdx].bpm;
    }
  }

  playCrank() {
    this.logEvent('crank');
    if (!this.initialized || this.muted) return;
    const now = window.Tone.now();
    this.thump.triggerAttackRelease('G1', '8n', now);
    this.chime.triggerAttackRelease(['G4', 'B4', 'D5'], '8n', now + 0.06, 0.34);
  }

  playJam() {
    this.logEvent('jam');
    if (!this.initialized || this.muted) return;
    const now = window.Tone.now();
    this.thump.triggerAttackRelease('E1', '16n', now);
    this.shutterBody.triggerAttackRelease('F#1', '16n', now + 0.08);
  }

  setCalmMode(active) {
    if (this._calmMode === active) return;
    this._calmMode = active;
    if (!this.initialized || this.muted || !this.pad) return;
    try {
      const targetDb = active ? -25 : -19;
      this.pad.volume.rampTo(targetDb, 0.9);
      if (active && this.bell) {
        const now = window.Tone.now();
        this.bell.triggerAttackRelease('E5', '2n', now + 0.05, 0.16);
        this.bell.triggerAttackRelease('B5', '2n', now + 0.42, 0.12);
      }
    } catch {}
  }

  playInstantRetry() {
    this.logEvent('retry');
    if (!this.initialized || this.muted) return;
    const now = window.Tone.now();
    try {
      this.bell.triggerAttackRelease('D5', '16n', now, 0.25);
      this.bell.triggerAttackRelease('A5', '8n', now + 0.06, 0.22);
    } catch {}
  }

  playLevelComplete() {
    this.logEvent('complete');
    if (!this.initialized || this.muted) return;
    const now = window.Tone.now();
    ['C4', 'E4', 'G4', 'B4', 'D5', 'G5'].forEach((n, i) => {
      this.chime.triggerAttackRelease(n, '2n', now + i * 0.09, 0.45);
    });
  }
}

export const sound = new SoundEngine();
