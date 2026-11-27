// Owner: P7 — keyboard and mouse: held keys, presses, drag-to-look, the wheel.

const LOOK_KEY_SPEED = 260; // pixels-equivalent of mouse drag per second while an arrow key is held

/**
 * Keyboard and mouse. Held keys are polled; single presses go to listeners. There is no pointer lock:
 * dragging on the view looks around, so DOM panels stay clickable (§3).
 */
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.held = new Set();
    this.listeners = new Map(); // key code → [callbacks]
    this.onLook = () => {}; // (dx, dy) in pixels
    this.onZoom = () => {}; // (direction) +1 out, −1 in
    this.enabled = true; // false: movement and look are ignored (menus, skips, rides)
    this.dragging = false;

    window.addEventListener('keydown', (event) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return; // leave browser shortcuts alone
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
      if (event.repeat) return;
      this.held.add(event.code);
      for (const callback of this.listeners.get(event.code) ?? []) callback(event);
    });
    window.addEventListener('keyup', (event) => this.held.delete(event.code));
    window.addEventListener('blur', () => this.held.clear());

    canvas.addEventListener('pointerdown', (event) => {
      this.dragging = true;
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointerup', (event) => {
      this.dragging = false;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    });
    const stopDrag = () => {
      this.dragging = false;
    };
    canvas.addEventListener('pointercancel', stopDrag);
    canvas.addEventListener('lostpointercapture', stopDrag);
    canvas.addEventListener('pointermove', (event) => {
      // Clamp the odd huge jump (a pointer re-entering the window) so the view never whips round.
      if (this.dragging && this.enabled) this.onLook(Math.max(-80, Math.min(80, event.movementX)), Math.max(-80, Math.min(80, event.movementY)));
    });
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      if (this.enabled) this.onZoom(Math.sign(event.deltaY));
    }, { passive: false });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  /** Run `callback(event)` once each time the key goes down. Returns a function that removes it. */
  onPress(code, callback) {
    if (!this.listeners.has(code)) this.listeners.set(code, []);
    this.listeners.get(code).push(callback);
    return () => {
      const list = this.listeners.get(code);
      list.splice(list.indexOf(callback), 1);
    };
  }

  isHeld(...codes) {
    return this.enabled && codes.some((code) => this.held.has(code));
  }

  /** Movement intent: x is right(+)/left(−), y is forward(+)/back(−). Zero while disabled. */
  moveVector() {
    const x = (this.isHeld('KeyD') ? 1 : 0) - (this.isHeld('KeyA') ? 1 : 0);
    const y = (this.isHeld('KeyW') ? 1 : 0) - (this.isHeld('KeyS') ? 1 : 0);
    return { x, y };
  }

  get hurrying() {
    return this.isHeld('ShiftLeft', 'ShiftRight');
  }

  /** Start of each frame: arrow keys look around like a mouse drag. */
  poll(dt = 1 / 60) {
    const x = (this.isHeld('ArrowRight') ? 1 : 0) - (this.isHeld('ArrowLeft') ? 1 : 0);
    const y = (this.isHeld('ArrowDown') ? 1 : 0) - (this.isHeld('ArrowUp') ? 1 : 0);
    if (x || y) this.onLook(x * LOOK_KEY_SPEED * dt, y * LOOK_KEY_SPEED * dt);
  }
}
