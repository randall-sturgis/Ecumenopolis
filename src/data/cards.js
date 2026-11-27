// Cards: shift, queue, moment and npc pools (§8.3). Owner: P3 — stub from skeleton (final shape; P3 writes
// ≥ 20 shift, ≥ 10 queue, ≥ 40 moment cards). Effects use only the vocabulary in sim/cards.js applyEffects.
// CardDef: { id, pool: 'shift'|'queue'|'moment'|'npc', weight, when: { places?, jobs?, minDay?, needBelow?,
//   flags?, hours? }, title, text, kind?: 'kind'|'unkind', choices: [{ label, effects }] }

export const CARDS = [
  {
    id: 'stickyValve', pool: 'shift', weight: 1, when: { jobs: ['vatTender', 'leadTender'] },
    title: 'A valve sticks', text: 'The feed valve on your vat will not turn. The culture behind it is starting to foam.',
    choices: [
      { label: 'Free it yourself', effects: { standing: 3, chance: { p: 0.15, effects: { needs: { health: -6 }, log: 'It gives all at once. Your wrist tells you about it.' } } } },
      { label: 'Call the foreman', effects: {} },
    ],
  },
  {
    id: 'souringVat', pool: 'shift', weight: 1, when: { jobs: ['vatTender', 'leadTender'] },
    title: 'A souring vat', text: 'Vat 2,219 has turned. Someone has to stay and dump it, and the shift is nearly over.',
    choices: [
      { label: 'Stay forty minutes, unpaid', effects: { standing: 5, needs: { sleep: -3 }, minutes: 40 } },
      { label: 'Clock out on time', effects: {} },
    ],
  },
  {
    id: 'placeForSale', pool: 'queue', weight: 1, when: {},
    title: 'A place for sale', text: 'A boy near the front offers to sell you his place in the line for 1 cr.',
    choices: [
      { label: 'Pay him', effects: { credits: -1, minutes: -20 } },
      { label: 'Wait your turn', effects: {} },
    ],
  },
  {
    id: 'heldLift', pool: 'moment', weight: 1, kind: 'kind', when: {},
    title: 'Someone holds the lift', text: 'A woman with a crate on her hip puts her foot in the door until you reach it.',
    choices: [{ label: 'Thank her', effects: { log: 'Small things. They add up.' } }],
  },
  {
    id: 'tallyCheck', pool: 'moment', weight: 1, kind: 'unkind', when: {},
    title: 'Show your Tally card', text: 'A warden stops you in the middle of the slidewalk and holds out his hand. Everyone sees.',
    choices: [{ label: 'Show it', effects: { minutes: 5, log: 'He looks at it for longer than he needs to.' } }],
  },
];

export function cardDef(id) {
  return CARDS.find((card) => card.id === id) ?? null;
}
