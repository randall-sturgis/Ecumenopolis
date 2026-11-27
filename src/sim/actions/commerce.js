// Owner: P2 — stubs from skeleton.
import { stub } from './registry.js';
import { itemDef } from '../../data/items.js';
import { price } from '../economy.js';

stub('buy', {
  label: (state, ctx) => `Buy ${itemDef(ctx.arg)?.name ?? ctx.arg ?? 'something'}`,
  costCr: (state, ctx) => (ctx.arg ? price(state, ctx.arg, ctx.hotspotId) : 0),
  detail: (state, ctx) => {
    const fx = itemDef(ctx.arg)?.effects ?? {};
    const parts = Object.entries(fx).map(([k, v]) => `${k[0].toUpperCase()}${k.slice(1)} ${v >= 0 ? '+' : ''}${v}`);
    return parts.join(', ') || undefined;
  },
});
stub('sell:garment', { label: 'Sell a garment' });
stub('dole:queue', { label: 'Queue for the dole' });
stub('lender:borrow', { label: 'Borrow 30 cr' });
stub('lender:repay', { label: 'Repay the lender' });
stub('shelf:open', { label: 'Open the shelf' });
