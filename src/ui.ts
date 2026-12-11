import type { NarrationLanguage } from './narration';
import type { EndingScreen } from './chapter';

export interface UIHandlers {
  onStart: () => void;
  onFreeMode: () => void;
  onResume: () => void;
  onRestart: () => void;
  onSelectPhoto: (index: number) => void;
  onMobileAction: (action: string) => void;
  onToggleGuide: () => void;
  onNarrationLanguage: (language: NarrationLanguage) => void;
  onStick: (x: number, y: number) => void;
  onSelectChapter: (index: number) => void;
  onNextChapter: () => void;
}

export interface PhotoThumb {
  url: string;
  kind: string;
  number: number;
  /** 相册里的短标签（例如 '走廊'）。 */
  tag: string;
}

/** 章节选择列表里的一项。 */
export interface ChapterListItem {
  index: number;
  num: string;
  title: string;
  titleZh: string;
  unlocked: boolean;
  completed: boolean;
  current: boolean;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`UI element #${id} missing`);
  return el as T;
};

export class UI {
  readonly isTouch =
    window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;

  handlers: UIHandlers | null = null;
  private started = false;

  private hud = $('hud');
  private objectiveText = $('objective-text');
  private objectiveSub = $('objective-sub');
  private guideToggle = $('btn-guide');
  private guideMarker = $('guide-marker');
  private guideLabel = $('guide-label');
  private guideArrow = $('guide-arrow');
  private narrationCaption = $('narration-caption');
  private narrationLanguage = $('narration-language') as HTMLSelectElement;
  private exposures = $('hud-exposures');
  private clock = $('hud-time');
  private prompt = $('prompt');
  private promptKey = $('prompt-key');
  private promptText = $('prompt-text');
  private toastEl = $('toast');
  private strip = $('photo-strip');
  private mobileStrip = $('mobile-strip');
  private filmLabel = $('film-label');
  private filmCount = $('film-count');
  private reticle = $('reticle');
  private viewfinder = $('viewfinder');
  private vfSubject = $('vf-subject');
  private vfCount = $('vf-count');
  private vfHint = $('vf-hint');
  private flashEl = $('flash');
  private develop = $('develop');
  private developCanvas = $('develop-canvas') as HTMLCanvasElement;
  private developLabel = $('develop-label');
  private developSub = $('develop-sub');
  private scope = $('scope');
  private scopeOffset = $('scope-offset');
  private scopeAlign = $('scope-align');
  private scopeFill = $('scope-meter-fill');
  private scopeFoot = $('scope-foot');
  private scopeNear = $('scope-near');
  private scopeFar = $('scope-far');
  private startScreen = $('screen-start');
  private pauseScreen = $('screen-pause');
  private endingScreen = $('screen-ending');
  private completeScreen = $('screen-chapter-complete');
  private titleCard = $('title-card');
  private fadeEl = $('fade');
  private whiteoutEl = $('whiteout');
  private pauseExposures = $('pause-exposures');
  private pauseTime = $('pause-time');
  private pauseObjective = $('pause-objective');
  private endTime = $('end-time');
  private endExposures = $('end-exposures');
  private endPlaced = $('end-placed');
  private endKicker = $('end-kicker');
  private endTitle = $('end-title');
  private endLine = $('end-line');
  private endQuote = $('end-quote');
  private endButtonLabel = $('end-button-label');
  private endButtonSub = $('end-button-sub');
  private chapterNum = $('chapter-num');
  private chapterName = $('chapter-name');
  private brandSub = $('brand-sub');
  private chapterList = $('chapter-list');
  private ccTitle = $('cc-title');
  private ccLine = $('cc-line');
  private ccTime = $('cc-time');
  private ccExposures = $('cc-exposures');
  private ccPlaced = $('cc-placed');
  private ccNextLabel = $('cc-next-label');
  private ccNextSub = $('cc-next-sub');
  private mobile = $('mobile');
  private mobilePause = $('mobile-pause');
  private mobileRotate = $('mobile-rotate');
  private stick = $('stick');
  private knob = $('stick-knob');
  private interactionHint = $('interaction-hint');
  private vfKeys = $('vf-keys');
  private photoKeys = $('photo-keys');
  private scopeKeys = $('scope-keys');
  private photoKeysState = '';

  private toastTimer = 0;
  private developTimers: number[] = [];
  private lastMinute = -1;
  private stickActive = false;
  private stickPointer = -1;
  private stickBase = { x: 0, y: 0 };

  constructor() {
    this.bindButton('btn-start', () => this.handlers?.onStart());
    this.bindButton('btn-free', () => this.handlers?.onFreeMode());
    this.bindButton('btn-resume', () => this.handlers?.onResume());
    this.bindButton('btn-restart', () => this.handlers?.onRestart());
    this.bindButton('btn-replay', () => this.handlers?.onRestart());
    this.bindButton('btn-guide', () => this.handlers?.onToggleGuide());
    this.bindButton('btn-next-chapter', () => this.handlers?.onNextChapter());
    this.chapterList.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement).closest<HTMLElement>('[data-chapter-index]');
      if (!target) return;
      const index = Number(target.dataset.chapterIndex);
      if (Number.isNaN(index)) return;
      this.handlers?.onSelectChapter(index);
    });
    this.narrationLanguage.addEventListener('change', () => {
      this.handlers?.onNarrationLanguage(this.narrationLanguage.value as NarrationLanguage);
    });
    if (this.isTouch) this.guideToggle.classList.add('is-touch');
    this.bindButton('mobile-pause', () => this.handlers?.onMobileAction('pause'));
    document.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.preventDefault();
        this.handlers?.onMobileAction(b.dataset.action ?? '');
      });
    });
    // click-to-select photos (delegated)
    const choose = (e: Event) => {
      const target = (e.target as HTMLElement).closest<HTMLElement>('.strip-photo');
      if (!target) return;
      const idx = Number(target.dataset.index);
      if (!Number.isNaN(idx)) this.handlers?.onSelectPhoto(idx);
    };
    this.strip.addEventListener('click', choose);
    this.mobileStrip.addEventListener('click', choose);
    this.setupStick();
    if (this.isTouch) {
      this.interactionHint.style.display = 'none';
    }
  }

  private bindButton(id: string, fn: () => void) {
    const el = document.getElementById(id);
    el?.addEventListener('click', (e) => {
      e.preventDefault();
      fn();
    });
  }

  private setupStick() {
    const max = 38;
    const onDown = (e: PointerEvent) => {
      this.stickActive = true;
      this.stickPointer = e.pointerId;
      this.stick.setPointerCapture(e.pointerId);
      const r = this.stick.getBoundingClientRect();
      this.stickBase.x = r.left + r.width / 2;
      this.stickBase.y = r.top + r.height / 2;
      this.moveStick(e.clientX, e.clientY, max);
      e.preventDefault();
    };
    const onMove = (e: PointerEvent) => {
      if (!this.stickActive || e.pointerId !== this.stickPointer) return;
      this.moveStick(e.clientX, e.clientY, max);
      e.preventDefault();
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== this.stickPointer) return;
      this.stickActive = false;
      this.stickPointer = -1;
      this.knob.style.transform = 'translate(0px, 0px)';
      this.handlers?.onStick(0, 0);
    };
    this.stick.addEventListener('pointerdown', onDown);
    this.stick.addEventListener('pointermove', onMove);
    this.stick.addEventListener('pointerup', onUp);
    this.stick.addEventListener('pointercancel', onUp);
    this.stick.addEventListener('lostpointercapture', onUp);
  }

  private moveStick(cx: number, cy: number, max: number) {
    let dx = cx - this.stickBase.x;
    let dy = cy - this.stickBase.y;
    const len = Math.hypot(dx, dy);
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    this.handlers?.onStick(dx / max, dy / max);
  }

  /* --------------------------- screens --------------------------- */

  hideStart() {
    this.started = true;
    this.startScreen.classList.add('is-hidden');
    this.hud.classList.remove('is-hidden');
    if (this.isTouch) {
      this.mobile.classList.remove('is-hidden');
    }
  }

  showStart() {
    this.startScreen.classList.remove('is-hidden');
    this.hud.classList.add('is-hidden');
    this.mobile.classList.add('is-hidden');
  }

  showTitleCard(duration = 3200, title?: string, subtitle?: string, story?: string) {
    if (title !== undefined) {
      this.titleCard.querySelector('span')!.textContent = title;
    }
    if (subtitle !== undefined) {
      this.titleCard.querySelector('em')!.textContent = subtitle;
    }
    const storyEl = this.titleCard.querySelector('p');
    if (storyEl) {
      storyEl.textContent = story ?? '';
      storyEl.style.display = story ? 'block' : 'none';
    }
    this.titleCard.style.display = 'flex';
    // force layout so the opacity transition is preserved
    void this.titleCard.offsetWidth;
    this.titleCard.classList.add('is-active');
    window.setTimeout(() => {
      this.titleCard.classList.remove('is-active');
      window.setTimeout(() => {
        if (!this.titleCard.classList.contains('is-active')) this.titleCard.style.display = 'none';
      }, 1500);
    }, duration);
  }

  fade(active: boolean, instant = false) {
    if (instant) this.fadeEl.style.transition = 'none';
    this.fadeEl.classList.toggle('is-active', active);
    if (instant) {
      // force style read then restore transitions
      void this.fadeEl.offsetWidth;
      this.fadeEl.style.transition = '';
    }
  }

  whiteout(active: boolean) {
    this.whiteoutEl.classList.toggle('is-active', active);
  }

  showPause(opts: { exposures: number; time: string; objective: string }) {
    this.pauseExposures.textContent = String(opts.exposures).padStart(2, '0');
    this.pauseTime.textContent = opts.time;
    this.pauseObjective.textContent = opts.objective;
    this.pauseScreen.classList.remove('is-hidden');
    this.hud.classList.add('is-hidden');
    this.mobile.classList.add('is-hidden');
  }

  hidePause() {
    this.pauseScreen.classList.add('is-hidden');
    this.hud.classList.remove('is-hidden');
    if (this.isTouch) this.mobile.classList.remove('is-hidden');
  }

  showEnding(opts: { time: string; exposures: number; placed: number; screen?: EndingScreen }) {
    this.endTime.textContent = opts.time;
    this.endExposures.textContent = String(opts.exposures).padStart(2, '0');
    this.endPlaced.textContent = String(opts.placed).padStart(2, '0');
    const copy = opts.screen;
    if (copy) {
      this.endKicker.textContent = copy.kicker;
      this.endTitle.innerHTML = copy.title;
      this.endLine.innerHTML = copy.line;
      this.endQuote.innerHTML = copy.quote;
      this.endButtonLabel.textContent = copy.button;
      this.endButtonSub.textContent = copy.buttonSub;
    }
    this.endingScreen.classList.remove('is-hidden');
    this.hud.classList.add('is-hidden');
    this.mobile.classList.add('is-hidden');
    this.titleCard.classList.remove('is-active');
  }

  /* --------------------------- chapters --------------------------- */

  setChapter(num: string, name: string, sub?: string) {
    this.chapterNum.textContent = num;
    this.chapterName.textContent = name;
    if (sub) this.brandSub.textContent = sub;
  }

  renderChapterList(items: ChapterListItem[]) {
    this.chapterList.innerHTML = '';
    for (const item of items) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chapter-item';
      btn.dataset.chapterIndex = String(item.index);
      btn.disabled = !item.unlocked;
      if (item.completed) btn.classList.add('is-done');
      if (item.current) btn.classList.add('is-current');
      const num = document.createElement('span');
      num.className = 'ci-num';
      num.textContent = item.num;
      const name = document.createElement('span');
      name.className = 'ci-name';
      name.textContent = item.title;
      const zh = document.createElement('span');
      zh.className = 'ci-zh';
      zh.textContent = item.titleZh;
      btn.append(num, name, zh);
      li.appendChild(btn);
      this.chapterList.appendChild(li);
    }
  }

  showChapterComplete(opts: {
    title: string;
    line: string;
    time: string;
    exposures: number;
    placed: number;
    button: string;
    buttonSub: string;
  }) {
    this.ccTitle.textContent = opts.title;
    this.ccLine.innerHTML = opts.line;
    this.ccTime.textContent = opts.time;
    this.ccExposures.textContent = String(opts.exposures).padStart(2, '0');
    this.ccPlaced.textContent = String(opts.placed).padStart(2, '0');
    this.ccNextLabel.textContent = opts.button;
    this.ccNextSub.textContent = opts.buttonSub;
    this.completeScreen.classList.remove('is-hidden');
    this.hud.classList.add('is-hidden');
    this.mobile.classList.add('is-hidden');
    this.titleCard.classList.remove('is-active');
  }

  hideChapterComplete() {
    this.completeScreen.classList.add('is-hidden');
  }

  /* --------------------------- HUD --------------------------- */

  setObjective(title: string, sub?: string) {
    this.objectiveText.textContent = title;
    if (sub !== undefined) this.objectiveSub.textContent = sub;
  }

  setGuideEnabled(enabled: boolean) {
    this.guideToggle.setAttribute('aria-pressed', String(enabled));
    this.guideToggle.querySelector('span')!.textContent = enabled ? '隐藏目标标记' : '显示目标标记';
    if (!enabled) this.hideGuideMarker();
  }

  setGuideMarker(label: string, x: number, y: number, arrow: string) {
    if (this.guideLabel.textContent !== label) this.guideLabel.textContent = label;
    if (this.guideArrow.textContent !== arrow) this.guideArrow.textContent = arrow;
    this.guideMarker.hidden = false;
    this.guideMarker.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) translate(-50%, -50%)`;
  }

  hideGuideMarker() {
    this.guideMarker.hidden = true;
  }

  setNarrationLanguage(language: NarrationLanguage) {
    this.narrationLanguage.value = language;
  }

  setNarrationCaption(text: string, language?: 'zh' | 'en') {
    this.narrationCaption.hidden = !text;
    this.narrationCaption.lang = language === 'en' ? 'en' : 'zh-CN';
    this.narrationCaption.textContent = text;
  }

  setExposures(n: number) {
    this.exposures.textContent = String(n).padStart(2, '0');
  }

  updateTime(seconds: number) {
    const m = Math.floor(seconds / 60);
    if (m !== this.lastMinute) {
      this.lastMinute = m;
      this.clock.textContent = this.formatTime(seconds);
    }
    // update seconds text every 10 seconds without reflow spam
    if (Math.floor(seconds) % 5 === 0) this.clock.textContent = this.formatTime(seconds);
  }

  formatTime(seconds: number) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  setPrompt(key: string | null, text = '', special = false) {
    if (!key || !text) {
      this.prompt.classList.remove('is-visible', 'is-special');
      return;
    }
    this.promptKey.textContent = key;
    this.promptText.textContent = text;
    this.prompt.classList.add('is-visible');
    this.prompt.classList.toggle('is-special', special);
  }

  setReticle(active: boolean, visible = true) {
    this.reticle.classList.toggle('is-active', active);
    this.reticle.classList.toggle('is-hidden', !visible);
  }

  toast(text: string, duration = 4200) {
    this.toastEl.querySelector('span')!.textContent = text;
    this.toastEl.classList.add('is-visible');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('is-visible');
    }, duration);
  }

  hideToast() {
    this.toastEl.classList.remove('is-visible');
  }

  /* --------------------------- photos --------------------------- */

  renderInventory(
    thumbs: PhotoThumb[],
    selected: number,
    opts: { hasCamera: boolean; max: number },
  ) {
    const build = (container: HTMLElement, small = false) => {
      container.innerHTML = '';
      thumbs.forEach((t, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'strip-photo';
        btn.dataset.index = String(i);
        btn.style.setProperty('--r', `${(i % 3 - 1) * 1.1}deg`);
        if (i === selected) btn.classList.add('is-selected');
        const img = document.createElement('img');
        img.src = t.url;
        img.alt = `Photograph ${i + 1}`;
        img.draggable = false;
        btn.appendChild(img);
        const num = document.createElement('span');
        num.className = 'sp-num';
        num.textContent = String(i + 1).padStart(2, '0');
        btn.appendChild(num);
        const tag = document.createElement('span');
        tag.className = 'sp-tag';
        tag.textContent = t.tag ?? '普通';
        btn.appendChild(tag);
        container.appendChild(btn);
        if (!small && i === selected) {
          // no-op; kept for clarity
        }
      });
    };
    build(this.strip);
    build(this.mobileStrip, true);
    this.filmLabel.textContent = opts.hasCamera ? 'POLAROID 600' : 'NO CAMERA';
    this.filmCount.textContent = `${String(thumbs.length).padStart(2, '0')} / ${String(opts.max).padStart(2, '0')}`;
    this.mobileRotate.hidden = thumbs.length === 0;
  }

  markNewPhoto() {
    const last = this.strip.lastElementChild;
    if (last) {
      last.classList.add('is-new');
      window.setTimeout(() => last.classList.remove('is-new'), 900);
    }
    const mLast = this.mobileStrip.lastElementChild;
    if (mLast) {
      mLast.classList.add('is-new');
      window.setTimeout(() => mLast.classList.remove('is-new'), 900);
    }
  }

  showDevelop(canvas: HTMLCanvasElement, label: string, sub: string) {
    this.developTimers.forEach((t) => window.clearTimeout(t));
    this.developTimers = [];
    const ctx = this.developCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, this.developCanvas.width, this.developCanvas.height);
    ctx.drawImage(canvas, 0, 0, this.developCanvas.width, this.developCanvas.height);
    this.developLabel.textContent = label;
    this.developSub.textContent = sub;
    this.develop.classList.remove('is-developed');
    this.develop.classList.add('is-active');
    this.developTimers.push(
      window.setTimeout(() => this.develop.classList.add('is-developed'), 120),
      window.setTimeout(() => this.develop.classList.remove('is-active'), 4200),
      window.setTimeout(() => this.develop.classList.remove('is-developed'), 4600),
    );
  }

  hideDevelop() {
    this.developTimers.forEach((t) => window.clearTimeout(t));
    this.developTimers = [];
    this.develop.classList.remove('is-active');
  }

  /* --------------------------- camera / scope --------------------------- */

  setMode(mode: 'explore' | 'viewfinder' | 'sight' | 'cinematic' | 'ending' | 'menu') {
    this.hud.classList.toggle('is-viewfinder', mode === 'viewfinder');
    this.hud.classList.toggle('is-scope', mode === 'sight');
    this.hud.classList.toggle('is-cinematic', mode === 'cinematic' || mode === 'ending');
    if (mode === 'ending') this.titleCard.classList.remove('is-active');
    this.mobile.classList.toggle('is-sighting', mode === 'sight');
    this.mobile.classList.toggle('is-viewfinding', mode === 'viewfinder');
    this.mobilePause.textContent = mode === 'sight' ? 'BACK' : 'II';
    this.mobilePause.setAttribute('aria-label', mode === 'sight' ? 'Leave sight' : 'Pause');
    if (mode !== 'explore') this.setPrompt(null);
    // mobile buttons
    const showShoot = mode === 'viewfinder';
    document.querySelectorAll<HTMLElement>('[data-action="shoot"]').forEach((el) => {
      el.style.display = showShoot ? 'flex' : 'none';
    });
  }

  showViewfinder(active: boolean) {
    this.viewfinder.classList.toggle('is-active', active);
    if (active) {
      this.viewfinder.classList.remove('is-captured');
      this.vfKeys.innerHTML = this.isTouch
        ? '<span><b>拍照</b>按下快门</span><span><b>相机</b>放下相机</span>'
        : '<span><kbd>E</kbd>拍照</span><span><kbd>Esc</kbd>放下相机</span>';
    }
  }

  /** 手持照片时的按键标识（放置 / 旋转 / 缩放 / 举起相机）。 */
  setPhotoKeys(visible: boolean) {
    const state = visible ? (this.isTouch ? 'touch' : 'keys') : 'off';
    if (state === this.photoKeysState) return;
    this.photoKeysState = state;
    this.photoKeys.hidden = !visible;
    if (!visible) return;
    this.photoKeys.innerHTML = this.isTouch
      ? '<span><b>放置</b>贴到墙上</span><span><b>旋转</b>调整角度</span><span><b>相机</b>举起相机</span>'
      : '<span><kbd>G</kbd>放置照片</span><span><kbd>R</kbd>旋转</span><span><kbd>滚轮</kbd>缩放</span><span><kbd>E</kbd>举起相机</span>';
  }

  setViewfinderSubject(text: string, isSubject: boolean) {
    if (this.vfSubject.textContent !== text) this.vfSubject.textContent = text;
    this.vfSubject.classList.toggle('is-subject', isSubject);
  }

  setViewfinderHint(text: string) {
    if (this.vfHint.textContent !== text) this.vfHint.textContent = text;
  }

  setViewfinderCount(n: number, _max: number) {
    this.vfCount.textContent = String(n).padStart(2, '0');
  }

  flash() {
    const el = this.flashEl;
    el.style.transition = 'none';
    el.style.opacity = '1';
    void el.offsetWidth;
    el.style.transition = 'opacity 0.65s ease';
    el.style.opacity = '0';
  }

  showScope(active: boolean) {
    this.scope.classList.toggle('is-active', active);
    if (active) {
      this.scope.classList.remove('is-locked', 'is-framed');
      this.scopeKeys.innerHTML = this.isTouch
        ? '<span><b>返回</b>离开观测镜</span>'
        : '<span><kbd>Esc</kbd>离开观测镜</span>';
    }
  }

  setScope(offset: number, align: number, locked: boolean) {
    this.scopeOffset.textContent = offset.toFixed(4);
    this.scopeAlign.textContent = `${Math.round(align * 100)}%`;
    this.scopeFill.style.width = `${Math.round(align * 100)}%`;
    this.scope.classList.toggle('is-locked', locked);
  }

  setScopeFoot(text: string) {
    if (this.scopeFoot.textContent !== text) this.scopeFoot.textContent = text;
  }

  setScopeMarkers(near: { x: number; y: number }, far: { x: number; y: number }) {
    for (const [marker, point] of [[this.scopeNear, near], [this.scopeFar, far]] as const) {
      marker.style.left = `${(1 + point.x) * 50}%`;
      marker.style.top = `${(1 - point.y) * 50}%`;
    }
  }

  setScopeFramed(v: boolean) {
    this.scope.classList.toggle('is-framed', v);
  }

  setSelected(index: number) {
    this.strip.querySelectorAll<HTMLElement>('.strip-photo').forEach((el) => {
      el.classList.toggle('is-selected', Number(el.dataset.index) === index);
    });
    this.mobileStrip.querySelectorAll<HTMLElement>('.strip-photo').forEach((el) => {
      el.classList.toggle('is-selected', Number(el.dataset.index) === index);
    });
  }

  /** 右上角的「自由模式」徽标。 */
  setModeBadge(free: boolean) {
    const el = document.getElementById('mode-badge');
    if (el) el.hidden = !free;
  }

  setInteractionHintVisible(v: boolean) {
    this.interactionHint.style.opacity = v ? '1' : '0';
  }

  hideHud() {
    this.hud.classList.add('is-hidden');
  }

  showHud() {
    this.hud.classList.remove('is-hidden');
  }

  get isStarted() {
    return this.started;
  }
}
