// Owner: P7 — stub from skeleton (a placeholder canvas; the 5-level map ladder of §7.4.8 is P7's).
import { RENDER } from '../config.js';

const LEVELS = ['Here', 'Your rounds', 'Ostrevane', 'Trantor', 'The Empire'];

/**
 * The map (M). Wheel or + / − moves through the 5 zoom levels.
 * API: open(), close(), toggle(), isOpen, zoom(direction), draw().
 */
export class MapView {
  constructor(game, root) {
    this.game = game;
    this.level = 0;
    this.element = document.createElement('div');
    this.element.className = 'panel';
    this.element.id = 'panel-map';
    this.element.hidden = true;
    this.element.innerHTML = `
      <div class="panel-head"><h2 data-title>Map</h2><button class="close" data-close-map>Esc</button></div>
      <div class="panel-body"><canvas width="640" height="420"></canvas><p class="map-footer" data-footer></p></div>`;
    root.append(this.element);
    this.canvas = this.element.querySelector('canvas');
    this.element.querySelector('[data-close-map]').addEventListener('click', () => this.close());
    this.canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.zoom(Math.sign(event.deltaY));
    }, { passive: false });
  }

  get isOpen() {
    return !this.element.hidden;
  }

  open() {
    this.element.hidden = false;
    this.draw();
    this.game.bus.emit('ui:panel', { name: 'map', open: true });
  }

  close() {
    if (!this.isOpen) return;
    this.element.hidden = true;
    this.game.bus.emit('ui:panel', { name: 'map', open: false });
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  /** +1 zooms out a level (toward the Empire), −1 back in. */
  zoom(direction) {
    this.level = Math.max(0, Math.min(RENDER.mapLevels - 1, this.level + Math.sign(direction)));
    this.draw();
  }

  draw() {
    if (!this.isOpen) return;
    const g = this.canvas.getContext('2d');
    const { width, height } = this.canvas;
    g.fillStyle = '#0d0e10';
    g.fillRect(0, 0, width, height);
    g.strokeStyle = '#3a3830';
    g.strokeRect(0.5, 0.5, width - 1, height - 1);
    g.fillStyle = '#d9b36a';
    g.font = '600 18px system-ui, sans-serif';
    g.fillText(`L${this.level} · ${LEVELS[this.level]}`, 18, 32);
    g.fillStyle = '#8a8476';
    g.font = '14px ui-monospace, Menlo, Consolas, monospace';
    g.fillText('(map not built yet — wheel or + / − to change level)', 18, 60);
    this.element.querySelector('[data-title]').textContent = `Map · ${LEVELS[this.level]}`;
    this.element.querySelector('[data-footer]').textContent = '';
  }
}
