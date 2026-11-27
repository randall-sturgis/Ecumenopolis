// P1 — time (§4): the day, the sixday, light phases per sector schedule, shifts, crowds and opening hours.
import { describe, it, expect } from 'vitest';
import {
  dayOf, hourOf, weekdayOf, weekdayIndex, sixdayOf, lightPhase, localHour, localWeekday, shiftOf, crowdDensity,
  isOpen, nextAt, hoursUntil, timeOn, lightPhaseAt, WEEKDAYS,
} from '../src/sim/clock.js';
import { createState } from '../src/sim/index.js';

describe('clock', () => {
  it('opens on day 1, Primday 05:30, Sixday 31', () => {
    const s = createState({ seed: 1 });
    expect(s.t).toBe(5.5);
    expect(dayOf(s.t)).toBe(1);
    expect(weekdayOf(s.t)).toBe('Primday');
    expect(sixdayOf(s.t)).toBe(31);
    expect(hourOf(s.t)).toBe(5.5);
  });

  it('derives day, weekday and sixday from t', () => {
    expect(WEEKDAYS).toEqual(['Primday', 'Duoday', 'Triday', 'Quartday', 'Quinday', 'Restday']);
    expect(dayOf(23.99)).toBe(1);
    expect(dayOf(24)).toBe(2);
    expect(weekdayOf(5 * 24 + 12)).toBe('Restday'); // day 6 noon: the first rent day
    expect(weekdayOf(6 * 24)).toBe('Primday');
    expect(weekdayIndex(6 * 24 + 1)).toBe(0);
    expect(sixdayOf(5 * 24 + 23)).toBe(31);
    expect(sixdayOf(6 * 24)).toBe(32);
    expect(hourOf(50.25)).toBeCloseTo(2.25);
    expect(timeOn(6, 12)).toBe(132);
  });

  it('gives the light phase and progress through it', () => {
    expect(lightPhase(5)).toEqual({ phase: 'rising', k: 0 });
    expect(lightPhase(5.5).phase).toBe('rising');
    expect(lightPhase(5.5).k).toBeCloseTo(0.5);
    expect(lightPhase(6).phase).toBe('daybright');
    expect(lightPhase(18.99).phase).toBe('daybright');
    expect(lightPhase(19).phase).toBe('amber');
    expect(lightPhase(21.9).phase).toBe('amber');
    expect(lightPhase(22).phase).toBe('dim');
    expect(lightPhase(2).phase).toBe('dim');
    expect(lightPhase(4.99).phase).toBe('dim');
    expect(lightPhase(-1).phase).toBe('dim');
    expect(lightPhase(26).phase).toBe('dim');
  });

  it('keeps a clock per sector: Kessendine +3 h, the sky +7 h', () => {
    const t = 3 * 24 + 4; // 04:00 Ostrevane
    expect(localHour(t, 'ostrevane')).toBe(4);
    expect(localHour(t, 'kessendine')).toBe(7);
    expect(localHour(t, 'sky')).toBe(11);
    expect(lightPhase(localHour(t, 'ostrevane')).phase).toBe('dim');
    expect(lightPhase(localHour(t, 'kessendine')).phase).toBe('daybright');
    // Kessendine's day turns over three hours before yours.
    const late = 22.5;
    expect(localWeekday(late, 'ostrevane')).toBe(0);
    expect(localWeekday(late, 'kessendine')).toBe(1);
  });

  it('names the running sector shift', () => {
    expect(shiftOf(6.5)).toBe('dawn');
    expect(shiftOf(14.49)).toBe('dawn');
    expect(shiftOf(14.5)).toBe('swing');
    expect(shiftOf(22.49)).toBe('swing');
    expect(shiftOf(22.5)).toBe('night');
    expect(shiftOf(3)).toBe('night');
    expect(shiftOf(6.49)).toBe('night');
  });

  it('interpolates the crowd curve and wraps at 24', () => {
    expect(crowdDensity(0)).toBeCloseTo(0.3);
    expect(crowdDensity(3)).toBeCloseTo(0.15);
    expect(crowdDensity(1.5)).toBeCloseTo(0.225);
    expect(crowdDensity(6)).toBe(1);
    expect(crowdDensity(11)).toBeCloseTo(0.6);
    expect(crowdDensity(23.5)).toBeCloseTo(0.65);
    expect(crowdDensity(24)).toBeCloseTo(0.3);
    expect(crowdDensity(-0.5)).toBeCloseTo(crowdDensity(23.5));
  });

  it('knows opening hours, overnight spans and weekdays', () => {
    const day1 = (h) => h; // Primday
    expect(isOpen([16, 19], day1(16))).toBe(true);
    expect(isOpen([16, 19], day1(19))).toBe(false);
    expect(isOpen([16, 19], day1(15.99))).toBe(false);
    expect(isOpen(null, 3)).toBe(true);
    expect(isOpen([0, 24], 3)).toBe(true);
    expect(isOpen([22, 4], 23)).toBe(true);
    expect(isOpen([22, 4], 3)).toBe(true);
    expect(isOpen([22, 4], 5)).toBe(false);
    // The infirmary: 08–20, closed Restday.
    const infirmary = { hours: [8, 20], days: [0, 1, 2, 3, 4] };
    expect(isOpen(infirmary, timeOn(5, 10))).toBe(true); // Quinday
    expect(isOpen(infirmary, timeOn(6, 10))).toBe(false); // Restday
    // Kessendine's booth (06–20 local) at 04:00 Ostrevane is open: 07:00 there.
    expect(isOpen([6, 20], 4, 'kessendine')).toBe(true);
    expect(isOpen([9, 17], 4, 'sky')).toBe(true); // the Overlook at 11:00 sky time
    expect(isOpen([9, 17], 12, 'sky')).toBe(false); // 19:00 sky time
  });

  it('finds the next time an hour (and weekday) comes round', () => {
    expect(nextAt(5.5, 5.5)).toBe(29.5); // strictly after
    expect(nextAt(5.5, 6.5)).toBe(6.5);
    expect(nextAt(23, 5.5)).toBe(29.5);
    expect(nextAt(5.5, 12, 5)).toBe(132); // the first rent: Restday noon
    expect(nextAt(132, 12, 5)).toBe(132 + 144);
    expect(hoursUntil(22, 5.5)).toBeCloseTo(7.5);
  });

  it('dims the sector panels during a power dip, but not the sky', () => {
    const s = createState({ seed: 1 });
    s.t = 12;
    expect(lightPhaseAt(s, s.t, 'ostrevane').phase).toBe('daybright');
    s.world.active.push({ id: 'powerDip', untilH: 14 });
    expect(lightPhaseAt(s, s.t, 'ostrevane')).toMatchObject({ phase: 'dim', dip: true });
    expect(lightPhaseAt(s, s.t, 'sky').phase).toBe('amber'); // 19:00 up there, dip or no dip
    expect(lightPhaseAt(s, 15, 'ostrevane').phase).toBe('daybright');
  });
});
