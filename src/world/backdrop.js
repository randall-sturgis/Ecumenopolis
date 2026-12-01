// Owner: P4 — the scale techniques (§7.4): corridor recessions, shaft rings with window wake, gravitic columns,
// welding sparks, glow cards. Everything here is instanced or merged; a recession is ~7 draw calls, a shaft ~8.
import * as THREE from 'three';
import { RENDER } from '../config.js';
import { box, plane, cylinder, annulus, arcWall, railRing, atlasPlane, MergeBuilder } from './kit/geometry.js';
import { emissive, palette as paletteOf, vertexLambert, vertexGlow, signFace, basic } from './kit/materials.js';
import { facadeAtlas, signAtlas, glow as glowTexture, fade as fadeTexture } from './kit/textures.js';
import { InstancedBatch, StripSet } from './kit/instancing.js';

const TAU = Math.PI * 2;
const pal = (p) => (typeof p === 'string' || p == null ? paletteOf(p) : p);

/** A tiny seeded generator, so backdrops never touch Math.random. */
function rngFrom(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = s;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

const shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k);
const mixHex = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k);

// =====================================================================================================
// Corridor cross-section and module (shared by the corridor builder and the recession)
// =====================================================================================================

/**
 * The corridor's cross-section: where the galleries are.
 *   { width, height, tiers, half, ground, pitch, galleries: [y…], galleryDepth, ceiling, shopHeight }
 */
export function corridorSection({ width = 24, height = 22, tiers = 3 } = {}) {
  const ground = tiers >= 3 ? 6 : 7;
  const pitch = tiers > 0 ? (height - ground - 3) / tiers : 0;
  const galleries = [];
  for (let i = 0; i < tiers; i++) galleries.push(ground + i * pitch);
  return { width, height, tiers, half: width / 2, ground, pitch, galleries, galleryDepth: 2.2, ceiling: height, shopHeight: Math.min(4.2, ground - 1.4) };
}

/**
 * Add one corridor module (both sides, floor and ceiling) to a MergeBuilder, spanning local z from z0 to z0 − M.
 *   opts: { section, module (M), palette, lit, glow (materials), rng, detail (0 far … 2 near),
 *           sides: ['left','right'] (which facades to build), shopFor(side, i) → { colour, shutter, kind } }
 * Lit windows and shop interiors go to the glow material. Returns nothing; the caller builds.
 */
export function corridorModule(merge, opts) {
  const { section: S, module: M = 8, lit, glow, rng = Math.random, detail = 1 } = opts;
  const P = pal(opts.palette);
  const z0 = opts.z0 ?? 0;
  const zc = z0 - M / 2;
  const H = S.height;
  const half = S.half;
  const sides = opts.sides ?? ['left', 'right'];

  if (opts.shell !== false) {
    // Floor, gutter kerbs, ceiling, the transverse beam and the ducts.
    merge.add(box(S.width, 0.3, M), { position: [0, -0.3, zc], color: P.floor }, lit);
    for (const sx of [-1, 1]) merge.add(box(0.5, 0.14, M), { position: [sx * (half - 0.6), 0, zc], color: shade(P.floor, 0.8) }, lit);
    merge.add(box(S.width + 2, 0.6, M), { position: [0, H, zc], color: shade(P.wall, 0.55) }, lit);
    merge.add(box(S.width, 0.9, 0.6), { position: [0, H - 0.9, z0], color: shade(P.trim, 0.7) }, lit);
    if (detail >= 1) {
      for (const dx of [-0.32, 0.3]) merge.add(cylinder(0.55, 0.55, M, 8), { position: [dx * S.width, H - 1.9, zc], rotation: [Math.PI / 2, 0, 0], color: shade(P.metal, 0.8) }, lit);
      merge.add(box(1.2, 0.5, M), { position: [0.05 * S.width, H - 1.5, zc], color: shade(P.metal, 0.65) }, lit);
    }
  }

  for (const side of sides) {
    const sx = side === 'left' ? -1 : 1;
    const wallX = sx * half;
    const shop = opts.shopFor?.(side, z0) ?? { kind: rng() < 0.2 ? 'shutter' : 'shop', colour: P.shops[Math.floor(rng() * P.shops.length)] };
    const kind = shop.kind ?? 'shop';
    const colour = shop.colour ?? P.shops[0];
    const shopW = shop.width ?? M - 1.4;
    const shopH = S.shopHeight;
    const recess = 1.3;
    const cheek = (M - shopW) / 2;

    // Wall above the ground tier (always), and the ground tier itself.
    merge.add(box(0.6, H - shopH, M), { position: [wallX + sx * 0.3, shopH, zc], color: P.wall }, lit);
    if (kind === 'blank') {
      merge.add(box(0.6, shopH, M), { position: [wallX + sx * 0.3, 0, zc], color: shade(P.wall, 0.92) }, lit);
    } else if (kind !== 'open') {
      // Cheeks either side of the opening, and the recess: back, sides, ceiling, floor.
      for (const cz of [z0 - cheek / 2, z0 - M + cheek / 2]) merge.add(box(0.6, shopH, cheek), { position: [wallX + sx * 0.3, 0, cz], color: shade(P.wall, 0.92) }, lit);
      merge.add(box(0.2, shopH, shopW), { position: [wallX + sx * (recess + 0.1), 0, zc], color: shade(colour, 0.5) }, lit);
      for (const ez of [zc + shopW / 2, zc - shopW / 2]) merge.add(box(recess, shopH, 0.1), { position: [wallX + sx * recess / 2, 0, ez], color: shade(colour, 0.42) }, lit);
      merge.add(box(recess, 0.1, shopW), { position: [wallX + sx * recess / 2, shopH - 0.1, zc], color: shade(colour, 0.35) }, lit);
      merge.add(box(recess, 0.3, shopW), { position: [wallX + sx * recess / 2, -0.3, zc], color: shade(P.floor, 0.7) }, lit);
      if (kind === 'shutter') {
        merge.add(box(0.12, shopH, shopW), { position: [wallX + sx * 0.06, 0, zc], color: shade(P.metal, 0.6) }, lit);
        if (detail >= 2) for (let y = 0.3; y < shopH; y += 0.35) merge.add(box(0.03, 0.05, shopW), { position: [wallX - sx * 0.01, y, zc], color: shade(P.metal, 0.45) }, lit);
      } else if (kind === 'shop') {
        // The lit interior: brighter under the lamps at the top, falling off toward the counter.
        merge.add(plane(shopW - 0.2, shopH - 0.4), {
          position: [wallX + sx * (recess - 0.02), shopH / 2, zc], rotationY: -sx * Math.PI / 2, color: shade(shop.glow ?? P.glow, shop.dim ?? 0.7),
          colorFn: (x, y, z, base, out) => out.copy(base).multiplyScalar(y > shopH / 2 ? 1.1 : 0.42),
        }, opts.shopGlow ?? glow);
        if (shop.counter !== false) {
          merge.add(box(0.7, 1.05, shopW - 0.4), { position: [wallX + sx * 0.15, 0, zc], color: shade(colour, 0.8) }, lit);
          if (detail >= 1) merge.add(box(0.8, 0.06, shopW - 0.3), { position: [wallX + sx * 0.15, 1.05, zc], color: shade(P.trim, 1.1) }, lit);
        }
        if (detail >= 2 && shop.shelves !== false) {
          for (const y of [1.6, 2.3, 3.0]) merge.add(box(0.4, 0.05, shopW - 0.8), { position: [wallX + sx * (recess - 0.3), y, zc], color: shade(colour, 0.4) }, lit);
          // Wares: a scatter of small boxes and jars on the shelves.
          for (let k = 0; k < 10; k++) {
            const y = [1.65, 2.35, 3.05][k % 3];
            const wz = zc + (rng() - 0.5) * (shopW - 1.2);
            merge.add(box(0.22, 0.15 + rng() * 0.25, 0.2 + rng() * 0.3), { position: [wallX + sx * (recess - 0.3), y, wz], color: P.shops[Math.floor(rng() * P.shops.length)] }, lit);
          }
        }
      }
      // Sign band above the opening (the builder may face it with text).
      merge.add(box(0.25, 0.9, shopW + 0.4), { position: [wallX - sx * 0.12, shopH + 0.2, zc], color: colour }, lit);
      if (detail >= 1 && shop.awning !== false && kind === 'shop') {
        merge.add(box(1.4, 0.08, shopW), { position: [wallX - sx * 0.75, shopH - 0.15, zc], rotation: [0, 0, sx * 0.2], color: shade(colour, 0.9) }, lit);
      }
    }
    // Pillar at the module boundary.
    if (shop.pillar !== false) {
      merge.add(box(0.9, H, 0.9), { position: [wallX - sx * 0.45, 0, z0], color: shade(P.wall, 0.85) }, lit);
      merge.add(box(1.0, 0.4, 1.0), { position: [wallX - sx * 0.45, 0, z0], color: shade(P.trim, 0.8) }, lit);
    }

    // Upper tiers: gallery slab, parapet, rail, doors and lit transoms.
    const D = S.galleryDepth;
    const doors = Math.max(2, Math.round(M / 2.6));
    for (const gy of S.galleries) {
      merge.add(box(D, 0.4, M), { position: [wallX - sx * D / 2, gy - 0.4, zc], color: shade(P.floor, 0.9) }, lit);
      merge.add(box(0.12, 1.05, M), { position: [wallX - sx * (D - 0.06), gy, zc], color: shade(P.trim, 0.85) }, lit);
      merge.add(box(0.18, 0.08, M), { position: [wallX - sx * (D - 0.06), gy + 1.05, zc], color: P.metal }, lit);
      // Soffit lamp under the slab edge (warm, small).
      merge.add(box(0.12, 0.05, M * 0.8), { position: [wallX - sx * (D - 0.3), gy - 0.46, zc], color: shade(P.glow, 0.7) }, glow);
      for (let d = 0; d < doors; d++) {
        const dz = z0 - (d + 0.5) * (M / doors);
        merge.add(box(0.06, 2.1, 1.0), { position: [wallX - sx * 0.01, gy, dz], color: P.dark }, lit);
        const on = rng() < (opts.litFraction ?? 0.55);
        const tint = rng() < 0.75 ? P.glow : P.cool;
        merge.add(plane(0.8, 0.32), { position: [wallX - sx * 0.05, gy + 2.35, dz], rotationY: -sx * Math.PI / 2, color: on ? shade(tint, 0.6 + rng() * 0.4) : shade(P.dark, 1.3) }, glow);
        if (detail >= 2 && rng() < 0.3) {
          // A crate, a plant, a chair outside the door.
          merge.add(box(0.5, 0.45 + rng() * 0.3, 0.5), { position: [wallX - sx * 0.5, gy, dz + 0.9], color: shade(P.shops[Math.floor(rng() * 8)], 0.8) }, lit);
        }
      }
      if (detail >= 2) {
        // Life on the galleries: washing strung along the rail, a pipe run under the slab, a cloth hung over the edge.
        if (rng() < (opts.laundry ?? 0.35)) {
          const lx = wallX - sx * (D - 0.25);
          merge.add(box(0.015, 0.015, M - 1), { position: [lx, gy + 1.75, zc], color: '#3a3630' }, lit);
          const n = 3 + Math.floor(rng() * 4);
          for (let k = 0; k < n; k++) {
            const cz = z0 - 0.8 - k * ((M - 1.6) / n) - rng() * 0.3;
            const h = 0.35 + rng() * 0.45;
            merge.add(box(0.02, h, 0.35 + rng() * 0.3), { position: [lx, gy + 1.75 - h, cz], color: P.people[Math.floor(rng() * P.people.length)] }, lit);
          }
        }
        merge.add(cylinder(0.07, 0.07, M, 6), { position: [wallX - sx * 0.35, gy - 0.65, zc], rotation: [Math.PI / 2, 0, 0], color: shade(P.metal, 0.7) }, lit);
        if (rng() < (opts.cloths ?? 0.12)) {
          merge.add(box(0.03, 1.4 + rng() * 0.8, 1.2 + rng() * 0.8), { position: [wallX - sx * (D + 0.02), gy - 1.3, zc + (rng() - 0.5) * 3], color: P.banner }, lit);
        }
      }
    }
  }
}

// =====================================================================================================
// Recession (§7.4.1)
// =====================================================================================================

/**
 * An additive material that fades with distance instead of fogging (for far window glows that should twinkle
 * through the haze). Not cached.
 */
function fadeGlowMaterial(map, { color = '#ffffff', near = 300, far = 4000, min = 0.12, repeat = [1, 1] } = {}) {
  const material = new THREE.MeshBasicMaterial({ map, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  if (map) map.repeat.set(repeat[0], repeat[1]);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFadeNear = { value: near };
    shader.uniforms.uFadeFar = { value: far };
    shader.uniforms.uFadeMin = { value: min };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vDepthF;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDepthF = -mvPosition.z;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vDepthF;\nuniform float uFadeNear; uniform float uFadeFar; uniform float uFadeMin;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb *= mix(1.0, uFadeMin, smoothstep(uFadeNear, uFadeFar, vDepthF));');
  };
  material.customProgramCacheKey = () => 'p4fadeGlow';
  return material;
}

/**
 * Recession (§7.4.1): the facade module repeated out to 4 km past the walkable segment, as three instanced
 * tiers plus converging light strips and a vanishing-point glow. Used by corridor, works and station.
 *
 * params: {
 *   palette, width, height, tiers, module (m), seed,
 *   from: [x,y,z]  where the recession starts (the end of the walkable segment),
 *   dir: [dx,dz]   which way it runs,
 *   length         total length (default RENDER.recession.shellTo = 4000),
 *   simpleTo       end of the simplified-module tier (default 600),
 *   glow           vanishing-point colour, stripColor, litFraction,
 *   makeModule(merge, { lit, glow, section, module, palette, rng })  optional custom module (works, station);
 *   signs: { prefix, start, step (metres per sign), sign: +1|-1 (count up or down), until (m), suffix }
 *   shellTint      colour multiplier for the far shells
 * }
 * Returns a Group. group.userData = { stripMaterials, update(dt, t), dispose() }: add the strip materials to
 * view.lights.stripMaterials and call dispose() with the place.
 */
export function recession(params = {}) {
  const group = new THREE.Group();
  group.name = 'recession';
  const owned = [];
  const stripMaterials = [];
  group.userData = { stripMaterials, update() {}, dispose: () => owned.forEach((o) => o.dispose()) };
  if (!params.from || !params.dir) return group;

  const P = pal(params.palette);
  const S = corridorSection({ width: params.width ?? 24, height: params.height ?? 22, tiers: params.tiers ?? 3 });
  const M = params.module ?? 8;
  const length = params.length ?? RENDER.recession.shellTo;
  const simpleTo = Math.min(params.simpleTo ?? RENDER.recession.simpleTo, length);
  const rng = rngFrom(params.seed ?? 7);
  const quality = RENDER.quality === 'low' ? RENDER.lowQualityMul : 1;

  // Orient: local −z runs along dir.
  const [dx, dz] = params.dir;
  group.position.set(params.from[0], params.from[1] ?? 0, params.from[2]);
  group.rotation.y = Math.atan2(-dx, -dz);

  // --- Tier 1: simplified modules out to `simpleTo`, two variants by rotation ----------------------
  const lit = vertexLambert();
  const glowMat = vertexGlow({ fogResist: 0.45 });
  const merge = new MergeBuilder();
  if (params.makeModule) params.makeModule(merge, { lit, glow: glowMat, section: S, module: M, palette: P, rng });
  else corridorModule(merge, { section: S, module: M, palette: P, lit, glow: glowMat, rng, detail: 0, z0: 0, litFraction: params.litFraction ?? 0.5 });
  const geoms = merge.buildGeometries();
  const count = Math.max(1, Math.ceil(simpleTo / M));
  for (const [material, geometry] of geoms) {
    owned.push(geometry);
    const batch = new InstancedBatch(geometry, material, count);
    for (let i = 0; i < count; i++) {
      const flip = rng() < 0.5;
      const k = 0.82 + rng() * 0.3;
      const tint = new THREE.Color(k, k * (0.97 + rng() * 0.05), k * (0.95 + rng() * 0.08));
      // Rotating by π swaps the sides and runs the module the other way, so shift it back by M.
      if (flip) batch.set(i, 0, 0, -i * M - M, Math.PI, 1, tint);
      else batch.set(i, 0, 0, -i * M, 0, 1, tint);
    }
    batch.count = count;
    batch.commit();
    batch.mesh.name = 'recession:near';
    owned.push(batch);
    group.add(batch.mesh);
  }

  // --- Tier 2: box shells with window atlas to `length` -------------------------------------------
  const shellLength = length - simpleTo;
  if (shellLength > 0) {
    const zc = -simpleTo - shellLength / 2;
    const shell = new MergeBuilder();
    const shellMat = vertexLambert();
    const tint = params.shellTint ?? 0.55;
    for (const sx of [-1, 1]) {
      shell.add(box(0.5, S.height, shellLength), { position: [sx * (S.half + 0.25), 0, zc], color: shade(P.wall, tint) }, shellMat);
      for (const gy of S.galleries) {
        shell.add(box(S.galleryDepth, 0.4, shellLength), { position: [sx * (S.half - S.galleryDepth / 2), gy - 0.4, zc], color: shade(P.floor, tint) }, shellMat);
        shell.add(box(0.12, 1.0, shellLength), { position: [sx * (S.half - S.galleryDepth), gy, zc], color: shade(P.trim, tint) }, shellMat);
      }
    }
    shell.add(box(S.width, 0.3, shellLength), { position: [0, -0.3, zc], color: shade(P.floor, 0.8) }, shellMat);
    shell.add(box(S.width + 1, 0.6, shellLength), { position: [0, S.height, zc], color: shade(P.wall, 0.4) }, shellMat);
    const shellGroup = shell.build();
    shellGroup.children.forEach((m) => {
      m.name = 'recession:shell';
      owned.push(m.geometry);
    });
    group.add(shellGroup);

    // The windows: one additive plane per side with a facade atlas, fading with distance (not fog).
    const atlas = facadeAtlas({ seed: (params.seed ?? 7) + 3, lit: params.litFraction ?? 0.38, warm: P.glow, cool: P.cool, dark: '#000000', bg: '#000000' });
    owned.push(atlas);
    const windowMat = fadeGlowMaterial(atlas, { color: '#ffffff', near: simpleTo, far: length * 0.9, min: 0.15, repeat: [shellLength / 40, (S.height - S.ground) / 22] });
    owned.push(windowMat);
    const windows = new MergeBuilder();
    const wh = S.height - S.ground - 1;
    for (const sx of [-1, 1]) {
      windows.add(plane(shellLength, wh), { position: [sx * (S.half - 0.05), S.ground + wh / 2, zc], rotationY: -sx * Math.PI / 2 }, windowMat);
      // Ground-tier shop glows: a low band.
      windows.add(plane(shellLength, S.shopHeight * 0.7), { position: [sx * (S.half - 0.05), S.shopHeight * 0.45, zc], rotationY: -sx * Math.PI / 2 }, windowMat);
    }
    const windowGroup = windows.build();
    windowGroup.children.forEach((m) => {
      m.name = 'recession:windows';
      m.renderOrder = 1;
      owned.push(m.geometry);
    });
    group.add(windowGroup);
  }

  // --- Ceiling strips converging to one hot line ----------------------------------------------------
  const nearStrips = Math.ceil(simpleTo / M);
  const farStep = quality < 1 ? 80 : 40; // low quality: half the far strips
  const farStrips = Math.ceil(Math.max(0, length - simpleTo) / farStep);
  const rows = [-0.17, 0.17];
  const stripGeom = box(0.45, 0.08, 1);
  const strips = new StripSet(stripGeom, params.stripColor ?? P.light, (nearStrips + farStrips) * rows.length, { intensity: 1.25, fogResist: 0.62, nightColor: P.night });
  let n = 0;
  for (let i = 0; i < nearStrips; i++) {
    for (const r of rows) strips.set(n++, r * S.width, S.height - 2.6, -i * M - M / 2, 0, [1, 1, M * 0.7]);
  }
  for (let i = 0; i < farStrips; i++) {
    for (const r of rows) strips.set(n++, r * S.width, S.height - 2.6, -simpleTo - i * farStep - farStep / 2, 0, [1.6, 1, farStep * 0.8]);
  }
  strips.count = n;
  strips.commit();
  strips.mesh.name = 'recession:strips';
  owned.push(strips);
  stripMaterials.push(strips.material);
  group.add(strips.mesh);

  // --- Distance signs, counting metres you will never walk ------------------------------------------
  if (params.signs) {
    const sg = params.signs;
    const step = sg.step ?? 200;
    const until = Math.min(sg.until ?? 1600, length);
    const entries = [];
    const at = [];
    for (let d = step; d <= until; d += step) {
      const value = (sg.start ?? 0) + (sg.sign ?? 1) * d;
      entries.push({ text: `${sg.prefix ?? ''} ${Math.round(value).toLocaleString('en-US')} m`.trim(), bg: P.sign, ink: P.ink, border: P.accent, height: 64 });
      at.push(d);
    }
    if (entries.length) {
      const { texture, rects } = signAtlas(entries, { width: 1024 });
      owned.push(texture);
      const material = signFace(texture, { fogResist: 0.25, side: THREE.DoubleSide });
      owned.push(material);
      const signs = new MergeBuilder();
      const h = 1.3;
      rects.forEach((rect, i) => {
        const g = atlasPlane(h * rect.aspect, h, rect);
        signs.add(g, { position: [0, S.height - 4.2, -at[i]] }, material);
        g.dispose();
        // The hanger.
      });
      const signGroup = signs.build();
      signGroup.children.forEach((m) => {
        m.name = 'recession:signs';
        owned.push(m.geometry);
      });
      group.add(signGroup);
    }
  }

  // --- The vanishing point ------------------------------------------------------------------------
  const card = glowCard({ color: params.glow ?? P.light, size: S.height * 1.6, opacity: 0.55 });
  card.position.set(0, S.height * 0.45, -length * 0.98);
  card.name = 'recession:glow';
  group.add(card);

  return group;
}

// =====================================================================================================
// Shaft rings (§7.4.2)
// =====================================================================================================

/**
 * How many of a shift's people are home and awake at an Ostrevane hour (0..1), with ramps at the edges so
 * windows wink on and off over a few game minutes rather than all at once.
 *   group 0: dawn shift (06:30–14:30), 1: swing (14:30–22:30), 2: night (22:30–06:30)
 */
export function wakeFraction(group, hour) {
  const h = ((hour % 24) + 24) % 24;
  // [from, to] spans when this shift is home and awake, in hours; each edge ramps over `ramp` hours.
  const spans = [
    [[5.0, 6.2], [15.0, 22.2]],
    [[8.4, 14.0], [23.0, 25.2]],
    [[7.0, 9.6], [16.0, 21.9]],
  ][group] ?? [];
  const ramp = 0.35;
  let v = 0;
  for (const [a, b] of spans) {
    for (const shift of [-24, 0, 24]) {
      const x = h + shift;
      const up = Math.min(1, Math.max(0, (x - a) / ramp));
      const down = Math.min(1, Math.max(0, (b - x) / ramp));
      v = Math.max(v, Math.min(up, down));
    }
  }
  return 0.08 + 0.84 * v;
}

const WINDOW_VERT = /* glsl */ `
  attribute float aWake;
  attribute float aTint;
  uniform vec3 uWake;
  uniform float uPlayerY;
  uniform float uAboveK;
  uniform float uBelowK;
  varying float vLit;
  varying float vTint;
  varying float vHaze;
  varying float vAbove;
  varying vec2 vUv;
  #include <common>
  void main() {
    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
    float g = floor(aWake);
    float j = fract(aWake);
    float awake = g < 0.5 ? uWake.x : (g < 1.5 ? uWake.y : uWake.z);
    vLit = step(j, awake);
    vTint = aTint;
    float dy = wp.y - uPlayerY;
    vAbove = step(0.0, dy);
    vHaze = dy > 0.0 ? 1.0 - exp(-dy * uAboveK) : 1.0 - exp(dy * uBelowK);
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WINDOW_FRAG = /* glsl */ `
  uniform vec3 uWarm;
  uniform vec3 uCool;
  uniform vec3 uOff;
  uniform vec3 uHazeAbove;
  uniform float uBright;
  varying float vLit;
  varying float vTint;
  varying float vHaze;
  varying float vAbove;
  varying vec2 vUv;
  void main() {
    vec3 on = mix(uWarm, uCool, step(0.72, vTint)) * (0.75 + 0.5 * fract(vTint * 7.13));
    vec3 c = mix(uOff, on * uBright, vLit);
    // A soft frame so a lit window is not a flat card.
    vec2 e = abs(vUv - 0.5) * 2.0;
    c *= 1.0 - 0.35 * smoothstep(0.75, 1.0, max(e.x, e.y));
    // Above: lit windows bloom into the haze. Below: they sink into the dark.
    vec3 above = mix(c, uHazeAbove, vHaze * (1.0 - 0.55 * vLit));
    vec3 below = c * (1.0 - vHaze * (0.92 - 0.25 * vLit));
    gl_FragColor = vec4(mix(below, above, vAbove), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * The geometry of one gallery ring at local y = 0 (slab, parapet, rail, facade wall with doors), as a
 * MergeBuilder fill. Used by shaftRings (instanced) and by the well builder (the walkable ring).
 *   opts: { R (void radius), W (ring width), pitch, palette, lit, segments, doors, mouths: [angles], from, to }
 */
export function ringParts(merge, opts) {
  const { R, W, pitch, lit } = opts;
  const P = pal(opts.palette);
  const seg = opts.segments ?? 64;
  const from = opts.from ?? 0;
  const span = opts.to != null ? opts.to - from : TAU;
  const segs = Math.max(4, Math.round((seg * span) / TAU));
  const slab = 0.45;
  // Slab: top, bottom, inner edge.
  merge.add(annulus(R, R + W + 0.3, segs, from, span), { position: [0, 0, 0], color: P.floor }, lit);
  merge.add(annulus(R, R + W + 0.3, segs, from, span, true), { position: [0, -slab, 0], color: shade(P.wall, 0.7) }, lit);
  merge.add(arcWall(R, slab, segs, from, span, false), { position: [0, -slab, 0], color: shade(P.trim, 0.9) }, lit);
  const far = opts.lod === 'far';
  if (opts.parapet !== false) ringParapet(merge, { R, palette: P, lit, segments: seg, from, to: from + span, postEvery: opts.postEvery ?? (far ? 7 : 2.2), lod: opts.lod });
  // The facade: wall from floor to the next slab, with doors. `gaps` ([[angle, halfAngle]…]) leave real openings.
  const wallR = R + W;
  const gaps = (opts.gaps ?? []).map(([a, h]) => [a - h, a + h]).sort((x, y) => x[0] - y[0]);
  const inGap = (a) => gaps.some(([g0, g1]) => {
    const d = ((a - (g0 + g1) / 2 + Math.PI * 3) % TAU) - Math.PI;
    return Math.abs(d) < (g1 - g0) / 2;
  });
  let cursor = from;
  const spans = [];
  for (const [g0, g1] of gaps) {
    if (g1 <= from || g0 >= from + span) continue;
    if (g0 > cursor) spans.push([cursor, g0]);
    cursor = Math.max(cursor, g1);
  }
  if (cursor < from + span) spans.push([cursor, from + span]);
  for (const [a0, a1] of spans) {
    const n = Math.max(2, Math.round((segs * (a1 - a0)) / span));
    merge.add(arcWall(wallR, pitch - slab, n, a0, a1 - a0, true), { position: [0, 0, 0], color: P.wall }, lit);
    merge.add(arcWall(wallR - 0.03, 0.25, n, a0, a1 - a0, true), { position: [0, 0, 0], color: shade(P.trim, 0.8) }, lit);
  }
  const doors = opts.doors ?? Math.round((span * wallR) / 2.15);
  const mouths = opts.mouths ?? [];
  for (let i = 0; i < doors; i++) {
    const a = from + ((i + 0.5) / doors) * span;
    if (inGap(a)) continue;
    if (mouths.some((m) => Math.abs(((a - m + Math.PI * 3) % TAU) - Math.PI) < 0.09)) continue;
    const x = Math.sin(a) * (wallR - 0.02);
    const z = Math.cos(a) * (wallR - 0.02);
    // Door leaf (facing the axis) and its frame: flat quads far away, boxes near.
    if (far) {
      merge.add(plane(1.0, 2.1), { position: [x - Math.sin(a) * 0.02, 1.05, z - Math.cos(a) * 0.02], rotationY: a + Math.PI, color: P.dark }, lit);
      merge.add(plane(1.2, 0.1), { position: [x - Math.sin(a) * 0.03, 2.13, z - Math.cos(a) * 0.03], rotationY: a + Math.PI, color: P.metal }, lit);
    } else {
      merge.add(box(1.0, 2.1, 0.05), { position: [x, 0, z], rotationY: a, color: P.dark }, lit);
      merge.add(box(1.2, 0.08, 0.07), { position: [x, 2.1, z], rotationY: a, color: P.metal }, lit);
    }
  }
  // Mouths: dark openings where radial corridors lead off.
  for (const m of mouths) {
    const x = Math.sin(m) * (wallR - 0.01);
    const z = Math.cos(m) * (wallR - 0.01);
    merge.add(box(2.6, 2.9, 0.06), { position: [x, 0, z], rotationY: m, color: shade(P.below, 1.5) }, lit);
    merge.add(box(3.0, 0.3, 0.1), { position: [x, 2.9, z], rotationY: m, color: shade(P.trim, 0.9) }, lit);
  }
}

/**
 * A ring's railing between angles `from` and `to`: kick plate, mid rail, top rail and posts.
 *   opts: { R (void radius), palette, lit, segments (per full turn), from, to, postEvery (m) }
 */
export function ringParapet(merge, opts) {
  const { R, lit } = opts;
  const P = pal(opts.palette);
  const from = opts.from ?? 0;
  const span = (opts.to ?? TAU) - from;
  const segs = Math.max(3, Math.round(((opts.segments ?? 64) * span) / TAU));
  const r = R + 0.08;
  const far = opts.lod === 'far';
  merge.add(arcWall(r, 0.32, segs, from, span, false), { position: [0, 0, 0], color: shade(P.trim, 0.85) }, lit);
  if (!far) merge.add(arcWall(r, 0.32, segs, from, span, true), { position: [0, 0, 0], color: shade(P.trim, 0.7) }, lit);
  if (far) {
    // Far away the rail is a thin band facing the axis.
    merge.add(arcWall(r, 0.1, segs, from, span, false), { position: [0, 0.98, 0], color: P.metal }, lit);
  } else {
    merge.add(railRing(r, 0.06, segs, span, from), { position: [0, 1.05, 0], color: P.metal }, lit);
    merge.add(railRing(r, 0.025, segs, span, from), { position: [0, 0.62, 0], color: shade(P.metal, 0.8) }, lit);
  }
  const posts = Math.max(1, Math.round((span * R) / (opts.postEvery ?? 2.2)));
  for (let i = 0; i <= posts; i++) {
    const a = from + (i / posts) * span;
    if (far) merge.add(plane(0.07, 1.05), { position: [Math.sin(a) * (r - 0.01), 0.52, Math.cos(a) * (r - 0.01)], rotationY: a + Math.PI, color: shade(P.metal, 0.9) }, lit);
    else merge.add(box(0.06, 1.05, 0.06), { position: [Math.sin(a) * r, 0, Math.cos(a) * r], rotationY: a, color: shade(P.metal, 0.9) }, lit);
  }
}

/** Door angles of a ring, in the same order ringParts lays them out (for windows and anchors). */
export function ringDoorAngles({ R, W, from = 0, to = TAU, doors, mouths = [] }) {
  const span = to - from;
  const wallR = R + W;
  const n = doors ?? Math.round((span * wallR) / 2.15);
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = from + ((i + 0.5) / n) * span;
    if (mouths.some((m) => Math.abs(((a - m + Math.PI * 3) % TAU) - Math.PI) < 0.09)) continue;
    out.push(a);
  }
  return out;
}

/**
 * Shaft rings (§7.4.2): the light well's gallery rings, one merged ring geometry instanced per level, window
 * lights that wake by the hour (aWake vs uWake, no CPU per window), a depth tint baked per ring (darker below,
 * hazier above; no fog patch), soffit strips, the skylight disc at the top and the dark below.
 *
 * params: { palette, diameter, ringWidth, levelPitch, topLevel, bottomLevel, rings, level (the player's),
 *           skipLevel (true: leave the player's ring to the builder), windowQuads, seed, mouths: [angles] }
 * Returns { group, update(hour), stripMaterials, setLight(light), levelY(level), dispose() }.
 */
export function shaftRings(params = {}) {
  const group = new THREE.Group();
  group.name = 'shaftRings';
  const owned = [];
  const P = pal(params.palette);
  const cfg = RENDER.well;
  const R = (params.diameter ?? cfg.diameter) / 2;
  const W = params.ringWidth ?? cfg.ringWidth;
  const pitch = params.levelPitch ?? cfg.levelPitch;
  const top = params.topLevel ?? cfg.topLevel;
  const bottom = params.bottomLevel ?? cfg.bottomLevel;
  const ringsWanted = params.rings ?? cfg.rings;
  const level = params.level ?? -62;
  const rng = rngFrom(params.seed ?? 12);
  const quality = RENDER.quality === 'low' ? RENDER.lowQualityMul : 1;
  const levelY = (L) => (L - level) * pitch;
  const mouths = params.mouths ?? [0.4, 2.0, 3.6, 5.2];

  // Which levels get a ring: evenly from top to bottom, `ringsWanted` of them.
  const levels = [];
  for (let i = 0; i < ringsWanted; i++) {
    const L = Math.round(top - (i * (top - bottom)) / Math.max(1, ringsWanted - 1));
    if (params.skipLevel !== false && L === level) continue;
    if (!levels.includes(L)) levels.push(L);
  }

  // --- The rings -----------------------------------------------------------------------------------
  const lit = vertexLambert();
  const merge = new MergeBuilder();
  ringParts(merge, { R, W, pitch, palette: P, lit, segments: 48, mouths, lod: 'far' });
  const ringGeom = merge.buildGeometries().get(lit);
  owned.push(ringGeom);
  const ringMat = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false });
  owned.push(ringMat);
  const rings = new InstancedBatch(ringGeom, ringMat, levels.length);
  levels.forEach((L, i) => rings.set(i, 0, levelY(L), 0, (rng() - 0.5) * 0.2, 1, '#ffffff'));
  rings.count = levels.length;
  rings.commit();
  rings.mesh.name = 'shaft:rings';
  owned.push(rings);
  group.add(rings.mesh);

  // --- Soffit strips: a thin glowing ring under each slab edge -----------------------------------
  const stripGeom = annulus(R + 0.2, R + 0.36, 56, 0, TAU, true);
  const strips = new StripSet(stripGeom, P.light, levels.length + 1, { intensity: 1.1, fogResist: 1, nightColor: P.night });
  strips.material.fog = false;
  levels.forEach((L, i) => strips.set(i, 0, levelY(L) - 0.47, 0, 0, 1));
  strips.count = levels.length;
  strips.commit();
  strips.mesh.name = 'shaft:strips';
  owned.push(strips);
  group.add(strips.mesh);

  // --- Windows that wake ------------------------------------------------------------------------
  const maxQuads = Math.floor((params.windowQuads ?? cfg.windowQuads) * quality);
  const doorAngles = ringDoorAngles({ R, W, mouths });
  const perRing = doorAngles.length * 2;
  const windowCount = Math.min(maxQuads, perRing * levels.length);
  const windowGeom = new THREE.PlaneGeometry(1, 1);
  const windowMat = new THREE.ShaderMaterial({
    vertexShader: WINDOW_VERT,
    fragmentShader: WINDOW_FRAG,
    uniforms: {
      uWake: { value: new THREE.Vector3(0.5, 0.5, 0.5) },
      uPlayerY: { value: 0 },
      uAboveK: { value: 1 / 140 },
      uBelowK: { value: 1 / 110 },
      uWarm: { value: new THREE.Color(P.glow) },
      uCool: { value: new THREE.Color(P.cool) },
      uOff: { value: new THREE.Color(P.dark).multiplyScalar(0.6) },
      uHazeAbove: { value: new THREE.Color(P.above) },
      uBright: { value: 1.0 },
    },
  });
  owned.push(windowGeom, windowMat);
  const windows = new THREE.InstancedMesh(windowGeom, windowMat, Math.max(1, windowCount));
  windows.frustumCulled = false;
  windows.name = 'shaft:windows';
  const wake = new Float32Array(Math.max(1, windowCount));
  const tintA = new Float32Array(Math.max(1, windowCount));
  const dummy = new THREE.Object3D();
  let w = 0;
  const wallR = R + W - 0.06;
  for (const L of levels) {
    if (w >= windowCount) break;
    // Most levels keep one shift (so whole levels blink together); some are mixed.
    const levelGroup = Math.floor(rng() * 3);
    const mixed = rng() < 0.3;
    for (const a of doorAngles) {
      if (w + 2 > windowCount) break;
      const g = mixed ? Math.floor(rng() * 3) : levelGroup;
      const jitter = rng() * 0.999;
      const tint = rng();
      // Transom over the door, and a slot window beside it.
      for (const [dy, side, sw, sh] of [[2.45, 0, 0.9, 0.34], [1.25, 0.82, 0.32, 0.9]]) {
        const ox = Math.cos(a) * side;
        const oz = -Math.sin(a) * side;
        dummy.position.set(Math.sin(a) * wallR + ox, levelY(L) + dy, Math.cos(a) * wallR + oz);
        dummy.rotation.set(0, a + Math.PI, 0);
        dummy.scale.set(sw, sh, 1);
        dummy.updateMatrix();
        windows.setMatrixAt(w, dummy.matrix);
        wake[w] = g + jitter;
        tintA[w] = tint;
        w++;
      }
    }
  }
  windows.count = w;
  owned.push(windows);
  windowGeom.setAttribute('aWake', new THREE.InstancedBufferAttribute(wake, 1));
  windowGeom.setAttribute('aTint', new THREE.InstancedBufferAttribute(tintA, 1));
  windows.instanceMatrix.needsUpdate = true;
  group.add(windows);

  // --- The top: the skylight panel at −20, and a soft light column below it -----------------------
  const topY = levelY(top) + pitch;
  const skyMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(P.light), fog: false });
  owned.push(skyMat);
  const sky = new THREE.Mesh(new THREE.CircleGeometry(R + W + 0.5, 48).rotateX(Math.PI / 2), skyMat);
  sky.position.y = topY;
  sky.name = 'shaft:skylight';
  owned.push(sky.geometry);
  group.add(sky);
  // A grid of mullions across the skylight.
  const mull = new MergeBuilder();
  const mullMat = basic(shade(P.dark, 1.2).getStyle(), { fog: false });
  for (let i = -3; i <= 3; i++) {
    mull.add(box(0.6, 0.6, 2 * (R + W)), { position: [i * 5, topY - 0.65, 0], color: '#ffffff' }, mullMat);
    mull.add(box(2 * (R + W), 0.6, 0.6), { position: [0, topY - 0.65, i * 5], color: '#ffffff' }, mullMat);
  }
  const mullGroup = mull.build();
  mullGroup.children.forEach((m) => owned.push(m.geometry));
  group.add(mullGroup);
  // Light column: an additive open cylinder fading downward.
  const shaftH = Math.min(topY - levelY(level) + 40, 240);
  const columnMat = new THREE.MeshBasicMaterial({ map: fadeTexture(), color: new THREE.Color(P.above).multiplyScalar(0.02), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  owned.push(columnMat);
  const columnGeom = new THREE.CylinderGeometry(R - 0.5, R - 0.5, shaftH, 32, 1, true);
  // The fade texture is opaque at the bottom (v = 0); flip so the bright end is at the top.
  const uv = columnGeom.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  owned.push(columnGeom);
  const column = new THREE.Mesh(columnGeom, columnMat);
  column.position.y = topY - shaftH / 2;
  column.renderOrder = 2;
  column.name = 'shaft:lightColumn';
  group.add(column);

  // --- The bottom: a dark floor far below, with the heat-sink glow ---------------------------------
  const bottomY = levelY(bottom) - pitch * 2;
  const floorMat = basic(P.below, { fog: false });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(R + W + 1, 40).rotateX(-Math.PI / 2), floorMat);
  floor.position.y = bottomY;
  owned.push(floor.geometry);
  group.add(floor);
  const heat = glowCard({ color: '#ff6a2a', size: R * 1.6, opacity: 0.35 });
  heat.rotation.x = -Math.PI / 2;
  heat.position.y = bottomY + 1;
  heat.scale.set(1, 2, 1);
  group.add(heat);

  // --- Depth tint per ring, and the per-hour wake ----------------------------------------------------
  const hazeAbove = new THREE.Color(P.above);
  const below = new THREE.Color(P.below);
  const tintColor = new THREE.Color();
  const lightState = { panels: 1, night: 0, fog: new THREE.Color(P.haze) };
  const skyBase = new THREE.Color(P.light);
  function retint() {
    // The haze above follows the panels; the dark below stays dark.
    const k = lightState.panels;
    const above = tintColor.copy(hazeAbove).multiplyScalar(0.35 + 0.65 * k);
    windowMat.uniforms.uHazeAbove.value.copy(above).multiplyScalar(0.85);
    levels.forEach((L, i) => {
      const dy = levelY(L);
      const c = new THREE.Color(1, 1, 1);
      if (dy > 0) {
        const f = 1 - Math.exp(-dy / 70);
        // Lighter and paler toward the skylight.
        c.lerp(new THREE.Color(above.r * 3.2, above.g * 3.2, above.b * 3.2), f * 0.85);
      } else {
        const f = 1 - Math.exp(dy / 80);
        c.lerp(new THREE.Color(below.r * 2, below.g * 2, below.b * 2), f);
      }
      rings.tint(i, c);
    });
    if (rings.mesh.instanceColor) rings.mesh.instanceColor.needsUpdate = true;
    skyMat.color.copy(skyBase).multiplyScalar(0.25 + 1.0 * k);
    if (lightState.night > 0.5) skyMat.color.lerp(new THREE.Color(P.night), 0.4).multiplyScalar(0.6);
    columnMat.color.copy(hazeAbove).multiplyScalar(0.004 + 0.016 * k);
    windowMat.uniforms.uBright.value = 1.15 - 0.25 * k;
  }
  retint();

  let lastHour = -1;
  return {
    group,
    stripMaterials: [strips.material],
    levels,
    levelY,
    /** Drive the windows from the Ostrevane hour (call every frame; cheap). */
    update(hour) {
      if (Math.abs(hour - lastHour) < 0.002) return;
      lastHour = hour;
      windowMat.uniforms.uWake.value.set(wakeFraction(0, hour), wakeFraction(1, hour), wakeFraction(2, hour));
    },
    /** Follow the light phase: Lighting's onLight payload ({ panels, night, … }). */
    setLight(light) {
      const changed = Math.abs(light.panels - lightState.panels) > 0.01 || Math.abs(light.night - lightState.night) > 0.05;
      lightState.panels = light.panels;
      lightState.night = light.night;
      if (changed || light.snap) retint();
    },
    dispose() {
      for (const o of owned) o.dispose();
    },
  };
}

// =====================================================================================================
// Gravitic columns (§7.4.3)
// =====================================================================================================

/**
 * Additive translucent columns with lift discs gliding along them.
 * params: { columns: [[x, z]…], radius, bottom, top, discs (per column), palette, seed }
 * Returns { group, update(dt), dispose() }.
 */
export function gravColumns(params = {}) {
  const group = new THREE.Group();
  group.name = 'gravColumns';
  const owned = [];
  const P = pal(params.palette);
  const cols = params.columns ?? [[0, 0]];
  const r = params.radius ?? 1.6;
  const bottom = params.bottom ?? -300;
  const top = params.top ?? 170;
  const height = top - bottom;
  const rng = rngFrom(params.seed ?? 31);

  // Additive colours add in display space (after tone mapping and sRGB), so they must be small.
  const colMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#7ad8ff').multiplyScalar(0.007), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#a8e8ff').multiplyScalar(0.05), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  owned.push(colMat, coreMat);
  const shell = new THREE.CylinderGeometry(r, r, height, 20, 1, true);
  const core = new THREE.CylinderGeometry(0.08, 0.08, height, 6, 1, true);
  const ringG = new THREE.TorusGeometry(r, 0.05, 3, 20).rotateX(Math.PI / 2);
  owned.push(shell, core, ringG);
  const merged = [];
  for (const [x, z] of cols) {
    merged.push(shell.clone().translate(x, bottom + height / 2, z));
  }
  const shellMesh = new THREE.Mesh(mergeList(merged), colMat);
  owned.push(shellMesh.geometry);
  shellMesh.renderOrder = 3;
  group.add(shellMesh);
  const cores = cols.map(([x, z]) => core.clone().translate(x, bottom + height / 2, z));
  const coreMesh = new THREE.Mesh(mergeList(cores), coreMat);
  owned.push(coreMesh.geometry);
  coreMesh.renderOrder = 3;
  group.add(coreMesh);
  // Guide rings every 12 m.
  const guides = [];
  for (const [x, z] of cols) for (let y = bottom; y < top; y += 12) guides.push(ringG.clone().translate(x, y, z));
  const guideMesh = new THREE.Mesh(mergeList(guides), coreMat);
  owned.push(guideMesh.geometry);
  guideMesh.renderOrder = 3;
  group.add(guideMesh);

  // Discs: a dark plate with a glowing rim.
  const perCol = params.discs ?? 6;
  const discGeom = cylinder(r * 0.92, r * 0.92, 0.22, 20);
  const discMat = vertexLambert();
  const rimGeom = new THREE.TorusGeometry(r * 0.92, 0.07, 4, 20).rotateX(Math.PI / 2);
  owned.push(rimGeom);
  const rimMat = emissive('#9fe6ff', 1.4);
  const discMerge = new MergeBuilder();
  discMerge.add(discGeom, { position: [0, 0, 0], color: P.metal }, discMat);
  discMerge.add(box(0.5, 1.0, 0.1), { position: [0, 0.22, -r * 0.6], color: P.trim }, discMat); // a rail post
  const discGeoms = discMerge.buildGeometries();
  const discBody = new InstancedBatch(discGeoms.get(discMat), discMat, cols.length * perCol);
  owned.push(discGeoms.get(discMat));
  const rims = new InstancedBatch(rimGeom, rimMat, cols.length * perCol);
  const discs = [];
  cols.forEach(([x, z], c) => {
    for (let i = 0; i < perCol; i++) {
      discs.push({ x, z, y: bottom + rng() * height, v: (rng() < 0.5 ? -1 : 1) * (3 + rng() * 6), pause: 0, rot: rng() * TAU });
    }
  });
  group.add(discBody.mesh, rims.mesh);
  discBody.count = rims.count = discs.length;

  function place() {
    discs.forEach((d, i) => {
      discBody.set(i, d.x, d.y, d.z, d.rot, 1);
      rims.set(i, d.x, d.y + 0.11, d.z, 0, 1);
    });
    discBody.commit();
    rims.commit();
  }
  place();

  return {
    group,
    update(dt) {
      for (const d of discs) {
        if (d.pause > 0) {
          d.pause -= dt;
          continue;
        }
        d.y += d.v * dt;
        if (d.y > top - 2 || d.y < bottom + 2) {
          d.v = -d.v;
          d.y = Math.min(top - 2, Math.max(bottom + 2, d.y));
          d.pause = 2 + rng() * 6;
        } else if (rng() < dt * 0.04) d.pause = 1.5 + rng() * 4; // a stop at some level
      }
      place();
    },
    dispose() {
      for (const o of owned) o.dispose();
      discBody.dispose();
      rims.dispose();
    },
  };
}

function mergeList(list) {
  const merge = new MergeBuilder();
  const material = { isFake: true };
  for (const g of list) {
    merge.add(g, { position: [0, 0, 0] }, material);
    g.dispose();
  }
  return merge.buildGeometries().get(material);
}

// =====================================================================================================
// Sparks (welding below)
// =====================================================================================================

const SPARK_VERT = /* glsl */ `
  attribute vec4 aSpark; // x: seed, y: site phase, z: burst rate, w: kind (0 spark, 1 arc core)
  attribute vec3 aVel;
  uniform float uTime;
  uniform float uScale;
  varying float vHeat;
  varying float vKind;
  varying float vOn;
  void main() {
    float rate = aSpark.z;
    float cycle = uTime * rate + aSpark.y;
    // A welder works in bursts: on for a while, off for a while.
    float on = step(0.15, sin(cycle * 0.37 + aSpark.y * 3.1) + 0.35 * sin(cycle * 1.7));
    float age = fract(uTime * (0.9 + aSpark.x * 0.8) + aSpark.x * 17.0);
    vec3 p = position;
    if (aSpark.w < 0.5) {
      p += aVel * age * 3.0;
      p.y -= 4.9 * age * age * 3.0;
    }
    vHeat = 1.0 - age;
    vKind = aSpark.w;
    float flicker = aSpark.w > 0.5 ? 0.6 + 0.4 * fract(sin(uTime * 61.0 + aSpark.x * 91.0) * 437.5) : 1.0;
    vOn = on * flicker;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    // Real sizes (a spark is a few centimetres, the arc a hand's width), with a floor in pixels so they still
    // glint from two hundred metres up.
    float dist = max(1.0, -mv.z);
    float px = aSpark.w > 0.5 ? max(3.5, 0.5 * uScale / dist) : max(1.6, 0.09 * (1.0 - age * 0.6) * uScale / dist);
    gl_PointSize = px * on;
    gl_Position = projectionMatrix * mv;
  }
`;

const SPARK_FRAG = /* glsl */ `
  uniform sampler2D uGlow;
  varying float vHeat;
  varying float vKind;
  varying float vOn;
  void main() {
    if (vOn < 0.01) discard;
    float a = texture2D(uGlow, gl_PointCoord).a;
    vec3 hot = vKind > 0.5 ? vec3(0.75, 0.85, 1.0) : mix(vec3(1.0, 0.35, 0.05), vec3(1.0, 0.9, 0.6), vHeat);
    gl_FragColor = vec4(hot * a * vOn * (vKind > 0.5 ? 1.6 : 1.0 + vHeat), 1.0);
  }
`;

/**
 * Welding sparks: bursts of falling points at a few work sites, all moved in the shader.
 * params: { sites: [[x, y, z]…], perSite, scale } → { points, update(dt), dispose() }
 */
export function sparks(params = {}) {
  const sites = params.sites ?? [[0, 0, 0]];
  const per = params.perSite ?? 60;
  const rng = rngFrom(params.seed ?? 77);
  const n = sites.length * (per + 1);
  const pos = new Float32Array(n * 3);
  const spark = new Float32Array(n * 4);
  const vel = new Float32Array(n * 3);
  let i = 0;
  for (const [x, y, z] of sites) {
    const phase = rng() * 100;
    const rate = 0.4 + rng() * 0.6;
    for (let k = 0; k <= per; k++) {
      pos.set([x, y, z], i * 3);
      const core = k === 0 ? 1 : 0;
      spark.set([rng(), phase, rate, core], i * 4);
      const a = rng() * TAU;
      const s = 0.6 + rng() * 2.2;
      vel.set([Math.cos(a) * s, 0.5 + rng() * 2.5, Math.sin(a) * s], i * 3);
      i++;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('aSpark', new THREE.BufferAttribute(spark, 4));
  geometry.setAttribute('aVel', new THREE.BufferAttribute(vel, 3));
  const material = new THREE.ShaderMaterial({
    vertexShader: SPARK_VERT,
    fragmentShader: SPARK_FRAG,
    uniforms: { uTime: { value: 0 }, uScale: { value: params.scale ?? 600 }, uGlow: { value: glowTexture() } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.name = 'sparks';
  points.renderOrder = 4;
  return {
    points,
    update(dt) {
      material.uniforms.uTime.value += dt;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

// =====================================================================================================
// Small things
// =====================================================================================================

const glowCards = new Map();
/**
 * A soft additive card for vanishing points and distant glows (a radial glow, never fogged: it shines through
 * the haze). Faces +z; the caller orients it. Its material is cached and shared: do not dispose it.
 */
export function glowCard({ color = '#ffd9a0', size = 20, opacity = 0.6 } = {}) {
  const key = `${color}:${opacity}`;
  if (!glowCards.has(key)) {
    glowCards.set(key, new THREE.MeshBasicMaterial({
      color, map: glowTexture(), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }));
  }
  const mesh = new THREE.Mesh(plane(size * 2, size), glowCards.get(key));
  mesh.name = 'glowCard';
  mesh.renderOrder = 2;
  return mesh;
}

/**
 * Light pools: soft additive ellipses on a floor (under lamps, before shop windows), all in one instanced mesh.
 * pools: [{ x, y?, z, w, d, color }] → InstancedBatch (add .mesh to the group; dispose() it with the place).
 */
export function lightPools(pools, { opacity = 0.5 } = {}) {
  const material = new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const batch = new InstancedBatch(geometry, material, Math.max(1, pools.length));
  pools.forEach((p, i) => batch.set(i, p.x, (p.y ?? 0) + 0.02, p.z, p.ry ?? 0, [p.w, 1, p.d], p.color ?? '#ffd9a0'));
  batch.count = pools.length;
  batch.commit();
  batch.mesh.renderOrder = 1;
  batch.mesh.name = 'lightPools';
  const dispose = batch.dispose.bind(batch);
  batch.dispose = () => {
    dispose();
    geometry.dispose();
    material.dispose();
  };
  return batch;
}

export { mixHex, shade, rngFrom };
