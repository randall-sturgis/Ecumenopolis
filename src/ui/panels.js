// Owner: P7 — stub from skeleton (a placeholder panel per name; the real pockets/tally/ledger/journal/news are P7's).

const TITLES = {
  pockets: 'Pockets',
  tally: 'Tally',
  ledger: 'Ledger',
  journal: 'Journal',
  news: 'News',
};

const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * The big panels (Tab pockets, T tally, L ledger, J journal, N news). One is open at a time.
 * API: open(name), close(), toggle(name), isOpen, current, render() (called by ui.update while open).
 */
export class Panels {
  constructor(game, root) {
    this.game = game;
    this.current = null;
    this.element = document.createElement('div');
    this.element.className = 'panel';
    this.element.id = 'panel-main';
    this.element.hidden = true;
    this.element.innerHTML = `
      <div class="panel-head"><h2 data-title></h2><button class="close" data-close-panel>Esc</button></div>
      <div class="panel-body" data-body></div>`;
    root.append(this.element);
    this.element.querySelector('[data-close-panel]').addEventListener('click', () => this.close());
    this.dirty = true;
  }

  get isOpen() {
    return this.current !== null;
  }

  open(name) {
    this.current = name;
    this.element.hidden = false;
    this.element.querySelector('[data-title]').textContent = TITLES[name] ?? name;
    this.dirty = true;
    this.render();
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

  /** Redraw the open panel's body. Cheap enough to call a few times a second. */
  render() {
    if (!this.current || !this.dirty) return;
    this.dirty = false;
    const state = this.game.sim;
    const lines = [`(The ${TITLES[this.current] ?? this.current} panel is not built yet.)`];
    if (state && this.current === 'tally') {
      for (const [id, value] of Object.entries(state.needs ?? {})) lines.push(`${id}: ${Math.round(value)}`);
    }
    if (state && this.current === 'news') {
      for (const item of (state.news ?? []).slice(-6).reverse()) lines.push(`${item.tier}: ${item.text}`);
    }
    this.element.querySelector('[data-body]').innerHTML = lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
  }
}
