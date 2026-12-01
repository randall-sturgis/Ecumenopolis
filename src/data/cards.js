// Cards: shift, queue, moment and npc pools (§8.3). Owner: P3.
// Effects use only the vocabulary in sim/cards.js applyEffects: credits, needs, standing, regard, minutes,
// item, condition, flag, log, chance.
//
// CardDef: { id, pool: 'shift'|'queue'|'moment'|'npc', weight, kind?: 'kind'|'unkind'|'plain',
//   when: { places?, jobs?, minDay?, maxDay?, needBelow?, needAbove?, flags?, notFlags?, hours?, weekdays?,
//     regard?: { npcId: min }, regardBelow?: { npcId: max }, housed?, homeless?, hotspots?, actions?,
//     condition?, credits?: minCr, coughing?, home?: 'cell'|'lanternCell' (lives there), masked? (mask on),
//     items?: [itemId] (carrying any), shiftPhase?: 'mid'|'late' (the half-shift card or the 75% one) },
//   once?, cooldownDays?, title, text, choices: [{ label, effects }] }
// `hours` are local to the place. `hotspots`/`actions` match the queue's hotspot or busy action.
// Every card has at least one choice that costs nothing, so a player with empty pockets is never stuck.
//
// Besides the static list, cardDef() understands three generated ids (pure; the id carries the data):
//   'goal:<arcId>'                       the quiet card when an arc is achieved
//   'story:<storyId>:<firstName>'        one of Corvel's stories, told when you sit with him
//   'sixday:<n>:<earned>:<spent>:<nights>:<shifts>:<passed>:<spoken>:<closer>'  the Restday summary (tenths)
import { ARC_DONE, ARC_TEXT, SIXDAY, CORVEL_STORIES } from './text.js';
import { cr, big } from '../core/format.js';
import { VAT_JOBS, CLERK_JOBS } from './jobs.js';

const VAT = VAT_JOBS;
const CLERK = CLERK_JOBS;
const ROW = ['tallowRow'];
const CORRIDORS = ['tallowRow', 'hive', 'junction', 'kessendine', 'lanternGallery'];
const OSTREVANE_CORRIDORS = ['tallowRow', 'hive', 'junction', 'lanternGallery'];
const STALL_HOURS = [5, 22]; // the Row's stalls and kiosks (places.js STALLS)
// Queues at a window with a clerk behind it (not the tap gallery, not the day-labour drum).
const WINDOW_QUEUES = ['exchange:report', 'exchange:register', 'exchange:apply', 'exchange:sponsor', 'dole:queue', 'infirmary:queue'];

export const CARDS = [
  // ============================================================================================
  // SHIFT CARDS (≥ 20): one per shift at its midpoint, sometimes a second at 75% (P2 times them).
  // ============================================================================================
  {
    id: 'stickyValve', pool: 'shift', weight: 1, when: { jobs: VAT },
    title: 'A valve sticks',
    text: 'The feed valve on vat 2,214 will not turn. Behind it the culture is starting to foam, a slow grey rising like bread that has had ideas.',
    choices: [
      { label: 'Free it yourself', effects: { standing: 3, chance: { p: 0.15, effects: { needs: { health: -6 }, log: 'It gives all at once. Your wrist tells you about it for the rest of the shift.' }, else: { log: 'It gives with a groan. The foam settles. Nobody saw, which is how you like it.' } } } },
      { label: 'Call the foreman', effects: { minutes: 10, log: 'Gadd frees it with one blow of a wrench he keeps for the purpose, and looks at you as if you were a valve.' } },
    ],
  },
  {
    id: 'souringVat', pool: 'shift', weight: 1, when: { jobs: VAT, shiftPhase: 'late' },
    title: 'A souring vat',
    text: 'Vat 2,219 has turned. You can smell it from four vats away: vinegar and old socks. It will not be dumped before the bell, and whoever dumps it stays on past it.',
    choices: [
      { label: 'Stay on forty minutes past the bell, unpaid', effects: { standing: 5, needs: { sleep: -3 }, minutes: 40, log: 'You stay. Gadd writes something in his book and does not say what.' } },
      { label: 'Clock out on time', effects: { log: 'You leave it for the Swing shift. Somebody always does.' } },
    ],
  },
  {
    id: 'cremationCollection', pool: 'shift', weight: 1, once: true, when: { jobs: VAT },
    title: 'A collection for Marl',
    text: 'Marl from vat 2,240 died on Restday, in his sleep, at fifty-one. Tobin is going down the line with a tin for the cremation. It has a picture of Marl taped to it, from when he had hair.',
    choices: [
      { label: 'Put in 2 cr', effects: { credits: -2, regard: { tobin: 5 }, log: 'The coins make a small sound in the tin. Tobin nods, the way you nod at a funeral.' } },
      { label: 'Put in what you can spare, 0.5 cr', effects: { credits: -0.5, regard: { tobin: 2 }, log: '"Every bit," Tobin says, and means it.' } },
      { label: 'Not this time', effects: { regard: { tobin: -1 }, log: 'Tobin moves on down the line. You did not know Marl well. You knew his laugh.' } },
    ],
  },
  {
    id: 'crackedFilter', pool: 'shift', weight: 1, when: { jobs: VAT },
    title: 'A cracked filter',
    text: 'The extraction filter over your row has a hairline crack. You can see the haze leaning out of it. Reporting it means standing under it while the fitter checks.',
    choices: [
      { label: 'Report it and stay with the fitter', effects: { standing: 3, needs: { air: -6 }, log: 'Twenty minutes under the crack, coughing, holding a lamp. The fitter thanks you by name, which is rare.' } },
      { label: 'Mention it at the end of shift', effects: { needs: { air: -3 }, log: 'You mention it. Someone writes it down. The crack stays a crack.' } },
    ],
  },
  {
    id: 'tobinLate', pool: 'shift', weight: 1, when: { jobs: VAT },
    title: 'Tobin is missing',
    text: 'Vat 2,215 is untended and Tobin is not at it. He went to the works tap a while ago and has not come back. Gadd has not noticed yet. You could watch two vats for a while, and nobody need ever know.',
    choices: [
      { label: 'Cover for him', effects: { regard: { tobin: 6 }, needs: { sleep: -3 }, chance: { p: 0.25, effects: { standing: -4, log: 'Gadd notices. He says nothing, which means he will say something later.' }, else: { log: 'Tobin slips back forty minutes later with a story about a cousin, sees his vat stable, and mouths "I owe you" across the hall.' } } } },
      { label: 'Tend your own vat', effects: { regard: { tobin: -2 }, log: 'Tobin comes back to a foaming vat and gets the look. He does not look at you. Fair enough.' } },
    ],
  },
  {
    id: 'doubleShift', pool: 'shift', weight: 0.8, when: { jobs: VAT, minDay: 2 },
    title: 'The foreman needs bodies',
    text: 'Half the Swing shift has the cough. Gadd stands at the end of your row with his book. "Four more hours. Paid. Who\'s got legs?"',
    choices: [
      { label: 'Stay four more hours (+18 cr)', effects: { minutes: 240, credits: 18, standing: 3, needs: { sleep: -16, food: -10 }, log: 'You stay. By the end, the vats have started looking at you.' } },
      { label: '"Not today."', effects: { log: 'Gadd moves on without a word. There are always other legs.' } },
    ],
  },
  {
    id: 'ministryInspector', pool: 'shift', weight: 0.7, cooldownDays: 24, when: { jobs: VAT },
    title: 'An inspector from the Ministry',
    text: 'A Provender Ministry inspector in a spotless coat is going vat to vat with a slate. He stops at yours. "Thermometer readings accurate, tender?" Yours has read 31.4 since Quartday.',
    choices: [
      { label: '"It\'s stuck. It\'s been stuck for days."', effects: { standing: -1, log: 'He writes it down. A new thermometer arrives three days later. Gadd seems, on balance, pleased.' } },
      { label: '"Accurate, sir."', effects: { standing: 2, chance: { p: 0.3, effects: { standing: -6, log: 'The inspector taps the glass. The needle does not move. Neither does his face.' } } } },
    ],
  },
  {
    id: 'newHire', pool: 'shift', weight: 1, cooldownDays: 30, when: { jobs: VAT },
    title: 'The new one on 2,217',
    text: 'A new tender on the next row is staring at her gauges as if they were written in another language, which, for the first sixday, they are.',
    choices: [
      { label: 'Show her the readings', effects: { minutes: 0, needs: { sleep: -2 }, standing: 1, log: 'You show her the three numbers that matter and the nine that don\'t. She writes them on her wrist.' } },
      { label: 'Leave her to it', effects: { log: 'Everyone learns the vats the same way. Eventually.' } },
    ],
  },
  {
    id: 'foamOver', pool: 'shift', weight: 1, when: { jobs: VAT },
    title: 'Foam over',
    text: 'Your vat foams over the lip all at once, a grey tide across the catwalk. The alarm is ten metres away. The paddle is right here.',
    choices: [
      { label: 'Wade in with the paddle', effects: { standing: 4, needs: { health: -3 }, log: 'You beat it back. Your greys will never be the same, and neither, slightly, will you.' } },
      { label: 'Hit the alarm', effects: { standing: 1, minutes: 15, log: 'Three tenders and a hose. Procedure. It takes longer, and nobody blames you.' } },
    ],
  },
  {
    id: 'heatSpike', pool: 'shift', weight: 1, when: { jobs: VAT },
    title: 'The hall heats up',
    text: 'Something in the heat exchange has hiccuped. The hall climbs three degrees in ten minutes. Your mouth is dry already.',
    choices: [
      { label: 'Take a water break at the works tap', effects: { needs: { water: 15 }, standing: -1, minutes: 10, log: 'You drink half a litre standing up. The foreman sees. The foreman, also, is drinking.' } },
      { label: 'Push through', effects: { needs: { water: -10 }, standing: 1, log: 'By the end of the shift your tongue feels like a mitten.' } },
    ],
  },
  {
    id: 'sampleRun', pool: 'shift', weight: 1, when: { jobs: VAT },
    title: 'A run to the lab',
    text: 'The lab at the far end of the hall wants samples from your row. The far end of the hall is six hundred metres away and the cart has a wheel with opinions.',
    choices: [
      { label: 'Take the samples', effects: { standing: 2, needs: { sleep: -4 }, log: 'A kilometre and a bit, there and back, past two thousand vats that all look like yours. The lab tech says thanks without looking up.' } },
      { label: 'Ask the runner to do it', effects: { log: 'The runner sighs. It is his job, and you have reminded him.' } },
    ],
  },
  {
    id: 'shortTray', pool: 'shift', weight: 0.8, when: { jobs: VAT },
    title: 'The count is short',
    text: 'Your harvest count is one tray short of the line above. Nobody would check. The figure would look better.',
    choices: [
      { label: 'Write the true number', effects: { standing: -1, log: 'Gadd frowns at the column and then, unexpectedly, initials it.' } },
      { label: 'Round it up', effects: { standing: 2, chance: { p: 0.2, effects: { standing: -8, log: 'Somebody does check. The conversation is short and you lose it.' } } } },
    ],
  },
  {
    id: 'lineSong', pool: 'shift', weight: 0.8, kind: 'kind', when: { jobs: VAT },
    title: 'Someone starts singing',
    text: 'Somewhere down the line a tender starts singing a working song your grandmother knew, slightly flat. Two vats over, somebody takes the harmony.',
    choices: [
      { label: 'Join in', effects: { needs: { sleep: 3 }, log: 'For four minutes the whole row is a choir. Then the foreman walks past and it is a vat hall again.' } },
      { label: 'Listen', effects: { needs: { sleep: 2 }, log: 'You listen. It is enough.' } },
    ],
  },
  {
    id: 'maskStrap', pool: 'shift', weight: 0.8, when: { jobs: VAT, masked: true },
    title: 'The mask strap snaps',
    text: 'The elastic on your mask gives up with a small sad sound. The hall air is waiting.',
    choices: [
      { label: 'Tie it with a bit of wire', effects: { minutes: 5, chance: { p: 0.5, effects: { needs: { air: -4 }, log: 'It holds, mostly. The wire digs a groove behind your ear.' }, else: { log: 'It holds. You feel unreasonably clever.' } } } },
      { label: 'Hold it on by hand', effects: { needs: { air: -6 }, standing: -1, log: 'One-handed work for the rest of the shift. Your numbers show it.' } },
    ],
  },
  {
    id: 'gaddAsks', pool: 'shift', weight: 0.7, cooldownDays: 18, when: { jobs: VAT, minDay: 3 },
    title: 'The foreman asks your opinion',
    text: 'Gadd stops by your vat, which he never does. "New flush schedule. Every four hours instead of six. You\'re on the line. What do you think?"',
    choices: [
      { label: '"Six is fine. Four would kill the culture."', effects: { standing: 2, regard: { gadd: 4 }, log: '"Hm," says Gadd, which from Gadd is a paragraph.' } },
      { label: '"Whatever you think, foreman."', effects: { log: 'He looks briefly disappointed in you, and then not at all.' } },
    ],
  },
  {
    id: 'breakCake', pool: 'shift', weight: 0.8, kind: 'kind', when: { jobs: VAT, items: ['yeastCake'] },
    title: 'A cake at break',
    text: 'Tobin forgot his food again. He is not asking. He is just looking at the yeast cake in your pocket in a manner that could be described as asking.',
    choices: [
      { label: 'Split it', effects: { item: { id: 'yeastCake', qty: -1 }, needs: { food: 9 }, regard: { tobin: 4 }, log: '"I owe you half a cake," he says. "I\'ll add it to the list." The list is long.' } },
      { label: 'Eat it', effects: { item: { id: 'yeastCake', qty: -1 }, needs: { food: 18 }, log: 'He sighs theatrically and buys works slop. It is a decision you can both live with.' } },
    ],
  },
  {
    id: 'ductHeat', pool: 'shift', weight: 1, when: { jobs: ['ductCrew'] },
    title: 'A pump hiccups',
    text: 'Pump three coughs and the trench breathes out. The temperature on the catwalk climbs ten degrees in a minute. Dask is shouting everyone back. The bypass valve is right in front of you.',
    choices: [
      { label: 'Close the bypass first', effects: { standing: 6, regard: { dask: 6 }, needs: { health: -5, water: -10 }, log: 'You close it with your sleeve over your hand. Dask says nothing until the shift ends, then says "good," and that is a medal.' } },
      { label: 'Fall back as ordered', effects: { log: 'You fall back. Dask closes it himself, in a wet towel, swearing in three dialects.' } },
    ],
  },
  {
    id: 'ductSpanner', pool: 'shift', weight: 1, when: { jobs: ['ductCrew'] },
    title: 'A dropped spanner',
    text: 'Your spanner slips, bounces once off the duct lagging, and is gone into the trench. You do not hear it land. Tools are signed out by name.',
    choices: [
      { label: 'Report it', effects: { standing: -2, log: 'Dask docks nothing, but writes it down. "Everyone feeds the trench once," he says. "Twice is a habit."' } },
      { label: 'Say nothing', effects: { chance: { p: 0.35, effects: { standing: -8, log: 'The tool count comes up one short at the end of shift. Dask looks at each of you in turn and stops at you.' }, else: { log: 'Nobody counts. You think about the spanner, falling, for the rest of the night.' } } } },
    ],
  },
  {
    id: 'ductWater', pool: 'shift', weight: 1, kind: 'kind', cooldownDays: 12, when: { jobs: ['ductCrew'] },
    title: 'A dry flask',
    text: 'The new man beside you on the catwalk has an empty flask and the beginning of a heat headache. The cool tap is a long walk back.',
    choices: [
      { label: 'Share your flask', effects: { needs: { water: -10 }, regard: { dask: 3 }, log: 'He drinks half and gives it back like it was money.' } },
      { label: 'Point him at the cool tap', effects: { log: 'He goes. He comes back slower than he went.' } },
    ],
  },
  {
    id: 'ductQuiet', pool: 'shift', weight: 0.7, when: { jobs: ['ductCrew'] },
    title: 'A minute of quiet',
    text: 'All the pumps on the section cycle down at once for maintenance. For one minute the sump is silent, and you can hear fifty people breathing.',
    choices: [{ label: 'Listen', effects: { needs: { sleep: 2 }, log: 'Then the pumps come back, and the heat, and the shouting. But you had the minute.' } }],
  },
  {
    id: 'clerkLedger', pool: 'shift', weight: 1, when: { jobs: CLERK },
    title: 'An error in the ledger',
    text: 'One of the senior clerks\' summaries has two columns transposed. It is a small error. It is also, you realise, a whole family\'s ration entitlement on Level −70.',
    choices: [
      { label: 'Flag it politely', effects: { standing: 3, chance: { p: 0.3, effects: { standing: -3, log: 'The senior clerk does not care to be corrected, however politely, by anyone with fewer years at the Annex.' }, else: { log: 'The senior clerk corrects it without comment and, the next day, says good morning to you first.' } } } },
      { label: 'Correct it quietly yourself', effects: { standing: 1, log: 'Nobody notices. On Level −70, somebody gets what they were owed.' } },
      { label: 'It\'s not your column', effects: { log: 'You file it. It is not your column. You think about Level −70 on the expressway home.' } },
    ],
  },
  {
    id: 'clerkTea', pool: 'shift', weight: 1, once: true, when: { jobs: CLERK, shiftPhase: 'mid' },
    title: 'The clerks\' tea',
    text: 'At the half-shift the clerks gather for tea in the corridor alcove. It costs a credit, everyone puts one in, and you are, for the first time, asked.',
    choices: [
      { label: 'Put in a credit', effects: { credits: -1, standing: 2, needs: { water: 8 }, log: 'The tea is real leaf. They talk about who is up for what, and about gardens you will never see. You laugh in the right places.' } },
      { label: 'Keep working', effects: { log: 'You keep working. They notice, in the way people notice weather.' } },
    ],
  },
  {
    id: 'clerkFile', pool: 'shift', weight: 0.8, once: true, when: { jobs: CLERK },
    title: 'A file from Tallow Row',
    text: 'A residence record crosses your desk: Hive 12, Level −62. The name is someone you used to pass at the tap gallery every morning. The entry is a death, three sixdays old.',
    choices: [
      { label: 'Read it through', effects: { log: 'Aged sixty-eight. Stoker, retired. Cause: the lungs. You sit with it for a moment before you stamp it.' } },
      { label: 'Stamp it and move on', effects: { standing: 1, log: 'Stamp. Next. There are four hundred more in the tray. The name follows you home anyway.' } },
    ],
  },
  {
    id: 'clerkLate', pool: 'shift', weight: 1, when: { jobs: CLERK, shiftPhase: 'late' },
    title: 'A stack before you go',
    text: 'The supervisor sets a stack of permits on your desk and says, "Before you go tonight. Only if you have time." It is two hours of shift and rather more than two hours of permits.',
    choices: [
      { label: 'Make time', effects: { minutes: 40, standing: 4, needs: { sleep: -4 }, log: 'You finish the stack. The supervisor collects it without a word, which in Kessendine is a compliment.' } },
      { label: '"I have the express to catch."', effects: { log: '"Of course," she says, in Kessendine, which means something else.' } },
    ],
  },
  {
    id: 'porterCrate', pool: 'shift', weight: 1, when: { jobs: ['dayLabour'] },
    title: 'The heavy one',
    text: 'The yard boss points at a crate stencilled MACHINE PARTS · KESSENDINE · THIS WAY UP. It is plainly a two-person crate and there is plainly one of you.',
    choices: [
      { label: 'Lift it alone', effects: { needs: { health: -4 }, credits: 2, log: 'You get it onto the cart. The yard boss tips you two credits and your back sends an invoice of its own.' } },
      { label: 'Wait for another porter', effects: { minutes: 15, log: 'Fifteen minutes. The yard boss sighs at the clock as if it were your fault, which it is not.' } },
    ],
  },
  {
    id: 'porterTip', pool: 'shift', weight: 0.8, kind: 'kind', cooldownDays: 6, when: { jobs: ['dayLabour'] },
    title: 'A careful hand',
    text: 'A merchant\'s crate of glassware, handled gently all the way across the plaza. The merchant was watching.',
    choices: [{ label: 'Accept the tip', effects: { credits: 2, log: '"Nobody carries glass like that any more," she says, and presses two credits into your hand.' } }],
  },
  {
    id: 'clerkTeaRound', pool: 'shift', weight: 0.8, when: { jobs: CLERK, shiftPhase: 'mid' },
    title: 'The tea tin',
    text: 'The tea tin comes round the desks at the half-shift, rattling. A credit in, a cup out. The woman carrying it is already looking at the next desk.',
    choices: [
      { label: 'Put in a credit', effects: { credits: -1, needs: { water: 8 }, standing: 1, log: 'Real leaf again. You hold the cup a while after it is empty, for the warmth.' } },
      { label: 'Shake your head', effects: { log: 'The tin moves on. Nobody minds. Somebody notices.' } },
    ],
  },
  {
    id: 'clerkPetitioner', pool: 'shift', weight: 1, when: { jobs: CLERK },
    title: 'At the counter',
    text: 'A man in work greys from somewhere below has come up to the Annex counter with a form filled in the wrong ink. He has taken a day off to bring it. It will be refused.',
    choices: [
      { label: 'Show him how to fill a new one', effects: { minutes: 15, standing: -1, log: 'Fifteen minutes and a borrowed pen. He goes away with the right ink and your desk goes away from you a little.' } },
      { label: 'Refuse it, as the rules say', effects: { standing: 1, log: 'You stamp it REFUSED · INK. He reads the stamp twice, folds the form very small, and goes.' } },
    ],
  },
  {
    id: 'clerkStampPad', pool: 'shift', weight: 0.8, when: { jobs: CLERK },
    title: 'A dry pad',
    text: 'Your stamp pad has gone dry halfway down a stack. Requisitions for a new one go through a form, which needs a stamp.',
    choices: [
      { label: 'Borrow the next desk\'s', effects: { standing: 1, log: 'The clerk at the next desk slides hers over without a word. In Kessendine that is practically a friendship.' } },
      { label: 'Breathe on it and press hard', effects: { log: 'Grey, faint and legible if you squint. The supervisor squints, and lets it pass.' } },
    ],
  },
  {
    id: 'ductGauge', pool: 'shift', weight: 1, when: { jobs: ['ductCrew'] },
    title: 'A gauge in the red',
    text: 'A pressure gauge on the trunk line has crept into the red and is sitting there, thinking about it. It is three rungs up a ladder with no cage.',
    choices: [
      { label: 'Climb up and bleed the valve', effects: { standing: 4, needs: { water: -6 }, log: 'The valve screams, the needle drops, the ladder holds. Dask chalks a tick by your name on the board.' } },
      { label: 'Call it in', effects: { minutes: 10, log: 'A fitter with a better ladder comes eventually. The needle waits for him, politely.' } },
    ],
  },
  {
    id: 'ductLagging', pool: 'shift', weight: 0.8, when: { jobs: ['ductCrew'] },
    title: 'Loose lagging',
    text: 'A sheet of lagging has come away from a hot duct and hangs by one wire over the catwalk, swinging in the draught at head height.',
    choices: [
      { label: 'Wire it back yourself', effects: { standing: 2, needs: { health: -3 }, log: 'You burn two fingers through the gloves and get it tied. Your fingers remember the duct all evening.' } },
      { label: 'Duck under it and report it', effects: { log: 'You report it. It is still swinging there at the end of shift, and everybody ducks.' } },
    ],
  },
  {
    id: 'ductSnack', pool: 'shift', weight: 0.8, kind: 'kind', when: { jobs: ['ductCrew'] },
    title: 'Dask\'s tin',
    text: 'At the break Crew Chief Dask opens a dented tin of salted algae crackers and holds it out along the catwalk without looking at anyone. "Salt. You sweat it out down here. Eat."',
    choices: [{ label: 'Take two', effects: { needs: { food: 6 }, regard: { dask: 2 }, log: 'They taste of the sea, which nobody on the crew has seen. Dask counts the tin afterwards, out of habit.' } }],
  },
  {
    id: 'porterSplit', pool: 'shift', weight: 1, when: { jobs: ['dayLabour'] },
    title: 'A split sack',
    text: 'A sack of meal splits on the cart and a pale drift runs across the yard. The yard boss looks at the drift, then at you, then at the broom.',
    choices: [
      { label: 'Sweep it up', effects: { minutes: 15, log: 'Fifteen minutes with the broom. A woman from the plaza asks if she can have the sweepings, and you let her.' } },
      { label: '"Not my sack."', effects: { chance: { p: 0.5, effects: { credits: -1, log: 'The yard boss docks you a credit for the meal. It was not your sack. It is your credit.' }, else: { log: 'Somebody else gets the broom. You keep your head down and your crates moving.' } } } },
    ],
  },
  {
    id: 'porterCart', pool: 'shift', weight: 0.8, when: { jobs: ['dayLabour'] },
    title: 'The good cart',
    text: 'There is one cart in the yard whose wheels all turn the same way. An old porter has it, and he is slowing down.',
    choices: [
      { label: 'Offer to swap him', effects: { needs: { sleep: -3 }, log: 'He takes your bad cart without argument and says, "Tomorrow, I get here first." He will.' } },
      { label: 'Wait for him to tire', effects: { log: 'He does not tire. He has been doing this for thirty years, and he knows exactly what you are waiting for.' } },
    ],
  },
  {
    id: 'porterTally', pool: 'shift', weight: 0.8, kind: 'kind', when: { jobs: ['dayLabour'] },
    title: 'The tally',
    text: 'The tally clerk at the gate has marked you down for one crate fewer than you carried. The porter behind you saw it and says so, loudly, before you can.',
    choices: [{ label: 'Thank him', effects: { log: 'The clerk corrects it with a sigh. The porter shrugs: "Next time, you do it for me." You will.' } }],
  },

  // ============================================================================================
  // QUEUE CARDS (≥ 10): 25% chance per queue at its midpoint.
  // ============================================================================================
  {
    id: 'placeForSale', pool: 'queue', weight: 1, when: {},
    title: 'A place for sale',
    text: 'A boy near the front offers to sell you his place in the line for one credit. He has the businesslike air of someone who queues for a living, which he does.',
    choices: [
      { label: 'Pay him 1 cr', effects: { credits: -1, minutes: -20, log: 'He pockets the coin and goes back to the end of the line to start again. An economy.' } },
      { label: 'Wait your turn', effects: { log: 'He finds another buyer three people back. Nothing on the Row goes unsold for long.' } },
    ],
  },
  {
    id: 'faintingMan', pool: 'queue', weight: 1, kind: 'kind', when: {},
    title: 'The man in front sways',
    text: 'The old man in front of you has been swaying for a while. Now he puts a hand out for a wall that is not there.',
    choices: [
      { label: 'Steady him and give him your place', effects: { minutes: 15, log: 'You hold his elbow and let him go ahead. He grips your hand once, hard, and does not say anything. He does not need to.' } },
      { label: 'Steady him', effects: { log: 'You catch his elbow. He nods his thanks and goes back to swaying, more carefully.' } },
    ],
  },
  {
    id: 'queueJumper', pool: 'queue', weight: 1, kind: 'unkind', when: {},
    title: 'Someone pushes in',
    text: 'A man in a good coat steps into the line two places ahead of you, as if he had always been there. Nobody says anything. Everybody saw.',
    choices: [
      { label: '"There\'s a line."', effects: { chance: { p: 0.6, effects: { log: 'He looks at you, then at the line, then at the end of it. He goes. Somebody behind you exhales.' }, else: { minutes: 10, log: 'He does not move. The line shuffles round him like water round a stone.' } } } },
      { label: 'Let it go', effects: { minutes: 10, log: 'Ten minutes is not worth a scene. You tell yourself that twice.' } },
    ],
  },
  {
    id: 'queueGossip', pool: 'queue', weight: 1, when: {},
    title: 'Overheard',
    text: 'Two women in front of you are talking about the Kessendine Annex. "They want the certificate, a letter from your foreman, and a collar suit. And you go early. The examiner reads the early ones."',
    choices: [{ label: 'Remember that', effects: { log: 'Certificate, letter, suit, early. You say it to yourself like a shopping list.' } }],
  },
  {
    id: 'boredChild', pool: 'queue', weight: 1, kind: 'kind', when: {},
    title: 'A bored child',
    text: 'A small girl behind you is kicking the wall in a slow rhythm. Her father has the look of a man who has been asked "how long" four hundred times.',
    choices: [
      { label: 'Teach her the counting game', effects: { minutes: -10, needs: { sleep: 2 }, log: 'Levels up, levels down, first to a hundred. She beats you twice. The line goes faster when you are losing.' } },
      { label: 'Leave them be', effects: { log: 'The kicking goes on. It becomes, eventually, a kind of clock.' } },
    ],
  },
  {
    id: 'waterHawker', pool: 'queue', weight: 1, when: { places: ROW, hotspots: ['tapGallery', 'provisionHall'] },
    title: 'Water along the line',
    text: 'A man is working his way down the queue with a crate of sealed bottles. "Half a litre, two credits. Why wait for water when water can wait for you?"',
    choices: [
      { label: 'Buy one (2 cr)', effects: { credits: -2, item: { id: 'sealedWater', qty: 1 }, log: 'Overpriced and cool. You put it in your pocket for later, and feel faintly rich.' } },
      { label: 'No thanks', effects: { log: 'He moves on. "Thirst is a choice," he says to the next person, which is a lie, but a confident one.' } },
    ],
  },
  {
    id: 'windowShuts', pool: 'queue', weight: 1, kind: 'unkind', when: { actions: WINDOW_QUEUES },
    title: 'The window shuts',
    text: 'The clerk at the front pulls the shutter down without a word. A card on it says BACK SHORTLY, which is a unit of time with no fixed length.',
    choices: [
      { label: 'Complain to the steward on duty', effects: { chance: { p: 0.4, effects: { minutes: -10, log: 'The shutter goes back up. The clerk looks at you as if you had invented complaint.' }, else: { minutes: 15, log: 'The steward agrees with you completely and does nothing at all.' } } } },
      { label: 'Wait it out', effects: { minutes: 15, log: 'Back shortly turns out to be fifteen minutes. You have known it to be an hour.' } },
    ],
  },
  {
    id: 'ceilingDrip', pool: 'queue', weight: 1, kind: 'unkind', when: {},
    title: 'The drip',
    text: 'A pipe in the ceiling has picked you, specifically, to drip on. Once every eleven seconds. You have counted.',
    choices: [
      { label: 'Step out of line and back in further down', effects: { minutes: 10, log: 'Out of the drip, ten minutes further back. You are not sure you won.' } },
      { label: 'Endure it', effects: { log: 'Drip. Eleven. Drip. Eleven. By the front you have stopped flinching. The Row teaches you things.' } },
    ],
  },
  {
    id: 'holdMyPlace', pool: 'queue', weight: 1, kind: 'kind', when: {},
    title: 'Hold my place?',
    text: 'The woman in front of you needs to fetch her son from the level above. "Two minutes. Hold my place? I\'ll be quick." She will not be two minutes.',
    choices: [
      { label: '"Go on."', effects: { minutes: 5, chance: { p: 0.6, effects: { item: { id: 'yeastCake', qty: 1 }, log: 'She is back in nine, with a boy and, for you, a cake still warm from Brannoch\'s.' }, else: { log: 'She is back in twelve, breathless and grateful. The people behind you are less grateful.' } } } },
      { label: '"Sorry. I can\'t."', effects: { log: 'She goes anyway and loses the place. You watch her rejoin at the back.' } },
    ],
  },
  {
    id: 'cougher', pool: 'queue', weight: 1, kind: 'unkind', when: {},
    title: 'The cough behind you',
    text: 'The man behind you has a cough that sounds like gravel in a can, and he is not covering it.',
    choices: [
      { label: 'Put your mask on', effects: { log: 'You mask up. He notices and looks hurt, then ashamed, then coughs into his elbow.' } },
      { label: 'Move up a place', effects: { minutes: 5, log: 'You shuffle forward into a gap that was not really there. Small sins.' } },
      { label: 'Ignore it', effects: { chance: { p: 0.06, effects: { condition: 'greyCough', log: 'Three days later you recognise the gravel in your own chest.' } } } },
    ],
  },
  {
    id: 'queueSong', pool: 'queue', weight: 0.8, kind: 'kind', when: {},
    title: 'A song in the line',
    text: 'Someone near the front starts humming the Name-Day song, and then someone else, and then nearly the whole line, mostly out of tune, as a kind of protest against the line.',
    choices: [
      { label: 'Hum along', effects: { needs: { sleep: 2 }, minutes: -5, log: 'The line moves no faster, but it feels as if it does.' } },
      { label: 'Keep quiet', effects: { log: 'You keep quiet. The song carries you along anyway.' } },
    ],
  },
  {
    id: 'misprintedNumber', pool: 'queue', weight: 0.8, kind: 'unkind', when: { places: ['infirmary'] },
    title: 'A misprinted number',
    text: 'Your ticket says 4,9?2. The dispenser smudged it. The board says 4,903 and the sister is calling for anyone with a nine in it.',
    choices: [
      { label: 'Argue your case', effects: { chance: { p: 0.5, effects: { minutes: -15, log: 'Sister Amaryn squints at the ticket, then at you, and waves you through. "You have an honest face. It\'s very annoying."' }, else: { minutes: 10, log: 'Three people have a nine in it. The negotiation takes a while.' } } } },
      { label: 'Take a new number', effects: { minutes: 20, log: 'A new number, a clean one, and twenty more minutes on the bench.' } },
    ],
  },

  // ============================================================================================
  // MOMENTS (≥ 40, kind and unkind in equal measure): in corridors, free roam, about 1–3 a day.
  // ============================================================================================
  // --- kind ---
  {
    id: 'heldLift', pool: 'moment', weight: 1, kind: 'kind', when: { places: ['hive', 'lanternGallery'] },
    title: 'Someone holds the door',
    text: 'A woman with a crate on her hip puts her foot in the stair door until you reach it, though her arms are full and it costs her.',
    choices: [{ label: 'Thank her', effects: { log: 'Small things. They add up.' } }],
  },
  {
    id: 'tapCough', pool: 'moment', weight: 1.4, kind: 'kind', when: { places: ROW, coughing: true },
    title: 'You first',
    text: 'At the tap gallery, a stranger hears you coughing and steps back from the spout. "Go on. You need it more than I do."',
    choices: [{ label: 'Drink', effects: { needs: { water: 12 }, log: 'You drink. She waits. Neither of you says anything else, and that is the kindness.' } }],
  },
  {
    id: 'childDrawing', pool: 'moment', weight: 1, kind: 'kind', once: true, when: { places: OSTREVANE_CORRIDORS },
    title: 'A drawing',
    text: 'A child of five or so walks straight up to you and hands you a drawing: a stick person with a very large mask, under a yellow scribble. "That\'s you," she says. "That\'s the sky." Then she runs back to her mother.',
    choices: [
      { label: 'Keep it', effects: { flag: { drawing: true }, log: 'You fold it carefully into your pocket. It goes up on the cell wall, by the picture card.' } },
    ],
  },
  {
    id: 'meterFavour', pool: 'moment', weight: 1, kind: 'kind', when: { places: ROW },
    title: 'The meter miscounts',
    text: 'The tap meter clicks once, sticks, and lets out an extra half-litre before it remembers itself. Nobody is looking.',
    choices: [{ label: 'Drink it', effects: { needs: { water: 12 }, log: 'The Hydraulic Board will survive. You are not entirely sure about yourself, so this helps.' } }],
  },
  {
    id: 'foundCoins', pool: 'moment', weight: 0.8, kind: 'kind', when: { places: ROW },
    title: 'Coins on the slidewalk',
    text: 'Two credits on the slidewalk, riding along on their own, like passengers. Nobody is reaching for them.',
    choices: [
      { label: 'Pick them up', effects: { credits: 2, log: 'The Row giveth. Usually it taketh, so you will allow it this once.' } },
      { label: 'Hand them to the warden\'s box', effects: { log: 'You drop them in the lost-property box by the ramp. You feel very slightly holy, and very slightly foolish.' } },
    ],
  },
  {
    id: 'endPiece', pool: 'moment', weight: 1, kind: 'kind', when: { places: ROW, regard: { brannoch: 40 }, hours: [5, 20] },
    title: 'An end piece',
    text: 'Brannoch catches your eye as you pass and tosses you an end piece across three customers. You catch it. Everyone in the queue looks at you as if you had been knighted.',
    choices: [{ label: 'Eat it', effects: { needs: { food: 10 }, log: 'Still warm. The ends are the best. He was right about that.' } }],
  },
  {
    id: 'strapFixed', pool: 'moment', weight: 1, kind: 'kind', when: { places: CORRIDORS },
    title: 'A stranger\'s needle',
    text: 'The strap on your mask has been fraying for days. An old man on a bench sees it, beckons, and without asking fixes it with three stitches from a needle he keeps in his lapel.',
    choices: [{ label: 'Thank him', effects: { log: '"Nobody ever fixes the strap," he says. "Then it goes all at once. Nothing goes all at once. It goes slowly and then you notice."' } }],
  },
  {
    id: 'stairSinger', pool: 'moment', weight: 1, kind: 'kind', when: { places: ['hive', 'lanternGallery'] },
    title: 'Singing on the stair',
    text: 'Someone two rings down is singing on the stair, an old work song, in a voice that has been very good and still is. The whole well carries it.',
    choices: [
      { label: 'Stop and listen', effects: { minutes: 10, needs: { sleep: 4 }, log: 'You lean on the railing. On every ring you can see, someone else is leaning on the railing too.' } },
      { label: 'Walk on, humming', effects: { needs: { sleep: 1 }, log: 'You carry the tune with you for most of the day.' } },
    ],
  },
  {
    id: 'paidNoodles', pool: 'moment', weight: 0.8, kind: 'kind', when: { places: ROW, hours: [11, 23] },
    title: 'Already paid for',
    text: 'Pell slides a bowl along the counter to you. "Paid for. Someone settled up and said the next tired face gets one. You\'re the next tired face."',
    choices: [{ label: 'Eat', effects: { needs: { food: 25 }, minutes: 15, regard: { pell: 2 }, log: 'You never find out who. You decide, on balance, not to try.' } }],
  },
  {
    id: 'wickWave', pool: 'moment', weight: 0.8, kind: 'kind', when: { places: ROW, hours: [15, 20] },
    title: 'A wave from the upper tier',
    text: 'Wick is hanging over the railing of the third tier like washing, and waves at you with his whole arm. Half the Row looks round to see who he is waving at. It is you.',
    choices: [{ label: 'Wave back', effects: { regard: { wick: 2 }, log: 'He grins and vanishes along the tier at a run. You find you are still smiling a minute later.' } }],
  },
  {
    id: 'droppedReturned', pool: 'moment', weight: 0.9, kind: 'kind', when: { places: CORRIDORS },
    title: 'You dropped this',
    text: 'A man chases you twenty metres along the corridor to hand back a credit that fell out of your pocket. He is out of breath. It is one credit.',
    choices: [{ label: 'Thank him', effects: { log: '"It\'s yours," he says, as if that settled it, and in a way it does.' } }],
  },
  {
    id: 'nameRemembered', pool: 'moment', weight: 0.8, kind: 'kind', when: { places: ROW, minDay: 3, hours: STALL_HOURS },
    title: 'Your name',
    text: 'The woman at the apothecary stall says your name as you pass, just to say it. You did not know she knew it.',
    choices: [{ label: 'Say hers back', effects: { log: 'You have to read it off the licence by her elbow. She pretends not to notice, which is its own kindness.' } }],
  },
  {
    id: 'stairTea', pool: 'moment', weight: 1, kind: 'kind', when: { places: ['hive'], hours: [17, 22] },
    title: 'Tea on the gallery',
    text: 'The family in 4410-K have a kettle going on the gallery and are handing out cups to whoever passes, for no reason anyone can name.',
    choices: [{ label: 'Take a cup', effects: { needs: { water: 8 }, log: 'Mostly hot water. The hot is the point.' } }],
  },
  {
    id: 'babySweets', pool: 'moment', weight: 0.8, kind: 'kind', when: { places: ['hive', 'tallowRow'] },
    title: 'Sweets for a baby',
    text: 'A young father is handing out little sugared yeast drops from a paper bag, to everyone, to strangers. "A girl," he says. "Quartday. Four kilos. Loud." He looks as if he has not slept since and never will again and does not mind.',
    choices: [{ label: 'Take one and wish her well', effects: { needs: { food: 3 }, log: 'You wish her well. You mean it more than you expected to.' } }],
  },
  {
    id: 'benchShare', pool: 'moment', weight: 1, kind: 'kind', when: { places: ['tallowRow', 'junction'], needBelow: { sleep: 50 } },
    title: 'Room on the bench',
    text: 'The bench is full, but a heavy woman at the end shifts her shopping onto her knees and pats the space she has made. "Sit. You look like Triday."',
    choices: [{ label: 'Sit a minute', effects: { minutes: 10, needs: { sleep: 3 }, log: 'You sit. She tells you about her knees. It is very restful.' } }],
  },
  {
    id: 'panelWave', pool: 'moment', weight: 0.9, kind: 'kind', when: { places: OSTREVANE_CORRIDORS, hours: [5, 6] },
    title: 'The panels come up',
    text: 'The ceiling strips light in a wave that runs away from you down the corridor at a hundred and twenty metres a second, relay after relay clacking. A child on her father\'s shoulders cheers it, as if it were a race.',
    choices: [{ label: 'Watch it go', effects: { needs: { sleep: 2 }, log: 'You have seen it four thousand times. You watch it anyway.' } }],
  },
  {
    id: 'warmGrate', pool: 'moment', weight: 0.8, kind: 'kind', when: { places: ['junction', 'tallowRow'], hours: [21, 6] },
    title: 'A warm grate',
    text: 'You find a floor grate where the warm air from the level below comes up, smelling of somebody\'s supper.',
    choices: [{ label: 'Stand on it a minute', effects: { minutes: 5, needs: { sleep: 2 }, log: 'Somebody\'s supper, somebody\'s warmth. It is a long way to borrow it from, and you are grateful.' } }],
  },
  {
    id: 'busker', pool: 'moment', weight: 1, kind: 'kind', when: { places: ['junction'] },
    title: 'The busker',
    text: 'By the express platform a man with a three-string fiddle is playing a tune your mother used to hum when she was cooking. You did not know anyone else knew it.',
    choices: [
      { label: 'Drop him half a credit', effects: { credits: -0.5, needs: { sleep: 3 }, log: 'He nods without stopping. The tune goes with you the length of the platform.' } },
      { label: 'Listen from a distance', effects: { needs: { sleep: 2 }, log: 'You listen through two departures before you remember where you were going.' } },
    ],
  },
  {
    id: 'lanternCutting', pool: 'moment', weight: 1, kind: 'kind', once: true, when: { places: ['lanternGallery'] },
    title: 'A cutting',
    text: 'Your new neighbour on −53 knocks with a jar of water and a green cutting in it. "Every cell needs one thing that is alive and isn\'t you. Welcome to the Close."',
    choices: [{ label: 'Take it', effects: { flag: { cutting: true }, log: 'You put it on the shelf. It has more leaves by the end of the sixday, which you take as a review.' } }],
  },
  {
    id: 'kessPlant', pool: 'moment', weight: 1, kind: 'kind', when: { places: ['kessendine'] },
    title: 'The plant boxes',
    text: 'A gardener in an ink-blue smock is watering the concourse plant boxes from a long-spouted can. She sees you looking and, unexpectedly, tips a leaf toward you. "Smell. Mint. Nobody ever smells it."',
    choices: [{ label: 'Smell it', effects: { needs: { air: 3 }, log: 'Mint. Sharp and clean and gone. You carry it all the way back through the gate.' } }],
  },
  {
    id: 'kessNod', pool: 'moment', weight: 0.8, kind: 'kind', when: { places: ['kessendine'], minDay: 2 },
    title: 'A nod from a collar',
    text: 'A clerk in a far better collar than yours catches your eye on the concourse and nods, once, as one working person to another.',
    choices: [{ label: 'Nod back', effects: { log: 'It costs nothing. In Kessendine, it is not nothing.' } }],
  },
  {
    id: 'liftCrowdRoom', pool: 'moment', weight: 0.8, kind: 'kind', when: { places: ['junction'], hours: [6, 9] },
    title: 'Room for one more',
    text: 'The express doors are closing on a full car. A woman is running for it with a child on her hip, and someone inside holds the door with his whole forearm while the whole car groans at him.',
    choices: [{ label: 'Watch her make it', effects: { log: 'She squeezes in. The car is a single warm animal of strangers, and it has just made room for two more.' } }],
  },

  // --- unkind ---
  {
    id: 'tallyCheck', pool: 'moment', weight: 1, kind: 'unkind', when: { places: ROW },
    title: 'Show your Tally card',
    text: 'A warden stops you in the middle of the slidewalk and holds out his hand. Everyone sees. The slidewalk carries the two of you along together, as if you were a matched pair.',
    choices: [{ label: 'Show it', effects: { minutes: 5, log: 'He looks at it for longer than he needs to, hands it back, and steps off at the next grille without a word.' } }],
  },
  {
    id: 'canteenRunsOut', pool: 'moment', weight: 0.8, kind: 'unkind', when: { places: ROW, hours: [16, 19] },
    title: 'Run out',
    text: 'The noodle-cart at the ramp head runs out three people before you. The man behind the cart shrugs: the shrug of someone who has run out three people before a great many people.',
    choices: [{ label: 'Walk on', effects: { minutes: 10, log: 'Ten minutes in a line for nothing. On the Row, that counts as an ordinary afternoon.' } }],
  },
  {
    id: 'shoved', pool: 'moment', weight: 1, kind: 'unkind', when: { places: ROW, hours: [5, 9] },
    title: 'Off the slidewalk',
    text: 'At rush, a shoulder in a hurry catches yours and you step off the slidewalk at speed, the way you were taught not to.',
    choices: [{ label: 'Pick yourself up', effects: { needs: { health: -2 }, log: 'A scraped palm and somebody\'s apology, thrown back over a shoulder already twenty metres away.' } }],
  },
  {
    id: 'priceChalk', pool: 'moment', weight: 0.8, kind: 'unkind', when: { places: ROW, hours: STALL_HOURS },
    title: 'The chalkboard',
    text: 'At the kiosk by the ramp, the owner rubs out a price and writes a higher one while you are standing in front of it, looking straight at you.',
    choices: [{ label: 'Buy nothing', effects: { log: 'He shrugs. The price stays up. Somebody behind you buys at it.' } }],
  },
  {
    id: 'moveAlong', pool: 'moment', weight: 1, kind: 'unkind', when: { places: ['tallowRow', 'junction'] },
    title: 'Move along',
    text: 'You stop for a moment by a pillar to catch your breath. A warden taps his baton on it, twice. "This isn\'t a bench."',
    choices: [{ label: 'Move along', effects: { minutes: 3, log: 'It isn\'t a bench. It is a pillar you were standing next to. You move along.' } }],
  },
  {
    id: 'doorPanel', pool: 'moment', weight: 0.8, kind: 'unkind', when: { places: ['hive'] },
    title: 'The stair door',
    text: 'The stair door\'s panel slides shut on your shoulder with the full indifference of a machine that was installed before you were born.',
    choices: [{ label: 'Rub your shoulder', effects: { needs: { health: -1 }, log: 'There is a dent in the door at exactly shoulder height. You are not the first.' } }],
  },
  {
    id: 'wipedBench', pool: 'moment', weight: 1, kind: 'unkind', when: { places: ['kessendine'] },
    title: 'The bench',
    text: 'You get up from a concourse bench. A woman in a pale suit waits until you have gone two steps, then wipes the seat with a handkerchief before she sits.',
    choices: [{ label: 'Keep walking', effects: { log: 'You keep walking. You do not look at your sleeves until you are through the gate.' } }],
  },
  {
    id: 'maskStares', pool: 'moment', weight: 1, kind: 'unkind', when: { places: ['kessendine'] },
    title: 'The mask',
    text: 'Two clerks at the tea kiosk look at the mask hanging round your neck, then at each other, then away, with a very precise sort of politeness.',
    choices: [{ label: 'Tuck it into your collar', effects: { log: 'Out of sight. Your lungs do not care where it is; Kessendine does.' } }],
  },
  {
    id: 'vatSmell', pool: 'moment', weight: 1, kind: 'unkind', when: { places: ['junction'], jobs: VAT },
    title: 'The smell of the works',
    text: 'On the express platform a teenager wrinkles his nose at you and says to his friend, not quietly, "Vat rat." His friend laughs.',
    choices: [{ label: 'Say nothing', effects: { log: 'The cakes he ate this morning came out of your vat, or one just like it. You do not tell him. He would not care.' } }],
  },
  {
    id: 'pipeLeak', pool: 'moment', weight: 0.8, kind: 'unkind', when: { places: OSTREVANE_CORRIDORS },
    title: 'A leak',
    text: 'A pipe overhead lets go a cupful of brown water exactly as you pass under it. It is warm. You decide not to think about why.',
    choices: [{ label: 'Wipe it off', effects: { log: 'Somebody on the upper tier says "sorry," as if it were their pipe. Perhaps it is.' } }],
  },
  {
    id: 'rudeClerk', pool: 'moment', weight: 0.8, kind: 'unkind', when: { places: ['junction'], hours: STALL_HOURS },
    title: 'The ticket window',
    text: 'The fare clerk calls "next" while you are still asking your question, and the next person steps on your heel.',
    choices: [{ label: 'Step aside', effects: { log: 'You step aside with your question still in your mouth. It tastes of nothing.' } }],
  },
  {
    id: 'crowdCarries', pool: 'moment', weight: 1, kind: 'unkind', when: { places: ['tallowRow', 'junction'], hours: [13, 16] },
    title: 'Carried along',
    text: 'The shift change hits the corridor like a tide and carries you sixty metres past where you wanted to be before you can find an edge.',
    choices: [{ label: 'Fight your way back', effects: { minutes: 10, log: 'Sixty metres the wrong way. Two hundred and twelve thousand people, and all of them were going somewhere else.' } }],
  },
  {
    id: 'ventGrit', pool: 'moment', weight: 0.8, kind: 'unkind', when: { places: OSTREVANE_CORRIDORS },
    title: 'Grit',
    text: 'A floor vent kicks on as you step over it and puts a fistful of grit into your face and your lungs.',
    choices: [{ label: 'Cough it out', effects: { needs: { air: -4 }, log: 'You cough for a minute. Nobody stops. Coughing on the Row is like weather: noted and endured.' } }],
  },
  {
    id: 'fireDrill', pool: 'moment', weight: 0.7, kind: 'unkind', when: { places: OSTREVANE_CORRIDORS },
    title: 'A drill',
    text: 'The alarm whoops. Every door on the tier slides shut and the wardens herd everyone into the stairwells. It is a drill. It is always a drill.',
    choices: [{ label: 'Wait it out', effects: { minutes: 15, log: 'Fifteen minutes on a stair landing with forty strangers, one of whom has brought cards.' } }],
  },
  {
    id: 'shortChanged', pool: 'moment', weight: 0.9, kind: 'unkind', when: { places: ['junction', 'tallowRow'], hours: STALL_HOURS },
    title: 'The change',
    text: 'You ask the kiosk girl to break a five-credit piece into ones for the meter. She counts them into your palm fast and turns away. It is half a credit short. You are quite sure. She is quite busy.',
    choices: [
      { label: 'Say something', effects: { chance: { p: 0.5, effects: { credits: 0.5, log: 'She counts again, sighs, and hands it over without apology. Correct is correct.' }, else: { minutes: 5, log: 'She insists. You insist. A queue forms. You give up, half a credit poorer and a little older.' } } } },
      { label: 'Let it go', effects: { log: 'Half a credit. You let it go. It stays with you longer than it should.' } },
    ],
  },
  {
    id: 'neighbourRow', pool: 'moment', weight: 1, kind: 'unkind', when: { places: ['hive'], hours: [18, 23], home: 'cell' },
    title: 'Through the wall',
    text: 'The couple in 4416-K are having the argument again, the one about his brother. It will go on until two. The walls are 1.8 centimetres thick; you have measured.',
    choices: [{ label: 'Resign yourself', effects: { flag: { noisyNight: true }, log: 'Tonight\'s sleep will be thinner than it ought to be. You know all of the brother\'s faults by now.' } }],
  },
  {
    id: 'mimicCough', pool: 'moment', weight: 1, kind: 'unkind', when: { places: OSTREVANE_CORRIDORS, coughing: true },
    title: 'The impression',
    text: 'Two boys leaning on the railing do an impression of your cough, back and forth, to each other, delighted with themselves.',
    choices: [{ label: 'Keep walking', effects: { log: 'They will have their own cough soon enough, down here. You hope it is a mild one.' } }],
  },
  {
    id: 'expressDelay', pool: 'moment', weight: 0.8, kind: 'unkind', when: { places: ['junction'] },
    title: 'A delay',
    text: 'The board flickers: ALL SERVICES · DELAY · BELT INSPECTION. The PA chimes and then says something nobody can make out, at great length.',
    choices: [{ label: 'Wait', effects: { minutes: 12, log: 'Twelve minutes. A thousand people on the platform sigh in unison, which is its own kind of weather.' } }],
  },
  {
    id: 'gatePermitTwice', pool: 'moment', weight: 0.9, kind: 'unkind', when: { places: ['kessendine'] },
    title: 'Again, please',
    text: 'A concourse warden asks for your day permit, though you showed it at the gate fifteen minutes ago. He reads every word on it, including the ones on the back.',
    choices: [{ label: 'Wait while he reads', effects: { minutes: 5, log: '"Ostrevane," he says, as if it were an ailment, and hands it back.' } }],
  },

  // --- plain (neither, a choice) ---
  {
    id: 'askForCredit', pool: 'moment', weight: 0.8, kind: 'plain', when: { places: ['tallowRow', 'junction'] },
    title: 'One credit',
    text: 'A woman your age, in work greys, stops you. "I\'m one credit short for the express home. I\'m not asking for much. I\'m just asking."',
    choices: [
      { label: 'Give her a credit', effects: { credits: -1, log: '"Thank you," she says. "I\'ll do the same for someone." You think she probably will.' } },
      { label: '"I\'m sorry. I haven\'t got it."', effects: { log: 'She nods. She has heard it before, and she does not hold it against you, which is almost worse.' } },
    ],
  },
  {
    id: 'censusChalk', pool: 'moment', weight: 0.6, kind: 'plain', when: { places: ['tallowRow'] },
    title: 'Chalk',
    text: 'Someone has chalked on the wall by the noticeboard, in neat capitals: WE ARE STILL HERE. A warden is coming down the Row with a bucket.',
    choices: [
      { label: 'Stand in front of it a moment', effects: { minutes: 3, log: 'The warden waits for you to move. You move. It is washed off. Tomorrow it is back, a little higher up.' } },
      { label: 'Walk on', effects: { log: 'It is washed off before noon. By evening someone has written it again, smaller.' } },
    ],
  },

  // ============================================================================================
  // NPC CARDS: dealt by sim/npcs.js when the person and the moment line up.
  // ============================================================================================
  {
    id: 'odileBorrow', pool: 'npc', weight: 1, when: { places: ['hive'] },
    title: 'Odile asks',
    text: 'Odile catches you at her door, not quite meeting your eyes. "I hate asking. Two credits, until my mending money comes in. The meter took more than I thought this sixday."',
    choices: [
      { label: 'Lend her 2 cr', effects: { credits: -2, regard: { odile: 5 }, flag: { odileOwes: true }, log: '"Two days," she says firmly, as if you had argued. "Three at the outside."' } },
      { label: '"I can\'t this sixday, Odile."', effects: { regard: { odile: -1 }, log: '"No, of course. I shouldn\'t have." She goes back to her mending with great concentration.' } },
    ],
  },
  {
    id: 'hollisSign', pool: 'npc', weight: 1, when: { places: ['hive'], weekdays: [5], hours: [8, 12] },
    title: 'The population sign',
    text: 'Hollis Vane is up a stepladder outside the steward\'s office with a tin of paint and a fine brush, touching up HIVE 12 · 38,416 RESIDENTS. The number has not changed. The paint has. The ladder wobbles each time he breathes.',
    choices: [
      { label: 'Hold the ladder (20 min)', effects: { minutes: 20, regard: { hollis: 10 }, log: '"Comings and goings," he says from the top, not looking down. "It came out level. It does, more often than you would think. It is important that somebody keeps track." He lets you hand him the brush.' } },
      { label: 'Wish him good morning', effects: { log: '"Good morning," he says to the sign.' } },
    ],
  },
  {
    id: 'corvelSick', pool: 'npc', weight: 1, when: { places: ['tallowRow'] },
    title: 'An empty stool',
    text: 'Corvel\'s stool is empty. A cup sits on it, upside down, the way people leave a cup for someone who is coming back. A neighbour says he\'s laid up in 3302-F with the cough, "and complaining about it, so he\'ll live."',
    choices: [
      { label: 'Take him soup from Pell\'s (4 cr, 40 min)', effects: { credits: -4, minutes: 40, regard: { corvel: 15 }, flag: { corvelVisited: true }, log: 'He is propped up in a bunk smaller than yours, under a picture of a woman laughing. He drinks the soup in small sips and tells you the soup is wrong, and that you are very kind, both at once.' } },
      { label: 'Sit with him an hour', effects: { minutes: 60, regard: { corvel: 10 }, flag: { corvelVisited: true }, log: 'You sit. He sleeps half the hour. When he wakes he says, "Still here?" and seems glad of it.' } },
      { label: 'Not today', effects: { log: 'Not today. You walk past the stool and the cup on it.' } },
    ],
  },
  {
    id: 'corvelBack', pool: 'npc', weight: 1, when: { places: ['tallowRow'] },
    title: 'Back on the stool',
    text: 'Corvel is back on his stool, wrapped in two coats, thinner in the face and very pleased with himself. "They said a sixday. I said four days. I won." He looks at you a moment longer than usual, and then out at the slidewalk.',
    choices: [{ label: 'Sit with him', effects: { minutes: 10, regard: { corvel: 3 }, log: 'He talks about the weather on the sump, which does not exist, and the soup at the infirmary, which barely does. He is glad of the company and does not say so.' } }],
  },
  {
    id: 'corvelBackVisited', pool: 'npc', weight: 1, when: { places: ['tallowRow'] },
    title: 'Back on the stool',
    text: 'Corvel is back on his stool, wrapped in two coats, thinner in the face. He sees you coming and pats the stool beside him before you can decide whether to stop. "My visitor. They said a sixday. I said four days. I won, and you were there for it."',
    choices: [{ label: 'Sit with him', effects: { minutes: 10, regard: { corvel: 5 }, log: '"You know what got me up?" he says. "Wanting to tell somebody about it." He tells you about it, at length, with improvements.' } }],
  },
  {
    id: 'sisterLetter1', pool: 'npc', weight: 1, when: {},
    title: 'A letter from Brackwater',
    text: 'A letter from your sister, through the terminal. The children are well. Her husband\'s shift was cut. She is sorry to ask. Ten credits would see them to the end of the sixday. She is sorry to ask.',
    choices: [
      { label: 'Send 10 cr', effects: { credits: -10, flag: { sisterHelped: true }, log: 'You send it. She writes back one line: "Thank you. I will not forget." You know she will not.' } },
      { label: 'Send 5 cr', effects: { credits: -5, log: 'You send five and a note. She writes back: "Every bit." You hope it was enough. You know it was not.' } },
      { label: 'Write back, without money', effects: { log: 'You write that you are short too. It is true. You read it over three times before you send it.' } },
    ],
  },
  {
    id: 'sisterLetter2', pool: 'npc', weight: 1, when: {},
    title: 'Your sister writes again',
    text: 'Your sister writes. Her youngest needs a mask fitted; they grow so fast. She knows you are doing better now. She is glad. She is sorry. Ten credits.',
    choices: [
      { label: 'Send 10 cr', effects: { credits: -10, flag: { sisterHelped: true }, log: 'A picture comes back an hour later: a small face in an enormous mask, giving a thumbs-up.' } },
      { label: 'Send 5 cr', effects: { credits: -5, log: 'Five, and your love. She will make it stretch. She always did.' } },
      { label: 'Not this time', effects: { log: 'Not this time. You write a long letter instead, about the Row, about Corvel, about nothing.' } },
    ],
  },
  {
    id: 'sisterLetter3', pool: 'npc', weight: 1, when: {},
    title: 'News from Brackwater',
    text: 'A short letter from your sister. The rent went up. Everyone\'s did. "Ten if you can, nothing if you can\'t, and write either way. The children ask about you. I tell them you have a desk."',
    choices: [
      { label: 'Send 10 cr', effects: { credits: -10, flag: { sisterHelped: true }, log: 'You send it, and a picture card of the Overlook to show the children what a sky looks like.' } },
      { label: 'Write either way', effects: { log: 'You write. You tell her the truth about the desk, which is that it is very small.' } },
    ],
  },
  {
    id: 'sisterLetter3Managing', pool: 'npc', weight: 1, when: {},
    title: 'News from Brackwater',
    text: 'A short letter from your sister. The rent went up. Everyone\'s did. "Ten if you can, nothing if you can\'t, and write either way. The children ask about you. I tell them you are managing."',
    choices: [
      { label: 'Send 10 cr', effects: { credits: -10, flag: { sisterHelped: true }, log: 'You send it, and a picture card of the Overlook to show the children what a sky looks like.' } },
      { label: 'Write either way', effects: { log: 'You write. You tell her the truth about managing, which is that it is mostly arithmetic.' } },
    ],
  },
  {
    id: 'finalWarning', pool: 'npc', weight: 1, when: {},
    title: 'A final warning',
    text: 'The foreman calls you to his desk and does not offer you the chair. "Your standing is in the floor. One more bad shift and I am writing you off the book. I don\'t want to. I will."',
    choices: [{ label: '"Understood."', effects: { log: 'You walk back to your station. Every vat in the hall seems to be watching.' } }],
  },
];

// --- Generated cards -------------------------------------------------------------------------------

function goalCard(arcId) {
  const done = ARC_DONE[arcId];
  if (!done) return null;
  return {
    id: `goal:${arcId}`, pool: 'goal', weight: 0, when: {},
    title: done.title, kicker: ARC_TEXT[arcId]?.title ?? '', text: done.text,
    choices: [{ label: 'Go on', effects: {} }],
  };
}

function storyCard(storyId, first) {
  const story = CORVEL_STORIES.find((s) => s.id === storyId);
  if (!story) return null;
  return {
    id: `story:${storyId}:${first ?? ''}`, pool: 'npc', weight: 0, when: {},
    title: story.title, text: story.text.replaceAll('{first}', first || 'friend'),
    choices: [{ label: 'Thank him', effects: {} }],
  };
}

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (m, key) => (values[key] ?? m));

// 'hollisSign:<births>:<arrivals>:<deaths>:<departures>': the Restday sign, with the sixday's own figures
// (they come out level; the sign, the board and the census all say 38,416).
function hollisSignCard(parts) {
  const base = CARDS.find((card) => card.id === 'hollisSign');
  const [births, arrivals, deaths, departures] = parts.map((x) => Math.max(0, Number(x) || 0));
  const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const plural = (n, one, many) => `${WORDS[n] ?? n} ${n === 1 ? one : many}`;
  const comings = [plural(births, 'birth', 'births'), arrivals ? plural(arrivals, 'new tenant', 'new tenants') : null].filter(Boolean).join(' and ');
  const goings = [plural(deaths, 'death', 'deaths'), departures ? plural(departures, 'departure', 'departures') : null].filter(Boolean).join(' and ');
  const said = `"${comings.charAt(0).toUpperCase() + comings.slice(1)}. ${goings.charAt(0).toUpperCase() + goings.slice(1)}," he says from the top, not looking down. "Net nothing. It comes out level more often than you would think. It is important that somebody keeps track." He lets you hand him the brush.`;
  return {
    ...base,
    id: `hollisSign:${parts.join(':')}`,
    choices: base.choices.map((c, i) => (i === 0 ? { ...c, effects: { ...c.effects, log: said } } : c)),
  };
}

function sixdayCard(parts) {
  const [sixday, earned, spent, nights, shifts, passed, spoken, closer] = parts;
  const values = {
    sixday,
    earned: cr(Number(earned) || 0),
    spent: cr(Number(spent) || 0),
    nights: Number(nights) || 0,
    shifts: Number(shifts) || 0,
    passed: big(Math.round((Number(passed) || 0) / 10) * 10),
    spoken: Number(spoken) || 0,
  };
  const lines = SIXDAY.lines.map((line) => fill(line, values));
  const close = SIXDAY.closers[closer] ?? '';
  return {
    id: ['sixday', ...parts].join(':'), pool: 'sixday', weight: 0, when: {},
    title: fill(SIXDAY.title, values), text: [...lines, close].filter(Boolean).join(' '),
    paragraphs: [...lines, close].filter(Boolean),
    choices: [{ label: SIXDAY.button, effects: {} }],
  };
}

/** The card with this id (static or generated), or null. */
export function cardDef(id) {
  if (typeof id !== 'string') return null;
  if (id.startsWith('goal:')) return goalCard(id.slice(5));
  if (id.startsWith('story:')) {
    const [, storyId, first] = id.split(':');
    return storyCard(storyId, first);
  }
  if (id.startsWith('sixday:')) return sixdayCard(id.split(':').slice(1));
  if (id.startsWith('hollisSign:')) return hollisSignCard(id.split(':').slice(1));
  return CARDS.find((card) => card.id === id) ?? null;
}
