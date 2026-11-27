// Prose: intro cards, opening hints, ending cards, sixday summary lines, names (§9).
// Owner: P3 — stub from skeleton (final shapes). Observe notes live on each PlaceDef.

export const YEAR_LABEL = 'Imperial Year 12,071';

export const INTRO_CARDS = [
  { title: 'Cell 4417-K', text: 'The ceiling panels brighten at 06:00 whether you slept or not.' },
  { title: 'Sums', text: 'Your flask holds a litre. Your mask has three hours left in it. The shift lasts eight.' },
  { title: 'Restday', text: 'You have 34 credits, and rent is due on Restday at noon.' },
  { title: 'Trantor', text: 'One of forty-one billion. The machine does not know you are here. The Row does.' },
];

export const HINTS = [
  'Water first: the tap gallery.',
  'The mask cartridge is nearly done.',
  'Clock in by 06:30.',
  '66 cr by Restday noon.',
];

export const ENDINGS = {
  register: {
    title: 'Entered in the register',
    text: 'Resident 4417-K, Tallow Row, Ostrevane: entered in the sector register. Trantor recorded some 51,000 deaths that hour.',
    corvel: 'Corvel writes your name on the hive\'s name board, in the careful hand of a man who has done it before.',
  },
  outshipped: {
    title: 'Outshipped',
    text: 'The Emigration Bureau settles your debts against an indenture: an outworld farm, a sky you will see every day.',
  },
  buttons: { wake: 'Wake at the last dawn', anew: 'Begin a new life' },
};

export const SIXDAY_LINES = [
  'You passed about {passed} people this sixday. You spoke to {spoken}.',
  'Earned {earned}. Spent {spent}. Nights at home: {nights}.',
];

export const NAMES = ['Teo Vey', 'Ansel Ruy', 'Mira Hask', 'Dov Pellan', 'Ysolde Karr', 'Bram Tully', 'Ines Varro', 'Quill Edda'];

// Generic lines for `talk` with no named person, and status lines for observe:vent.
export const GENERIC = {
  talk: ['They nod and go on with their day.'],
  ventPaid: 'Levy paid. Register at 60%.',
  ventUnpaid: 'Levy unpaid. Register at 40%, and it sounds it.',
};
