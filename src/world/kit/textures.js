// Owner: P4 — canvas textures: signs, boards, sign atlases, window atlases, glows and grime.
import * as THREE from 'three';

/**
 * Canvas textures. Everything is drawn in code; there are no image files.
 * Textures made by sign() and board() belong to the caller, who disposes them with the place.
 * windowAtlas() and grime() are shared and cached.
 */
const MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace';
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

function canvas(width, height) {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  return element;
}

function finish(element) {
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.userData.aspect = element.width / element.height;
  return texture;
}

/**
 * A one-line sign. `texture.userData.aspect` is width / height, so a plane of height h should be h × aspect wide.
 * opts: { bg, ink, border, height (px), mono, bold, padding }
 */
export function sign(text, { bg = '#1d1c1a', ink = '#f2d9a0', border = null, height = 64, mono = false, bold = true, padding = 0.35 } = {}) {
  const font = `${bold ? '600 ' : ''}${Math.round(height * 0.62)}px ${mono ? MONO : SANS}`;
  const measure = canvas(8, 8).getContext('2d');
  measure.font = font;
  const width = Math.max(height, Math.ceil(measure.measureText(String(text)).width + height * padding * 2));
  const element = canvas(width, height);
  const g = element.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, width, height);
  if (border) {
    g.strokeStyle = border;
    g.lineWidth = Math.max(2, height * 0.06);
    g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, width - g.lineWidth, height - g.lineWidth);
  }
  g.font = font;
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(text), width / 2, height * 0.54);
  return finish(element);
}

/**
 * A multi-line board (departure boards, notices, the census sign). `lines` is an array of strings, or of
 * { text, ink } to colour a line on its own.
 */
export function board(lines, { bg = '#14130f', ink = '#f2d9a0', width = 512, lineHeight = 30, padding = 16, title = null } = {}) {
  const rows = lines.map((line) => (typeof line === 'string' ? { text: line } : line));
  const height = padding * 2 + (rows.length + (title ? 1.4 : 0)) * lineHeight;
  const element = canvas(width, Math.ceil(height));
  const g = element.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, width, element.height);
  g.textBaseline = 'top';
  let y = padding;
  if (title) {
    g.font = `600 ${Math.round(lineHeight * 0.9)}px ${SANS}`;
    g.fillStyle = ink;
    g.fillText(title, padding, y);
    y += lineHeight * 1.4;
  }
  g.font = `${Math.round(lineHeight * 0.68)}px ${MONO}`;
  for (const row of rows) {
    g.fillStyle = row.ink ?? ink;
    g.fillText(row.text, padding, y);
    y += lineHeight;
  }
  return finish(element);
}

let atlas = null;
/**
 * A grid of lit and unlit windows for far facades (emissive). 16 × 16 cells; about a third are lit,
 * in warm and cool tints. Shared: do not dispose.
 */
export function windowAtlas() {
  if (atlas) return atlas;
  const size = 256;
  const cells = 16;
  const element = canvas(size, size);
  const g = element.getContext('2d');
  g.fillStyle = '#0a0a0c';
  g.fillRect(0, 0, size, size);
  let seed = 7;
  const next = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cell = size / cells;
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const lit = next() < 0.34;
      g.fillStyle = lit ? (next() < 0.7 ? '#ffd9a0' : '#cfe0ff') : '#1a1a1e';
      g.globalAlpha = lit ? 0.6 + next() * 0.4 : 1;
      g.fillRect(col * cell + cell * 0.2, row * cell + cell * 0.25, cell * 0.6, cell * 0.5);
    }
  }
  g.globalAlpha = 1;
  atlas = finish(element);
  atlas.wrapS = atlas.wrapT = THREE.RepeatWrapping;
  return atlas;
}

let grimeTexture = null;
/** A soft, tiling greyscale stain for multiplying over walls. Shared: do not dispose. */
export function grime() {
  if (grimeTexture) return grimeTexture;
  const size = 128;
  const element = canvas(size, size);
  const g = element.getContext('2d');
  const image = g.createImageData(size, size);
  let seed = 11;
  const next = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < size * size; i++) {
    const y = Math.floor(i / size);
    const v = 200 + next() * 40 - (y / size) * 30; // a little darker toward the bottom: drips and wear
    image.data.set([v, v, v, 255], i * 4);
  }
  g.putImageData(image, 0, 0);
  grimeTexture = finish(element);
  grimeTexture.wrapS = grimeTexture.wrapT = THREE.RepeatWrapping;
  return grimeTexture;
}

// --- P4 additions ---------------------------------------------------------------------------------

/**
 * Many signs on one canvas, so a whole place's signage is one texture and (merged) one draw call.
 * entries: [{ text, sub?, bg?, ink?, subInk?, border?, mono?, height?, padding?, align?, minWidth? }]
 * Returns { texture, rects }, where rects[i] = { u0, v0, u1, v1, aspect } for entries[i]; use it with
 * geometry.atlasPlane(h * rect.aspect, h, rect). The texture belongs to the caller (dispose with the place).
 */
export function signAtlas(entries, { width = 2048, bg = '#1d1c1a', ink = '#f2d9a0', gap = 4 } = {}) {
  const measure = canvas(8, 8).getContext('2d');
  // Lay out on shelves (rows), left to right.
  const boxes = entries.map((entry) => {
    const height = entry.height ?? 64;
    const mono = entry.mono ?? false;
    const font = `${entry.bold === false ? '' : '600 '}${Math.round(height * (entry.sub ? 0.46 : 0.62))}px ${mono ? MONO : SANS}`;
    const subFont = `${Math.round(height * 0.24)}px ${MONO}`;
    measure.font = font;
    let w = measure.measureText(String(entry.text)).width;
    if (entry.sub) {
      measure.font = subFont;
      w = Math.max(w, measure.measureText(String(entry.sub)).width);
    }
    const padding = entry.padding ?? 0.35;
    const boxW = Math.min(width - gap * 2, Math.max(entry.minWidth ?? height, Math.ceil(w + height * padding * 2)));
    return { entry, w: boxW, h: height, font, subFont };
  });
  let x = gap;
  let y = gap;
  let rowH = 0;
  for (const b of boxes) {
    if (x + b.w + gap > width) {
      x = gap;
      y += rowH + gap;
      rowH = 0;
    }
    b.x = x;
    b.y = y;
    x += b.w + gap;
    rowH = Math.max(rowH, b.h);
  }
  const total = y + rowH + gap;
  const height = 2 ** Math.ceil(Math.log2(Math.max(64, total)));
  const element = canvas(width, height);
  const g = element.getContext('2d');
  g.fillStyle = '#000000';
  g.fillRect(0, 0, width, height);
  const rects = [];
  for (const b of boxes) {
    const e = b.entry;
    g.fillStyle = e.bg ?? bg;
    g.fillRect(b.x, b.y, b.w, b.h);
    if (e.border) {
      g.strokeStyle = e.border;
      const lw = Math.max(2, b.h * 0.06);
      g.lineWidth = lw;
      g.strokeRect(b.x + lw / 2, b.y + lw / 2, b.w - lw, b.h - lw);
    }
    g.fillStyle = e.ink ?? ink;
    g.textBaseline = 'middle';
    const align = e.align ?? 'center';
    g.textAlign = align;
    const tx = align === 'left' ? b.x + b.h * 0.3 : b.x + b.w / 2;
    g.font = b.font;
    if (e.sub) {
      g.fillText(String(e.text), tx, b.y + b.h * 0.36);
      g.font = b.subFont;
      g.fillStyle = e.subInk ?? e.ink ?? ink;
      g.fillText(String(e.sub), tx, b.y + b.h * 0.76);
    } else g.fillText(String(e.text), tx, b.y + b.h * 0.54);
    // Half-texel inset so neighbours never bleed in.
    rects.push({
      u0: (b.x + 0.5) / width,
      u1: (b.x + b.w - 0.5) / width,
      v1: 1 - (b.y + 0.5) / height,
      v0: 1 - (b.y + b.h - 0.5) / height,
      aspect: b.w / b.h,
    });
  }
  const texture = finish(element);
  texture.anisotropy = 8;
  return { texture, rects };
}

let glowTexture = null;
/** A soft round glow (white centre to transparent), for sparks, lamp halos and light pools. Shared. */
export function glow() {
  if (glowTexture) return glowTexture;
  const size = 128;
  const element = canvas(size, size);
  const g = element.getContext('2d');
  const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  glowTexture = finish(element);
  return glowTexture;
}

let fadeTexture = null;
/** A vertical fade: opaque white at the bottom to transparent at the top. For light shafts and haze cards. Shared. */
export function fade() {
  if (fadeTexture) return fadeTexture;
  const element = canvas(4, 128);
  const g = element.getContext('2d');
  const gradient = g.createLinearGradient(0, 128, 0, 0);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 4, 128);
  fadeTexture = finish(element);
  return fadeTexture;
}

let gratingTexture = null;
/** Floor grating / ceiling grille: a dark bar lattice with transparent gaps. Shared; repeat-wrapped. */
export function grating() {
  if (gratingTexture) return gratingTexture;
  const size = 64;
  const element = canvas(size, size);
  const g = element.getContext('2d');
  g.clearRect(0, 0, size, size);
  g.fillStyle = 'rgba(30,28,26,1)';
  for (let i = 0; i < 4; i++) {
    g.fillRect(i * 16, 0, 4, size);
    g.fillRect(0, i * 16, size, 3);
  }
  gratingTexture = finish(element);
  gratingTexture.wrapS = gratingTexture.wrapT = THREE.RepeatWrapping;
  return gratingTexture;
}

let beltTexture = null;
/** The slidewalk's ribbed belt (grey slats, a yellow edge). Shared; the caller scrolls `offset`. */
export function belt() {
  if (beltTexture) return beltTexture;
  const element = canvas(64, 64);
  const g = element.getContext('2d');
  g.fillStyle = '#3a3936';
  g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    g.fillStyle = '#504e49';
    g.fillRect(0, y, 64, 5);
    g.fillStyle = '#2a2927';
    g.fillRect(0, y + 5, 64, 1);
  }
  g.fillStyle = '#9a7a2a';
  g.fillRect(0, 0, 4, 64);
  g.fillRect(60, 0, 4, 64);
  beltTexture = finish(element);
  beltTexture.wrapS = beltTexture.wrapT = THREE.RepeatWrapping;
  return beltTexture;
}

/**
 * A small painted card of somewhere with a sky (the picture on a cell wall): a gradient sky, a low sun,
 * hills, water. Generated from `seed`; the caller disposes it.
 */
export function picture(seed = 3, { width = 160, height = 112 } = {}) {
  let s = seed >>> 0 || 1;
  const next = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const element = canvas(width, height);
  const g = element.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, height * 0.62);
  const hue = 190 + next() * 30;
  sky.addColorStop(0, `hsl(${hue}, 45%, 52%)`);
  sky.addColorStop(1, `hsl(${30 + next() * 20}, 70%, 78%)`);
  g.fillStyle = sky;
  g.fillRect(0, 0, width, height);
  g.fillStyle = 'rgba(255,240,200,0.95)';
  g.beginPath();
  g.arc(width * (0.25 + next() * 0.5), height * 0.5, height * 0.09, 0, Math.PI * 2);
  g.fill();
  for (let layer = 0; layer < 3; layer++) {
    g.fillStyle = `hsl(${110 + layer * 12}, ${30 - layer * 6}%, ${42 - layer * 10}%)`;
    g.beginPath();
    g.moveTo(0, height);
    const base = height * (0.55 + layer * 0.1);
    for (let x = 0; x <= width; x += 8) g.lineTo(x, base - Math.sin(x * 0.03 + next() * 0.3 + layer) * height * 0.06 - next() * 3);
    g.lineTo(width, height);
    g.fill();
  }
  g.fillStyle = 'rgba(140,180,200,0.7)';
  g.fillRect(0, height * 0.86, width, height * 0.14);
  g.strokeStyle = '#e8e0cc';
  g.lineWidth = 6;
  g.strokeRect(3, 3, width - 6, height - 6);
  return finish(element);
}

/**
 * A terminal screen: a dark glass with a few lines of mono text and a cursor block. The caller disposes it.
 */
export function screen(lines, { bg = '#0b1410', ink = '#8fe0b0', width = 256, height = 160, title = null } = {}) {
  const element = canvas(width, height);
  const g = element.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, width, height);
  const lh = Math.floor(height / (lines.length + (title ? 2.2 : 1)));
  g.textBaseline = 'top';
  let y = lh * 0.4;
  if (title) {
    g.font = `600 ${Math.round(lh * 0.8)}px ${SANS}`;
    g.fillStyle = ink;
    g.fillText(title, 10, y);
    y += lh * 1.3;
  }
  g.font = `${Math.round(lh * 0.66)}px ${MONO}`;
  for (const line of lines) {
    g.fillStyle = typeof line === 'string' ? ink : line.ink ?? ink;
    g.fillText(typeof line === 'string' ? line : line.text, 10, y);
    y += lh;
  }
  g.fillStyle = ink;
  g.fillRect(10, y + 2, lh * 0.4, lh * 0.6);
  // Scanlines.
  g.fillStyle = 'rgba(0,0,0,0.18)';
  for (let sy = 0; sy < height; sy += 3) g.fillRect(0, sy, width, 1);
  return finish(element);
}

/**
 * A facade window atlas with its own seed and tints (windowAtlas() is the shared default).
 * cells × cells windows; `lit` is the lit fraction. The caller disposes it.
 */
export function facadeAtlas({ seed = 5, cells = 16, size = 256, lit = 0.34, warm = '#ffd9a0', cool = '#cfe0ff', dark = '#1a1a1e', bg = '#0a0a0c', tall = false } = {}) {
  const element = canvas(size, size);
  const g = element.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, size, size);
  let s = seed >>> 0 || 1;
  const next = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const cell = size / cells;
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const on = next() < lit;
      g.fillStyle = on ? (next() < 0.72 ? warm : cool) : dark;
      g.globalAlpha = on ? 0.55 + next() * 0.45 : 1;
      if (tall) g.fillRect(col * cell + cell * 0.3, row * cell + cell * 0.1, cell * 0.4, cell * 0.75);
      else g.fillRect(col * cell + cell * 0.18, row * cell + cell * 0.3, cell * 0.64, cell * 0.42);
    }
  }
  g.globalAlpha = 1;
  const texture = finish(element);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}
