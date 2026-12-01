// Every tunable number in the game lives here, in labelled sections, so balance is one-line edits.
// Pure: no three.js, no DOM. Section owners after the skeleton: P1 (TIME, LIGHT, NEEDS, HEALTH, TRAVEL),
// P2 (ECON, HOUSING, JOBS, CLOTHING), P3 (CARDS, EVENTS, NPCS, NEWS, GOALS, CENSUS), P4–P8 (RENDER,
// CAMERA, PLAYER, CROWD, AUDIO). Money here is written in cr; the sim stores tenths (economy.toTenths).

// --- TIME ----------------------------------------------------------------------------------------
export const TIME = {
  realSecondsPerGameHour: 60, // free roam: 1 game minute per real second
  // Free roam while walking, hurrying or on a slidewalk: 1 game minute per 20 real seconds, so walking across a
  // place costs about its exits' listed minutes (the hive's 70 m arc ≈ 2 min, the commute's ~235 m ≈ 12 min)
  // and the 05:30 → 06:30 morning (tap, stall, Ring Line) fits on foot.
  walkRealSecondsPerGameHour: 1200,
  skipRates: { default: 0.35, sleep: 0.9, shift: 0.5 }, // game hours per real second while skipping
  fadeSeconds: 1.0, // walk exits; the exit's minutes pass during the fade
  rideSeconds: { express: 22, lift: 10, freight: 10 }, // DESIGN: freight rides reuse the lift length
  habitSeconds: 3, // habit-travel montage, any length
  substepHours: 0.1, // advance() never steps further than this at once
  freeRoamMaxCallHours: 0.05, // P1: an advance() call this short is a free-roam frame (moments may come)
  startDay: 1,
  startHour: 5.5, // day 1, Primday, 05:30
  sixdayOffset: 30, // sixday = 30 + floor((day-1)/6) + 1, so the game opens in Sixday 31
  daysPerSixday: 6,
  hoursPerDay: 24,
  hoursPerSixday: 144,
  yearLabel: 'Imperial Year 12,071',
  weekdays: ['Primday', 'Duoday', 'Triday', 'Quartday', 'Quinday', 'Restday'],
  restday: 5, // weekday index
  // Sector clocks: hours added to Ostrevane time to get local time.
  scheduleOffsets: { ostrevane: 0, kessendine: 3, sky: 7 },
  // Sector-wide shifts, in Ostrevane hours. Clerk is 08–16 Kessendine local.
  shifts: {
    dawn: [6.5, 14.5],
    swing: [14.5, 22.5],
    night: [22.5, 6.5],
    clerk: [5, 13],
    clerkLocal: [8, 16],
  },
  dayLabourShifts: [[7, 13], [14, 20]],
};

// --- LIGHT (ceiling-panel phases; hours are local to the place's light schedule) ---------------
export const LIGHT = {
  phases: [
    { phase: 'rising', from: 5, to: 6, panels: [0.15, 1.0], hemi: ['#ffd9a0', '#e8f0ff'], intensity: [0.25, 1.0], fog: 'warm' },
    { phase: 'daybright', from: 6, to: 19, panels: [1.0, 1.0], hemi: ['#e8f0ff', '#e8f0ff'], intensity: [1.0, 1.0], fog: '#b9b2a0' },
    { phase: 'amber', from: 19, to: 22, panels: [0.55, 0.55], hemi: ['#ffb070', '#ffb070'], intensity: [0.6, 0.6], fog: '#8a6a4a' },
    { phase: 'dim', from: 22, to: 5, panels: [0.15, 0.15], hemi: ['#4a5a8a', '#4a5a8a'], intensity: [0.2, 0.2], fog: '#1c2233' },
  ],
  warmFog: '#c9a77a', // DESIGN: "warm" fog during rising is not given a colour; agent's choice
  stripWaveSpeed: 120, // m/s, the rising wave of strips travelling away from the player
  nightStripEvery: 3, // dim: every third strip lit, blue
  powerDipHours: 2,
};

// --- NEEDS (§5; all needs 0..100, 100 is good) -------------------------------------------------
export const NEEDS = {
  ids: ['air', 'water', 'food', 'shelter', 'sleep', 'clothing', 'employment', 'health'],
  stored: ['air', 'water', 'food', 'sleep', 'health'],
  derived: ['shelter', 'clothing', 'employment'],
  warn: 40,
  critical: 20,
  start: { air: 58, water: 45, food: 40, sleep: 85, health: 74 },

  air: {
    neutralAq: 55, // per hour: air += (effAQ − 55) × 0.25
    rate: 0.25,
    maskAqBonus: 20, // effAQ = AQ + 20 while masked with cartridge hours left
    cartridgeHours: 16,
    startCartridgeHours: 3,
    fitMinutes: 1,
    coughBelow: 40, coughSleepDrainMul: 1.25, coughPerfPenalty: 0.15,
    damageBelow: 25, damagePerHour: 1, greyCoughOnsetPerHour: 0.03,
    severeBelow: 10, severeDamagePerHour: 3, severeWalkMul: 0.8,
    grades: [[80, 'A'], [65, 'B'], [45, 'C'], [30, 'D'], [-Infinity, 'E']],
    oxygenBooth: { minutes: 15, costCr: 3, air: 20 },
  },

  water: {
    awakePerHour: -4,
    asleepPerHour: -1.5,
    // place.heat multiplies the drain: vat works 1.25, sump 1.8
    gutFeverMul: 1.5,
    perLitre: 30, // 1 L drunk = +30
    dailyNeedLitres: 2.5,
    headacheBelow: 30, perfPenalty: 0.15,
    damageBelow: 15, damagePerHour: 2, walkMul: 0.8,
    zeroDamagePerHour: 6,
    allotmentLitres: 4, allotmentResetHour: 0,
    allotmentFeverPerLitre: 0.02,
    greyFeverPerLitre: 0.12,
    purifierLitres: 4,
    flaskStartCap: 1, flaskStartLitres: 0.5, flaskBigCap: 2,
    sipLitres: 0.25,
    tapMinutes: 5,
    tapQueue: { rushHours: [[6, 8], [18, 20]], rushMinutes: [20, 30], otherMinutes: [3, 8] },
    troughLitres: 2,
    meterCrPerLitre: 0.4, // Lantern Close metered tap
    sealedLitres: 0.5,
    // P1 additions: how long the other taps take (no queue at the works, the sump or the grey tap).
    greyMinutes: 3, fillMinutes: 2, meterMinutes: 2, worksTapMinutes: 5, sipMinutes: 0,
    tapQueuePlaces: ['tapGallery'], // hotspots whose tap has the morning and evening queue
  },

  food: {
    awakePerHour: -3.5,
    asleepPerHour: -1.2,
    shiftMul: 1.2,
    perfBelow: 30, perfPenalty: 0.15,
    damageBelow: 15, damagePerHour: 1.5,
    zeroDamagePerHour: 4, faintChancePerHour: 0.05, faintHours: 2,
    mealsKept: 8,
    variety: { 1: { regen: 0, malnutritionPerDay: 0.15 }, 2: { regen: 0.6 }, 3: { regen: 1.0 } },
    shelfSlots: 6,
    spoiledFeverChance: 0.25,
    doleMaxWageCr: 45, // dole only for those earning under 45 cr a shift, or the unemployed
    doleHours: [16, 19],
    doleQueueMinutes: [60, 90],
    cheapestDayCr: 6.5,
  },

  sleep: {
    awakePerHour: -4,
    shiftMul: 1.25,
    hurryMul: 1.3,
    badAirBelow: 40, badAirMul: 1.25,
    asleepGain: 11, // +11 × quality per hour asleep
    quality: { cell: 1.0, lanternCell: 1.1, hall: 0.7, bench: 0.45, floor: 0.45, hospital: 1.0 },
    badAirQualityMul: 0.8,
    coughQualityMul: 0.85,
    lowShelterBelow: 30, lowShelterQualityMul: 0.9,
    noiseQualityMul: 0.8,
    daybrightQualityMul: 0.85, // without a blackout shade
    calmQualityMul: 1.1, // after sitting on the Overlook bench
    slowBelow: 30, walkMul: 0.8, perfPenalty: 0.15,
    collapseBelow: 10, collapseAfterHours: 2,
    collapseSleepHours: 4, collapseQuality: 0.45, collapseHealth: -10, collapseTheftChance: 0.3,
    wakeHour: 5.5, napHours: 2,
    alarmLeadMinutes: 45, alarmDefault: true,
    sitPerHour: 3,
    waitChoices: [0.25, 1], // Z: 15 min, 1 h, or until a chosen hour
    // P1 additions
    lateWakeHour: 8, // a second "until" row: a Restday lie-in
    nightHours: 8, // an "until" row for odd-hour sleepers: about a night from now
    naturalWakeAfterPlannedHours: 10, // a very long sleep ends on its own once Rest reaches 100
    minRiskHours: 1, // the sleep hall and the bench only roll losses and fines for sleeps this long
    sitChoices: [0.5, 1], // sit a while, or an hour
    calmMinSitHours: 0.25, // the Overlook bench: sit this long for a calm night
    collapseQualityBed: 'floor',
  },

  shelter: {
    fullHours: 144, // shelter = (paidUntilH − t) / 144 × 100
    housedFloor: 15,
    arrears: 12,
    notice: 6,
    lockedOut: 0,
    evicted: 0,
  },

  health: {
    regenAwake: 0.4,
    regenAsleep: 0.8,
    regenNeedsMin: 40, // air, water, food and sleep all ≥ 40 and no active condition
    slowBelow: 30, walkMul: 0.85, perfPenalty: 0.15,
    desaturateBelow: 15, // and Sister Amaryn calls you forward
    collapseAt: 0,
  },

  // Walk-speed effects stack multiplicatively (agent's choice; DESIGN gives each alone).
  hurrySpeedMul: 1.6,
};

// --- HEALTH (conditions, infirmary, hospital, collapse, endings) --------------------------------
export const HEALTH = {
  conditions: {
    greyCough: {
      onsetBelow25PerHour: 0.03, onsetBelow40PerHour: 0.004, outbreakMul: 2,
      healthPerDay: -4, airPerHour: -1, sleepQualityMul: 0.85,
      untreatedHours: 96, treatedHours: 24, tonicHours: 24,
    },
    gutFever: {
      healthPerDay: -8, waterDrainMul: 1.5,
      untreatedHours: 48, treatedHours: 24,
    },
    exhaustion: { sleepDrainMul: 1.3, sleepCap: 70, hours: 24 },
    malnutrition: { onsetPerDay: 0.15, sleepDrainMul: 1.2, recoverVariety: 3, recoverHours: 48 },
    skinRash: {
      presentableBelow: 20, afterHours: 24, onsetPerDay: 0.1,
      healthPerDay: -2, presentable: -10,
      untreatedHours: 72, treatedHours: 24,
    },
  },
  infirmary: {
    queueHours: [1.5, 4], dampMul: 1.5, health: 10,
    halveRegard: 60, halveMul: 0.5,
  },
  hospital: { costCr: 40, minutes: 30, health: 20 },
  collapse: { wakeHours: 12, health: 30, debtCr: 60, standing: -10 },
  // P1 additions
  treatOrder: ['gutFever', 'greyCough', 'skinRash'], // what the infirmary treats first (one per visit)
  infirmaryLastNumberHours: 1.5, // no new numbers this close to closing (unless called forward)
  calledForwardMinutes: [10, 20], // health < 15: Sister Amaryn calls you to the front
  hospitalFeeds: { water: 55, food: 45, air: 60, perHour: 20 }, // the ward's drip and oxygen: up to these, at this rate
  exhaustionTheftShare: 0.1, // collapse theft with nothing in the pockets: a tenth of the credits
  endings: {
    deathHospitalDebtCr: 150,
    deathCollapses: 3, deathWindowDays: 12,
    outshipDays: 6, outshipDebtCr: 200,
    corvelNameRegard: 50,
    deathsPerHourLine: 51000,
  },
};

// --- ECON (prices for items live on data/items.js; these are fees and fares) --------------------
export const ECON = {
  startCredits: 34,
  ledgerSize: 200,
  stallMarkupBelowPresentable: 40, stallMarkup: 1.1,
  fares: { shortStops: 3, short: 1, long: 2 }, // Ring Line: 1 cr for 1–3 stops, 2 cr for 4–6
  spireSpur: 2,
  overlookTicket: 20,
  kessendinePermit: 8, kessendinePermitPass: 3,
  uppersidePermit: 400, sponsorStanding: 70,
  classCr: 10, classesNeeded: 3,
  examCr: 5,
  oxygenBooth: 3,
  hospitalConsult: 40,
  collapseBill: 60,
  sleepHall: 3,
  benchFine: 5,
  vagrancyFine: 20,
  censusFine: 10,
  coinDrop: 0.1,
  telescope: 0.5,
  rumour: 0.5,
  garmentSellFactor: 0.3, // floor(price × wear/100 × 0.3)
  // Who else buys second-hand clothes, by hotspot id (sell:garment). Anyone unlisted (the Rag Exchange) takes
  // anything at garmentSellFactor. The Kessendine outfitter takes only its own collars, from wear 40 up, and pays
  // floor(price × 0.5 × wear/100 × (0.5 + 0.5 × clean/100)): 29 cr for a new one, never above its new price.
  garmentBuyers: {
    outfitter: { norms: ['kessendine'], factor: 0.5, cleanWeight: 0.5, minWear: 40 },
  },
  plainTunicValueCr: 7, // DESIGN: the start tunic has no list price; resale values it like a used tunic
  stallVendors: ['brannoch', 'pell', 'ragExchange', 'apothecary', 'kiosk', 'growers', 'waterSeller', 'outfitter', 'teaKiosk', 'steamCounter'],
  repayChunkCr: 10, // lender:repay offers "all" and a chunk of this size
  debts: {
    lender: { borrowCr: 30, owedCr: 36, dueDays: 6, rollover: 0.2, maxOutstandingCr: 90 },
    hospital: { garnish: 0.25 },
    advance: { cr: 20, fee: 2, waiveStanding: 80, perSixday: 1 },
    slate: { maxCr: 5, regard: 60 },
  },
  // §6.6 balance targets (per sixday, cr) — asserted by the bot tests, not used by the sim.
  targets: {
    careful: { income: 200, rent: -66, food: -39, fares: -10, cartridges: -9, laundry: -4, purifier: -2, remedies: -8, margin: 60 },
    livingWell: { margin: 25 },
    illnessCost: 40,
    collapse: { debt: 60, hours: 12 },
    clerkUpfront: 113, clerkMargin: 190, lanternUpfront: 220,
  },
};

// --- HOUSING ------------------------------------------------------------------------------------
export const HOUSING = {
  rentCr: 60, levyCr: 6, // 66 per sixday
  dueWeekday: 5, dueHour: 12, // Restday 12:00
  startPaidUntilH: 132, // the first Restday (day 6) at 12:00
  lateFeeCr: 6,
  graceEnds: { weekday: 1, hour: 20 }, // arrears → notice at Duoday 20:00
  lockOutAt: { weekday: 3, hour: 8 }, // notice → lockedOut at Quartday 08:00
  evictAfterHours: 144, // one more full sixday unpaid after lockout
  holdReleaseCr: 15,
  reRentDepositCr: 60,
  prepayMaxSixdays: 2,
  grace: { regard: 60, hours: 24, perSixday: 1 },
  cellAq: 60, unpaidLevyAq: 40,
  ventFixAq: 6, // Corvel fixes the register at regard 50
  cell: { width: 1.8, depth: 2.4, height: 2.3 },
  sleepHall: { costCr: 3, quality: 0.7, lossChance: 0.1 },
  bench: { quality: 0.45, fineChance: 0.3, fineCr: 5, lossChance: 0.2 },
  lantern: { rentCr: 100, depositCr: 120, level: -53, levels: [-53, -40], aq: 70, cell: { width: 2.4, depth: 3.0 } },
  // P2 additions
  payMinutes: 3, // paying at the steward's window or the terminal
  lanternMinutes: 30, // the Lantern Close paperwork
  newLeaseMinHours: 72, // a new lease that would be due within this many hours runs to the following Restday
  graceWindowHours: 48, // rent:grace can be asked this close to the due time (or in arrears)
};

// --- JOBS ---------------------------------------------------------------------------------------
export const JOBS = {
  wages: { vatTender: 40, leadTender: 46, ductCrew: 56, clerk: 70, seniorClerk: 80, dayLabour: 30 }, // net cr per shift
  headTithe: 0.1, // wages are net of it; the payslip shows both
  standingStart: 50,
  performance: { penalty: 0.15, min: 0.3 },
  payLowMul: 0.9, payLowPerfBelow: 0.6, payLowPresentableBelow: 40, // the two do not stack
  foremanDock: 0.1, foremanDockStanding: -3, // presentable < 40 at the vat
  standing: {
    onTimeMinutes: 10,
    goodPerf: 0.85, good: 4,
    okPerf: 0.6, ok: 1,
    bad: -5,
    late: -15, lateMaxHours: 2,
    absent: -35, absentWithChit: -10,
    warningBelow: 15,
    dismissedAt: 0,
  },
  overtime: { standing: 80, hours: 4, cr: 18, sleep: -16 },
  promotion: { standing: 80, sixdays: 3, bonusCr: 6 },
  registration: { start: 60, perDay: -10, report: 40, vagrancyResetTo: 30, fineCr: 20 },
  dayLabour: { drawHours: [6, 13], chance: 0.4, housedChance: 0.6, hours: 6, payCr: 30 },
  letterStanding: 60,
  soil: {
    offShift: { clean: -0.5, wear: -0.1 }, // per hour
    vat: { clean: -20, wear: -4 },
    duct: { clean: -24, wear: -8 },
    clerk: { clean: -6, wear: -1 },
    dayLabour: { clean: -14, wear: -3 },
  },
  clerk: {
    classes: 3, classWeekdays: [1, 3, 5], classHours: [18, 20], classCr: 10,
    exam: { weekday: 5, hour: 10, costCr: 5, presentable: 70, sleep: 50, basePass: 0.6, perStudy: 0.1, maxPass: 0.9, retakeDays: 6 },
    studyHours: 1,
    presentable: 70,
    interview: { chance: 0.7, imbryBonus: 0.1, imbryRegard: 40 },
    earlyApplication: { hours: [6, 7], bonus: 0.1 },
    passPermitCr: 3,
  },
  // Promotion from clerk (data/jobs.js PROMOTIONS): same desk, shift and soiling; the Annex's dress line is unchanged.
  seniorClerk: { presentable: 70 },
  shiftCards: { first: 0.5, secondChance: 0.35, second: 0.75 },
  // P2 additions
  clockInEarlyHours: 1.5, // how long before the start the clock takes your card
  overtimeWindowMinutes: 30, // overtime is offered at the clock this long after the shift ends
  tobinCover: { regard: 40, perSixday: 1 }, // Tobin punches you in once per sixday
  exchange: {
    reportMinutes: 20, registerMinutes: 30, postingsMinutes: 2, applyMinutes: 30, sponsorMinutes: 20,
    applyChance: { ductCrew: 0.55, leadTender: 0, vatTender: 0.5, clerk: 0, seniorClerk: 0 }, applyRetryDays: 1,
    noAddressStatuses: ['lockedOut', 'evicted'],
    drawEntryHours: [[5, 6.25], [12, 13.25]], // when you can put your name in for the 06:00 and 13:00 draws
    drawMinutesAfter: 5, // entering after the draw hour still gets you a late draw this quickly
  },
  classMinutes: 120, classJoinLateMinutes: 30,
  examMinutes: 120, examWindow: [9.5, 10.25],
  interviewMinutes: 45, annexRetryDays: 2,
  letterMinutes: 10, advanceMinutes: 5,
  postingDays: 6, // a posting stays on the board this long
};

// --- CLOTHING -----------------------------------------------------------------------------------
export const CLOTHING = {
  cleanWeight: 0.6, wearWeight: 0.4,
  normMismatchMul: 0.7,
  maskedInKessendine: -10,
  rash: -10,
  tornCap: 15,
  thresholds: { clerk: 70, exam: 70, interview: 70, gate: 55, overlook: 40, foreman: 40, stall: 40, rash: 20, pell: 20 },
  wash: {
    hall: { minutes: 45, costCr: 2, clean: 100 },
    trough: { minutes: 40, litres: 2, soap: 1, clean: 80, wetHours: 6 },
  },
  mend: { minutes: 40, wear: 20, cap: 85 },
  // The Kessendine laundry drop (laundry:drop / laundry:collect): hand in a spare garment, pay up front, collect it
  // clean and pressed once readyHours have passed (and the counter is open). Nothing happens to it while it is away.
  laundry: { costCr: 5, readyHours: 6, clean: 100, pressWear: 5, pressCap: 90, maxTickets: 3 },
  odile: { costCr: 1, wear: 30, cap: 90, regard: 40 },
  outfitMinutes: 3,
  soapUsesPerCake: 4,
  mendUsesPerKit: 5,
};

// --- TRAVEL -------------------------------------------------------------------------------------
export const TRAVEL = {
  ringStops: 140,
  usableStops: 5,
  tripStops: { exchange: 2, vatWorks: 3, terraces: 4, kessGate: 6 },
  overlookHours: [9, 17],
  uppersideHours: 2, // time limit on the dome skin
  slidewalkMul: 2.5,
  slidewalkWidth: 3,
  span: { km: 22, planetKm: 64000 },
  // P1 additions: for the km-travelled stat.
  kmPerHour: { walk: 4.5, express: 40, lift: 3, freight: 2 },
};

// --- CROWD --------------------------------------------------------------------------------------
export const CROWD = {
  curve: [[0, 0.3], [3, 0.15], [5, 0.4], [5.75, 1], [7, 1], [9, 0.6], [13, 0.6], [14, 1], [15, 1], [17, 0.8], [21, 0.8], [22, 1], [23, 1], [24, 0.3]],
  rushDensity: 0.9, rushAqDelta: -6, // in corridors when density ≥ 0.9
  maxNear: 500,
  maxFar: 4000,
  personTriangles: 120,
  colourVariants: 8,
  pushRadius: 1.2, denseSlowMul: 0.7,
  avoidRadius: 1.5, avoidPresentableBelow: 20,
  vignettes: [6, 10],
  theftPerRushHour: 0.03, theftLoss: 0.1, wickWarnRegard: 40,
  overheadCarSeconds: [20, 40],
  passedPerHourAtPeak: 600, // DESIGN: "people passed" stat; agent's choice
};

// --- CARDS --------------------------------------------------------------------------------------
export const CARDS = {
  shift: { first: 0.5, secondChance: 0.35, second: 0.75, minCount: 20 },
  queue: { chance: 0.25, at: 0.5, minCount: 10 },
  moment: { chancePerHour: 0.12, perDay: [1, 3], minCount: 40 },
  sisterLetter: { costCr: 10, everySixdays: [2, 3], managingCr: 300 }, // she writes once you are known to be managing (300 cr saved, the Annex or Lantern Close)
};

// --- EVENTS (chances are per day; DESIGN gives them per sixday) ---------------------------------
export const EVENTS = {
  rollHour: 0,
  maxActive: 2,
  waterCut: { chance: 0.025, allotment: 3, days: 2, announceDays: 1 },
  ventMaintenance: { chance: 0.2 / 6, aq: -15, nights: 1 },
  shiftCancelled: { chance: 0.08 / 6 },
  rentReview: { chance: 1 / 36, rentDelta: 6, announceDays: 6 },
  yeastShock: { chance: 0.12 / 6, priceMul: 1.33, days: 6 },
  coughOutbreak: { chance: 0.08 / 6, coughMul: 2, days: 3 },
  dampSeason: { chance: 0.06 / 6, queueMul: 1.5, days: 4 },
  powerDip: { chance: 0.1 / 6, hours: 2 },
  census: { chance: 1 / 48, home: [20, 22], fineCr: 10 },
  nameDay: { chance: 1 / 60, doleMul: 2 },
  jobOpening: { chance: 0.3 / 6 },
  corvelIll: { afterDay: 12 },
};

// --- NPCS ---------------------------------------------------------------------------------------
export const NPCS = {
  regardStart: 20,
  talkGain: 3, // once per day per person
  thresholds: [40, 60],
  odile: { borrowCr: 2, borrowEverySixdays: 1, repayChance: 0.7 },
  hollis: { signHelpRegard: 10 },
  corvel: { sitMinutes: 20, sitRegard: 8, ventRegard: 50 },
  wick: { rumourCr: 0.5 },
  knownRegard: 60,
};

// --- NEWS ---------------------------------------------------------------------------------------
export const NEWS = {
  perDay: 4,
  ringSize: 40,
  wireExplainsPriceOneIn: 6,
  minTemplates: 60,
  minSectorNames: 120,
};

// --- GOALS --------------------------------------------------------------------------------------
export const GOALS = {
  hintDays: 6,
  keepTheDoorStreak: 4,
  breatheEasier: { air: 50, days: 3 },
  knownOnTheRow: { regard: 60, people: 3 },
  somethingPutBy: 300,
  uppersideRevealCr: 200,
  sixdayCard: { weekday: 5, hour: 22 },
};

// --- CENSUS -------------------------------------------------------------------------------------
export const CENSUS = {
  planetAtStart: 41206113904, // HUD figure at t = 0; it ticks upward
  planetGrowthPerHour: 9000, // DESIGN: "ticks upward" — births minus deaths, agent's choice
  birthsPerHour: 60000,
  deathsPerHour: 51000,
  sectorAtStart: 51000000,
  sectorGrowthPerHour: 11,
  corridor: 212000,
  hive: 38416,
  worlds: 25000000,
  roofedKm2: 194000000,
  roundsKm2: 3,
  sectors: 800,
  levels: 140,
  playerLevel: -62,
};

// --- PLAYER -------------------------------------------------------------------------------------
export const PLAYER = {
  walkSpeed: 1.6, // m/s; DESIGN gives only multipliers, agent's choice
  hurryMul: 1.6,
  reach: 1.8, // metres to a hotspot anchor for the prompt
  slowMul: 0.8, // need-driven slowdowns (water, sleep, air)
  healthSlowMul: 0.85,
  denseCrowdMul: 0.7,
};

// --- CAMERA -------------------------------------------------------------------------------------
export const CAMERA = {
  fov: 62, near: 0.15,
  distance: 3.2, height: 1.7,
  zoom: [1.6, 7],
  pitchDeg: [-60, 80],
  craneSeconds: 1.5,
  rideConeDeg: 120,
  swayBelowSleep: 30,
};

// --- RENDER -------------------------------------------------------------------------------------
export const RENDER = {
  quality: 'high', // 'low' halves far counts and the crowd cap
  lowQualityMul: 0.5,
  pixelRatioMax: 1.5,
  far: 3000,
  overlookFar: 80000,
  budget: { drawCalls: 150, triangles: 500000, pointLights: 4, fps: 60 },
  fogAt: { distance: 1800, opacity: 0.9 },
  recession: { simpleTo: 600, shellTo: 4000 },
  well: { diameter: 30, ringWidth: 4, levelPitch: 4, topLevel: -20, bottomLevel: -140, rings: 120, windowQuads: 20000, gravColumns: 3 },
  ride: { tunnelSegments: 40, speed: 60, crossEverySeconds: [3, 5], hollowSeconds: 6, hollowKm: 3 },
  overlook: { domes: 6000, domeSizes: 5, curvatureRadius: 900000, palatineKm: 3140 },
  mapLevels: 5,
};

// --- AUDIO --------------------------------------------------------------------------------------
export const AUDIO = {
  humHz: [41, 55],
  breathSeconds: 40,
  reverbSeconds: { cell: 0.2, tallowRow: 2.5, hive: 6, junction: 4, overlook: 3 },
  coinSeconds: 6,
  heartbeatBelowHealth: 15,
};

// --- SAVE ---------------------------------------------------------------------------------------
export const SAVE = {
  key: 'ecumenopolis.save.v1',
  schemaVersion: 1,
  logSize: 80,
};
