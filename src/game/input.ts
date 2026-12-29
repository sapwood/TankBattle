import type { Dir } from './types';

export interface InputRuntimeState {
  dir: Dir | -1;
  fire: boolean;
}

export interface InputOptions {
  getEnabled: () => boolean;
  onPauseRequest: () => void;
  onAnyInteraction: () => void;
}

export interface TouchElements {
  deck: HTMLElement;
  pad: HTMLElement;
  knob: HTMLElement;
  fire: HTMLElement;
}

const DIR_BY_CODE: Record<string, Dir> = {
  ArrowUp: 0,
  KeyW: 0,
  ArrowRight: 1,
  KeyD: 1,
  ArrowDown: 2,
  KeyS: 2,
  ArrowLeft: 3,
  KeyA: 3,
};

const FIRE_CODES = new Set(['Space', 'KeyJ']);
const PAUSE_CODES = new Set(['Escape', 'KeyP']);

/**
 * Single source of truth for gameplay input. Maps keyboard, touch and gamepad
 * into the same { dir, fire } action shape consumed by the simulation.
 */
export class InputManager {
  private readonly opts: InputOptions;
  private readonly touch: TouchElements;

  private dirOrder: Array<{ code: string; dir: Dir }> = [];
  private fireKeys = new Set<string>();
  private touchDir: Dir | null = null;
  private firePointers = new Set<number>();
  private joyPointerId: number | null = null;

  private padDir: Dir | null = null;
  private padFire = false;
  private padPauseHeld = false;

  constructor(touch: TouchElements, opts: InputOptions) {
    this.touch = touch;
    this.opts = opts;

    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);

    touch.pad.addEventListener('pointerdown', this.handleJoyDown);
    touch.pad.addEventListener('pointermove', this.handleJoyMove);
    touch.pad.addEventListener('pointerup', this.handleJoyEnd);
    touch.pad.addEventListener('pointercancel', this.handleJoyEnd);
    touch.pad.addEventListener('lostpointercapture', this.handleJoyEnd);
    touch.pad.addEventListener('contextmenu', this.preventDefault);

    touch.fire.addEventListener('pointerdown', this.handleFireDown);
    touch.fire.addEventListener('pointerup', this.handleFireEnd);
    touch.fire.addEventListener('pointercancel', this.handleFireEnd);
    touch.fire.addEventListener('lostpointercapture', this.handleFireEnd);
    touch.fire.addEventListener('contextmenu', this.preventDefault);
    touch.deck.addEventListener('contextmenu', this.preventDefault);
  }

  destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.reset();
  }

  reset(): void {
    this.dirOrder = [];
    this.fireKeys.clear();
    this.touchDir = null;
    this.firePointers.clear();
    this.joyPointerId = null;
    this.padDir = null;
    this.padFire = false;
    this.padPauseHeld = false;
    this.touch.pad.classList.remove('is-active');
    this.touch.knob.style.transform = 'translate(0px, 0px)';
    this.touch.fire.classList.remove('is-pressed');
  }

  getState(): InputRuntimeState {
    this.pollGamepad();
    if (!this.opts.getEnabled()) return { dir: -1, fire: false };

    const keyboardDir = this.dirOrder.length > 0 ? this.dirOrder[this.dirOrder.length - 1].dir : -1;
    const dir: Dir | -1 = this.touchDir ?? (keyboardDir >= 0 ? keyboardDir : (this.padDir ?? -1));
    const fire = this.firePointers.size > 0 || this.fireKeys.size > 0 || this.padFire;
    return { dir, fire };
  }

  // ---------------------------------------------------------------- keyboard

  private handleKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }

    if (event.defaultPrevented) return;

    this.opts.onAnyInteraction();
    if (!this.opts.getEnabled()) return;

    const dir = DIR_BY_CODE[event.code];
    if (dir !== undefined) {
      event.preventDefault();
      if (!event.repeat) {
        this.dirOrder = this.dirOrder.filter((item) => item.code !== event.code);
        this.dirOrder.push({ code: event.code, dir });
      }
      return;
    }

    if (FIRE_CODES.has(event.code)) {
      event.preventDefault();
      this.fireKeys.add(event.code);
      return;
    }

    if (PAUSE_CODES.has(event.code)) {
      event.preventDefault();
      if (!event.repeat) this.opts.onPauseRequest();
    }
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.dirOrder = this.dirOrder.filter((item) => item.code !== event.code);
    this.fireKeys.delete(event.code);
  };

  private handleBlur = (): void => {
    this.dirOrder = [];
    this.fireKeys.clear();
    this.touchDir = null;
    this.firePointers.clear();
    this.joyPointerId = null;
    this.padDir = null;
    this.padFire = false;
    this.touch.knob.style.transform = 'translate(0px, 0px)';
    this.touch.fire.classList.remove('is-pressed');
  };

  // ------------------------------------------------------------------- touch

  private preventDefault = (event: Event): void => {
    event.preventDefault();
  };

  private updateJoystick(event: PointerEvent): void {
    const rect = this.touch.pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const max = rect.width * 0.3;
    let dx = event.clientX - cx;
    let dy = event.clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > max && len > 0) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    this.touch.knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;

    const deadzone = Math.max(10, max * 0.26);
    if (Math.hypot(dx, dy) < deadzone) {
      this.touchDir = null;
      return;
    }
    if (Math.abs(dx) >= Math.abs(dy)) this.touchDir = dx > 0 ? 1 : 3;
    else this.touchDir = dy > 0 ? 2 : 0;
  }

  private handleJoyDown = (event: PointerEvent): void => {
    this.opts.onAnyInteraction();
    if (!this.opts.getEnabled()) return;
    event.preventDefault();
    this.joyPointerId = event.pointerId;
    this.touch.pad.classList.add('is-active');
    try {
      this.touch.pad.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointers in tests may not support capture; pointer events still work.
    }
    this.updateJoystick(event);
  };

  private handleJoyMove = (event: PointerEvent): void => {
    if (this.joyPointerId !== event.pointerId || !this.opts.getEnabled()) return;
    event.preventDefault();
    this.updateJoystick(event);
  };

  private handleJoyEnd = (event: PointerEvent): void => {
    if (this.joyPointerId !== event.pointerId) return;
    this.joyPointerId = null;
    this.touchDir = null;
    this.touch.pad.classList.remove('is-active');
    this.touch.knob.style.transform = 'translate(0px, 0px)';
  };

  private handleFireDown = (event: PointerEvent): void => {
    this.opts.onAnyInteraction();
    if (!this.opts.getEnabled()) return;
    event.preventDefault();
    this.firePointers.add(event.pointerId);
    this.touch.fire.classList.add('is-pressed');
    try {
      this.touch.fire.setPointerCapture(event.pointerId);
    } catch {
      // See handleJoyDown.
    }
  };

  private handleFireEnd = (event: PointerEvent): void => {
    this.firePointers.delete(event.pointerId);
    if (this.firePointers.size === 0) this.touch.fire.classList.remove('is-pressed');
  };

  // ----------------------------------------------------------------- gamepad

  private pollGamepad(): void {
    let pad: Gamepad | null = null;
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const candidate of pads) {
        if (candidate && candidate.connected) {
          pad = candidate;
          break;
        }
      }
    } catch {
      pad = null;
    }

    if (!pad) {
      this.padDir = null;
      this.padFire = false;
      this.padPauseHeld = false;
      return;
    }

    const pressed = (index: number): boolean => Boolean(pad?.buttons[index]?.pressed);
    if (!this.opts.getEnabled()) {
      this.padDir = null;
      this.padFire = false;
      this.padPauseHeld = pressed(9);
      return;
    }

    const ax = pad.axes[0] ?? 0;
    const ay = pad.axes[1] ?? 0;
    let dir: Dir | null = null;
    if (pressed(12) || ay < -0.5) dir = 0;
    else if (pressed(15) || ax > 0.5) dir = 1;
    else if (pressed(13) || ay > 0.5) dir = 2;
    else if (pressed(14) || ax < -0.5) dir = 3;
    this.padDir = dir;
    this.padFire = pressed(0) || pressed(7);

    const pause = pressed(9);
    if (pause && !this.padPauseHeld) this.opts.onPauseRequest();
    this.padPauseHeld = pause;
  }
}