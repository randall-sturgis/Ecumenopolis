// Prose: intro cards, opening hints, arcs, ending cards, sixday summary lines, names, and the small fixed
// texts of the social actions (§9). Owner: P3. Observe notes live on each PlaceDef (data/places.js);
// the time-of-day afterthoughts for them live here (OBSERVE_LATE).
// Tone (§0): dignified, wry and specific, never pitying. The Empire is vast and indifferent, and the
// people on your row are not.

export const YEAR_LABEL = 'Imperial Year 12,071';

// Shown one after another when a new life begins. { title, text }.
export const INTRO_CARDS = [
  {
    title: 'Cell 4417-K',
    text: 'The ceiling panels brighten at 06:00 whether you slept or not. Through the wall, your neighbour is already ' +
      'coughing in the key of the morning. You have a bunk, a shelf, a vent register that rattles, and a door that locks. ' +
      'That last one is worth more than it sounds.',
  },
  {
    title: 'The small sums',
    text: 'Your flask holds a litre and has half of one in it. Your mask cartridge has three hours left. The vat shift at ' +
      'Culture Works No. 3 lasts eight, and the time clock does not care how far away you live. Two yeast cakes on the shelf. ' +
      'One clean-ish tunic. Thirty-four credits.',
  },
  {
    title: 'Restday noon',
    text: 'Rent is sixty-six credits, due on Restday at twelve. Steward Hollis Vane will not shout about it; he will simply ' +
      'write it down, which is worse. Water first, then food, then the shift. Everything else is a choice about which ' +
      'thing to let slide.',
  },
  {
    title: 'Trantor',
    text: 'Forty-one billion people, a sky made of metal, and eight hundred sectors that keep their own clocks. ' +
      'The Empire will never know your name. Tallow Row might. Go and see who is up.',
  },
];

// Opening hints, days 1–6 (§9.1). Each drops away once it has done its job (see sim/goals.js hints()).
export const HINTS = [
  'Water first: the tap gallery.',
  'The mask cartridge is nearly done.',
  'Clock in by 06:30.',
  '66 cr by Restday noon.',
];

// "Things on my mind" (§9.1): the arcs' journal text. Steps are shown as a checklist where there are several.
export const ARC_TEXT = {
  keepTheDoor: {
    title: 'Keep the Door',
    desc: 'Pay the rent on time, four sixdays running. A door that locks is the first thing; everything else hangs on it.',
    steps: ['First Restday', 'Second Restday', 'Third Restday', 'Fourth Restday'],
  },
  clearTheBooks: {
    title: 'Clear the Books',
    desc: 'Owe nobody anything at the end of a sixday: not Sallow Fen, not the hospital, not the foreman, not Brannoch\'s slate. ' +
      'It only counts once you have owed something.',
    steps: ['A sixday ends with no debt'],
  },
  breatheEasier: {
    title: 'Breathe Easier',
    desc: 'Own a mask and keep your breath at 50 or better for three whole days. Lungs keep a ledger too.',
    steps: ['One clear day', 'Two clear days', 'Three clear days'],
  },
  theCollar: {
    title: 'The Collar',
    desc: 'The clerical certificate, a collar suit and a post at the Kessendine Records Annex. Seventy a shift, ' +
      'a desk, a chair. The commute starts at four in the morning.',
    steps: ['Three evening classes at the Exchange', 'Pass the clerical exam (Restday 10:00)', 'A Kessendine collar suit',
      'A hiring letter from Foreman Ourey', 'The Annex interview', 'A first shift at the Annex'],
  },
  upNineLevels: {
    title: 'Up Nine Levels',
    desc: 'A cell in Lantern Close, at −53: cleaner air, a tap of your own and a door nobody coughs through. ' +
      'A hundred and twenty down and a hundred a sixday.',
    steps: ['Move to Lantern Close'],
  },
  seeTheSky: {
    title: 'See the Sky',
    desc: 'The Sennet Spire Overlook, by the spur from Exchange Plaza: twenty credits, a clean collar, and the real sky ' +
      'for as long as the usher allows.',
    steps: ['Stand at the Overlook'],
  },
  knownOnTheRow: {
    title: 'Known on the Row',
    desc: 'Be someone three people would notice was missing.',
    steps: ['One friend', 'Two friends', 'Three friends'],
  },
  weatherAFever: {
    title: 'Weather a Fever',
    desc: 'Get through an illness on your feet, without collapsing.',
    steps: ['Recover from an illness'],
  },
  somethingPutBy: {
    title: 'Something Put By',
    desc: 'Hold three hundred credits at once. Not to spend. Just to have.',
    steps: ['300 cr in hand'],
  },
  upperside: {
    title: 'Upperside',
    desc: 'There is a hatch at the Overlook that opens onto the outside of the world. It costs four hundred credits and ' +
      'an Exchange sponsor\'s stamp, and nobody you know has been through it.',
    steps: ['An Upperside permit and a sponsor stamp', 'Go up through the hatch'],
  },
};

// The quiet card when an arc is achieved: { title, text }.
export const ARC_DONE = {
  keepTheDoor: { title: 'Four Restdays', text: 'Four Restdays, four times on time. Hollis has stopped looking up when you pay. In the steward\'s ledger that counts as warmth.' },
  clearTheBooks: { title: 'Square', text: 'You owe nobody anything. It lasts as long as it lasts. Tonight it is a kind of quiet you can hear.' },
  breatheEasier: { title: 'Three clear days', text: 'Three days without the catch in your chest. You take the stairs on the ramp and notice, at the top, that you are not counting your breaths.' },
  theCollar: { title: 'A desk at the Annex', text: 'A desk, a chair, a carrel number and a pass that turns the gate light green. Somewhere a vat is being tended by somebody else. You hope they got the good locker.' },
  upNineLevels: { title: 'Lantern Close', text: 'Nine levels up. The air tastes of nothing at all, which turns out to be the luxury. You keep listening for the old vent and hearing your own heart instead.' },
  seeTheSky: { title: 'The sky', text: 'It is not a ceiling. It does not have panels. It moved while you watched it. On the lift down, nobody speaks, and you understand that nobody ever does.' },
  knownOnTheRow: { title: 'Known', text: 'Three people on Tallow Row would notice if you stopped coming. On a planet of forty-one billion that is not a small number. It is the only number that is not small.' },
  weatherAFever: { title: 'Through it', text: 'The fever went the way fevers go, without asking. You kept your feet the whole time. The body is a stubborn tenant.' },
  somethingPutBy: { title: 'Three hundred', text: 'Three hundred credits, all at once, all yours. You count it twice and then put it away and do not think about it, which is the point of having it.' },
  upperside: { title: 'Upperside', text: 'Wind with nobody making it. Rain that was not scheduled. The roof of the world under your boots, curving away in every direction. You stay until the escort taps your shoulder, and then a little longer.' },
};

// Endings (§9.3). The driver shows `title`, `text` and, for the register, `corvel` if Corvel's regard ≥ 50.
export const ENDINGS = {
  register: {
    title: 'Entered in the register',
    text: 'One resident of Ostrevane Sector, Tally number and all: entered in the sector register. Trantor recorded some 51,000 deaths that hour.',
    corvel: 'On Restday, Corvel writes your name on the hive\'s name board, in the careful capitals of a man who has done it before, and sits a while with the chalk in his hand.',
  },
  outshipped: {
    title: 'Outshipped',
    text: 'The Emigration Bureau settles your debts against an indenture: eleven years on an outworld grain farm, passage included. ' +
      'By Primday your Tally card is void and your name is off the Row. On the far world there is a sky every day, and nobody there has heard of Tallow Row.',
  },
  buttons: { wake: 'Wake at the last dawn', anew: 'Begin a new life' },
};

// Escalating warnings shown in the journal and ledger as an ending approaches (see goals.endingWarnings).
export const WARNINGS = {
  secondCollapse: 'Two collapses inside twelve days. The hospital clerk wrote "again" in the margin. A third would be the last.',
  hospitalDebt: 'Hospital debt over {debt}. If you collapse while it stands at 150 or more, the register takes you.',
  hospitalDebtHigh: 'Hospital debt {debt}. One more collapse would be your last. Eat, drink, sleep: the dull things.',
  outshipStart: 'No door and {debt} owed. The Emigration Bureau counts days like this. {days} of 6.',
  outshipNear: 'The Emigration Bureau has your file open. {days} of 6 days without a door and over 200 cr in debt.',
};

// The sixday card (Restday 22:00): built by data/cards.js sixdayCard() from these lines.
export const SIXDAY = {
  title: 'Sixday {sixday}',
  lines: [
    'Earned {earned}. Spent {spent}.',
    'Nights at home: {nights} of 6. Shifts worked: {shifts}.',
    'You passed about {passed} people this sixday. You spoke to {spoken}.',
  ],
  // One closing line chosen by how the sixday went.
  closers: {
    good: 'A sixday that held. You would not call it good out loud, in case it heard you.',
    lean: 'A lean sixday. The Row has seen leaner, and so, now, have you.',
    hard: 'A hard sixday. It is over, which is the main thing a sixday can be.',
    homeless: 'A sixday without your own door. The Row is a different place from a bench.',
  },
  button: 'Restday night',
};

// "You passed about 3,940 people today. You spoke to 4." — logged when you first lie down each day.
export const DAY_LINE = 'You passed about {passed} people today. You spoke to {spoken}.';

// New lives: the name list (§9.3 "new name from data/text.js").
export const NAMES = [
  'Teo Vey', 'Ansel Ruy', 'Mira Hask', 'Dov Pellan', 'Ysolde Karr', 'Bram Tully', 'Ines Varro', 'Quill Edda',
  'Sabe Lornet', 'Kit Ammory', 'Oren Dace', 'Nella Fosk', 'Hob Carrin', 'Liss Marrow', 'Petra Quayle', 'Jory Vant',
  'Esk Tolliver', 'Wenna Brisk', 'Arno Pike', 'Della Strand', 'Fen Ostry', 'Coll Varden', 'Rue Hallam', 'Tamsin Orle',
];

// Generic lines for talk with nobody in particular, and the status lines for observe:vent.
export const GENERIC = {
  talk: ['They nod and go on with their day.', 'A shrug, not unfriendly. Everyone is on their way somewhere.', 'They are busy. So, to be fair, are you.'],
  ventPaid: 'Levy paid. Register at 60%.',
  ventUnpaid: 'Levy unpaid. Register at 40%, and it sounds it.',
  ventFixed: 'Levy paid. Register at 66%. Corvel\'s bent wire is still holding the flap.',
  away: '{name} is not here just now.',
  awayWhen: '{name} is usually here {when}.',
};

// Coin drop at the hive railing (§7.2): the coin rings for six seconds and never lands.
export const COIN_LINES = [
  'The coin goes over the rail and rings off a railing, and another, and another, for six whole seconds. It never lands. Not that you hear.',
  'Down it goes, past a hundred kitchens and a hundred quarrels. The ringing gets smaller and smaller and then it is only the hum.',
  'You listen for the bottom. Somewhere below −140 there is presumably a floor covered in a century of other people\'s tenth-credits.',
  'It catches the light at −80 and then it is gone. Someone on a lower ring will have a very small, very good day.',
];

// The Overlook plaque (read:plaque).
export const PLAQUE = [
  'SENNET SPIRE OVERLOOK · LEVEL −3',
  'From this gallery a resident of Ostrevane may see the dome skin of Trantor to a horizon of some 70 kilometres.',
  'Beyond it, the bright point to the north-west is the glow over the Palatine Reach, 3,140 km, whose lights carry over the curve.',
  'The sky above you is real. Its weather is not regulated by any office. Visitors are asked not to rely on it.',
  'Dedicated in the 11,904th year of the Empire, by subscription of the residents of Ostrevane, who wished to see it.',
];

// Hive residents' board (read:board at the hive): fixed lines; the news ring supplies the rest.
export const HIVE_BOARD = [
  'HIVE 12 · 38,416 RESIDENTS · AIR GRADE C',
  'Steward\'s office 08:00–20:00. Rent is due Restday 12:00. Arrears payable at the office only.',
  'Residents are reminded that the railing is not a shelf.',
];

// Lantern Close residents' board.
export const LANTERN_BOARD = [
  'LANTERN CLOSE · LEVELS −53 TO −40 · RESIDENCE GRADE B',
  'Metered taps are read on Primday. Please report drips; you are paying for them.',
  'Quiet hours 22:00–05:00. Lantern Close thanks you for being the sort of resident who does not need telling.',
];

// Corvel's stories: told one at a time when you sit with him; each joins the journal (§8.2).
export const CORVEL_STORIES = [
  { id: 'heatGoes', title: 'Where the heat goes', text: 'Every warm thing in Ostrevane — you, the vats, the panels, the expressway belts — sends its heat down to the sump, and the sump sends it up the towers, and the towers send it to the sky. "So when you are cold, {first}, remember: it was never yours. You were only holding it for a while."' },
  { id: 'quietDay', title: 'The day −104 went quiet', text: 'Thirty years ago the heat pumps on the sump stopped for eleven minutes. Corvel says you could hear the whole sector breathing. "Fifty million people, and every one of them stopped talking at once to listen for what had stopped. Then it started again, and they all went back to arguing."' },
  { id: 'sky', title: 'The once he saw the sky', text: 'He went to the Overlook in his twenties, with a girl from the Swing shift. "Grey, it was. Raining. Ugliest weather you ever saw." A long pause. "I still think about it most days."' },
  { id: 'emperor', title: 'The Emperor\'s cake', text: 'On a Name-Day once, the Provender Ministry sent every resident a sweet cake stamped with the Emperor\'s face. "We ate his chin first. Everyone did. Nobody planned it. There\'s a lesson in that, but I never worked out what."' },
  { id: 'counting', title: 'The man who counted', text: 'A stoker on his crew once tried to count the levels of the sump stair by hand, one tally mark per level, all the way down. "He got to a number nobody else ever checked. Wrote it on the wall. Still there. That was the whole of his fame and he was content with it."' },
  { id: 'steward', title: 'Hollis as a boy', text: '"Your steward was a boy on this Row. Lost a tooth on that bench, the second one. Cried until Brannoch\'s father gave him a cake. Don\'t tell him I told you. Do tell him I remember."' },
  { id: 'wife', title: 'Annis', text: 'His wife ran the wash-hall boilers for twenty years. "Never once scalded. Never once late. Came home smelling of soap and steam, and I would have married her again every day." He does not say anything after that, and you do not need him to.' },
  { id: 'register', title: 'The name board', text: 'When someone on the hive dies, Corvel writes their name on the board by the lift in chalk. "The sector writes them in the register. That\'s for the sector. The board\'s for us. Somebody ought to see the name who knew the face."' },
  { id: 'luck', title: 'Luck', text: '"There are forty-one billion of us and every one thinks they\'re unlucky. Can\'t all be right." He considers. "Could all be right, I suppose. Big place."' },
];

// Corvel fixes your vent register at regard 50 (§8.2): logged when it happens.
export const CORVEL_VENT = 'That evening Corvel comes by with a bent wire, a torch and a great deal of opinion. Twenty minutes later the register sits open a finger wider and has stopped rattling. "Levy pays for the air," he says. "Doesn\'t pay for anyone to aim it."';

// Wick's rumours (talk option, 0.5 cr): what he says when there is nothing scheduled.
export const WICK_NOTHING = [
  '"Nothing tomorrow. Honest. Boring as a Quartday." He keeps the coin anyway; that is the business.',
  '"Tomorrow is just tomorrow. I asked everyone." He looks genuinely sorry about it.',
];

// Theft in crowds (§8.4).
export const THEFT = {
  lost: 'A jostle at the slidewalk, a hand that was not yours. {amount} lighter, and nobody to say it to.',
  warned: 'Wick appears at your elbow. "Pocket," he says, and a hand behind you withdraws into the crowd. He is gone before you can thank him.',
};

// Your door, by home (the cell builders draw the same numbers), and the next door along.
export const HOME_DOORS = {
  cell: { door: '4417-K', next: '4418-K' },
  lanternCell: { door: '0212-C', next: '0213-C' },
};

// The census night (§8.4).  {next} is the next door along from yours.
export const CENSUS_LINES = {
  counted: 'A census clerk knocks, checks your face against the Tally, says "Present," and moves on to {next}. You have been counted.',
  fined: 'You were not home for the census. A fine of {fine} has been entered against your Tally.',
};

// The Upperside escort (§7.3).
export const UPPERSIDE = {
  enter: 'The hatch wheel turns stiffly. Above it, a short ladder and then — wind.',
  escort: 'Two hours. The escort taps your shoulder, not unkindly, and the hatch closes the sky behind you.',
};
