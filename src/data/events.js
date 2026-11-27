// World events (§8.4). Owner: P3 — stub from skeleton (final shape).
// EventDef: { id, chance (per day), days?, hours?, announceDays?, once?, afterDay?, mods: {…}, news?, board? }
// `mods` keys match state.world.mods: aq: { placeId: delta }, price: { tag: mul }, allotment, queueMul,
// coughMul, rentDelta, works.
import { EVENTS as E } from '../config.js';

export const EVENTS = {
  waterCut: { id: 'waterCut', chance: E.waterCut.chance, days: E.waterCut.days, announceDays: E.waterCut.announceDays,
    mods: { allotment: E.waterCut.allotment }, board: 'Water allotment reduced to 3 L for two days. The Hydraulic Board regrets.' },
  ventMaintenance: { id: 'ventMaintenance', chance: E.ventMaintenance.chance, nights: E.ventMaintenance.nights,
    mods: { aq: { cell: E.ventMaintenance.aq } }, board: 'Vent maintenance tonight, Hive 12. Registers will run low.' },
  shiftCancelled: { id: 'shiftCancelled', chance: E.shiftCancelled.chance, days: 1,
    mods: { works: 'closed' }, board: 'Culture Works No. 3 closed tomorrow: contamination. Shift unpaid.' },
  rentReview: { id: 'rentReview', chance: E.rentReview.chance, announceDays: E.rentReview.announceDays,
    mods: { rentDelta: E.rentReview.rentDelta }, board: 'Rent review: bunk cells +6 cr per sixday from next Restday.' },
  yeastShock: { id: 'yeastShock', chance: E.yeastShock.chance, days: E.yeastShock.days,
    mods: { price: { yeast: E.yeastShock.priceMul } }, board: 'Yeast prices up a third. Something far away went wrong.' },
  coughOutbreak: { id: 'coughOutbreak', chance: E.coughOutbreak.chance, days: E.coughOutbreak.days,
    mods: { coughMul: E.coughOutbreak.coughMul }, board: 'Grey cough on the Row. Masks advised.' },
  dampSeason: { id: 'dampSeason', chance: E.dampSeason.chance, days: E.dampSeason.days,
    mods: { queueMul: E.dampSeason.queueMul }, board: 'Damp season. The infirmary asks for patience.' },
  powerDip: { id: 'powerDip', chance: E.powerDip.chance, hours: E.powerDip.hours,
    mods: {}, board: 'Power dip expected. Panels may dim during the day.' },
  census: { id: 'census', chance: E.census.chance, days: 1, home: E.census.home, fineCr: E.census.fineCr,
    mods: {}, board: 'Census night: be at home 20:00–22:00 or pay a 10 cr fine.' },
  nameDay: { id: 'nameDay', chance: E.nameDay.chance, days: 1,
    mods: {}, board: "The Emperor's Name-Day. Double dole; the Overlook is free." },
  jobOpening: { id: 'jobOpening', chance: E.jobOpening.chance, days: 6,
    mods: {}, board: 'New postings at the Exchange.' },
  corvelIll: { id: 'corvelIll', chance: 0, once: true, afterDay: E.corvelIll.afterDay,
    mods: {}, board: "Corvel's stool is empty this morning." },
};

export const EVENT_IDS = Object.keys(EVENTS);
