// Items and garments (§6.4). Owner after the skeleton: P2.
// Prices are list prices in cr; read them only through economy.price(state, itemId, vendorId), which
// applies VENDORS overrides, world.mods.price[tag] and the stall markup.
//
// ItemDef: { id, name, kind: 'food'|'drink'|'tool'|'medicine'|'consumable', price, tags, effects, keepsDays,
//   stack, eatMinutes, desc, onSpot?, treats?, uses? }
// GarmentDef: { id, name, norm: 'ostrevane'|'kessendine'|'work', price, wear, clean, colour }

const food = (id, name, price, tags, effects, keepsDays, desc, extra = {}) => ({
  id, name, kind: 'food', price, tags, effects, keepsDays, stack: 20, eatMinutes: 5, desc, ...extra,
});
const thing = (id, name, kind, price, desc, extra = {}) => ({
  id, name, kind, price, tags: [], effects: {}, keepsDays: null, stack: 20, eatMinutes: 0, desc, ...extra,
});

export const ITEMS = {
  yeastCake: food('yeastCake', 'Yeast cake', 1.5, ['yeast'], { food: 18 }, 4, 'Dense, faintly sour, and the same every day.'),
  spicedLoaf: food('spicedLoaf', 'Spiced loaf', 3, ['yeast'], { food: 26 }, 4, 'Yeast with ambition: there is pepper in it.'),
  worksSlop: food('worksSlop', 'Works slop', 2, ['yeast'], { food: 24 }, 0, 'Eaten standing up, from a bowl you hand back.',
    { onSpot: true, eatMinutes: 10 }),
  noodleBowl: food('noodleBowl', 'Algae noodle bowl', 4, ['algae'], { food: 32, sleep: 3 }, 0, "Pell's broth, hot enough to sit over.",
    { onSpot: true, eatMinutes: 20 }),
  proteinSkewer: food('proteinSkewer', 'Cultured protein skewer', 7, ['protein'], { food: 30 }, 1, 'Grown in a vat not unlike yours.'),
  greensPouch: food('greensPouch', 'Greens pouch', 5, ['greens'], { food: 14, health: 3 }, 2, 'Actual leaves. They wilt if you wait.'),
  algaePaste: food('algaePaste', 'Algae paste tube', 2.5, ['algae'], { food: 20 }, 8, 'Green, salty, keeps forever, tastes like it.'),
  steamedDumplings: food('steamedDumplings', 'Steamed dumplings', 6, ['protein'], { food: 34 }, 0,
    'Six to a basket, pleated by someone who has pleated a million. Eaten at the counter, off a paper square.',
    { onSpot: true, eatMinutes: 15 }),
  cressRoll: food('cressRoll', 'Cress roll', 5.5, ['greens'], { food: 16, health: 3 }, 2,
    'Pressed grain and cress, rolled in a leaf and tied. Travels in a pocket for a day or two.'),
  doleBar: food('doleBar', 'Dole bar', 0, ['protein'], { food: 22 }, 2, 'Stamped with the Provender Ministry seal.'),
  sealedWater: thing('sealedWater', 'Sealed water 0.5 L', 'drink', 1.5, 'Safe, sealed and overpriced.',
    { effects: { water: 15 }, litres: 0.5, eatMinutes: 1 }),
  purifier: thing('purifier', 'Purifier strip', 'consumable', 1, 'The next 4 L you draw are safe.', { litres: 4 }),
  flask2: thing('flask2', '2-litre flask', 'tool', 5, 'Doubles what you can carry.', { flaskCap: 2, stack: 1 }),
  maskFrame: thing('maskFrame', 'Filter mask', 'tool', 6, 'Takes a cartridge. Fogs at the edges.', { stack: 1 }),
  cartridge: thing('cartridge', 'Mask cartridge', 'consumable', 3, 'Sixteen masked hours. Fitting takes a minute.',
    { maskHours: 16, useMinutes: 1 }),
  soap: thing('soap', 'Soap cake', 'consumable', 1, 'Four trough washes.', { uses: 4 }),
  mendKit: thing('mendKit', 'Mending kit', 'tool', 4, 'Needle, thread, patches: five repairs.', { uses: 5 }),
  blackoutShade: thing('blackoutShade', 'Blackout shade', 'tool', 4, 'For sleeping while the panels shine.', { stack: 1 }),
  salts: thing('salts', 'Rehydration salts', 'medicine', 2, 'Treats gut fever.', { treats: 'gutFever' }),
  salve: thing('salve', 'Salve', 'medicine', 4, 'Treats skin rash.', { treats: 'skinRash' }),
  lungTonic: thing('lungTonic', 'Lung tonic', 'medicine', 6, 'Takes a day off the grey cough.', { treats: 'greyCough' }),
};

export const GARMENTS = {
  usedTunic: { id: 'usedTunic', name: 'Used tunic', norm: 'ostrevane', price: 7, wear: 50, clean: 60, colour: '#7d6f5e' },
  plainTunic: { id: 'plainTunic', name: 'Plain tunic', norm: 'ostrevane', price: null, wear: 45, clean: 70, colour: '#6b7480' },
  workGreys: { id: 'workGreys', name: 'Work greys', plural: true, norm: 'work', price: 14, wear: 100, clean: 100, colour: '#5c5f63' },
  ductCoverall: { id: 'ductCoverall', name: 'Duct coverall', norm: 'work', price: 12, wear: 100, clean: 100, colour: '#8a4b2c' },
  collarSuit: { id: 'collarSuit', name: 'Kessendine collar suit', norm: 'kessendine', price: 58, wear: 100, clean: 100, colour: '#26324f' },
};

// Per-vendor list prices that differ from ITEMS[id].price (vendor id = the hotspot id selling it).
export const VENDORS = {
  brannoch: {},
  pell: {},
  ragExchange: {},
  apothecary: {},
  kiosk: { yeastCake: 2.0, cartridge: 3.5 },
  canteen: {},
  growers: { greensPouch: 3 },
  waterSeller: { sealedWater: 1.2 },
  outfitter: {},
  teaKiosk: { spicedLoaf: 4.5, sealedWater: 2 },
  steamCounter: {},
  provisionHall: {},
};

export function isGarment(id) {
  return id in GARMENTS;
}

/** Item or garment def by id, or null. */
export function itemDef(id) {
  return ITEMS[id] ?? GARMENTS[id] ?? null;
}
