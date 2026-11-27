// Sector names, Ring Line stops and map seeds (§7.4, §8.5). Owner: P3 — stub from skeleton (P3 brings the
// list to ≥ 120 original names). Never use a name from the originality blocklist.

export const HOME_SECTOR = 'Ostrevane';

export const SECTORS = [
  'Ostrevane', 'Kessendine', 'Marrow Reach', 'Sennet', 'Hask Bend', 'Varrowfield', 'Thale Commons',
  'Orlen Deep', 'Pashendry', 'Caddamore', 'Vesk Highways', 'Orme Deep', 'Gravenmark', 'Low Cantor',
  'Anseline', 'Tessaly Rise', 'Quorne', 'Brackwater', 'Ilmarren', 'Dunhollow', 'Sefton Arch', 'Ketterlin',
];

export const OFFICES = ['the Hydraulic Board', 'the Provender Ministry', 'the Bureau of Ventilation', 'the Chamber of Provisions'];

export const IMPERIAL_DISTRICT = 'the Palatine Reach';

// The player's five usable Ring Line stops, by stop number (stop 1 is Cantle Junction).
export const MY_STOPS = [
  { stop: 1, name: 'Cantle Junction', placeId: 'junction' },
  { stop: 2, name: 'Exchange Plaza', placeId: 'exchange' },
  { stop: 3, name: 'Marrow Reach', placeId: 'vatWorks' },
  { stop: 4, name: 'Greenlit Terraces', placeId: 'terraces' },
  { stop: 6, name: 'Kessendine Gate', placeId: 'kessGate' },
];

/** 140 Ring Line stops; ones beyond the player's own get a fare or a permit note. Deterministic. */
export const RING_STOPS = Array.from({ length: 140 }, (_, i) => {
  const mine = MY_STOPS.find((s) => s.stop === i + 1);
  if (mine) return { stop: i + 1, name: mine.name, placeId: mine.placeId, note: null };
  const name = `${SECTORS[i % SECTORS.length]}${i >= SECTORS.length ? ` ${Math.floor(i / SECTORS.length) + 1}` : ''}`;
  const note = i % 3 === 0 ? 'PERMIT' : `${(2 + (i % 17) * 0.3).toFixed(1)} cr`;
  return { stop: i + 1, name, placeId: null, note };
});

export const MAP = { seed: 1207, sectors: 800, ostrevaneKm: 60, levels: 140 };
