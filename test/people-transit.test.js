// P6 — people and transit: the pure parts of the crowd lanes and the departure board.
import { describe, it, expect } from 'vitest';
import { measure, pointAt, queueSlots, queueFill, BARKS } from '../src/world/crowd.js';
import { departureRows } from '../src/world/builders/station.js';
import { PLACES } from '../src/data/places.js';
import { RING_STOPS } from '../src/data/sectors.js';
import { CROWD } from '../src/config.js';

describe('crowd lanes', () => {
  it('measures a polyline and walks along it', () => {
    const points = [[0, 0], [0, -10], [5, -10]];
    const lengths = measure(points);
    expect(lengths).toEqual([0, 10, 15]);
    const at = pointAt(points, lengths, 12);
    expect(at.x).toBeCloseTo(2);
    expect(at.z).toBeCloseTo(-10);
    // Clamped at both ends.
    expect(pointAt(points, lengths, -3).z).toBeCloseTo(0);
    expect(pointAt(points, lengths, 99).x).toBeCloseTo(5);
  });

  it('lays out queue slots from the counter backward, each facing the one ahead', () => {
    const lane = { id: 'tapGallery', kind: 'queue', points: [[0, 0], [0, 6]], slots: 8 };
    lane.lengths = measure(lane.points);
    const slots = queueSlots(lane);
    expect(slots).toHaveLength(8);
    expect(slots[0].z).toBeCloseTo(0);
    for (let i = 1; i < slots.length; i++) expect(slots[i].z).toBeGreaterThan(slots[i - 1].z);
    // Walking toward the counter (−z) means heading π.
    expect(Math.abs(Math.cos(slots[3].heading) + 1)).toBeLessThan(1e-6);
  });

  it('empties a shut counter, and forms a line before it opens', () => {
    const hall = PLACES.tallowRow.hotspots.find((h) => h.id === 'provisionHall'); // 16–19
    const at = (hour) => hour; // day 1, Ostrevane time
    expect(queueFill(hall, at(17), 'ostrevane', 0.8)).toBeGreaterThan(0.5);
    expect(queueFill(hall, at(15), 'ostrevane', 0.8)).toBeGreaterThan(0); // the line forms early
    expect(queueFill(hall, at(10), 'ostrevane', 0.8)).toBe(0);
    expect(queueFill(null, at(3), 'ostrevane', 0.15)).toBeGreaterThan(0);
  });

  it('has enough ambient vignettes for every crowded place', () => {
    for (const [key, lines] of Object.entries(BARKS)) {
      expect(lines.length, key).toBeGreaterThanOrEqual(3);
      for (const line of lines) expect(line.length).toBeLessThan(140);
    }
    expect(BARKS.common.length + BARKS.tallowRow.length).toBeGreaterThanOrEqual(CROWD.vignettes[1]);
  });
});

describe('the departure board', () => {
  const rows = departureRows(PLACES.junction);

  it('lists every Ring Line stop', () => {
    expect(rows).toHaveLength(RING_STOPS.length);
    expect(rows).toHaveLength(140);
  });

  it('lights exactly the five stops you can use (this one included)', () => {
    const lit = rows.filter((r) => r.lit);
    expect(lit).toHaveLength(5);
    expect(rows.filter((r) => r.here)).toHaveLength(1);
    expect(rows[0].here).toBe(true);
  });

  it('shows the fare and minutes for lit stops, and a fare or a reason for the rest', () => {
    const exchange = rows.find((r) => r.stop === 2);
    expect(exchange.right).toMatch(/1 CR · 10 MIN/);
    for (const r of rows.filter((x) => !x.lit)) expect(r.right.length).toBeGreaterThan(0);
    expect(rows.some((r) => /PERMIT/.test(r.right))).toBe(true);
  });
});
