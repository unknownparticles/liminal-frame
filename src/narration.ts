import lines from './narration-lines.json';

export type NarrationLanguage = 'zh' | 'en' | 'off';
type Line = keyof typeof lines;
type SpokenLanguage = Exclude<NarrationLanguage, 'off'>;

interface NarrationState {
  stage: number;
  cameraDistance: number;
  activeInput: boolean;
  sight: boolean;
  busy: boolean;
}

const STORAGE_KEY = 'liminal-narration-language';
const IDLE_DELAY = 24;
const QUIET_GAP = 10;

const milestones: Partial<Record<number, Line>> = {
  1: 'camera-picked',
  2: 'photo-developed',
  3: 'portal-opened',
  7: 'bridge-formed',
  9: 'exit-opened',
};

function savedLanguage(): NarrationLanguage {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'zh' || stored === 'en' || stored === 'off') return stored;
  } catch {
    // The current session still works with storage disabled.
  }
  return navigator.language.startsWith('zh') ? 'zh' : 'en';
}

export class Narration {
  language = savedLanguage();

  private elapsed = 0;
  private idleFor = 0;
  private lastSpoken = -Infinity;
  private quietUntil = 0;
  private subtitleUntil = 0;
  private nearCamera = false;
  private said = new Set<Line>();
  private reaction: { line: Line; expires: number } | null = null;
  private milestone: Line | null = null;
  private source: AudioBufferSourceNode | null = null;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private generation = 0;

  constructor(
    private getContext: () => AudioContext | null,
    private caption: (text: string, lang?: SpokenLanguage) => void,
  ) {}

  setLanguage(language: NarrationLanguage) {
    this.language = language;
    this.reaction = null;
    this.milestone = null;
    this.idleFor = 0;
    this.quietUntil = this.elapsed;
    this.stop();
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // The current session still works with storage disabled.
    }
  }

  onStage(stage: number) {
    this.idleFor = 0;
    this.reaction = null;
    this.milestone = milestones[stage] ?? null;
  }

  onActivity() {
    this.idleFor = 0;
  }

  stop() {
    this.generation++;
    const source = this.source;
    this.source = null;
    source?.stop();
    this.subtitleUntil = 0;
    this.caption('');
  }

  update(dt: number, state: NarrationState) {
    this.elapsed += dt;
    if (this.subtitleUntil > 0 && this.elapsed >= this.subtitleUntil) {
      this.subtitleUntil = 0;
      this.caption('');
    }
    if (this.language === 'off') return;
    this.idleFor = state.activeInput || state.busy ? 0 : this.idleFor + dt;

    if (state.stage === 0) {
      if (!this.nearCamera && state.cameraDistance < 2.8) {
        this.nearCamera = true;
        this.react('camera-near');
      } else if (this.nearCamera && state.cameraDistance > 4.4) {
        this.nearCamera = false;
        this.react('camera-away');
      }
    }
    if (state.busy || this.elapsed < this.quietUntil) return;

    if (this.milestone && this.elapsed - this.lastSpoken >= 4) {
      const line = this.milestone;
      this.milestone = null;
      this.play(line);
      return;
    }
    if (this.elapsed - this.lastSpoken < QUIET_GAP) return;
    if (this.reaction) {
      const { line, expires } = this.reaction;
      this.reaction = null;
      if (this.elapsed < expires) {
        this.play(line);
        return;
      }
    }
    if (this.idleFor < IDLE_DELAY) return;
    this.idleFor = 0;
    const line = this.idleLine(state.stage, state.sight);
    if (!this.said.has(line)) this.play(line);
  }

  private react(line: Line) {
    this.reaction = this.said.has(line) ? null : { line, expires: this.elapsed + 14 };
  }

  private idleLine(stage: number, sight: boolean): Line {
    if (sight) return 'idle-sight';
    if (stage === 0) return 'idle-room';
    if (stage === 1) return 'idle-camera';
    if (stage === 2) return 'idle-photo';
    if (stage === 5 || stage === 6) return 'idle-stairs';
    return 'idle-late';
  }

  private play(line: Line) {
    if (this.language === 'off' || this.said.has(line)) return;
    const lang = this.language;
    this.said.add(line);
    this.lastSpoken = this.elapsed;
    this.caption(lines[line][lang], lang);
    this.subtitleUntil = this.elapsed + 7;
    this.quietUntil = this.subtitleUntil;
    const context = this.getContext();
    if (!context) return;

    const key = `${lang}/${line}`;
    let clip = this.buffers.get(key);
    if (!clip) {
      clip = fetch(`${import.meta.env.BASE_URL}narration/${key}.mp3`)
        .then(response => response.ok ? response.arrayBuffer() : null)
        .then(bytes => bytes ? context.decodeAudioData(bytes) : null)
        .catch(() => null);
      this.buffers.set(key, clip);
    }
    const generation = ++this.generation;
    void clip.then(buffer => {
      if (!buffer || this.generation !== generation || context.state !== 'running' ||
          this.elapsed - this.lastSpoken > 4) return;
      const voice = context.createBufferSource();
      const volume = context.createGain();
      voice.buffer = buffer;
      volume.gain.value = 0.78;
      voice.connect(volume).connect(context.destination);
      voice.onended = () => {
        voice.disconnect();
        volume.disconnect();
        if (this.source === voice) this.source = null;
      };
      this.subtitleUntil = this.elapsed + Math.max(3.2, buffer.duration + 0.35);
      this.quietUntil = this.subtitleUntil;
      this.source = voice;
      voice.start();
    });
  }
}
