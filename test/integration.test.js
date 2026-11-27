// Integration seams (§14.1 "Integration"): small checks on the places where packages meet.
import { describe, it, expect } from 'vitest';
import { createState, canUseExit, select, npcsAt, lockOut, censusLines } from '../src/sim/index.js';

describe('integration seams', () => {
  it('the sealed door: a locked-out tenant cannot walk back into the cell', () => {
    const s = createState({ seed: 1 });
    s.location = { placeId: 'hive', entryId: 'fromRow' };
    expect(canUseExit(s, 'hive', 'toCell').ok).toBe(true);
    lockOut(s);
    const check = canUseExit(s, 'hive', 'toCell');
    expect(check.ok).toBe(false);
    expect(check.reason).toMatch(/sealed/i);
  });

  it('the rent line never counts down into the past', () => {
    const s = createState({ seed: 2 });
    s.housing.status = 'arrears';
    s.t = s.housing.paidUntilH + 30;
    const due = select.nextObligation(s);
    expect(due.text).toMatch(/overdue/i);
    expect(due.inHours).toBe(0);
  });

  it('npcsAt with a state leaves out people who are away', () => {
    const s = createState({ seed: 3 });
    const t = 8; // Corvel keeps his stool in the morning
    expect(npcsAt('tallowRow', t).some((n) => n.npcId === 'corvel')).toBe(true);
    expect(npcsAt('tallowRow', t, s).some((n) => n.npcId === 'corvel')).toBe(true);
    s.world.active.push({ id: 'corvelIll', untilH: t + 48 });
    expect(npcsAt('tallowRow', t, s).some((n) => n.npcId === 'corvel')).toBe(false);
    expect(npcsAt('tallowRow', t).some((n) => n.npcId === 'corvel')).toBe(true);
  });

  it('census lines never print an exponent', () => {
    for (const id of ['cell', 'tallowRow', 'hive', 'overlook']) {
      for (const line of censusLines(id, 30)) expect(line).not.toMatch(/e-\d/);
    }
  });

  it('arcs carry their journal note', () => {
    const s = createState({ seed: 4 });
    const arcs = select.arcs(s);
    expect(arcs.length).toBeGreaterThan(0);
    expect(arcs.every((a) => typeof a.desc === 'string' && a.desc.length > 0)).toBe(true);
  });
});
