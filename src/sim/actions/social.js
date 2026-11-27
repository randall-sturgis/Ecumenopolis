// Owner: P3 — stubs from skeleton.
import { stub } from './registry.js';
import { NPCS } from '../../data/npcs.js';

const nameOf = (id) => NPCS[id]?.name ?? 'them';

stub('talk', { label: (state, ctx) => `Talk to ${nameOf(ctx.arg ?? ctx.npcId)}` });
stub('favour', { label: (state, ctx) => `Ask ${nameOf(ctx.arg ?? ctx.npcId)} a favour` });
stub('dice', { label: 'Join the dice game' });
stub('coin:drop', { label: 'Drop a coin' });
stub('read:board', { label: 'Read the board' });
stub('read:news', { label: 'Read the news' });
stub('read:plaque', { label: 'Read the plaque' });
stub('telescope', { label: 'Look through the telescope' });
stub('card:choose', { label: 'Choose', allowDuringCard: true, allowWhileBusy: true });
stub('upperside:enter', { label: 'Go up through the hatch' });
