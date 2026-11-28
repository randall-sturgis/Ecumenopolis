// Owner: P7 — the map ladder (§7.4.8): canvas 2D, five levels, each with a footer ratio.
//   L0 Here         a plan of the current place (walk area, hotspots, exits, you)
//   L1 Your rounds  the place graph with travel minutes; visited places lit, locked exits dashed
//   L2 Ostrevane    about 60 km across, the Ring Line's 140 stops, your stops; an inset of the 140 levels
//   L3 Trantor      an orthographic globe of ~800 seeded Voronoi sectors; Ostrevane a sliver, your rounds a speck
//   L4 The Empire   a spiral of faint points: 25,000,000 worlds
import { RENDER, CENSUS } from '../config.js';
import { big, level as levelText } from '../core/format.js';
import { PLACES } from '../data/places.js';
import * as SECTOR_DATA from '../data/sectors.js';
import { canUseExit } from '../sim/index.js';

const LEVELS = ['Here', 'Your rounds', 'Ostrevane', 'Trantor', 'The Empire'];
const INK = '#e9e4d8';
const DIM = '#8a8476';
const FAINT = 'rgba(233,228,216,0.16)';
const AMBER = '#e0a040';
const RED = '#d9573e';
const STEEL = '#8fa4b8';
const MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace';
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

// L1 layout: x across, y roughly by level (Upperside at the top, the sump at the bottom).
const ROUNDS = {
  upperside: [0.43, 0.06], overlook: [0.60, 0.13], kessendine: [0.90, 0.20], kessGate: [0.90, 0.40],
  exchange: [0.62, 0.32], lanternCell: [0.06, 0.30], lanternGallery: [0.20, 0.30], terraces: [0.82, 0.64],
  cell: [0.06, 0.55], hive: [0.20, 0.55], tallowRow: [0.38, 0.55], infirmary: [0.38, 0.78], junction: [0.60, 0.55],
  vatWorks: [0.72, 0.82], sump: [0.52, 0.92],
};
// Names in the sector list that are places inside Ostrevane, not neighbours.
const OWN_DISTRICTS = new Set(['Ostrevane', 'Marrow Reach', 'Sennet', 'Cantle']);
// Which way a place's locked exits point on the rounds sheet (radians; 0 is east, π/2 south).
const STUB_ANGLES = { exchange: [Math.PI * 0.92], tallowRow: [Math.PI * 0.68, Math.PI * 0.32], kessendine: [-Math.PI * 0.7] };
const MODE_GLYPH = { walk: 'walk', express: 'Ring Line', lift: 'lift', freight: 'freight' };

/** A small deterministic generator (the stage's own; the sim's rng is for the sim). */
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** "0.0000015%" — a ratio as a percentage with enough digits to show it is not zero. */
function percent(part, whole) {
  const p = (part / whole) * 100;
  if (p >= 1) return `${p.toFixed(1)}%`;
  const digits = Math.min(14, Math.max(1, Math.ceil(-Math.log10(p)) + 1));
  return `${p.toFixed(digits).replace(/(\.\d*?[1-9])0+$/, '$1')}%`;
}

/**
 * The map (M). Wheel or + / − moves through the 5 zoom levels.
 * API: open(), close(), toggle(), isOpen, zoom(direction), draw(), update(dt).
 */
export class MapView {
  constructor(game, root) {
    this.game = game;
    this.level = 0;
    this.time = 0;
    this.redraw = 0;
    this.cache = {}; // offscreen canvases for the globe and the galaxy
    this.element = document.createElement('div');
    this.element.className = 'panel big';
    this.element.id = 'panel-map';
    this.element.hidden = true;
    this.element.innerHTML = `
      <div class="panel-head">
        <nav class="tabs map-levels">${LEVELS.map((name, i) => `<button data-level="${i}"><kbd>L${i}</kbd>${name}</button>`).join('')}</nav>
        <button class="close" data-close-map>Esc</button>
      </div>
      <div class="panel-body map-body"><canvas></canvas><p class="map-footer" data-footer></p><p class="map-hint">wheel or <kbd>+</kbd><kbd>−</kbd> to move between levels · <kbd>M</kbd> closes</p></div>`;
    root.append(this.element);
    this.canvas = this.element.querySelector('canvas');
    this.footer = this.element.querySelector('[data-footer]');
    this.element.querySelector('[data-close-map]').addEventListener('click', () => this.close());
    this.element.querySelector('.map-levels').addEventListener('click', (event) => {
      const button = event.target.closest('[data-level]');
      if (!button) return;
      this.level = Number(button.dataset.level);
      this.draw();
    });
    this.canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.zoom(Math.sign(event.deltaY));
    }, { passive: false });
    addEventListener('resize', () => this.isOpen && this.draw());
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

  /** While open: a slow pulse on "you are here" markers. */
  update(dt) {
    dt = Math.max(0, dt || 0);
    this.time += dt;
    this.redraw -= dt;
    if (this.redraw > 0) return;
    this.redraw = 1 / 15;
    this.draw();
  }

  #size() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.max(320, Math.min(1040, innerWidth * 0.9 - 32));
    const h = Math.max(240, Math.min(600, innerHeight * 0.86 - 150));
    const W = Math.round(w * dpr);
    const H = Math.round(h * dpr);
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
      this.canvas.style.width = `${Math.round(w)}px`;
      this.canvas.style.height = `${Math.round(h)}px`;
    }
    return { w, h, dpr };
  }

  draw() {
    if (!this.isOpen) return;
    const { w, h, dpr } = this.#size();
    const g = this.canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const back = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, Math.max(w, h) * 0.7);
    back.addColorStop(0, '#15161a');
    back.addColorStop(1, '#0a0b0c');
    g.fillStyle = back;
    g.fillRect(0, 0, w, h);
    for (const button of this.element.querySelectorAll('[data-level]')) button.classList.toggle('active', Number(button.dataset.level) === this.level);
    let footer = '';
    try {
      footer = [this.#here, this.#rounds, this.#sector, this.#planet, this.#empire][this.level].call(this, g, w, h);
    } catch (error) {
      console.warn('[map] draw failed', error);
      footer = '';
    }
    // Frame and corner ticks: a surveyor's sheet.
    g.strokeStyle = 'rgba(233,228,216,0.18)';
    g.lineWidth = 1;
    g.strokeRect(0.5, 0.5, w - 1, h - 1);
    g.fillStyle = DIM;
    g.font = `10px ${MONO}`;
    g.textAlign = 'right';
    g.fillText(`SHEET ${this.level + 1}/5 · ${LEVELS[this.level].toUpperCase()}`, w - 10, h - 9);
    g.textAlign = 'left';
    if (footer !== this.lastFooter) {
      this.lastFooter = footer;
      this.footer.textContent = footer;
    }
  }

  // --- L0: here ------------------------------------------------------------------------------------

  #here(g, w, h) {
    const { game } = this;
    const view = game.view;
    const def = game.def;
    if (!view || !def) return '';
    const walk = view.walk ?? {};
    const rects = walk.rects ?? [];
    // Bounds of everything walkable and every anchor.
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    const grow = (x, z) => {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    };
    for (const [a, b, c, d] of rects) {
      grow(a, b);
      grow(c, d);
    }
    const ids = [...(def.hotspots ?? []).map((s) => s.id), ...(def.exits ?? []).map((e) => e.id)];
    for (const id of ids) if (view.anchors[id]) grow(view.anchors[id].x, view.anchors[id].z);
    if (!Number.isFinite(x0)) return '';
    // Long places lie along the sheet.
    const rotate = z1 - z0 > (x1 - x0) * 1.15;
    const spanX = rotate ? z1 - z0 : x1 - x0;
    const spanY = rotate ? x1 - x0 : z1 - z0;
    const margin = 70;
    const scale = Math.min((w - margin * 2) / Math.max(spanX, 0.5), (h - margin * 2 - 20) / Math.max(spanY, 0.5));
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const P = (x, z) => (rotate ? [w / 2 + (cz - z) * scale, h / 2 + 10 + (x - cx) * scale] : [w / 2 + (x - cx) * scale, h / 2 + 10 + (z - cz) * scale]);
    const R = ([a, b, c, d]) => {
      const [px0, py0] = P(Math.min(a, c), Math.min(b, d));
      const [px1, py1] = P(Math.max(a, c), Math.max(b, d));
      return [Math.min(px0, px1), Math.min(py0, py1), Math.abs(px1 - px0), Math.abs(py1 - py0)];
    };

    this.#title(g, def.name, `Level ${levelText(def.level ?? 0)}${def.district ? ` · ${def.district}` : ''} · plan`);

    // Floor.
    g.fillStyle = 'rgba(143,164,184,0.10)';
    g.strokeStyle = 'rgba(143,164,184,0.45)';
    for (const r of rects) {
      const [x, y, rw, rh] = R(r);
      g.fillRect(x, y, rw, rh);
      g.strokeRect(x + 0.5, y + 0.5, rw, rh);
    }
    // Grid every 5 or 10 m.
    const step = scale > 12 ? 1 : scale > 4 ? 5 : 10;
    g.strokeStyle = 'rgba(233,228,216,0.05)';
    g.beginPath();
    for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) {
      const [ax, ay] = P(x, z0);
      const [bx, by] = P(x, z1);
      g.moveTo(ax, ay);
      g.lineTo(bx, by);
    }
    for (let z = Math.ceil(z0 / step) * step; z <= z1; z += step) {
      const [ax, ay] = P(x0, z);
      const [bx, by] = P(x1, z);
      g.moveTo(ax, ay);
      g.lineTo(bx, by);
    }
    g.stroke();
    // Counters, pillars, vats.
    g.fillStyle = 'rgba(10,11,12,0.85)';
    g.strokeStyle = 'rgba(233,228,216,0.25)';
    for (const b of walk.blocks ?? []) {
      const [x, y, rw, rh] = R(b);
      g.fillRect(x, y, rw, rh);
      g.strokeRect(x + 0.5, y + 0.5, rw, rh);
    }
    // Slidewalks, with chevrons in their direction.
    for (const s of walk.slidewalks ?? []) {
      const [x, y, rw, rh] = R(s.rect);
      g.fillStyle = 'rgba(224,160,64,0.12)';
      g.fillRect(x, y, rw, rh);
      const [ax, ay] = P(0, 0);
      const [bx, by] = P(s.dir[0], s.dir[1]);
      const ang = Math.atan2(by - ay, bx - ax);
      g.strokeStyle = 'rgba(224,160,64,0.55)';
      const along = Math.abs(Math.cos(ang)) > 0.5 ? rw : rh;
      const n = Math.max(2, Math.floor(along / 26));
      for (let i = 0; i < n; i++) {
        const k = (i + 0.5 + ((this.time * 0.6) % 1)) / n;
        const px = Math.abs(Math.cos(ang)) > 0.5 ? x + rw * (Math.cos(ang) > 0 ? k : 1 - k) : x + rw / 2;
        const py = Math.abs(Math.cos(ang)) > 0.5 ? y + rh / 2 : y + rh * (Math.sin(ang) > 0 ? k : 1 - k);
        this.#chevron(g, px, py, ang, Math.min(7, rh / 3 + 2, rw / 3 + 2));
      }
    }
    // Crowd lanes, faint.
    g.setLineDash([2, 5]);
    for (const lane of view.lanes ?? []) {
      if (!lane.points?.length) continue;
      g.strokeStyle = lane.kind === 'queue' ? 'rgba(224,160,64,0.35)' : 'rgba(233,228,216,0.12)';
      g.beginPath();
      lane.points.forEach(([x, z], i) => {
        const [px, py] = P(x, z);
        if (i) g.lineTo(px, py);
        else g.moveTo(px, py);
      });
      g.stroke();
    }
    g.setLineDash([]);

    // Hotspots and exits, labels staggered so neighbours do not collide.
    // Labels go in the first free spot around their mark (above, below, right, left, further out), with a
    // leader line when they had to move away. Drawn after the marks so they sit on top.
    const placed = [];
    const queue = [];
    const label = (text, px, py, color, sub = '') => queue.push({ text, px, py, color, sub });
    const drawLabels = () => {
      for (const { text, px, py, color, sub } of queue) {
        g.font = `600 11px ${SANS}`;
        const tw = Math.max(g.measureText(text).width, sub ? g.measureText(sub).width * 0.95 : 0) + 8;
        const th = sub ? 25 : 14;
        const candidates = [];
        for (const ring of [0, 1, 2, 3]) {
          const d = ring * 15;
          candidates.push([0, -14 - d], [0, 18 + d], [tw / 2 + 8 + d, 2], [-tw / 2 - 8 - d, 2], [tw / 2 + 4, -16 - d], [-tw / 2 - 4, -16 - d], [tw / 2 + 4, 20 + d], [-tw / 2 - 4, 20 + d]);
        }
        let best = candidates[0];
        for (const c of candidates) {
          const cx = px + c[0];
          const cy = py + c[1];
          const hit = placed.some((r) => cx - tw / 2 < r.x1 && cx + tw / 2 > r.x0 && cy - 10 < r.y1 && cy - 10 + th > r.y0);
          if (!hit && cx - tw / 2 > 2 && cx + tw / 2 < w - 2) {
            best = c;
            break;
          }
        }
        const lx = px + best[0];
        const ly = py + best[1];
        placed.push({ x0: lx - tw / 2, x1: lx + tw / 2, y0: ly - 10, y1: ly - 10 + th });
        if (Math.hypot(best[0], best[1]) > 26) {
          g.strokeStyle = 'rgba(233,228,216,0.25)';
          g.beginPath();
          g.moveTo(px, py);
          g.lineTo(lx, ly - 4);
          g.stroke();
        }
        g.fillStyle = 'rgba(10,11,12,0.78)';
        g.fillRect(lx - tw / 2, ly - 10, tw, th);
        g.fillStyle = color;
        g.textAlign = 'center';
        g.font = `600 11px ${SANS}`;
        g.fillText(text, lx, ly + 1);
        if (sub) {
          g.font = `10px ${MONO}`;
          g.fillStyle = DIM;
          g.fillText(sub, lx, ly + 12);
        }
        g.textAlign = 'left';
      }
    };
    for (const spot of def.hotspots ?? []) {
      const a = view.anchors[spot.id];
      if (!a || !spot.actions?.length) continue;
      const [px, py] = P(a.x, a.z);
      g.fillStyle = AMBER;
      g.beginPath();
      g.arc(px, py, 3.5, 0, Math.PI * 2);
      g.fill();
      label(spot.label ?? spot.id, px, py, INK, spot.hours ? `${pad(spot.hours[0])}–${pad(spot.hours[1])}` : '');
    }
    for (const exit of def.exits ?? []) {
      const a = view.anchors[exit.id];
      if (!a) continue;
      const [px, py] = P(a.x, a.z);
      const locked = Boolean(exit.locked);
      g.fillStyle = locked ? RED : STEEL;
      g.beginPath();
      g.moveTo(px, py - 6);
      g.lineTo(px + 6, py + 4);
      g.lineTo(px - 6, py + 4);
      g.closePath();
      g.fill();
      const sub = locked ? 'no way through' : `${exit.minutes ?? ''} min${exit.fare ? ` · ${exit.fare} cr` : ''}`;
      label(exit.label ?? exit.to ?? exit.id, px, py, locked ? '#f0a090' : '#cfe0f0', sub);
    }

    // You: the marker and its 'you' tag are reserved first, so no hotspot label lands on them.
    const p = game.player.position;
    const [px, py] = P(p.x, p.z);
    placed.push({ x0: px - 12, x1: px + 34, y0: py - 12, y1: py + 20 });
    drawLabels();

    const f = game.cameraRig.forward;
    const [fx, fy] = P(p.x + f.x, p.z + f.z);
    const ang = Math.atan2(fy - py, fx - px);
    g.fillStyle = 'rgba(224,160,64,0.14)';
    g.beginPath();
    g.moveTo(px, py);
    g.arc(px, py, 46, ang - 0.5, ang + 0.5);
    g.closePath();
    g.fill();
    const pulse = 6 + Math.sin(this.time * 3) * 2;
    g.strokeStyle = 'rgba(224,160,64,0.6)';
    g.beginPath();
    g.arc(px, py, pulse + 4, 0, Math.PI * 2);
    g.stroke();
    this.#chevron(g, px, py, ang, 8, AMBER, true);
    g.font = `600 11px ${SANS}`;
    g.fillStyle = AMBER;
    g.fillText('you', px + 12, py + 16);

    // Scale bar.
    const metres = niceMetres(120 / scale);
    const len = metres * scale;
    g.strokeStyle = INK;
    g.beginPath();
    g.moveTo(20, h - 24);
    g.lineTo(20 + len, h - 24);
    g.moveTo(20, h - 28);
    g.lineTo(20, h - 20);
    g.moveTo(20 + len, h - 28);
    g.lineTo(20 + len, h - 20);
    g.stroke();
    g.fillStyle = DIM;
    g.font = `10px ${MONO}`;
    g.fillText(`${metres} m`, 26 + len, h - 21);

    let area = 0;
    for (const [a, b, c, d] of rects) area += Math.abs(c - a) * Math.abs(d - b);
    const rounds = CENSUS.roundsKm2 * 1e6;
    return `This place: about ${big(Math.round(area))} m² you can walk. Your rounds: about ${CENSUS.roundsKm2} km². ${percent(area, rounds)} of them.`;
  }

  // --- L1: your rounds -------------------------------------------------------------------------------

  #rounds(g, w, h) {
    const state = this.game.sim;
    const known = state?.known?.places ?? {};
    const edgesKnown = state?.known?.edges ?? {};
    const here = this.game.def?.id;
    this.#title(g, 'Your rounds', 'Ostrevane Sector · the places you can reach, and the minutes between them');
    const top = 54;
    const at = (id) => {
      const [x, y] = ROUNDS[id] ?? [0.5, 0.5];
      return [40 + x * (w - 80), top + y * (h - top - 40)];
    };
    const shown = Object.values(PLACES).filter((p) => ROUNDS[p.id] && (!p.optional || known[p.id] || p.id === 'lanternGallery'));
    const shownIds = new Set(shown.map((p) => p.id));

    // Everything drawn so far that a place's name must not cover: edge labels, the nodes, stub labels.
    const taken = shown.map((p) => {
      const [x, y] = at(p.id);
      return { x0: x - 9, x1: x + 9, y0: y - 9, y1: y + 9 };
    });
    const clear = (box) => !taken.some((r) => box.x0 < r.x1 && box.x1 > r.x0 && box.y0 < r.y1 && box.y1 > r.y0);

    // Edges (one per pair), dashed where a requirement bars the way today.
    const done = new Set();
    for (const place of shown) {
      for (const exit of place.exits ?? []) {
        if (exit.locked || !exit.to || !shownIds.has(exit.to)) continue;
        const key = [place.id, exit.to].sort().join('|');
        if (done.has(key)) continue;
        done.add(key);
        let ok = true;
        try {
          ok = state ? canUseExit(state, place.id, exit.id)?.ok !== false : true;
        } catch {
          ok = true;
        }
        const walked = edgesKnown[`${place.id}>${exit.id}`] || Object.keys(edgesKnown).some((k) => k.startsWith(`${exit.to}>`) && PLACES[exit.to]?.exits?.find((e) => `${exit.to}>${e.id}` === k)?.to === place.id);
        const [ax, ay] = at(place.id);
        const [bx, by] = at(exit.to);
        g.strokeStyle = !ok ? 'rgba(217,87,62,0.55)' : walked ? 'rgba(224,160,64,0.75)' : 'rgba(233,228,216,0.28)';
        g.lineWidth = exit.mode === 'express' ? 2.2 : 1.4;
        g.setLineDash(ok ? (exit.mode === 'walk' ? [] : exit.mode === 'express' ? [] : [6, 3]) : [4, 5]);
        g.beginPath();
        g.moveTo(ax, ay);
        g.lineTo(bx, by);
        g.stroke();
        g.setLineDash([]);
        g.lineWidth = 1;
        const mx = (ax + bx) / 2;
        const my = (ay + by) / 2;
        const text = `${exit.minutes ?? '?'} min${exit.fare ? ` · ${exit.fare} cr` : ''}`;
        g.font = `10px ${MONO}`;
        const tw = g.measureText(text).width + 8;
        taken.push({ x0: mx - tw / 2, x1: mx + tw / 2, y0: my - 15, y1: my + 10 });
        g.fillStyle = 'rgba(10,11,12,0.85)';
        g.fillRect(mx - tw / 2, my - 15, tw, 25);
        g.fillStyle = ok ? DIM : '#e08a78';
        g.textAlign = 'center';
        g.fillText(text, mx, my - 5);
        g.fillStyle = ok ? 'rgba(143,164,184,0.85)' : '#e08a78';
        g.fillText(ok ? MODE_GLYPH[exit.mode] ?? exit.mode ?? '' : 'barred', mx, my + 6);
        g.textAlign = 'left';
      }
    }

    // Locked exits: dashed stubs into nowhere, with their reasons.
    for (const place of shown) {
      const locked = (place.exits ?? []).filter((e) => e.locked);
      locked.forEach((exit, i) => {
        const [ax, ay] = at(place.id);
        const angle = STUB_ANGLES[place.id]?.[i] ?? -Math.PI / 2 - 0.6 + i * 1.2;
        const bx = ax + Math.cos(angle) * 46;
        const by = ay + Math.sin(angle) * 46;
        g.strokeStyle = 'rgba(217,87,62,0.6)';
        g.setLineDash([3, 4]);
        g.beginPath();
        g.moveTo(ax, ay);
        g.lineTo(bx, by);
        g.stroke();
        g.setLineDash([]);
        g.fillStyle = RED;
        g.fillRect(bx - 3, by - 3, 6, 6);
        g.font = `9.5px ${MONO}`;
        g.fillStyle = '#c98070';
        g.textAlign = bx < ax ? 'right' : 'left';
        const stubWidth = g.measureText(exit.label ?? exit.id).width;
        const sx = bx + (bx < ax ? -6 - stubWidth : 6);
        taken.push({ x0: sx, x1: sx + stubWidth, y0: by - 7, y1: by + 5 });
        g.fillText(exit.label ?? exit.id, bx + (bx < ax ? -6 : 6), by + 3);
        g.textAlign = 'left';
      });
    }

    // Places.
    for (const place of shown) {
      const [x, y] = at(place.id);
      const visited = Boolean(known[place.id]);
      const isHere = place.id === here;
      if (isHere) {
        g.strokeStyle = `rgba(224,160,64,${0.4 + Math.sin(this.time * 3) * 0.25})`;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, y, 14 + Math.sin(this.time * 3) * 2, 0, Math.PI * 2);
        g.stroke();
        g.lineWidth = 1;
      }
      g.fillStyle = isHere ? AMBER : visited ? '#d8cfb8' : '#2a2b2e';
      g.strokeStyle = visited ? 'rgba(233,228,216,0.7)' : 'rgba(233,228,216,0.3)';
      g.beginPath();
      g.arc(x, y, 7, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.font = `600 12px ${SANS}`;
      const name = visited || isHere ? place.name : `${place.name}?`;
      const lv = `Lv ${levelText(place.level ?? 0)}`;
      const nameW = g.measureText(name).width;
      g.font = `10px ${MONO}`;
      const lvW = g.measureText(lv).width;
      // The name and its level as one block: above, below, right, left, then further out, whichever is clear.
      const bw = Math.max(nameW, lvW) + 4;
      const below = ['infirmary', 'vatWorks', 'sump', 'terraces'].includes(place.id);
      const spots = [[0, -34], [0, 14], [12 + bw / 2, -10], [-12 - bw / 2, -10], [0, -48], [0, 28], [20 + bw / 2, -22], [-20 - bw / 2, -22], [20 + bw / 2, 4], [-20 - bw / 2, 4]];
      if (below) spots.unshift(spots.splice(1, 1)[0]);
      const boxAt = ([dx, dy]) => ({ x0: x + dx - bw / 2, x1: x + dx + bw / 2, y0: y + dy - 2, y1: y + dy + 25 });
      const spot = spots.find((s) => clear(boxAt(s)) && x + s[0] - bw / 2 > 2 && x + s[0] + bw / 2 < w - 2) ?? spots[0];
      const box = boxAt(spot);
      taken.push(box);
      const cx = x + spot[0];
      g.textAlign = 'center';
      g.fillStyle = 'rgba(10,11,12,0.55)';
      g.fillRect(box.x0, box.y0, bw, 27);
      g.font = `600 12px ${SANS}`;
      g.fillStyle = visited || isHere ? INK : DIM;
      g.fillText(name, cx, box.y0 + 12);
      g.font = `10px ${MONO}`;
      g.fillStyle = DIM;
      g.fillText(lv, cx, box.y0 + 24);
      g.textAlign = 'left';
    }

    // Legend.
    g.font = `10px ${MONO}`;
    g.fillStyle = DIM;
    const legend = [['rgba(224,160,64,0.75)', 'a way you have taken'], ['rgba(233,228,216,0.28)', 'a way you have not'], ['rgba(217,87,62,0.6)', 'barred, for now or for good']];
    legend.forEach(([color, text], i) => {
      g.strokeStyle = color;
      g.setLineDash(i === 2 ? [3, 4] : []);
      g.beginPath();
      g.moveTo(16, h - 54 + i * 13);
      g.lineTo(40, h - 54 + i * 13);
      g.stroke();
      g.setLineDash([]);
      g.fillText(text, 46, h - 51 + i * 13);
    });
    const visitedCount = Object.keys(known).filter((k) => known[k]).length;
    return `Your rounds: ${visitedCount} of ${shown.length} places seen, about ${CENSUS.roundsKm2} km² across 101 levels. Ostrevane is about 3,600 km² on every one of its ${CENSUS.levels} levels.`;
  }

  // --- L2: Ostrevane --------------------------------------------------------------------------------

  #sector(g, w, h) {
    const stops = SECTOR_DATA.RING_STOPS ?? [];
    const mine = SECTOR_DATA.MY_STOPS ?? [];
    const names = SECTOR_DATA.SECTORS ?? [];
    const km = SECTOR_DATA.MAP?.ostrevaneKm ?? 60;
    this.#title(g, 'Ostrevane Sector', `about ${km} km across · ${CENSUS.levels} levels · ${big(CENSUS.sectorAtStart)} people`);
    const inset = Math.min(170, w * 0.2);
    const mapW = w - inset - 30;
    const cx = mapW / 2 + 10;
    const cy = h / 2 + 18;
    const R = Math.min(mapW, h - 90) * 0.42;
    const rand = mulberry(SECTOR_DATA.MAP?.seed ?? 1207);

    // The sector's boundary: an irregular polygon, and the neighbours beyond it.
    const sides = 13;
    const outline = Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2;
      const r = R * (1.1 + rand() * 0.14);
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.86];
    });
    g.fillStyle = 'rgba(143,164,184,0.06)';
    g.strokeStyle = 'rgba(143,164,184,0.5)';
    g.beginPath();
    outline.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
    g.stroke();
    // Ward grid inside: corridors every few km.
    g.save();
    g.clip();
    g.strokeStyle = 'rgba(233,228,216,0.045)';
    const cell = R / 9;
    g.beginPath();
    for (let x = cx - R * 1.3; x < cx + R * 1.3; x += cell) {
      g.moveTo(x, cy - R * 1.3);
      g.lineTo(x + cell * 0.4, cy + R * 1.3);
    }
    for (let y = cy - R * 1.3; y < cy + R * 1.3; y += cell) {
      g.moveTo(cx - R * 1.3, y);
      g.lineTo(cx + R * 1.3, y - cell * 0.3);
    }
    g.stroke();
    g.restore();
    g.font = `10px ${MONO}`;
    g.fillStyle = 'rgba(138,132,118,0.8)';
    g.textAlign = 'center';
    const neighbours = names.filter((n) => !OWN_DISTRICTS.has(n)).slice(0, 8);
    neighbours.forEach((name, i) => {
      const a = (i / neighbours.length) * Math.PI * 2 + 0.3;
      g.fillText(name.toUpperCase(), cx + Math.cos(a) * R * 1.38, cy + Math.sin(a) * R * 1.2 + 3);
    });
    g.textAlign = 'left';

    // The Ring Line and its 140 stops.
    const n = stops.length || 140;
    const ring = (i) => {
      const a = (i / n) * Math.PI * 2 - Math.PI * 0.62;
      const wobble = 1 + Math.sin(a * 3 + 1.3) * 0.05 + Math.sin(a * 7) * 0.02;
      return [cx + Math.cos(a) * R * 0.78 * wobble, cy + Math.sin(a) * R * 0.66 * wobble];
    };
    g.strokeStyle = 'rgba(224,160,64,0.35)';
    g.lineWidth = 3;
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const [x, y] = ring(i % n);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.stroke();
    g.lineWidth = 1;
    for (let i = 0; i < n; i++) {
      const [x, y] = ring(i);
      const usable = mine.some((s) => s.stop === i + 1);
      g.fillStyle = usable ? AMBER : stops[i]?.note === 'PERMIT' ? 'rgba(217,87,62,0.55)' : 'rgba(233,228,216,0.3)';
      g.beginPath();
      g.arc(x, y, usable ? 3.6 : 1.4, 0, Math.PI * 2);
      g.fill();
    }
    // Your stops, labelled outward with a leader.
    const hereId = this.game.def?.id;
    mine.forEach((s, k) => {
      const [x, y] = ring(s.stop - 1);
      const lx = x - 120 - (k % 2) * 30;
      const ly = y - 46 + k * 22;
      g.strokeStyle = 'rgba(224,160,64,0.45)';
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(lx + 4, ly - 3);
      g.stroke();
      const isHere = s.placeId === hereId || (hereId === 'tallowRow' && s.stop === 1) || (hereId === 'kessendine' && s.stop === 6);
      g.font = `${isHere ? 600 : 400} 11px ${SANS}`;
      g.fillStyle = isHere ? AMBER : INK;
      g.textAlign = 'right';
      g.fillText(`${s.stop} · ${s.name}${isHere ? '  ◂ you' : ''}`, lx, ly);
      g.textAlign = 'left';
    });
    // Labels for a few far stops you will not use.
    g.font = `9.5px ${MONO}`;
    for (const i of [24, 47, 70, 93, 116]) {
      const s = stops[i];
      if (!s) continue;
      const [x, y] = ring(i);
      g.fillStyle = DIM;
      g.textAlign = x > cx ? 'right' : 'left';
      const note = String(s.note ?? '').split(' · ')[0];
      g.fillText(`${s.stop} ${s.name}${note ? ` · ${note}` : ''}`, x + (x > cx ? -8 : 8), y + 3);
    }
    g.textAlign = 'left';

    // Scale.
    const pxPerKm = (R * 2.2) / km;
    g.strokeStyle = INK;
    g.beginPath();
    g.moveTo(20, h - 24);
    g.lineTo(20 + pxPerKm * 10, h - 24);
    g.stroke();
    g.fillStyle = DIM;
    g.font = `10px ${MONO}`;
    g.fillText('10 km', 26 + pxPerKm * 10, h - 21);

    // Inset: the 140 levels, yours a thin band.
    const ix = w - inset - 10;
    const iy = 58;
    const ih = h - iy - 34;
    g.fillStyle = 'rgba(10,11,12,0.8)';
    g.strokeStyle = 'rgba(233,228,216,0.2)';
    g.fillRect(ix, iy, inset, ih);
    g.strokeRect(ix + 0.5, iy + 0.5, inset, ih);
    g.font = `600 10px ${MONO}`;
    g.fillStyle = DIM;
    g.fillText('CROSS-SECTION', ix + 8, iy + 14);
    const colX = ix + 12;
    const colW = 26;
    const levels = CENSUS.levels;
    const top = iy + 38;
    const lh = (ih - 46) / levels;
    for (let l = 0; l < levels; l++) {
      const y = top + l * lh;
      g.fillStyle = l % 10 === 0 ? 'rgba(233,228,216,0.22)' : 'rgba(233,228,216,0.08)';
      g.fillRect(colX, y, colW, Math.max(0.5, lh - 0.4));
    }
    const mark = (lv, text, color, thick = false) => {
      const y = top + (Math.abs(lv) - 1) * lh;
      g.fillStyle = color;
      g.fillRect(colX - 2, y, colW + 4, thick ? Math.max(2, lh) : Math.max(1, lh * 0.7));
      g.font = `${thick ? 600 : 400} 10px ${MONO}`;
      g.fillText(`${levelText(lv)} ${text}`, colX + colW + 8, y + 4);
    };
    mark(-3, 'Overlook', STEEL);
    mark(-40, 'Kessendine', STEEL);
    mark(-53, 'Lantern Close', DIM);
    mark(-71, 'the works', DIM);
    mark(-104, 'sump', '#c98070');
    mark(CENSUS.playerLevel, 'home', AMBER, true);
    g.fillStyle = DIM;
    g.font = `10px ${MONO}`;
    g.fillText('Upperside ↑', colX, iy + 31);
    return `Ostrevane: about ${km} km across, ${CENSUS.levels} levels, ${big(CENSUS.sectorAtStart)} people. You can use ${mine.length} of ${n} stops on the Ring Line.`;
  }

  // --- L3: Trantor ------------------------------------------------------------------------------------

  #planet(g, w, h) {
    this.#title(g, 'Trantor', `${CENSUS.sectors} sectors · ${big(CENSUS.roofedKm2)} km² roofed · ${big(Math.round(this.game.sim ? CENSUS.planetAtStart + this.game.sim.t * CENSUS.planetGrowthPerHour : CENSUS.planetAtStart))} people`);
    const size = Math.round(Math.min(w * 0.62, h - 70));
    const globe = this.#globe(size);
    const gx = w / 2 - size / 2 - w * 0.08;
    const gy = h / 2 - size / 2 + 16;
    // Halo.
    const halo = g.createRadialGradient(gx + size / 2, gy + size / 2, size * 0.45, gx + size / 2, gy + size / 2, size * 0.62);
    halo.addColorStop(0, 'rgba(224,170,100,0.18)');
    halo.addColorStop(1, 'rgba(224,170,100,0)');
    g.fillStyle = halo;
    g.fillRect(gx - size * 0.2, gy - size * 0.2, size * 1.4, size * 1.4);
    g.drawImage(globe.canvas, gx, gy, size, size);

    // Sector names near Ostrevane.
    g.font = `9.5px ${MONO}`;
    g.textAlign = 'center';
    for (const l of globe.labels) {
      g.fillStyle = 'rgba(233,228,216,0.5)';
      g.fillText(l.name, gx + l.x, gy + l.y);
    }
    g.textAlign = 'left';
    // Ostrevane and the speck that is your rounds.
    const ox = gx + globe.home.x;
    const oy = gy + globe.home.y;
    const pulse = 0.5 + Math.sin(this.time * 3) * 0.5;
    g.fillStyle = '#fff4d8';
    g.fillRect(ox - 0.75, oy - 0.75, 1.5, 1.5);
    g.strokeStyle = `rgba(224,160,64,${0.35 + pulse * 0.4})`;
    g.beginPath();
    g.arc(ox, oy, 7 + pulse * 3, 0, Math.PI * 2);
    g.stroke();
    const lx = gx + size + 28;
    const ly = gy + size * 0.3;
    g.strokeStyle = 'rgba(224,160,64,0.6)';
    g.beginPath();
    g.moveTo(ox + 9, oy - 3);
    g.lineTo(lx - 6, ly - 4);
    g.stroke();
    g.font = `600 12px ${SANS}`;
    g.fillStyle = AMBER;
    g.fillText('Ostrevane', lx, ly);
    g.font = `11px ${SANS}`;
    g.fillStyle = INK;
    g.fillText('one sector of eight hundred', lx, ly + 16);
    g.fillStyle = DIM;
    g.font = `10.5px ${MONO}`;
    g.fillText('your rounds: the speck in the ring,', lx, ly + 40);
    g.fillText('too small to draw honestly', lx, ly + 54);
    g.fillText(`${CENSUS.roundsKm2} km² of ${big(CENSUS.roofedKm2)}`, lx, ly + 72);
    return `Your rounds: about ${CENSUS.roundsKm2} km². Trantor's roofed surface: ${big(CENSUS.roofedKm2)} km². ${percent(CENSUS.roundsKm2, CENSUS.roofedKm2)}.`;
  }

  /** The globe, drawn once into an offscreen canvas: seeded Voronoi sectors on an orthographic sphere. */
  #globe(size) {
    const key = `globe${size}`;
    if (this.cache[key]) return this.cache[key];
    const count = SECTOR_DATA.MAP?.sectors ?? CENSUS.sectors;
    const rand = mulberry((SECTOR_DATA.MAP?.seed ?? 1207) ^ 0x51ed);
    // Seeds: a Fibonacci sphere, jittered.
    const seeds = new Float32Array(count * 3);
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      const y = 1 - ((i + 0.5) / count) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = golden * i + (rand() - 0.5) * 0.35;
      let x = Math.cos(th) * r + (rand() - 0.5) * 0.05;
      let yy = y + (rand() - 0.5) * 0.05;
      let z = Math.sin(th) * r + (rand() - 0.5) * 0.05;
      const len = Math.hypot(x, yy, z);
      seeds[i * 3] = x / len;
      seeds[i * 3 + 1] = yy / len;
      seeds[i * 3 + 2] = z / len;
    }
    // View: tilt so a seed near the upper-right of the disc becomes Ostrevane.
    const tilt = 0.42;
    const spin = 0.9;
    const view = (x, y, z) => {
      // Rotate about y by spin, then about x by tilt.
      const cx = Math.cos(spin) * x + Math.sin(spin) * z;
      const cz = -Math.sin(spin) * x + Math.cos(spin) * z;
      const cy = Math.cos(tilt) * y - Math.sin(tilt) * cz;
      const dz = Math.sin(tilt) * y + Math.cos(tilt) * cz;
      return [cx, cy, dz];
    };
    const unview = (x, y, z) => {
      const cy = Math.cos(tilt) * y + Math.sin(tilt) * z;
      const cz = -Math.sin(tilt) * y + Math.cos(tilt) * z;
      return [Math.cos(spin) * x - Math.sin(spin) * cz, cy, Math.sin(spin) * x + Math.cos(spin) * cz];
    };
    // Ostrevane: the seed closest to a point up and to the right of the centre of the visible disc.
    const target = unview(0.32, 0.3, Math.sqrt(1 - 0.32 * 0.32 - 0.3 * 0.3));
    let home = 0;
    let bestDot = -2;
    for (let i = 0; i < count; i++) {
      const d = seeds[i * 3] * target[0] + seeds[i * 3 + 1] * target[1] + seeds[i * 3 + 2] * target[2];
      if (d > bestDot) {
        bestDot = d;
        home = i;
      }
    }
    // A coarse grid over the cube for the nearest-seed search.
    const G = 12;
    const cells = new Map();
    const cellOf = (v) => Math.min(G - 1, Math.max(0, Math.floor(((v + 1) / 2) * G)));
    for (let i = 0; i < count; i++) {
      const k = (cellOf(seeds[i * 3]) * G + cellOf(seeds[i * 3 + 1])) * G + cellOf(seeds[i * 3 + 2]);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(i);
    }
    const nearest = (x, y, z) => {
      const cx = cellOf(x);
      const cy = cellOf(y);
      const cz = cellOf(z);
      let best = -1;
      let bd = -3;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        const list = cells.get(((cx + a) * G + (cy + b)) * G + (cz + c));
        if (!list || cx + a < 0 || cy + b < 0 || cz + c < 0 || cx + a >= G || cy + b >= G || cz + c >= G) continue;
        for (const i of list) {
          const d = seeds[i * 3] * x + seeds[i * 3 + 1] * y + seeds[i * 3 + 2] * z;
          if (d > bd) {
            bd = d;
            best = i;
          }
        }
      }
      if (best < 0) {
        for (let i = 0; i < count; i++) {
          const d = seeds[i * 3] * x + seeds[i * 3 + 1] * y + seeds[i * 3 + 2] * z;
          if (d > bd) {
            bd = d;
            best = i;
          }
        }
      }
      return best;
    };
    const tone = Array.from({ length: count }, () => 0.75 + rand() * 0.5);
    const lights = Array.from({ length: count }, () => rand());

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(size, size);
    const ids = new Int32Array(size * size).fill(-1);
    const r = size / 2 - 1;
    const light = [-0.55, 0.5, 0.67];
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const x = (px - size / 2 + 0.5) / r;
        const y = -(py - size / 2 + 0.5) / r;
        const rr = x * x + y * y;
        if (rr > 1) continue;
        const z = Math.sqrt(1 - rr);
        const [wx, wy, wz] = unview(x, y, z);
        ids[py * size + px] = nearest(wx, wy, wz);
      }
    }
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const idx = py * size + px;
        const id = ids[idx];
        if (id < 0) continue;
        const x = (px - size / 2 + 0.5) / r;
        const y = -(py - size / 2 + 0.5) / r;
        const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
        const lambert = Math.max(0, x * light[0] + y * light[1] + z * light[2]);
        const day = Math.min(1, Math.max(0, lambert * 1.6));
        const limb = 0.55 + z * 0.45;
        const border = (px + 1 < size && ids[idx + 1] !== id && ids[idx + 1] >= 0) || (py + 1 < size && ids[idx + size] !== id && ids[idx + size] >= 0);
        let rC, gC, bC;
        const t = tone[id];
        if (id === home) {
          rC = 224; gC = 160; bC = 64;
        } else {
          rC = 70 * t; gC = 72 * t; bC = 76 * t;
        }
        let k = (0.18 + day * 0.82) * limb;
        if (id === home) k = Math.max(k, 0.85);
        rC *= k; gC *= k; bC *= k;
        // The night side glows: a whole planet of lit corridors under the skin.
        const night = 1 - day;
        const sparkle = ((px * 73856093) ^ (py * 19349663) ^ (id * 83492791)) >>> 0;
        if (night > 0.3 && id !== home && sparkle % 23 === 0) {
          const glow = 90 * night * (0.5 + lights[id]);
          rC += glow; gC += glow * 0.7; bC += glow * 0.35;
        }
        if (border) {
          rC = rC * 0.45 + 30 * limb;
          gC = gC * 0.45 + 28 * limb;
          bC = bC * 0.45 + 24 * limb;
        }
        image.data[idx * 4] = Math.min(255, rC);
        image.data[idx * 4 + 1] = Math.min(255, gC);
        image.data[idx * 4 + 2] = Math.min(255, bC);
        image.data[idx * 4 + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    // Rim light.
    ctx.strokeStyle = 'rgba(233,210,170,0.35)';
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
    ctx.stroke();

    const project = (i) => {
      const [vx, vy, vz] = view(seeds[i * 3], seeds[i * 3 + 1], seeds[i * 3 + 2]);
      return { x: size / 2 + vx * r, y: size / 2 - vy * r, z: vz };
    };
    const homeP = project(home);
    // Name the visible sectors nearest Ostrevane.
    const names = (SECTOR_DATA.SECTORS ?? []).filter((n) => !OWN_DISTRICTS.has(n));
    const near = [];
    for (let i = 0; i < count; i++) {
      if (i === home) continue;
      const p = project(i);
      if (p.z < 0.35) continue;
      near.push({ i, p, d: Math.hypot(p.x - homeP.x, p.y - homeP.y) });
    }
    near.sort((a, b) => a.d - b.d);
    const labels = [];
    for (const n of near.slice(0, 40)) {
      if (labels.length >= Math.min(9, names.length)) break;
      if (n.d < size * 0.06) continue;
      if (labels.some((l) => Math.abs(l.x - n.p.x) < 70 && Math.abs(l.y - n.p.y) < 16)) continue;
      labels.push({ x: n.p.x, y: n.p.y + 3, name: names[(n.i * 7) % names.length].toUpperCase() });
    }
    const result = { canvas, home: homeP, labels };
    this.cache[key] = result;
    return result;
  }

  // --- L4: the Empire -----------------------------------------------------------------------------------

  #empire(g, w, h) {
    this.#title(g, 'The Empire', 'a spiral of faint points');
    const galaxy = this.#galaxy(Math.round(Math.min(w, h * 1.6)), Math.round(h - 40));
    g.drawImage(galaxy.canvas, w / 2 - galaxy.canvas.width / 2, 34);
    const tx = w / 2 - galaxy.canvas.width / 2 + galaxy.trantor.x;
    const ty = 34 + galaxy.trantor.y;
    const pulse = 0.5 + Math.sin(this.time * 2.5) * 0.5;
    g.strokeStyle = `rgba(224,160,64,${0.4 + pulse * 0.4})`;
    g.beginPath();
    g.arc(tx, ty, 6 + pulse * 3, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#fff4d8';
    g.fillRect(tx - 0.8, ty - 0.8, 1.6, 1.6);
    g.strokeStyle = 'rgba(224,160,64,0.5)';
    g.beginPath();
    g.moveTo(tx + 8, ty + 6);
    g.lineTo(tx + 60, ty + 46);
    g.stroke();
    g.font = `600 12px ${SANS}`;
    g.fillStyle = AMBER;
    g.fillText('Trantor', tx + 64, ty + 50);
    g.font = `10.5px ${MONO}`;
    g.fillStyle = DIM;
    g.fillText('forty-one billion people, one of them you', tx + 64, ty + 64);
    g.font = `300 22px ${SANS}`;
    g.fillStyle = 'rgba(233,228,216,0.75)';
    g.textAlign = 'right';
    g.fillText(`${big(CENSUS.worlds)} worlds`, w - 24, h - 30);
    g.textAlign = 'left';
    return `Trantor is one world of ${big(CENSUS.worlds)}: ${percent(1, CENSUS.worlds)} of the Empire. Your rounds are ${percent(CENSUS.roundsKm2, CENSUS.roofedKm2)} of Trantor.`;
  }

  #galaxy(w, h) {
    const key = `galaxy${w}x${h}`;
    if (this.cache[key]) return this.cache[key];
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d');
    const rand = mulberry(25000000);
    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w / 2, h / 1.2) * 0.95;
    const core = g.createRadialGradient(cx, cy, 0, cx, cy, R * 0.32);
    core.addColorStop(0, 'rgba(255,236,200,0.55)');
    core.addColorStop(0.4, 'rgba(230,200,160,0.18)');
    core.addColorStop(1, 'rgba(200,180,160,0)');
    g.fillStyle = core;
    g.fillRect(0, 0, w, h);
    const arms = 4;
    const squash = 0.55;
    const tiltA = -0.35;
    const put = (x, y) => [cx + (x * Math.cos(tiltA) - y * squash * Math.sin(tiltA)), cy + (x * Math.sin(tiltA) + y * squash * Math.cos(tiltA))];
    for (let i = 0; i < 16000; i++) {
      const arm = i % arms;
      const t = Math.pow(rand(), 0.7);
      const r = t * R;
      const twist = t * 4.6 + (arm / arms) * Math.PI * 2;
      const spread = (0.18 + t * 0.32) * (rand() - 0.5) * 2;
      const a = twist + spread;
      const jitter = (rand() - 0.5) * R * 0.05;
      const [x, y] = put(Math.cos(a) * r + jitter, Math.sin(a) * r + jitter);
      const bright = rand();
      const hue = bright > 0.92 ? '200,215,255' : bright > 0.75 ? '255,220,180' : '233,228,216';
      g.fillStyle = `rgba(${hue},${0.08 + (1 - t) * 0.35 * rand()})`;
      const s = bright > 0.985 ? 1.6 : 0.9;
      g.fillRect(x, y, s, s);
    }
    // Halo dust.
    for (let i = 0; i < 3000; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * R * 1.05;
      const [x, y] = put(Math.cos(a) * r, Math.sin(a) * r);
      g.fillStyle = `rgba(233,228,216,${0.03 + rand() * 0.06})`;
      g.fillRect(x, y, 0.8, 0.8);
    }
    // Trantor sits close in toward the core.
    const [tx, ty] = put(R * 0.16, -R * 0.07);
    const result = { canvas, trantor: { x: tx, y: ty } };
    this.cache[key] = result;
    return result;
  }

  // --- Helpers -------------------------------------------------------------------------------------

  #title(g, title, sub) {
    g.font = `600 15px ${SANS}`;
    g.fillStyle = INK;
    g.fillText(title, 16, 26);
    g.font = `10.5px ${MONO}`;
    g.fillStyle = DIM;
    g.fillText(sub, 16, 42);
  }

  #chevron(g, x, y, angle, size, color = 'rgba(224,160,64,0.55)', fill = false) {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.beginPath();
    g.moveTo(size, 0);
    g.lineTo(-size * 0.7, size * 0.7);
    g.lineTo(-size * 0.3, 0);
    g.lineTo(-size * 0.7, -size * 0.7);
    g.closePath();
    if (fill) {
      g.fillStyle = color;
      g.fill();
    } else {
      g.strokeStyle = color;
      g.stroke();
    }
    g.restore();
  }
}

function pad(hour) {
  return `${String(Math.floor(hour)).padStart(2, '0')}`;
}

function niceMetres(target) {
  for (const m of [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]) if (m >= target) return m;
  return 1000;
}

export { FAINT };
