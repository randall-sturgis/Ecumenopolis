// Owner: P2. Bot policies for the balance tests (§12) and ecu.autoplay, using only perform and advance (plus the
// read-only listActions / canUseExit to see what is on offer, as a player would).
//
// A policy is (state, mem) => { actionId, ctx } | null: the next thing the bot wants to do now (null: let a little
// time pass). runBot() drives one: it answers cards, waits out busy skips and records what happened.
//   frugal    works every shift, dole, cakes, mask, tap water (+ purifier), wash-hall on Triday, rent on time
//   careless  no mask, grey tap, no laundry, noodles at Pell's; still works and pays the rent
//   clerkPath frugal, plus the clerical course, study, the exam (in a washed tunic), the letter and the Annex
import { PLACES } from '../data/places.js';
import { ITEMS } from '../data/items.js';
import { isClerkJob } from '../data/jobs.js';
import { JOBS as J, HOUSING, CLOTHING } from '../config.js';
import { createState } from './state.js';
import { advance, perform, listActions, canUseExit, chooseCard } from './index.js';
import { dayOf, hourOf, weekdayIndex } from './clock.js';
import { scheduleFor, getJob } from './work.js';
import { rentCr } from './housing.js';
import { presentable, garmentPresentable } from './clothing.js';
import { cardDef } from '../data/cards.js';

const RESTDAY = 5;

// --- Reading the world --------------------------------------------------------------------------

/** Shortest walkable path (by minutes) from one place to another over exits usable right now. → { exits, minutes } | null */
export function pathTo(state, from, to) {
  if (from === to) return { exits: [], minutes: 0 };
  const dist = { [from]: 0 };
  const prev = {};
  const open = [from];
  while (open.length) {
    open.sort((a, b) => dist[a] - dist[b]);
    const here = open.shift();
    if (here === to) break;
    for (const exit of PLACES[here]?.exits ?? []) {
      if (!exit.to || exit.locked) continue;
      const check = canUseExit(state, here, exit.id);
      // Plan through fares and hour limits we may meet later; never through hard requirements.
      if (!check.ok && !/Fare|Open|Only/.test(check.reason ?? '')) continue;
      const d = dist[here] + (exit.minutes ?? 0);
      if (dist[exit.to] == null || d < dist[exit.to]) {
        dist[exit.to] = d;
        prev[exit.to] = { placeId: here, exitId: exit.id };
        open.push(exit.to);
      }
    }
  }
  if (dist[to] == null) return null;
  const exits = [];
  for (let at = to; at !== from; at = prev[at].placeId) exits.unshift(prev[at]);
  return { exits, minutes: dist[to] };
}

/** Every option on offer where you stand: place-wide (anywhere) actions plus every hotspot's. */
function optionsHere(state) {
  const placeId = state.location.placeId;
  const place = PLACES[placeId];
  const out = [...listActions(state, { placeId })];
  for (const h of place?.hotspots ?? []) out.push(...listActions(state, { placeId, hotspotId: h.id }));
  return out;
}

/** The first enabled option here with this id (and matching predicate). */
function find(state, id, pred = () => true) {
  return optionsHere(state).find((o) => o.enabled && o.id === id && pred(o)) ?? null;
}

const act = (o) => (o ? { actionId: o.id, ctx: o.ctx } : null);
const ctxArg = (o) => o.ctx?.arg ?? o.ctx?.itemId ?? o.ctx?.item;
const has = (state, cond) => state.body.conditions.some((c) => c.id === cond);
const cr = (state) => state.credits / 10;
const at = (state, placeId) => state.location.placeId === placeId;
const hour = (state) => hourOf(state.t);
const home = (state) => state.housing.home && ['housed', 'arrears', 'notice'].includes(state.housing.status) ? state.housing.home : null;

/** Step toward a place: the next travel action, or null if already there (or no way). */
function goTo(state, placeId) {
  if (at(state, placeId)) return null;
  const p = pathTo(state, state.location.placeId, placeId);
  if (!p || !p.exits.length) return null;
  const leg = p.exits[0];
  return { actionId: 'travel', ctx: { placeId: leg.placeId, exitId: leg.exitId } };
}

/** Minutes of travel from here to a place. */
function minutesTo(state, placeId) {
  return pathTo(state, state.location.placeId, placeId)?.minutes ?? 60;
}

function foodStock(state) {
  let n = 0;
  for (const [id, q] of Object.entries(state.inventory.items)) if (ITEMS[id]?.kind === 'food') n += q;
  return n + state.shelf.filter((e) => ITEMS[e.itemId]?.kind === 'food').length;
}

// --- Shared behaviours --------------------------------------------------------------------------

/** Eat something if hungry: the dole bar and older food first. */
function eatIfHungry(state, threshold) {
  if (state.needs.food >= threshold) return null;
  const eats = optionsHere(state).filter((o) => o.enabled && o.id === 'eat');
  if (!eats.length) return null;
  const rank = (o) => {
    const id = ctxArg(o) ?? '';
    const shelf = o.ctx?.source === 'shelf' || o.ctx?.index != null;
    return (o.ctx?.spoiled ? 4 : 0) + (id === 'doleBar' ? 0 : 2) + (shelf ? 0 : 1);
  };
  eats.sort((a, b) => rank(a) - rank(b));
  return act(eats[0]);
}

function drinkIfThirsty(state, threshold) {
  if (state.needs.water >= threshold || state.water.flaskLitres <= 0.01) return null;
  return act(find(state, 'drink:flask'));
}

/** At a tap: drink and fill up (grey = the careless bot's free tap). */
function tapRoutine(state, { grey = false, waterTo = 85 } = {}) {
  if (grey) {
    if (!at(state, 'tallowRow')) return null;
    if (state.needs.water < waterTo) {
      const o = find(state, 'drink:grey');
      if (o) return act(o);
    }
    if (state.water.flaskLitres < state.water.flaskCap - 0.1) return act(find(state, 'fill:flask', (o) => ctxArg(o) === 'grey' || /grey/i.test(o.label)));
    return null;
  }
  const flaskLow = state.water.flaskLitres < state.water.flaskCap - 0.1;
  if (state.needs.water < waterTo || (flaskLow && state.water.allotmentLeft > 0.5)) {
    const o = find(state, 'drink:tap', (x) => Boolean(x.ctx.fill) === flaskLow) ?? find(state, 'drink:tap');
    if (o) return act(o);
  }
  if (state.water.flaskLitres < state.water.flaskCap - 0.1 && state.water.allotmentLeft > 0.5) {
    return act(find(state, 'fill:flask', (o) => !/grey|meter/i.test(`${ctxArg(o) ?? ''} ${o.label}`)));
  }
  return null;
}

function buy(state, itemId) {
  return act(find(state, 'buy', (o) => ctxArg(o) === itemId && !o.ctx.slate));
}

/** Keep the mask fitted and on (outside the cell). */
function maskRoutine(state, mem) {
  const m = state.inventory.mask;
  if (!m.owned) return null;
  if (m.cartridgeHours < 0.5 && (state.inventory.items.cartridge ?? 0) > 0) {
    const o = find(state, 'use:item', (x) => ctxArg(x) === 'cartridge');
    if (o) return act(o);
  }
  const wantOn = m.cartridgeHours > 0 && !at(state, state.housing.home ?? 'cell') && PLACES[state.location.placeId]?.dressNorm !== 'kessendine';
  if (wantOn !== Boolean(m.on) && mem.maskT !== state.t) {
    mem.maskT = state.t;
    return act(find(state, 'mask:toggle'));
  }
  return null;
}

/** The shift: go to the job's place in time and clock in. */
function workRoutine(state) {
  const job = getJob(state.job.id);
  if (!job || state.job.shift) return null;
  const day = dayOf(state.t);
  const s = scheduleFor(state, day);
  if (!s || state.job.lastShiftDay >= day) return null;
  if (state.t > s.startH + J.standing.lateMaxHours) return null;
  const travel = minutesTo(state, job.placeId) / 60;
  if (state.t < s.startH - travel - 0.4) return null;
  if (!at(state, job.placeId)) return goTo(state, job.placeId);
  return act(find(state, 'work:clockIn'));
}

/** Is a shift close enough that errands must wait? */
function shiftSoon(state, slackHours = 0.6) {
  const job = getJob(state.job.id);
  if (!job) return false;
  const day = dayOf(state.t);
  const s = scheduleFor(state, day);
  if (!s || state.job.lastShiftDay >= day || state.t > s.startH + J.standing.lateMaxHours) return false;
  return state.t >= s.startH - minutesTo(state, job.placeId) / 60 - slackHours;
}

function rentRoutine(state) {
  const h = state.housing;
  if (h.status === 'housed' && h.home) {
    if (h.paidUntilH - state.t > 40 || cr(state) < rentCr(state)) return null;
    if (at(state, h.home)) return act(find(state, 'rent:pay'));
    return null; // paid at home on the way to bed
  }
  if (['arrears', 'notice', 'lockedOut', 'evicted'].includes(h.status)) {
    const need = h.status === 'evicted' ? HOUSING.reRentDepositCr + rentCr(state) : rentCr(state) + HOUSING.lateFeeCr + HOUSING.holdReleaseCr;
    if (cr(state) < need) return null;
    const hr = hour(state);
    if (hr < 8 || hr >= 19.5) return null;
    if (!at(state, 'hive')) return goTo(state, 'hive');
    return act(find(state, 'rent:pay')) ?? act(find(state, 'hold:reclaim'));
  }
  return null;
}

/** Treat an untreated illness: the infirmary (free) if open, else a remedy from the apothecary. */
function healthRoutine(state, mem, { anyCondition = false } = {}) {
  const ill = state.body.conditions.filter((c) => !c.treated && ['gutFever', 'greyCough', 'skinRash'].includes(c.id));
  if (!ill.length && !(anyCondition && state.needs.health < 45)) return null;
  const remedy = { gutFever: 'salts', skinRash: 'salve', greyCough: 'lungTonic' }[ill[0]?.id];
  if (remedy && (state.inventory.items[remedy] ?? 0) > 0) {
    const o = find(state, 'use:item', (x) => ctxArg(x) === remedy);
    if (o) return act(o);
  }
  const h = hour(state);
  const wd = weekdayIndex(state.t);
  if (wd !== RESTDAY && h >= 14.6 && h < 16.5 && mem.infirmaryDay !== dayOf(state.t)) {
    if (!at(state, 'infirmary')) return goTo(state, 'infirmary');
    const o = find(state, 'infirmary:queue');
    if (o) {
      mem.infirmaryDay = dayOf(state.t);
      return act(o);
    }
  }
  if (remedy && !anyCondition && cr(state) > 20 && at(state, 'tallowRow') && h >= 5 && h < 22) return buy(state, remedy);
  return null;
}

/** Keep the worn garment from tearing: a mending kit, used at home in the evening. */
function mendRoutine(state, mem) {
  const g = state.garments.find((x) => x.where === 'worn');
  if (!g || g.wear >= 50) return null;
  const h = hour(state);
  if (state.inventory.mendUses <= 0) {
    if (at(state, 'tallowRow') && cr(state) - rentReserve(state) > 10 && h >= 5 && h < 22) return buy(state, 'mendKit');
    return null;
  }
  const myHome = home(state);
  if (myHome && at(state, myHome) && h >= 18 && h < 22) return act(find(state, 'mend:kit', (o) => o.ctx.uid === g.uid));
  return null;
}

/** Bed: home by bedtime, rent first if due, sleep until 05:30. Without a home, the sleep hall. */
function bedRoutine(state, bedHour) {
  const h = hour(state);
  const late = h >= bedHour || h < 4.5;
  const tired = state.needs.sleep < 18;
  if (!late && !tired) return null;
  const myHome = home(state);
  if (myHome) {
    if (!at(state, myHome)) return goTo(state, myHome);
    const rent = rentRoutine(state);
    if (rent) return rent;
    const sleeps = optionsHere(state).filter((o) => o.enabled && o.id === 'sleep');
    const until = sleeps.find((o) => o.ctx?.until != null) ?? sleeps[0];
    return act(until);
  }
  if (!at(state, 'tallowRow')) return goTo(state, 'tallowRow');
  const sleeps = optionsHere(state).filter((o) => o.enabled && o.id === 'sleep');
  const hall = sleeps.find((o) => (o.ctx?.arg ?? o.ctx?.bed) === 'hall' && o.ctx?.until != null) ?? sleeps.find((o) => (o.ctx?.arg ?? o.ctx?.bed) === 'hall');
  const bench = sleeps.find((o) => o.ctx?.until != null) ?? sleeps[0];
  return act(cr(state) >= 3 ? hall ?? bench : bench);
}

/** Dole: free, once a day, 16–19, for the low-paid. */
function doleRoutine(state, mem) {
  const h = hour(state);
  if (h < 15.4 || h >= 18.5 || mem.doleDay === dayOf(state.t) || state.job.doleDay === dayOf(state.t)) return null;
  if (!at(state, 'tallowRow')) return goTo(state, 'tallowRow');
  if (h < 16) return null;
  const o = find(state, 'dole:queue');
  mem.doleDay = dayOf(state.t);
  return act(o);
}

function shopFood(state, { item = 'yeastCake', keep = 3, reserve = 0 } = {}) {
  if (!at(state, 'tallowRow') || foodStock(state) >= keep) return null;
  if (cr(state) - reserve < 2) return null;
  return buy(state, item);
}

function idleTowardHome(state) {
  const myHome = home(state);
  if (myHome && !at(state, myHome)) return goTo(state, myHome);
  return null;
}

/** Rent we must not spend: the coming rent if it is due within two days. */
function rentReserve(state) {
  const h = state.housing;
  if (h.status !== 'housed' || !h.home) return 0;
  return h.paidUntilH - state.t < 60 ? rentCr(state) : 0;
}

// --- The policies -------------------------------------------------------------------------------

export function frugal(state, mem = {}) {
  return frugalCore(state, mem, {});
}

function frugalCore(state, mem, opts) {
  const h = hour(state);
  const wd = weekdayIndex(state.t);
  return eatIfHungry(state, 50)
    ?? drinkIfThirsty(state, 55)
    ?? maskRoutine(state, mem)
    ?? workRoutine(state)
    ?? (opts.before?.(state, mem) ?? null)
    ?? (shiftSoon(state) ? null : healthRoutine(state, mem))
    ?? (shiftSoon(state) ? null : rentRoutine(state))
    ?? (at(state, 'tallowRow') || at(state, 'vatWorks') ? tapRoutine(state) : null)
    ?? (at(state, 'tallowRow') && state.water.purifiedLitres < 0.5 && (state.inventory.items.purifier ?? 0) > 0 ? act(find(state, 'use:purifier')) : null)
    ?? (at(state, 'tallowRow') && state.inventory.mask.cartridgeHours < 10 && !(state.inventory.items.cartridge > 0) && cr(state) > 8 ? buy(state, 'cartridge') : null)
    ?? (at(state, 'tallowRow') && wd % 3 === 0 && !(state.inventory.items.purifier > 0) && cr(state) > 20 && mem.purifierDay !== dayOf(state.t) ? (mem.purifierDay = dayOf(state.t), buy(state, 'purifier')) : null)
    ?? (shiftSoon(state) ? null : opts.errands?.(state, mem) ?? null)
    ?? (shiftSoon(state) ? null : doleRoutine(state, mem))
    ?? shopFood(state, { keep: 3, reserve: rentReserve(state) })
    ?? (wd === 2 && h >= 15 && h < 20 && (state.garments.find((g) => g.where === 'worn')?.clean ?? 100) < 80 && mem.washDay !== dayOf(state.t)
      ? (at(state, 'tallowRow') ? (mem.washDay = dayOf(state.t), act(find(state, 'wash:hall'))) : goTo(state, 'tallowRow'))
      : null)
    ?? mendRoutine(state, mem)
    ?? bedRoutine(state, opts.bedHour ?? 21.5)
    ?? (h >= 14.5 && h < 15.4 && !at(state, 'tallowRow') && !shiftSoon(state) ? goTo(state, 'tallowRow') : null)
    ?? (h >= 18.5 ? idleTowardHome(state) : null)
    ?? (h >= 5 && h < 6.5 && !state.job.id && !at(state, 'tallowRow') ? goTo(state, 'tallowRow') : null);
}

export function careless(state, mem = {}) {
  const h = hour(state);
  if (state.inventory.mask.on && mem.maskT !== state.t) {
    mem.maskT = state.t;
    const o = find(state, 'mask:toggle');
    if (o) return act(o);
  }
  // Careless, not suicidal: a free infirmary visit when ill or worn down, after the shift.
  const unwell = state.body.conditions.some((c) => !c.treated) || state.needs.health < 45;
  return eatIfHungry(state, 45)
    ?? drinkIfThirsty(state, 50)
    ?? workRoutine(state)
    ?? (shiftSoon(state) ? null : rentRoutine(state))
    ?? tapRoutine(state, { grey: true })
    ?? (at(state, 'tallowRow') && h >= 11 && state.needs.food < 70 && cr(state) - rentReserve(state) > 6 ? buy(state, 'noodleBowl') : null)
    ?? shopFood(state, { keep: 2, reserve: rentReserve(state) })
    ?? (unwell && !shiftSoon(state, 3) ? healthRoutine(state, mem, { anyCondition: true }) : null)
    ?? bedRoutine(state, 22.5)
    ?? (h >= 14.5 && h < 16 && !at(state, 'tallowRow') && !shiftSoon(state) && !at(state, 'infirmary') ? goTo(state, 'tallowRow') : null)
    ?? (h >= 16 ? idleTowardHome(state) : null);
}

/** Clerk errands on top of frugal: classes, study, the exam in a washed tunic, the letter, the Annex. */
function clerkErrands(state, mem) {
  const j = state.job;
  const h = hour(state);
  const wd = weekdayIndex(state.t);
  const day = dayOf(state.t);
  const C = J.clerk;
  if (isClerkJob(j.id)) return null;

  // The letter: ask Gadd after a shift once standing allows.
  if (!j.letter && j.standing >= J.letterStanding && at(state, 'vatWorks') && h < 15) {
    const o = find(state, 'work:letter');
    if (o) return act(o);
  }
  // Classes: Duoday, Quartday, Restday at 18:00 at the Exchange.
  if (j.classes < C.classes && C.classWeekdays.includes(wd) && j.classDay !== day && cr(state) - rentReserve(state) >= C.classCr) {
    if (h >= 16.9 && h < 18.4) {
      if (!at(state, 'exchange')) return goTo(state, 'exchange');
      if (h >= 18) return act(find(state, 'class:attend'));
      return { wait: true };
    }
  }
  // Study at the terminal in the evening, up to three sessions.
  if (j.classes >= 1 && !j.certificate && j.studies < 3 && h >= 19 && h < 21) {
    const myHome = home(state);
    if (myHome) {
      if (!at(state, myHome)) return goTo(state, myHome);
      const o = find(state, 'study');
      if (o) return act(o);
    }
  }
  // The exam: Restday 10:00, in a washed garment, rested.
  if (j.classes >= C.classes && !j.certificate && wd === C.exam.weekday && h >= 5.5 && h < 10.25
    && (j.examFailedDay == null || day - j.examFailedDay >= C.exam.retakeDays)) {
    const wornNow = state.garments.find((g) => g.where === 'worn');
    const exchangeP = presentable(state, 'exchange');
    if (exchangeP < C.exam.presentable + 2) {
      // Put on the best spare at home, then wash it at the hall.
      const myHome = home(state);
      const spare = state.garments.filter((g) => g.where !== 'worn' && g.where !== 'hold' && !(g.wetUntilH > state.t))
        .sort((a, b) => garmentPresentable({ ...b, clean: 100 }) - garmentPresentable({ ...a, clean: 100 }))[0];
      if (spare && wornNow && garmentPresentable({ ...spare, clean: 100 }) > garmentPresentable({ ...wornNow, clean: 100 }) + 3) {
        if (myHome && !at(state, myHome) && spare.where === 'shelf') return goTo(state, myHome);
        const o = find(state, 'outfit:change', (x) => x.ctx.uid === spare.uid);
        if (o) return act(o);
      }
      if (h >= 6 && cr(state) >= 2) {
        if (!at(state, 'tallowRow')) return goTo(state, 'tallowRow');
        const o = find(state, 'wash:hall');
        if (o) return act(o);
      }
      return null;
    }
    if (!at(state, 'exchange')) return goTo(state, 'exchange');
    if (h >= 9.5) {
      const o = find(state, 'exam:sit');
      if (o) return act(o);
    }
    return { wait: true };
  }
  // The Annex: a garment the gate will pass, the suit inside, then the desk. A Restday trip, or after a shift.
  const annexDay = wd === RESTDAY ? h >= 6 && h < 13.5 : h >= 14.5 && h < 16;
  if (j.certificate && j.letter && annexDay && (j.annexFailedDay == null || day - j.annexFailedDay >= J.annexRetryDays)) {
    const suit = state.garments.find((g) => g.id === 'collarSuit' && g.where !== 'hold');
    const wornNow = state.garments.find((g) => g.where === 'worn');
    const permitCost = state.permits.kessendineDay === day ? 0 : 8;
    const gateOk = (g) => g && !(g.wetUntilH > state.t) && garmentPresentable(g, 'kessendine') >= CLOTHING.thresholds.gate + 2;
    const inKess = at(state, 'kessGate') || at(state, 'kessendine');
    if (!suit && !inKess && cr(state) - rentReserve(state) < 58 + permitCost + 4 + (gateOk(wornNow) ? 0 : 14)) return null;
    if (!inKess) {
      if (!gateOk(wornNow) && !(suit && gateOk(suit))) {
        // Something the gate will pass: fresh work greys from the Rag Exchange.
        const fresh = state.garments.find((g) => g.where === 'carried' && gateOk(g));
        if (fresh) return { actionId: 'outfit:change', ctx: { placeId: state.location.placeId, uid: fresh.uid } };
        if (!at(state, 'tallowRow')) return goTo(state, 'tallowRow');
        return buy(state, 'workGreys');
      }
      if (suit && suit.where !== 'worn' && gateOk(suit) && suit.where === 'carried') return { actionId: 'outfit:change', ctx: { placeId: state.location.placeId, uid: suit.uid } };
      return goTo(state, 'kessGate');
    }
    if (at(state, 'kessGate')) {
      if (state.permits.kessendineDay !== day) return act(find(state, 'permit:kessendine'));
      return { actionId: 'travel', ctx: { placeId: 'kessGate', exitId: 'toConcourse' } };
    }
    if (!suit) return buy(state, 'collarSuit');
    if (suit.where !== 'worn') return { actionId: 'outfit:change', ctx: { placeId: 'kessendine', uid: suit.uid } };
    const o = find(state, 'annex:apply');
    if (o) return act(o);
  }
  return null;
}

export function clerkPath(state, mem = {}) {
  if (isClerkJob(state.job.id)) return clerkWorker(state, mem);
  return frugalCore(state, mem, { errands: clerkErrands, bedHour: 21.75 });
}

/** Once hired: up early for the Kessendine commute, a permit each day, the suit washed most evenings. */
function clerkWorker(state, mem) {
  const day = dayOf(state.t);
  const h = hour(state);
  const s = scheduleFor(state, day);
  const suit = state.garments.find((g) => g.id === 'collarSuit' && g.where !== 'hold');
  if (s && state.job.lastShiftDay < day && state.t > s.startH - 1.6 && state.t < s.startH + 1) {
    if (!at(state, 'kessGate') && !at(state, 'kessendine')) {
      if (suit && suit.where === 'carried' && !(suit.wetUntilH > state.t)) return { actionId: 'outfit:change', ctx: { placeId: state.location.placeId, uid: suit.uid } };
      return goTo(state, 'kessGate');
    }
    if (at(state, 'kessGate')) {
      if (state.permits.kessendineDay !== day) return act(find(state, 'permit:kessendine'));
      return { actionId: 'travel', ctx: { placeId: 'kessGate', exitId: 'toConcourse' } };
    }
    if (suit && suit.where !== 'worn') return { actionId: 'outfit:change', ctx: { placeId: 'kessendine', uid: suit.uid } };
    return act(find(state, 'work:clockIn'));
  }
  // The suit to the wash-hall most evenings.
  const wornNow = state.garments.find((g) => g.where === 'worn');
  if (wornNow?.id === 'collarSuit' && wornNow.clean < 88 && h >= 14 && h < 20 && mem.washDay !== day) {
    if (!at(state, 'tallowRow')) return goTo(state, 'tallowRow');
    mem.washDay = day;
    return act(find(state, 'wash:hall'));
  }
  // Early to bed, up at 03:40.
  if (h >= 20 || h < 3.5) {
    const myHome = home(state);
    if (myHome && !at(state, myHome)) return goTo(state, myHome);
    if (myHome) {
      const rent = rentRoutine(state);
      if (rent) return rent;
      return { actionId: 'sleep', ctx: { placeId: myHome, hotspotId: 'bunk', until: 3.65 } };
    }
  }
  return frugalCore(state, mem, { bedHour: 20 });
}

export const POLICIES = { frugal, careless, clerkPath };

// --- The harness --------------------------------------------------------------------------------

/** Pick a card choice: the last one, which is usually the cautious refusal. */
function pickChoice(state) {
  const def = cardDef(state.pendingCard?.cardId);
  const n = def?.choices?.length ?? 1;
  return Math.max(0, n - 1);
}

/**
 * Run a policy from a fresh life (or `state`) until game day `days` ends. Uses only perform / advance / chooseCard.
 * Returns { state, report: { evicted, collapses, illnesses, conditions, endedAt, credits, certificateDay, minCredits } }.
 */
export function runBot(policyName, { seed = 1, days = 12, state = null, maxIterations = 200000 } = {}) {
  const policy = typeof policyName === 'function' ? policyName : POLICIES[policyName];
  const s = state ?? createState({ seed });
  const mem = {};
  const endT = days * 24;
  const report = { evicted: false, lockedOut: false, collapses: 0, illnesses: 0, conditions: {}, endedAt: null, certificateDay: null, minCredits: s.credits, shifts: 0, missed: 0, actions: {} };
  const watch = (events) => {
    for (const e of events ?? []) {
      if (e.type === 'condition' && e.phase === 'onset') {
        report.illnesses++;
        report.conditions[e.id] = (report.conditions[e.id] ?? 0) + 1;
      }
      if (e.type === 'collapse') report.collapses++;
      if (e.type === 'housing' && e.status === 'evicted') report.evicted = true;
      if (e.type === 'housing' && e.status === 'lockedOut') report.lockedOut = true;
      if (e.type === 'shift' && e.phase === 'end') report.shifts++;
      if (e.type === 'shift' && e.phase === 'missed') report.missed++;
      if (e.type === 'ending' && report.endedAt == null) report.endedAt = s.t;
    }
  };
  let streak = 0;
  for (let i = 0; i < maxIterations && s.t < endT && !s.ended; i++) {
    if (s.pendingCard) {
      const r = chooseCard(s, pickChoice(s));
      watch(r?.events);
      if (s.pendingCard && !r?.ok) s.pendingCard = null; // never wedge the bot on a broken card
      continue;
    }
    if (s.busy) {
      const step = Math.max(0.01, Math.min(0.5, s.busy.untilH - s.t + 1e-6));
      watch(advance(s, step, { activity: s.busy.activity }));
      continue;
    }
    let choice = null;
    try {
      choice = streak < 12 ? policy(s, mem) : null;
    } catch (error) {
      choice = null;
    }
    if (choice && !choice.wait && choice.actionId) {
      const r = perform(s, choice.actionId, choice.ctx ?? {});
      watch(r.events);
      report.actions[choice.actionId] = (report.actions[choice.actionId] ?? 0) + (r.ok ? 1 : 0);
      if (r.ok && !s.busy) streak++;
      if (r.ok) {
        if (!s.busy) continue;
        streak = 0;
        continue;
      }
    }
    streak = 0;
    watch(advance(s, choice?.wait ? 1 / 12 : 0.25, { activity: 'idle' }));
    report.minCredits = Math.min(report.minCredits, s.credits);
    if (s.job.certificate && report.certificateDay == null) report.certificateDay = dayOf(s.t);
  }
  if (s.job.certificate && report.certificateDay == null) report.certificateDay = dayOf(s.t);
  report.credits = s.credits;
  report.collapses = Math.max(report.collapses, s.body.collapses?.length ?? 0);
  if (s.housing.status === 'evicted') report.evicted = true;
  report.ended = s.ended;
  return { state: s, report };
}

/** ecu.autoplay: run a policy on an existing state for `days` more days. Returns the report. */
export function autoplay(state, policyName, days = 6) {
  const until = Math.floor(state.t / 24) + days;
  return runBot(policyName, { state, days: until }).report;
}
