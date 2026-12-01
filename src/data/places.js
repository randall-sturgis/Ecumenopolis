// The place graph (§7). One PlaceDef per place, keyed by id. Pure data.
// Owner after the skeleton: P3 owns text and tuning (observe, labels, census, vistas); P4–P6 may add
// params for their own builders. Ids, exits, entries, hotspots and action strings are the contract.
//
// Exit fields: id, to, entry, label, mode ('walk'|'lift'|'express'|'freight'), minutes, fare (cr),
//   requires (a requirement id or a list of them, see registry.checkRequirement), reason (shown when a
//   requirement fails, instead of the generic one), locked (a permanent reason string), stop (Ring Line
//   stop number), hollow (the ride passes the Great Hollow window), schedule (clock to judge `hours:`
//   requirements by, if not the place's own).
// Hotspot fields: id, label, actions (action strings, `id:arg`), hours ([open, close], local; omitted =
//   always open), days (weekday indices it opens on; omitted = every day).
// NPC schedules (data/npcs.js) use hotspot or entry ids here as their spots.

const STALLS = [5, 22];

export const PLACES = {
  // --- 1. The cell ------------------------------------------------------------------------------
  cell: {
    id: 'cell', name: 'Cell 4417-K', sector: 'ostrevane', level: -62, district: 'Hive 12',
    builder: 'cell', params: { width: 1.8, depth: 2.4, height: 2.3, palette: 'ostrevane', fixedCamera: true },
    aq: 60, rushAq: 0, heat: 1.0, dressNorm: 'ostrevane', lightSchedule: 'ostrevane',
    census: { label: 'in Hive 12', value: 38416 },
    crowd: { peak: 0, night: 0, far: 0 },
    ambience: { drone: 0.5, vent: 0.7, crowd: 0.15, reverb: 0.2, depth: 62 },
    observe: 'Cell 4417-K: one point eight metres by two point four, a lock that works, a shelf, and a vent register that rattles when the trunk breathes. Through the left wall someone is practising the same four notes on a horn. Above and below, thirty-eight thousand doors like this one, and behind every one of them somebody deciding what to let slide.',
    entries: ['start', 'fromHive'],
    exits: [
      { id: 'door', to: 'hive', entry: 'fromCell', label: 'Door to the gallery', mode: 'walk', minutes: 0.5 },
    ],
    hotspots: [
      { id: 'bunk', label: 'Bunk', actions: ['sleep'] },
      { id: 'shelf', label: 'Shelf', actions: ['shelf:open', 'eat'] },
      { id: 'hook', label: 'Clothes hook', actions: ['outfit:change', 'mend:kit'] },
      { id: 'terminal', label: 'Cell terminal', actions: ['terminal:bills', 'rent:pay', 'rent:prepay', 'read:news', 'study'] },
      { id: 'vent', label: 'Vent register', actions: ['observe:vent'] },
    ],
    vistas: [],
  },

  // --- 2. The hive well -------------------------------------------------------------------------
  hive: {
    id: 'hive', name: 'Hive 12 Well', sector: 'ostrevane', level: -62, district: 'Hive 12',
    builder: 'well',
    params: { palette: 'ostrevane', diameter: 30, ringWidth: 4, levelPitch: 4, topLevel: -20, bottomLevel: -140,
      rings: 120, arcLength: 50, stubLength: 12, playerDoor: '4417-K', sign: 'HIVE 12 · 38,416 RESIDENTS · AIR GRADE C' },
    aq: 52, rushAq: -6, heat: 1.0, dressNorm: 'ostrevane', lightSchedule: 'ostrevane', corridor: true,
    census: { label: 'residents in Hive 12', value: 38416 },
    crowd: { peak: 60, night: 8, far: 400 },
    ambience: { drone: 0.7, vent: 0.5, crowd: 0.4, reverb: 6, depth: 62 },
    observe: 'Hive 12, the gallery ring at −62. A hundred and nineteen other rings, every one with a railing, a row of doors and somebody leaning on the railing. The skylight panel at −20 is a coin of grey light; below −100 there are only welding sparks, and below those, nothing anyone has told you about.',
    entries: ['fromCell', 'fromRow', 'fromLift'],
    exits: [
      { id: 'toCell', to: 'cell', entry: 'fromHive', label: 'Cell 4417-K', mode: 'walk', minutes: 0.5, requires: 'cellOpen:cell' },
      { id: 'toRow', to: 'tallowRow', entry: 'fromHive', label: 'Out to Tallow Row', mode: 'walk', minutes: 2 },
      { id: 'liftLantern', to: 'lanternGallery', entry: 'fromLift', label: 'Lift to Lantern Close', mode: 'lift', minutes: 4,
        requires: 'home:lanternClose', reason: 'Residence grade B. Levels −53 to −40.' },
    ],
    hotspots: [
      { id: 'stewardOffice', label: "Steward's office", hours: [8, 20],
        actions: ['rent:pay', 'rent:prepay', 'rent:grace', 'hold:reclaim', 'home:lantern', 'talk:hollis'] },
      { id: 'residentsBoard', label: "Residents' board", actions: ['read:board'] },
      { id: 'railing', label: 'Railing', actions: ['coin:drop', 'observe'] },
      { id: 'odileDoor', label: "Odile's door", actions: ['talk:odile'] },
      { id: 'liftPanel', label: 'Lift panel', actions: ['lift:panel'] },
    ],
    vistas: [
      { label: 'The other 119 rings', reason: 'Other levels; other lives' },
      { label: 'The skylight panel at −20', reason: 'Forty-two levels up' },
      { label: 'The dark below −140', reason: 'Works levels; no public access' },
      { label: 'Gravitic lift columns', reason: 'Residence grade B and above' },
    ],
  },

  // --- 3. Tallow Row ----------------------------------------------------------------------------
  tallowRow: {
    id: 'tallowRow', name: 'Tallow Row', sector: 'ostrevane', level: -62, district: 'Hive 12 Ward',
    builder: 'corridor',
    params: { palette: 'ostrevane', walkLength: 240, width: 24, height: 22, tiers: 3, module: 8, signStart: 14200,
      slidewalk: { width: 3, speedMul: 2.5 }, recession: 4000 },
    aq: 48, rushAq: -6, heat: 1.0, dressNorm: 'ostrevane', lightSchedule: 'ostrevane', corridor: true,
    census: { label: 'on this corridor', value: 212000 },
    crowd: { peak: 420, night: 40, far: 3000 },
    ambience: { drone: 0.6, vent: 0.5, crowd: 0.8, reverb: 2.5, depth: 62 },
    observe: 'Level −62. Forty levels of cells above this one, eighty below. Tallow Row runs fourteen kilometres and you know two hundred and forty metres of it: the tap, the cakes, the noodles, the wash-hall, Corvel\'s stool. You could walk the whole Row in three hours and never see the same face twice.',
    entries: ['fromHive', 'fromInfirmary', 'fromJunction'],
    exits: [
      { id: 'toHive', to: 'hive', entry: 'fromRow', label: 'Hive 12', mode: 'walk', minutes: 2 },
      { id: 'toInfirmary', to: 'infirmary', entry: 'fromRow', label: 'Tallow Row Infirmary', mode: 'walk', minutes: 1 },
      { id: 'toJunction', to: 'junction', entry: 'fromRow', label: 'Ramp to Cantle Junction', mode: 'walk', minutes: 6 },
      { id: 'gateVent', label: 'Ventilation Works gate', locked: 'LEVEL −63 AND BELOW · VENTILATION WORKS · NO PUBLIC ACCESS' },
      { id: 'gateWest', label: 'Ward 41 boundary', locked: "TALLOW ROW WEST · WARD 41 BOUNDARY · RESIDENTS' PASS REQUIRED" },
    ],
    hotspots: [
      { id: 'tapGallery', label: 'Tap gallery', actions: ['drink:tap', 'fill:flask:tap', 'wash:trough', 'use:purifier'] },
      { id: 'greyTap', label: 'Grey tap, Lowdrain alcove', actions: ['drink:grey', 'fill:flask:grey'] },
      { id: 'brannoch', label: "Brannoch's Cakes", hours: STALLS, actions: ['buy:yeastCake', 'buy:spicedLoaf', 'talk:brannoch'] },
      { id: 'pell', label: "Pell's noodle counter", hours: [11, 23], actions: ['buy:noodleBowl', 'buy:proteinSkewer', 'talk:pell', 'dice'] },
      { id: 'ragExchange', label: 'Rag Exchange', hours: STALLS,
        actions: ['buy:usedTunic', 'buy:workGreys', 'buy:ductCoverall', 'buy:mendKit', 'buy:blackoutShade', 'sell:garment'] },
      { id: 'washHall', label: 'Wash-hall', hours: [6, 21], actions: ['wash:hall'] },
      { id: 'apothecary', label: 'Apothecary stall', hours: STALLS,
        actions: ['buy:maskFrame', 'buy:cartridge', 'buy:purifier', 'buy:soap', 'buy:salts', 'buy:salve', 'buy:lungTonic',
          'buy:greensPouch', 'buy:sealedWater', 'buy:flask2'] },
      { id: 'airBar', label: 'Breath of Kell air bar', hours: STALLS, actions: ['oxygen:booth'] },
      { id: 'provisionHall', label: 'Provision Hall', hours: [16, 19], actions: ['dole:queue'] },
      { id: 'sallowFen', label: "Sallow Fen's table", hours: [10, 22], actions: ['lender:borrow', 'lender:repay', 'talk:fen'] },
      { id: 'sleepHall', label: 'Sleep hall', actions: ['sleep:hall'] },
      { id: 'bench1', label: 'Bench', actions: ['sit', 'sleep:bench'] },
      { id: 'bench2', label: 'Bench', actions: ['sit', 'sleep:bench'] },
      { id: 'noticeBoard', label: 'Row noticeboard', actions: ['read:board', 'read:news'] },
      { id: 'corvelStool', label: "Corvel's stool", actions: ['talk:corvel'] },
    ],
    vistas: [
      { label: 'Tallow Row east, 4 km', reason: 'Another ward; no errand there' },
      { label: 'Tallow Row west, 4 km', reason: 'Ward 41 boundary' },
      { label: 'The upper tiers', reason: 'Other people\'s doors' },
      { label: 'Ceiling grilles, feet on Level −61', reason: 'The level above' },
    ],
  },

  // --- 4. The infirmary -------------------------------------------------------------------------
  infirmary: {
    id: 'infirmary', name: 'Tallow Row Infirmary', sector: 'ostrevane', level: -62, district: 'Hive 12 Ward',
    builder: 'hall', params: { variant: 'infirmary', palette: 'clinic', width: 20, depth: 14, bays: 3, serving: 4882 },
    aq: 70, rushAq: 0, heat: 1.0, dressNorm: 'ostrevane', lightSchedule: 'ostrevane',
    census: { label: 'waiting in Ostrevane infirmaries', value: 186000 },
    crowd: { peak: 40, night: 6, far: 0 },
    ambience: { drone: 0.3, vent: 0.3, crowd: 0.5, reverb: 1.4, depth: 62 },
    observe: 'Now serving 4,882. Forty people on the benches and three curtained bays. The air in here is the best on the Row and everyone waiting knows it; nobody hurries to be seen. Through the glass, the overflow hall sits dark with its chairs stacked, waiting for a worse season.',
    entries: ['fromRow'],
    exits: [
      { id: 'toRow', to: 'tallowRow', entry: 'fromInfirmary', label: 'Back to Tallow Row', mode: 'walk', minutes: 1 },
    ],
    hotspots: [
      { id: 'ticket', label: 'Number dispenser', hours: [8, 20], days: [0, 1, 2, 3, 4], actions: ['infirmary:queue'] },
      { id: 'amaryn', label: 'Sister Amaryn', actions: ['talk:amaryn'] },
      { id: 'bay', label: 'Curtained bay', actions: [] },
    ],
    vistas: [{ label: 'Overflow hall', reason: 'Overflow · closed' }],
  },

  // --- 5. Cantle Junction -----------------------------------------------------------------------
  junction: {
    id: 'junction', name: 'Cantle Junction', sector: 'ostrevane', level: -60, district: 'Ring Line',
    builder: 'station',
    params: { palette: 'ostrevane', cavern: { length: 300, width: 50, height: 30 }, platform: { length: 120, width: 18 },
      belts: [5, 15, 40], crossingLines: 2, carEverySeconds: [20, 40], stops: 140 },
    aq: 45, rushAq: -6, heat: 1.0, dressNorm: 'ostrevane', lightSchedule: 'ostrevane', corridor: true,
    census: { label: 'through Cantle Junction today', value: 1400000, flow: true },
    crowd: { peak: 300, night: 30, far: 4000 },
    ambience: { drone: 0.8, vent: 0.4, crowd: 0.9, reverb: 4, depth: 60 },
    observe: 'Belts at five, fifteen and forty kilometres an hour, and two other lines crossing overhead on bridges. The board lists a hundred and forty stops. Five of them are yours. The rest are names, and a fare, and sometimes just the word PERMIT.',
    entries: ['fromRow', 'fromExchange', 'fromWorks', 'fromTerraces', 'fromKessendine', 'fromSump'],
    exits: [
      { id: 'toRow', to: 'tallowRow', entry: 'fromJunction', label: 'Ramp to Tallow Row', mode: 'walk', minutes: 6 },
      { id: 'rideExchange', to: 'exchange', entry: 'fromJunction', label: 'Ring Line · Exchange Plaza', mode: 'express', minutes: 10, fare: 1, stop: 2 },
      { id: 'rideWorks', to: 'vatWorks', entry: 'fromJunction', label: 'Ring Line · Marrow Reach', mode: 'express', minutes: 16, fare: 1, stop: 3 },
      { id: 'rideTerraces', to: 'terraces', entry: 'fromJunction', label: 'Ring Line · Greenlit Terraces', mode: 'express', minutes: 22, fare: 2, stop: 4 },
      { id: 'rideKessendine', to: 'kessGate', entry: 'fromJunction', label: 'Ring Line · Kessendine Gate', mode: 'express', minutes: 34, fare: 2, stop: 6, hollow: true },
      { id: 'toSump', to: 'sump', entry: 'fromJunction', label: 'Freight lift to Sump Deck −104', mode: 'freight', minutes: 8,
        requires: 'job:ductCrew', reason: 'DUCT CREW PASSES ONLY' },
    ],
    // Board-only destinations: shown on the 140-stop board, never enterable. Not exits, so no anchors.
    board: [
      { label: 'Orme Deep', reason: '6.1 cr' },
      { label: 'Caddamore', reason: 'TRANSIT PERMIT' },
      { label: 'The Palatine Reach', reason: 'AUTHORISED PERSONS ONLY' },
    ],
    hotspots: [
      { id: 'board', label: 'Destination board', actions: ['read:board'] },
      { id: 'kiosk', label: 'Platform kiosk', hours: STALLS, actions: ['buy:yeastCake', 'buy:algaePaste', 'buy:sealedWater', 'buy:cartridge'] },
      { id: 'bench', label: 'Bench', actions: ['sit'] },
      { id: 'freightLift', label: 'Freight lift', actions: [] }, // anchor only; the exit toSump does the work
    ],
    vistas: [
      { label: 'Crossing lines overhead', reason: 'Other lines, other sectors' },
      { label: 'Tunnel mouths', reason: 'Stops you cannot get off at' },
    ],
  },

  // --- 6. The vat works -------------------------------------------------------------------------
  vatWorks: {
    id: 'vatWorks', name: 'Culture Works No. 3', sector: 'ostrevane', level: -71, district: 'Marrow Reach',
    builder: 'works', params: { palette: 'works', hallLength: 600, walk: { length: 80, width: 30 }, vatSize: 4, catwalks: true },
    aq: 38, rushAq: 0, heat: 1.25, dressNorm: 'ostrevane', lightSchedule: 'ostrevane',
    census: { label: 'tenders at Culture Works No. 3', value: 9600 },
    crowd: { peak: 80, night: 20, far: 600 },
    ambience: { drone: 0.9, vent: 0.8, crowd: 0.5, reverb: 3.5, depth: 71 },
    observe: 'Vat 2,214 is yours for eight hours. There are rows of them past the steam, and past the rows, Works No. 4 and No. 5, which are this hall again in a thicker haze. Every yeast cake on the Row began in a hall like this one, tended by somebody like you.',
    entries: ['fromJunction'],
    exits: [
      { id: 'rideHome', to: 'junction', entry: 'fromWorks', label: 'Ring Line · Cantle Junction', mode: 'express', minutes: 16, fare: 1, stop: 1 },
    ],
    hotspots: [
      { id: 'timeClock', label: 'Time clock', actions: ['work:clockIn', 'work:overtime'] },
      { id: 'foreman', label: "Foreman's desk", actions: ['talk:gadd', 'work:advance', 'work:letter'] },
      { id: 'worksTap', label: 'Works tap', actions: ['drink:tap', 'fill:flask:tap'] },
      { id: 'canteen', label: 'Works canteen', hours: STALLS, actions: ['buy:worksSlop'] },
      { id: 'lockers', label: 'Lockers', actions: ['outfit:change'] },
      { id: 'tobin', label: "Tobin's vat", actions: ['talk:tobin'] },
      { id: 'vatStation', label: 'Your vat', actions: [] },
    ],
    vistas: [
      { label: 'The hall past the steam', reason: 'Six hundred metres of it' },
      { label: 'Works No. 4 and No. 5', reason: 'Other shifts' },
    ],
  },

  // --- 7. Exchange Plaza ------------------------------------------------------------------------
  exchange: {
    id: 'exchange', name: 'Exchange Plaza', sector: 'ostrevane', level: -55, district: 'Sector Hall',
    builder: 'plaza', params: { palette: 'ostrevane', width: 90, depth: 60, colonnadeStoreys: 3 },
    aq: 62, rushAq: 0, heat: 1.0, dressNorm: 'ostrevane', lightSchedule: 'ostrevane',
    census: { label: 'registered with the Ostrevane Exchange', value: 3900000 },
    crowd: { peak: 220, night: 20, far: 1500 },
    ambience: { drone: 0.5, vent: 0.3, crowd: 0.7, reverb: 3, depth: 55 },
    observe: 'Clerk, Kessendine Annex · 1 post · 2,906 applicants. The Sector Hall has three storeys of columns and you have never seen anyone you know go in. Over the colonnade, gravitic taxis cross the sky-bridge at forty credits a ride, quietly, like fish.',
    entries: ['fromJunction', 'fromSpire', 'fromHospital'],
    exits: [
      { id: 'rideHome', to: 'junction', entry: 'fromExchange', label: 'Ring Line · Cantle Junction', mode: 'express', minutes: 10, fare: 1, stop: 1 },
      { id: 'spireLift', to: 'overlook', entry: 'fromLift', label: 'Spire Spur to Sennet Overlook', mode: 'lift', minutes: 30, fare: 2,
        requires: ['hours:9-17', 'presentable:40', 'ticket:overlook'], schedule: 'sky' },
      { id: 'hallDoors', label: 'Sector Hall doors', locked: 'SECTOR HALL · OFFICIALS AND SUMMONED PETITIONERS' },
    ],
    hotspots: [
      { id: 'laborExchange', label: 'Labor Exchange', hours: [6, 18],
        actions: ['exchange:report', 'exchange:postings', 'exchange:apply', 'exchange:dayLabour', 'exchange:register',
          'class:attend', 'exam:sit', 'exchange:sponsor'] },
      { id: 'examiner', label: 'Examiner Imbry', actions: ['talk:imbry'] },
      { id: 'hospital', label: 'Sector Hospital', actions: ['hospital:consult', 'hospital:payDebt'] },
      { id: 'newsScreen', label: 'News screen', actions: ['read:news'] },
      { id: 'porterYard', label: 'Porter yard', actions: [] },
      { id: 'bench', label: 'Bench', actions: ['sit'] },
    ],
    vistas: [
      { label: 'The Sector Hall interior', reason: 'Officials and summoned petitioners' },
      { label: 'Sky-bridge taxis', reason: 'Gravitic taxi fares start at 40 cr' },
    ],
  },

  // --- 8. Greenlit Terraces ---------------------------------------------------------------------
  terraces: {
    id: 'terraces', name: 'Greenlit Terraces', sector: 'ostrevane', level: -48, district: 'Hydroponic Reach',
    builder: 'terraces', params: { palette: 'terraces', width: 60, depth: 40, recessionKm: 2 },
    aq: 80, rushAq: 0, heat: 1.0, dressNorm: 'ostrevane', lightSchedule: 'ostrevane',
    census: { label: 'fed from these racks', value: 2300000 },
    crowd: { peak: 50, night: 5, far: 300 },
    ambience: { drone: 0.4, vent: 0.2, crowd: 0.4, reverb: 2, depth: 48 },
    observe: 'Two kilometres of racks under magenta light, going down in steps. The air tastes of wet leaves; your lungs notice before you do. Two million people eat from these racks, and almost none of them will ever smell them.',
    entries: ['fromJunction'],
    exits: [
      { id: 'rideHome', to: 'junction', entry: 'fromTerraces', label: 'Ring Line · Cantle Junction', mode: 'express', minutes: 22, fare: 2, stop: 1 },
    ],
    hotspots: [
      { id: 'growers', label: "Growers' market", hours: [7, 19], actions: ['buy:greensPouch', 'buy:algaePaste'] },
      { id: 'waterSeller', label: 'Water seller', hours: [7, 19], actions: ['buy:sealedWater'] },
      { id: 'breathingBench', label: 'Breathing bench', actions: ['sit'] },
      { id: 'hessa', label: "Hessa's rack", actions: ['talk:hessa'] },
    ],
    vistas: [{ label: 'The lower racks', reason: 'Growers only' }],
  },

  // --- 9. The sump deck -------------------------------------------------------------------------
  sump: {
    id: 'sump', name: 'Sump Deck −104', sector: 'ostrevane', level: -104, district: 'Heat-sink Works',
    builder: 'sump', params: { palette: 'sump', catwalkLength: 150, ductDiameter: 8 },
    aq: 28, rushAq: 0, heat: 1.8, dressNorm: 'ostrevane', lightSchedule: 'ostrevane',
    census: { label: 'on the heat-sink crews of Ostrevane', value: 64000 },
    crowd: { peak: 12, night: 4, far: 0 },
    ambience: { drone: 1.0, vent: 1.0, crowd: 0.2, reverb: 5, depth: 104 },
    observe: 'The trench goes down into an orange glow and the heat comes up out of it in a shimmer you could lean on. Every warm thing in Ostrevane ends up here in the end: the vats, the panels, the belts, you. Somewhere under all this the sector gets rid of what it cannot use.',
    entries: ['fromJunction'],
    exits: [
      { id: 'freightUp', to: 'junction', entry: 'fromSump', label: 'Freight lift to Cantle Junction', mode: 'freight', minutes: 8 },
    ],
    hotspots: [
      { id: 'crewClock', label: 'Crew clock', actions: ['work:clockIn'] },
      { id: 'coolTap', label: 'Cool tap', actions: ['drink:tap'] },
      { id: 'dask', label: 'Crew Chief Dask', actions: ['talk:dask'] },
    ],
    vistas: [{ label: 'The trench', reason: 'Out of sight, into the glow' }],
  },

  // --- 10. Kessendine Gate ----------------------------------------------------------------------
  kessGate: {
    id: 'kessGate', name: 'Kessendine Gate', sector: 'kessendine', level: -40, district: 'Kessendine Checkpoint',
    builder: 'hall', params: { variant: 'checkpoint', palette: 'kessendine', width: 40, depth: 20 },
    aq: 60, rushAq: 0, heat: 1.0, dressNorm: 'kessendine', lightSchedule: 'kessendine',
    census: { label: 'Kessendine day permits issued today', value: 41000, flow: true },
    crowd: { peak: 90, night: 10, far: 300 },
    ambience: { drone: 0.4, vent: 0.3, crowd: 0.6, reverb: 2.5, depth: 40 },
    observe: 'Their clocks run three hours ahead of yours and their floor is cleaner than your plates. The inspector looks at your collar before your face, and the mirror by the booth is placed so that you can do the same. Forty-one thousand day permits today; most of them came in collars.',
    entries: ['fromJunction', 'fromConcourse'],
    exits: [
      { id: 'toConcourse', to: 'kessendine', entry: 'fromGate', label: 'Into Kessendine', mode: 'walk', minutes: 2,
        requires: ['permit:kessendine', 'presentable:55'] },
      { id: 'rideHome', to: 'junction', entry: 'fromKessendine', label: 'Ring Line · Cantle Junction', mode: 'express', minutes: 34, fare: 2, stop: 1, hollow: true },
    ],
    hotspots: [
      { id: 'permitBooth', label: 'Permit booth', hours: [6, 20], actions: ['permit:kessendine'] },
      { id: 'inspector', label: 'Inspector', actions: ['talk:inspector'] },
      { id: 'mirror', label: 'Mirror', actions: ['observe'] },
    ],
    vistas: [],
  },

  // --- 11. Kessendine Concourse -----------------------------------------------------------------
  kessendine: {
    id: 'kessendine', name: 'Kessendine Concourse', sector: 'kessendine', level: -40, district: 'Records Annex',
    builder: 'corridor', params: { palette: 'kessendine', walkLength: 150, width: 30, height: 22, tiers: 2, module: 10, annex: true, plantBoxes: true },
    aq: 72, rushAq: -6, heat: 1.0, dressNorm: 'kessendine', lightSchedule: 'kessendine', corridor: true,
    census: { label: 'in Kessendine', value: 18000000 },
    crowd: { peak: 160, night: 20, far: 1200 },
    ambience: { drone: 0.3, vent: 0.2, crowd: 0.6, reverb: 3, depth: 40 },
    observe: 'Pale panels, ink-blue banners, plants in boxes that someone is paid to water. The light is cooler here and people walk at a different speed. Behind the glass the records cascade goes up further than you can tilt your head: every birth, death and tenancy for eleven sectors, filed by hand.',
    entries: ['fromGate'],
    exits: [
      { id: 'toGate', to: 'kessGate', entry: 'fromConcourse', label: 'Back through the gate', mode: 'walk', minutes: 2 },
      { id: 'interior', label: 'Kessendine interior', locked: 'KESSENDINE INTERIOR · RESIDENTS ONLY' },
    ],
    hotspots: [
      { id: 'annexDesk', label: 'Records Annex desk', actions: ['annex:apply', 'work:clockIn'] },
      { id: 'outfitter', label: 'Outfitter', hours: [6, 20], actions: ['buy:collarSuit', 'sell:garment'] },
      { id: 'teaKiosk', label: 'Tea kiosk', hours: [6, 20], actions: ['buy:spicedLoaf', 'buy:sealedWater'] },
      { id: 'laundryDrop', label: 'Laundry drop', hours: [6, 20], actions: ['laundry:drop', 'laundry:collect'] },
      { id: 'steamCounter', label: 'Steam counter', hours: [7, 20], actions: ['buy:steamedDumplings', 'buy:cressRoll'] },
      { id: 'bench', label: 'Bench', actions: ['sit'] },
      { id: 'carrels', label: 'Clerks\' carrels', actions: [] },
    ],
    vistas: [
      { label: 'The records cascade', reason: 'Annex staff only' },
      { label: "The residents' promenade", reason: 'Residents only' },
    ],
  },

  // --- 12. Sennet Spire Overlook ----------------------------------------------------------------
  overlook: {
    id: 'overlook', name: 'Sennet Spire Overlook', sector: 'ostrevane', level: -3, district: 'Sennet Spire',
    builder: 'overlook', params: { palette: 'overlook', galleryLength: 200, windowHeight: 30, domes: 6000, curvatureRadius: 900000, landmarkKm: 3140 },
    aq: 88, rushAq: 0, heat: 1.0, dressNorm: 'ostrevane', lightSchedule: 'sky',
    census: { label: 'in the sector below your feet', value: 51000000 },
    crowd: { peak: 30, night: 0, far: 0 },
    ambience: { drone: 0.05, vent: 0.05, crowd: 0.2, reverb: 3, depth: 3 },
    observe: 'Domes to the horizon, and then the horizon. Up here the sun keeps its own hours, seven ahead of the Row, and the sky does what it likes. That glint to the north-west is the Palatine Reach, 3,140 km. Every one of those roofs has a Tallow Row under it.',
    entries: ['fromLift', 'fromHatch'],
    exits: [
      { id: 'liftDown', to: 'exchange', entry: 'fromSpire', label: 'Lift down to Exchange Plaza', mode: 'lift', minutes: 30 },
    ],
    hotspots: [
      { id: 'telescope', label: 'Telescope', actions: ['telescope'] },
      { id: 'plaque', label: 'Plaque', actions: ['read:plaque'] },
      { id: 'bench', label: 'Bench', actions: ['sit'] },
      { id: 'usher', label: 'Usher', actions: ['talk:usher'] },
      { id: 'hatch', label: 'Upperside hatch', actions: ['upperside:enter'] },
    ],
    vistas: [
      { label: 'The dome field', reason: 'All of it, as far as you can see' },
      { label: 'The Palatine Reach', reason: '3,140 km' },
    ],
  },

  // --- 13. Upperside (optional) -----------------------------------------------------------------
  upperside: {
    id: 'upperside', name: 'Upperside', sector: 'ostrevane', level: 0, district: 'The dome skin', optional: true,
    enteredBy: 'upperside:enter', // reached through the Overlook hatch action, not an exit
    builder: 'upperside', params: { palette: 'overlook', size: 200, timeLimitHours: 2 },
    aq: 100, rushAq: 0, heat: 1.0, dressNorm: 'ostrevane', lightSchedule: 'sky',
    census: { label: 'Upperside with you right now', value: 1200 },
    crowd: { peak: 0, night: 0, far: 0 },
    ambience: { drone: 0, vent: 0, crowd: 0, reverb: 0.5, depth: 0 },
    observe: 'Wind. Actual wind, from nowhere in particular, going nowhere you have been told about. The dome skin curves away on every side until it becomes the sky\'s problem. Somewhere below your boots, fifty-one million people are having an ordinary afternoon.',
    entries: ['fromHatch'],
    exits: [
      { id: 'hatchDown', to: 'overlook', entry: 'fromHatch', label: 'Back down the hatch', mode: 'walk', minutes: 2 },
    ],
    hotspots: [{ id: 'edge', label: 'The curve of the dome', actions: ['observe'] }],
    vistas: [{ label: 'The weather', reason: 'Nobody schedules it' }],
  },

  // --- 14. Lantern Close (optional) -------------------------------------------------------------
  lanternGallery: {
    id: 'lanternGallery', name: 'Lantern Close', sector: 'ostrevane', level: -53, district: 'Hive 12', optional: true,
    builder: 'well', params: { variant: 'lantern', palette: 'lantern', diameter: 30, ringWidth: 4, levelPitch: 4, topLevel: -20, bottomLevel: -140, rings: 120 },
    aq: 70, rushAq: -6, heat: 1.0, dressNorm: 'ostrevane', lightSchedule: 'ostrevane', corridor: true,
    census: { label: 'in Lantern Close', value: 9200 },
    crowd: { peak: 30, night: 4, far: 200 },
    ambience: { drone: 0.5, vent: 0.3, crowd: 0.3, reverb: 5, depth: 53 },
    observe: 'Lantern Close, nine levels up. The railing is polished and the air tastes of nothing at all, which turns out to be the luxury. The welding sparks are somebody else\'s now. Lean out far enough and you can still see the −62 ring.',
    entries: ['fromLift', 'fromCell'],
    exits: [
      { id: 'liftDown', to: 'hive', entry: 'fromLift', label: 'Lift down to −62', mode: 'lift', minutes: 4 },
      { id: 'toCell', to: 'lanternCell', entry: 'fromGallery', label: 'Your door', mode: 'walk', minutes: 0.5, requires: 'cellOpen:lanternCell' },
    ],
    hotspots: [
      { id: 'residentsBoard', label: "Residents' board", actions: ['read:board'] },
      { id: 'railing', label: 'Railing', actions: ['observe'] },
    ],
    vistas: [{ label: 'The rings below', reason: 'Where you used to live' }],
  },

  lanternCell: {
    id: 'lanternCell', name: 'Lantern Close cell', sector: 'ostrevane', level: -53, district: 'Hive 12', optional: true,
    builder: 'cell', params: { variant: 'lantern', width: 2.4, depth: 3.0, height: 2.4, palette: 'lantern', fixedCamera: true },
    aq: 70, rushAq: 0, heat: 1.0, dressNorm: 'ostrevane', lightSchedule: 'ostrevane',
    census: { label: 'in Lantern Close', value: 9200 },
    crowd: { peak: 0, night: 0, far: 0 },
    ambience: { drone: 0.4, vent: 0.4, crowd: 0.1, reverb: 0.25, depth: 53 },
    observe: 'Two point four by three. A tap of your own that counts every drop and bills you for it, a vent that does not rattle, a door nobody coughs through. The same city. A different life, by about sixty centimetres a side.',
    entries: ['fromGallery'],
    exits: [
      { id: 'door', to: 'lanternGallery', entry: 'fromCell', label: 'Door to the gallery', mode: 'walk', minutes: 0.5 },
    ],
    hotspots: [
      { id: 'bunk', label: 'Bunk', actions: ['sleep'] },
      { id: 'shelf', label: 'Shelf', actions: ['shelf:open', 'eat'] },
      { id: 'hook', label: 'Clothes hook', actions: ['outfit:change', 'mend:kit'] },
      { id: 'terminal', label: 'Cell terminal', actions: ['terminal:bills', 'rent:pay', 'rent:prepay', 'read:news', 'study'] },
      { id: 'vent', label: 'Vent register', actions: ['observe:vent'] },
      { id: 'meterTap', label: 'Metered tap', actions: ['drink:meter', 'fill:flask:meter'] },
    ],
    vistas: [],
  },
};

/** Place ids in §7.2 order (required first, optional last). */
export const PLACE_IDS = Object.keys(PLACES);

export function placeDef(id) {
  return PLACES[id] ?? null;
}

export function exitDef(placeId, exitId) {
  return PLACES[placeId]?.exits.find((exit) => exit.id === exitId) ?? null;
}

export function hotspotDef(placeId, hotspotId) {
  return PLACES[placeId]?.hotspots.find((hotspot) => hotspot.id === hotspotId) ?? null;
}
