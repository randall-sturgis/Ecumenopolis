// Owner: P3. Things on my mind (§9.1): opening hints, the ambitions and their progress, the quiet card when
// one is achieved, the sixday card, the end-of-day line, and the two endings with their warnings (§9.3).
// evaluate() runs every substep (after needs, work and housing), so it is also where P3's per-substep
// world runs: events between midnights (sim/events.js), the people of the Row (sim/npcs.js) and the queue of
// cards waiting for a free moment (sim/cards.js).
import { HINTS, ARC_TEXT, DAY_LINE, WARNINGS } from '../data/text.js';
import { GOALS, HEALTH, TIME } from '../config.js';
import { NPCS } from '../data/npcs.js';
import { isClerkJob } from '../data/jobs.js';
import { cr, big } from '../core/format.js';
import { dayOf, sixdayOf, nextAt } from './clock.js';
import { totalDebt, toTenths } from './economy.js';
import { queueCard, stepCards, logEvent, FREE_ROAM_MAX_STEP } from './cards.js';
import { stepEvents } from './events.js';
import { dailyNews } from './news.js';
import { stepNpcs } from './npcs.js';

export const defaults = {
  world: {
    goalsT: null, // time of the previous evaluate()
    rentStreak: 0,
    hadDebt: false,
    airStreak: 0,
    airDayOk: true,
    collarSteps: [],
    condWatch: {}, // conditionId → sinceH, while you have it
    sixdayStart: { earned: 0, spent: 0, shifts: 0, passed: 0, spoken: 0, nights: 0 },
    dayLine: { passed: 0, spoken: 0, day: 0 },
    outshipDays: 0,
    seenCollapses: 0,
    prevHospital: 0,
    warned: {},
  },
};

// Arc: { id, title, steps, hidden? }. Progress lives in state.goals[id] = { progress, done, doneAt }.
export const ARCS = [
  { id: 'keepTheDoor', steps: GOALS.keepTheDoorStreak },
  { id: 'clearTheBooks', steps: 1 },
  { id: 'breatheEasier', steps: GOALS.breatheEasier.days },
  { id: 'theCollar', steps: 6 },
  { id: 'upNineLevels', steps: 1 },
  { id: 'seeTheSky', steps: 1 },
  { id: 'knownOnTheRow', steps: GOALS.knownOnTheRow.people },
  { id: 'weatherAFever', steps: 1 },
  { id: 'somethingPutBy', steps: 1 },
  { id: 'upperside', steps: 2, hidden: true },
].map((arc) => ({ ...arc, title: ARC_TEXT[arc.id].title, desc: ARC_TEXT[arc.id].desc, stepLabels: ARC_TEXT[arc.id].steps }));

/** Opening hints shown on days 1–6; each drops away once it has done its job. */
export function hints(state) {
  if (state.t >= GOALS.hintDays * 24) return [];
  const out = [];
  const [water, mask, clock, rent] = HINTS;
  if (state.needs.water < 70 && dayOf(state.t) <= 2) out.push(water);
  const m = state.inventory.mask;
  if (m.owned && m.cartridgeHours < 4 && !(state.inventory.items.cartridge > 0)) out.push(mask);
  if (state.job.id && (state.stats.shifts ?? 0) === 0) out.push(clock);
  if (state.housing.home && state.housing.paidUntilH <= nextAt(state.t, 12, TIME.restday)) out.push(rent);
  return out;
}

/** Arcs with their state, for the journal: [{ id, title, desc, steps, stepLabels, progress, done, doneAt, stepsDone? }]. */
export function arcList(state) {
  return ARCS.filter((a) => !a.hidden || state.goals[a.id]?.revealed || state.goals[a.id]?.progress > 0).map((a) => ({
    ...a,
    progress: state.goals[a.id]?.progress ?? 0,
    done: Boolean(state.goals[a.id]?.done),
    doneAt: state.goals[a.id]?.doneAt ?? null,
    stepsDone: a.id === 'theCollar' ? [...(state.world.collarSteps ?? [])] : undefined,
  }));
}

function crossed(prevT, t, hour, weekday) {
  if (prevT == null || t <= prevT) return false;
  return nextAt(prevT, hour, weekday) <= t + 1e-9;
}

function goalRec(state, id) {
  state.goals[id] ??= { progress: 0, done: false, doneAt: null };
  return state.goals[id];
}

/** Set an arc's progress; on reaching its steps, mark it done and queue its card. Returns SimEvent[]. */
function setProgress(state, id, value) {
  const arc = ARCS.find((a) => a.id === id);
  const g = goalRec(state, id);
  if (g.done) return [];
  const progress = Math.max(0, Math.min(arc.steps, value));
  if (progress === g.progress) return [];
  g.progress = progress;
  if (progress >= arc.steps) {
    g.done = true;
    g.doneAt = state.t;
    queueCard(state, `goal:${id}`, 'goal');
    return [{ type: 'goal', id, done: true }, logEvent(state, `Done: ${arc.title}.`, 'good')];
  }
  return [{ type: 'goal', id, done: false }];
}

const NOT_HOUSED = ['lockedOut', 'evicted'];

function collarSteps(state) {
  const done = new Set(state.world.collarSteps ?? []);
  const j = state.job;
  if ((j.classes ?? 0) >= 3) done.add(0);
  if (j.certificate) done.add(1);
  if (state.garments.some((g) => g.id === 'collarSuit')) done.add(2);
  if (j.letter) done.add(3);
  if (isClerkJob(j.id) || j.pass) done.add(4);
  if (isClerkJob(j.id) && j.shift) done.add(5);
  state.world.collarSteps = [...done].sort();
  return done.size;
}

/** Update every arc. Returns SimEvent[]. */
function evaluateArcs(state, prevT) {
  const events = [];
  const t = state.t;
  const w = state.world;
  const debt = totalDebt(state);
  if (debt > 0) w.hadDebt = true;

  // 1. Keep the Door: rent paid past each Restday noon, four running.
  if (crossed(prevT, t, 12, TIME.restday) && state.housing.home) {
    const dueAt = nextAt(prevT, 12, TIME.restday);
    w.rentStreak = state.housing.status === 'housed' && state.housing.paidUntilH > dueAt ? (w.rentStreak ?? 0) + 1 : 0;
    state.stats.rentStreak = w.rentStreak;
    events.push(...setProgress(state, 'keepTheDoor', w.rentStreak));
  }

  // 2. Clear the Books: no debt at the end of a sixday (once you have owed something).
  if (crossed(prevT, t, 0, 0) && w.hadDebt && debt === 0) events.push(...setProgress(state, 'clearTheBooks', 1));

  // 3. Breathe Easier: own a mask and keep breath ≥ 50 for three whole days.
  if (state.needs.air < GOALS.breatheEasier.air || !state.inventory.mask.owned) w.airDayOk = false;
  if (crossed(prevT, t, 0)) {
    w.airStreak = w.airDayOk ? (w.airStreak ?? 0) + 1 : 0;
    w.airDayOk = state.inventory.mask.owned && state.needs.air >= GOALS.breatheEasier.air;
    events.push(...setProgress(state, 'breatheEasier', w.airStreak));
  }

  // 4. The Collar: classes, certificate, suit, letter, interview, first shift.
  events.push(...setProgress(state, 'theCollar', Math.max(goalRec(state, 'theCollar').progress, collarSteps(state))));

  // 5. Up Nine Levels.
  if (state.housing.home === 'lanternCell') events.push(...setProgress(state, 'upNineLevels', 1));

  // 6. See the Sky.
  if (state.location.placeId === 'overlook' || state.location.placeId === 'upperside') events.push(...setProgress(state, 'seeTheSky', 1));

  // 7. Known on the Row: regard ≥ 60 with three people.
  const friends = Object.values(NPCS).filter((npc) => !npc.minor && (state.npcs[npc.id]?.regard ?? 0) >= GOALS.knownOnTheRow.regard).length;
  events.push(...setProgress(state, 'knownOnTheRow', Math.max(goalRec(state, 'knownOnTheRow').progress, friends)));

  // 8. Weather a Fever: an illness that ends without a collapse since it began.
  const watch = w.condWatch ?? {};
  const now = new Set();
  for (const c of state.body.conditions) {
    if (c.id === 'exhaustion') continue;
    now.add(c.id);
    if (watch[c.id] == null) watch[c.id] = c.sinceH ?? t;
  }
  for (const [id, since] of Object.entries(watch)) {
    if (now.has(id)) continue;
    delete watch[id];
    const collapsed = (state.body.collapses ?? []).some((ct) => ct >= since);
    if (!collapsed) events.push(...setProgress(state, 'weatherAFever', 1));
  }
  w.condWatch = watch;

  // 9. Something Put By.
  if (state.credits >= toTenths(GOALS.somethingPutBy)) events.push(...setProgress(state, 'somethingPutBy', 1));

  // 10. Upperside (revealed at 200 cr).
  const up = goalRec(state, 'upperside');
  if (!up.revealed && state.credits >= toTenths(GOALS.uppersideRevealCr)) {
    up.revealed = true;
    events.push({ type: 'goal', id: 'upperside', done: false });
    events.push(logEvent(state, 'Two hundred credits. For the first time you let yourself think about the hatch at the Overlook.', 'thought'));
  }
  let upStep = up.progress;
  if (state.permits.upperside && state.permits.sponsor) upStep = Math.max(upStep, 1);
  if (state.location.placeId === 'upperside' || state.known.places.upperside) upStep = 2;
  if (upStep !== up.progress) {
    up.revealed = true;
    events.push(...setProgress(state, 'upperside', upStep));
  }
  return events;
}

/** The sixday card's id (the generated card in data/cards.js reads its numbers from it). */
function sixdayCardId(state) {
  const s = state.stats;
  const start = state.world.sixdayStart ?? {};
  const earned = Math.round((s.earned ?? 0) - (start.earned ?? 0));
  const spent = Math.round((s.spent ?? 0) - (start.spent ?? 0));
  const nights = Math.max(0, Math.min(6, (s.nightsHome ?? 0) - (start.nights ?? 0)));
  const shifts = Math.max(0, (s.shifts ?? 0) - (start.shifts ?? 0));
  const passed = Math.round((s.peoplePassed ?? 0) - (start.passed ?? 0));
  const spoken = Math.max(0, (s.spokenTo ?? 0) - (start.spoken ?? 0));
  let closer = earned - spent >= 300 ? 'good' : earned - spent >= -100 ? 'lean' : 'hard';
  if (NOT_HOUSED.includes(state.housing.status) || !state.housing.home) closer = 'homeless';
  return ['sixday', sixdayOf(state.t), earned, spent, nights, shifts, passed, spoken, closer].join(':');
}

function snapshotSixday(state) {
  const s = state.stats;
  state.world.sixdayStart = { earned: s.earned ?? 0, spent: s.spent ?? 0, shifts: s.shifts ?? 0, passed: s.peoplePassed ?? 0, spoken: s.spokenTo ?? 0, nights: s.nightsHome ?? 0 };
}

/** The life's rhythm: sixday card, day line, nights at home, the outshipping count. Returns SimEvent[]. */
function evaluateLife(state, prevT) {
  const events = [];
  const t = state.t;
  const w = state.world;
  // The sixday card, Restday 22:00 (dealt when you are next free).
  if (crossed(prevT, t, GOALS.sixdayCard.hour, GOALS.sixdayCard.weekday)) queueCard(state, sixdayCardId(state), 'sixday');
  if (crossed(prevT, t, 0, 0)) snapshotSixday(state);

  // Nights at home: counted at 03:00 if that is where you are.
  if (crossed(prevT, t, 3) && state.housing.home && state.location.placeId === state.housing.home && !NOT_HOUSED.includes(state.housing.status)) {
    state.stats.nightsHome = (state.stats.nightsHome ?? 0) + 1;
  }

  // The end-of-day line, the first time you lie down each day (§7.4 "You passed about 3,940 people today").
  if (state.busy?.activity === 'sleep' && w.dayLine?.day !== dayOf(t)) {
    const passed = Math.max(0, Math.round(((state.stats.peoplePassed ?? 0) - (w.dayLine?.passed ?? 0)) / 10) * 10);
    const spoken = Math.max(0, (state.stats.spokenTo ?? 0) - (w.dayLine?.spoken ?? 0));
    w.dayLine = { day: dayOf(t), passed: state.stats.peoplePassed ?? 0, spoken: state.stats.spokenTo ?? 0 };
    if (passed > 0) events.push(logEvent(state, DAY_LINE.replace('{passed}', big(passed)).replace('{spoken}', String(spoken)), 'thought'));
  }

  // Outshipped: days that begin without a door and with more than 200 cr owed.
  if (crossed(prevT, t, 0)) {
    const homeless = !state.housing.home || NOT_HOUSED.includes(state.housing.status);
    w.outshipDays = homeless && totalDebt(state) > toTenths(HEALTH.endings.outshipDebtCr) ? (w.outshipDays ?? 0) + 1 : 0;
  }
  return events;
}

/** Escalating warnings as an ending approaches (for the journal and the ledger): [string]. */
export function endingWarnings(state) {
  const out = [];
  const H = HEALTH.endings;
  const collapses = state.body.collapses ?? [];
  const recent = collapses.filter((c) => c > state.t - H.deathWindowDays * 24);
  if (recent.length >= H.deathCollapses - 1) out.push(WARNINGS.secondCollapse);
  const hospital = state.debts.hospital ?? 0;
  if (hospital >= toTenths(H.deathHospitalDebtCr)) out.push(WARNINGS.hospitalDebtHigh.replace('{debt}', cr(hospital)));
  else if (hospital >= toTenths(H.deathHospitalDebtCr * 0.6)) out.push(WARNINGS.hospitalDebt.replace('{debt}', cr(hospital)));
  const days = state.world.outshipDays ?? 0;
  if (days >= 4) out.push(WARNINGS.outshipNear.replace('{days}', String(days)));
  else if (days >= 1) out.push(WARNINGS.outshipStart.replace('{debt}', cr(totalDebt(state))).replace('{days}', String(days)));
  return out;
}

/** Log each new warning once as it first appears. */
function warn(state) {
  const events = [];
  const seen = state.world.warned ?? {};
  const current = endingWarnings(state);
  for (const text of current) {
    const key = text.slice(0, 24);
    if (!seen[key]) {
      seen[key] = true;
      events.push(logEvent(state, text, 'warn'));
    }
  }
  // Forget warnings that no longer apply, so they come back if things worsen again.
  for (const key of Object.keys(seen)) if (!current.some((text) => text.slice(0, 24) === key)) delete seen[key];
  state.world.warned = seen;
  return events;
}

/** Update arc progress and run P3's per-substep world. Returns SimEvent[] ({ type: 'goal', id, done }, …). */
export function evaluate(state) {
  const prevT = state.world.goalsT ?? state.t;
  const events = [];
  if (state.ended) return events;
  events.push(...stepEvents(state, prevT));
  // A fallback, in case the day's news was not gathered at 00:00 (and the first morning's paper).
  if ((state.world.newsDay ?? 0) < dayOf(state.t)) {
    for (const item of dailyNews(state)) {
      state.news.push(item);
      events.push({ type: 'news', tier: item.tier, text: item.text });
    }
    if (state.news.length > 40) state.news.splice(0, state.news.length - 40);
  }
  events.push(...stepNpcs(state, prevT));
  events.push(...evaluateArcs(state, prevT));
  events.push(...evaluateLife(state, prevT));
  events.push(...warn(state));
  events.push(...stepCards(state));
  // The current stretch of free roam: broken by any busy action or any bulk step (cards.offer reads it).
  if (state.busy || state.t - prevT > FREE_ROAM_MAX_STEP || state.world.roamSince == null) state.world.roamSince = state.t;
  state.world.goalsT = state.t;
  state.world.lastEvalT = state.t;
  return events;
}

/** 'register' | 'outshipped' | null (§9.3). */
export function checkEnding(state) {
  const H = HEALTH.endings;
  const w = state.world;
  const collapses = state.body.collapses ?? [];
  let ending = null;
  if (collapses.length > (w.seenCollapses ?? 0)) {
    for (const at of collapses.slice(w.seenCollapses ?? 0)) {
      // A collapse while hospital debt already stood at 150 or more (before this collapse's bill) …
      const last = state.body.lastCollapse;
      const before = last && Math.abs(last.t - at) < 1e-6 && last.hospitalDebtBefore != null ? last.hospitalDebtBefore : (w.prevHospital ?? 0);
      if (before >= toTenths(H.deathHospitalDebtCr)) ending = 'register';
      // … or the third inside twelve days.
      if (collapses.filter((c) => c <= at && c > at - H.deathWindowDays * 24).length >= H.deathCollapses) ending = 'register';
    }
    w.seenCollapses = collapses.length;
  }
  w.prevHospital = state.debts.hospital ?? 0;
  if (!ending && (w.outshipDays ?? 0) >= H.outshipDays) ending = 'outshipped';
  return ending;
}

