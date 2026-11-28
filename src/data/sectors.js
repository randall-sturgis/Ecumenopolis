// Sector names, offices, Ring Line stops, far landmarks and map seeds (§7.4, §8.5). Owner: P3.
// Every name here is original. Never use a name from the originality blocklist (test/originality.test.js).
// Pure data plus deterministic derivations; no randomness at import time beyond fixed hashes.

export const HOME_SECTOR = 'Ostrevane';

// The planet's sectors, as the news wire and the map know them. Ostrevane is first; order is stable
// (the map seeds its Voronoi cells from this list).
export const SECTORS = [
  'Ostrevane', 'Kessendine', 'Marrow Reach', 'Sennet', 'Hask Bend', 'Varrowfield', 'Thale Commons',
  'Orlen Deep', 'Pashendry', 'Caddamore', 'Vesk Highways', 'Orme Deep', 'Gravenmark', 'Low Cantor',
  'Anseline', 'Tessaly Rise', 'Quorne', 'Brackwater', 'Ilmarren', 'Dunhollow', 'Sefton Arch', 'Ketterlin',
  'Amberlode', 'Calloway Deep', 'Corrance', 'Drummel', 'Elsby Vault', 'Fennick Cross', 'Galloran',
  'Harrowgate Low', 'Istrel', 'Jessamine Reach', 'Korvath', 'Lissom Basin', 'Mallowmere', 'Nethercote',
  'Oskarry', 'Pennant Shelf', 'Quillan', 'Tamberlane', 'Ullswick', 'Vantry', 'Wendle Cross', 'Yarrowdeep',
  'Zennor High', 'Ashcombe', 'Belhaven Deep', 'Carrow Steps', 'Delvane', 'Esk Terrace', 'Farrowline',
  'Glimmerden', 'Hollin Arc', 'Ivory Stair', 'Jarrel', 'Kestrin', 'Lammergate', 'Mirefield', 'Norrow',
  'Ostley Rise', 'Plover Deep', 'Quell', 'Ravenspur', 'Saltire', 'Thrush Commons', 'Umber Reach',
  'Vellacott', 'Wexmoor', 'Yelland', 'Aldermoor', 'Brindle', 'Dapplemere', 'Ebbing Deep', 'Fallowfield',
  'Gantry Wells', 'Halberd', 'Inchcastle', 'Juniper Shelf', 'Kilnsey', 'Larchmont Deep', 'Merrow',
  'Nantle', 'Orrery Cross', 'Quarrendon', 'Rillstone', 'Stannary', 'Tidewell', 'Underhallow', 'Vossmark',
  'Welland Deep', 'Yewbridge', 'Ardent Vale', 'Bastion Ring', 'Cinderhall', 'Dovecote Deep', 'Eastlow',
  'Ferrous Bend', 'Gloaming Reach', 'Ingle', 'Jessop Deep', 'Kelderwick', 'Lowmarsh', 'Meridian Steps',
  'Nightjar', 'Pewter Hill', 'Quayline', "Scrivener's Reach", 'Threnody', 'Verdigris', 'Windle',
  'Yarrow Commons', 'Coldharbour', 'Ember Deep', 'Hessary', 'Lanthorn', 'Mossgiel', 'Netherby', 'Oriel Reach',
  'Penrose Deep', 'Quintain', 'Rookery Arch', 'Sable Commons', 'Tolland', 'Ashgrove Deep', 'Bellweather',
  'Copperline', 'Dunmore Stair', 'Eversholt', 'Fathom Reach', 'Greystoke Low', 'Hallam Vault', 'Isenmark',
  'Kestrel Commons', 'Lockhaven', 'Marlpit', 'Orsk Highways', 'Pallister', 'Ruddock', 'Sorrel Deep',
  'Teasel Arch', 'Vinmoor', 'Whinstone', 'Ystrad Low',
];

// Offices of state, as named on the wire and the bulletins.
export const OFFICES = [
  'the Hydraulic Board', 'the Provender Ministry', 'the Bureau of Ventilation', 'the Chamber of Provisions',
  'the Office of Panels and Hours', 'the Imperial Occupation Registry', 'the Emigration Bureau',
  'the Board of Ways and Belts', 'the Sanitary Commission', 'the Registry of Residence',
  'the Chancery of Weights', 'the Bureau of Heat Rejection', 'the Office of the Census',
  'the Commission for Outworld Grain', 'the Wardens of the Ring Line', 'the Bureau of Lost Property',
];

export const IMPERIAL_DISTRICT = 'the Palatine Reach';

// Worlds and regions of the Empire the wire mentions (all invented).
export const WORLDS = [
  'the Outer Arc', 'Velmarch', 'Seventh Coldward', 'Ossary Prime', 'the Lindqvist Spur', 'Harrow Minor',
  'the Gant Reaches', 'Thessaly Beyond', 'Corrow IV', 'the Amber Drift', 'Pallas Wend', 'the Tallis Cluster',
  'Mereth', 'the Long Fringe', 'Quorvane', 'Sallis Tertius', 'the Westward Hundred', 'Ebbeth',
];

// Residents' first names for the row noticeboard (never a named NPC).
export const RESIDENT_NAMES = [
  'Ansa', 'Bevin', 'Coll', 'Dimmet', 'Essa', 'Farrow', 'Gil', 'Hanne', 'Ivo', 'Jessa', 'Kell', 'Lune',
  'Marit', 'Nob', 'Orla', 'Pim', 'Quen', 'Rosk', 'Sabeth', 'Tam', 'Ulla', 'Venn', 'Wim', 'Yora',
];

// The player's five usable Ring Line stops, by stop number (stop 1 is Cantle Junction).
export const MY_STOPS = [
  { stop: 1, name: 'Cantle Junction', placeId: 'junction' },
  { stop: 2, name: 'Exchange Plaza', placeId: 'exchange' },
  { stop: 3, name: 'Marrow Reach', placeId: 'vatWorks' },
  { stop: 4, name: 'Greenlit Terraces', placeId: 'terraces' },
  { stop: 6, name: 'Kessendine Gate', placeId: 'kessGate' },
];

// Sectors the news may name as somewhere else: not your own (Ostrevane, Kessendine), and not a name you
// know as a local district or stop (Marrow Reach is the works district, Sennet the Overlook's spire).
const LOCAL_NAMES = ['Ostrevane', 'Kessendine', 'Marrow Reach', 'Sennet'];
export const FAR_SECTORS = SECTORS.filter((name) => !LOCAL_NAMES.includes(name) && !MY_STOPS.some((s) => s.name === name));

// The 140 stops of the Ostrevane Ring Line, in order from Cantle Junction. Local station names, plus the
// gates where the ring touches a neighbouring sector. DESIGN: the board-only destinations named in §7.2
// (Orme Deep 6.1 cr, Caddamore TRANSIT PERMIT, the Palatine Reach AUTHORISED PERSONS ONLY) are stops here.
const STOP_NAMES = [
  'Cantle Junction', 'Exchange Plaza', 'Marrow Reach', 'Greenlit Terraces', 'Hask Bend', 'Kessendine Gate',
  'Ninth Crossway', 'Pellory Cross', 'Tinmarket', 'Varrowfield Gate', 'Sallet Steps', 'Coldwell',
  'Orlen Deep Gate', 'Brightwater Basin', 'Heddle Square', 'Low Cantor', 'Mattock Row', 'Thale Commons',
  'Gannet Arch', 'Sennet Spire', 'Furrow Lane', 'Quorne Gate', 'Lampwick', 'Orme Deep',
  'Second Reservoir', 'Hob Street', 'Anseline Gate', 'Carder Hall', 'Wicket Deep', 'Plumbline',
  'Old Smelters', 'Gravenmark Gate', 'Ninefold Stair', 'Ash Market', 'Tessaly Rise', 'Bellfounders',
  'Corbel Cross', 'Dunhollow Gate', 'Greywater', 'Hundred Doors', 'Inkwell', 'Jessamine Gate',
  'Kettle Row', 'Long Gallery', 'Millrace', 'Northern Sumps', 'Oakum Steps', 'Pashendry Gate',
  'Quarter Bell', 'Ropewalk', 'Salter Deep', 'Tanner Cross', 'Underbridge', 'Vesk Highways',
  'Weir Street', 'Yardarm', 'Brackwater Gate', 'Cistern Hall', 'Drover Steps', 'Eel Market',
  'Fuller Row', 'Glazier Arch', 'Hask Upper', 'Ironmonger', 'Juniper Shelf', 'Ketterlin Gate',
  'Lantern Steps', 'Midway', 'Nailer Cross', 'Opposite Junction', 'Pumphouse', 'Quillan Gate',
  'Reedbed', 'Seventh Crossway', 'Thimble Row', 'Upper Cisterns', 'Vintner Hall', 'Wheelwright',
  'Caddamore', 'Ilmarren Gate', 'Brazier Row', 'Chandler Deep', 'Dyer Steps', 'Ewer Street',
  'Fletcher Cross', 'Galloran Gate', 'Hosier Arch', 'Ivory Stair', 'Joiner Row', 'Kiln Street',
  'Loom Hall', 'Mercer Deep', 'Needle Cross', 'Orrery Cross', 'Pewterer Steps', 'Quayline',
  'Ratchet Row', 'Sefton Arch', 'Tallyman', 'Usher Street', 'Vane Deep', 'Wainwright',
  'Yeoman Cross', 'The Palatine Reach', 'Anchor Steps', 'Bargeman', 'Cooper Row', 'Distaff Hall',
  'Eastern Sumps', 'Ferrier Cross', 'Gauger Deep', 'Harrowgate Low', 'Islet Row', 'Jessop Deep',
  'Kestrin Gate', 'Lath Street', 'Mallowmere', 'Nethercote Gate', 'Oriel Reach', 'Pargeter Row',
  'Quintain', 'Riveter Deep', 'Saddler Cross', 'Thatcher Steps', 'Umber Reach', 'Verger Hall',
  'Weaver Row', 'Yarrowdeep Gate', 'Bellweather', 'Coldharbour', 'Draper Cross', 'Ember Deep',
  'First Crossway', 'Grainstore', 'Hessary Gate', 'Inner Junction', 'Lockhaven', 'Last Lamp',
  'Moss Row', 'Cantle Upper',
];

/** Stops along the ring from stop 1 (the ring is closed, so it is the shorter way round). */
export function ringDistance(stop) {
  const i = stop - 1;
  return Math.min(i, STOP_NAMES.length - i);
}

/** Fare in cr for a ride of `d` stops: 1 for 1–3, 2 for 4–6, then 1.5 + 0.2 per stop (Orme Deep, 23 stops: 6.1). */
export function fareFor(d) {
  if (d <= 0) return 0;
  if (d <= 3) return 1;
  if (d <= 6) return 2;
  return Math.round((1.5 + 0.2 * d) * 10) / 10;
}

// Stops that need more than a fare. Everything else shows its fare, greyed.
const STOP_NOTES = {
  'Caddamore': 'TRANSIT PERMIT',
  'The Palatine Reach': 'AUTHORISED PERSONS ONLY',
  'Sennet Spire': 'SPUR ONLY · VIA EXCHANGE PLAZA',
  'Northern Sumps': 'WORKS PASSES ONLY',
  'Eastern Sumps': 'WORKS PASSES ONLY',
  'Upper Cisterns': 'HYDRAULIC BOARD STAFF',
  'Varrowfield Gate': 'TRANSIT PERMIT',
  'Gravenmark Gate': 'TRANSIT PERMIT',
  'Ilmarren Gate': 'TRANSIT PERMIT',
  'Kestrin Gate': 'TRANSIT PERMIT',
  'Hessary Gate': 'TRANSIT PERMIT',
  'Second Reservoir': 'CLOSED · BELT RESURFACING',
  'Last Lamp': 'NO SERVICE AFTER 22:00',
  'Opposite Junction': 'INTERCHANGE · OUTER RING',
};

function stopSector(name) {
  const base = name.replace(/ Gate$/, '');
  return SECTORS.includes(base) && base !== HOME_SECTOR ? base : HOME_SECTOR;
}

/** 140 Ring Line stops: { stop, name, sector, placeId, note, fare, distance }. Yours have a placeId. */
export const RING_STOPS = STOP_NAMES.map((name, i) => {
  const stop = i + 1;
  const mine = MY_STOPS.find((s) => s.stop === stop);
  const distance = ringDistance(stop);
  const fare = fareFor(distance);
  if (mine) return { stop, name: mine.name, sector: stopSector(mine.name), placeId: mine.placeId, note: null, fare, distance };
  const note = STOP_NOTES[name] ?? `${fare.toFixed(1)} cr`;
  return { stop, name, sector: stopSector(name), placeId: null, note, fare: STOP_NOTES[name] ? null : fare, distance };
});

/** The board's line for a stop, e.g. "24 · Orme Deep · 6.1 cr". */
export function boardLine(stopDef) {
  return `${stopDef.stop} · ${stopDef.name} · ${stopDef.placeId ? 'YOUR STOP' : stopDef.note}`;
}

// Far landmarks the Overlook telescope can find, with a line for each (distance in km).
export const LANDMARKS = [
  { name: 'the Palatine Reach', km: 3140, text: 'a glint on the horizon that the telescope makes into a slightly larger glint. Somewhere under it, the Emperor is having a day.' },
  { name: 'the heat towers of Orme Deep', km: 212, text: 'nine towers breathing white plumes into the sky, slow as sleepers. Every breath is a sector\'s waste heat, going up.' },
  { name: 'the Caddamore airship mast', km: 96, text: 'a mast with three long craft nosed to it like fish at a feeder. One of them has its lights on. Someone is boarding.' },
  { name: 'the Vesk Highways interchange', km: 58, text: 'a knot of roofed roads, each as wide as Tallow Row, crossing over one another on pylons. Nothing on them moves fast enough to see.' },
  { name: 'Sennet Spire\'s own shadow', km: 0.4, text: 'the spire you are standing in, thrown across forty kilometres of domes. It moves while you watch, if you are patient.' },
  { name: 'the Kessendine record towers', km: 31, text: 'pale stacks with every window lit the same white. You count four hundred windows on one face and stop counting.' },
  { name: 'the great dome of Tessaly Rise', km: 140, text: 'a dome so large it has its own weather on top: a small grey cloud parked on it like a hat.' },
  { name: 'a weather station on the dome skin', km: 7, text: 'a hut on the outside of the world, with a ladder and a door and a person sitting in the door, eating something.' },
];

// Map ladder (§7.4): seeds and the figures in its footers.
export const MAP = {
  seed: 1207,
  sectors: 800,
  ostrevaneKm: 60,
  levels: 140,
  playerLevel: -62,
  roundsKm2: 3,
  roofedKm2: 194000000,
  worlds: 25000000,
  planetCircumferenceKm: 64000,
};
