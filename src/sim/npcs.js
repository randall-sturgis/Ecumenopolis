// Owner: P3. Named people (§8.2): who is where, what they say, regard, and the favours and small dramas
// that come with knowing them (Odile's loans, Hollis's sign, Corvel's stories and illness, Wick's rumours,
// Tobin covering a late start, Brannoch's warnings, your sister's letters).
import { NPCS } from '../data/npcs.js';
import { isClerkJob } from '../data/jobs.js';
import { PLACES } from '../data/places.js';
import { EVENTS } from '../data/events.js';
import { CORVEL_STORIES, CORVEL_VENT, GENERIC, WICK_NOTHING } from '../data/text.js';
import { NPCS as N, JOBS as J, CARDS as C, CLOTHING, NEEDS, TIME } from '../config.js';
import { clamp } from '../core/math.js';
import { chance, randInt } from '../core/rng.js';
import { dayOf, hourOf, localHour, localWeekday, weekdayIndex, sixdayOf } from './clock.js';
import { earn, totalDebt, toTenths } from './economy.js';
import { presentable } from './clothing.js';
import { dealCard, queueCard, logEvent, coughing } from './cards.js';

export const defaults = {
  world: {
    letterDueDay: null, // next day your sister's letter may arrive
    letterIndex: 0,
  },
};

function inSpan(h, from, to) {
  return from <= to ? h >= from && h < to : h >= from || h < to;
}

/** Named people present at a place at time t: [{ npcId, spot }]. Schedules are in the place's local hours. */
export function npcsAt(placeId, t) {
  const place = PLACES[placeId];
  if (!place) return [];
  const hour = localHour(t, place.lightSchedule);
  const weekday = localWeekday(t, place.lightSchedule);
  const present = [];
  for (const npc of Object.values(NPCS)) {
    const slot = npc.schedule.find((s) => s.placeId === placeId && (s.days === 'all' || s.days.includes(weekday)) && inSpan(hour, s.from, s.to));
    if (slot) present.push({ npcId: npc.id, spot: slot.spot });
  }
  return present;
}

/** Is someone away from their schedule because of what has happened (Corvel's illness)? */
export function isAway(state, npcId) {
  if (npcId === 'corvel') return state.world.active?.some((e) => e.id === 'corvelIll') ?? false;
  return false;
}

/** npcsAt, minus anyone the state says is away. Prefer this where a state is at hand. */
export function npcsPresent(state, placeId, t = state.t) {
  return npcsAt(placeId, t).filter((p) => !isAway(state, p.npcId));
}

export function isPresent(state, npcId, placeId = state.location.placeId) {
  return npcsPresent(state, placeId).some((p) => p.npcId === npcId);
}

function record(state, npcId) {
  if (!state.npcs[npcId]) state.npcs[npcId] = { regard: NPCS[npcId]?.regardStart ?? N.regardStart, lastTalkDay: null, flags: {} };
  state.npcs[npcId].flags ??= {};
  return state.npcs[npcId];
}

export function regard(state, npcId) {
  return state.npcs[npcId]?.regard ?? 0;
}

/** Move regard by delta (0..100). Returns the new value. */
export function changeRegard(state, npcId, delta) {
  const rec = record(state, npcId);
  rec.regard = clamp(rec.regard + delta, 0, 100);
  return rec.regard;
}

/** A plain-words band for a regard value (journal). */
export function regardBand(value) {
  if (value >= 80) return 'a friend for life';
  if (value >= 60) return 'a friend';
  if (value >= 40) return 'friendly';
  if (value >= 25) return 'knows your face';
  if (value >= 10) return 'a stranger';
  return 'cool toward you';
}

// --- Lines ---------------------------------------------------------------------------------------

/** Small stable hash for choosing lines without spending the sim's randomness. */
function hash(...parts) {
  let h = 2166136261;
  for (const ch of parts.join('|')) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Upcoming scheduled events: [{ id, fromH }] (see sim/events.js). */
function upcoming(state) {
  return state.world.upcoming ?? [];
}

const active = (state, id) => state.world.active?.some((e) => e.id === id) ?? false;

// Situation tests for state-aware lines (keys used in data/npcs.js lines.situations).
const SITUATIONS = {
  ill: (s) => s.body.conditions.some((c) => c.id !== 'exhaustion'),
  cough: (s) => coughing(s),
  ragged: (s) => presentable(s) < CLOTHING.thresholds.stall,
  arrears: (s) => ['arrears', 'notice'].includes(s.housing.status),
  homeless: (s) => ['lockedOut', 'evicted'].includes(s.housing.status) || !s.housing.home,
  unemployed: (s) => !s.job.id,
  clerk: (s) => isClerkJob(s.job.id),
  duct: (s) => s.job.id === 'ductCrew',
  lantern: (s) => s.housing.home === 'lanternCell',
  hungry: (s) => s.needs.food < NEEDS.food.perfBelow,
  tired: (s) => s.needs.sleep < NEEDS.sleep.slowBelow,
  debt: (s) => Boolean(s.debts.lender?.amount),
  rich: (s) => s.credits >= toTenths(150),
  restday: (s) => weekdayIndex(s.t) === TIME.restday,
  skySeen: (s) => Boolean(s.goals.seeTheSky?.done),
  yeastSoon: (s) => regard(s, 'brannoch') >= N.thresholds[1] && upcoming(s).some((e) => e.id === 'yeastShock'),
  yeastShock: (s) => active(s, 'yeastShock'),
  waterCut: (s) => active(s, 'waterCut'),
  outbreak: (s) => active(s, 'coughOutbreak'),
  nameDay: (s) => active(s, 'nameDay'),
  census: (s) => active(s, 'census'),
  morning: (s) => inSpan(hourOf(s.t), 5, 10),
  evening: (s) => inSpan(hourOf(s.t), 17, 22),
  late: (s) => inSpan(hourOf(s.t), 21, 24),
};

/** One state-aware line for `npcId`, chosen stably for the day (talking twice may give a second line). */
export function lineFor(state, npcId) {
  const npc = NPCS[npcId];
  if (!npc) return '';
  const r = regard(state, npcId);
  const day = dayOf(state.t);
  const talks = state.npcs[npcId]?.flags?.talks ?? 0;
  const h = hash(npcId, day, talks, state.seed);
  // Situations first (they win three times in four when they apply).
  const situational = [];
  for (const [key, lines] of Object.entries(npc.lines.situations ?? {})) {
    if (SITUATIONS[key]?.(state)) situational.push(...lines);
  }
  if (situational.length && h % 4 !== 0) return situational[(h >>> 3) % situational.length];
  const L = npc.lines;
  let pool = [...(L.default ?? [])];
  if (r >= N.thresholds[1]) pool.push(...(L.warm ?? []), ...(L.close ?? []), ...(L.close ?? []));
  else if (r >= N.thresholds[0]) pool.push(...(L.warm ?? []), ...(L.warm ?? []));
  else pool.push(...(L.low ?? []));
  if (!pool.length) pool = GENERIC.talk;
  return pool[(h >>> 5) % pool.length];
}

/** "Odile: "…"" for speech, the line as it is for narration. */
export function sayLine(state, npcId, line) {
  const npc = NPCS[npcId];
  const text = line.replaceAll('{first}', state.name.split(' ')[0]);
  return text.startsWith('"') ? `${npc?.short ?? npc?.name ?? npcId}: ${text}` : text;
}

/** "usually here …" for someone who is not. */
export function awayText(state, npcId) {
  const npc = NPCS[npcId];
  if (!npc) return 'Nobody is here.';
  if (isAway(state, npcId)) return `${npc.short}'s stool is empty. A cup sits on it, upside down.`;
  return `${npc.short} is not here. Usually ${npc.when}.`;
}

// --- Talk options --------------------------------------------------------------------------------

const sixdayNow = (state) => sixdayOf(state.t);

/** Corvel's next untold story, or null. */
// Told stories are kept on Corvel's record as { id, title, text, t } (the journal shows them as they are).
const storyId = (entry) => (typeof entry === 'string' ? entry : entry?.id);

export function nextStory(state) {
  const told = (record(state, 'corvel').flags.stories ?? []).map(storyId);
  return CORVEL_STORIES.find((s) => !told.includes(s.id)) ?? null;
}

/** Stories Corvel has told you, for the journal: [{ id, title, text }]. */
export function corvelStories(state) {
  const told = state.npcs.corvel?.flags?.stories ?? [];
  const first = state.name.split(' ')[0];
  return told.map((entry) => (typeof entry === 'string' ? CORVEL_STORIES.find((s) => s.id === entry) : entry)).filter(Boolean)
    .map((s) => ({ id: s.id, title: s.title, text: s.text.replaceAll('{first}', first), t: s.t ?? null }));
}

/** People you know, for the journal: [{ id, name, role, regard, band, where }]. Strangers you never spoke to are left out. */
export function peopleKnown(state) {
  return Object.values(NPCS)
    .filter((npc) => (state.npcs[npc.id]?.flags?.talks ?? 0) > 0 || (state.npcs[npc.id]?.regard ?? 0) !== (npc.regardStart ?? N.regardStart))
    .map((npc) => {
      const r = regard(state, npc.id);
      return { id: npc.id, name: npc.name, role: npc.role, regard: Math.round(r), band: regardBand(r), where: npc.when, minor: Boolean(npc.minor) };
    })
    .sort((a, b) => b.regard - a.regard);
}

/** Wick's rumour about tomorrow (the first scheduled event or posting), as he would put it. */
export function rumour(state) {
  const soon = [...upcoming(state)].filter((e) => e.fromH - state.t < 48).sort((a, b) => a.fromH - b.fromH)[0];
  if (soon && EVENTS[soon.id]?.rumour) return `"${EVENTS[soon.id].rumour.charAt(0).toUpperCase()}${EVENTS[soon.id].rumour.slice(1)}." He pockets the coin.`;
  return WICK_NOTHING[hash(state.t, 'wick') % WICK_NOTHING.length];
}

/**
 * What talking to someone offers: { line, options: [{ opt, label, costCr, minutes, enabled, reason? }] }.
 * The first option is always plain talk ('chat'); 1–2 more appear with regard and circumstance.
 */
export function talkOptions(state, npcId) {
  const npc = NPCS[npcId];
  if (!npc) return { line: '', options: [] };
  const r = regard(state, npcId);
  const rec = state.npcs[npcId] ?? { flags: {} };
  const day = dayOf(state.t);
  const line = sayLine(state, npcId, lineFor(state, npcId));
  const options = [{ opt: 'chat', label: `Talk to ${npc.short.replace(/^The /, 'the ')}`, costCr: 0, minutes: 0, enabled: true }]; // 'the inspector' mid-sentence
  const add = (o) => options.push({ costCr: 0, minutes: 0, enabled: true, ...o });
  switch (npcId) {
    case 'odile': {
      const ok = r >= CLOTHING.odile.regard;
      add({ opt: 'mend', label: 'Ask Odile to mend what you are wearing', costCr: CLOTHING.odile.costCr, minutes: 15,
        enabled: ok, reason: ok ? undefined : 'She does not know you well enough yet.' });
      break;
    }
    case 'corvel': {
      const story = nextStory(state);
      add({ opt: 'sit', label: story ? 'Sit with Corvel a while' : 'Sit with Corvel (he is repeating himself now, happily)', minutes: N.corvel.sitMinutes });
      break;
    }
    case 'wick':
      add({ opt: 'rumour', label: 'Buy tomorrow\'s rumour', costCr: N.wick.rumourCr });
      break;
    case 'hessa':
      if (r >= N.thresholds[0]) {
        const given = rec.flags?.pouchDay === day;
        add({ opt: 'pouch', label: 'Accept a pouch of bruised greens', enabled: !given, reason: given ? 'She already gave you one today.' : undefined });
      }
      break;
    case 'hollis':
      if (weekdayIndex(state.t) === TIME.restday && hourOf(state.t) < 12) {
        const done = rec.flags?.signSixday === sixdayNow(state);
        add({ opt: 'sign', label: 'Hold the ladder for him', minutes: 20, enabled: !done, reason: done ? 'The sign is already shining.' : undefined });
      }
      break;
    case 'pell':
      if (r >= N.thresholds[0]) add({ opt: 'tip', label: 'Ask what the Exchange is posting' });
      break;
    case 'imbry':
      add({ opt: 'exam', label: 'Ask about the clerical exam' });
      break;
    case 'tobin':
      if (r >= N.thresholds[0]) add({ opt: 'tip', label: 'Ask Tobin what he has heard' });
      break;
    case 'gadd':
      if (r >= N.thresholds[0]) add({ opt: 'swing', label: 'Ask about the Swing shift' });
      break;
    default:
      break;
  }
  return { line, options };
}

/** Plain talk: the line, +3 regard once a day, and a person spoken to. Returns { text, events }. */
export function chat(state, npcId) {
  const rec = record(state, npcId);
  const day = dayOf(state.t);
  const text = sayLine(state, npcId, lineFor(state, npcId));
  rec.flags.talks = (rec.flags.talks ?? 0) + 1;
  if (rec.lastTalkDay !== day) {
    rec.lastTalkDay = day;
    changeRegard(state, npcId, N.talkGain);
    state.stats.spokenTo = (state.stats.spokenTo ?? 0) + 1;
  }
  return { text, events: [] };
}

/** The exam advice Imbry gives, with your actual odds. */
export function examAdvice(state) {
  const E = J.clerk.exam;
  const p = Math.min(E.maxPass, E.basePass + E.perStudy * (state.job.studies ?? 0));
  const classes = state.job.classes ?? 0;
  if (state.job.certificate) return 'Examiner Imbry: "You have the certificate. Frame it, if you have a wall. Then go to the Annex early and stand up straight."';
  if (classes < J.clerk.classes) return `Examiner Imbry: "Three classes first. You have ${classes === 0 ? 'none yet' : classes === 1 ? 'one' : 'two'}. Duoday, Quartday or Restday, eighteen hundred. Then the exam, Restday at ten."`;
  return `Examiner Imbry: "Restday at ten, five credits, a clean collar and a rested head. On present form I would put you at ${Math.round(p * 100)} in a hundred. Each hour of study at your terminal is worth ten more, to ninety. Nobody gets a hundred. I did not."`;
}

/** A posting tip (Pell at 40, Tobin at 40): the next jobOpening, or what is on the board. */
export function postingTip(state, who = 'pell') {
  const soon = upcoming(state).find((e) => e.id === 'jobOpening');
  const live = active(state, 'jobOpening');
  const job = state.flags.openingJob === 'clerk' ? 'the Annex' : state.flags.openingJob === 'ductCrew' ? 'the duct crew' : null;
  if (who === 'tobin') {
    if (soon) return 'Tobin: "Exchange is putting postings up in a day or so. My cousin cleans the board. Duct crew or the Annex, she thinks. You didn\'t hear it from me. You did, but."';
    if (live) return `Tobin: "There's a posting up at the Exchange${job ? ` for ${job}` : ''}. Go early. I won't; I like sleep. But you should."`;
    return 'Tobin: "Nothing new. Duct crew posts every couple of sixdays, the Annex maybe once a season. Dask likes people who drink water. Imbry likes people who spell."';
  }
  if (soon) return `Pell: "Postings go up at the Exchange ${dayOf(soon.fromH) === dayOf(state.t) + 1 ? 'tomorrow' : 'in a day or two'}. Duct crew or the Annex, I hear. Go early. Wear something without a stain."`;
  if (live) return `Pell: "There's a posting up at the Exchange now${job ? `, ${job}` : ''}. Go and read it before the board fills up with faces."`;
  return 'Pell: "Nothing new at the Exchange. Ask me again in a day or two. Ask me with a bowl in front of you; I talk better over broth."';
}

/** Gadd on the Swing shift (regard 40). */
export function swingTalk(state) {
  if (state.job.id === 'ductCrew') return 'Gadd: "You went to the sump. Dask says you drink your water. That\'s the whole of a reference, down there."';
  return 'Gadd: "Swing on the duct crew pays fifty-six and takes it back in sweat. They post at the Exchange when someone leaves, which is often. Get a coverall first; Dask won\'t look at you without one. I\'ll not stand in your way. I\'ll miss your numbers."';
}

// --- The rhythm of the Row (called from goals.evaluate every substep) ------------------------------

const freeRoam = (state) => !state.busy && !state.pendingCard;

/** Has hour `h` (Ostrevane) just been crossed between prevT and t? */
function crossed(prevT, t, h) {
  if (t <= prevT) return false;
  const k = Math.floor((prevT - h) / 24) + 1;
  return h + 24 * k <= t;
}

/**
 * Odile's loans, Hollis's sign, Corvel's illness and vent fix, Brannoch's warning and your sister's
 * letters. `prevT` is the time at the previous substep. Returns SimEvent[].
 */
export function stepNpcs(state, prevT) {
  const events = [];
  const t = state.t;
  const day = dayOf(t);
  const placeId = state.location.placeId;
  const free = freeRoam(state);

  // Noisy-night flags from a moment card last until the next morning.
  if (state.flags.noisyNight && crossed(prevT, t, 8)) state.flags.noisyNight = false;

  // Odile: asks to borrow two credits about once a sixday, when you pass her door and she knows you a little.
  const odile = record(state, 'odile');
  if (free && placeId === 'hive' && isPresent(state, 'odile') && !state.flags.odileOwes && odile.regard >= 25 &&
      odile.flags.askSixday !== sixdayOf(t) && odile.flags.askCheckedDay !== day) {
    odile.flags.askCheckedDay = day;
    if (chance(state, 0.35)) {
      odile.flags.askSixday = sixdayOf(t);
      events.push(...dealCard(state, 'odileBorrow', 'npc'));
    }
  }
  // She repays seven times in ten, two or three days later.
  if (state.flags.odileOwes && crossed(prevT, t, 18)) {
    odile.flags.owedDays = (odile.flags.owedDays ?? 0) + 1;
    if (odile.flags.owedDays >= 2) {
      state.flags.odileOwes = false;
      odile.flags.owedDays = 0;
      if (chance(state, N.odile.repayChance)) {
        const got = earn(state, N.odile.borrowCr, 'Odile repays');
        if (got) events.push({ type: 'money', delta: got, reason: 'Odile repays' });
        // Under the door of the cell next to hers; if you no longer live there, she finds you instead.
        const door = state.housing.home === 'cell' && ['housed', 'arrears', 'notice'].includes(state.housing.status);
        events.push(logEvent(state, door
          ? 'Two credits in a twist of paper, pushed under your door. On the paper, in Odile\'s neat hand: "As promised. More or less."'
          : 'Odile finds you on the well stair and presses two credits in a twist of paper into your hand. "As promised," she says. "More or less."', 'good'));
      } else {
        changeRegard(state, 'odile', 2);
        events.push(logEvent(state, 'Odile does not mention the two credits. Neither do you. She mends a button on your sleeve without being asked, which is perhaps the same thing.', 'thought'));
      }
    }
  }

  // Hollis polishes the population sign on Restday mornings (help him for +10).
  const hollis = record(state, 'hollis');
  if (free && placeId === 'hive' && weekdayIndex(t) === TIME.restday && hourOf(t) >= 8 && hourOf(t) < 12 &&
      isPresent(state, 'hollis') && hollis.flags.signSixday !== sixdayOf(t)) {
    hollis.flags.signSixday = sixdayOf(t);
    // The sixday's comings and goings, which (on Hive 12's sign) always come out level.
    const births = randInt(state, 2, 5);
    const arrivals = randInt(state, 0, 3);
    const deaths = randInt(state, 1, Math.min(3, births + arrivals));
    const departures = births + arrivals - deaths;
    events.push(...dealCard(state, `hollisSign:${births}:${arrivals}:${deaths}:${departures}`, 'npc'));
  }

  // Brannoch warns you a day early that yeast is going up (regard ≥ 60), the first time you pass.
  const brannoch = record(state, 'brannoch');
  if (free && placeId === 'tallowRow' && brannoch.regard >= N.thresholds[1] && isPresent(state, 'brannoch') &&
      upcoming(state).some((e) => e.id === 'yeastShock') && brannoch.flags.warnedDay !== day) {
    brannoch.flags.warnedDay = day;
    events.push(logEvent(state, 'Brannoch calls across the counter as you pass: "Stock up today. Yeast goes up a third tomorrow. Don\'t ask how I know."', 'warn'));
  }

  // Corvel: the illness (an event) and his return; his vent fix at regard 50.
  const corvel = record(state, 'corvel');
  if (free && placeId === 'tallowRow' && isAway(state, 'corvel') && !corvel.flags.sickCardShown && corvel.regard >= 25) {
    corvel.flags.sickCardShown = true;
    events.push(...dealCard(state, 'corvelSick', 'npc'));
  }
  if (corvel.flags.sickCardShown && !isAway(state, 'corvel') && !corvel.flags.backCardShown && free && placeId === 'tallowRow' && isPresent(state, 'corvel')) {
    corvel.flags.backCardShown = true;
    events.push(...dealCard(state, state.flags.corvelVisited ? 'corvelBackVisited' : 'corvelBack', 'npc'));
  }
  // He comes by of an evening while you are home in the hive cell, and only when he is up and about.
  const inCell = state.housing.home === 'cell' && placeId === 'cell' && ['housed', 'arrears', 'notice'].includes(state.housing.status);
  if (corvel.regard >= N.corvel.ventRegard && !state.flags.ventFixed && inCell && !isAway(state, 'corvel') &&
      hourOf(t) >= 19 && hourOf(t) < 23) {
    state.flags.ventFixed = true;
    events.push(logEvent(state, CORVEL_VENT, 'good'));
  }

  // (Tobin covering a late start at regard 40 lives in P2's work.js clock-in.)

  // Your sister writes from Brackwater every two or three sixdays, once you are known to be managing.
  if (state.world.letterDueDay == null) state.world.letterDueDay = 8 + randInt(state, 0, 4);
  if (free && day >= state.world.letterDueDay && (placeId === state.housing.home || placeId === 'cell') &&
      (state.credits >= toTenths(C.sisterLetter.managingCr) || isClerkJob(state.job.id) || state.housing.home === 'lanternCell')) {
    const ids = ['sisterLetter1', 'sisterLetter2', 'sisterLetter3'];
    let id = ids[state.world.letterIndex % ids.length];
    if (id === 'sisterLetter3' && !isClerkJob(state.job.id)) id = 'sisterLetter3Managing'; // the desk is a clerk's
    state.world.letterIndex += 1;
    const [a, b] = C.sisterLetter.everySixdays;
    state.world.letterDueDay = day + randInt(state, a * 6, b * 6);
    events.push(...dealCard(state, id, 'npc'));
  }
  return events;
}

/** Queue Corvel's story card after sitting with him. */
export function tellStory(state) {
  const story = nextStory(state);
  const corvel = record(state, 'corvel');
  if (!story) return null;
  const first = state.name.split(' ')[0];
  corvel.flags.stories = [...(corvel.flags.stories ?? []), { id: story.id, title: story.title, text: `${story.title}. ${story.text.replaceAll('{first}', first)}`, t: state.t }];
  queueCard(state, `story:${story.id}:${state.name.split(' ')[0]}`, 'npc');
  return story;
}

export { NPCS };
