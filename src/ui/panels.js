// Owner: P7 — the big panels (§3): Tab pockets, T tally, L ledger, J journal, N news. One is open at a time; the
// clock waits while it is. Content comes from select.* and the plain state; actions run through the SimDriver.
import { select, listActions, hasAddress, laundryReadyText, ticketCollectable } from '../sim/index.js';
import { NEEDS, HOUSING, TIME } from '../config.js';
import { cr, clock, dateLine, dur, big } from '../core/format.js';
import { clamp } from '../core/math.js';
import { ITEMS, GARMENTS } from '../data/items.js';
import { NPCS } from '../data/npcs.js';
import { PLACES } from '../data/places.js';
import * as EVENT_DATA from '../data/events.js';
import { BARS, needEffects, needInfo, safe, escapeHtml as esc } from './ui.js';

const TABS = [
  ['pockets', 'Pockets', 'Tab'], ['tally', 'Tally', 'T'], ['ledger', 'Ledger', 'L'], ['journal', 'Journal', 'J'], ['news', 'News', 'N'], ['map', 'Map', 'M'],
];
const TITLES = Object.fromEntries(TABS.map(([id, title]) => [id, title]));
const HOMES = new Set(['cell', 'lanternCell']);
const TIER = { wire: 'Imperial wire', bulletin: 'Sector bulletin', row: 'Row noticeboard' };
const NORM_NAME = { ostrevane: 'Ostrevane', kessendine: 'Kessendine', work: 'Work' };
const STATUS_TEXT = {
  housed: 'Housed. The door is yours.',
  arrears: 'In arrears. A 6 cr late fee has been added; grace runs to Duoday 20:00.',
  notice: 'Under notice. A Notice of Removal is on the door; the seal comes Quartday 08:00.',
  lockedOut: 'Locked out. Your shelf and spare clothes are in the steward’s hold (15 cr to release, with the arrears).',
  evicted: 'Evicted. Re-renting needs a 60 cr deposit and a sixday’s rent.',
};
const TENDING = {
  air: 'A mask (F) with a cartridge in it; the oxygen booth at the Breath of Kell (3 cr); time in good air: the infirmary, the Exchange, the Terraces, the Overlook.',
  water: 'The Tally card allows 4 L a day at the tap gallery. Carry the flask. Sealed water is safe and dear; the grey tap is free and is not.',
  food: 'Stalls, Pell’s counter, the works canteen, the Kessendine steam counter; the dole bar at the Provision Hall, 16–19. Vary it: yeast, algae, greens, protein.',
  shelter: 'Rent and air levy, due each Restday 12:00, at the steward’s office or the cell terminal.',
  sleep: 'R: the bunk, a sleep-hall cot (3 cr) or a bench. The hour you go to bed sets tomorrow.',
  clothing: 'The wash-hall (2 cr, 45 min), the tap-gallery trough (2 L of allotment), a mending kit, or Odile. In Kessendine, the laundry drop takes a spare for 5 cr and has it pressed in six hours.',
  employment: 'Clock in by the shift start, fed and rested. Without a post: report to the Exchange once a day.',
  health: 'Keep the other needs above 40 and the diet varied. The infirmary is free, 08–20, closed Restday.',
};
const KIND_VERB = { food: 'Eat', drink: 'Drink', medicine: 'Take', consumable: 'Use', tool: 'Use' };

/** Plain-language list of an item's effects ("Food +18 · keeps 4 days"). */
function itemFacts(item) {
  if (!item) return '';
  const parts = [];
  const names = { food: 'Food', water: 'Water', sleep: 'Rest', health: 'Health', air: 'Breath' };
  for (const [k, v] of Object.entries(item.effects ?? {})) if (v) parts.push(`${names[k] ?? k} ${v > 0 ? '+' : ''}${v}`);
  if (item.tags?.length) parts.push(item.tags.join(', '));
  if (item.keepsDays) parts.push(`keeps ${item.keepsDays} day${item.keepsDays === 1 ? '' : 's'}`);
  return parts.join(' · ');
}

const bar = (value, cls = '', marks = [20, 40]) => `<div class="pbar ${cls}"><i style="width:${clamp(value ?? 0, 0, 100)}%"></i>${marks.map((m) => `<s style="left:${m}%"></s>`).join('')}</div>`;
const section = (title, body, extra = '') => `<section class="psec ${extra}"><h3>${esc(title)}</h3>${body}</section>`;
const fmtL = (l) => {
  const v = Math.round((l ?? 0) * 100) / 100;
  return Number.isInteger(v) ? String(v) : String(v);
};

/**
 * The big panels (Tab pockets, T tally, L ledger, J journal, N news). One is open at a time.
 * API: open(name), close(), toggle(name), isOpen, current, render() (called by ui.update while open), markDirty().
 */
export class Panels {
  constructor(game, root) {
    this.game = game;
    this.current = null;
    this.element = document.createElement('div');
    this.element.className = 'panel big';
    this.element.id = 'panel-main';
    this.element.hidden = true;
    this.element.innerHTML = `
      <div class="panel-head">
        <nav class="tabs">${TABS.map(([id, title, key]) => `<button data-tab="${id}"><kbd>${key}</kbd>${title}</button>`).join('')}</nav>
        <button class="close" data-close-panel>Esc</button>
      </div>
      <div class="panel-sub" data-sub></div>
      <div class="panel-body" data-body></div>`;
    root.append(this.element);
    this.body = this.element.querySelector('[data-body]');
    this.sub = this.element.querySelector('[data-sub]');
    this.element.querySelector('[data-close-panel]').addEventListener('click', () => this.close());
    this.element.querySelector('.tabs').addEventListener('click', (event) => {
      const tab = event.target.closest('[data-tab]');
      if (!tab) return;
      if (tab.dataset.tab === 'map') game.ui.togglePanel('map');
      else this.open(tab.dataset.tab);
    });
    this.body.addEventListener('click', (event) => {
      const button = event.target.closest('[data-act]');
      if (button) this.#act(button);
      const nav = event.target.closest('[data-goto]');
      if (nav) this.open(nav.dataset.goto);
    });
    this.dirty = true;
    this.signature = '';
    this.clock = 0;
    this.actions = new Map(); // data-act key → { id, ctx, enabled, reason }
  }

  get isOpen() {
    return this.current !== null;
  }

  markDirty() {
    this.dirty = true;
  }

  open(name) {
    const was = this.current;
    this.current = name;
    this.element.hidden = false;
    this.element.dataset.panel = name;
    for (const tab of this.element.querySelectorAll('[data-tab]')) tab.classList.toggle('active', tab.dataset.tab === name);
    this.dirty = true;
    this.render(0, true);
    if (was !== name) this.body.scrollTop = 0;
    this.game.bus.emit('ui:panel', { name, open: true });
  }

  close() {
    if (!this.current) return;
    const name = this.current;
    this.current = null;
    this.element.hidden = true;
    this.game.bus.emit('ui:panel', { name, open: false });
  }

  toggle(name) {
    if (this.current === name) this.close();
    else this.open(name);
  }

  /** Redraw the open panel's body when something it shows has changed. Cheap enough to call every frame. */
  render(dt = 0, force = false) {
    if (!this.current) return;
    const state = this.game.sim;
    if (!state) return;
    this.clock = Math.min(this.clock - Math.max(0, dt || 0), 0.5);
    if (!force && !this.dirty && this.clock > 0) return;
    this.clock = 0.5;
    const signature = `${this.current}|${state.t.toFixed(4)}|${state.credits}|${JSON.stringify(state.inventory)}|${JSON.stringify(state.water)}|${state.shelf?.length}|${state.garments?.map((g) => g.where + g.clean + g.wear).join()}|${state.busy?.actionId}|${state.news?.length}|${state.ledger?.length}`;
    if (!force && !this.dirty && signature === this.signature) return;
    this.signature = signature;
    this.dirty = false;
    const scroll = this.body.scrollTop;
    this.actions.clear();
    let html = '';
    let sub = '';
    try {
      [html, sub] = this[`${this.current}Html`]?.(state) ?? ['', ''];
    } catch (error) {
      console.warn('[panels] render failed', error);
      html = `<p class="muted">This page could not be read just now.</p>`;
    }
    this.sub.innerHTML = sub ?? '';
    this.body.innerHTML = html;
    this.body.scrollTop = scroll;
  }

  // --- Actions from inside a panel ------------------------------------------------------------------

  /** Options the sim offers for things in your pockets: place-wide, plus the shelf and hook when at home. */
  #available(state) {
    const placeId = state.location?.placeId;
    const options = [];
    const add = (where) => {
      try {
        options.push(...(listActions(state, where) ?? []));
      } catch {
        // a half-built action list is not the pockets' problem
      }
    };
    add({ placeId });
    if (HOMES.has(placeId)) {
      add({ placeId, hotspotId: 'shelf' });
      add({ placeId, hotspotId: 'hook' });
    }
    return options;
  }

  /**
   * A button that runs an action. If the sim offers a matching option (same id and arg), its ctx, availability
   * and reason are used; otherwise the button carries `ctx` as a best guess and the sim decides.
   */
  #button(label, id, ctx = {}, { options = [], match = null, cls = '', ownCtx = false } = {}) {
    const arg = ctx.arg;
    const found = options.find((o) => o.id === id && (match ? match(o.ctx ?? {}) : arg === undefined || o.ctx?.arg === arg || o.ctx?.itemId === arg || o.ctx?.uid === arg));
    const key = `a${this.actions.size}`;
    const entry = found
      ? { id, ctx: ownCtx ? { ...found.ctx, ...ctx } : found.ctx, enabled: found.enabled !== false, reason: found.reason }
      : { id, ctx: { ...ctx }, enabled: true };
    this.actions.set(key, entry);
    const facts = found ? [found.costCr ? cr(Math.round(found.costCr * 10)) : '', found.minutes ? dur(found.minutes) : ''].filter(Boolean).join(' · ') : '';
    const title = entry.enabled ? (found?.detail ?? '') : entry.reason ?? '';
    return `<button class="act ${cls} ${entry.enabled ? '' : 'unavailable'}" data-act="${key}" title="${esc(title)}">${esc(label)}${facts ? ` <small>${esc(facts)}</small>` : ''}</button>`;
  }

  #act(button) {
    const entry = this.actions.get(button.dataset.act);
    if (!entry) return;
    const { game } = this;
    if (!entry.enabled) {
      game.ui.toast(entry.reason ?? 'Not now.', 'warn');
      return;
    }
    const r = game.driver.run(entry.id, entry.ctx ?? {});
    this.dirty = true;
    // A timed action (eating, fitting a cartridge, changing) runs as a skip: get out of its way.
    if (game.sim?.busy || game.mode !== 'playing' || r?.after?.goto) this.close();
  }

  // --- Pockets (Tab) ------------------------------------------------------------------------------

  pocketsHtml(state) {
    const options = this.#available(state);
    const placeId = state.location?.placeId;
    const atHome = HOMES.has(placeId) && state.housing?.home === placeId;
    const inv = state.inventory ?? {};
    const garments = state.garments ?? [];
    const worn = garments.find((g) => g.where === 'worn');
    const presentable = safe(() => select.presentableHere(state), null);

    // Worn and carried clothes.
    const garmentRow = (g, where) => {
      const def = GARMENTS[g.id] ?? { name: g.id };
      const wet = g.wetUntilH && g.wetUntilH > state.t;
      const torn = g.wear <= 0;
      const change = where === 'worn' ? '' : this.#button('Change into', 'outfit:change', { uid: g.uid }, { options, match: (c) => c.uid === g.uid });
      const mend = (inv.mendUses ?? 0) > 0 && g.wear < 85 ? this.#button('Mend', 'mend:kit', { uid: g.uid }, { options, match: (c) => c.uid === g.uid }) : '';
      const hang = where === 'carried' && atHome ? this.#button('Hang up', 'shelf:store', { uid: g.uid }, { options }) : '';
      const action = [change, mend, hang].filter(Boolean).join(' ');
      return `<div class="garment ${where}">
        <div class="g-name">${esc(def.name)} <span class="norm">${esc(NORM_NAME[def.norm] ?? def.norm ?? '')}</span>${wet ? ' <span class="tag warn">wet</span>' : ''}${torn ? ' <span class="tag bad">torn</span>' : ''}</div>
        <div class="g-bars"><span>Clean</span>${bar(g.clean, 'clean', [40, 70])}<b>${Math.round(g.clean)}</b><span>Wear</span>${bar(g.wear, 'wear', [40, 70])}<b>${Math.round(g.wear)}</b></div>
        ${action ? `<div class="g-act">${action}</div>` : ''}</div>`;
    };

    const wornHtml = worn ? garmentRow(worn, 'worn') : '<p class="muted">Nothing but what you were born in. That will not do anywhere.</p>';
    const presentableHtml = presentable != null ? `<div class="kv"><span>Presentable here</span><b class="${presentable < 40 ? 'bad' : presentable < 55 ? 'warn' : ''}">${presentable}</b></div>` : '';
    const mendHtml = '';

    // Flask.
    const w = state.water ?? {};
    const flaskPct = w.flaskCap ? (w.flaskLitres / w.flaskCap) * 100 : 0;
    const flaskHtml = `<div class="flask">
      <div class="kv"><span>Flask</span><b>${fmtL(w.flaskLitres)} / ${fmtL(w.flaskCap)} L</b></div>${bar(flaskPct, 'water', [])}
      <div class="kv"><span>Tally card allotment today</span><b>${fmtL(w.allotmentLeft)} L</b></div>
      ${w.purifiedLitres > 0 ? `<div class="kv"><span>Purified for the next</span><b>${fmtL(w.purifiedLitres)} L</b></div>` : ''}
      <div class="acts">${this.#button(`Sip ${NEEDS.water.sipLitres} L`, 'drink:flask', { litres: NEEDS.water.sipLitres }, { options, match: (c) => !c.all })}
      ${this.#button('Drink it all', 'drink:flask', { all: true }, { options, match: (c) => c.all === true })}</div></div>`;

    // Mask.
    const mask = inv.mask ?? {};
    const spare = inv.items?.cartridge ?? 0;
    const maskHtml = mask.owned ? `<div class="mask">
      <div class="kv"><span>Filter mask</span><b>${mask.on ? 'on' : 'off'}</b></div>
      <div class="kv"><span>Cartridge</span><b class="${(mask.cartridgeHours ?? 0) <= 0 ? 'bad' : (mask.cartridgeHours ?? 0) < 2 ? 'warn' : ''}">${(mask.cartridgeHours ?? 0) > 0 ? `${(mask.cartridgeHours).toFixed(1)} masked hours left` : 'spent'}</b></div>
      ${bar(((mask.cartridgeHours ?? 0) / NEEDS.air.cartridgeHours) * 100, 'air', [])}
      <div class="acts">${this.#button(mask.on ? 'Take it off' : 'Put it on', 'mask:toggle', {}, { options })}
      ${spare > 0 ? this.#button(`Fit a cartridge (${spare} spare)`, 'use:item', { arg: 'cartridge', itemId: 'cartridge' }, { options }) : ''}</div></div>`
      : '<div class="mask"><div class="kv"><span>Filter mask</span><b>none</b></div><p class="muted">The apothecary on Tallow Row sells frames for 6 cr.</p></div>';

    // Carried items.
    const items = Object.entries(inv.items ?? {}).filter(([, n]) => n > 0);
    const itemRows = items.map(([id, qty]) => {
      const item = ITEMS[id] ?? { name: id };
      let act = '';
      if (item.kind === 'food') act = this.#button('Eat', 'eat', { arg: id, source: 'pockets' }, { options, match: (c) => c.arg === id && c.source !== 'shelf' });
      else if (id === 'purifier') act = this.#button('Use', 'use:purifier', {}, { options });
      else if (id === 'cartridge') act = '';
      else if (item.kind === 'drink' || item.kind === 'medicine' || (item.kind === 'consumable' && id !== 'soap')) act = this.#button(KIND_VERB[item.kind] ?? 'Use', 'use:item', { arg: id, itemId: id }, { options });
      if (atHome && item.kind === 'food') act += ` ${this.#button('Shelve', 'shelf:store', { arg: id }, { options })}`;
      return `<div class="item"><div class="i-name">${esc(item.name)}${qty > 1 ? ` <span class="qty">×${qty}</span>` : ''}</div>
        <div class="i-facts">${esc(itemFacts(item) || item.desc || '')}</div>${act ? `<div class="i-act">${act}</div>` : ''}</div>`;
    }).join('');
    const uses = [];
    if (inv.soapUses) uses.push(`Soap · ${inv.soapUses} trough wash${inv.soapUses === 1 ? '' : 'es'}`);
    if (inv.mendUses) uses.push(`Mending kit · ${inv.mendUses} repair${inv.mendUses === 1 ? '' : 's'}`);
    if (inv.shade) uses.push('Blackout shade · fitted in the cell');
    const carried = garments.filter((g) => g.where === 'carried');

    const left = section('Wearing', `${wornHtml}${presentableHtml}${mendHtml}`)
      + section('Water', flaskHtml)
      + section('Breath', maskHtml);
    const right = section('In your pockets', `${itemRows || `<p class="muted">Lint, a Tally card${state.housing?.home === 'lanternCell' ? ', the key to 0212-C' : state.housing?.home ? ', the key to 4417-K' : ''}.</p>`}${uses.length ? `<div class="uses">${uses.map((u) => `<div>${esc(u)}</div>`).join('')}</div>` : ''}`)
      + (carried.length ? section('Carried clothes', carried.map((g) => garmentRow(g, 'carried')).join('')) : '')
      + this.#laundryHtml(state)
      + this.#shelfHtml(state, atHome, options);
    return [`<div class="cols">${`<div class="col">${left}</div><div class="col">${right}</div>`}</div>`,
      `${esc(state.name)} · ${cr(state.credits ?? 0)} on you${presentable != null ? ` · presentable ${presentable}` : ''}`];
  }

  /** Tickets at the Kessendine laundry drop: what is away, and when it can be collected. */
  #laundryHtml(state) {
    const tickets = state.inventory?.laundry ?? [];
    if (!tickets.length) return '';
    const rows = tickets.map((tk) => {
      const def = GARMENTS[tk.garment?.id] ?? { name: tk.garment?.id ?? 'Garment' };
      const done = state.t >= tk.readyH;
      const now = done && safe(() => ticketCollectable(state, tk), false);
      const when = safe(() => laundryReadyText(tk.readyH, state.t), '');
      const facts = now ? 'Clean and pressed, waiting at the laundry drop on the Kessendine concourse.'
        : done ? `Clean and pressed. The counter opens at ${when}.`
          : `Ready from ${when}, at the laundry drop on the concourse.`;
      return `<div class="item"><div class="i-name">${esc(def.name)} ${now ? '<span class="tag good">ready</span>' : done ? '<span class="tag">pressed</span>' : '<span class="tag">ticket</span>'}</div>
        <div class="i-facts">${esc(facts)}</div></div>`;
    }).join('');
    return section('At the laundry', rows);
  }

  #shelfHtml(state, atHome, options) {
    const shelf = state.shelf ?? [];
    const onShelf = (state.garments ?? []).filter((g) => g.where === 'shelf');
    const hold = state.housing?.hold ?? [];
    const slots = NEEDS.food.shelfSlots;
    if (!atHome) {
      const where = state.housing?.home ? (PLACES[state.housing.home]?.name ?? 'the cell') : null;
      const summary = where ? `${shelf.length} of ${slots} shelf slots in use, and ${onShelf.length} garment${onShelf.length === 1 ? '' : 's'}, back in ${where}.` : 'No shelf. Whatever you own is on you.';
      return section('The shelf', `<p class="muted">${esc(summary)}</p>${hold.length ? `<p class="warn">${hold.length} thing${hold.length === 1 ? '' : 's'} in the steward’s hold.</p>` : ''}`);
    }
    const rows = shelf.map((entry, index) => {
      const item = ITEMS[entry.itemId] ?? { name: entry.itemId };
      const ageDays = (state.t - (entry.boughtAt ?? state.t)) / 24;
      const spoiled = item.keepsDays && ageDays > item.keepsDays;
      const age = ageDays < 1 ? `${Math.max(0, Math.round(ageDays * 24))} h old` : `${ageDays.toFixed(1)} days old`;
      const act = item.kind === 'food'
        ? this.#button('Eat', 'eat', { arg: entry.itemId, source: 'shelf', index }, { options, ownCtx: true, match: (c) => c.arg === entry.itemId && c.source === 'shelf' && Boolean(c.spoiled) === Boolean(spoiled) })
          + ` ${this.#button('Take', 'shelf:take', { index }, { options })}`
        : this.#button('Take', 'shelf:take', { index }, { options });
      return `<div class="item ${spoiled ? 'spoiled' : ''}"><div class="i-name">${esc(item.name)}${spoiled ? ' <span class="tag bad">spoiled</span>' : ''}</div>
        <div class="i-facts">${esc(age)}${item.keepsDays ? ` · keeps ${item.keepsDays} days` : ''}</div>${act ? `<div class="i-act">${act}</div>` : ''}</div>`;
    }).join('');
    const empty = Array.from({ length: Math.max(0, slots - shelf.length) }, () => '<div class="item empty">—</div>').join('');
    const clothes = onShelf.map((g) => {
      const def = GARMENTS[g.id] ?? { name: g.id };
      const wet = g.wetUntilH && g.wetUntilH > state.t;
      return `<div class="item"><div class="i-name">${esc(def.name)}${wet ? ' <span class="tag warn">drying</span>' : ''}</div>
        <div class="i-facts">clean ${Math.round(g.clean)} · wear ${Math.round(g.wear)} · ${esc(NORM_NAME[def.norm] ?? '')}</div>
        <div class="i-act">${this.#button('Change into', 'outfit:change', { uid: g.uid }, { options, match: (c) => c.uid === g.uid })} ${this.#button('Take', 'shelf:take', { uid: g.uid }, { options })}</div></div>`;
    }).join('');
    return section(`The shelf · ${shelf.length} of ${slots}`, `<div class="shelf">${rows}${empty}</div>${clothes ? `<h4>On the hook</h4>${clothes}` : ''}`, 'shelf-sec');
  }

  // --- Tally (T) ------------------------------------------------------------------------------------

  tallyHtml(state) {
    const needs = safe(() => select.needs(state), null);
    const effects = safe(() => select.effects(state), null);
    const cards = BARS.map(([id, fallback]) => {
      const info = needInfo(needs, id, state);
      const value = Math.round(info.value);
      const levelCls = value < NEEDS.critical ? 'critical' : value < NEEDS.warn ? 'warn' : 'ok';
      const fx = needEffects(id, info.value, state);
      return `<div class="need-card ${levelCls}" data-need="${id}">
        <div class="nc-head"><span>${esc(info.label ?? fallback)}</span><b>${value}</b></div>
        ${bar(info.value, id)}
        <p class="nc-reason">${esc(info.reason ?? '')}</p>
        ${fx.length ? `<ul class="nc-fx">${fx.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : '<p class="nc-ok">Holding.</p>'}
        <p class="nc-tend">${esc(TENDING[id] ?? '')}</p></div>`;
    }).join('');

    const conditions = safe(() => select.conditions(state), []) ?? [];
    const condHtml = conditions.length ? conditions.map((c) => {
      const left = c.hoursLeft == null || !Number.isFinite(c.hoursLeft) ? 'until it lifts' : `${dur(c.hoursLeft * 60)} left`;
      return `<div class="cond ${c.treated ? 'treated' : ''}"><b>${esc(c.name)}</b><span>${c.treated ? 'treated · ' : ''}${esc(left)}</span><small>since ${esc(dateLine(c.sinceH))} ${clock(c.sinceH)}</small></div>`;
    }).join('') : '<p class="muted">Nothing you have caught. Yet, says the Row.</p>';

    const meals = state.meals ?? [];
    const variety = new Set(meals.slice(-NEEDS.food.mealsKept)).size;
    const air = safe(() => select.airGrade(state), null);
    const facts = [
      ['Air here', air ? `grade ${air.grade} (${air.aq})${air.masked ? ', masked: +20' : ''}` : '—'],
      ['Diet variety', `${variety} of 4 · last meals: ${meals.slice(-NEEDS.food.mealsKept).join(', ') || 'none'}`],
      ['Shift performance', effects?.perf != null ? `${Math.round(effects.perf * 100)}%` : '—'],
      ['Walking pace', effects?.walkMul != null ? `${Math.round(effects.walkMul * 100)}%` : '—'],
      ['Presentable here', `${safe(() => select.presentableHere(state), '—')}`],
      ['Collapses', `${state.body?.collapses?.length ?? 0}`],
    ];
    const factHtml = facts.map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
    return [`<div class="need-grid">${cards}</div><div class="cols"><div class="col">${section('Conditions', condHtml)}</div><div class="col">${section('The body', factHtml)}</div></div>`,
      'Warn below 40, critical below 20. Health is the account every neglected need charges.'];
  }

  // --- Ledger (L) -----------------------------------------------------------------------------------

  ledgerHtml(state) {
    const money = safe(() => select.money(state), null);
    const forecast = safe(() => select.forecast(state), null);
    const debts = state.debts ?? {};
    const housing = state.housing ?? {};
    const t = state.t;
    const sixdayStart = Math.floor(t / TIME.hoursPerSixday) * TIME.hoursPerSixday;

    // This sixday's money, grouped by reason.
    const entries = (state.ledger ?? []).filter((e) => e.t >= sixdayStart);
    // Reasons are grouped regardless of case, under their latest spelling: a label that changed case between
    // versions (an older save's "Wash your kessendine collar suit") still makes one row.
    const group = (sign) => {
      const sums = new Map();
      for (const e of entries) {
        if (Math.sign(e.delta) !== sign) continue;
        const key = String(e.reason ?? '').toLowerCase();
        const row = sums.get(key) ?? { reason: e.reason, sum: 0 };
        row.reason = e.reason;
        row.sum += e.delta;
        sums.set(key, row);
      }
      return [...sums.values()].map((r) => [r.reason, r.sum]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    };
    const income = group(1);
    const spending = group(-1);
    const total = (rows) => rows.reduce((s, [, v]) => s + v, 0);
    const rowsHtml = (rows) => rows.map(([reason, v]) => `<div class="kv"><span>${esc(reason)}</span><b class="${v < 0 ? 'neg' : 'pos'}">${v < 0 ? '−' : '+'}${cr(Math.abs(v))}</b></div>`).join('') || '<p class="muted">Nothing yet.</p>';
    const weekHtml = `<div class="cols tight"><div class="col"><h4>In</h4>${rowsHtml(income)}<div class="kv total"><span>Total</span><b class="pos">${total(income) ? '+' : ''}${cr(total(income))}</b></div></div>
      <div class="col"><h4>Out</h4>${rowsHtml(spending)}<div class="kv total"><span>Total</span><b class="neg">${total(spending) ? '−' : ''}${cr(Math.abs(total(spending)))}</b></div></div></div>`;

    // Bills due.
    const obligation = safe(() => select.nextObligation(state), null);
    const rentDue = housing.paidUntilH;
    const rentCr = housing.rent ?? HOUSING.rentCr + HOUSING.levyCr;
    const billRows = [];
    if (housing.home) {
      const inH = rentDue - t;
      billRows.push(`<div class="bill ${inH < 0 ? 'overdue' : inH < 24 ? 'soon' : ''}"><b>Rent and air levy · ${cr(Math.round(rentCr * 10))}</b>
        <span>${inH >= 0 ? `paid until ${esc(dateLine(rentDue))} ${clock(rentDue)} · in ${esc(dur(inH * 60))}` : `due since ${esc(dateLine(rentDue))} ${clock(rentDue)}`}</span></div>`);
    }
    billRows.push(`<p class="status-line">${esc(STATUS_TEXT[housing.status] ?? housing.status ?? '')}</p>`);
    if (obligation && obligation.kind === 'shift') billRows.push(`<div class="bill"><b>${esc(obligation.text ?? 'Shift')}</b><span>wages are paid in cash at the end of each shift</span></div>`);

    // Debts.
    const debtRows = [];
    if (debts.lender?.amount) debtRows.push(['Sallow Fen, the lender', debts.lender.amount, debts.lender.dueH != null ? `due ${dateLine(debts.lender.dueH)} ${clock(debts.lender.dueH)}; +20% if it rolls over` : '']);
    if (debts.hospital) debtRows.push(['Sector Hospital', debts.hospital, '25% of each wage is garnished while any is owed']);
    if (debts.advance) debtRows.push(['Foreman’s advance', debts.advance, 'comes out of the next shift’s pay']);
    if (debts.slate) debtRows.push(['Brannoch’s slate', debts.slate, 'settled from the next wage']);
    const debtHtml = debtRows.length
      ? debtRows.map(([who, v, note]) => `<div class="debt"><div class="kv"><span>${esc(who)}</span><b class="neg">${cr(v)}</b></div>${note ? `<small>${esc(note)}</small>` : ''}</div>`).join('')
      : '<p class="muted">You owe nobody anything. Remember this feeling.</p>';

    // Forecast to Restday noon.
    const forecastHtml = forecast ? `<div class="forecast">
      <div class="kv"><span>On you now</span><b>${cr(state.credits ?? 0)}</b></div>
      <div class="kv"><span>Wages still to come</span><b class="pos">+${cr(forecast.wages ?? 0)}</b></div>
      <div class="kv"><span>Rent falling due</span><b class="neg">−${cr(forecast.rent ?? 0)}</b></div>
      <div class="kv total"><span>${esc(`By ${dateLine(forecast.untilH ?? t).split(' · ')[1] ?? ''} ${clock(forecast.untilH ?? t)}`)}</span><b class="${(forecast.net ?? 0) < 0 ? 'neg' : ''}">${cr(forecast.net ?? 0)}</b></div>
      ${(forecast.net ?? 0) < 0 ? '<p class="warn">At this rate, rent day comes up short.</p>' : ''}</div>` : '';

    // The latest entries.
    const recent = (state.ledger ?? []).slice(-14).reverse().map((e) => `<div class="entry"><time>${esc(dateLine(e.t).split(' · ')[1] ?? '')} ${clock(e.t)}</time><span>${esc(e.reason)}</span><b class="${e.delta < 0 ? 'neg' : 'pos'}">${e.delta < 0 ? '−' : '+'}${cr(Math.abs(e.delta))}</b></div>`).join('');

    const warnings = this.#endingWarnings(state);
    const left = section('Bills due', billRows.join('')) + section('Debts', debtHtml) + (forecast ? section('Forecast to Restday noon', forecastHtml) : '');
    const right = section('This sixday', weekHtml) + section('Latest', recent || '<p class="muted">No entries yet.</p>');
    return [`${warnings}<div class="cols"><div class="col">${left}</div><div class="col">${right}</div></div>`,
      `<b class="big-credits">${esc(money?.text ?? cr(state.credits ?? 0))}</b>${money?.debt ? ` · owed ${esc(money.debtText ?? cr(money.debt))}` : ''} · ${esc(dateLine(t))} ${clock(t)}`];
  }

  /** The escalating warnings that telegraph an ending (§9.3), shared by the ledger and the journal. */
  #endingWarnings(state) {
    const out = [];
    const collapses = state.body?.collapses ?? [];
    const recent = collapses.filter((c) => state.t - c <= 12 * 24).length;
    const hospital = state.debts?.hospital ?? 0;
    if (hospital >= 1500 && collapses.length) out.push('The hospital debt is past 150 cr. Another collapse would be the last one.');
    else if (hospital >= 1000) out.push('The hospital debt is climbing toward 150 cr. Past that, a collapse is not survivable on paper.');
    if (recent >= 2) out.push(`Two collapses in twelve days. A third would be the end of it.`);
    else if (recent === 1) out.push('You collapsed once already in the last twelve days. The body keeps count.');
    const debt = safe(() => select.money(state)?.debt, 0) ?? 0;
    // The sim's own test (rent in arrears or under notice is still an address; a sealed door is not).
    const unhoused = !safe(() => hasAddress(state), true);
    if (unhoused && debt > 2000) out.push('Unhoused and more than 200 cr in debt. Six mornings of this and the Emigration Bureau will settle it for you.');
    else if (unhoused) out.push('No address the Exchange will accept. It offers only day labour to people without one.');
    return out.length ? `<div class="warnings">${out.map((w) => `<p>${esc(w)}</p>`).join('')}</div>` : '';
  }

  // --- Journal (J) ----------------------------------------------------------------------------------

  journalHtml(state) {
    const hints = safe(() => select.hints(state), []) ?? [];
    const arcs = safe(() => select.arcs(state), []) ?? [];
    const hintHtml = hints.length ? `<ul class="hints">${hints.map((h) => `<li>${esc(asLine(h))}</li>`).join('')}</ul>` : '';
    const arcHtml = arcs.map((a) => {
      const steps = Math.max(1, a.steps ?? 1);
      const progress = clamp(a.progress ?? 0, 0, steps);
      const pips = steps > 1 ? `<span class="pips">${Array.from({ length: steps }, (_, i) => `<i class="${i < progress ? 'on' : ''}"></i>`).join('')}</span>` : '';
      const note = a.note ?? a.desc ?? a.text ?? a.detail ?? '';
      return `<div class="arc ${a.done ? 'done' : progress > 0 ? 'going' : ''}"><div class="arc-head"><b>${esc(a.title)}</b>${pips}${a.done ? '<span class="tag good">done</span>' : ''}</div>${note ? `<small>${esc(note)}</small>` : ''}</div>`;
    }).join('');

    // Milestones: finished arcs, and the hard days.
    const milestones = [];
    for (const [id, g] of Object.entries(state.goals ?? {})) {
      if (g?.done) milestones.push({ t: g.doneAt ?? 0, text: arcs.find((a) => a.id === id)?.title ?? id });
    }
    for (const c of state.body?.collapses ?? []) milestones.push({ t: c, text: 'Collapsed. Woke at the Sector Hospital.', bad: true });
    if (state.job?.certificate) milestones.push({ t: null, text: 'Holds the clerical certificate.' });
    for (const entry of state.journal ?? []) milestones.push({ t: entry.t ?? null, text: entry.text ?? String(entry), story: true });
    milestones.sort((a, b) => (b.t ?? -1) - (a.t ?? -1));
    const milestoneHtml = milestones.length
      ? milestones.map((m) => `<div class="milestone ${m.bad ? 'bad' : ''} ${m.story ? 'story' : ''}">${m.t != null ? `<time>${esc(dateLine(m.t))}</time>` : ''}<span>${esc(m.text)}</span></div>`).join('')
      : '<p class="muted">Nothing yet that anyone would write down. That is most lives, most days.</p>';

    // People you know.
    const people = Object.values(NPCS).filter((def) => !def.minor);
    const known = people.filter((def) => {
      const s = state.npcs?.[def.id];
      return s && (s.lastTalkDay != null || (s.regard ?? 0) > (def.regardStart ?? 20));
    });
    const personHtml = (def) => {
      const s = state.npcs?.[def.id] ?? {};
      const regard = Math.round(s.regard ?? 0);
      const where = (def.schedule ?? []).map((e) => `${PLACES[e.placeId]?.name ?? e.placeId} ${pad2(e.from)}–${pad2(e.to)}`).filter((v, i, a) => a.indexOf(v) === i).join('; ');
      const stories = s.flags?.stories ?? s.stories;
      return `<div class="person"><div class="p-head"><b>${esc(def.name)}</b><span>${esc(def.role ?? '')}</span><em>${regard}</em></div>
        ${bar(regard, 'regard', [40, 60])}<small>${esc(where)}${s.lastTalkDay != null ? ` · last spoke on day ${s.lastTalkDay}` : ''}</small>
        ${Array.isArray(stories) && stories.length ? `<div class="stories">${stories.map((st) => `<p>${esc(asLine(st))}</p>`).join('')}</div>` : ''}</div>`;
    };
    const unmet = people.length - known.length;
    const peopleHtml = (known.map(personHtml).join('') || '<p class="muted">You know faces. You have not yet made any of them a name.</p>')
      + (unmet > 0 ? `<p class="muted">${unmet} more on your rounds you have not really spoken to.</p>` : '');

    // Life stats.
    const s = state.stats ?? {};
    const days = Math.floor(state.t / 24) + 1;
    const stats = [
      ['Days', days], ['Shifts worked', s.shifts ?? 0], ['Earned', cr(s.earned ?? 0)], ['Spent', cr(s.spent ?? 0)],
      ['Nights at home', s.nightsHome ?? 0], ['Rent paid on time, running', s.rentStreak ?? 0],
      ['People passed', big(Math.round(s.peoplePassed ?? 0))], ['Spoken to', s.spokenTo ?? 0], ['Travelled', `${(s.kmTravelled ?? 0).toFixed(1)} km`],
    ];
    const statHtml = stats.map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><b>${esc(String(v))}</b></div>`).join('');

    const warnings = this.#endingWarnings(state);
    const left = section('Things on my mind', `${hintHtml}${arcHtml}`) + section('Milestones', milestoneHtml);
    const right = section('People', peopleHtml) + section('A life, so far', statHtml);
    return [`${warnings}<div class="cols"><div class="col">${left}</div><div class="col">${right}</div></div>`,
      `${esc(state.name)} · ${esc(dateLine(state.t))} · ${esc(TIME.yearLabel)}`];
  }

  // --- News (N) -------------------------------------------------------------------------------------

  newsHtml(state) {
    const news = [...(state.news ?? [])].reverse();
    const column = (tier) => {
      const items = news.filter((n) => (n.tier ?? 'row') === tier);
      const body = items.length
        ? items.map((n) => `<article class="news-item"><time>${esc(dateLine(n.t ?? 0))} ${clock(n.t ?? 0)}</time><p>${esc(n.text)}</p></article>`).join('')
        : `<p class="muted">${tier === 'wire' ? 'The wire is quiet. Somewhere a ministry is drafting.' : tier === 'bulletin' ? 'No bulletins. The sector runs, or seems to.' : 'The board is bare but for pin holes.'}</p>`;
      return `<div class="news-col tier-${tier}"><h3>${esc(TIER[tier])}</h3>${body}</div>`;
    };
    // What is in effect now (world events).
    const events = EVENT_DATA.EVENTS ?? {};
    const active = (state.world?.active ?? []).map((a) => {
      const def = events[a.id];
      const until = a.untilH != null ? ` · until ${dateLine(a.untilH).split(' · ')[1] ?? ''} ${clock(a.untilH)}` : '';
      return `<div class="in-effect"><b>${esc(def?.title ?? def?.name ?? humanize(a.id))}</b><span>${esc(def?.board ?? '')}${esc(until)}</span></div>`;
    }).join('');
    return [`${active ? `<div class="effects">${active}</div>` : ''}<div class="news-cols">${column('wire')}${column('bulletin')}${column('row')}</div>`,
      'The Imperial wire, the Ostrevane sector bulletin, and what people pin up on Tallow Row.'];
  }
}

function asLine(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  return value.text ?? value.title ?? value.label ?? '';
}

function pad2(hour) {
  const h = Math.floor(hour);
  const m = Math.round((hour - h) * 60);
  return `${String(h).padStart(2, '0')}${m ? `:${String(m).padStart(2, '0')}` : ''}`;
}

function humanize(id) {
  const words = String(id).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export { TITLES };
