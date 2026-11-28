// Owner: P3. Social actions (§11.1): talk (with each person's 1–3 options as menu rows), favour:*, dice,
// coin:drop, read:board, read:news, read:plaque, telescope, card:choose and upperside:enter.
import { register, ok, fail } from './registry.js';
import { NPCS } from '../../data/npcs.js';
import { PLACES } from '../../data/places.js';
import { RING_STOPS, MY_STOPS, LANDMARKS, boardLine } from '../../data/sectors.js';
import { COIN_LINES, PLAQUE, HIVE_BOARD, LANTERN_BOARD, UPPERSIDE } from '../../data/text.js';
import { ECON, NPCS as N, CLOTHING, TRAVEL, TIME } from '../../config.js';
import { big } from '../../core/format.js';
import { pick, rand } from '../../core/rng.js';
import { dayOf, weekdayIndex, sixdayOf } from '../clock.js';
import { earn } from '../economy.js';
import { worn, add } from '../inventory.js';
import { choose } from '../cards.js';
import { latest, TIER_NAMES } from '../news.js';
import {
  talkOptions, chat, changeRegard, isPresent, awayText, tellStory, rumour, examAdvice, postingTip, swingTalk, regard,
} from '../npcs.js';

const npcOf = (ctx) => ctx.arg ?? ctx.npcId;
const nameOf = (id) => NPCS[id]?.short ?? NPCS[id]?.name ?? 'them';
/** The same name mid-sentence: 'Talk to the inspector', not 'Talk to The inspector'. */
const midName = (id) => nameOf(id).replace(/^The /, 'the ');

/** The talk option `opt` for this person, or null. */
function optionOf(state, npcId, opt) {
  return talkOptions(state, npcId).options.find((o) => o.opt === (opt ?? 'chat')) ?? null;
}

/** Is the person here, now? (Their hotspot may exist while they are off shift.) */
function presence(state, ctx) {
  const npcId = npcOf(ctx);
  if (!NPCS[npcId]) return 'Nobody to talk to.';
  return isPresent(state, npcId, ctx.placeId ?? state.location.placeId) || awayText(state, npcId);
}

// --- Favours (shared by talk options and the favour:<npcId> action) ------------------------------

function doFavour(state, npcId, opt) {
  const events = [];
  switch (opt) {
    case 'mend': {
      const g = worn(state);
      if (!g) return fail('You are not wearing anything she could mend.');
      if (g.wear >= CLOTHING.odile.cap) return fail('"There is nothing wrong with that," says Odile. "Go away and wear it."');
      g.wear = Math.min(CLOTHING.odile.cap, g.wear + CLOTHING.odile.wear);
      changeRegard(state, 'odile', 1);
      return ok('Odile mends it on her step while you wait, talking the whole time about her neighbours and never once dropping a stitch. It comes back better than you gave it to her.',
        { minutes: 15, activity: 'wait', events });
    }
    case 'sit':
      return ok('You sit down on the stool beside Corvel. He settles in, pleased, and begins.', { minutes: N.corvel.sitMinutes, activity: 'sit', events });
    case 'rumour':
      changeRegard(state, 'wick', 1);
      return ok(`Wick: ${rumour(state)}`, { events });
    case 'pouch': {
      const rec = state.npcs.hessa;
      rec.flags ??= {};
      rec.flags.pouchDay = dayOf(state.t);
      add(state, 'greensPouch', 1);
      return ok('Hessa presses a pouch of greens into your hands: a little limp, a little bruised, entirely real. "Eat them today. They sulk if you wait."', { events });
    }
    case 'sign': {
      const rec = state.npcs.hollis;
      rec.flags ??= {};
      rec.flags.signSixday = sixdayOf(state.t);
      changeRegard(state, 'hollis', N.hollis.signHelpRegard);
      return ok('You hold the ladder while Hollis repaints the last digit of the population sign. "It is important," he says from the top, "that somebody keeps track." He lets you hand him the brush.',
        { minutes: 20, activity: 'wait', events });
    }
    case 'tip':
      return ok(postingTip(state, npcId), { events });
    case 'swing':
      return ok(swingTalk(state), { events });
    case 'exam':
      return ok(examAdvice(state), { events });
    default:
      return fail('Not now.');
  }
}

// The primary favour for favour:<npcId>.
const FAVOUR = { odile: 'mend', corvel: 'sit', wick: 'rumour', hessa: 'pouch', hollis: 'sign', pell: 'tip', imbry: 'exam' };

function completeFavour(state, ctx) {
  const npcId = npcOf(ctx);
  const opt = ctx.opt ?? FAVOUR[npcId];
  const events = [];
  if (npcId === 'corvel' && opt === 'sit') {
    const rec = state.npcs.corvel;
    rec.flags ??= {};
    if (rec.flags.sitDay !== dayOf(state.t)) {
      rec.flags.sitDay = dayOf(state.t);
      changeRegard(state, 'corvel', N.corvel.sitRegard);
    }
    const story = tellStory(state);
    if (!story) events.push({ type: 'log', text: 'Corvel tells you the one about the man who counted the stairs again. It has gained a flight since last time. You do not mind.', kind: 'plain' });
  }
  return events;
}

// --- talk ------------------------------------------------------------------------------------------

register({
  id: 'talk',
  label: (state, ctx) => optionOf(state, npcOf(ctx), ctx.opt)?.label ?? `Talk to ${midName(npcOf(ctx))}`,
  minutes: (state, ctx) => optionOf(state, npcOf(ctx), ctx.opt)?.minutes ?? 0,
  costCr: (state, ctx) => optionOf(state, npcOf(ctx), ctx.opt)?.costCr ?? 0,
  activity: 'wait',
  ignoreHours: true, // a person keeps their own hours (presence below), not the hotspot's
  variants: (state, ctx) => {
    const npcId = npcOf(ctx);
    if (!NPCS[npcId]) return [ctx];
    const here = isPresent(state, npcId, ctx.placeId ?? state.location.placeId);
    if (!here) return [{ ...ctx, arg: npcId, opt: 'chat' }];
    return talkOptions(state, npcId).options.map((o) => ({ ...ctx, arg: npcId, opt: o.opt }));
  },
  requires: (state, ctx) => {
    const here = presence(state, ctx);
    if (here !== true) return here;
    const option = optionOf(state, npcOf(ctx), ctx.opt);
    if (!option) return 'Not now.';
    if (!option.enabled) return option.reason ?? 'Not now.';
    return true;
  },
  detail: (state, ctx) => {
    const npcId = npcOf(ctx);
    if (!NPCS[npcId]) return undefined;
    if ((ctx.opt ?? 'chat') === 'chat') {
      const r = Math.round(regard(state, npcId));
      const talked = state.npcs[npcId]?.lastTalkDay === dayOf(state.t);
      return talked ? `Regard ${r}` : `Regard ${r} · +${N.talkGain} today`;
    }
    if (ctx.opt === 'mend') return `Wear +${CLOTHING.odile.wear}, to ${CLOTHING.odile.cap}`;
    if (ctx.opt === 'sit') return `Regard +${N.corvel.sitRegard} · a story`;
    if (ctx.opt === 'sign') return `Regard +${N.hollis.signHelpRegard}`;
    if (ctx.opt === 'pouch') return 'Greens pouch';
    if (ctx.opt === 'rumour') return 'The next event';
    return undefined;
  },
  start: (state, ctx) => {
    const npcId = npcOf(ctx);
    const opt = ctx.opt ?? 'chat';
    if (opt === 'chat') {
      const { text, events } = chat(state, npcId);
      return ok(text, { events, minutes: 0 });
    }
    // Any favour counts as having spoken to them today.
    const rec = state.npcs[npcId];
    if (rec && rec.lastTalkDay !== dayOf(state.t)) chat(state, npcId);
    return doFavour(state, npcId, opt);
  },
  complete: (state, ctx) => completeFavour(state, ctx),
});

// --- favour:<npcId> ------------------------------------------------------------------------------

register({
  id: 'favour',
  label: (state, ctx) => optionOf(state, npcOf(ctx), FAVOUR[npcOf(ctx)])?.label ?? `Ask ${midName(npcOf(ctx))} a favour`,
  minutes: (state, ctx) => optionOf(state, npcOf(ctx), FAVOUR[npcOf(ctx)])?.minutes ?? 0,
  costCr: (state, ctx) => optionOf(state, npcOf(ctx), FAVOUR[npcOf(ctx)])?.costCr ?? 0,
  activity: 'wait',
  ignoreHours: true,
  requires: (state, ctx) => {
    const npcId = npcOf(ctx);
    if (!FAVOUR[npcId]) return `${nameOf(npcId)} has no favour to offer.`;
    const here = presence(state, ctx);
    if (here !== true) return here;
    const option = optionOf(state, npcId, FAVOUR[npcId]);
    if (!option) return 'Not now.';
    return option.enabled || option.reason || 'Not now.';
  },
  start: (state, ctx) => doFavour(state, npcOf(ctx), FAVOUR[npcOf(ctx)]),
  complete: (state, ctx) => completeFavour(state, { ...ctx, opt: FAVOUR[npcOf(ctx)] }),
});

// --- dice at Pell's (Restday) ------------------------------------------------------------------

const DICE = { stake: 1, win: 2, pWin: 0.4, pPush: 0.15, minutes: 15 };

register({
  id: 'dice',
  label: 'Join the Restday dice',
  minutes: DICE.minutes,
  costCr: DICE.stake,
  refundOnAbandon: true, // the stake is still on the counter until the roll
  activity: 'sit',
  detail: () => 'Stake 1 cr · win 2',
  requires: (state) => {
    if (weekdayIndex(state.t) !== TIME.restday) return 'Pell runs the dice on Restday only.';
    if (!isPresent(state, 'pell', 'tallowRow')) return 'No game without Pell.';
    return true;
  },
  start: () => ok('You put a credit on the counter. Pell shakes the cup with the gravity of a priest.', { minutes: DICE.minutes, activity: 'sit' }),
  complete: (state) => {
    const events = [];
    const rec = state.npcs.pell;
    rec.flags ??= {};
    if (rec.flags.diceDay !== dayOf(state.t)) {
      rec.flags.diceDay = dayOf(state.t);
      changeRegard(state, 'pell', 1);
    }
    const roll = rand(state);
    if (roll < DICE.pWin) {
      const got = earn(state, DICE.win, 'Dice');
      events.push({ type: 'money', delta: got, reason: 'Dice' });
      events.push({ type: 'log', text: pick(state, [
        'Two sixes. The counter cheers as if you had done something clever. You collect two credits and a reputation.',
        'You win, narrowly, against a stoker from −64 who takes it with enormous grace and then asks for a rematch.',
        'The cup comes up kind. Pell slides two credits across and says, "Don\'t get used to it."',
      ]), kind: 'good' });
    } else if (roll < DICE.pWin + DICE.pPush) {
      const got = earn(state, DICE.stake, 'Dice');
      events.push({ type: 'money', delta: got, reason: 'Dice' });
      events.push({ type: 'log', text: 'A tie. Your credit comes back to you looking slightly embarrassed.', kind: 'plain' });
    } else {
      events.push({ type: 'log', text: pick(state, [
        'You lose your credit to a woman who has clearly been doing this since before the Empire. She buys you a sip of her tea with it.',
        'The dice say no. Pell says "next time," which is what the dice will also say.',
        'Gone. You knew it would be. It was a good fifteen minutes anyway.',
      ]), kind: 'plain' });
    }
    return events;
  },
});

// --- coin:drop ---------------------------------------------------------------------------------

register({
  id: 'coin:drop',
  label: 'Drop a tenth-credit over the railing',
  costCr: ECON.coinDrop,
  minutes: 0,
  detail: () => 'It rings for six seconds',
  start: (state) => ok(pick(state, COIN_LINES), { sound: 'coin' }),
});

// --- read:board / read:news / read:plaque ------------------------------------------------------

function newsLines(state, tier, n) {
  return latest(state, tier, n).map((item) => item.text);
}

function stopBoardText() {
  const mine = MY_STOPS.map((s) => `${s.stop} ${s.name}`).join(' · ');
  const picks = [5, 7, 24, 79, 104].map((n) => RING_STOPS[n - 1]).filter(Boolean).map(boardLine);
  return `CANTLE JUNCTION · RING LINE · ${RING_STOPS.length} STOPS. Lit: ${mine}. Further on, grey: ${picks.join(' · ')} … and ${RING_STOPS.length - 10} more, each with its fare or its reason.`;
}

register({
  id: 'read:board',
  label: (state, ctx) => (ctx.placeId === 'junction' ? 'Read the destination board' : 'Read the board'),
  minutes: 0,
  detail: (state, ctx) => (ctx.placeId === 'junction' ? '140 stops' : undefined),
  start: (state, ctx) => {
    const placeId = ctx.placeId ?? state.location.placeId;
    if (placeId === 'junction') return ok(stopBoardText(), { after: { panel: 'map' } });
    if (placeId === 'hive') {
      const rows = newsLines(state, 'row', 2);
      return ok([HIVE_BOARD[0], ...rows.length ? rows : HIVE_BOARD.slice(1, 2)].join(' · '), { after: { panel: 'news' } });
    }
    if (placeId === 'lanternGallery') return ok(LANTERN_BOARD.join(' · '), { after: { panel: 'news' } });
    const rows = newsLines(state, 'row', 1);
    return ok(rows.length ? `${TIER_NAMES.row}: ${rows[0]}` : 'The noticeboard is all old pins and the ghosts of old notices.', { after: { panel: 'news' } });
  },
});

register({
  id: 'read:news',
  label: 'Read the news',
  minutes: 0,
  start: (state) => {
    const items = latest(state, null, 1);
    const text = items.length ? `${TIER_NAMES[items[0].tier] ?? 'News'}: ${items[0].text}` : 'Nothing new. The screen shows the time in four sectors.';
    return ok(text, { after: { panel: 'news' } });
  },
});

register({
  id: 'read:plaque',
  label: 'Read the plaque',
  minutes: 1,
  start: () => ok(PLAQUE.join(' '), { minutes: 0 }),
});

// --- telescope ---------------------------------------------------------------------------------

register({
  id: 'telescope',
  label: 'Look through the telescope',
  costCr: ECON.telescope,
  minutes: 0,
  detail: () => 'A far landmark',
  start: (state) => {
    const mark = pick(state, LANDMARKS);
    const km = mark.km >= 10 ? `${big(mark.km)} km` : `${mark.km} km`;
    return ok(`The telescope finds ${mark.name}, ${km} away: ${mark.text}`);
  },
});

// --- card:choose -------------------------------------------------------------------------------

register({
  id: 'card:choose',
  label: 'Choose',
  minutes: 0,
  allowDuringCard: true,
  allowWhileBusy: true,
  ignoreHours: true,
  start: (state, ctx) => {
    const index = Number(ctx.index ?? ctx.arg ?? 0);
    return choose(state, Number.isFinite(index) ? index : 0);
  },
});

// --- upperside:enter ---------------------------------------------------------------------------

register({
  id: 'upperside:enter',
  label: 'Go up through the hatch',
  minutes: 0,
  detail: () => `${TRAVEL.uppersideHours} h on the dome skin`,
  requirements: ['permit:upperside'],
  requires: (state) => (PLACES.upperside ? true : 'The hatch is sealed today.'),
  start: (state) => {
    state.location = { placeId: 'upperside', entryId: 'fromHatch' };
    state.known.places.upperside = true;
    state.world.uppersideUntilH = state.t + TRAVEL.uppersideHours;
    return ok(UPPERSIDE.enter, { events: [{ type: 'arrive', placeId: 'upperside', entryId: 'fromHatch' }] });
  },
});

