// News templates (§8.5). Owner: P3 — stub from skeleton (final shape; P3 writes ≥ 60).
// Template: { tier: 'wire'|'bulletin'|'row', text, weight?, explains?: tag }
// Slots: {sector}, {office}, {n}, {cell}, {level}. Values come from data/sectors.js.

export const TEMPLATES = [
  { tier: 'wire', text: 'The {office} confirms the {n}th grain consignment from the Outer Arc this season.' },
  { tier: 'wire', text: 'A blight in the {sector} culture vats is expected to tighten yeast supply.', explains: 'yeast' },
  { tier: 'bulletin', text: 'Air grade on Tallow Row: C. The Bureau of Ventilation thanks residents for their patience.' },
  { tier: 'bulletin', text: 'Ring Line: no service between {sector} and {sector} tonight for belt maintenance.' },
  { tier: 'row', text: "Lost: grey child's scarf near the tap · Cell {cell}." },
  { tier: 'row', text: 'Choir practice, Restday, the Provision Hall back room. All voices, even yours.' },
];
