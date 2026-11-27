// P2: the balance bots (§12). Runs policies.js for 12 game days over 40 seeds using only perform and advance.
// When these fail, tune config.js (ECON / HOUSING / JOBS / CLOTHING, or ask the owner of NEEDS / HEALTH),
// never the assertions.
import { describe, it, expect } from 'vitest';
import { runBot } from '../src/sim/policies.js';

const SEEDS = Array.from({ length: 40 }, (_, i) => 1000 + i * 7919);
const DAY = 24;

function runAll(policy, days) {
  return SEEDS.map((seed) => ({ seed, ...runBot(policy, { seed, days }) }));
}

const share = (runs, pred) => runs.filter(pred).length / runs.length;
const summary = (runs) => runs.map(({ seed, report: r, state: s }) => `${seed}: cr ${s.credits / 10} col ${r.collapses} ill ${r.illnesses} ev ${r.evicted} ` +
  `ended ${s.ended?.id ?? '-'} job ${s.job.id} cert ${r.certificateDay ?? '-'}`).join('\n');

describe('balance bots (§12)', () => {
  const frugal = runAll('frugal', 12);
  const careless = runAll('careless', 12);
  const clerk = runAll('clerkPath', 18);

  it('frugal: in ≥ 90% of seeds never evicted, ends with ≥ 60 cr and no collapse', () => {
    const good = share(frugal, ({ report: r, state: s }) => !r.evicted && s.housing.status !== 'evicted' && s.credits >= 600 && r.collapses === 0);
    expect(good, summary(frugal)).toBeGreaterThanOrEqual(0.9);
  });

  it('careless: in ≥ 70% of seeds catches an illness by day 12', () => {
    const ill = share(careless, ({ report: r }) => r.illnesses > 0);
    expect(ill, summary(careless)).toBeGreaterThanOrEqual(0.7);
  });

  it('clerkPath: in ≥ 50% of seeds holds the certificate by day 18', () => {
    const certified = share(clerk, ({ report: r }) => r.certificateDay != null && r.certificateDay <= 18);
    expect(certified, summary(clerk)).toBeGreaterThanOrEqual(0.5);
  });

  it('no policy reaches an ending before day 6', () => {
    for (const runs of [frugal, careless, clerk]) {
      for (const { seed, state } of runs) {
        if (state.ended) expect(state.ended.t, `seed ${seed} ended ${state.ended.id}`).toBeGreaterThanOrEqual(6 * DAY);
      }
    }
  });

  it('frugal keeps its money in integer tenths', () => {
    for (const { state } of frugal) expect(Number.isInteger(state.credits)).toBe(true);
  });
});
