import namespaces from './narration-lines.json';

export type NarrationLanguage = 'zh' | 'en' | 'off';
type SpokenLanguage = Exclude<NarrationLanguage, 'off'>;

interface NarrationState {
  stage: number;
  cameraDistance: number;
  activeInput: boolean;
  sight: boolean;
  busy: boolean;
}

/** 一章的旁白资源（来自 narration-lines.json）。 */
export interface NarrationNamespace {
  lines: Record<string, { zh: string; en: string }>;
  milestones: Record<string, string>;
}

/** 章节提供的旁白逻辑（不在 JSON 里的部分）。 */
export interface NarrationCopy {
  /** 空闲时按阶段挑选旁白行。 */
  idle?: (stage: number, sight: boolean) => string;
  /** 靠近 / 远离相机时的反应行。 */
  proximity?: { near: string; away: string };
}

const STORAGE_KEY = 'liminal-narration-language';
const IDLE_DELAY = 24;
const QUIET_GAP = 10;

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
  private said = new Set<string>();
  private reaction: { line: string; expires: number } | null = null;
  private milestone: string | null = null;
  private source: AudioBufferSourceNode | null = null;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private generation = 0;

  /** 当前章节命名空间（例如 'ch1'）。 */
  namespace = '';
  private lines: Record<string, { zh: string; en: string }> = {};
  private milestones: Record<string, string> = {};
  private copy: NarrationCopy = {};

  constructor(
    private getContext: () => AudioContext | null,
    private caption: (text: string, lang?: SpokenLanguage) => void,
  ) {}

  /** 切换到某个章节的旁白命名空间。 */
  setNamespace(id: string, copy: NarrationCopy = {}) {
    this.namespace = id;
    const entry = (namespaces as Record<string, NarrationNamespace>)[id];
    this.lines = entry?.lines ?? {};
    this.milestones = entry?.milestones ?? {};
    this.copy = copy;
    this.said.clear();
    this.reaction = null;
    this.milestone = null;
    this.idleFor = 0;
    this.quietUntil = this.elapsed;
    this.stop();
  }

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
    this.milestone = this.milestones[String(stage)] ?? null;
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

    const proximity = this.copy.proximity;
    if (proximity && state.stage === 0) {
      if (!this.nearCamera && state.cameraDistance < 2.8) {
        this.nearCamera = true;
        this.react(proximity.near);
      } else if (this.nearCamera && state.cameraDistance > 4.4) {
        this.nearCamera = false;
        this.react(proximity.away);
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
    if (line && !this.said.has(line)) this.play(line);
  }

  private react(line: string) {
    this.reaction = this.said.has(line) ? null : { line, expires: this.elapsed + 14 };
  }

  private idleLine(stage: number, sight: boolean): string | null {
    if (!this.copy.idle) return null;
    return this.copy.idle(stage, sight);
  }

  private play(line: string) {
    if (this.language === 'off' || this.said.has(line)) return;
    const entry = this.lines[line];
    if (!entry) return;
    const lang = this.language;
    this.said.add(line);
    this.lastSpoken = this.elapsed;
    this.caption(entry[lang], lang);
    this.subtitleUntil = this.elapsed + 7;
    this.quietUntil = this.subtitleUntil;
    const context = this.getContext();
    if (!context) return;

    const key = `${lang}/${this.namespace}/${line}`;
    let clip = this.buffers.get(key);
    if (!clip) {
      clip = this.fetchClip(context, lang, line);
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

  /**
   * 旁白音频约定：`public/narration/{lang}/{chapterId}/{line}.mp3`。
   * 若该文件不存在，退回旧路径 `public/narration/{lang}/{line}.mp3`
   * （第一章的旧资源仍可直接使用）。两个路径都拿不到时静默跳过。
   */
  private async fetchClip(context: AudioContext, lang: string, line: string): Promise<AudioBuffer | null> {
    const base = import.meta.env.BASE_URL;
    const candidates = this.namespace
      ? [`${base}narration/${lang}/${this.namespace}/${line}.mp3`, `${base}narration/${lang}/${line}.mp3`]
      : [`${base}narration/${lang}/${line}.mp3`];
    for (const url of candidates) {
      try {
        const response = await fetch(url);
        if (!response.ok) continue;
        const bytes = await response.arrayBuffer();
        return await context.decodeAudioData(bytes);
      } catch {
        // 缺失的旁白音频不影响游戏，静默降级。
      }
    }
    return null;
  }
}
