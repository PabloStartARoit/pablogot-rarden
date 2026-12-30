export interface InputState {
  dx: number;
  dy: number;
  dragDeltaX: number;
  dragDeltaY: number;
  fire: boolean;
  laser: boolean;
  bombPressed: boolean;
  startPressed: boolean;
  coinPressed: boolean;
  pausePressed: boolean;
  helpPressed: boolean;
  upPressed: boolean;
  downPressed: boolean;
  leftPressed: boolean;
  rightPressed: boolean;
  confirmPressed: boolean;
  touchActive: boolean;
  pointerTap: { x: number; y: number } | null;
}

export class InputController {
  private keys = new Set<string>();
  private justKeys = new Set<string>();
  private touchLaser = false;
  private touchBomb = false;
  private touchCoin = false;
  private touchPause = false;
  private activePointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pendingDragX = 0;
  private pendingDragY = 0;
  private pendingTap: { x: number; y: number } | null = null;
  private pointerDownPos = { x: 0, y: 0, moved: false };
  private isTouchDevice = false;
  private prevGamepadBtns: boolean[] = [];

  private canvas: HTMLCanvasElement;
  private getLogicalSize: () => { w: number; h: number };
  private onFirstGesture: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    getLogicalSize: () => { w: number; h: number },
    onFirstGesture: () => void
  ) {
    this.canvas = canvas;
    this.getLogicalSize = getLogicalSize;
    this.onFirstGesture = onFirstGesture;
    this.bindEvents();
  }

  private bindEvents(): void {
    const unlock = () => this.onFirstGesture();
    window.addEventListener('touchstart', unlock, { passive: true });
    window.addEventListener('touchend', unlock, { passive: true });
    window.addEventListener('click', unlock, { passive: true });

    window.addEventListener('keydown', (e) => {
      this.onFirstGesture();
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!this.keys.has(e.code)) {
        this.justKeys.add(e.code);
      }
      this.keys.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    const clearAllInputs = () => {
      this.keys.clear();
      this.touchLaser = false;
      this.activePointerId = null;
      document.getElementById('btn-laser')?.classList.remove('active');
    };

    window.addEventListener('blur', clearAllInputs);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) clearAllInputs();
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      this.onFirstGesture();
      if (e.pointerType === 'touch') {
        this.isTouchDevice = true;
      }
      if (e.isPrimary || this.activePointerId === null) {
        this.activePointerId = e.pointerId;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.pointerDownPos = { x: e.clientX, y: e.clientY, moved: false };
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.activePointerId) return;
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const { w, h } = this.getLogicalSize();
      const dxClient = e.clientX - this.lastPointerX;
      const dyClient = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 6) {
        this.pointerDownPos.moved = true;
      }
      this.pendingDragX += (dxClient / rect.width) * w;
      this.pendingDragY += (dyClient / rect.height) * h;
    });

    const releasePointer = (e: PointerEvent) => {
      if (e.pointerId !== this.activePointerId) return;
      if (!this.pointerDownPos.moved) {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const { w, h } = this.getLogicalSize();
          this.pendingTap = {
            x: ((e.clientX - rect.left) / rect.width) * w,
            y: ((e.clientY - rect.top) / rect.height) * h,
          };
        }
      }
      this.activePointerId = null;
    };

    window.addEventListener('pointerup', releasePointer, { capture: true });
    window.addEventListener('pointercancel', releasePointer, { capture: true });

    const btnLaser = document.getElementById('btn-laser');
    const btnBomb = document.getElementById('btn-bomb');
    const btnCoin = document.getElementById('btn-coin');
    const btnPause = document.getElementById('btn-pause');

    if (btnLaser) {
      btnLaser.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.onFirstGesture();
        this.touchLaser = true;
        btnLaser.classList.add('active');
        try {
          btnLaser.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      });
      const upLaser = (e: PointerEvent) => {
        e.stopPropagation();
        this.touchLaser = false;
        btnLaser.classList.remove('active');
      };
      btnLaser.addEventListener('pointerup', upLaser);
      btnLaser.addEventListener('pointercancel', upLaser);
      btnLaser.addEventListener('lostpointercapture', upLaser);
    }
    if (btnBomb) {
      btnBomb.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.onFirstGesture();
        this.touchBomb = true;
      });
    }
    if (btnCoin) {
      btnCoin.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.onFirstGesture();
        this.touchCoin = true;
      });
    }
    if (btnPause) {
      btnPause.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.onFirstGesture();
        this.touchPause = true;
      });
    }
  }

  public isTouchActive(): boolean {
    return this.isTouchDevice;
  }

  public poll(autoFire: boolean): InputState {
    let dx = 0;
    let dy = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) dx -= 1;
    if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) dx += 1;
    if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) dy -= 1;
    if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) dy += 1;

    let gpFire = false;
    let gpLaser = false;
    let gpBomb = false;
    let gpStart = false;
    let pad: Gamepad | null = null;
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      pad = pads[0] ?? null;
    } catch {
      pad = null;
    }
    if (pad) {
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      if (Math.abs(ax) > 0.25) dx += Math.sign(ax);
      if (Math.abs(ay) > 0.25) dy += Math.sign(ay);
      if (pad.buttons[14]?.pressed) dx -= 1;
      if (pad.buttons[15]?.pressed) dx += 1;
      if (pad.buttons[12]?.pressed) dy -= 1;
      if (pad.buttons[13]?.pressed) dy += 1;

      const b0 = !!pad.buttons[0]?.pressed;
      const b1 = !!pad.buttons[1]?.pressed;
      const b2 = !!pad.buttons[2]?.pressed;
      const b9 = !!pad.buttons[9]?.pressed;
      gpFire = b0;
      gpLaser = b2;
      gpBomb = b1 && !this.prevGamepadBtns[1];
      gpStart = b9 && !this.prevGamepadBtns[9];
      this.prevGamepadBtns = [b0, b1, b2, false, false, false, false, false, false, b9];
    }

    dx = Math.max(-1, Math.min(1, dx));
    dy = Math.max(-1, Math.min(1, dy));

    const laser =
      this.keys.has('KeyK') ||
      this.keys.has('KeyX') ||
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.touchLaser ||
      gpLaser;

    const manualFire =
      this.keys.has('Space') ||
      this.keys.has('KeyJ') ||
      this.keys.has('KeyZ') ||
      gpFire ||
      this.activePointerId !== null;

    const fire = !laser && (autoFire || manualFire);

    const bombPressed =
      this.justKeys.has('KeyL') ||
      this.justKeys.has('KeyC') ||
      this.justKeys.has('KeyB') ||
      this.touchBomb ||
      gpBomb;

    const startPressed =
      this.justKeys.has('Enter') ||
      this.justKeys.has('Digit1') ||
      gpStart;

    const coinPressed = this.justKeys.has('Digit5') || this.justKeys.has('KeyQ') || this.touchCoin;
    const pausePressed = this.justKeys.has('KeyP') || this.justKeys.has('Escape') || this.touchPause;
    const helpPressed = this.justKeys.has('KeyH') || this.justKeys.has('Slash');
    const upPressed = this.justKeys.has('ArrowUp') || this.justKeys.has('KeyW');
    const downPressed = this.justKeys.has('ArrowDown') || this.justKeys.has('KeyS');
    const leftPressed = this.justKeys.has('ArrowLeft') || this.justKeys.has('KeyA');
    const rightPressed = this.justKeys.has('ArrowRight') || this.justKeys.has('KeyD');
    const confirmPressed =
      startPressed ||
      this.justKeys.has('Space') ||
      this.justKeys.has('KeyJ') ||
      this.justKeys.has('KeyZ');

    const dragDeltaX = this.pendingDragX;
    const dragDeltaY = this.pendingDragY;
    const pointerTap = this.pendingTap;

    this.pendingDragX = 0;
    this.pendingDragY = 0;
    this.pendingTap = null;
    this.justKeys.clear();
    this.touchBomb = false;
    this.touchCoin = false;
    this.touchPause = false;

    return {
      dx,
      dy,
      dragDeltaX,
      dragDeltaY,
      fire,
      laser,
      bombPressed,
      startPressed,
      coinPressed,
      pausePressed,
      helpPressed,
      upPressed,
      downPressed,
      leftPressed,
      rightPressed,
      confirmPressed,
      touchActive: this.isTouchDevice,
      pointerTap,
    };
  }
}
