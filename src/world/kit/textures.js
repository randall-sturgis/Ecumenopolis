// Owner: P4 — minimal working version from the skeleton.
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
