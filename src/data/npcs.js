// Named people (§8.2). Owner: P3 — stub from skeleton (final shapes; P3 writes ≥ 12 lines each).
// NpcDef: { id, name, role, regardStart, schedule: [{ days: [0..5] | 'all', from, to, placeId, spot }],
//   lines: { default: [...], low?: [...], warm?: [...] }, palette, minor? }
// DESIGN: schedule hours are local to the place's light schedule (so the Overlook usher keeps sky hours).
// Spots are anchor ids in that place (hotspot or entry ids). `minor` people (the inspector, the usher)
// exist so their hotspots can use `talk:<id>`; they keep regard like anyone else.
import { NPCS as N } from '../config.js';

const WEEKDAYS = [0, 1, 2, 3, 4];

export const NPCS = {
  odile: {
    id: 'odile', name: 'Odile Marsk', role: 'Widowed neighbour', regardStart: N.regardStart, palette: '#8f6f8a',
    schedule: [{ days: 'all', from: 17, to: 21, placeId: 'hive', spot: 'odileDoor' }],
    lines: { default: ['"You look like the shift chewed you. Sit a minute."', '"My husband used to say the vent sings in B flat. It does not."'] },
  },
  brannoch: {
    id: 'brannoch', name: 'Brannoch Tey', role: 'Cake seller', regardStart: N.regardStart, palette: '#b0873e',
    schedule: [{ days: 'all', from: 5, to: 20, placeId: 'tallowRow', spot: 'brannoch' }],
    lines: { default: ['"Two cakes or the usual one?"', '"Yeast is yeast. Mine is just warmer."'] },
  },
  pell: {
    id: 'pell', name: 'Pell Avory', role: 'Noodle counter', regardStart: N.regardStart, palette: '#c0563a',
    schedule: [{ days: 'all', from: 11, to: 23, placeId: 'tallowRow', spot: 'pell' }],
    lines: { default: ['"Sit, sit. You have news or you want news?"', '"Someone on −64 got a Kessendine post. Imagine the collar on him."'] },
  },
  hollis: {
    id: 'hollis', name: 'Hollis Vane', role: 'Steward, Hive 12', regardStart: N.regardStart, palette: '#55606e',
    schedule: [{ days: 'all', from: 8, to: 20, placeId: 'hive', spot: 'stewardOffice' }],
    lines: { default: ['"Rent is Restday noon. It was Restday noon last sixday too."', '"Thirty-eight thousand four hundred and sixteen. I keep the sign current."'] },
  },
  gadd: {
    id: 'gadd', name: 'Gadd Ourey', role: 'Foreman, Culture Works No. 3', regardStart: N.regardStart, palette: '#4d5b3c',
    schedule: [{ days: WEEKDAYS, from: 6, to: 15, placeId: 'vatWorks', spot: 'foreman' }],
    lines: { default: ['"Your vat, your numbers. Keep them boring."', '"On time is early. Early is on time. Late is a conversation."'] },
  },
  tobin: {
    id: 'tobin', name: 'Tobin Rusk', role: 'Co-worker', regardStart: N.regardStart, palette: '#6b7d8f',
    schedule: [
      { days: WEEKDAYS, from: 6.5, to: 14.5, placeId: 'vatWorks', spot: 'tobin' },
      { days: 'all', from: 18, to: 21, placeId: 'tallowRow', spot: 'bench2' },
    ],
    lines: { default: ['"Duct crew pays fifty-six. Also cooks you. Choose."', '"Vat 2,215 burped at me again. Personal, I think."'] },
  },
  amaryn: {
    id: 'amaryn', name: 'Sister Amaryn Coll', role: 'Infirmary sister', regardStart: N.regardStart, palette: '#e0e4e8',
    schedule: [{ days: WEEKDAYS, from: 8, to: 20, placeId: 'infirmary', spot: 'amaryn' }],
    lines: { default: ['"Number? Then sit. Breathe while you wait; the air here is free."', '"Have you been up to the Overlook? Go once. Then come back and tell me."'] },
  },
  corvel: {
    id: 'corvel', name: 'Corvel Anst', role: 'Retired heat-sink stoker', regardStart: N.regardStart, palette: '#7a6a55',
    schedule: [
      { days: 'all', from: 7, to: 12, placeId: 'tallowRow', spot: 'corvelStool' },
      { days: 'all', from: 17, to: 21, placeId: 'tallowRow', spot: 'corvelStool' },
    ],
    lines: { default: ['"Forty years on the sump. The heat goes somewhere, you know. Nobody asks where."', '"Sit. I will tell you about the time the whole of −104 went quiet."'] },
  },
  fen: {
    id: 'fen', name: 'Sallow Fen', role: 'Lender', regardStart: N.regardStart, palette: '#3d3a46',
    schedule: [{ days: 'all', from: 10, to: 22, placeId: 'tallowRow', spot: 'sallowFen' }],
    lines: { default: ['"Thirty now, thirty-six in a sixday. Simple sums for simple times."', '"I am the only one on this Row who never gossips. Bad for business."'] },
  },
  imbry: {
    id: 'imbry', name: 'Ruel Imbry', role: 'Clerk-examiner', regardStart: N.regardStart, palette: '#2f3b55',
    schedule: [{ days: 'all', from: 6, to: 18, placeId: 'exchange', spot: 'examiner' }],
    lines: { default: ['"The exam rewards those who read the question. Few do."', '"Applications before seven are read by someone awake."'] },
  },
  wick: {
    id: 'wick', name: 'Wick', role: 'Message runner, eleven', regardStart: N.regardStart, palette: '#c9a23f',
    schedule: [{ days: 'all', from: 15, to: 20, placeId: 'tallowRow', spot: 'noticeBoard' }],
    lines: { default: ['"Half a credit and I tell you tomorrow. Today is free and boring."', '"I ran a message to Kessendine once. They have plants."'] },
  },
  dask: {
    id: 'dask', name: 'Orrin Dask', role: 'Crew Chief, Sump Deck', regardStart: N.regardStart, palette: '#9a3d22',
    schedule: [{ days: 'all', from: 14, to: 23, placeId: 'sump', spot: 'dask' }],
    lines: { default: ['"Coverall on, mask on, mouth shut. In that order."', '"The trench does not care who you are. I respect that about it."'] },
  },
  hessa: {
    id: 'hessa', name: 'Hessa Lunn', role: 'Grower', regardStart: N.regardStart, palette: '#5f8a4a',
    schedule: [{ days: 'all', from: 7, to: 19, placeId: 'terraces', spot: 'hessa' }],
    lines: { default: ['"Smell that? That is chard. Most people never have."', '"Take the bruised ones; they taste the same."'] },
  },
  inspector: {
    id: 'inspector', name: 'Gate inspector', role: 'Kessendine checkpoint', regardStart: N.regardStart, palette: '#26324f', minor: true,
    schedule: [{ days: 'all', from: 0, to: 24, placeId: 'kessGate', spot: 'inspector' }],
    lines: { default: ['"Permit. Collar. Thank you."', '"Kessendine keeps its own hours. Kindly keep ours while here."'] },
  },
  usher: {
    id: 'usher', name: 'Overlook usher', role: 'Sennet Spire', regardStart: N.regardStart, palette: '#4a4f66', minor: true,
    schedule: [{ days: 'all', from: 9, to: 17, placeId: 'overlook', spot: 'usher' }],
    lines: { default: ['"Mind the glass. People forget it is there and press their faces to it."', '"That glint? The Palatine Reach. Three thousand kilometres, give or take."'] },
  },
};

export const NPC_IDS = Object.keys(NPCS);
