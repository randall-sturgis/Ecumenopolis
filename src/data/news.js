// News templates (§8.5). Owner: P3.
// Template: { tier: 'wire'|'bulletin'|'row', text, weight?, explains?: tag, when?: modKey }
//   explains: a price tag this item explains (used only while world.mods.price[tag] is set).
//   when: only used while that world mod is set (e.g. 'coughMul').
// Slots (filled by sim/news.js from data/sectors.js and the state):
//   {sector} {sector2} another sector · {office} an office of state · {world} a world of the Empire ·
//   {district} the Palatine Reach · {n} a small count · {big} a large count · {ordinal} e.g. 4,112th ·
//   {worldOrdinal} e.g. 25,000,212th (one more of the Empire's worlds) · {sectorPop} Ostrevane's population ·
//   {cell} a cell number · {level} a level, e.g. −58 · {name} a resident's first name · {stop} a Ring Line
//   stop · {grade} Tallow Row's air grade · {aq} its air figure · {weekday} tomorrow's weekday ·
//   {hour} an hour, e.g. 19:00 · {pct} a percentage.
// The Imperial wire is grand and remote; the bulletin is the sector's housekeeping; the row noticeboard is
// people. Wire items are deliberately irrelevant to the reader, except when they explain a price.

export const TEMPLATES = [
  // --- Imperial wire -------------------------------------------------------------------------------
  { tier: 'wire', text: 'The Chamber of Provisions confirms the {ordinal} grain consignment from {world} this season.' },
  { tier: 'wire', text: 'A blight in the {sector} culture vats is expected to tighten yeast supply across the inner sectors.', explains: 'yeast' },
  { tier: 'wire', text: 'Freight levies on yeast stock from {world} have risen by a third, the Chancery of Weights announces, citing "conditions."', explains: 'yeast' },
  { tier: 'wire', text: 'The Emperor receives the delegation of {world}, which has travelled four years to present a carved seed.' },
  { tier: 'wire', text: '{district}: the Imperial gardens report the flowering of a tree last recorded in bloom ninety-one years ago. Attendance by invitation.' },
  { tier: 'wire', text: 'The Commission for Outworld Grain has approved the {ordinal} amendment to the grain tariff schedule. The schedule now runs to {big} pages.' },
  { tier: 'wire', text: 'The governor of {world} has been recalled "for consultation." Consultations of this kind have historically been lengthy.' },
  { tier: 'wire', text: 'The Bureau of Heat Rejection reports that Trantor shed {big} terajoules of waste heat to space last sixday, a record for the season.' },
  { tier: 'wire', text: 'Trantor\'s population passed another billion this year, the Office of the Census announces, without specifying which one.' },
  { tier: 'wire', text: 'The {sector} Sector Assembly has voted to rename its principal expressway. The vote took eleven days.' },
  { tier: 'wire', text: 'A fleet of {n} grain haulers from {world} has entered orbit. Unloading is expected to take most of the season.' },
  { tier: 'wire', text: 'The Imperial Library acquires the complete correspondence of a minor provincial governor of {world}. Scholars are described as "calm."' },
  { tier: 'wire', text: 'The Emperor\'s physicians report His Majesty in excellent health following a short illness that was not announced.' },
  { tier: 'wire', text: 'The Board of Ways and Belts has completed resurfacing of the Grand Ring expressway in {sector}, nine years after work began.' },
  { tier: 'wire', text: 'A new dome has been raised over {sector}, the first in that sector for four hundred years. Residents are said to be "adjusting to the light."' },
  { tier: 'wire', text: 'Trade talks between {world} and its neighbours have entered their {ordinal} session.' },
  { tier: 'wire', text: 'The Provender Ministry reports that {pct}% of Trantor\'s food now arrives from beyond the planet. The remainder is grown in vats like yours.' },
  { tier: 'wire', text: 'Rains on {world} have spoiled a season\'s algae harvest. The Chamber of Provisions does not expect the inner sectors to notice.' },
  { tier: 'wire', text: 'The Emperor has granted the title of Light of the Arc to a provincial administrator whose name the wire was unable to confirm.' },
  { tier: 'wire', text: 'Astronomers in {district} have catalogued the {worldOrdinal} inhabited world of the Empire. It has been given a number.' },
  { tier: 'wire', text: 'A water-ice convoy bound for Trantor\'s reservoirs has been delayed off {world}. The Hydraulic Board describes reserves as "ample."' },
  { tier: 'wire', text: 'Algae cultures in {sector} have failed after a cold-chain fault. Paste and noodle prices in neighbouring sectors may move.', explains: 'algae' },
  { tier: 'wire', text: 'The Imperial Court has observed a day of quiet for the anniversary of the founding of the dynasty. Most of Trantor did not notice.' },
  { tier: 'wire', text: 'The {office} has published its annual report, which states that its work continues.' },

  // --- Sector bulletin -----------------------------------------------------------------------------
  { tier: 'bulletin', text: 'Air grade on Tallow Row: {grade} ({aq}). The Bureau of Ventilation thanks residents for their patience.' },
  { tier: 'bulletin', text: 'Ring Line: no service between {stop} and {stop2} tonight for belt maintenance. Replacement walking is available.' },
  { tier: 'bulletin', text: 'The Tallow Row Infirmary is open 08:00–20:00, Primday to Quinday. Take a number. The Sector Hospital at Exchange Plaza is open at all hours, for a fee.' },
  { tier: 'bulletin', text: 'Allotment reminder: unused water is not carried over. The Hydraulic Board thanks you for drinking it.' },
  { tier: 'bulletin', text: 'The Ostrevane Exchange reminds unemployed residents to report daily. Registration lapses are recorded as vagrancy.' },
  { tier: 'bulletin', text: 'Clerical evening classes continue at the Exchange: Duoday, Quartday and Restday, 18:00–20:00. The examination sits on Restday at 10:00.' },
  { tier: 'bulletin', text: 'Level {level}: a ventilation register has been closed for cleaning. Residents are invited to breathe elsewhere for the duration.' },
  { tier: 'bulletin', text: 'The Provision Hall serves the dole 16:00–19:00. Bring your Tally card. Bars are not transferable, and the clerks know your face.' },
  { tier: 'bulletin', text: 'Mask cartridges are available from licensed apothecaries. Cartridges from other sources may contain nothing.' },
  { tier: 'bulletin', text: 'Ostrevane Sector population this morning: {sectorPop}. The Office of the Census thanks every one of you individually.' },
  { tier: 'bulletin', text: 'The Sennet Spire Overlook is open 09:00–17:00, sky time. Presentable dress required. Tickets 20 cr.' },
  { tier: 'bulletin', text: 'Wash-hall hours on Tallow Row: 06:00–21:00. Residents are reminded that the troughs at the tap gallery are for garments only.' },
  { tier: 'bulletin', text: 'Lift columns in Hive 12 serve residence grade B and above. Residents of lower levels may use the stairs, which are free and good for you.' },
  { tier: 'bulletin', text: 'The Registry of Residence reminds tenants that rent is due on Restday at 12:00, and that arrears are payable only at the steward\'s office.' },
  { tier: 'bulletin', text: 'Ring Line fares are unchanged: 1 cr for up to three stops, 2 cr for up to six. Further fares are posted at the board.' },
  { tier: 'bulletin', text: 'Grey tap water is unregulated. The Sanitary Commission advises purifier strips, which are sold, and does not advise thirst, which is free.' },
  { tier: 'bulletin', text: 'Kessendine day permits are issued at the gate, 06:00–20:00 Kessendine time. Presentable dress is required in the Kessendine norm.' },
  { tier: 'bulletin', text: 'The Office of Panels and Hours confirms that the Ostrevane day will continue to begin at 06:00.' },
  { tier: 'bulletin', text: 'Cough season advisory: grey cough cases on levels −58 to −66 are above average. Masks are recommended in corridors.', when: 'coughMul' },
  { tier: 'bulletin', text: 'The infirmary queue is running long during the damp. The sisters ask residents with minor complaints to rest, drink and wait a day.', when: 'queueMul' },
  { tier: 'bulletin', text: 'Lost property found on the Ring Line this sixday: {n} masks, {n2} flasks, one live bird. Claims at Cantle Junction.' },

  // --- Row noticeboard -----------------------------------------------------------------------------
  { tier: 'row', text: 'Lost: grey child\'s scarf near the tap · Cell {cell}.' },
  { tier: 'row', text: 'Choir practice, Restday, the Provision Hall back room. All voices, even yours.' },
  { tier: 'row', text: 'Found: one glove, left hand, on the slidewalk. If your right hand is lonely, ask at Brannoch\'s.' },
  { tier: 'row', text: 'Mending done, reasonable, no questions about how it got torn. Ask at {cell}.' },
  { tier: 'row', text: '{name} from {cell} thanks whoever left the greens pouch on her step. It was the best thing that happened on Triday.' },
  { tier: 'row', text: 'Will swap one Restday dole bar for two cakes. Not negotiable. Well, slightly. {cell}.' },
  { tier: 'row', text: 'Whoever is practising the horn on Level {level}: you are getting better. Please get better faster.' },
  { tier: 'row', text: 'Missing: small grey cat, answers to Ledger. Probably in a vent. Reward: gratitude and 1 cr. {cell}.' },
  { tier: 'row', text: 'Room in a shared bunk, Level {level}, for a quiet night-shift worker. Must not snore in daybright.' },
  { tier: 'row', text: 'A son, born Quartday, to {name} and family in {cell}. Three kilos. Loud. Everyone is well.' },
  { tier: 'row', text: 'Remembering {name} of {cell}, a stoker, who sang on the stair. Chalked on the hive board. Somebody knew the face.' },
  { tier: 'row', text: 'Cards and dice, Pell\'s, Restday after the dole. Bring a credit you\'re not attached to.' },
  { tier: 'row', text: 'Teaching letters to anyone who wants them, Quinday evenings, bench two. Free. Bring a stylus or borrow mine.' },
  { tier: 'row', text: 'To the person who keeps taking my flask from the wash-hall shelf: it has my name on it. It is a very short name. {name}.' },
  { tier: 'row', text: 'Wanted: anyone who knows how to fix a door panel that only opens when you swear at it. {cell}.' },
  { tier: 'row', text: 'Thank you to the stranger who held the lift on Duoday. My crate and I are grateful.' },
  { tier: 'row', text: 'Free to good home: three hooks, a shelf bracket, half a soap cake. Moving up to −53. Wish me luck. {name}.' },
  { tier: 'row', text: 'Prayer and silence circle, Primday mornings, by the old pump. Nobody will ask you what you believe.' },
  { tier: 'row', text: 'Whoever chalked "WE ARE STILL HERE" over the census notice: so are we. Signed, the rest of the Row.' },
  { tier: 'row', text: '{name} is turning ninety on Quinday. Cake at Brannoch\'s at 17:00. She says she doesn\'t want a fuss. She wants a fuss.' },
  { tier: 'row', text: 'Lost: Tally card, brown sleeve, near the junction ramp. Without it I do not exist, officially. {cell}.' },
  { tier: 'row', text: 'Swap: one blackout shade (good) for one mending kit (any). I have given up on sleeping in the day. {cell}.' },
  { tier: 'row', text: 'Sorry to whoever I bumped into at rush on Primday. You dropped a cake; I owe you a cake. Brannoch has it.' },
  { tier: 'row', text: 'Night-shift folk: the Provision Hall back door opens at 15:30 if you knock twice. You did not read this here.' },
  { tier: 'row', text: 'Has anyone seen a real bird? Wick says he did, at the Terraces. Wick says a lot of things.' },
  { tier: 'row', text: 'Gentle reminder from {cell}: the shared vent is not a speaking tube. We can all hear you. It is lovely, mostly.' },
];
