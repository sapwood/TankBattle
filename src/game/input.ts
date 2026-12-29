export interface RawInputState {
  throttle: number;
  steer: number;
  fire: boolean;
  manualAim: boolean;
  aimNdcX: number;
  aimNdcY: number;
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

const PAUSE_CODES = new Set(['Escape', 'KeyP']);

const THROTTLE_UP = new Set(['KeyW', 'ArrowUp']);
const THROTTLE_DOWN = new Set(['KeyS', 'ArrowDown']);
const STEER_LEFT = new Set(['KeyA', 'ArrowLeft']);
const STEER_RIGHT = new Set(['KeyD', 'ArrowRight']);
const FIRE_CODES = new Set(['Space', 'KeyJ']);

const EDGE = 0.16;

function applyDeadzone(value: number): number {
  if (Math.abs(value) < EDGE) return 0;
  const sign = Math.sign(value);
  return sign * Math.min(1, (Math.abs(value) - EDGE) / (1 - EDGE));
}

/**
 * Input for the third-person 3D tank: continuous throttle/steer, keyboard + touch
 * joystick + gamepad driving, mouse cursor aiming and mouse/keyboard/touch firing.
 * Aim coordinates are screen-space NDC; main.ts turns them into a terrain point.
 */
export class InputManager {
  private readonly opts: InputOptions;
  private readonly touch: TouchElements;
  private readonly canvas: HTMLCanvasElement;

  private keys = new Set<string>();
  private joyPointerId: number | null = null;
  private joyActive = false;
  private joyThrottle = 0;
  private joySteer = 0;
  private firePointers = new Set<number>();

  private padThrottle = 0;
  private padSteer = 0;
  private padFire = false;
  private padPauseHeld = false;

  private mouseFiring = false;
  private mouseInside = false;
  private mouseMoved = false;
  private preferManualAim = true;
  private mouseNdcX = 0;
  private mouseNdcY = 0;

  constructor(touch: TouchElements, canvas: HTMLCanvasElement, opts: InputOptions) {
    this.touch = touch;
    this.canvas = canvas;
    this.opts = opts;

    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('pointerup', this.handleWindowPointerUp);
    window.addEventListener('pointercancel', this.handleWindowPointerUp);

    this.canvas.addEventListener('pointermove', this.handleCanvasMove);
    this.canvas.addEventListener('pointerdown', this.handleCanvasDown);
    this.canvas.addEventListener('pointerleave', this.handleCanvasLeave);
    this.canvas.addEventListener('contextmenu', this.preventDefault);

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

  reset(): void {
    this.keys.clear();
    this.joyPointerId = null;
    this.joyActive = false;
    this.joyThrottle = 0;
    this.joySteer = 0;
    this.firePointers.clear();
    this.padThrottle = 0;
    this.padSteer = 0;
    this.padFire = false;
    this.padPauseHeld = false;
    this.mouseFiring = false;
    this.mouseInside = false;
    this.touch.pad.classList.remove('is-active');
    this.touch.knob.style.transform = 'translate(0px, 0px)';
    this.touch.fire.classList.remove('is-pressed');
  }

  getState(): RawInputState {
    this.pollGamepad();
    if (!this.opts.getEnabled()) {
      return { throttle: 0, steer: 0, fire: false, manualAim: false, aimNdcX: 0, aimNdcY: 0 };
    }

    let throttle = 0;
    let steer = 0;
    for (const code of this.keys) {
      if (THROTTLE_UP.has(code)) throttle += 1;
      if (THROTTLE_DOWN.has(code)) throttle -= 1;
      if (STEER_LEFT.has(code)) steer += 1;
      if (STEER_RIGHT.has(code)) steer -= 1;
    }
    if (throttle !== 0 || steer !== 0) {
      throttle = Math.max(-1, Math.min(1, throttle));
      steer = Math.max(-1, Math.min(1, steer));
    } else if (this.joyActive) {
      throttle = this.joyThrottle;
      steer = this.joySteer;
    } else {
      throttle = this.padThrottle;
      steer = this.padSteer;
    }

    const fire =
      this.mouseFiring || this.firePointers.size > 0 || this.padFire || [...this.keys].some((c) => FIRE_CODES.has(c));

    return {
      throttle,
      steer,
      fire,
      manualAim: this.preferManualAim && this.mouseMoved && this.mouseInside,
      aimNdcX: this.mouseNdcX,
      aimNdcY: this.mouseNdcY,
    };
  }

  // ---------------------------------------------------------------- keyboard

  private isTypingTarget(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    return Boolean(
      el &&
        (el.tagName === 'INPUT' ||
          el.tagName === 'TEXTAREA' ||
          el.tagName === 'SELECT' ||
          el.isContentEditable),
    );
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (this.isTypingTarget(event.target)) return;
    if (event.defaultPrevented) return;
    this.opts.onAnyInteraction();
    if (!this.opts.getEnabled()) return;

    if (PAUSE_CODES.has(event.code)) {
      event.preventDefault();
      if (!event.repeat) this.opts.onPauseRequest();
      return;
    }

    if (
      THROTTLE_UP.has(event.code) ||
      THROTTLE_DOWN.has(event.code) ||
      STEER_LEFT.has(event.code) ||
      STEER_RIGHT.has(event.code) ||
      FIRE_CODES.has(event.code)
    ) {
      event.preventDefault();
      this.keys.add(event.code);
    }
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.firePointers.clear();
    this.joyPointerId = null;
    this.joyActive = false;
    this.joyThrottle = 0;
    this.joySteer = 0;
    this.padThrottle = 0;
    this.padSteer = 0;
    this.padFire = false;
    this.mouseFiring = false;
    this.mouseInside = false;
    this.touch.knob.style.transform = 'translate(0px, 0px)';
    this.touch.fire.classList.remove('is-pressed');
  };

  // ------------------------------------------------------------------- mouse

  private updateMouseNdc(event: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.mouseNdcX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.mouseNdcY = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private handleCanvasMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return;
    this.updateMouseNdc(event);
    this.mouseMoved = true;
    this.mouseInside = true;
    this.preferManualAim = true;
  };

  private handleCanvasDown = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return;
    this.opts.onAnyInteraction();
    if (event.button !== 0) return;
    event.preventDefault();
    this.updateMouseNdc(event);
    this.mouseMoved = true;
    this.mouseInside = true;
    this.preferManualAim = true;
    if (!this.opts.getEnabled()) return;
    this.mouseFiring = true;
  };

  private handleCanvasLeave = (): void => {
    if (!this.mouseFiring) this.mouseInside = false;
  };

  private handleWindowPointerUp = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return;
    this.mouseFiring = false;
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

    const nx = dx / max;
    const ny = dy / max;
    const norm = Math.hypot(nx, ny);
    const dead = 0.22;
    if (norm < dead) {
      this.joyThrottle = 0;
      this.joySteer = 0;
      return;
    }
    // Push up = forward, push left = steer left (+1).
    this.joyThrottle = Math.max(-1, Math.min(1, -ny));
    this.joySteer = Math.max(-1, Math.min(1, -nx));
  }

  private handleJoyDown = (event: PointerEvent): void => {
    this.opts.onAnyInteraction();
    if (!this.opts.getEnabled()) return;
    event.preventDefault();
    this.joyPointerId = event.pointerId;
    this.joyActive = true;
    this.preferManualAim = false;
    this.touch.pad.classList.add('is-active');
    try {
      this.touch.pad.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointers in tests may not support capture.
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
    this.joyActive = false;
    this.joyThrottle = 0;
    this.joySteer = 0;
    this.touch.pad.classList.remove('is-active');
    this.touch.knob.style.transform = 'translate(0px, 0px)';
  };

  private handleFireDown = (event: PointerEvent): void => {
    this.opts.onAnyInteraction();
    if (!this.opts.getEnabled()) return;
    event.preventDefault();
    this.preferManualAim = false;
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
      this.padThrottle = 0;
      this.padSteer = 0;
      this.padFire = false;
      this.padPauseHeld = false;
      return;
    }

    const pressed = (index: number): boolean => Boolean(pad?.buttons[index]?.pressed);
    if (!this.opts.getEnabled()) {
      this.padThrottle = 0;
      this.padSteer = 0;
      this.padFire = false;
      this.padPauseHeld = pressed(9);
      return;
    }

    const ax = pad.axes[0] ?? 0;
    const ay = pad.axes[1] ?? 0;
    const stickThrottle = Math.abs(ay) > 0.18 ? -ay : 0;
    const stickSteer = Math.abs(ax) > 0.18 ? -ax : 0;
    const dpadThrottle = pressed(12) ? 1 : pressed(13) ? -1 : 0;
    const dpadSteer = pressed(14) ? 1 : pressed(15) ? -1 : 0;
    this.padThrottle = applyDeadzone(dpadThrottle !== 0 ? dpadThrottle : stickThrottle);
    this.padSteer = applyDeadzone(dpadSteer !== 0 ? dpadSteer : stickSteer);
    this.padFire = pressed(0) || pressed(7);
    if (Math.abs(this.padThrottle) > 0 || Math.abs(this.padSteer) > 0 || this.padFire) {
      this.preferManualAim = false;
    }

    const pause = pressed(9);
    if (pause && !this.padPauseHeld) this.opts.onPauseRequest();
    this.padPauseHeld = pause;
  }
}