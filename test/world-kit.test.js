// P4: the pure parts of the world kit (no DOM needed): shape conventions, merging, strips, window wake.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { annulus, arcWall, box, MergeBuilder, atlasPlane } from '../src/world/kit/geometry.js';
import { vertexLambert, strip, PALETTES } from '../src/world/kit/materials.js';
import { StripSet } from '../src/world/kit/instancing.js';
import { wakeFraction, corridorSection } from '../src/world/backdrop.js';

describe('geometry conventions', () => {
  it('annulus angles run from +z toward +x, like CylinderGeometry', () => {
    const g = annulus(1, 2, 8, 0, 0.2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      expect(p.getZ(i)).toBeGreaterThan(0.9);
      expect(p.getX(i)).toBeGreaterThanOrEqual(-1e-6);
      expect(Math.abs(p.getY(i))).toBeLessThan(1e-6);
    }
    const quarter = annulus(1, 2, 8, Math.PI / 2, 0.2);
    for (let i = 0; i < quarter.attributes.position.count; i++) expect(quarter.attributes.position.getX(i)).toBeGreaterThan(0.9);
  });

  it('arcWall faces the axis when inward', () => {
    const g = arcWall(10, 2, 8, 0, 0.4, true);
    const n = g.attributes.normal;
    const p = g.attributes.position;
    for (let i = 0; i < n.count; i++) {
      const dot = n.getX(i) * p.getX(i) + n.getZ(i) * p.getZ(i);
      expect(dot).toBeLessThan(0);
    }
  });

  it('atlasPlane maps into its rectangle', () => {
    const g = atlasPlane(2, 1, { u0: 0.25, v0: 0.5, u1: 0.5, v1: 0.75 });
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeGreaterThanOrEqual(0.25);
      expect(uv.getX(i)).toBeLessThanOrEqual(0.5);
      expect(uv.getY(i)).toBeGreaterThanOrEqual(0.5);
      expect(uv.getY(i)).toBeLessThanOrEqual(0.75);
    }
  });
});

describe('MergeBuilder', () => {
  it('merges into one mesh per material with baked vertex colours (and per-vertex colorFn)', () => {
    const a = vertexLambert();
    const b = new THREE.MeshLambertMaterial({ vertexColors: true });
    const merge = new MergeBuilder();
    merge.add(box(1, 1, 1), { position: [0, 0, 0], color: '#ff0000' }, a);
    merge.add(box(1, 2, 1), { position: [3, 0, 0], color: '#00ff00', colorFn: (x, y, z, base, out) => out.setRGB(0, 0, y > 1 ? 1 : 0) }, a);
    merge.add(box(1, 1, 1), { position: [0, 0, 5], color: '#0000ff' }, b);
    expect(merge.size).toBe(3);
    const group = merge.build();
    expect(group.children.length).toBe(2);
    const mesh = group.children.find((m) => m.material === a);
    const color = mesh.geometry.attributes.color;
    let red = 0;
    let topBlue = 0;
    for (let i = 0; i < color.count; i++) {
      if (color.getX(i) > 0.9) red++;
      if (color.getZ(i) > 0.9) topBlue++;
    }
    expect(red).toBe(36); // one box, non-indexed
    expect(topBlue).toBeGreaterThan(0);
  });
});

describe('strips', () => {
  it('StripSet numbers its instances and carries the strip uniforms', () => {
    const set = new StripSet(box(0.5, 0.1, 4), '#ffe2b0', 9);
    const attr = set.mesh.geometry.attributes.aStrip;
    expect(attr.count).toBe(9);
    expect(attr.getX(4)).toBe(4);
    set.setIndex(4, 1);
    expect(attr.getX(4)).toBe(1);
    const u = set.material.userData.stripUniforms;
    for (const key of ['uPanels', 'uPre', 'uWave', 'uOrigin', 'uNight', 'uNightColor']) expect(u[key]).toBeDefined();
    set.dispose();
  });

  it('strip() keeps its base colour for Lighting', () => {
    const m = strip('#ffffff', { intensity: 0.5 });
    expect(m.userData.baseColor.r).toBeCloseTo(0.5, 2);
  });
});

describe('palettes', () => {
  it('every palette has the shared keys and 8 people colours', () => {
    for (const [name, p] of Object.entries(PALETTES)) {
      for (const key of ['floor', 'wall', 'trim', 'accent', 'light', 'sign', 'ink', 'haze', 'dark', 'metal', 'glow', 'cool', 'night', 'below', 'above', 'banner']) {
        expect(typeof p[key], `${name}.${key}`).toBe('string');
      }
      expect(p.people.length).toBe(8);
      expect(p.shops.length).toBeGreaterThanOrEqual(8);
    }
  });
});

describe('window wake (shaft rings)', () => {
  it('stays within its floor and ceiling', () => {
    for (let g = 0; g < 3; g++) {
      for (let h = 0; h < 24; h += 0.25) {
        const v = wakeFraction(g, h);
        expect(v).toBeGreaterThanOrEqual(0.08 - 1e-9);
        expect(v).toBeLessThanOrEqual(0.92 + 1e-9);
      }
    }
  });

  it('follows each shift: dawn crews are home in the evening and gone mid-morning', () => {
    expect(wakeFraction(0, 18)).toBeGreaterThan(0.8); // dawn shift, home after work
    expect(wakeFraction(0, 10)).toBeLessThan(0.1); // at the vats
    expect(wakeFraction(0, 2)).toBeLessThan(0.1); // asleep
    expect(wakeFraction(1, 11)).toBeGreaterThan(0.8); // swing shift, home before work
    expect(wakeFraction(1, 18)).toBeLessThan(0.1); // at work
    expect(wakeFraction(2, 12)).toBeLessThan(0.1); // night shift, asleep by day
    expect(wakeFraction(2, 18)).toBeGreaterThan(0.8);
  });

  it('ramps rather than snaps at a shift change (windows wink on over minutes)', () => {
    const before = wakeFraction(0, 14.95);
    const mid = wakeFraction(0, 15.17);
    const after = wakeFraction(0, 15.4);
    expect(before).toBeLessThan(mid);
    expect(mid).toBeLessThan(after);
  });
});

describe('corridor section', () => {
  it('stacks the galleries inside the height', () => {
    const s = corridorSection({ width: 24, height: 22, tiers: 3 });
    expect(s.galleries.length).toBe(3);
    expect(s.galleries[0]).toBeGreaterThan(s.shopHeight);
    expect(s.galleries[2]).toBeLessThan(s.height - 3);
    const k = corridorSection({ width: 30, height: 22, tiers: 2 });
    expect(k.galleries.length).toBe(2);
  });
});
