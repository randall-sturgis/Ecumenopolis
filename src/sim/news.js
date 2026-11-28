// Owner: P3. The day's news (§8.5): up to 4 items a day into state.news (a ring of 40, kept by simulate.js),
// across the Imperial wire, the sector bulletin and the row noticeboard. Event announcements and notices
// are posted by sim/events.js as they happen; dailyNews() tops the day up from the templates.
import { TEMPLATES } from '../data/news.js';
import { FAR_SECTORS, OFFICES, WORLDS, IMPERIAL_DISTRICT, RESIDENT_NAMES, RING_STOPS } from '../data/sectors.js';
import { NEWS } from '../config.js';
import { big, level as levelText } from '../core/format.js';
import { chance, pick, randInt, rand } from '../core/rng.js';
import { dayOf, weekdayOf } from './clock.js';
import { placeAq, airGrade } from './needs.js';
import { sectorPopulation } from './census.js';

export const defaults = { world: { newsDay: 0, newsRecent: [] } };

const RECENT = 30; // templates not repeated within this many items

function ordinal(n) {
  const s = big(n);
  const last2 = n % 100;
  if (last2 >= 11 && last2 <= 13) return `${s}th`;
  return s + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th');
}

function cellNumber(state) {
  const letters = 'ABCDEFGHJKLMNP';
  return `${randInt(state, 3100, 4899)}-${letters[randInt(state, 0, letters.length - 1)]}`;
}

/** Fill a template's slots from data/sectors.js and the state. Spends randomness. */
export function fillTemplate(state, text) {
  const stops = RING_STOPS.filter((s) => !s.placeId);
  const firstStop = pick(state, stops);
  return text.replace(/\{(\w+)\}/g, (m, key) => {
    switch (key) {
      case 'sector': return pick(state, FAR_SECTORS);
      case 'sector2': return pick(state, FAR_SECTORS);
      case 'office': {
        const o = pick(state, OFFICES);
        return o.charAt(0).toUpperCase() + o.slice(1);
      }
      case 'world': return pick(state, WORLDS);
      case 'district': return IMPERIAL_DISTRICT.charAt(0).toUpperCase() + IMPERIAL_DISTRICT.slice(1);
      case 'n': return String(randInt(state, 3, 40));
      case 'n2': return String(randInt(state, 2, 19));
      case 'big': return big(randInt(state, 1200, 98000) * 1000 + randInt(state, 0, 999));
      case 'ordinal': return ordinal(randInt(state, 112, 4400));
      case 'worldOrdinal': return ordinal(25000000 + randInt(state, 1, 400)); // one more of 25,000,000 worlds
      case 'cell': return cellNumber(state);
      case 'level': return levelText(-randInt(state, 41, 120));
      case 'name': return pick(state, RESIDENT_NAMES);
      case 'stop': return firstStop.name;
      case 'stop2': return RING_STOPS[(firstStop.stop % RING_STOPS.length)].name;
      case 'grade': return airGrade(placeAq(state, 'tallowRow'));
      case 'aq': return String(Math.round(placeAq(state, 'tallowRow')));
      case 'weekday': return weekdayOf(state.t + 24);
      case 'hour': return `${String(randInt(state, 6, 21)).padStart(2, '0')}:00`;
      case 'pct': return String(randInt(state, 18, 34));
      case 'sectorPop': return big(sectorPopulation(state.t));
      default: return m;
    }
  });
}

/** Templates usable today, by tier. */
function usable(state, tier) {
  const mods = state.world.mods ?? {};
  const recent = new Set(state.world.newsRecent ?? []);
  return TEMPLATES.map((tpl, index) => ({ ...tpl, index, weight: tpl.weight ?? 1 })).filter((tpl) => {
    if (tpl.tier !== tier || recent.has(tpl.index)) return false;
    if (tpl.explains && !((mods.price?.[tpl.explains] ?? 1) > 1)) return false;
    if (tpl.when) {
      const v = mods[tpl.when];
      if (v == null || v === false || v === 1) return false;
    }
    return true;
  });
}

function draw(state, tier) {
  const options = usable(state, tier);
  if (!options.length) return null;
  // While a price is up, about one wire item in two explains it (so about 1 in 6 items overall).
  const explaining = options.filter((tpl) => tpl.explains);
  const pool = tier === 'wire' && explaining.length && chance(state, 0.5) ? explaining : options.filter((tpl) => !tpl.explains || tier !== 'wire');
  const list = pool.length ? pool : options;
  let roll = rand(state) * list.reduce((s, tpl) => s + tpl.weight, 0);
  let chosen = list[list.length - 1];
  for (const tpl of list) {
    roll -= tpl.weight;
    if (roll < 0) {
      chosen = tpl;
      break;
    }
  }
  state.world.newsRecent = [...(state.world.newsRecent ?? []), chosen.index].slice(-RECENT);
  return { t: state.t, tier, text: fillTemplate(state, chosen.text) };
}

/**
 * The day's news items: [{ t, tier: 'wire'|'bulletin'|'row', text }] (the caller adds them to state.news).
 * Counts what events have already posted today, and tops up to NEWS.perDay with at least one of each tier.
 * Idempotent per day.
 */
export function dailyNews(state) {
  const day = dayOf(state.t);
  if ((state.world.newsDay ?? 0) >= day) return [];
  state.world.newsDay = day;
  const today = (state.news ?? []).filter((n) => dayOf(n.t) === day);
  const have = new Set(today.map((n) => n.tier));
  const want = Math.max(0, NEWS.perDay - today.length);
  const tiers = ['wire', 'bulletin', 'row'].filter((tier) => !have.has(tier));
  while (tiers.length < want) tiers.push(chance(state, 0.6) ? 'row' : chance(state, 0.5) ? 'wire' : 'bulletin');
  const items = [];
  for (const tier of tiers.slice(0, want)) {
    const item = draw(state, tier);
    if (item) items.push(item);
  }
  return items;
}

/** The latest items of one tier, newest first. */
export function latest(state, tier, n = 3) {
  return (state.news ?? []).filter((item) => !tier || item.tier === tier).slice(-n).reverse();
}

export const TIER_NAMES = { wire: 'Imperial wire', bulletin: 'Sector bulletin', row: 'Row noticeboard' };

