/** Keyboard / mouse / touch input. Deliberately small and dependency-free. */
export class Input {
  keys = new Set<string>();
  pressed = new Set<string>();
  lookX = 0;
  lookY = 0;
  wheel = 0;
  clicked = false;
  pointerLocked = false;

  mobileX = 0;
  mobileY = 0;
  mobileJump = false;

  onPointerLockChange?: (locked: boolean) => void;
  onFirstInteraction?: () => void;

  private canvas: HTMLCanvasElement;
  private dragging = false;
  private dragDistance = 0;
  private lastX = 0;
  private lastY = 0;
  private touchLookId = -1;
  private lastTouchX = 0;
  private lastTouchY = 0;
  private interacted = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('pointerdown', this.onPointerDown, { passive: false });
    window.addEventListener('pointermove', this.onPointerMove, { passive: false });
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    document.addEventListener('pointerlockchange', this.onLockChange);
    window.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private markInteraction() {
    if (!this.interacted) {
      this.interacted = true;
      this.onFirstInteraction?.();
    }
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (tag === 'BUTTON' && e.code === 'Space' && !this.pointerLocked) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    this.markInteraction();
    if (!this.keys.has(e.code)) this.pressed.add(e.code);
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onBlur = () => {
    this.keys.clear();
    this.dragging = false;
  };

  private onMouseDown = (e: MouseEvent) => {
    if (e.button !== 0) return;
    this.markInteraction();
    if (this.pointerLocked) {
      this.clicked = true;
      return;
    }
    // Don't start a drag on UI controls.
    if ((e.target as HTMLElement)?.closest('button, .console, .screen')) return;
    this.dragging = true;
    this.dragDistance = 0;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.pointerLocked) {
      this.lookX += e.movementX ?? 0;
      this.lookY += e.movementY ?? 0;
      return;
    }
    if (!this.dragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.dragDistance += Math.abs(dx) + Math.abs(dy);
    this.lookX += dx * 1.35;
    this.lookY += dy * 1.35;
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button !== 0) return;
    if (!this.pointerLocked && this.dragging) {
      this.dragging = false;
      if (this.dragDistance < 7) this.clicked = true;
    }
  };

  private onPointerDown = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    const target = e.target as HTMLElement;
    if (target.closest('.m-btn, .stick, .strip-photo, .screen, #mobile-strip, button')) return;
    // look with a finger anywhere on the scene
    if (this.touchLookId !== -1) return;
    this.touchLookId = e.pointerId;
    this.lastTouchX = e.clientX;
    this.lastTouchY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    if (e.pointerId !== this.touchLookId) return;
    const dx = e.clientX - this.lastTouchX;
    const dy = e.clientY - this.lastTouchY;
    this.lastTouchX = e.clientX;
    this.lastTouchY = e.clientY;
    this.lookX += dx * 1.5;
    this.lookY += dy * 1.5;
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerId === this.touchLookId) this.touchLookId = -1;
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.wheel += Math.sign(e.deltaY) * Math.min(2, Math.abs(e.deltaY) / 60 + 0.4);
  };

  private onLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
    this.onPointerLockChange?.(this.pointerLocked);
  };

  requestPointerLock() {
    if (document.pointerLockElement === this.canvas) return;
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      /* headless / gesture restrictions — drag-to-look still works */
    }
  }

  exitPointerLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  setMobile(x: number, y: number) {
    this.mobileX = x;
    this.mobileY = y;
  }

  setMobileJump(v: boolean) {
    if (v) this.mobileJump = true;
  }

  actionPressed(action: 'jump' | 'camera' | 'shoot' | 'place' | 'interact') {
    return this.pressed.has(action);
  }

  get forward() {
    const k = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    return k + -this.mobileY;
  }

  get right() {
    const k = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    return k + this.mobileX;
  }

  get sprint() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  consumeJump() {
    return this.mobileJump;
  }

  endFrame() {
    this.pressed.clear();
    this.lookX = 0;
    this.lookY = 0;
    this.wheel = 0;
    this.clicked = false;
    this.mobileJump = false;
  }
}
