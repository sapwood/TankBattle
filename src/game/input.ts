import type { Dir } from './types';

export interface InputRuntimeState {
  dir: Dir | -1;
  fire: boolean;
}

export interface InputOptions {
  getEnabled: () => boolean;
  onPauseRequest: () => void;
  onAnyInteraction: () => void;
  /** 1 for solo play, 2 for local co-op (defaults to 1). */
  getPlayerCount?: () => number;
}

export interface TouchElements {
  deck: HTMLElement;
  pad: HTMLElement;
  knob: HTMLElement;
  fire: HTMLElement;
}

const WASD_DIR: Record<string, Dir> = {
  KeyW: 0,
  KeyD: 1,
  KeyS: 2,
  KeyA: 3,
};

const ARROW_DIR: Record<string, Dir> = {
  ArrowUp: 0,
  ArrowRight: 1,
  ArrowDown: 2,
  ArrowLeft: 3,
};

const P1_FIRE_CODES = new Set(['Space', 'KeyJ', 'KeyF']);
const P2_FIRE_CODES = new Set(['Enter', 'NumpadEnter', 'Numpad0', 'ShiftRight', 'Slash']);
const PAUSE_CODES = new Set(['Escape', 'KeyP']);

interface PadState {
  dir: Dir | null;
  fire: boolean;
}

/**
 * Single source of truth for gameplay input. Maps keyboard, touch and gamepad
 * into the same { dir, fire } action shape consumed by the simulation.
 *
 * Solo: arrows or WASD + Space/J/F.
 * Co-op: P1 uses WASD + Space/F/J, P2 uses arrow keys + Enter/Numpad0/Right Shift.
 * Touch drives P1; connected gamepads map to P1 then P2.
 */
export class InputManager {
  private readonly opts: InputOptions;
  private readonly touch: TouchElements;

  private dirOrders: Array<Array<{ code: string; dir: Dir }>> = [[], []];
  private fireKeys: Array<Set<string>> = [new Set(), new Set()];
  private touchDir: Dir | null = null;
  private firePointers = new Set<number>();
  private joyPointerId: number | null = null;

  private padStates: PadState[] = [
    { dir: null, fire: false },
    { dir: null, fire: false },
  ];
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
    this.dirOrders = [[], []];
    this.fireKeys = [new Set(), new Set()];
    this.touchDir = null;
    this.firePointers.clear();
    this.joyPointerId = null;
    this.padStates = [
      { dir: null, fire: false },
      { dir: null, fire: false },
    ];
    this.padPauseHeld = false;
    this.touch.pad.classList.remove('is-active');
    this.touch.knob.style.transform = 'translate(0px, 0px)';
    this.touch.fire.classList.remove('is-pressed');
  }

  private playerCount(): number {
    const n = this.opts.getPlayerCount?.() ?? 1;
    return n >= 2 ? 2 : 1;
  }

  /** Per-player input states for the active player count (1 solo, 2 co-op). */
  getStates(): InputRuntimeState[] {
    this.pollGamepads();
    const count = this.playerCount();
    if (!this.opts.getEnabled()) {
      return Array.from({ length: count }, () => ({ dir: -1, fire: false }));
    }

    const states: InputRuntimeState[] = [];
    for (let i = 0; i < count; i++) {
      const order = this.dirOrders[i];
      const keyboardDir = order.length > 0 ? order[order.length - 1].dir : -1;
      const pad = this.padStates[i];
      const dir: Dir | -1 =
        i === 0
          ? (this.touchDir ?? (keyboardDir >= 0 ? keyboardDir : (pad.dir ?? -1)))
          : (keyboardDir >= 0 ? keyboardDir : (pad.dir ?? -1));
      const fire =
        this.fireKeys[i].size > 0 ||
        pad.fire ||
        (i === 0 && (this.firePointers.size > 0 || this.fireKeys[0].size > 0));
      states.push({ dir, fire });
    }
    return states;
  }

  /** Player 1 state (convenience for solo callers). */
  getState(): InputRuntimeState {
    return this.getStates()[0];
  }

  // ---------------------------------------------------------------- keyboard

  private resolveKey(code: string): { player: 0 | 1; dir?: Dir; fire?: boolean } | null {
    const coop = this.playerCount() === 2;

    if (PAUSE_CODES.has(code)) return null;

    if (!coop) {
      const dir = WASD_DIR[code] ?? ARROW_DIR[code];
      if (dir !== undefined) return { player: 0, dir };
      if (P1_FIRE_CODES.has(code)) return { player: 0, fire: true };
      return null;
    }

    const p1Dir = WASD_DIR[code];
    if (p1Dir !== undefined) return { player: 0, dir: p1Dir };
    if (P1_FIRE_CODES.has(code)) return { player: 0, fire: true };

    const p2Dir = ARROW_DIR[code];
    if (p2Dir !== undefined) return { player: 1, dir: p2Dir };
    if (P2_FIRE_CODES.has(code)) return { player: 1, fire: true };
    return null;
  }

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

    if (PAUSE_CODES.has(event.code)) {
      event.preventDefault();
      if (!event.repeat) this.opts.onPauseRequest();
      return;
    }

    const mapped = this.resolveKey(event.code);
    if (!mapped) return;
    event.preventDefault();
    if (mapped.dir !== undefined) {
      if (!event.repeat) {
        const order = this.dirOrders[mapped.player];
        this.dirOrders[mapped.player] = order.filter((item) => item.code !== event.code);
        this.dirOrders[mapped.player].push({ code: event.code, dir: mapped.dir });
      }
      return;
    }
    if (mapped.fire) this.fireKeys[mapped.player].add(event.code);
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    for (let i = 0; i < 2; i++) {
      this.dirOrders[i] = this.dirOrders[i].filter((item) => item.code !== event.code);
      this.fireKeys[i].delete(event.code);
    }
  };

  private handleBlur = (): void => {
    this.dirOrders = [[], []];
    this.fireKeys = [new Set(), new Set()];
    this.touchDir = null;
    this.firePointers.clear();
    this.joyPointerId = null;
    this.padStates = [
      { dir: null, fire: false },
      { dir: null, fire: false },
    ];
    this.padPauseHeld = false;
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

  private pollGamepads(): void {
    let pads: Array<Gamepad | null> = [];
    try {
      const raw = navigator.getGamepads ? navigator.getGamepads() : [];
      pads = Array.from(raw).filter((candidate): candidate is Gamepad => Boolean(candidate?.connected));
    } catch {
      pads = [];
    }

    const count = this.playerCount();
    for (let i = 0; i < 2; i++) {
      const pad = pads[i] ?? null;
      const state = this.padStates[i];
      if (!pad || !this.opts.getEnabled()) {
        state.dir = null;
        state.fire = false;
        continue;
      }
      const pressed = (index: number): boolean => Boolean(pad.buttons[index]?.pressed);
      if (i >= count) {
        state.dir = null;
        state.fire = false;
        continue;
      }
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      let dir: Dir | null = null;
      if (pressed(12) || ay < -0.5) dir = 0;
      else if (pressed(15) || ax > 0.5) dir = 1;
      else if (pressed(13) || ay > 0.5) dir = 2;
      else if (pressed(14) || ax < -0.5) dir = 3;
      state.dir = dir;
      state.fire = pressed(0) || pressed(7);
    }

    let pause = false;
    for (const pad of pads) {
      if (pad?.buttons[9]?.pressed) {
        pause = true;
        break;
      }
    }
    if (pause && !this.padPauseHeld && this.opts.getEnabled()) this.opts.onPauseRequest();
    this.padPauseHeld = pause;
  }
}