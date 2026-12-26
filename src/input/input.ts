import type { FeelTuning } from '../data/tuning';
import { clamp, ease } from '../sim/math';
import { noTrigger, type Trigger } from '../sim/combat';
import { neutralControls, type Controls } from '../sim/pilot';

export type Device = 'mouse' | 'keyboard' | 'gamepad';
export type Action = 'restart' | 'pause' | 'expert' | 'panel' | 'view' | 'fullscreen' | 'target' | 'focus' | 'free' | 'cover' | 'wingmanMissiles' | 'weapon' | 'weaponBack' | `weapon${1 | 2 | 3 | 4 | 5}` | 'any';

/** A full sideways swipe yaws this many times harder than Q/E, still well short of an A/D turn. */
const MOUSE_YAW = 3;

/** Wingman orders, on Ace Combat 8's keys and D-pad directions. */
const ORDER_KEYS: Record<string, Action> = { ArrowUp: 'focus', ArrowLeft: 'free', ArrowDown: 'cover', ArrowRight: 'wingmanMissiles' };
const ORDER_PAD: [number, Action][] = [[12, 'focus'], [14, 'free'], [13, 'cover'], [15, 'wingmanMissiles']];

const GAME_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'KeyC', 'KeyZ', 'KeyF']);
const deadzone = (v: number): number => (Math.abs(v) < 0.12 ? 0 : (Math.sign(v) * (Math.abs(v) - 0.12)) / 0.88);

/**
 * Turns mouse movement along one axis into a stick that springs back to the centre.
 * Up and down pitches. Sideways only points the nose: banking and hard turns are A/D's job.
 * `curve` above 1 makes small movements gentler than big ones.
 */
export class MouseAxis {
  private push = 0; // -1..1, before the curve
  private smooth = 0;

  constructor(private curve: number) {}

  reset(): void { this.push = this.smooth = 0; }

  update(pixels: number, sensitivity: number, dt: number): number {
    this.push = clamp(this.push * (1 - ease(dt, 0.35)) + pixels * 0.003 * sensitivity, -1, 1);
    // Gentle near the centre for aiming, full strength on a big swipe.
    const curved = Math.sign(this.push) * Math.abs(this.push) ** this.curve;
    this.smooth += (curved - this.smooth) * ease(dt, 0.05);
    if (pixels === 0 && Math.abs(this.smooth) < 0.01) this.smooth = 0;
    return this.smooth;
  }
}

/** Reads mouse, keyboard and gamepad and produces one Controls object. */
export class Input {
  device: Device = 'keyboard';
  controls: Controls = neutralControls();
  lookX = 0;
  lookY = 0;

  /** Flying, not in a menu: Ctrl belongs to the game, so Ctrl+S, Ctrl+R and the like must not reach the browser.
   * No page can stop Ctrl+W, T and N outside full screen; main.ts makes the browser ask before closing. */
  active = false;

  trigger: Trigger = noTrigger();
  /** Target button held: look at the target. */
  focus = false;
  private focusTime = 0;
  private mouseButtons = 0;

  private keys = new Set<string>();
  private mouseX = 0;
  private mouseY = 0;
  private mousePitch = new MouseAxis(1.6);
  private mouseTurn = new MouseAxis(1.1);
  private keyX = 0;
  private keyY = 0;
  private freeX = 0;
  private freeY = 0;
  private padButtons: boolean[] = [];

  constructor(private canvas: HTMLElement, private feel: FeelTuning, private onAction: (a: Action) => void) {
    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).closest?.('input, select, textarea, button, summary')) return;
      if (GAME_KEYS.has(e.code) || (e.ctrlKey && this.active)) e.preventDefault();
      if (e.repeat || e.metaKey || e.altKey || (e.ctrlKey && !this.active)) return;
      this.keys.add(e.code);
      if (e.code === 'KeyR') onAction('restart');
      else if (e.code === 'KeyP') onAction('pause');
      else if (e.code === 'KeyL') this.trigger.missile = true;
      else if (e.code === 'KeyX') this.trigger.flares = true;
      else if (ORDER_KEYS[e.code]) onAction(ORDER_KEYS[e.code]);
      else if (e.code === 'KeyG') onAction('weapon');
      else if (/^Digit[1-5]$/.test(e.code)) onAction(`weapon${e.code[5]}` as Action);
      else if (e.code === 'KeyB') onAction('expert');
      else if (e.code === 'KeyO') onAction('panel');
      else if (e.code === 'KeyV') onAction('view');
      else if (e.code === 'Enter') onAction('fullscreen');
      else if (e.code !== 'Escape') onAction('any');
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouseButtons = 0; });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      this.mouseButtons = e.buttons;
      if (e.button === 2) this.trigger.missile = true;
      if (e.button === 1) e.preventDefault();
    });
    let wheel = 0;
    addEventListener('wheel', (e) => {
      if (e.ctrlKey && this.active) e.preventDefault(); // would zoom the page
      if (this.locked && e.timeStamp - wheel > 180) { wheel = e.timeStamp; onAction(e.deltaY < 0 ? 'weaponBack' : 'weapon'); }
    }, { passive: false });
    addEventListener('mouseup', (e) => { this.mouseButtons = e.buttons; });
    addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mouseX += e.movementX;
      this.mouseY += e.movementY;
    });
  }

  get locked(): boolean { return document.pointerLockElement === this.canvas; }

  /** Take the mouse. Fails quietly where the browser forbids it; the keyboard still works. */
  async grabMouse(): Promise<void> {
    try {
      // Raw movement, so Windows' pointer acceleration doesn't make fast swipes jump.
      await this.canvas.requestPointerLock({ unadjustedMovement: true });
    } catch {
      try { await this.canvas.requestPointerLock(); } catch { /* keyboard and gamepad still work */ }
    }
  }

  /** Let go of the mouse stick. */
  resetMouse(): void { this.mousePitch.reset(); this.mouseTurn.reset(); }

  update(dt: number): Controls {
    const c = neutralControls();
    const down = (...codes: string[]): number => (codes.some((k) => this.keys.has(k)) ? 1 : 0);

    // Keys are on or off, so ramp them to behave more like a stick.
    const arrowX = clamp(down('KeyD') - down('KeyA'), -1, 1);
    const arrowY = clamp(down('KeyS') - down('KeyW'), -1, 1);
    this.keyX += (arrowX - this.keyX) * ease(dt, arrowX ? 0.09 : 0.05);
    this.keyY += (arrowY - this.keyY) * ease(dt, arrowY ? 0.09 : 0.05);
    if (Math.abs(this.keyX) < 0.02) this.keyX = 0;
    if (Math.abs(this.keyY) < 0.02) this.keyY = 0;

    const both = down('ShiftLeft', 'ShiftRight');
    const fast = Math.max(both, down('Space')), slow = Math.max(both, down('KeyC', 'ControlLeft', 'ControlRight'));
    c.yaw = down('KeyE') - down('KeyQ');
    c.stickX = this.keyX;
    c.stickY = this.feel.invertKeys ? -this.keyY : this.keyY;
    c.highG = fast === 1 && slow === 1;
    c.autopilot = down('KeyZ') === 1;
    c.throttle = fast ? 1 : slow ? 0 : 0.5;
    c.brake = slow && !fast ? 1 : 0;

    this.trigger.gun = down('KeyJ') === 1 || (this.mouseButtons & 1) === 1;
    let targeting = down('KeyT') === 1 || (this.mouseButtons & 4) === 4;

    this.readGamepad(c);
    if (this.padButtons[3]) targeting = true;
    // Tap to change target, hold to look at it.
    if (targeting) this.focusTime += dt;
    else { if (this.focusTime > 0 && this.focusTime < 0.25) this.onAction('target'); this.focusTime = 0; }
    this.focus = this.focusTime >= 0.25;

    const moved = this.mouseX !== 0 || this.mouseY !== 0;
    if (this.locked && this.device !== 'mouse' && (moved || this.device === 'keyboard')) {
      this.device = 'mouse';
      this.resetMouse();
    } else if (!this.locked && this.device === 'mouse') this.device = 'keyboard';

    if (this.device === 'mouse' && down('KeyF')) {
      this.lookX = this.freeX = clamp(this.freeX + this.mouseX * 0.002, -1, 1);
      this.lookY = this.freeY = clamp(this.freeY + this.mouseY * 0.002, -1, 1);
      this.mouseX = this.mouseY = 0;
    } else this.freeX = this.freeY = 0;

    if (this.device === 'mouse') {
      c.stickY = clamp(c.stickY + this.mousePitch.update(this.feel.invertMouse ? -this.mouseY : this.mouseY, this.feel.mousePitchSensitivity, dt), -1, 1);
      c.yaw += this.mouseTurn.update(this.mouseX, 1, dt) * MOUSE_YAW * this.feel.mouseTurnStrength;
    }
    // Type B: braking while steering hard is enough.
    if (this.feel.highGTypeB && c.brake > 0.5 && Math.hypot(c.stickX, c.stickY) > 0.6) c.highG = true;
    this.mouseX = this.mouseY = 0;
    c.expert = this.feel.expert;
    return (this.controls = c);
  }

  private readGamepad(c: Controls): void {
    const pad = navigator.getGamepads?.().find((p) => p && p.mapping === 'standard');
    this.lookX = this.lookY = 0;
    if (!pad) {
      this.padButtons = [];
      if (this.device === 'gamepad') this.device = 'keyboard';
      return;
    }
    const pressed = pad.buttons.map((b) => b.pressed);
    const tapped = (i: number): boolean => pressed[i] && !this.padButtons[i];
    if (tapped(1)) this.trigger.missile = true;
    if (pressed[0]) this.trigger.gun = true;
    if (pressed[10] && pressed[11] && !(this.padButtons[10] && this.padButtons[11])) this.trigger.flares = true;
    for (const [button, order] of ORDER_PAD) if (tapped(button)) this.onAction(order);
    if (tapped(2)) this.onAction('weapon');
    if (tapped(9)) this.onAction('pause');
    else if (tapped(8)) this.onAction('restart');
    else if (tapped(11) && !pressed[10]) this.onAction('view');
    else if (pressed.some((_, i) => tapped(i))) this.onAction('any');
    this.padButtons = pressed;

    const x = deadzone(pad.axes[0]), y = deadzone(pad.axes[1]);
    const gas = pad.buttons[7].value, brake = pad.buttons[6].value;
    if (Math.hypot(x, y) > 0.1 || gas > 0.1 || brake > 0.1) this.device = 'gamepad';
    if (this.device !== 'gamepad') return;

    c.stickX = x;
    c.stickY = this.feel.invertPad ? -y : y;
    c.yaw = (pressed[5] ? 1 : 0) - (pressed[4] ? 1 : 0);
    c.autopilot = pressed[4] && pressed[5];
    c.highG = gas > 0.5 && brake > 0.5;
    c.throttle = c.highG ? 1 : 0.5 + gas * 0.5 - brake * 0.5;
    c.brake = c.highG ? 0 : brake;
    this.lookX = deadzone(pad.axes[2]);
    this.lookY = deadzone(pad.axes[3]);
  }
}
