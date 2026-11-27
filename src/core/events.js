/** A tiny event bus. `on` returns a function that removes the listener. */
export class Emitter {
  constructor() {
    this.listeners = new Map(); // name → Set of callbacks
  }

  on(name, fn) {
    if (!this.listeners.has(name)) this.listeners.set(name, new Set());
    this.listeners.get(name).add(fn);
    return () => this.off(name, fn);
  }

  off(name, fn) {
    this.listeners.get(name)?.delete(fn);
  }

  emit(name, payload) {
    const set = this.listeners.get(name);
    if (!set) return;
    // Copy first, so a listener may remove itself while we iterate.
    for (const fn of [...set]) fn(payload);
  }
}
