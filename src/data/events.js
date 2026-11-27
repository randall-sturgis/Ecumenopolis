// World events (§8.4). Owner: P3.
// EventDef: { id, title, chance (per day), lead (days between the roll and the start; 0 = today), startHour?,
//   startHours? ([a, b]: a random whole hour in that range), hours (how long it runs), once?, afterDay?,
//   counts (toward EVENTS.maxActive), mods: {…}, announce? (bulletin when it is scheduled), board? (row
//   noticeboard line when it starts), wire? (an Imperial wire item when it starts), ending? (log line when
//   it ends), rumour (what Wick or Pell says the day before) }
// `mods` keys match state.world.mods: aq: { placeId: delta }, price: { tag: mul }, allotment, queueMul,
// coughMul, rentDelta, works, plus dim, doleMul, overlookFree, banners, census (flags the stage may read).
// Text slots: {sector} {world} {office} {weekday} {n}. Rolls happen at 00:00 for `lead` days ahead, so the
// next day's events are already known (to Wick, to Brannoch, and to the bulletin where `announce` is set).
// DESIGN: per-sixday chances in §8.4 are rolled daily as chance/6 (config.EVENTS keeps the per-day figure).
import { EVENTS as E } from '../config.js';

export const EVENTS = {
  waterCut: {
    id: 'waterCut', title: 'Water cut', chance: E.waterCut.chance, lead: E.waterCut.announceDays, hours: E.waterCut.days * 24, counts: true,
    days: E.waterCut.days, announceDays: E.waterCut.announceDays,
    mods: { allotment: E.waterCut.allotment },
    announce: 'The Hydraulic Board announces a reduced allotment from {weekday}: 3 L per Tally card for two days, owing to works at the {sector} cistern. The Board regrets.',
    board: 'Water allotment reduced to 3 L for two days. The Hydraulic Board regrets. (Somebody has written underneath: "So do we.")',
    ending: 'The water allotment is back to 4 L. The tap gallery queue, briefly, seems almost cheerful.',
    rumour: 'water cut from tomorrow. Three litres. Fill everything you own',
  },
  ventMaintenance: {
    id: 'ventMaintenance', title: 'Vent maintenance, Hive 12', chance: E.ventMaintenance.chance, lead: 1, startHour: 20, hours: 12, counts: true,
    nights: E.ventMaintenance.nights,
    mods: { aq: { cell: E.ventMaintenance.aq, lanternCell: E.ventMaintenance.aq } },
    announce: 'The Bureau of Ventilation will service the Hive 12 trunk overnight on {weekday}, 20:00–08:00. Cell registers will run low.',
    board: 'Vent maintenance tonight, Hive 12, 20:00 to 08:00. Registers will run low. Sleep with a mask if you have one.',
    ending: 'The fitters have gone. The vent register breathes out like someone who has been holding it.',
    rumour: 'the fitters are doing the Hive 12 trunk tomorrow night. Your vent goes thin. Mask to bed',
  },
  shiftCancelled: {
    id: 'shiftCancelled', title: 'Culture Works No. 3 closed', chance: E.shiftCancelled.chance, lead: 1, hours: 24, counts: true, days: 1,
    mods: { works: 'closed' },
    announce: 'Culture Works No. 3, Marrow Reach: closed {weekday} for decontamination. Dawn shift stood down without pay.',
    board: 'Culture Works No. 3 closed today: contamination in the dawn hall. Shift unpaid. The foreman says go home and stay home.',
    ending: 'Culture Works No. 3 is open again. The vats smell, if anything, slightly more of themselves.',
    rumour: 'the works is shutting tomorrow. Something got in the cultures. Nobody gets paid',
  },
  rentReview: {
    id: 'rentReview', title: 'Rent review', chance: E.rentReview.chance, lead: E.rentReview.announceDays, startHour: 12, hours: 1, counts: false,
    announceDays: E.rentReview.announceDays,
    mods: { rentDelta: E.rentReview.rentDelta },
    announce: 'Registry of Residence: following review, bunk-cell rents in Hive 12 rise by 6 cr per sixday from {weekday} noon.',
    board: 'Rent review: bunk cells +6 cr per sixday, from today. The Registry of Residence thanks residents for their understanding, which it has assumed.',
    rumour: 'rent goes up next sixday. Six. Hollis looked sad about it, I think. Hard to tell with Hollis',
  },
  yeastShock: {
    id: 'yeastShock', title: 'Yeast prices up a third', chance: E.yeastShock.chance, lead: 1, hours: E.yeastShock.days * 24, counts: true,
    days: E.yeastShock.days,
    mods: { price: { yeast: E.yeastShock.priceMul } },
    board: 'Yeast prices up a third from today. Brannoch apologises in advance, in chalk.',
    wire: 'A culture blight in the vat sectors of {world} has cut yeast-stock exports by a fifth, the Chamber of Provisions reports. Prices across the inner sectors are expected to adjust.',
    ending: 'Yeast is back to one-fifty a cake. Brannoch rubs the old price back onto his board with visible relief.',
    rumour: 'yeast goes up tomorrow. A third. Something far away died. A whole vat of it',
  },
  coughOutbreak: {
    id: 'coughOutbreak', title: 'Grey cough on the Row', chance: E.coughOutbreak.chance, lead: 0, hours: E.coughOutbreak.days * 24, counts: true,
    days: E.coughOutbreak.days,
    mods: { coughMul: E.coughOutbreak.coughMul },
    announce: 'Sanitary Commission: grey cough cases on Tallow Row and adjoining levels are above the seasonal figure. Residents are advised to mask in corridors.',
    board: 'Grey cough on the Row. Masks advised. Sister Amaryn asks that you cough into your elbow and not onto the bench.',
    ending: 'The coughing on the Row has thinned out to its ordinary level, which is to say, still some.',
    rumour: 'the cough\'s going round. Mask up. I\'ve got a scarf, does that count? It doesn\'t count',
  },
  dampSeason: {
    id: 'dampSeason', title: 'Damp season', chance: E.dampSeason.chance, lead: 0, hours: E.dampSeason.days * 24, counts: true,
    days: E.dampSeason.days,
    mods: { queueMul: E.dampSeason.queueMul },
    announce: 'Condensation season on levels −60 to −70. The Bureau of Ventilation reminds residents that damp is normal and will pass.',
    board: 'Damp season. Walls are sweating; so is the infirmary. Expect longer waits. The sisters ask for patience and, if you have any, dry socks.',
    ending: 'The walls have stopped sweating. The infirmary bench is merely full again, instead of overflowing.',
    rumour: 'damp\'s coming. Walls go wet and everyone gets the sniffles and the infirmary goes mad',
  },
  powerDip: {
    id: 'powerDip', title: 'Power dip', chance: E.powerDip.chance, lead: 1, startHours: [9, 16], hours: E.powerDip.hours, counts: true,
    mods: { dim: true },
    announce: 'Office of Panels and Hours: a load reduction is scheduled for Ostrevane on {weekday}. Panels may dim for up to two hours during daybright.',
    board: 'Power dip today: panels will dim for about two hours, some time after nine. Walk carefully; the slidewalk keeps going.',
    ending: 'The panels come back up all at once, and a whole corridor says "ah" without meaning to.',
    rumour: 'the panels go dark for a bit tomorrow. Daytime. Everyone walks into everyone',
  },
  census: {
    id: 'census', title: 'Census night', chance: E.census.chance, lead: 1, hours: 24, counts: true, days: 1,
    home: E.census.home, fineCr: E.census.fineCr,
    mods: { census: true },
    announce: 'Office of the Census: Ostrevane will be enumerated on {weekday}. Residents must be at their registered address 20:00–22:00. Absence carries a fine of 10 cr.',
    board: 'Census night: be at home 20:00–22:00 or pay a 10 cr fine. The clerks knock once.',
    rumour: 'census tomorrow night. Be home by eight or it\'s ten credits. They count you. Like, actually count',
  },
  nameDay: {
    id: 'nameDay', title: "The Emperor's Name-Day", chance: E.nameDay.chance, lead: 1, hours: 24, counts: true, days: 1,
    mods: { doleMul: E.nameDay.doleMul, overlookFree: true, banners: true },
    announce: 'In honour of the Emperor\'s Name-Day on {weekday}: a double dole at every Provision Hall, and free entry to the sector overlooks.',
    board: 'The Emperor\'s Name-Day. Double dole; the Overlook is free. Banners have been issued. Please hang them the right way up this year.',
    wire: 'The Emperor observes his Name-Day in {district}. The Chancery reports that some nine hundred worlds sent greetings, and that each was read.',
    ending: 'The Name-Day banners are coming down. Somebody has kept one as a blanket.',
    rumour: 'Name-Day tomorrow! Double dole, free Overlook. I\'m going to look at the Emperor. Well. Towards him',
  },
  jobOpening: {
    id: 'jobOpening', title: 'New postings at the Exchange', chance: E.jobOpening.chance, lead: 1, hours: 6 * 24, counts: false,
    mods: {},
    announce: 'Ostrevane Exchange: new postings on the board from {weekday}.',
    board: 'New postings at the Exchange. Get there early; examiners read the early ones with tea.',
    rumour: 'the Exchange is putting up new postings tomorrow. Go early. Imbry likes early',
  },
  corvelIll: {
    id: 'corvelIll', title: 'Corvel is laid up', chance: 0.2, once: true, afterDay: E.corvelIll.afterDay, lead: 0, hours: 4 * 24, counts: false,
    mods: {},
    board: 'Corvel Anst, 3302-F, is laid up with the cough. Soup and company welcome, 17:00–20:00. Do not let him talk you into cards.',
    ending: 'Corvel is back on his stool, thinner, wrapped in two coats, and very pleased with himself for it.',
    rumour: 'old Corvel\'s sick. Real sick. Somebody should take him something',
  },
};

export const EVENT_IDS = Object.keys(EVENTS);
