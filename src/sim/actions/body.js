// Owner: P1. The body's own actions (§5.1–5.3, 5.5): eating, drinking and drawing water, the purifier and
// other carried things, sleep (with the alarm), sitting, waiting, the mask, looking, and the oxygen booth.
// Timed ones become a busy skip that advance() completes; the effect lands at the end when the time is the
// point (a queue, a booth), and at the start when the time is just the doing (a meal, a swig).
import { register, ok, fail } from './registry.js';
import { NEEDS, ECON, HOUSING, CLOTHING } from '../../config.js';
import { ITEMS } from '../../data/items.js';
import { PLACES } from '../../data/places.js';
import { clock, dur, cr } from '../../core/format.js';
import { randInt } from '../../core/rng.js';
import { nextAt, dayOf, localHour } from '../clock.js';
import { count, remove, takeFood, carriedSpoiled, isSpoiled, fitCartridge } from '../inventory.js';
import { spend, toTenths } from '../economy.js';
import { presentable } from '../clothing.js';
import { cellOpen, roughNightRisks } from '../housing.js';
import { scheduleFor } from '../work.js';
import {
  eatFood, drinkLitres, drawWater, litresToFill, pourIntoFlask, drinkFromFlask, placeAq, airGrade,
  sleepQuality, feverChance,
} from '../needs.js';
import { has, treat, shorten, logLine } from '../health.js';

const W = NEEDS.water;
const S = NEEDS.sleep;
const A = NEEDS.air;
const pct = (p) => `${Math.round(p * 100)}%`;
const litresText = (l) => `${(Math.round(l * 100) / 100).toString()} L`;
const here = (state, ctx) => ctx.placeId ?? state.location.placeId;

// --- wait (Z) -----------------------------------------------------------------------------------
function waitMinutes(state, ctx) {
  if (ctx.until != null) return (nextAt(state.t, ctx.until) - state.t) * 60;
  const hours = ctx.hours ?? (ctx.arg != null ? Number(ctx.arg) : S.waitChoices[0]);
  return Number.isFinite(hours) ? hours * 60 : 0;
}

register({
  id: 'wait',
  anywhere: true,
  activity: 'wait',
  label: (state, ctx) => (ctx.until != null ? `Wait until ${clock(ctx.until)}` : `Wait ${dur(waitMinutes(state, ctx))}`),
  minutes: waitMinutes,
  // DESIGN: "until a chosen hour" is offered as the next three whole hours after the longest fixed choice;
  // the stage may pass any local hour as ctx.until.
  variants: (state, ctx) => {
    const rows = S.waitChoices.map((hours) => ({ ...ctx, hours }));
    const first = Math.ceil((state.t % 24) + Math.max(...S.waitChoices) + 1e-6);
    for (let i = 0; i < 3; i++) rows.push({ ...ctx, until: (first + i) % 24 });
    return rows;
  },
  start: (state, ctx) => {
    const minutes = waitMinutes(state, ctx);
    if (!(minutes > 0)) return fail('Wait how long?');
    return ok(minutes >= 60 ? 'You find a wall to lean on and let the time go.' : 'You wait.', { minutes, activity: 'wait' });
  },
  complete: () => [],
});

// --- sleep (R) ----------------------------------------------------------------------------------
const HOME_BEDS = ['cell', 'lanternCell'];

/** Does this place have something to lie on rough (a bench, or anything you can sit on)? */
function hasBench(placeId) {
  return Boolean(PLACES[placeId]?.hotspots.some((h) => h.actions.some((a) => a === 'sit' || a === 'sleep:bench')));
}

/** Which bed: 'cell' | 'lanternCell' (home), 'hall' (sleep hall), 'bench' (rough), or null (nowhere here). */
export function bedFor(state, ctx) {
  const bed = ctx.bed ?? (ctx.arg === 'hall' || ctx.arg === 'bench' ? ctx.arg : null);
  if (bed) return bed;
  const placeId = here(state, ctx);
  if (HOME_BEDS.includes(placeId)) return placeId === state.housing.home ? placeId : null;
  return hasBench(placeId) ? 'bench' : null;
}

/** The next shift start after t (absolute hours), or null. */
function nextShiftStart(state) {
  if (!state.job.id || state.job.shift) return null;
  for (let d = dayOf(state.t); d <= dayOf(state.t) + 2; d++) {
    const s = scheduleFor(state, d);
    if (s && s.startH > state.t && !(state.job.lastShiftDay >= d)) return s.startH;
  }
  return null;
}

/** When this sleep ends: { endH, minutes, alarmed }. The alarm rings 45 min before a shift. */
export function sleepPlan(state, ctx) {
  let endH = ctx.hours != null ? state.t + ctx.hours : nextAt(state.t, ctx.until ?? S.wakeHour);
  let alarmed = false;
  if (state.body.alarm !== false && !ctx.forced) {
    const shift = nextShiftStart(state);
    const alarmAt = shift != null ? shift - S.alarmLeadMinutes / 60 : null;
    if (alarmAt != null && alarmAt > state.t + 5 / 60 && alarmAt < endH - 1e-9) {
      endH = alarmAt;
      alarmed = true;
    }
  }
  return { endH, minutes: Math.max(0, (endH - state.t) * 60), alarmed };
}

/** Average sleep quality over a planned sleep, sampling the light (daybright or not) every half hour. */
function plannedQuality(state, bed, placeId, endH) {
  const samples = Math.max(1, Math.min(48, Math.round((endH - state.t) * 2)));
  let sum = 0;
  for (let i = 0; i < samples; i++) sum += sleepQuality(state, bed, placeId, state.t + ((i + 0.5) / samples) * (endH - state.t));
  return sum / samples;
}

const BED_WORDS = { hall: ' in the sleep hall', bench: ', rough, on a bench' };

function sleepVariants(state, ctx) {
  if (ctx.alarm || ctx.hours != null || ctx.until != null) return [ctx];
  const rows = [];
  const seen = new Set();
  // Rows whose wake times fall within half an hour of one already offered say the same thing twice.
  const push = (row) => {
    const end = sleepPlan(state, row).endH;
    if ([...seen].some((other) => Math.abs(other - end) < 0.5)) return;
    seen.add(end);
    rows.push(row);
  };
  push({ ...ctx, until: S.wakeHour });
  push({ ...ctx, until: S.lateWakeHour });
  push({ ...ctx, until: Math.round(((state.t % 24) + S.nightHours) % 24) });
  push({ ...ctx, hours: S.napHours });
  rows.push({ ...ctx, alarm: 'toggle' });
  return rows;
}

register({
  id: 'sleep',
  anywhere: true,
  activity: 'sleep',
  pose: 'sleep',
  ignoreHours: true,
  label: (state, ctx) => {
    if (ctx.alarm) return state.body.alarm !== false ? 'Alarm: on (turn it off)' : 'Alarm: off (turn it on)';
    const where = BED_WORDS[bedFor(state, ctx)] ?? '';
    const plan = sleepPlan(state, ctx);
    if (ctx.hours != null && !plan.alarmed) return `Nap ${dur(ctx.hours * 60)}${where}`;
    return `Sleep until ${clock(plan.endH)}${plan.alarmed ? ' (alarm, before your shift)' : ''}${where}`;
  },
  minutes: (state, ctx) => (ctx.alarm ? 0 : sleepPlan(state, ctx).minutes),
  costCr: (state, ctx) => (!ctx.alarm && bedFor(state, ctx) === 'hall' ? HOUSING.sleepHall.costCr ?? ECON.sleepHall : 0),
  visible: (state, ctx) => Boolean(bedFor(state, ctx)) || Boolean(ctx.hotspotId),
  variants: sleepVariants,
  requires: (state, ctx) => {
    if (ctx.alarm) return true;
    const bed = bedFor(state, ctx);
    const placeId = here(state, ctx);
    if (!bed) {
      if (!HOME_BEDS.includes(placeId)) return 'Nowhere to lie down here.';
      return placeId === 'cell' || state.flags?.livedLantern ? 'This is not your bunk any more.' : 'This is not your bunk.';
    }
    if (HOME_BEDS.includes(bed)) {
      if (placeId !== bed) return 'Not here.';
      if (!cellOpen(state)) return 'The door is sealed. Your bunk is on the other side of it.';
    }
    if (bed === 'hall' && placeId !== 'tallowRow') return 'The sleep hall is on Tallow Row.';
    if (bed === 'bench' && !hasBench(placeId)) return 'No bench here.';
    if (sleepPlan(state, ctx).minutes < 5) return 'Your alarm would ring before you closed your eyes.';
    return true;
  },
  detail: (state, ctx) => {
    if (ctx.alarm) return `Wakes you ${S.alarmLeadMinutes} min before a shift`;
    const bed = bedFor(state, ctx);
    if (!bed) return undefined;
    const q = plannedQuality(state, bed, here(state, ctx), sleepPlan(state, ctx).endH);
    const bits = [`Rest +${Math.round(S.asleepGain * q)}/h`];
    if (q < (S.quality[bed] ?? 1) - 0.01) bits.push('poor sleep here now');
    if (bed === 'hall') bits.push(`${pct(HOUSING.sleepHall.lossChance)} theft risk`);
    if (bed === 'bench') bits.push(`warden ${pct(HOUSING.bench.fineChance)}, theft ${pct(HOUSING.bench.lossChance)}`);
    if (HOME_BEDS.includes(bed)) bits.push(state.body.alarm !== false ? 'alarm on' : 'alarm off');
    return bits.join(' · ');
  },
  start: (state, ctx) => {
    if (ctx.alarm) {
      state.body.alarm = state.body.alarm === false;
      return ok(state.body.alarm ? `Alarm on: it rings ${S.alarmLeadMinutes} minutes before a shift.` : 'Alarm off. You will wake when you wake.', { minutes: 0 });
    }
    const plan = sleepPlan(state, ctx);
    if (!(plan.minutes > 0)) return fail('Not now.');
    ctx.bed = bedFor(state, ctx);
    ctx.plannedHours = plan.minutes / 60;
    ctx.alarmed = plan.alarmed;
    ctx.restBefore = state.needs.sleep;
    const words = {
      cell: 'You lie down on the bunk. The neighbour\'s four notes, then quiet.',
      lanternCell: 'You lie down. The vent here hums a note lower than the old one.',
      hall: 'You pay at the hatch and find your cot among two hundred others. Boots under the pillow.',
      bench: 'You lie along the bench with your bag for a pillow and one arm through its strap.',
    }[ctx.bed] ?? 'You lie down.';
    const alarm = plan.alarmed ? ` Alarm set for ${clock(plan.endH)}.` : '';
    return ok(words + alarm, { minutes: plan.minutes, activity: 'sleep', label: plan.alarmed ? `Asleep · alarm ${clock(plan.endH)}` : `Asleep until ${clock(plan.endH)}` });
  },
  // A very long sleep ends on its own once you are fully rested.
  tick: (state, ctx, busy) => {
    if (ctx.forced || !(ctx.plannedHours > S.naturalWakeAfterPlannedHours)) return [];
    if (state.needs.sleep >= 99.5 && state.t - busy.startH >= 3) {
      busy.untilH = state.t;
      ctx.natural = true;
    }
    return [];
  },
  complete: (state, ctx, busy) => {
    const events = [];
    const slept = busy ? state.t - busy.startH : ctx.plannedHours ?? 0;
    const bed = ctx.bed ?? 'bench';
    if (ctx.forced === 'faint') {
      events.push(logLine(state, `You come round at ${clock(state.t)}. Two hours gone, and you are still hungry.`, 'warn'));
      return events;
    }
    if (ctx.forced === 'exhaustion') {
      events.push(logLine(state, `You wake at ${clock(state.t)} on the floor, stiff all down one side. Someone has put your bag under your head.`, 'warn'));
      return events;
    }
    if (slept >= S.minRiskHours && (bed === 'hall' || bed === 'bench')) events.push(...(roughNightRisks(state, bed) ?? []));
    // (Nights at home are counted by P3's goals at 03:00, wherever the night was spent.)
    if (slept >= 1) state.body.calmNight = false;
    const q = sleepQuality(state, bed);
    const gained = Math.round(state.needs.sleep - (ctx.restBefore ?? state.needs.sleep));
    const how = state.needs.sleep >= 90 ? 'Rested, for once.' : q >= 0.95 ? 'You slept well.' : q >= 0.7 ? 'You slept, more or less.' : 'You slept the way you sleep on a bench.';
    const when = ctx.natural ? `You wake on your own at ${clock(state.t)}.` : ctx.alarmed ? `The alarm, at ${clock(state.t)}.` : `You wake at ${clock(state.t)}.`;
    events.push(logLine(state, `${when} ${how}${gained > 0 ? ` Rest +${gained}.` : ''}`, 'plain'));
    return events;
  },
});

// --- eat ----------------------------------------------------------------------------------------
const isFood = (itemId) => ITEMS[itemId]?.kind === 'food';
const atHome = (state, ctx) => here(state, ctx) === state.housing.home && cellOpen(state);

function effectsText(itemId) {
  const def = ITEMS[itemId];
  const parts = Object.entries(def?.effects ?? {}).map(([k, v]) => `${{ food: 'Food', water: 'Water', sleep: 'Rest', health: 'Health', air: 'Breath' }[k] ?? k} ${v > 0 ? '+' : ''}${v}`);
  if (def?.tags?.length) parts.push(def.tags[0]);
  return parts.join(' · ');
}

function eatVariants(state, ctx) {
  if (ctx.arg || ctx.none) return [ctx];
  const rows = [];
  if (ctx.hotspotId === 'shelf' && atHome(state, ctx)) {
    const groups = new Map();
    for (const entry of state.shelf) {
      if (!isFood(entry.itemId)) continue;
      const spoiled = isSpoiled(state, entry);
      const key = `${entry.itemId}:${spoiled}`;
      if (!groups.has(key)) groups.set(key, { ...ctx, arg: entry.itemId, source: 'shelf', spoiled, n: 0 });
      groups.get(key).n++;
    }
    rows.push(...groups.values());
  }
  for (const [itemId, qty] of Object.entries(state.inventory.items)) {
    if (qty > 0 && isFood(itemId)) rows.push({ ...ctx, arg: itemId, source: 'pockets', spoiled: carriedSpoiled(state, itemId), n: qty });
  }
  if (!rows.length && ctx.hotspotId) rows.push({ ...ctx, none: true });
  return rows;
}

/** Where an eat ctx takes its food from: 'shelf' | 'pockets' | null. */
function eatSource(state, ctx) {
  if (ctx.source === 'shelf' || ctx.source === 'pockets') return ctx.source;
  if (ctx.index != null) return 'shelf';
  if (ctx.arg && count(state, ctx.arg) > 0) return 'pockets';
  if (ctx.arg && atHome(state, ctx) && state.shelf.some((e) => e.itemId === ctx.arg)) return 'shelf';
  return null;
}

/** The shelf index an eat ctx means: the given index, or the first entry of the item with the same spoiled-ness. */
function shelfIndex(state, ctx) {
  if (ctx.index != null) return ctx.index;
  let i = state.shelf.findIndex((e) => e.itemId === ctx.arg && (ctx.spoiled == null || isSpoiled(state, e) === ctx.spoiled));
  if (i < 0) i = state.shelf.findIndex((e) => e.itemId === ctx.arg);
  return i;
}

register({
  id: 'eat',
  anywhere: true,
  pose: 'eat',
  activity: 'eat',
  ignoreHours: true,
  label: (state, ctx) => {
    if (ctx.none) return 'Eat';
    const name = ITEMS[ctx.arg]?.name ?? 'something';
    const from = ctx.source === 'shelf' || (ctx.index != null) ? ' (shelf)' : ctx.source === 'pockets' && ctx.hotspotId === 'shelf' ? ' (pockets)' : '';
    return `Eat ${name.charAt(0).toLowerCase() + name.slice(1)}${from}${ctx.spoiled ? ', past its days' : ''}`;
  },
  minutes: (state, ctx) => (ctx.arg ? ITEMS[ctx.arg]?.eatMinutes ?? 5 : 0),
  variants: eatVariants,
  requires: (state, ctx) => {
    if (ctx.none) return ctx.hotspotId === 'shelf' && !atHome(state, ctx) ? 'Not your shelf.' : 'The shelf is bare and so are your pockets.';
    if (!isFood(ctx.arg)) return 'That is not food.';
    const source = eatSource(state, ctx);
    if (!source) return 'You have none.';
    if (source === 'shelf' && !atHome(state, ctx)) return 'Your shelf is at home.';
    if (source === 'shelf' && shelfIndex(state, ctx) < 0) return 'None on the shelf.';
    return true;
  },
  detail: (state, ctx) => {
    if (ctx.none || !ctx.arg) return undefined;
    const bits = [effectsText(ctx.arg)];
    if (ctx.n > 1) bits.push(`${ctx.n} left`);
    if (ctx.spoiled) bits.push(`${pct(NEEDS.food.spoiledFeverChance)} gut-fever risk`);
    return bits.join(' · ');
  },
  start: (state, ctx) => {
    const source = eatSource(state, ctx);
    const taken = source === 'shelf' ? takeFood(state, 'shelf', shelfIndex(state, ctx)) : takeFood(state, 'pockets', ctx.arg);
    if (!taken) return fail('You have none.');
    const { text, events } = eatFood(state, taken.itemId, { spoiled: taken.spoiled });
    return ok(text, { minutes: ITEMS[taken.itemId]?.eatMinutes ?? 5, activity: 'eat', events, pose: { anchorId: ctx.hotspotId ?? null, name: 'eat' } });
  },
  complete: () => [],
});

// --- Taps ----------------------------------------------------------------------------------------
/** Is this tap the one with the morning and evening queue? */
const queuedTap = (ctx) => W.tapQueuePlaces.includes(ctx.hotspotId ?? (ctx.placeId === 'tallowRow' ? 'tapGallery' : null));

/** The tap gallery's queue range in minutes right now: 20–30 at 06–08 and 18–20, 3–8 otherwise. */
export function tapQueueRange(state, ctx) {
  if (!queuedTap(ctx)) return null;
  const h = localHour(state.t, PLACES[here(state, ctx)]?.lightSchedule);
  const rush = W.tapQueue.rushHours.some(([a, b]) => h >= a && h < b);
  return rush ? W.tapQueue.rushMinutes : W.tapQueue.otherMinutes;
}

const tapBaseMinutes = (ctx) => (queuedTap(ctx) ? W.tapMinutes : W.worksTapMinutes);

/** Litres a tap visit would draw: { drink, fill } within the allotment. */
function tapLitres(state, ctx) {
  const allot = Math.max(0, state.water.allotmentLeft);
  const drink = ctx.fillOnly ? 0 : litresToFill(state, allot);
  const room = Math.max(0, state.water.flaskCap - state.water.flaskLitres);
  const fill = ctx.fill || ctx.fillOnly ? Math.min(room, Math.max(0, allot - drink)) : 0;
  return { drink, fill };
}

function tapRequires(state, ctx) {
  if (state.water.allotmentLeft <= 0.001) return 'Your Tally card is spent for today. The allotment resets at midnight; the grey tap never closes.';
  const { drink, fill } = tapLitres(state, ctx);
  if (ctx.fillOnly && fill <= 0) return 'The flask is full.';
  if (!ctx.fillOnly && drink < 0.05 && fill <= 0) return 'You are not thirsty.';
  return true;
}

function tapDetail(state, ctx) {
  const { drink, fill } = tapLitres(state, ctx);
  const bits = [];
  if (drink > 0) bits.push(`Water +${Math.round(drink * W.perLitre)}`);
  if (fill > 0) bits.push(`flask +${litresText(fill)}`);
  bits.push(`${litresText(state.water.allotmentLeft)} allotment left`);
  const range = tapQueueRange(state, ctx);
  if (range) bits.push(`queue ${range[0]}–${range[1]} min`);
  bits.push(state.water.purifiedLitres > 0 ? 'purified' : `${pct(W.allotmentFeverPerLitre)} fever risk a litre`);
  return bits.join(' · ');
}

function tapStart(state, ctx, verb) {
  const range = tapQueueRange(state, ctx);
  const queue = range ? randInt(state, range[0], range[1]) : 0;
  const minutes = tapBaseMinutes(ctx) + queue;
  const words = range
    ? `You join the line at the tap gallery. ${queue >= 15 ? 'Everyone has the same idea at this hour.' : 'A short line, for once.'}`
    : `${verb} at the tap.`;
  return ok(words, {
    minutes,
    activity: range ? 'queue' : 'drink',
    sound: 'meter',
    label: range ? 'In line at the tap gallery' : 'At the tap',
    pose: { anchorId: ctx.hotspotId ?? null, name: range ? 'queue' : 'eat' },
  });
}

/** At the front: draw from the allotment, drink, fill. Returns events. */
function tapComplete(state, ctx) {
  const events = [];
  const { drink, fill } = tapLitres(state, ctx);
  const drawn = drink + fill;
  if (drawn <= 0) {
    events.push(logLine(state, 'The meter clicks once and gives you nothing more today.', 'warn'));
    return events;
  }
  state.water.allotmentLeft = Math.max(0, Math.round((state.water.allotmentLeft - drawn) * 1000) / 1000);
  const risk = drawWater(state, drawn, 'tap');
  events.push(...drinkLitres(state, drink, risk));
  if (fill > 0) pourIntoFlask(state, fill, risk);
  const parts = [];
  if (drink > 0) parts.push(`You drink ${litresText(drink)}`);
  if (fill > 0) parts.push(`${drink > 0 ? 'and fill' : 'You fill'} the flask (${litresText(state.water.flaskLitres)})`);
  events.push(logLine(state, `${parts.join(' ')}. ${litresText(state.water.allotmentLeft)} of allotment left today.`, 'plain'));
  return events;
}

register({
  id: 'drink:tap',
  activity: 'queue',
  label: (state, ctx) => (ctx.fill ? 'Drink your fill, then fill the flask' : 'Drink your fill'),
  minutes: (state, ctx) => {
    const range = tapQueueRange(state, ctx);
    return tapBaseMinutes(ctx) + (range ? Math.round((range[0] + range[1]) / 2) : 0);
  },
  variants: (state, ctx) => {
    const rows = [ctx];
    if (state.water.flaskLitres < state.water.flaskCap - 0.01) rows.push({ ...ctx, fill: true });
    return rows;
  },
  requires: tapRequires,
  detail: tapDetail,
  start: (state, ctx) => tapStart(state, ctx, 'You drink'),
  complete: tapComplete,
});

// --- The grey tap and the metered tap -----------------------------------------------------------------
function greyDetail(state, litres) {
  const risk = state.water.purifiedLitres > 0 ? `${litresText(Math.min(state.water.purifiedLitres, litres))} purified` : `${pct(W.greyFeverPerLitre)} gut-fever risk a litre`;
  return `free · ${risk}`;
}

register({
  id: 'drink:grey',
  label: 'Drink at the grey tap',
  minutes: W.greyMinutes,
  activity: 'drink',
  pose: 'eat',
  requires: (state) => (litresToFill(state) >= 0.05 || 'You are not thirsty.'),
  detail: (state) => {
    const l = litresToFill(state);
    return `Water +${Math.round(l * W.perLitre)} · ${greyDetail(state, l)} · ${pct(feverChance(W.greyFeverPerLitre, Math.max(0, l - state.water.purifiedLitres)))} all told`;
  },
  start: (state) => {
    const l = litresToFill(state);
    const risk = drawWater(state, l, 'grey');
    const events = drinkLitres(state, l, risk);
    const words = risk > 0
      ? `You drink ${litresText(l)} from the grey tap. It tastes of the pipe it came through.`
      : `You drink ${litresText(l)} from the grey tap, through the purifier. It still tastes of pipe, but only that.`;
    return ok(words, { minutes: W.greyMinutes, activity: 'drink', events });
  },
  complete: () => [],
});

const meterCost = (state, litres) => Math.round(litres * W.meterCrPerLitre * 10) / 10;

register({
  id: 'drink:meter',
  label: 'Drink at the metered tap',
  minutes: W.meterMinutes,
  activity: 'drink',
  pose: 'eat',
  selfCharge: true,
  costCr: (state) => meterCost(state, litresToFill(state)),
  requires: (state, ctx) => {
    if (here(state, ctx) !== state.housing.home) return 'Not your tap.';
    return litresToFill(state) >= 0.05 || 'You are not thirsty.';
  },
  detail: (state) => `Water +${Math.round(litresToFill(state) * W.perLitre)} · ${cr(toTenths(W.meterCrPerLitre))} a litre · safe`,
  start: (state) => {
    const l = litresToFill(state);
    const cost = meterCost(state, l);
    if (!spend(state, cost, 'Metered water')) return fail(`Needs ${cr(toTenths(cost))}.`);
    const events = [{ type: 'money', delta: -toTenths(cost), reason: 'Metered water' }, ...drinkLitres(state, l, 0)];
    return ok(`The meter counts ${litresText(l)} and ${cr(toTenths(cost))}. Clean, cold, and yours.`, { minutes: W.meterMinutes, activity: 'drink', events, sound: 'meter', charged: true });
  },
  complete: () => [],
});

// --- fill:flask (tap | grey | meter) -----------------------------------------------------------------
const flaskRoom = (state) => Math.max(0, state.water.flaskCap - state.water.flaskLitres);
const fillSource = (ctx) => (ctx.arg === 'grey' || ctx.arg === 'meter' ? ctx.arg : 'tap');

register({
  id: 'fill:flask',
  label: (state, ctx) => ({ grey: 'Fill the flask (grey tap)', meter: 'Fill the flask (metered)' }[fillSource(ctx)] ?? 'Fill the flask'),
  minutes: (state, ctx) => {
    if (fillSource(ctx) !== 'tap') return W.fillMinutes;
    const range = tapQueueRange(state, ctx);
    return W.fillMinutes + (range ? Math.round((range[0] + range[1]) / 2) : 0);
  },
  activity: 'drink',
  selfCharge: true,
  costCr: (state, ctx) => (fillSource(ctx) === 'meter' ? meterCost(state, flaskRoom(state)) : 0),
  requires: (state, ctx) => {
    if (flaskRoom(state) < 0.01) return 'The flask is full.';
    if (fillSource(ctx) === 'tap') return tapRequires(state, { ...ctx, fillOnly: true });
    if (fillSource(ctx) === 'meter' && here(state, ctx) !== state.housing.home) return 'Not your tap.';
    return true;
  },
  detail: (state, ctx) => {
    const src = fillSource(ctx);
    if (src === 'tap') return tapDetail(state, { ...ctx, fillOnly: true });
    if (src === 'grey') return `+${litresText(flaskRoom(state))} · ${greyDetail(state, flaskRoom(state))}`;
    return `+${litresText(flaskRoom(state))} · safe`;
  },
  start: (state, ctx) => {
    const src = fillSource(ctx);
    if (src === 'tap') {
      const r = tapStart(state, { ...ctx, fillOnly: true }, 'You fill the flask');
      r.minutes = W.fillMinutes + (r.minutes - tapBaseMinutes(ctx));
      ctx.fillOnly = true;
      return r;
    }
    const room = flaskRoom(state);
    const events = [];
    if (src === 'meter') {
      const cost = meterCost(state, room);
      if (!spend(state, cost, 'Metered water')) return fail(`Needs ${cr(toTenths(cost))}.`);
      events.push({ type: 'money', delta: -toTenths(cost), reason: 'Metered water' });
    }
    const risk = drawWater(state, room, src);
    pourIntoFlask(state, room, risk);
    const words = src === 'grey'
      ? `You fill the flask at the grey tap: ${litresText(state.water.flaskLitres)}.${risk > 0 ? ' Grey stays grey in a flask.' : ' Purified.'}`
      : `The meter counts ${litresText(room)} into the flask.`;
    return ok(words, { minutes: W.fillMinutes, activity: 'drink', events, charged: true });
  },
  complete: (state, ctx) => (fillSource(ctx) === 'tap' ? tapComplete(state, { ...ctx, fillOnly: true }) : []),
});

// --- drink:flask ---------------------------------------------------------------------------------
register({
  id: 'drink:flask',
  anywhere: true,
  ignoreHours: true,
  label: (state, ctx) => (ctx.all ? 'Drink the flask dry' : `A sip from the flask (${litresText(W.sipLitres)})`),
  minutes: 0,
  variants: (state, ctx) => {
    if (ctx.all != null || ctx.litres != null) return [ctx];
    const rows = [{ ...ctx, all: false }];
    if (state.water.flaskLitres > W.sipLitres + 0.01) rows.push({ ...ctx, all: true });
    return rows;
  },
  requires: (state) => state.water.flaskLitres > 0.001 || 'The flask is empty.',
  detail: (state, ctx) => {
    const l = ctx.all ? state.water.flaskLitres : Math.min(ctx.litres ?? W.sipLitres, state.water.flaskLitres);
    const risk = state.water.flaskRisk > 0 ? ` · ${pct(feverChance(state.water.flaskRisk, l))} fever risk` : '';
    return `Water +${Math.round(l * W.perLitre)} · ${litresText(state.water.flaskLitres)} in the flask${risk}`;
  },
  start: (state, ctx) => {
    const want = ctx.all ? state.water.flaskLitres : ctx.litres ?? W.sipLitres;
    const { litres, events } = drinkFromFlask(state, want);
    if (!litres) return fail('The flask is empty.');
    const left = state.water.flaskLitres > 0 ? `${litresText(state.water.flaskLitres)} left.` : 'Empty now.';
    return ok(`You drink ${litresText(litres)}. ${left}`, { minutes: 0, events });
  },
});

// --- Purifier and the other carried things ----------------------------------------------------------
function usePurifier(state) {
  if (!remove(state, 'purifier', 1)) return fail('You have no purifier strips.');
  state.water.purifiedLitres = (state.water.purifiedLitres ?? 0) + (ITEMS.purifier.litres ?? W.purifierLitres);
  return ok(`You tear a purifier strip into your Tally pouch. The next ${litresText(state.water.purifiedLitres)} you draw will be safe.`, { minutes: 0 });
}

register({
  id: 'use:purifier',
  anywhere: true,
  ignoreHours: true,
  label: 'Use a purifier strip',
  minutes: 0,
  visible: (state, ctx) => Boolean(ctx.hotspotId) || count(state, 'purifier') > 0,
  requires: (state) => count(state, 'purifier') > 0 || 'You have no purifier strips. The apothecary sells them for 1 cr.',
  detail: (state) => `next ${litresText(W.purifierLitres)} drawn are safe · ${count(state, 'purifier')} carried${state.water.purifiedLitres > 0 ? ` · ${litresText(state.water.purifiedLitres)} still armed` : ''}`,
  start: (state) => usePurifier(state),
});

/** What using a carried thing does: { label, detail, requires, use } by item id (food goes through `eat`). */
const USES = {
  sealedWater: {
    label: 'Drink a sealed water',
    detail: () => `Water +${Math.round((ITEMS.sealedWater.litres ?? W.sealedLitres) * W.perLitre)} · safe`,
    use: (state) => {
      remove(state, 'sealedWater', 1);
      const events = drinkLitres(state, ITEMS.sealedWater.litres ?? W.sealedLitres, 0);
      return ok('You crack the seal. It tastes of nothing at all, which is the point.', { minutes: ITEMS.sealedWater.eatMinutes ?? 1, activity: 'drink', events });
    },
  },
  cartridge: {
    label: 'Fit a mask cartridge',
    requires: (state) => state.inventory.mask.owned || 'You have no mask frame to fit it to.',
    detail: (state) => {
      const left = state.inventory.mask.cartridgeHours;
      return `${ITEMS.cartridge.maskHours ?? A.cartridgeHours} mask hours${left > 0.05 ? ` · bins the old one (${left.toFixed(1)} h left)` : ''}`;
    },
    use: (state) => {
      if (!fitCartridge(state)) return fail('You have no mask frame to fit it to.');
      return ok(`The old cartridge out, the new one in with a click. ${state.inventory.mask.cartridgeHours} hours of clean-ish air.`, { minutes: A.fitMinutes, activity: 'wait' });
    },
  },
  purifier: { label: 'Use a purifier strip', detail: () => `next ${litresText(W.purifierLitres)} drawn are safe`, use: usePurifier },
  salts: {
    label: 'Take the rehydration salts',
    requires: (state) => has(state, 'gutFever') || 'You have no gut fever to treat.',
    detail: () => 'treats Gut Fever',
    use: (state) => {
      remove(state, 'salts', 1);
      const events = treat(state, 'gutFever');
      return ok('Salts in a cup of water. It tastes like the sump smells, and it works.', { minutes: 2, activity: 'drink', events });
    },
  },
  salve: {
    label: 'Put on the salve',
    requires: (state) => has(state, 'skinRash') || 'You have no rash to treat.',
    detail: () => 'treats Skin Rash',
    use: (state) => {
      remove(state, 'salve', 1);
      return ok('The salve stings, then cools.', { minutes: 3, activity: 'wait', events: treat(state, 'skinRash') });
    },
  },
  lungTonic: {
    label: 'Take the lung tonic',
    requires: (state) => has(state, 'greyCough') || 'You have no cough to take it for.',
    detail: () => 'Grey Cough −1 day',
    use: (state) => {
      remove(state, 'lungTonic', 1);
      shorten(state, 'greyCough', ITEMS.lungTonic.tonicHours ?? 24);
      return ok('A spoonful of something dark and resinous. Your chest loosens a little.', { minutes: 1, activity: 'wait' });
    },
  },
  maskFrame: {
    label: 'Unpack the mask frame',
    detail: () => 'enables the mask (F)',
    use: (state) => {
      remove(state, 'maskFrame', 1);
      state.inventory.mask.owned = true;
      return ok('The mask frame fits. It wants a cartridge.', { minutes: 0 });
    },
  },
  flask2: {
    label: 'Swap to the 2-litre flask',
    detail: () => 'flask capacity → 2 L',
    use: (state) => {
      remove(state, 'flask2', 1);
      state.water.flaskCap = Math.max(state.water.flaskCap, ITEMS.flask2.flaskCap ?? W.flaskBigCap);
      return ok('Two litres of carrying. You pour the old flask into the new.', { minutes: 0 });
    },
  },
  soap: {
    label: 'Unwrap the soap',
    detail: () => `+${ITEMS.soap.uses ?? CLOTHING.soapUsesPerCake} trough washes`,
    use: (state) => {
      remove(state, 'soap', 1);
      state.inventory.soapUses += ITEMS.soap.uses ?? CLOTHING.soapUsesPerCake;
      return ok(`${state.inventory.soapUses} trough washes' worth of soap.`, { minutes: 0 });
    },
  },
  mendKit: {
    label: 'Open the mending kit',
    detail: () => `+${ITEMS.mendKit.uses ?? CLOTHING.mendUsesPerKit} mends`,
    use: (state) => {
      remove(state, 'mendKit', 1);
      state.inventory.mendUses += ITEMS.mendKit.uses ?? CLOTHING.mendUsesPerKit;
      return ok(`${state.inventory.mendUses} mends in the kit.`, { minutes: 0 });
    },
  },
  blackoutShade: {
    label: 'Hang the blackout shade',
    requires: (state) => (state.location.placeId === state.housing.home && cellOpen(state)) || 'It hangs in your cell, over the panel grille.',
    detail: () => 'no daybright penalty to sleep at home',
    use: (state) => {
      remove(state, 'blackoutShade', 1);
      state.inventory.shade = true;
      return ok('The shade goes up over the panel grille. Daytime sleep, at last.', { minutes: 2, activity: 'wait' });
    },
  },
};

register({
  id: 'use:item',
  anywhere: true,
  ignoreHours: true,
  label: (state, ctx) => USES[ctx.arg]?.label ?? (ctx.arg ? `Use ${ITEMS[ctx.arg]?.name ?? ctx.arg}` : 'Use an item'),
  minutes: 0,
  variants: (state, ctx) => {
    if (ctx.arg) return [ctx];
    return Object.keys(state.inventory.items).filter((id) => count(state, id) > 0 && USES[id]).sort().map((id) => ({ ...ctx, arg: id }));
  },
  requires: (state, ctx) => {
    if (!ctx.arg) return 'Use what?';
    if (isFood(ctx.arg)) return 'Eat it instead.';
    if (!USES[ctx.arg]) return 'Nothing to do with that here.';
    if (count(state, ctx.arg) <= 0) return 'You have none.';
    return USES[ctx.arg].requires?.(state, ctx) ?? true;
  },
  detail: (state, ctx) => {
    const u = USES[ctx.arg];
    if (!u) return undefined;
    const n = count(state, ctx.arg);
    return `${u.detail?.(state, ctx) ?? ''}${n > 1 ? ` · ${n} carried` : ''}`;
  },
  start: (state, ctx) => (isFood(ctx.arg) ? fail('Eat it instead.') : USES[ctx.arg]?.use(state, ctx) ?? fail('Nothing to do with that.')),
  complete: () => [],
});

// --- sit ---------------------------------------------------------------------------------------
const SIT_WORDS = {
  overlook: 'You sit and look at the domes until they stop being a picture and start being a distance.',
  terraces: 'You sit on the breathing bench. The air tastes of wet leaves, and your chest notices first.',
  kessendine: 'You sit on a Kessendine bench. Nobody asks you to move, which is somehow worse.',
  junction: 'You sit and watch the belts. Fifteen, five, forty kilometres an hour, all of them full.',
  exchange: 'You sit in front of the Sector Hall. Pigeons, of a kind, work the paving.',
  tallowRow: 'You sit on the bench and let the Row go past you for a while.',
};

register({
  id: 'sit',
  activity: 'sit',
  pose: 'sit',
  ignoreHours: true,
  label: (state, ctx) => (ctx.hours >= 1 ? `Sit for ${dur(ctx.hours * 60)}` : `Sit a while (${dur((ctx.hours ?? S.sitChoices[0]) * 60)})`),
  minutes: (state, ctx) => (ctx.hours ?? S.sitChoices[0]) * 60,
  variants: (state, ctx) => (ctx.hours != null ? [ctx] : S.sitChoices.map((hours) => ({ ...ctx, hours }))),
  detail: (state, ctx) => {
    const placeId = here(state, ctx);
    const bits = [`Rest +${S.sitPerHour}/h`];
    const aq = placeAq(state, placeId);
    if (aq >= 65) bits.push(`air grade ${airGrade(aq)}`);
    if (placeId === 'overlook' && !state.body.calmNight) bits.push('a calmer night');
    return bits.join(' · ');
  },
  start: (state, ctx) => {
    const hours = ctx.hours ?? S.sitChoices[0];
    return ok(SIT_WORDS[here(state, ctx)] ?? 'You sit for a while.', { minutes: hours * 60, activity: 'sit', label: 'Sitting' });
  },
  // The Overlook's calm takes hold after a quarter of an hour, even if you get up early.
  tick: (state, ctx, busy) => {
    if (here(state, ctx) !== 'overlook' || state.body.calmNight || state.t - busy.startH < S.calmMinSitHours) return [];
    state.body.calmNight = true;
    return [logLine(state, 'Something in you unclenches. Tonight you will sleep better for this.', 'good')];
  },
  complete: () => [],
});

// --- mask:toggle (F) -------------------------------------------------------------------------------
register({
  id: 'mask:toggle',
  anywhere: true,
  ignoreHours: true,
  label: (state) => (state.inventory.mask.on ? 'Take the mask off' : 'Put the mask on'),
  minutes: 0,
  requires: (state) => {
    const m = state.inventory.mask;
    if (!m.owned) return 'You have no mask. The apothecary sells frames for 6 cr.';
    if (!m.on && m.cartridgeHours <= 0 && count(state, 'cartridge') <= 0) return 'The cartridge is spent. A new one is 3 cr at the apothecary or a kiosk.';
    return true;
  },
  detail: (state) => {
    const m = state.inventory.mask;
    if (!m.owned) return undefined;
    if (m.cartridgeHours <= 0) return count(state, 'cartridge') ? 'fits a fresh cartridge first' : 'cartridge spent';
    return `${m.cartridgeHours.toFixed(1)} h left in the cartridge`;
  },
  start: (state) => {
    const m = state.inventory.mask;
    if (m.on) {
      m.on = false;
      const kess = PLACES[state.location.placeId]?.dressNorm === 'kessendine' ? ' Kessendine approves.' : '';
      return ok(`Mask off. The corridor smells of itself again.${kess}`, { minutes: 0 });
    }
    let minutes = 0;
    let fitted = '';
    if (m.cartridgeHours <= 0) {
      if (!fitCartridge(state)) return fail('The cartridge is spent.');
      minutes = A.fitMinutes;
      fitted = 'You fit a fresh cartridge. ';
    }
    m.on = true;
    const kess = PLACES[state.location.placeId]?.dressNorm === 'kessendine' ? ' In Kessendine, people look at the mask before they look at you.' : '';
    return ok(`${fitted}Mask on. ${m.cartridgeHours.toFixed(1)} hours left in the cartridge.${kess}`, { minutes, activity: 'wait' });
  },
  complete: () => [],
});

// --- observe and observe:vent -------------------------------------------------------------------------
const LOOKS = {
  'hive:railing': 'You lean on the railing. Rings above you narrow to a coin of grey light; rings below go down into welding sparks and then nothing. A lift disc slides past in its column, full of people looking at their feet.',
  'lanternGallery:railing': 'Nine levels up. The rings below look the same as ever, which is to say like where you used to live.',
  'upperside:edge': 'The dome curves away under your boots until it becomes the horizon. Wind comes from nowhere you have been told about.',
};

register({
  id: 'observe',
  ignoreHours: true,
  label: (state, ctx) => (ctx.hotspotId === 'mirror' ? 'Look in the mirror' : 'Look'),
  minutes: 0,
  detail: (state, ctx) => (ctx.hotspotId === 'mirror' ? `Presentable ${Math.round(presentable(state, 'kessendine'))} by Kessendine's measure` : undefined),
  start: (state, ctx) => {
    const placeId = here(state, ctx);
    if (ctx.hotspotId === 'mirror') {
      const p = Math.round(presentable(state, 'kessendine'));
      const gate = CLOTHING.thresholds.gate;
      const verdict = p >= CLOTHING.thresholds.clerk ? 'You would pass for someone who works here.'
        : p >= gate ? 'The gate will let you through. Nobody inside will mistake you for one of theirs.'
          : 'The mirror is honest, and so will the inspector be.';
      const mask = state.inventory.mask.on ? ' The mask does you no favours here.' : '';
      return ok(`In the mirror: presentable ${p} by Kessendine's measure; the gate asks ${gate}. ${verdict}${mask}`, { minutes: 0 });
    }
    return ok(LOOKS[`${placeId}:${ctx.hotspotId}`] ?? PLACES[placeId]?.observe ?? 'You look around.', { minutes: 0 });
  },
});

register({
  id: 'observe:vent',
  ignoreHours: true,
  label: 'Check the vent register',
  minutes: 0,
  detail: (state) => `Air grade ${airGrade(placeAq(state, 'cell'))}`,
  start: (state, ctx) => {
    const placeId = here(state, ctx);
    const aq = Math.round(placeAq(state, placeId));
    const levy = state.housing.status === 'housed' ? 'Levy paid.' : 'Levy unpaid. The register is throttled.';
    const fixed = placeId === 'cell' && state.flags.ventFixed ? ' Corvel\'s fix holds: the louvres sit true now.' : '';
    const mod = state.world.mods.aq?.[placeId];
    const works = mod && mod < 0 ? ' A tag on the grille: VENT MAINTENANCE, TONIGHT.' : '';
    return ok(`${levy} Register at ${aq}%.${fixed}${works}`, { minutes: 0 });
  },
});

// --- oxygen:booth -------------------------------------------------------------------------------
register({
  id: 'oxygen:booth',
  label: 'Oxygen booth',
  costCr: A.oxygenBooth.costCr,
  minutes: A.oxygenBooth.minutes,
  activity: 'booth',
  pose: 'sit',
  requires: (state) => state.needs.air < 99 || 'Your lungs are as clear as they get down here.',
  detail: () => `Breath +${A.oxygenBooth.air}`,
  start: () => ok('You feed the slot and sit with the cup over your face. The air tastes of nothing, then of cold metal, then of more.', {
    minutes: A.oxygenBooth.minutes,
    activity: 'booth',
    label: 'Breath of Kell, booth 3',
  }),
  complete: (state) => {
    state.needs.air = Math.min(100, state.needs.air + A.oxygenBooth.air);
    return [logLine(state, `Fifteen minutes of good air. Breath ${Math.round(state.needs.air)}.`, 'good')];
  },
});

