# Ecumenopolis: Design

This file is the single source of truth for the build. Where it gives a number, a name, an id or a
signature, use it exactly. Where it says "agent's choice", decide locally and keep it inside your own
files. If something here is ambiguous, pick the reading that keeps module boundaries clean and leave a
`// DESIGN:` comment explaining the choice.

---

## 0. Ground rules

- **Stack.** Vite, plain modern JavaScript (ES modules, no TypeScript, no framework) and three.js, in the
  versions already pinned in `package.json` (three 0.187.0, vite 8.4.0, vitest 5.1.2). Do not change
  dependency versions. Import addons from `three/addons/...`.
- **No asset files.** Every mesh, texture (canvas), sound (WebAudio) and font use is generated in code.
  Fonts are the system UI and monospace stacks.
- **One `game` object**, created in `src/main.js`. Systems reach each other through it, as in
  hearthward.
- **`src/config.js`** holds every tunable number. Gameplay numbers never appear as literals elsewhere.
- **Pure simulation.** `src/sim/**`, `src/data/**`, `src/core/**` and `src/config.js` must not import
  `three`, and must not touch `window`, `document`, `localStorage`, `performance` or `Math.random`.
  Randomness comes only from `core/rng.js` driven by `state.rng`. `test/purity.test.js` enforces this.
- **Dev server**: port 5175 (`server: { port: 5175, strictPort: true }`). Vitest runs with
  `environment: 'node'`, and tests live in `test/`.
- **Save**: localStorage key `ecumenopolis.save.v1`, plus the dawn slot `ecumenopolis.dawn.v1` (§11.10).
- **Console debug object**: `window.ecu` (§13).
- **Originality.** The planet is called Trantor, and generic setting words are allowed: Empire, Emperor,
  dome, Upperside, expressway, gravitic lift, sector, heat sink, yeast. Every other proper noun must be
  original. Never use Asimov's sector or character names or quote his books. `test/originality.test.js`
  greps `src/` against this blocklist (case-insensitive, whole word): Dahl, Mycogen, Mycogenian,
  Streeling, Billibotton, Wye, Seldon, Hari, Dors, Venabili, Hummin, Demerzel, Cleon, Raych, Rashelle,
  Psychohistory, Terminus, Foundation, Anacreon, Kalgan, Siwenna, Daneel, Olivaw, Sunmaster, Rittah.
- **Tone guide** for all text: dignified, wry and specific, never pitying. The Empire is vast and
  indifferent, and the people on your row are not. Kind moments should come up at least as often as
  indignities.

---

## 1. Pitch

You are **Teo Vey** (the player can rename the character), thirty-four, a vat tender on the dawn shift at
Culture Works No. 3. You live in **cell 4417-K** of **Hive 12**, opening onto **Tallow Row**, on
**Level −62** of **Ostrevane Sector**. That makes you one of 38,416 people in your hive, 212,000 on your
corridor, 51 million in your sector, and about forty-one billion on a world roofed in metal.

The ceiling panels brighten at 06:00 whether you slept or not. Your flask holds a litre, your mask
cartridge has three hours left in it, and the shift lasts eight. You have 34 credits, and rent is due on
Restday. Outside your door the light well drops eighty levels into a dark lit by welding sparks. The
corridor runs fourteen kilometres into amber haze. The expressway board lists 140 stops, and you can
afford five of them.

The game is the small daily sums of keeping a life going inside a machine that does not know you are
there: air, water, food, a door that locks, sleep, clean clothes, a job and a body that holds out. Over
the weeks you might pass the clerical exam, buy a collar suit and work in Kessendine. You might move nine
levels up to cleaner air, or spend a month's savings to stand under the real sky for an afternoon. None
of it is remarkable, and that is the point.

---

## 2. Core loop

**Minute to minute (free roam).** You walk third-person through one small, dense 3D *place* at a time:
the cell, the hive well, Tallow Row, the junction, the vat hall. Hotspots show a prompt. **E** opens a
short menu in which every option shows its price, time and effect, for example
`Yeast cake · 1.5 cr · 5 min · Food +18`. Pick with **1–9** (**0** for a tenth row). Instant actions apply
at once. Timed actions (a queue, a shift, sleep, the wash-hall, travel) become a **time skip**: the clock
spins, bars move, and the player is posed in the scene (in the queue line, on the bunk, at the vat). Skips
can be interrupted by **cards**, which are short choices. The free-roam clock runs at 1 game minute per
real second while you stand, and at 1 game minute per 20 real seconds while you walk, hurry or ride a
slidewalk (§4 Pace). It pauses while a panel or menu is open.

**The day.** A vat tender's day runs like this:

1. Wake about 05:30 in the cell.
2. Drink, eat from the shelf, and draw your water at the tap gallery (the morning rush queue is about
   20 minutes).
3. Buy food and a mask cartridge.
4. Ride the Ring Line three stops to Marrow Reach (1 cr).
5. Clock in by 06:30.
6. Work the shift: a skip of about 16 real seconds with 1–2 shift cards.
7. Ride home.
8. **The evening window, 14:30–22:00.** This is the heart of the trade-off. Every errand is tied to
   opening hours: the dole queue at the Provision Hall (16–19, 60–90 minutes), the wash-hall (until
   21:00), the infirmary (until 20:00, with queues of 1.5–4 hours), the steward (until 20:00) and
   evening classes at the Exchange. You cannot do them all, so you decide which need to let slide.
9. Sleep. The hour you go to bed sets tomorrow's rest.

A day takes about 5–8 real minutes.

**The sixday** (the six-day week): Primday, Duoday, Triday, Quartday, Quinday, Restday. Shifts run
Primday to Quinday. Rent is due on **Restday at 12:00**. Restday is the free day: a class, day labour, a
trip to the Greenlit Terraces, the Overlook, or rest and repair. A 20-minute session covers about 3
days with one crisis. An hour covers a full sixday including a rent day.

**The long loop.** These are open-ended arcs (§9): the clerical certificate leading to a clerk post in
Kessendine, the move up to Lantern Close, seeing the sky, and maybe Upperside. Shocks push back against
them: illness, water cuts, vent failures and cancelled shifts.

**Habit travel.** Once you have walked or ridden a route by hand, pressing **H** at any place lists the
known destinations. Picking one runs the whole route as a single skip, with the summed minutes and fares
and a short montage. This is the cure for repetition. There is no other macro system.

---

## 3. Controls and camera

| Key | Does |
| --- | --- |
| W A S D | walk (Shift: hurry, ×1.6 speed, sleep drains ×1.3) |
| Mouse drag / arrow keys | look; wheel zooms (1.6–7 m) |
| E | use the hotspot or exit in front of you (opens its menu) |
| 1–9, 0 / click | choose a menu option or card choice (0 is the tenth row; shop menus run to ten) |
| Enter / Space | press a card's button when it has exactly one enabled choice; on a card with several, it only flashes "Choose 1 or 2, or click." so it never picks the first (often risky) choice for you. In menus, ↑ ↓ and Enter also choose |
| Q | **Observe**: the camera cranes to the place's vantage point and Teo's note plus the census numbers appear |
| V | toggle first-person gaze (look only, no movement) |
| F | mask on or off |
| R | sleep here (bunk, sleep-hall cot, or a bench as rough sleep) |
| Z | wait: 15 min, 1 h, or until a chosen hour |
| H | habit travel: known destinations from here |
| Tab | pockets: items, outfits, flask, shelf (when in the cell) |
| T | tally: the 8 needs in detail, conditions, what each one is doing to you |
| L | ledger: credits, this sixday's income and spending, bills due, debts, forecast to Restday |
| J | journal: things on my mind (arcs), milestones, people you know, life stats |
| N | news: Imperial wire, sector bulletin, row noticeboard |
| M | map (wheel or + / − moves through the 5 zoom levels) |
| Esc | close; while skipping, give up a queue, wait or sit; else pause (save now, sound on/off, detail high/low, begin a new life). "Begin a new life" from the pause menu or the title asks **"Begin again?"** first when a living save exists (name, date, days in, credits; "Keep this life" or "Begin a new life"), because the new life's first save writes over it |

**Camera** (`player/cameraRig.js`, `player/cameraCollider.js`). Third-person follow, FOV 62, near plane
0.15. Default distance 3.2 m and height 1.7 m, with a slight *upward* tilt so ceilings and upper galleries
stay in frame. Pitch runs from −60° to +80° so you can look straight up a light well.

- **Spring arm.** The arm (and the over-the-shoulder pivot) is held inside `view.walk.rects` (with a
  0.4 m margin; floor `blocks` are ignored) and below `view.walk.ceilingY`, and is raycast against the
  place's solid geometry by `cameraCollider.js`: once per PlaceView, the opaque triangles near anywhere
  walkable (up to 9 m beyond the walk rects and 12 m above the floor) are copied to world space and
  binned on a 1.5 m x/z grid. Additive glows, depth-less cards, near-invisible transparents and meshes
  tagged `userData.cameraIgnore` are skipped. Each frame the arm stops 0.24 m short of the first hit, so
  walls, vats, awnings and glass stop the camera whether or not they are in the walk data. Walls pull the
  arm in at once; it eases back out.
- **Zoom preference.** The wheel sets the player's preferred distance, which is kept across places: each
  place clamps it to its own `min`/`max` and never overwrites it.
- **Body hiding.** When the camera ends up within 0.5 m of the head (or, in a fixed-corner place, Teo
  walks within 0.85 m of the eye), the body is hidden for that frame rather than filling the screen.
- **Per-place limits.** Each PlaceView supplies `camera` limits. `minPitch`/`maxPitch` are radians, but
  a value past ±π is read as degrees. A `fixed: { pos, look, fov? }` view replaces the follow camera
  (drag still turns it ±22°); its `fov` is used while in that view. The cell's fixed camera sits in the
  high back corner over the terminal, looking toward the door, with a 92° lens. Wells and the Overlook
  open up the pitch range.

Scripted rigs:

- **Time skip**: a slow orbit around the posed player.
- **Lift ride**: an orbit around the open lift disc.
- **Expressway ride**: seated, free look in a ±120° cone.
- **Observe**: crane to `view.vantage` over 1.5 s. In the cell the vantage is the high corner over the
  door, looking back in at the terminal, the vent and the bunk.

There is no pointer lock, so DOM panels stay clickable. Head-bob and sway kick in when sleep is below 30.

**HUD** (DOM over the canvas):

- 8 need bars on the left. A bar pulses below its warning threshold, and hovering it shows a plain-words
  reason.
- Clock, weekday and light phase at the top centre, e.g. `Sixday 31 · Triday 14:20 · Daybright`.
- Credits, and the next obligation (`Shift 06:30 · in 0h50`, `Rent · Restday 12:00 · 66 cr`). Between
  the bell and the end of the 2 h late window it reads `Late for shift 06:30 · clock in by 08:30`.
- A location and census strip at the top right:
  `Tallow Row · Lv −62 · Air C 48 · 212,000 on this corridor · Trantor 41,206,113,904`. The planet figure
  ticks upward. During a ride, fade or habit montage the strip shows the trip instead:
  `Ring Line · Cantle Junction → Exchange Plaza` (plus `· Lv a → b` when the level changes; `Lift`,
  `Freight lift`, `On foot`, `By habit` for the other modes) and the minutes still to go.
- A context key strip: `E use`, then `F mask on/off` only when you own a mask and it is on or the air here
  is grade D or E (highlighted when you should put it on and have a cartridge), `H by habit` only when a
  known route leaves this place, then `R Z Q Tab T L J N M Esc`. During a skippable ride it shows only
  `E skip the ride`.
- Message log, toasts, the interaction prompt line, and the card overlay.
- A compass of signage instead of a minimap, e.g. `Junction → 180 m`.

---

## 4. Time

**Clock.** `state.t` is a float: game hours since Primday 00:00 of game day 1. Everything else is
derived in `sim/clock.js`:

- `day = floor(t/24)+1`
- `hourOf(t) = t mod 24`
- `weekday = WEEKDAYS[(day−1) mod 6]`, where
  `WEEKDAYS = ['Primday','Duoday','Triday','Quartday','Quinday','Restday']`
- `sixday = 30 + floor((day−1)/6) + 1`, so the game opens in Sixday 31
- The year label on screens is "Imperial Year 12,071" (flavour only)

The game starts on **day 1, Primday, 05:30**, in the cell.

**Pace** (`config.TIME`):

| Mode | Rate |
| --- | --- |
| free roam, standing | `realSecondsPerGameHour: 60` (1 game minute per real second); paused while panels or menus are open |
| free roam, walking | `walkRealSecondsPerGameHour: 1200` (1 game minute per 20 real seconds) while walking, hurrying or riding a slidewalk, so crossing a place costs about its exits' listed minutes and the 05:30 → 06:30 morning fits on foot |
| skip: queue / wait / wash / class | `skipRates.default: 0.35` game hours per real second |
| skip: sleep | `skipRates.sleep: 0.9` (8 h ≈ 9 s) |
| skip: shift | `skipRates.shift: 0.5` (8 h ≈ 16 s, plus cards) |
| walk exits (fade) | `fadeSeconds: 1.0`; the exit's minutes pass during the fade |
| express and lift rides | `rideSeconds: { express: 22, lift: 10 }` real seconds, and the route's minutes pass during the ride. Skippable with E after the first ride of each route. |
| habit travel | montage of `habitSeconds: 3`, any length |

**Light cycle.** Light comes from the sector's ceiling panels, not the sun. Each place has a
`lightSchedule`: `'ostrevane'` (offset 0 h), `'kessendine'` (offset +3 h, so you notice that each sector
keeps its own clock), or `'sky'` (real planetary daylight, offset +7 h from Ostrevane, used only at the
Overlook and Upperside). `clock.lightPhase(hour)` returns `{ phase, k }`, where `k` (0–1) is progress
through a ramp.

| Phase | Hours (local) | Panels | Hemisphere colour / intensity | Fog |
| --- | --- | --- | --- | --- |
| `rising` | 05:00–06:00 | ramp from 0.15 to 1.0; strips light in a wave travelling away from the player at 120 m/s, with a relay clack | `#ffd9a0` → `#e8f0ff`, 0.25 → 1.0 | warm |
| `daybright` | 06:00–19:00 | 1.0 | `#e8f0ff`, 1.0 | `#b9b2a0` |
| `amber` | 19:00–22:00 | 0.55 | `#ffb070`, 0.6 | `#8a6a4a` |
| `dim` | 22:00–05:00 | 0.15, with blue night strips (every third strip lit) | `#4a5a8a`, 0.2 | `#1c2233` |

Fog colour is also tinted by air grade: worse air gives denser, browner haze (`lighting.js`).

**Shifts.** These run sector-wide and drive crowds:

- Dawn 06:30–14:30 (the player's vat shift)
- Swing 14:30–22:30 (duct crew)
- Night 22:30–06:30
- Clerk 08:00–16:00 in Kessendine local time, which is 05:00–13:00 Ostrevane time. The clerk commute
  is therefore an early one, and the trade-off is deliberate.

Day labour runs 07:00–13:00 or 14:00–20:00.

**Crowd density curve** (`config.CROWD.curve`; pairs of hour and density, linearly interpolated, wrapping
at 24): `[[0,0.3],[3,0.15],[5,0.4],[5.75,1],[7,1],[9,0.6],[13,0.6],[14,1],[15,1],[17,0.8],[21,0.8],[22,1],[23,1],[24,0.3]]`.
It drives crowd counts, queue lengths, rush air (−6 AQ in corridors when density ≥ 0.9), and the crowd
murmur volume.

**Opening hours** (`data/places.js`, on each hotspot as `hours: [open, close]` in local hours):

| Hotspot | Hours |
| --- | --- |
| stalls | 05:00–22:00 |
| Pell's noodle counter | 11:00–23:00 |
| Provision Hall (dole) | 16:00–19:00 |
| wash-hall | 06:00–21:00 |
| infirmary | 08:00–20:00 (closed Restday) |
| steward | 08:00–20:00 |
| Labor Exchange | 06:00–18:00 |
| classes | 18:00–20:00 on Duoday, Quartday and Restday |
| hospital, tap gallery, grey tap, sleep hall | always open |
| Overlook | 09:00–17:00 (sky schedule) |
| Kessendine permit booth | 06:00–20:00 (local) |

---

## 5. The eight needs

All eight are stored in `state.needs` as numbers from 0 to 100, where 100 is good. Five are **stored**
(air, water, food, sleep, health): they drain and are restored by actions. Three are **derived**
(shelter, clothing, employment): `simulate.js` recomputes them every substep from housing, clothing and
job state, so actions never write those three directly. The rates below go in `config.NEEDS`.

Thresholds are shared: **warn < 40** (the bar pulses amber) and **critical < 20** (the bar pulses red).
Some needs have their own extra thresholds, given below.

### 5.1 Air (HUD: "Breath")

**Meaning.** The state of your lungs on recycled air. Every place has an **air quality (AQ, 0–100)** in
`data/places.js`. It shows as a letter grade: A ≥ 80, B ≥ 65, C ≥ 45, D ≥ 30, E < 30.

| Place | AQ |
| --- | --- |
| cell (levy paid) | 60 |
| cell (levy unpaid) | 40 |
| hive well | 52 |
| Tallow Row | 48 |
| infirmary | 70 |
| junction | 45 |
| vat works | 38 |
| Exchange Plaza | 62 |
| hospital (same place) | 62 |
| terraces | 80 |
| sump | 28 |
| Kessendine gate | 60 |
| Kessendine concourse | 72 |
| Overlook | 88 |
| Upperside | 100 |
| Lantern Close | 70 |

Modifiers: −6 in corridors at rush, and event deltas (`world.mods.aq[placeId]`).

**Meter.** Per game hour, `air += (effAQ − 55) × 0.25`, where `effAQ = AQ + 20` while masked *and* the
cartridge has hours left. Air rises in good air and falls in bad. Some reference cases:

- an unmasked vat shift: about −34
- a masked vat shift: about +6
- a night in the cell: about +10

**Effects.**

| Air | Effect |
| --- | --- |
| < 40 | coughing (sound and animation), sleep drain ×1.25, shift performance −0.15 |
| < 25 | health −1/h; Grey Cough onset 3% per hour |
| < 10 | health −3/h; vignette; walk speed −20% |

**Tending.**

- **Mask** (F). Needs a mask frame and a fitted cartridge. A cartridge lasts 16 masked hours.
  `cartridgeHours` is stored on `state.inventory.mask`.
- **Fit a cartridge** (Tab, then the cartridge; 1 min).
- **Oxygen booth** at the Breath of Kell air bar, Tallow Row: 15 minutes, 3 cr, air +20.
- **Spend time in good air**: the infirmary, Exchange Plaza, a Terraces trip, or the Overlook.
- **Keep the air levy paid.** It is collected with rent. If it is unpaid, the cell's AQ drops to 40.
- **Move to Lantern Close** (AQ 70).
- **Lung tonic** for the cough (§5.8).

**Costs.** Mask frame 6 cr (one-off). Cartridge 3 cr. Oxygen booth 3 cr. Air levy 6 cr per sixday.
**Norm:** in Kessendine a visible mask gives −10 presentable.

### 5.2 Water

**Meaning.** Drinking water. Your **Tally card** allows **4 L a day** free, drawn at the Tallow Row tap
gallery or the works tap (`state.water.allotmentLeft`). The allotment resets at 00:00 and unused litres
are lost. This is recycled water, with a 2% chance of gut fever per litre unless you use a purifier
strip. You carry water in a **flask** (capacity 1 L to start; a 2 L flask costs 5 cr). The **grey tap**
in the Lowdrain alcove is free and unlimited, but carries a 12% chance of gut fever per litre without a
purifier. **Hand-washing clothes uses 2 L of allotment**, so clean clothes and drinking water compete.

**Meter.**

| Condition | Change per hour |
| --- | --- |
| awake | −4 |
| asleep | −1.5 |
| at the vat works (place `heat`) | ×1.25 |
| on the sump deck | ×1.8 |
| with gut fever | ×1.5 |

1 L drunk = +30. A normal day needs about 2.5 L.

**Effects.**

| Water | Effect |
| --- | --- |
| < 30 | headache text; shift performance −0.15 |
| < 15 | health −2/h; walk −20% |
| 0 | health −6/h |

**Tending** (action ids in §11.4):

- `drink:tap`: drink your fill from the allotment, 5 min plus queue
- `fill:flask` (from the tap or the grey tap)
- `drink:flask`: 0.25 L per sip, or "drink all"
- `drink:grey`
- buy **sealed water** (1.5 cr per 0.5 L bottle, safe)
- `use:purifier`: arms purification for the next 4 L drawn
- Lantern Close cells have a metered tap of their own (0.4 cr/L, safe)

The tap gallery queue is 20–30 minutes at 06–08 and 18–20, and 3–8 minutes otherwise.

**Costs.** Allotment free. Sealed water 1.5 cr per 0.5 L. Purifier strip 1 cr (covers 4 L).
Flask (2 L) 5 cr.

### 5.3 Food

**Meaning.** Fullness, plus diet **variety**. Each food carries tags (`yeast`, `algae`, `greens`,
`protein`). Variety is the number of distinct tags among your last 8 meals, stored in `state.meals`.

**Meter.**

| Condition | Change per hour |
| --- | --- |
| awake | −3.5 |
| asleep | −1.2 |
| on any shift | ×1.2 |

That comes to about 65 a day.

**Effects.**

| Food | Effect |
| --- | --- |
| < 30 | shift performance −0.15 |
| < 15 | health −1.5/h |
| 0 | health −4/h; faint check (5% per hour: 2 h lost where you stand) |

| Variety | Health regen | Malnutrition |
| --- | --- | --- |
| 1 | 0 | 15% per day onset |
| 2 | ×0.6 | — |
| ≥ 3 | ×1.0 | — |

**Tending.**

- Eat from your pockets or the cell shelf. The shelf has 6 slots. Yeast items keep 4 days and greens
  keep 2. Spoiled food carries a 25% gut-fever chance.
- Eat at stalls or the works canteen.
- Queue for the **dole bar** at the Provision Hall: free, one a day, 16–19. It is only for those earning
  under 45 cr per shift, or for the unemployed.

**Costs.** See the item table (§6.4). The cheapest adequate day costs about 6.5 cr.

### 5.4 Shelter (HUD: "Shelter")

**Meaning.** Your tenancy of cell 4417-K: a 1.8 × 2.4 m bunk cell with a lock, a shelf, a vent register,
an address the Exchange accepts, and sleep quality 1.0.

**Meter (derived).**

- While `housing.status === 'housed'`:
  `shelter = clamp((paidUntilH − t) / 144 × 100, 0, 100)`, with a floor of 15 while still housed.
  It falls steadily toward the due time and shows rent security.
- `arrears`: 12.
- `notice`: 6.
- `lockedOut` or `evicted`: 0.

**Housing state machine** (`sim/housing.js`). Rent of 66 cr covers one sixday and is due **Restday 12:00**.

| Status | When |
| --- | --- |
| `housed` | rent is paid past the due time |
| `arrears` | from the due time, unpaid; a 6 cr late fee is added at once (once per lapse, `lateFeeCharged`); grace runs until the next Duoday 20:00 |
| `notice` | from Duoday 20:00: a Notice of Removal is posted on the door and Hollis Vane comes by |
| `lockedOut` | from Quartday 08:00: the door is sealed; belongings on the shelf and spare outfits go to the steward's hold |
| `evicted` | after one more full sixday unpaid: the hold contents are sold to cover debt |

Paying the arrears, plus the fee, plus 15 cr hold release returns you to `housed` (from `lockedOut`).
After `evicted`, re-renting needs a 60 cr deposit plus a sixday's rent.

**Effects of low shelter.** Without a cell you sleep in the **sleep hall** on Tallow Row (3 cr, quality
0.7, 10% chance per night of losing one carried item stack) or **rough on a bench** (free, quality 0.45,
a 30% chance of a 5 cr warden fine, and a 20% chance of losing an item). You have no shelf. With no
address, the Exchange offers only day labour. Shelter < 30 gives sleep quality ×0.9 even at home (the
worry).

**Tending.**

- `rent:pay` and `rent:prepay` (up to 2 sixdays ahead) at the steward's office or the cell terminal.
  Arrears can be paid only at the steward's office.
- `rent:grace` (steward's office): once per sixday, if Hollis's regard is ≥ 60, extends the current due
  time by 24 h (`graceForH`; `paidUntilH` is unchanged). It can be asked within 48 h of the due time, or
  in `arrears` or `notice`, but not once the extended time (`paidUntilH` + 24 h) has already passed
  ("Hollis wants the arrears, not promises"), and only once per due time. Granted in arrears or under
  notice, it returns you to `housed` until the new due time. A late fee already charged stays owing and
  is collected with the next `rent:pay` (the menu shows "with the 6 cr late fee"); moving to Lantern Close
  keeps it owing too.
- `hold:reclaim`.
- `home:lantern` (§9).

**Costs.** Bunk cell 60 + 6 levy = 66 per sixday. Late fee 6. Hold release 15. Sleep hall 3 per night.
Lantern Close 100 per sixday (levy included) plus a 120 deposit.

### 5.5 Sleep (HUD: "Rest")

**Meaning.** Fatigue, against an artificial day. Time is the scarce resource, and bedtime is how you pay
for an evening errand.

**Meter.**

| Condition | Change per hour |
| --- | --- |
| awake | −4 |
| on shift | ×1.25 |
| hurrying | ×1.3 |
| air < 40 | ×1.25 |
| asleep | `+11 × quality` |

Sleep quality multiplies these factors together:

- place: cell 1.0, Lantern Close 1.1, sleep hall 0.7, bench 0.45
- air < 40: ×0.8
- Grey Cough: ×0.85
- shelter < 30: ×0.9
- noise event: ×0.8
- sleeping during `daybright` without a blackout shade: ×0.85

**Effects.**

| Sleep | Effect |
| --- | --- |
| < 30 | walk −20%, camera sway, shift performance −0.15 |
| < 10 for 2 consecutive hours | **collapse from exhaustion**: forced 4 h sleep where you stand (quality 0.45), health −10, 30% theft chance, Exhaustion condition |

Sleeping through a shift's start counts as late, and sleeping through the whole shift counts as absence.

**Tending.**

- `sleep` (R): choose "until 05:30", "until a chosen hour", or "nap 2 h". You wake early if a shift is
  less than 45 minutes away and an alarm is set; the alarm is on by default and shown in the menu.
- `sit` on a bench: +3/h, no sleep.
- Turn down overtime.
- A **blackout shade** (4 cr, cell only) removes the daybright penalty.

**Costs.** Mostly time. Sleep hall 3 cr. Blackout shade 4.

### 5.6 Clothing (HUD: "Clothes")

**Meaning.** Trantor is climate-controlled, so clothes are about hygiene, wear, and how others read you.
Each garment instance is `{ uid, id, clean, wear, wetUntilH }`. Garment definitions carry a `norm`:
`'ostrevane'`, `'kessendine'` or `'work'` (work counts as Ostrevane-acceptable). You wear one, and your
pockets and shelf hold the others.

**Meter (derived).** For the worn garment:
`presentable = 0.6 × clean + 0.4 × wear`. Then:

- ×0.7 if the garment's norm does not suit the current place's `dressNorm`. Ostrevane and work garments
  are fine everywhere except `kessendine`, and a Kessendine suit is fine everywhere.
- −10 if masked in Kessendine.
- −10 with Skin Rash.
- capped at 15 if `wear === 0` (torn).

The HUD bar shows presentable in the current place.

**Decay.**

| | Clean | Wear |
| --- | --- | --- |
| off shift | −0.5/h | −0.1/h |
| vat shift | −20 | −4 |
| duct shift | −24 | −8 |
| clerk shift | −6 | −1 |
| day-labour shift | −14 | −3 |

**Thresholds.**

| Presentable | Effect |
| --- | --- |
| ≥ 70 | required for the clerk job (checked at every clock-in), the clerical exam, and the Annex interview |
| ≥ 55 | required to pass the Kessendine gate |
| ≥ 40 | required by the Overlook usher |
| < 40 | the vat foreman docks 10% of the shift's pay and −3 standing; stallkeepers add 10% to prices |
| < 20 for 24 h | 10% per day chance of Skin Rash; Pell refuses table service |

**Tending.**

| Action | Where | Time | Cost | Effect |
| --- | --- | --- | --- | --- |
| `wash:hall` | Tallow Row wash-hall | 45 min | 2 cr | worn garment clean → 100 |
| `wash:trough` | tap gallery trough | 40 min | 2 L of allotment + 1 soap use | chosen garment clean → 80, wet for 6 h (cannot be worn) |
| `mend:kit` | anywhere | 40 min | 1 kit use | wear +20, up to 85 |
| `favour:odile` | Odile | — | 1 cr | wear +30, up to 90 (regard ≥ 40) |
| `outfit:change` | cell hook, works locker, or anywhere private | 3 min | — | swap the worn garment |
| `laundry:drop` | Kessendine laundry drop (06–20 local) | instant | 5 cr | a spare (not worn, not torn) garment leaves your pockets for a ticket; at most 3 tickets |
| `laundry:collect` | Kessendine laundry drop | instant | — | once 6 h have passed (and the counter is open): back clean 100, dry, pressed (wear +5, up to 90) |
| `buy` | Rag Exchange or Kessendine outfitter | — | see item table | — |
| `sell:garment` | Rag Exchange (anything spare); Kessendine outfitter (spare collar suits only) | — | — | see §6.4 |

The laundry drop is a real drop-off, not a wait: the garment is taken out of `state.garments` into a ticket in
`state.inventory.laundry` and nothing happens to it while it is away (no soiling, no theft, no steward's hold).
Tickets never expire; the pockets panel lists them under "At the laundry". A ticket counts as ready only when the
6 h are up *and* the counter is open (`ticketCollectable` in `sim/clothing.js`): the drop-off line, the collect
rows, the pockets panel and the one-off thought all go by that, and every time they give is in Kessendine time
("Ready from 06:00 tomorrow, Kessendine time"). A garment's uid stays reserved while it is away.

### 5.7 Employment (HUD: "Work")

**Meaning.** With a job, the meter is your **standing** with the employer (`state.job.standing`). Without
one, it is your **registration** with the Imperial Occupation Registry (`state.job.registration`), which
treats an idle, unregistered resident as a vagrant. The HUD label switches between "Standing" and
"Registration".

**Employed.**

| Event | Standing |
| --- | --- |
| clock in within 10 minutes of shift start | +4 when the shift ends with performance ≥ 0.85, +1 at ≥ 0.6, −5 below 0.6 |
| late (10 min to 2 h after the start) | −15 |
| more than 2 h late | counts as absent; you cannot clock in |
| unexcused absence | −35 |
| absence with an infirmary sick chit | −10 |
| shift card outcomes | ± |

- **Performance** = 1 − 0.15 for each of these: water < 30, food < 30, sleep < 30, air < 40,
  health < 30, active illness. The minimum is 0.3.
- **Pay** = the job's wage, ×0.9 if performance < 0.6 *or* presentable < 40 (the two do not stack),
  minus garnishment (§6.5).
- **Standing ≥ 80**: the foreman offers overtime (a half shift, +18 cr, sleep −16, runs straight on
  from the shift) and an advance with no fee.
- **Promotion** (`data/jobs.js` `PROMOTIONS`, checked each Primday in `work.js`): standing ≥ 80 on 3
  Primdays running (`job.highStandingSixdays`, counted for any post) promotes a vat tender to **lead
  tender** (+6 cr per shift) and a clerk to **senior clerk** (+10 cr per shift: same desk, shift, soiling
  and dress line). Standing is kept, today's shift is still worked, and the count restarts. Everything
  meant for a vat tender asks `VAT_JOBS`/`isVatJob`, everything meant for a clerk `CLERK_JOBS`/`isClerkJob`
  (the pass, the Annex desk, the clerks' cards, the sister's letter, the Collar's steps, NPC lines).
- **Standing < 15**: a final warning card.
- **Standing 0** (from any source: lateness, absence, a card): dismissed, and registration starts at 60.
  Off shift this happens on the next sim step. On shift the shift is flagged `dismissAtEnd` and runs on:
  at its end it is paid as usual, standing stays at 0 (no performance gain), and the dismissal follows.

**Unemployed.** Registration starts at 60, loses 10 per day, and gains 40 per day you report to the
Exchange (`exchange:report`, once per day). At 0: a vagrancy notice, a 20 cr fine, loss of the dole, and
registration is reset to 30.

**Tending.**

- Turn up on time and fit for work.
- Handle the shift cards.
- `exchange:report`.
- `exchange:dayLabour`: a draw at 06:00 and at 13:00, with a 40% chance (60% if housed), for a 6 h shift
  paid 30 cr in cash.
- `exchange:postings` and `exchange:apply`.
- The clerical course and exam (§9).
- `work:letter`: a hiring letter from the foreman, which needs standing ≥ 60.

**Jobs** (`data/jobs.js`). Wages are net of the 10% Imperial head-tithe; the payslip shows both
figures.

| Job id | Place | Shift | Net per shift | Requires |
| --- | --- | --- | --- | --- |
| `vatTender` | vatWorks | Dawn 06:30–14:30, Primday–Quinday | 40 | start job |
| `leadTender` | vatWorks | Dawn | 46 | promotion |
| `ductCrew` | sump | Swing 14:30–22:30 | 56 | posting + duct coverall worn |
| `clerk` | kessendine (Annex) | 05:00–13:00 Ostrevane time | 70 | certificate, letter, presentable ≥ 70, interview |
| `seniorClerk` | kessendine (Annex) | as clerk | 80 | promotion; presentable ≥ 70 |
| `dayLabour` | exchange (porterage) | 07–13 or 14–20 | 30 cash | an Exchange draw |

### 5.8 Health

**Meaning.** Overall condition. It does not drain by itself: it is the account that every neglected need
eventually charges, plus a list of illnesses (`state.body.conditions`).

**Regeneration.** +0.4/h awake and +0.8/h asleep, when air, water, food and sleep are all ≥ 40 and there
is no active condition, multiplied by the variety factor. Damage from needs is listed in the sections
above.

**Conditions** (`sim/health.js`). Entries are `{ id, sinceH, untilH, treated }`.

| id | Onset | Effect | Duration untreated / treated |
| --- | --- | --- | --- |
| `greyCough` | air < 25: 3% per hour; air 25–40: 0.4% per hour; ×2 during the outbreak event | health −4/day, air −1/h, sleep quality ×0.85, coughing (crowds step away) | 4 days / 1 day after infirmary treatment; lung tonic −1 day |
| `gutFever` | per litre of grey water 12%; allotment water 2%; spoiled food 25%; 0 with purifier | health −8/day, water drain ×1.5 | 2 days / 1 day (rehydration salts or infirmary) |
| `exhaustion` | collapse from sleep | sleep drain ×1.3, sleep capped at 70 | 24 h |
| `malnutrition` | variety 1: 15% per day | no regeneration, sleep drain ×1.2 | until variety ≥ 3 has held for 48 h |
| `skinRash` | presentable < 20 for 24 h: 10% per day | health −2/day, presentable −10 | 3 days / 1 day (salve or infirmary) |

**Health thresholds.**

| Health | Effect |
| --- | --- |
| < 30 | walk −15%, shift performance −0.15 |
| < 15 | desaturated screen; Sister Amaryn calls you to the front of the infirmary queue |
| 0 | **collapse** (§9.3) |

**Tending.**

- **Tallow Row Infirmary**: free, 08–20 and closed Restday. Take a number; the queue is 1.5–4 h (×1.5
  during the "damp season" event). It treats any one condition (making it `treated`), gives health +10,
  and issues a **sick chit** if you missed or will miss today's shift. If Sister Amaryn's regard is
  ≥ 60, the queue is halved.
- **Remedies** from the apothecary stall: rehydration salts 2, salve 4, lung tonic 6.
- **Sector Hospital** at Exchange Plaza: always open, 40 cr consult, about 30 minutes. It cures every
  condition and gives health +20.
- Keep the other needs ≥ 40 and eat a varied diet.

---

## 6. Economy

### 6.1 Money

Imperial credits (cr). Inside the sim, money is an **integer number of tenths** (`state.credits` counts
deci-credits), so there is no floating-point drift. `config.ECON` prices are written in cr (e.g. `1.5`),
and `economy.toTenths(cr) = Math.round(cr*10)`. The UI formats with `core/format.js` `cr(tenths)`, which
gives `"1.5 cr"`. Never store floats in credits.

**Starting state.** 34.0 cr. Rent paid until the first Restday (day 6) at 12:00, i.e. `paidUntilH = 132`.
No debt. Inventory:

- mask frame, with a cartridge holding 3 h
- 2 yeast cakes on the shelf (bought at t = −10 h)
- flask, 1 L capacity, holding 0.5 L
- 1 soap use
- garments: `workGreys` worn (clean 55, wear 60) and `plainTunic` on the shelf (clean 70, wear 45)

Needs at start: air 58, water 45, food 40, sleep 85, health 74. Standing 50.

### 6.2 Wages

See §5.7. Wages are paid **in cash at the end of each shift** (`shift` event, `money` event).
Day labour is cash too.

### 6.3 Fixed costs and fees

| Item | cr |
| --- | --- |
| Bunk cell rent + air levy | 60 + 6 per sixday |
| Late fee | 6 |
| Hold release | 15 |
| Re-rent deposit after eviction | 60 |
| Lantern Close | 100 per sixday + 120 deposit |
| Sleep hall | 3 per night |
| Bench warden fine | 5 |
| Vagrancy fine | 20 |
| Ring Line fare | 1 for 1–3 stops, 2 for 4–6 stops |
| Spire Spur + Overlook lift | 2 |
| Overlook ticket | 20 (free on the Emperor's Name-Day event) |
| Kessendine day permit | 8 (3 with a clerk's employee pass) |
| Upperside permit | 400, plus an Exchange sponsor stamp (needs to be employed with standing ≥ 70) |
| Clerical class | 10 each, ×3 |
| Clerical exam | 5 |
| Oxygen booth | 3 per 15 min |
| Hospital consult | 40 |
| Collapse bill | 60 (hospital debt) |

### 6.4 Items (`data/items.js`)

`id · name · price cr · kind · effects · tags · keepsDays`

| id | name | price | where | effect |
| --- | --- | --- | --- | --- |
| `yeastCake` | Yeast cake | 1.5 | Brannoch's, junction kiosk (2.0) | food +18; yeast; keeps 4 |
| `spicedLoaf` | Spiced loaf | 3 | Brannoch's | food +26; yeast; keeps 4 |
| `worksSlop` | Works slop | 2 | works canteen (eaten on the spot) | food +24; yeast |
| `noodleBowl` | Algae noodle bowl | 4 | Pell's (on the spot, 20 min) | food +32, sleep +3; algae |
| `proteinSkewer` | Cultured protein skewer | 7 | Pell's | food +30; protein; keeps 1 |
| `greensPouch` | Greens pouch | 5 (3 at the terraces) | apothecary stall, growers' market | food +14, health +3; greens; keeps 2 |
| `algaePaste` | Algae paste tube | 2.5 | junction kiosk, terraces | food +20; algae; keeps 8 |
| `steamedDumplings` | Steamed dumplings | 6 | Kessendine steam counter (on the spot, 15 min) | food +34; protein |
| `cressRoll` | Cress roll | 5.5 | Kessendine steam counter | food +16, health +3; greens; keeps 2 |
| `doleBar` | Dole bar | 0 | Provision Hall | food +22; protein; keeps 2 |
| `sealedWater` | Sealed water 0.5 L | 1.5 | stalls, kiosks | water +15 (safe), carried |
| `purifier` | Purifier strip | 1 | apothecary | next 4 L drawn are safe |
| `flask2` | 2-litre flask | 5 | apothecary | flask capacity → 2 L |
| `maskFrame` | Filter mask | 6 | apothecary | enables the mask |
| `cartridge` | Mask cartridge | 3 | apothecary, kiosks | +16 mask hours (fitted, 1 min) |
| `soap` | Soap cake | 1 | apothecary | +4 trough-wash uses |
| `mendKit` | Mending kit | 4 | Rag Exchange | 5 uses |
| `blackoutShade` | Blackout shade | 4 | Rag Exchange | installs in the cell |
| `salts` | Rehydration salts | 2 | apothecary | treats gutFever |
| `salve` | Salve | 4 | apothecary | treats skinRash |
| `lungTonic` | Lung tonic | 6 | apothecary | greyCough −1 day |
| `usedTunic` | Used tunic (garment, norm ostrevane) | 7 | Rag Exchange | wear 50, clean 60 |
| `plainTunic` | Plain tunic (ostrevane) | — | start | — |
| `workGreys` | Work greys (work) | 14 | Rag Exchange | wear 100 |
| `ductCoverall` | Duct coverall (work) | 12 | Rag Exchange | required on the duct crew |
| `collarSuit` | Kessendine collar suit (kessendine) | 58 | Kessendine outfitter | wear 100 |

Garments can be sold at the Rag Exchange for `floor(price × wear/100 × 0.3)`. The Kessendine outfitter
(`ECON.garmentBuyers.outfitter`) buys back spare collar suits only, from wear 40 up, for
`floor(price × 0.5 × wear/100 × (0.5 + 0.5 × clean/100))`: 29 cr for a new one, never more than its new price.
At clean 20 it pays the same as the Row; above 20 it pays more (after rounding down, at least as much), below 20 less.

**Price modifiers.** `world.mods.price[tag]` is a multiplier, e.g. a yeast blight gives
`{ yeast: 1.33 }`. Presentable < 40 gives ×1.1 at stalls. `economy.price(state, itemId, vendorId)` is
the only way to read a price.

### 6.5 Debt (`state.debts`)

- **Sallow Fen, the lender** (Tallow Row): `lender:borrow` gives 30 now and records 36 owed, due in
  6 days. Fen's book keeps each loan on its own line (`lender.loans[] = { amount, dueH }`), so a second
  loan has its own six days. A line unpaid on its due date rolls over at +20% and is due again in 6 days;
  lines not yet due are untouched. Repayments clear the earliest-due line first. `lender.amount` is the
  total and `lender.dueH` the earliest due line (what the ledger and UI show). At most 90 can be outstanding.
- **Hospital debt**: no interest. Pay it at the hospital desk, or have 25% of each wage garnished
  automatically while any is owed.
- **Foreman's advance**: 20 cr now, deducted from the next shift's pay, plus a 2 cr fee (waived at
  standing ≥ 80). Once per sixday.
- **Brannoch's slate**: up to 5 cr of cakes on credit if regard ≥ 60, settled automatically from the
  next wage.

### 6.6 Balance targets

These are asserted by the bot tests in §12.

**Careful vat tender, per sixday:**

| Line | cr |
| --- | --- |
| Income | 5 × 40 = 200 |
| Rent | −66 |
| Food | −39 (dole most days) |
| Fares | −10 |
| Cartridges | −9 |
| Laundry | −4 |
| Purifier | −2 |
| Remedies and gifts | about −8 |
| **Margin** | **about +60** |

**Living well** (noodles, greens, no dole, oxygen booth) gives about +25. One illness costs about 40 in
pay plus remedies. A collapse costs 60 of debt and 12 hours.

**The clerk upgrade.** Course 30 + exam 5 + suit 58 + permits and fares about 20 = about 113 up front,
reachable by sixday 3. As a clerk: 350 in, minus fares 20, permits 15, daily laundry 10 and the lost dole
(about 25), so the margin is about +190. Lantern Close needs 220 up front.

---

## 7. Places

### 7.1 Representation

The world is a **graph of discrete places** (`data/places.js`). Exactly one place is built at a time by
`world/placeManager.js`, which disposes the previous one. Each place is a small walkable area wrapped in
large, cheap, unwalkable "vista" geometry that suggests the continuation. Moving through an exit either
fades (walk) or plays a ride scene (express or lift), while the exit's minutes pass. Locked exits are
first-class: they have an anchor, a prompt and a reason string, so the unreachable is both visible and
explained.

Units are metres. Each builder defines its own local frame, with the floor at y = 0 and the main axis
along −z. Builders place an **anchor for every `entries`, `exits` and `hotspots` id** in the PlaceDef.
If one is missing, `placeManager` logs a warning and creates a fallback anchor near the origin.

### 7.2 Required places

**Reachable area.** All places are in Ostrevane except Kessendine. The total span is about 22 km on a
planet roughly 64,000 km around. Each place below lists its id, name, builder, dimensions, AQ, hotspots
(id and actions), exits, and what is visible but unreachable.

#### 1. `cell`: Cell 4417-K, Hive 12, Level −62

- **Builder** `cell`. Interior 1.8 × 2.4 × 2.3 m. AQ 60 (40 if the levy is unpaid). The camera is fixed
  in the high back corner over the terminal, looking toward the door, with a 92° lens (§3); the door's
  status light is repeated by the terminal so it stays in view. Observe cranes to the corner over the
  door and looks back in.
- **Hotspots:**
  - `bunk` → `sleep`
  - `shelf` → `shelf:open` (Tab pockets with the shelf column), `eat`
  - `hook` → `outfit:change`, `mend:kit`
  - `terminal` → `terminal:bills`, `rent:pay`, `rent:prepay`, `read:news`, `study` (once you have
    started the course)
  - `vent` → `observe:vent` (a status line, e.g. "Levy paid. Register at 60%.")
- **Exits:** `door` → `hive`, entry `fromCell`, walk 0.5 min.
- **Props:** the vent grille rattles; the door panel has a status light (green when housed, amber in
  arrears, red under notice); a picture card on the wall.
- **Scale:** the neighbours' muffled noise through the walls; the drone is pitched for depth.

#### 2. `hive`: Hive 12 Well, gallery ring at −62

- **Builder** `well`. A cylindrical light well 30 m across, with a 4 m gallery ring at every level from
  −20 to −140 (4 m pitch, so 120 rings and 480 m deep). The walkable area is half of the −62 ring
  (an arc of about 50 m), plus a 12 m stub corridor of cell doors where `4417-K` is the player's door,
  plus the mouth to Tallow Row. AQ 52.
- **Hotspots:**
  - `stewardOffice` → `rent:pay`, `rent:prepay`, `rent:grace`, `hold:reclaim`, `home:lantern`, `talk`
    (Hollis Vane)
  - `residentsBoard` → `read:board`
  - `railing` → `coin:drop` (0.1 cr; the coin rings for 6 s and never lands), `observe`
  - `odileDoor` → `talk` (Odile)
  - `liftPanel` → `lift:panel` (shows 120 buttons, almost all greyed)
- **Exits:**
  - `toCell` → `cell` (walk 0.5)
  - `toRow` → `tallowRow`, entry `fromHive` (walk 2)
  - `liftLantern` → `lanternGallery` (lift 4; requires `home:lanternClose`; otherwise locked with
    "Residence grade B. Levels −53 to −40.")
- **Visible but unreachable:** 119 other rings; the hazy disc of light at the top (−20 is the "skylight
  panel"); darkness and welding sparks below; lift discs gliding in three central gravitic columns.
- **Sign:** "HIVE 12 · 38,416 RESIDENTS · AIR GRADE C".

#### 3. `tallowRow`: Tallow Row, Level −62

- **Builder** `corridor` (palette `ostrevane`). The cross-section is 24 m wide and 22 m tall, with three
  tiers of shopfronts and doors on each side. The module is 8 m long. The walkable strip is 240 m long
  on the floor only, signed "TALLOW ROW 14,200 m" through "14,440 m". A **slidewalk** 3 m wide runs down
  the centre: stepping on it moves the player at 2.5× walk speed toward the far end, plus their own
  input. AQ 48 (42 at rush).
- **Hotspots** (from west to east):
  - `tapGallery` → `drink:tap`, `fill:flask`, `wash:trough`, `use:purifier`
  - `greyTap` (the Lowdrain alcove) → `drink:grey`, `fill:flask`
  - `brannoch` → `buy` (yeastCake, spicedLoaf), `talk`
  - `pell` → `buy` (noodleBowl, proteinSkewer), `talk`, `dice` (Restday only)
  - `ragExchange` → `buy` (usedTunic, workGreys, ductCoverall, mendKit, blackoutShade), `sell:garment`
  - `washHall` → `wash:hall`
  - `apothecary` → `buy` (maskFrame, cartridge, purifier, soap, salts, salve, lungTonic, greensPouch,
    sealedWater, flask2)
  - `airBar` → `oxygen:booth`
  - `provisionHall` → `dole:queue`
  - `sallowFen` → `lender:borrow`, `lender:repay`, `talk`
  - `sleepHall` → `sleep` (bed: hall)
  - `bench1` and `bench2` → `sit`, `sleep` (bed: bench)
  - `noticeBoard` → `read:board`, `read:news`
  - `corvelStool` → `talk` (Corvel)
- **Exits:**
  - `toHive` → `hive` (walk 2)
  - `toInfirmary` → `infirmary` (walk 1)
  - `toJunction` → `junction`, the ramp down two levels (walk 6)
  - `gateVent` (locked): "LEVEL −63 AND BELOW · VENTILATION WORKS · NO PUBLIC ACCESS"
  - `gateWest` (locked): "TALLOW ROW WEST · WARD 41 BOUNDARY · RESIDENTS' PASS REQUIRED"
- **Visible but unreachable:** the corridor continues 4 km in each direction (backdrop recession); the
  upper tiers with people on them; ceiling grilles with feet passing on the level above.

#### 4. `infirmary`: Tallow Row Infirmary

- **Builder** `hall` (variant `infirmary`). 20 × 14 m. AQ 70. Benches with a queue crowd, a
  `Now serving 4,882` board, three curtained bays.
- **Hotspots:**
  - `ticket` → `infirmary:queue`
  - `amaryn` → `talk`
  - `bay` (an anchor only, where the player is posed during treatment)
- **Exits:** `toRow` → `tallowRow`.
- **Visible but unreachable:** a glass partition onto a second, larger, darker waiting hall
  ("Overflow · closed").

#### 5. `junction`: Cantle Junction, Ring Line, Level −60

- **Builder** `station`. A cavern 300 m long, 50 m wide and 30 m tall. The walkable platform is
  120 × 18 m. Expressway belts at 5, 15 and 40 km/h run alongside, with the enclosed express car on the
  inner track. Two other lines cross overhead on bridges, with cars passing every 20–40 s. AQ 45.
- **Hotspots:**
  - `board` → `read:board` (the 140-stop destination board: 5 lit, the rest grey with a fare or
    "PERMIT")
  - `kiosk` → `buy` (yeastCake 2.0, algaePaste, sealedWater, cartridge 3.5)
  - `bench` → `sit`
  - `freightLift` → (the exit `toSump`)
- **Exits** (all `express` except where noted):
  - `toRow` (walk 6)
  - `rideExchange` → `exchange` (stop 2, 1 cr, 10 min)
  - `rideWorks` → `vatWorks` (stop 3, 1 cr, 16 min)
  - `rideTerraces` → `terraces` (stop 4, 2 cr, 22 min)
  - `rideKessendine` → `kessGate` (stop 6, 2 cr, 34 min; the ride passes the Great Hollow window)
  - `toSump` → `sump` (freight lift 8 min; requires `job:ductCrew`, otherwise "DUCT CREW PASSES ONLY")
  - Board-only locked destinations, e.g. "Orme Deep · 6.1 cr", "Caddamore · TRANSIT PERMIT",
    "The Palatine Reach · AUTHORISED PERSONS ONLY"
- **Visible but unreachable:** the crossing lines; tunnel mouths into darkness; the line map.

#### 6. `vatWorks`: Culture Works No. 3, Marrow Reach

- **Builder** `works`. The hall is implied to be 600 m long. The walkable section is 80 × 30 m, with
  4 m vats in rows that recede in instanced thousands under steam and sodium light, plus catwalks.
  AQ 38, heat 1.25.
- **Hotspots:**
  - `timeClock` → `work:clockIn`, `work:overtime`
  - `foreman` → `talk` (Gadd Ourey), `work:advance`, `work:letter`
  - `worksTap` → `drink:tap`, `fill:flask`
  - `canteen` → `buy` (worksSlop)
  - `lockers` → `outfit:change`
  - `tobin` → `talk`
  - `vatStation` (the player is posed here while on shift)
- **Exits:** `rideHome` → `junction` (express, 1 cr, 16 min).
- **Visible but unreachable:** the hall receding past the fog; a window into Works No. 4 and No. 5 (two
  hazier copies of the hall).

#### 7. `exchange`: Exchange Plaza (Ring Line stop 2)

- **Builder** `plaza`. A plaza 90 × 60 m in front of the three-storey colonnade of the Ostrevane Sector
  Hall. AQ 62.
- **Hotspots:**
  - `laborExchange` → `exchange:report`, `exchange:postings`, `exchange:apply`, `exchange:dayLabour`,
    `exchange:register`, `class:attend`, `exam:sit`, `exchange:sponsor`
  - `examiner` → `talk` (Ruel Imbry)
  - `hospital` → `hospital:consult`, `hospital:payDebt`
  - `newsScreen` → `read:news`
  - `porterYard` (where day labour is posed)
  - `bench` → `sit`
- **Exits:**
  - `rideHome` → `junction` (1 cr, 10 min)
  - `spireLift` → `overlook` (lift: 2 cr spur, 30 min, and an Overlook ticket of 20 cr is charged at the
    gate; requires presentable ≥ 40 and hours 09–17)
  - `hallDoors` (locked): "SECTOR HALL · OFFICIALS AND SUMMONED PETITIONERS"
- **Visible but unreachable:** the Sector Hall's interior through its doors; a sky-bridge above with
  gravitic taxis.

#### 8. `terraces`: Greenlit Terraces (stop 4)

- **Builder** `terraces`. A 60 × 40 m terrace overlooking tiers of hydroponic racks under magenta grow
  light, receding down and away for 2 km. AQ 80.
- **Hotspots:**
  - `growers` → `buy` (greensPouch at 3, algaePaste)
  - `waterSeller` → `buy` (sealedWater 1.2)
  - `breathingBench` → `sit` (air recovers here at AQ 80)
  - `hessa` → `talk` (Hessa Lunn, a grower)
- **Exits:** `rideHome` → `junction` (2 cr, 22 min).

#### 9. `sump`: Sump Deck −104

- **Builder** `sump`. A 150 m catwalk along a heat-sink duct trench, with ducts 8 m across, red work
  lights and shimmer. AQ 28, heat 1.8.
- **Hotspots:**
  - `crewClock` → `work:clockIn`
  - `coolTap` → `drink:tap`
  - `dask` → `talk` (Crew Chief Orrin Dask)
- **Exits:** `freightUp` → `junction` (freight 8 min).
- **Visible but unreachable:** the trench dropping out of sight into an orange glow.

#### 10. `kessGate`: Kessendine Gate (stop 6)

- **Builder** `hall` (variant `checkpoint`). 40 × 20 m. Kessendine is on its own light schedule
  (+3 h). AQ 60.
- **Hotspots:**
  - `permitBooth` → `permit:kessendine`
  - `inspector` → `talk`
  - `mirror` → `observe` (shows your presentable score against the norm)
- **Exits:**
  - `toConcourse` → `kessendine` (walk 2; requires a valid permit for the day and presentable ≥ 55 in
    the Kessendine norm, otherwise the inspector names the reason)
  - `rideHome` → `junction` (2 cr, 34 min)

#### 11. `kessendine`: Kessendine Concourse and Records Annex

- **Builder** `corridor` (palette `kessendine`: polished pale panels, ink-blue banners, brighter and
  cooler light, plant boxes), plus an annex wing. The walkable concourse is 150 × 30 m. AQ 72.
- **Hotspots:**
  - `annexDesk` → `annex:apply`, `work:clockIn` (clerk)
  - `outfitter` → `buy` (collarSuit), `sell:garment` (spare collar suits; §6.4)
  - `teaKiosk` → `buy` (spicedLoaf 4.5, sealedWater 2)
  - `laundryDrop` (06–20) → `laundry:drop`, `laundry:collect` (§5.6): a counter with garments in paper on a
    rail, a press and an attendant; right side, between the outfitter and the tea kiosk. Its attendant (like the
    steam counter's) is merged into the stall's hours-keyed glow, so goes dark with the stall
  - `steamCounter` (07–20) → `buy` (steamedDumplings 6, eaten at the counter; cressRoll 5.5): stools,
    steamer baskets and steam (whiter and lower than Pell's, so it shows against the pale stall; none when shut),
    an attendant; left side, past the annex glass
  - `bench` → `sit`
  - `carrels` (where the clerk shift is posed)
- **Exits:**
  - `toGate` → `kessGate`
  - `interior` (locked): "KESSENDINE INTERIOR · RESIDENTS ONLY"
- **Visible but unreachable:** the records cascade (hundreds of storage stacks); the residents'
  promenade beyond glass.

#### 12. `overlook`: Sennet Spire Overlook, Level −3

- **Builder** `overlook`. A 200 m curved gallery with a 30 m window under a transparent dome panel.
  This is the only place (with Upperside) under real sky. Light schedule `sky`. AQ 88.
- **Hotspots:**
  - `telescope` → `telescope` (0.5 cr; a zoomed view of a named far landmark)
  - `plaque` → `read:plaque`
  - `bench` → `sit` (the Calm flag: the next sleep gets quality ×1.1)
  - `usher` → `talk`
  - `hatch` → `upperside:enter` (requires an Upperside permit)
- **Exits:** `liftDown` → `exchange` (lift, 30 min).
- **Visible but unreachable:** the dome-scape to the horizon, with heat towers, distant spires,
  airship lights, and the glint of the Palatine Reach ("3,140 km").

### 7.3 Optional places (build last, cut first, in this order)

13. **`upperside`**: about 200 × 200 m of the dome's outer skin, with wind, rain or snow, curvature, and
    a 2-hour time limit. Builder `upperside`. Entered only through the hatch. When the time is up you
    are escorted back to `overlook`. If it is cut, the hatch shows a card describing the experience
    instead.
14. **`lanternGallery`** and **`lanternCell`**: Lantern Close at Level −53. Built by `well` and `cell`
    with `params.variant = 'lantern'`: a cleaner palette, a larger cell (2.4 × 3.0 m) with its own
    metered tap (`drink:meter`, 0.4 cr/L). They become the home places once `home:lantern` is done. If
    cut, the arc changes the cell palette and stats in place.

### 7.4 Scale techniques (who builds them)

1. **Recessions** (`world/backdrop.js recession()`, used by `corridor`, `works` and `station`). Past the
   walkable segment, the same facade module repeats out to 4 km as three instanced tiers:
   - up to 600 m: a simplified module
   - 600 m to 4 km: box shells with an emissive window-atlas texture
   - the ceiling light strip as emissive instanced quads that converge into one hot line
   FogExp2 is tuned to about 90% at 1.8 km, and a vanishing-point glow card sits at the end.
   About 6 draw calls in total.
2. **Shaft rings** (`backdrop.shaftRings()`, used by `well`). One merged ring geometry instanced 120
   times. Window lights are one InstancedMesh of up to 20,000 quads, each with an `aWake` attribute
   compared in the shader against a `uWake` uniform driven by the hour, so whole levels blink on and off
   at no CPU cost. Fog is darker below and lighter above: use a vertex-colour depth tint baked into the
   rings, *not* a fog shader patch.
3. **Gravitic columns** in the well: additive translucent cylinders with instanced lift discs moving
   along them.
4. **Far crowds** (`crowd.js FarCrowd`): up to 4,000 THREE.Points moved entirely in the shader along
   `view.farLanes`.
5. **The expressway ride** (`world/ride.js`): a conveyor pool of 40 tunnel segments recycled at
   60 m/s; a cross-corridor flashes past every 3–5 s with its own palette; station signs show stops you
   cannot get off at; an opposing car passes with a Doppler whoosh; an odometer runs. On the Kessendine
   route the **Great Hollow** window opens for 6 s: a 3 km atrium made of layered impostor planes of
   lights.
6. **The dome field at the Overlook**: about 6,000 instanced low-poly domes in 5 sizes on a ground that
   curves away (vertex y dropped by d²/2R with an exaggerated R of 900 km), a horizon haze band, and a
   sky dome with clouds and weather. Use a far plane of 80,000 and `logarithmicDepthBuffer` *only* in
   this place: rebuild the renderer setting via `placeManager` if needed, or keep log depth on globally
   if it profiles fine. Agent's choice; document it.
7. **Numbers.** The census strip on the HUD, the Observe card, signs with distances you will never walk
   ("NINTH CROSSWAY 2.1 KM →", "PALATINE REACH 3,140 KM"), the end-of-day line ("You passed about
   3,940 people today. You spoke to 4."), and Exchange boards with applicant counts ("Clerk, Kessendine
   Annex · 1 post · 2,906 applicants").
8. **The map ladder** (`ui/map.js`, canvas 2D, 5 levels; data from `data/sectors.js`):
   - **L0 Here**: a plan of the current place.
   - **L1 Your rounds**: the place graph with travel minutes; visited places lit, locked exits dashed.
   - **L2 Ostrevane**: about 60 km across, with the Ring Line and its 140 stops; your 6 stops are dots;
     an inset cross-section shows 140 levels with yours as a thin band.
   - **L3 Trantor**: an orthographic globe of about 800 seeded Voronoi sectors, with Ostrevane a sliver.
   - **L4 The Empire**: a spiral of faint points labelled "25,000,000 worlds".
   Each level has a footer ratio, e.g. "Your rounds: about 3 km². Trantor's roofed surface:
   194,000,000 km². 0.0000015%."
9. **Sound of the machine** (§10).

---

## 8. People and life

### 8.1 Crowds (`world/crowd.js`)

- **NearCrowd**: one InstancedMesh of a roughly 120-triangle person, with 8 colour variants via
  `instanceColor` from the place palette. Leg and arm swing happen in the vertex shader from `aPhase`
  and `uTime`. CPU work is just advancing each agent along its lane. At most `CROWD.maxNear = 500`.
  Lane kinds:
  - `flow`: bidirectional; agents respawn at the lane ends so they come from and leave into the
    recession.
  - `queue`: slots that shuffle forward; the player's queue skip shows the player in a slot.
  - `loiter`: idle or seated figures.
- **Count** = `place.crowd.peak × curve(hour) × event multiplier`, capped by the quality setting.
- Agents within 1.2 m of the player push sideways; the player is slowed ×0.7 in dense lanes. If the
  player is coughing or presentable < 20, agents keep 1.5 m away: a quiet indignity.
- **FarCrowd** (see §7.4).
- **Ambient vignettes**: 6–10 per place, from loiter anchors with short barks in the message log
  ("A vendor calls the price of cakes."). They are text-only, with no extra animation beyond posing. A line about
  one stall (`STALL_BARKS` in `world/crowd.js`, by hotspot id) is said at that stall and only while it is open.

### 8.2 Named people (`data/npcs.js` + `sim/npcs.js`)

Each named person has a `regard` from 0 to 100, stored in `state.npcs[id]`, and starts at 20 unless
noted. `talk` gives +3 once per day per person. Favours and gifts move regard more. Thresholds unlock
help at 40 and 60. Each person has a schedule: `[{days:[0..5]|'all', from, to, placeId, spot}]`.
`npcsAt(placeId, t)` returns who is present. Talking opens a menu with one state-aware line plus 1–3
options. There are no dialogue trees.

| id | Who | Where / when | What they offer |
| --- | --- | --- | --- |
| `odile` | Odile Marsk, widowed neighbour | hive, odileDoor, 17–21 | 40: mends for 1 cr (`favour:odile`). Asks to borrow 2 cr about once a sixday and repays 70% of the time. |
| `brannoch` | Brannoch Tey, cake seller | tallowRow, 05–20 | 60: slate up to 5 cr. Warns you of price rises a day early. |
| `pell` | Pell Avory, noodle counter | tallowRow, 11–23 | The gossip hub; at 40, job tips (reveals the next posting). Runs the Restday dice game. |
| `hollis` | Steward Hollis Vane | hive, stewardOffice, 08–20 | Rent. At 60: `rent:grace` once per sixday. Polishes the population sign on Restday mornings (help him for +10). |
| `gadd` | Foreman Gadd Ourey | vatWorks, 06–15 weekdays | Overtime, advance, hiring letter, transfer to Swing. |
| `tobin` | Tobin Rusk, co-worker | vatWorks on shift; tallowRow 18–21 | Tells you about the duct crew and clerk openings. At 40 covers one late arrival per sixday. |
| `amaryn` | Sister Amaryn Coll | infirmary, 08–20 | At 60 halves your queue. Talks about the Overlook. |
| `corvel` | Old Corvel Anst, retired heat-sink stoker | tallowRow, corvelStool, 07–12 and 17–21 | Lonely; his stories are slyly true and add to the journal. Sitting with him (20 min) gives +8. At 50 he fixes your vent register: cell AQ +6 permanently. Late arc: he falls ill (event). |
| `fen` | Sallow Fen, lender | tallowRow, 10–22 | Loans. |
| `imbry` | Ruel Imbry, clerk-examiner | exchange, 06–18 | Class and exam remarks; arriving 06–07 gives +10% on applications. |
| `wick` | Wick, an 11-year-old message runner | tallowRow, 15–20 | Sells tomorrow's rumour for 0.5 cr: the next event or posting. |
| `dask` | Crew Chief Orrin Dask | sump, 14–23 | Duct crew boss. |
| `hessa` | Hessa Lunn, grower | terraces, 07–19 | Cheap greens. At 40 gives one free pouch per visit. |

Named NPCs are drawn by `npcActors.js` with a distinct palette and a nameplate when you are near them.

### 8.3 Cards (shift cards, queue offers, moments)

All cards share one data format (`data/cards.js`) and are applied by `sim/cards.js`:

```js
{ id: 'stickyValve', pool: 'shift' | 'queue' | 'moment' | 'npc', weight: 1, kind?: 'kind'|'unkind'|'plain',
  when: { places?: [...], jobs?: [...], minDay?: n, needBelow?: { air: 40 }, flags?: {...}, hours?: [a,b],
          home?: 'cell'|'lanternCell', masked?: true, items?: ['yeastCake'], shiftPhase?: 'mid'|'late', … },
  once?: true, cooldownDays?: n,
  title: 'A valve sticks', text: '…',
  choices: [
    { label: 'Free it yourself', effects: { standing: +3, chance: { p: 0.15, effects: { condition: 'injury'... } } } },
    { label: 'Call the foreman', effects: {} },
  ] }
```

The full `when` list is in the header of `data/cards.js` and is checked by `cards.eligible`. Besides the
keys above it has `maxDay`, `needAbove`, `notFlags`, `weekdays`, `regard`, `regardBelow`, `housed`,
`homeless`, `hotspots`, `actions`, `condition`, `credits` and `coughing`. The newer conditions keep a
card's text true to the moment:

- `home`: you live there, i.e. `housing.home` matches and the status is `housed`, `arrears` or `notice`
  (e.g. noise through the wall only for hive-cell tenants).
- `masked`: you own a mask and it is on.
- `items`: you carry at least one of the listed items.
- `shiftPhase`: `'mid'` for the half-shift card, `'late'` for the 75% one. `work.stepWork` passes
  `ctx.shiftPhase` when it deals a shift card, so end-of-shift cards only come late in the shift.

**Repeats.** `state.world.cardsSeen[cardId]` records the game day a card was last dealt. A `once` card is
never dealt again. Otherwise a card waits a cooldown before coming round again: its own `cooldownDays`
if set, else the pool default (moment 4 days, queue 2, shift 2, npc 0). If no card fits a non-moment pool
(a shift always has its card), the pool's default cooldown is lifted and the fitting card seen longest
ago is picked; `once` cards and cards inside their own `cooldownDays` never come back this way.

**Generated ids.** `cardDef(id)` also builds cards whose id carries their data: `goal:<arcId>`,
`story:<storyId>:<firstName>` (Corvel), `sixday:…` (the Restday summary) and
`hollisSign:<births>:<arrivals>:<deaths>:<departures>`, the Restday population-sign card dealt by
`sim/npcs.js` with the sixday's own figures, which always come out level (births + arrivals = deaths +
departures), so the sign keeps saying 38,416.

**Effects vocabulary** (the only keys `cards.applyEffects` understands):

- `credits` (cr, may be negative)
- `needs: { air, water, food, sleep, health }` (deltas)
- `standing`
- `regard: { npcId: delta }`
- `minutes` (extra time)
- `item: { id, qty }`
- `condition` (onset id)
- `flag: { key: value }`
- `log` (text)
- `chance: { p, effects, else? }`

There is no `injury` condition. Use `needs.health` instead.

**Pools and frequency.**

- `shift`: one card per shift at its midpoint, plus a 35% chance of a second at 75%. Write at least 20,
  e.g.:
  - stay 40 minutes unpaid to dump a souring vat (+5 standing, −3 sleep)
  - chip in 2 cr for a co-worker's cremation (+regard tobin)
  - report a cracked filter (+3 standing, −6 air)
  - Tobin is late, cover for him
  - the foreman asks for a double shift
- `queue`: 25% chance per queue, at the midpoint, e.g. "A boy offers to sell you his place for 1 cr".
  Write 10.
- `moment`: 1–3 per day while in free roam in corridors. Each roll happens at most once per game hour,
  at 12% when no card is pending. Kindnesses and indignities in a 50/50 mix, at least 40 in total, e.g.:
  - someone holds the lift
  - a stranger at the tap lets you go first because you're coughing
  - a warden makes you show your Tally card in front of the whole slidewalk
  - a child gives you a drawing
  - the canteen runs out before your turn
  - your meter miscounts in your favour

A pending card (`state.pendingCard`) pauses the sim until it is chosen.

### 8.4 World events (`data/events.js`, `sim/events.js`)

Events are rolled at 00:00 each day. There are at most 2 active at once. Each event sets
`world.mods`, posts a news item a day ahead where noted, and writes a noticeboard line.

| id | Chance | Effect |
| --- | --- | --- |
| `waterCut` | 15% per sixday (rolled daily as 2.5%), announced a day ahead | allotment 3 L for 2 days |
| `ventMaintenance` | 20% per sixday | cell AQ −15 for 1 night (tonight) |
| `shiftCancelled` | 8% per sixday | vat contamination: tomorrow's shift unpaid; works closed |
| `rentReview` | 1 in 6 sixdays, announced a sixday ahead | rent +6 per sixday |
| `yeastShock` | 12% per sixday | yeast items ×1.33 for 6 days (with a far-off cause in the news) |
| `coughOutbreak` | 8% per sixday | greyCough onset ×2 for 3 days |
| `dampSeason` | 6% per sixday | infirmary queue ×1.5 for 4 days |
| `powerDip` | 10% per sixday | the current sector goes to `dim` for 2 h during the day; crowds slow |
| `census` | 1 in 8 sixdays | be at home 20:00–22:00 on the day or pay a 10 cr fine |
| `nameDay` | about once per 10 sixdays | double dole, free Overlook, banners |
| `jobOpening` | 30% per sixday | adds a posting (duct crew or Annex clerk) |
| `corvelIll` | once, after day 12 | Corvel's arc |

Theft in crowds: 3% per rush hour spent in flow lanes. You lose 10% of carried credits, unless Wick's
regard is ≥ 40 (he warns you).

### 8.5 News (`data/news.js`, `sim/news.js`)

Up to 4 items are generated each day and stored in `state.news`, a ring of 40. There are three tiers:

- **Imperial wire**: grand and remote ("The Chamber of Provisions confirms the 4,112th grain consignment
  from the Outer Arc this season"). It is deliberately irrelevant, though about 1 in 6 items explains a
  price modifier.
- **Sector bulletin**: air grades, allotment notices, rent reviews, clinic hours, line closures.
- **Row noticeboard**: small human notes ("Lost: grey child's scarf near the tap · Cell 3108").

Write at least 60 templates. Template slots draw from `data/sectors.js` (at least 120 original sector
names, e.g. Ostrevane, Kessendine, Marrow Reach, Sennet, Hask Bend, Varrowfield, Thale Commons,
Orlen Deep, Pashendry, Caddamore, Vesk Highways, Orme Deep, Gravenmark, Low Cantor, Anseline,
Tessaly Rise, Quorne, Brackwater, Ilmarren, Dunhollow, Sefton Arch, Ketterlin), offices (the Hydraulic
Board, the Provender Ministry, the Bureau of Ventilation, the Chamber of Provisions), and the Palatine
Reach for the Emperor's district.

---

## 9. Goals, arcs and failure

### 9.1 Things on my mind (`sim/goals.js`, shown in the journal)

**Opening hints, days 1–6.** These are shown as the first entries:

- "Water first: the tap gallery."
- "The mask cartridge is nearly done."
- "Clock in by 06:30."
- "66 cr by Restday noon."

**Ambitions.** Each has progress steps and a quiet card when achieved.

1. **Keep the Door**: pay rent on time 4 sixdays running (shows a streak counter).
2. **Clear the Books**: no debt at the end of a sixday.
3. **Breathe Easier**: own a mask and keep air ≥ 50 for 3 full days.
4. **The Collar**:
   - 3 classes (Duoday, Quartday or Restday, 18–20, 10 cr each, at the Exchange)
   - the exam (Restday 10:00 at the Exchange, 5 cr; needs presentable ≥ 70 and sleep ≥ 50; pass chance
     0.6 + 0.1 per `study` session at the cell terminal (1 h each), up to 0.9; you may retake after a
     sixday) → certificate
   - the collar suit (58)
   - a hiring letter (`work:letter`, standing ≥ 60)
   - `annex:apply` at the Annex desk (an interview: 70% plus 10% if Imbry's regard ≥ 40)
   - then you are hired as a clerk, and receive an employee pass (permits 3 cr)
   A careful player gets there around sixday 3–4.
5. **Up Nine Levels**: `home:lantern` at the steward's office (120 deposit + 100 first sixday). Home
   becomes Lantern Close.
6. **See the Sky**: visit the Overlook.
7. **Known on the Row**: regard ≥ 60 with three people.
8. **Weather a Fever**: recover from any condition without collapsing.
9. **Something Put By**: hold 300 cr.
10. **Upperside** (hidden until you hold 200 cr): the 400 permit plus the sponsor stamp, then the hatch.

Moving up brings new pressure: the clerk job checks presentable ≥ 70 every shift, you lose the dole, and
the commute starts early. Your sister's letter (a moment card) asks for 10 cr every 2–3 sixdays.

**Sixday card**, on Restday at 22:00: earnings, spending, nights at home, people passed, people spoken
to.

### 9.2 Soft failures (all recoverable)

- **Arrears → notice → locked out → evicted.** You fall back on the sleep hall or a bench, theft and bad
  sleep, and the Exchange offers only day labour.
- **Dismissal.** Registration, the Exchange, day labour.
- **Illness.** Lost shifts.
- **Debt spirals** with the lender (rollover +20%) and hospital garnishment.

### 9.3 Collapse and endings

**Collapse** happens when health reaches 0. You wake at the Sector Hospital (`exchange`, entry
`fromHospital`) 12 h later with health 30, a debt of 60 cr, all conditions treated, and standing −10
(or a missed shift, which applies the absence penalty). It is logged in `state.body.collapses` as a
list of times.

**Endings.** The game ends only in these cases, each telegraphed by escalating warnings in the ledger
and journal:

- **Taken by the register** (death): a collapse while hospital debt is already ≥ 150, *or* a third
  collapse within 12 days.
  Card: "Resident 4417-K, Tallow Row, Ostrevane: entered in the sector register. Trantor recorded
  some 51,000 deaths that hour." If Corvel's regard is ≥ 50, he writes your name on the hive's name
  board.
- **Outshipped**: 6 consecutive days that start (at 00:00) not housed *and* with total debt > 200.
  The Emigration Bureau indentures you to an outworld farm.

Each ending card offers **"Wake at the last dawn"** (load the dawn slot of this life, falling back to the
Continue slot) or **"Begin a new life"** (new seed, new name from `data/text.js`, same cell). There is no
win screen.

**Autosave** (the Continue slot `ecumenopolis.save.v1`): at dawn (the panels come up, `rising`), at each
wake from sleep or from the hospital, on each place change, after paying rent (or any return to
`housed`), after every successful action, every half game hour of free roam while nothing is busy, when
the tab is hidden or closed, and on Esc → Save now. A save is never written mid-journey (riding, behind
a walk exit's fade, or with a `travel` busy in progress): it waits for the arrival.

**The dawn slot** (`ecumenopolis.dawn.v1`) is a second copy written only at dawn and at a life's first
save (a new life's first save is its first dawn, replacing another life's). "Wake at the last dawn" loads
it, so an ending never wakes you an hour before itself.

---

## 10. Audio (`src/audio/audio.js`, all synthesised)

- **The machine bed**: brown noise through a lowpass, plus a 41/55 Hz hum. Its gain rises and its cutoff
  falls with depth and the place's `ambience.drone`. A slow 40 s "great breath" swell.
- **Vents**: filtered noise, louder when AQ is low.
- **Crowd murmur**: band-passed noise with formant-like modulation; gain = local density ×
  `ambience.crowd`.
- **Reverb**: a generated impulse response sized by `ambience.reverb` (seconds: cell 0.2, Row 2.5,
  well 6, junction 4, Overlook 3).
- **Cues** (`audio.cue(id)`): `chime` (PA chime, then unintelligible formant syllables), `clack` (relay
  clack at `rising`), `coin` (the coin bounces for 6 s), `meter` (tap meter clicks), `cough`, `buy`,
  `door`, `lift` (pitch-bends with speed), `express` (rising whine with Doppler passes), `alarm`,
  `cardIn`, `collapse`, `heartbeat` (health < 15).
- **Overlook and Upperside**: the bed drops to near-silence, plus wind (and rain on glass). The sudden
  quiet is the point.

API: `start()`, `setAmbience(ambience)`, `setCrowd(density)`, `cue(id)`, `update(dt)`, `toggleMute()`,
and `muted`. Audio subscribes to `game.bus` for `sim:*` and `place:entered`.

---

## 11. Architecture

### 11.1 File tree and owners

`S` = skeleton (built first, by one agent). P1–P8 are the parallel packages (§14).

```
index.html                     S   <canvas id="view"></canvas><div id="ui"></div>
package.json                   (exists; do not change deps)
vite.config.js                 S   port 5175 strict; test: { environment: 'node', include: ['test/**/*.test.js'] }
README.md                      P8  key table, code map, debug helpers (hearthward style)
src/
  main.js                      S   renderer, scene, camera, game object, frame loop, key bindings; frozen after S
  config.js                    S   every number in this doc, in sections TIME NEEDS ECON HOUSING JOBS HEALTH
                                   CROWD RENDER AUDIO CENSUS; P1/P2/P3 may tune values in their own sections
  core/
    events.js                  S   class Emitter { on(name, fn) → off(); off(name, fn); emit(name, payload) }
    rng.js                     S   rand(state) → [0,1) advancing state.rng (mulberry32); randInt(state,a,b);
                                   chance(state,p); pick(state, arr); weighted(state, [{weight,…}]); seedFrom(string)
    math.js                    S   clamp, lerp, smoothstep, angleDelta, hash2
    format.js                  S   cr(tenths) → "1.5 cr"; clock(t) → "14:20"; dateLine(t) → "Sixday 31 · Triday";
                                   dur(minutes) → "1h 20m"; big(n) → "41,206,113,904"
  sim/                         PURE
    state.js                   S   SCHEMA_VERSION=1; createState({seed, name}) → State; migrate(data) → State|null
    index.js                   S   the facade (11.3); re-exports; frozen signatures
    clock.js                   P1  dayOf, hourOf, weekdayOf, sixdayOf, lightPhase(hour), localHour(t, schedule),
                                   shiftOf(hour), crowdDensity(hour), isOpen(hoursSpec, t, schedule, weekday),
                                   nextAt(t, hour, weekday?) → t
    needs.js                   P1  stepNeeds(state, hours, env) — air/water/food/sleep/health; recomputes derived
    health.js                  P1  CONDITIONS; stepHealth(state, hours, env); onset(state, id); treat(state, id)
    simulate.js                P1  advance(state, hours, ctx) → SimEvent[]; substeps ≤ 0.1 h; runs busy completion,
                                   shift timing, housing, events, goals, collapse/ending checks
    routes.js                  P1  graphFrom(PLACES); route(state, fromId, toId) → {exits:[…], minutes, fare} | null
    economy.js                 P2  toTenths, canAfford, spend(state, cr, reason) → bool, earn(state, cr, reason),
                                   price(state, itemId, vendorId) → cr, ledger entries, debts (borrow/repay/garnish)
    inventory.js               P2  add, remove, count, garments (addGarment, worn(), wear(uid)), shelf (store/take,
                                   spoilage), flask, mask hours
    clothing.js                P2  presentable(state, normOrPlaceId) → 0..100; soil(state, kind); stepClothing(state, hours)
    housing.js                 P2  stepHousing(state); status(state); payRent(state); dueAtH(state); shelterValue(state)
    work.js                    P2  JOB lookups; scheduleFor(state, day); clockIn(state); stepWork(state, hours)
                                   (late/absent/end-of-shift pay); performance(state); standing; registration
    cards.js                   P3  offer(state, pool, ctx) → card|null; choose(state, choiceIndex) → Result;
                                   applyEffects(state, effects) → events
    events.js                  P3  rollDaily(state) → events; activeMods(state) → world.mods
    npcs.js                    P3  npcsAt(placeId, t); talkOptions(state, npcId); regard changes
    news.js                    P3  dailyNews(state) → items
    census.js                  P3  planetPopulation(t), sectorPopulation(t), birthsToday(t), placeCensus(placeId)
    goals.js                   P3  evaluate(state) → events; ARCS; checkEnding(state) → endingId|null
    actions/
      registry.js              S   ACTIONS map, register(def), listActions(state, ctx), perform(state, id, ctx)
                                   (common checks: hours, cost, requires, busy)
      body.js                  P1  eat, drink:*, fill:flask, use:purifier, use:item, sleep, sit, wait, mask:toggle,
                                   observe, observe:vent, oxygen:booth
      health.js                P1  infirmary:queue, hospital:consult, hospital:payDebt
      travel.js                P1  travel, travel:habit, busy:abandon, lift:panel
      commerce.js              P2  buy, sell:garment, dole:queue, lender:borrow, lender:repay, shelf:open
      housing.js               P2  rent:pay, rent:prepay, rent:grace, hold:reclaim, home:lantern, terminal:bills
      clothing.js              P2  wash:hall, wash:trough, mend:kit, outfit:change, laundry:drop, laundry:collect
      work.js                  P2  work:clockIn, work:overtime, work:advance, work:letter, exchange:*, class:attend,
                                   study, exam:sit, annex:apply, permit:kessendine
      social.js                P3  talk, favour:*, dice, coin:drop, read:board, read:news, read:plaque, telescope,
                                   card:choose, upperside:enter
    policies.js                P2  bot policies for balance tests: frugal, careless, clerkPath
  data/                        PURE
    places.js                  S   PLACES (all ids, exits, entries, hotspots, action ids, aq, crowd, ambience,
                                   census); P3 owns text/tuning afterwards, P4–P6 may add params for own builders
    items.js                   S→P2  ITEMS, GARMENTS
    jobs.js                    P2  JOBS, POSTINGS
    cards.js                   P3  shift / queue / moment / npc cards
    npcs.js                    P3  NPCS (schedule, spots, lines)
    events.js                  P3  EVENT definitions
    news.js                    P3  templates
    sectors.js                 P3  sector names, ring-line stops (140), map seeds
    text.js                    P3  intro cards, observe notes, ending cards, sixday summary lines, name list
  world/                       three.js
    placeManager.js            S→P8  load(placeId, entryId) → PlaceView; current; dispose; fallback anchors
    kit/geometry.js            S→P4  box/prism/cylinder helpers; MergeBuilder (vertex colours → 1 mesh per material)
    kit/materials.js           S→P4  cached Lambert/Basic/emissive materials; PALETTES {ostrevane, kessendine, works,
                                   sump, terraces, lantern, overlook, clinic}
    kit/textures.js            S→P4  canvas textures: sign(text, opts), windowAtlas(), grime(), board(lines)
    kit/instancing.js          S→P4  class InstancedBatch(geometry, material, max) { set(i, x,y,z, ry, s, color); count; commit() }
    backdrop.js                P4  recession(params) → Group; shaftRings(params) → {group, update(hour)}; glowCard()
    lighting.js                P4  class Lighting { attach(view); apply(phaseInfo, aq, dt) } (hemi, fog, strip emissive)
    ride.js                    P6  class RideScene { play({from, to, exit, seconds, hollow}) → Promise; update(dt) }
    human.js                   P6  buildPerson(palette) → {root, animate(dt, pace, pose)}; crowdGeometry()
    crowd.js                   P6  class Crowd { setView(view, def); update(dt, t, density); occupyQueue(laneId, slot) }
    npcActors.js               P6  class NpcActors { setPlace(placeId, view); update(dt, t) }
    builders/index.js          S   BUILDERS = { stub, cell, well, corridor, hall, station, works, plaza, terraces,
                                   sump, overlook, upperside } (all map to stub until replaced)
    builders/stub.js           S   grey box room; every anchor in a row with labels; one flow lane
    builders/cell.js           P4
    builders/well.js           P4
    builders/corridor.js       P4
    builders/hall.js           P5
    builders/plaza.js          P5
    builders/works.js          P5
    builders/terraces.js       P5
    builders/sump.js           P5
    builders/overlook.js       P5
    builders/upperside.js      P5 (optional)
    builders/station.js        P6
  player/
    input.js                   S→P7  Input { onPress(code, fn); isHeld(code); moveVector(); onLook; onZoom; enabled }
    player.js                  S→P7  Player { position, heading, pose; update(dt); teleport(anchor); setPose(name, anchor) }
    cameraRig.js               S→P7  CameraRig { look, zoom, update(dt, target), setLimits, crane(vantage), orbit(on) }
    cameraCollider.js          P7  CameraCollider { sync(view), cast(from, to) → hit distance | null }: the view's
                                   solid triangles binned on an x/z grid for the spring arm (§3)
    interaction.js             P7  nearest anchor → prompt; E → menu from listActions; exits → driver.useExit
  systems/
    simDriver.js               S→P8  the sim↔game bridge (11.6)
    travel.js                  P6  useExit(exitId), habit(toPlaceId): fades, ride scenes, placeManager.load on arrive;
                                   resume(busy) for a save taken mid-trip
    save.js                    P8  Save { exists, dawnExists(sim), write({dawn}), load({dawn}), clear() }; DAWN_KEY
    debug.js                   P8  window.ecu
  ui/
    ui.js                      S→P7  HUD, prompt, log, toasts, fades, cards, menus, title, skip overlay
    panels.js                  P7  pockets, tally, ledger, journal, news
    map.js                     P7  5-level map
    style.css                  S→P7
  audio/audio.js               P8
test/
  purity.test.js S · places-graph.test.js S · originality.test.js S · save-roundtrip.test.js P8
  clock.test.js needs.test.js health.test.js simulate.test.js routes.test.js       P1
  economy.test.js housing.test.js work.test.js clothing.test.js actions.test.js    P2
  balance.test.js (uses policies.js)                                               P2
  cards.test.js events.test.js npcs.test.js goals.test.js census.test.js           P3
  review-fixes.test.js save-dawn.test.js walk-connectivity.test.js                 (integration; §12)
```

"S→Px" means the skeleton writes a working minimal version with the final signatures, and package Px
then owns and completes it without changing exported signatures. If a signature must change, add a new
export and keep the old one working.

### 11.2 State schema (`sim/state.js`; plain JSON; this is the save)

```js
{
  version: 1, seed, rng /* uint32 */, t /* game hours */, name: 'Teo Vey',
  location: { placeId: 'cell', entryId: 'start' },
  needs: { air, water, food, shelter, sleep, clothing, employment, health },   // 0..100
  credits /* tenths */, debts: { lender: { amount, dueH, loans: [{ amount, dueH }] } | null, hospital /* tenths */, advance /* tenths */, slate /* tenths */ },
  ledger: [{ t, delta /* tenths */, reason }],          // ring of 200
  water: { allotmentLeft, allotmentDay, purifiedLitres, flaskCap, flaskLitres },
  meals: [tag, …],                                      // last 8
  body: { conditions: [{ id, sinceH, untilH, treated }], lowSleepHours, lowClothesHours, collapses: [t, …], calmNight: false },
  inventory: { items: { [itemId]: qty }, mask: { owned, on, cartridgeHours }, soapUses, mendUses, shade: false,
               laundry: [{ uid, garment /* the instance, away */, droppedH, readyH, paidTenths, told }] /* clothing.js defaults: [] */ },
  shelf: [{ itemId, boughtAt }],                        // max 6
  garments: [{ uid, id, clean, wear, wetUntilH, where: 'worn'|'carried'|'shelf'|'hold' }],
  housing: { home: 'cell'|'lanternCell'|null, status, paidUntilH, rent /* cr per sixday */, lateFeeCharged, graceUsedSixday, graceForH, hold: [] },
  job: { id|null, standing, registration, shift: null | { startH, endH, clockedInH, cardsAt: [h], cardsDone, dismissAtEnd? }, sickChitDay,
         advanceSixday, highStandingSixdays, certificate: false, classes: 0, studies: 0, letter: false, pass: false,
         examFailedDay, reportedDay },
  permits: { kessendineDay, upperside: false, sponsor: false },
  busy: null | { actionId, ctx, startH, untilH, activity, label, then?, paidTenths? },
  pendingCard: null | { cardId, pool, ctx },
  world: { active: [{ id, untilH }], mods: { aq: {}, price: {}, allotment, queueMul, coughMul, rentDelta, works: 'open'|'closed' }, rentReviewAtH,
          cardsSeen: { [cardId]: day }, cardQueue: [] },
  npcs: { [id]: { regard, lastTalkDay, flags: {} } },
  goals: { [id]: { progress, done, doneAt } }, flags: {},
  known: { places: { [id]: true }, edges: { [placeId+'>'+exitId]: true } },
  stats: { day, shifts, earned, spent, peoplePassed, spokenTo, kmTravelled, rentStreak, nightsHome },
  news: [{ t, tier, text }],                            // ring of 40
  log: [{ t, text, kind }],                             // ring of 80
  ended: null | { id, t },
}
```

### 11.3 Sim facade (`sim/index.js`; the only module the stage imports from `sim/`)

```js
export { createState, migrate, SCHEMA_VERSION } from './state.js';
export function advance(state, hours, ctx) → SimEvent[]
  // ctx = { activity: 'idle'|'walk'|'hurry'|'sleep'|'shift'|'queue'|'ride'|'sit', crowdDensity? }
  // Substeps of ≤ 0.1 h. If state.busy, the busy activity overrides ctx.activity. No-op while state.pendingCard
  // or state.ended. Place AQ, heat and norm are looked up from PLACES[state.location.placeId] + world.mods.
export function listActions(state, { placeId, hotspotId?, exitId?, npcId? }) → ActionOption[]
  // ActionOption = { id, ctx, label, costCr, minutes, enabled, reason?, detail? }  (detail e.g. "Food +18")
export function perform(state, actionId, ctx) → Result
export function canUseExit(state, placeId, exitId) → { ok, reason?, fare, minutes, mode }
export function npcsAt(placeId, t) → [{ npcId, spot }]
export function chooseCard(state, choiceIndex) → Result
export const select = { needs, nextObligation, presentableHere, placeCensus, airGrade, money, forecast, arcs, conditions }
// each select.x(state) is pure and cheap; the UI calls them at 4 Hz
```

**Result**:

```js
{ ok, text, minutes: 0, activity?: 'queue'|'sleep'|'shift'|'walk'|'ride'|'wait'|'sit'|'work',
  busy?: true,                 // state.busy was set; the driver enters skip mode
  after?: { goto: { placeId, entryId } } | { card: true } | { panel: 'pockets'|'map'|… },
  events: SimEvent[], sound?: cueId, pose?: { anchorId, name: 'queue'|'sleep'|'work'|'sit'|'wash'|'eat' } }
```

**SimEvent** `{ type, … }`:

| type | Payload |
| --- | --- |
| `log` | `{ text, kind: 'plain'|'thought'|'warn'|'good' }` |
| `need` | `{ need, level: 'ok'|'warn'|'critical' }` (only on level change) |
| `condition` | `{ id, phase: 'onset'|'treated'|'resolved' }` |
| `money` | `{ delta, reason }` |
| `housing` | `{ status }` |
| `shift` | `{ phase: 'start'|'late'|'missed'|'end', pay?, perf? }` |
| `job` | `{ kind: 'hired'|'dismissed'|'promoted'|'warning'|'letter'|'certificate', jobId? }` |
| `busy` | `{ phase: 'start'|'done'|'abandoned', actionId, text? }` |
| `arrive` | `{ placeId, entryId }` |
| `card` | `{ cardId }` |
| `phase` | `{ phase }` (light phase change at the home schedule) |
| `day` | `{ day, weekday }` |
| `event` | `{ id, phase: 'announce'|'start'|'end' }` |
| `news` | `{ tier, text }` |
| `goal` | `{ id, done }` |
| `moment` | `{ cardId }` |
| `collapse` | `{ cause }` |
| `ending` | `{ id }` |

**Timed actions and `busy`.** `perform` for a timed action (queue, wash, sleep, class, travel, shift
clock-in) checks its requirements, charges money, sets
`state.busy = { actionId, ctx, startH: t, untilH, activity, label }`, and returns `busy: true`.
`advance` completes the busy action when `t ≥ untilH` by calling the action definition's
`complete(state, ctx)`, which returns events, and then clears `busy`. Shifts are a special case: on
clock-in, `work.js` sets `state.job.shift`, and `busy` covers the shift with activity `shift`;
`stepWork` handles card times and end-of-shift pay. Travel completes by setting `state.location` and
emitting `arrive`. `busy:abandon` cancels a queue, a wait or a sit; time already spent stays spent. If
the action's def has `refundOnAbandon`, what was paid up front is stored as `busy.paidTenths` and handed
back on abandoning (a service not yet given: the wash-hall, a class, the exam, the Upperside permit, a dice
stake).

### 11.4 Data formats

**PlaceDef** (`data/places.js`, exported as `PLACES` keyed by id):

```js
{ id: 'tallowRow', name: 'Tallow Row', sector: 'ostrevane', level: -62, district: 'Hive 12 Ward',
  builder: 'corridor', params: { palette: 'ostrevane', walkLength: 240, width: 24, height: 22, tiers: 3, signStart: 14200 },
  aq: 48, rushAq: -6, heat: 1.0, dressNorm: 'ostrevane', lightSchedule: 'ostrevane',
  census: { label: 'on this corridor', value: 212000 },
  crowd: { peak: 420, night: 40, far: 3000 },
  ambience: { drone: 0.6, vent: 0.5, crowd: 0.8, reverb: 2.5, depth: 62 },
  observe: "Level −62. Forty levels of cells above this one, eighty below. …",
  entries: ['fromHive', 'fromInfirmary', 'fromJunction', 'start'],
  exits: [ { id: 'toJunction', to: 'junction', entry: 'fromRow', label: 'Ramp to Cantle Junction', mode: 'walk', minutes: 6 },
           { id: 'gateVent', label: 'Ventilation Works gate', locked: 'LEVEL −63 AND BELOW · VENTILATION WORKS · NO PUBLIC ACCESS' }, … ],
  hotspots: [ { id: 'brannoch', label: "Brannoch's Cakes", actions: [ 'buy:yeastCake', 'buy:spicedLoaf', 'talk:brannoch' ], hours: [5, 22] }, … ],
  vistas: [ { label: 'Tallow Row east, 4 km', reason: 'Ward 41 boundary' } ] }
```

- **Exit fields:** `mode` is one of `'walk'|'lift'|'express'|'freight'`, plus `fare` (cr) and
  `requires` (a requirement id string, evaluated by `travel.js` in the sim: `'job:ductCrew'`,
  `'home:lanternClose'`, `'permit:kessendine'`, `'presentable:55'`, `'presentable:40'`,
  `'hours:9-17'`, `'ticket:overlook'`, `'permit:upperside'`).
- **Hotspot action strings:** an action id with an optional `:arg` suffix that becomes `ctx.arg`
  (`buy:yeastCake`, `talk:brannoch`, `sleep:hall`). The registry splits on the *first* colon *after*
  the registered id, so ids containing colons (e.g. `drink:tap`) are matched by longest registered
  prefix.

**ActionDef** (`sim/actions/*.js`, via `register(def)`):

```js
{ id: 'wash:hall', label: (state, ctx) => 'Wash your clothes', minutes: 45 /* or fn */, costCr: 2 /* or fn */,
  activity: 'wash', pose: 'wash',
  requires: (state, ctx) => true | 'reason shown greyed',     // registry also checks hotspot hours and busy
  start: (state, ctx) => Result,          // instant actions do all their work here
  complete?: (state, ctx) => SimEvent[]   // timed actions: applied when busy ends
  detail?: (state, ctx) => 'Clean → 100'  // menu effect text
  refundOnAbandon?: true,  // paid up front, given at completion: busy:abandon refunds it (registry → busy.paidTenths)
  restful?: false,         // a 'sit' activity that is awake work (mend:kit, class:attend, study, exam:sit):
                           // simulate passes env.restful = false, so needs.js applies the awake sleep drain, not sit +3/h
  noQueueCards?: true,     // a 'queue' activity that deals no queue card (exchange:dayLabour: a lottery, not a line)
}
```

**ItemDef**:
`{ id, name, kind: 'food'|'drink'|'tool'|'medicine'|'consumable', price, tags: [], effects: { food, water, sleep, health, air }, keepsDays, stack: 20, eatMinutes, desc }`.

**GarmentDef**: `{ id, name, norm: 'ostrevane'|'kessendine'|'work', price, wear, clean, colour }`.

**JobDef**:
`{ id, name, placeId, shift: { start: 6.5, end: 14.5, days: [0,1,2,3,4] }, wageCr, soil: { clean, wear }, requires: { garment?, presentable? }, standingStart }`.

**Requirement checks** live in `sim/actions/registry.js` `checkRequirement(state, reqId)`, which is
shared by exits and actions.

### 11.5 The `game` object (`main.js`)

```js
game = {
  renderer, scene, camera, canvas,
  mode: 'title' | 'playing' | 'skipping' | 'riding' | 'ended',
  timeScale: 1,                 // ecu.speed
  bus: new Emitter(),
  sim: State,                   // plain JSON; replaced wholesale on load (systems must read game.sim each time)
  places: PlaceManager, view: PlaceView | null, def: PlaceDef | null,
  player, cameraRig, input, interaction,
  crowd: Crowd, npcActors: NpcActors, lighting: Lighting, ride: RideScene,
  driver: SimDriver, travel: Travel, ui: UI, audio: Audio, save: Save,
}
```

### 11.6 SimDriver (`systems/simDriver.js`)

- `tickFree(dt)`: `hours = dt × timeScale / perHour`, where `perHour` is
  `TIME.walkRealSecondsPerGameHour` while the player is walking, hurrying or on a slidewalk and
  `TIME.realSecondsPerGameHour` otherwise (§4 Pace). Calls
  `advance(game.sim, hours, { activity: player.activity })` and routes the events. If nothing is busy and
  half a game hour has passed since the last save, it asks for a `roam` autosave.
- `tickSkip(dt)`: `hours = dt × skipRate(busy.activity) × timeScale`. Calls advance and routes events.
  Skipping ends when `busy` is cleared, when a card is pending (it pauses), or on `collapse` or
  `ending`.
- `run(actionId, ctx)`: calls `perform`; shows `r.text` as a toast or log line; sets the pose; if
  `r.busy`, sets mode `'skipping'` and emits `skip:start`; handles `after`; asks for an autosave when
  `r.ok`.
- `autosave(reason)` only marks a save as due; it is written at the next calm moment (never while
  riding, mid-fade or with a `travel` busy in progress; the arrival saves anyway). A `dawn` reason also
  refreshes the dawn slot (§11.10). `saveNow()` (tab hidden or closed) flushes at once if calm. The
  ending card clears any pending save, so an ending never overwrites the last save or the last dawn.
- `route(events)`: for each event, `bus.emit('sim:' + e.type, e)`. On `arrive`,
  `game.travel.arrive(e)` loads the place. On `collapse`, it teleports via the hospital arrival. On
  `ending`, it shows the ending card.
- It also emits `phase` (light-phase changes for the *current* place's schedule) and `place:entered`.

### 11.7 PlaceView (the builder contract; `export function build(def, kit, rng) → PlaceView`)

```js
{ group,                                         // THREE.Group added to scene by placeManager
  anchors: { [id]: { x, y, z, heading, radius } },   // every entry, exit, hotspot id + 'vantage' + optional npc spots 'npc:<id>'
  walk: { rects: [[x0,z0,x1,z1]], blocks: [[x0,z0,x1,z1]], floorY: 0, ceilingY, slidewalks?: [{ rect, dir: [dx,dz], speed }] },
  lanes: [{ id, kind: 'flow'|'queue'|'loiter', points: [[x,z]], width, weight, slots? }],
  farLanes: [{ from: [x,y,z], to: [x,y,z], width, count }],
  lights: { hemi: THREE.HemisphereLight, points: [], stripMaterials: [] },   // lighting.js drives these
  fog: { color, density }, far: 3000,
  camera: { min, max, minPitch, maxPitch, fixed?: { pos, look, fov? } },   // pitch in radians (|v| > π read as degrees)
  vantage: { pos: [x,y,z], look: [x,y,z] },
  update(dt, t /* game hours */, phaseInfo),
  dispose() }
```

Builders never read the sim. They receive the PlaceDef, the kit and a place-seeded rng (`seedFrom(id)`).
Queue lanes use the hotspot id as the lane id (`'tapGallery'`), so the crowd can put the player in the
right line.

### 11.8 Frame order (`main.js`)

1. `input.poll()`
2. If `mode === 'playing'` and no modal is open: `driver.tickFree(dt)`. If `mode === 'skipping'`:
   `driver.tickSkip(dt)`. If `mode === 'riding'`: `ride.update(dt)` and `driver.tickSkip(dt)` at the
   rate the ride set.
3. `player.update(dt)` (movement clamped to `walk.rects`, speed modifiers from `select.needs`), then
   `interaction.update()`
4. `view.update(dt, t, phaseInfo)`
5. `crowd.update(dt, t, density)`, then `npcActors.update(dt, t)`
6. `lighting.apply(phaseInfo, aq, dt)`
7. `cameraRig.update(dt, player.position)`
8. `ui.update(dt)` (HUD numbers throttled to 4 Hz)
9. `audio.update(dt)`
10. `renderer.render(scene, camera)` (or the ride scene's camera while riding)

### 11.9 Bus events (`game.bus`)

| Event | Payload |
| --- | --- |
| `sim:<type>` | every SimEvent |
| `place:leaving` | `{ placeId }` |
| `place:entered` | `{ placeId, entryId, def }` |
| `phase` | `{ phase, k }` |
| `skip:start` | `{ activity, label, hours }` |
| `skip:end` | `{}` |
| `ride:start` | `{ from, to, mode }` |
| `ride:end` | `{}` |
| `ui:panel` | `{ name, open }` |
| `card:shown` | `{ cardId }` |
| `card:chosen` | `{ cardId, index }` |
| `save:written` | `{}` |
| `game:ended` | `{ id }` |

### 11.10 Save (`systems/save.js`)

`localStorage['ecumenopolis.save.v1'] = JSON.stringify({ version: 1, savedAt, sim: game.sim, view: { placeId, entryId, x, z, heading, pose? }, settings: { muted, quality } })`.
`view.pose` (`{ name, anchorId }`) is kept while a timed action is in progress.

**Two slots.** `ecumenopolis.save.v1` is the Continue slot, rewritten at every autosave (§9.3).
`ecumenopolis.dawn.v1` (`DAWN_KEY`) holds the same JSON, written by `write({ dawn: true })` at dawn and
also whenever it holds no save of this life's seed (a life's first save). `load({ dawn: true })` reads the
dawn slot if it is the same life (same seed) as the Continue slot, else falls back to Continue;
`dawnExists(sim)` gates the ending's "Wake at the last dawn". `clear()` removes both.

On load: run `migrate(data.sim)`. If it returns `null`, show "begin again". Otherwise load the place,
then teleport the player to `x,z` if it is walkable, falling back to the entry anchor. All three.js state
is rebuilt from `sim` and `view`. A busy action resumes: if the save was taken mid-trip (`travel` or
`travel:habit`), `Travel.resume(busy)` replays the rest of its ride, fade or montage, scaled to
the time left, and the arrival ends it; any other busy action resumes as a skip in its saved pose. A
pending card is shown again, and an ended life shows its ending card.

### 11.11 Performance budget

- One place in memory at a time.
- Per place: ≤ 150 draw calls and ≤ 500k triangles.
- Pixel ratio ≤ 1.5. No shadow maps; use a blob shadow under people.
- MeshLambert, MeshBasic and emissive materials only, plus one hemisphere light and ≤ 4 point lights.
- Every repeated thing is instanced or merged. Shared geometries and materials are cached in kit.
- `config.RENDER.quality` (`'low'|'high'`) halves far counts and the crowd cap.
- Target 60 fps on integrated graphics at 1080p in Tallow Row at rush.

---

## 12. Tests (vitest, `test/`)

- **`purity.test.js`**: read every file under `src/sim`, `src/data`, `src/core` and `src/config.js`, and
  fail on `from 'three'`, `document.`, `window.`, `localStorage`, `Math.random` or `performance.`.
- **`places-graph.test.js`**:
  - every exit `to` and `entry` exists
  - every hotspot action resolves in the registry, after the registry modules are imported via
    `sim/index.js`
  - every `buy:` arg is an item
  - every `talk:` arg is an NPC
  - every NPC schedule place and spot exists
  - every place is reachable from `cell`
- **`originality.test.js`**: the blocklist in §0.
- **Unit tests per module** (owned by each package). At minimum:
  - drain rates over 10 h
  - air formula with and without the mask
  - the housing state machine across a missed rent
  - lateness, absence and pay
  - presentable with norms
  - condition onset and resolution with a seeded rng
  - route finding
  - card effects
  - event determinism for a given seed
  - census monotonic growth
- **`save-roundtrip.test.js`**: create a state, advance 30 h, JSON round-trip it, and check deep
  equality.
- **`save-dawn.test.js`**: the dawn slot (§9.3, §11.10) with an in-memory `localStorage`: a life's first
  save is also its dawn, later saves leave it alone until the next dawn; a new life replaces another
  life's dawn; `load({ dawn: true })` restores the dawn and Continue the latest; `clear()` forgets both.
  Plus a few prompt texts.
- **`review-fixes.test.js`**: regressions for the sim review fixes: Lantern Close rent, grace and the
  late fee, standing 0 off and on shift (`dismissAtEnd`), the standing warning, Fen's per-loan due dates,
  refunds on abandoning a paid wait, postings, desk work draining rest (`restful: false`), early
  clock-in, the `Late for shift` obligation line, card conditions (`masked`, `items`, `home`,
  `shiftPhase`, `once`), the `hollisSign:…` card, news populations and the day-labour drum hours.
- **`walk-connectivity.test.js`**: builds every place and floods its walk (rects minus blocks, on a 2 cm
  grid) to check that every entry, every hotspot with actions and every exit sit in one connected
  piece, so no seam between walk rects becomes an invisible wall.
- **`balance.test.js`**: runs `policies.js` bots for 12 game days over 40 seeds, using only `perform` and
  `advance`. Assertions:
  - **frugal** (works every shift, dole, cakes, mask, tap water, wash-hall on Triday, rent on time): in
    ≥ 90% of seeds it is never evicted, ends with ≥ 60 cr and no collapse.
  - **careless** (no mask, grey tap, no laundry, buys noodles): in ≥ 70% of seeds it catches an illness
    by day 12.
  - **clerkPath**: in ≥ 50% of seeds it holds the certificate by day 18 (extended run).
  - No policy reaches an ending before day 6.
  Tune `config.js` to meet these, never the tests.

---

## 13. Debug helpers (`window.ecu`, `systems/debug.js`)

```js
ecu.game                     // the game object
ecu.state()                  // game.sim
ecu.give('cartridge', 3)     // any item id; garments too
ecu.credits(200)             // set credits (cr)
ecu.needs({ air: 20 })       // set stored needs
ecu.goto('vatWorks', 'fromJunction')
ecu.time(6)                  // advance 6 game hours (through advance(), so the sim stays consistent)
ecu.setHour(5.5)             // jump forward to the next 05:30
ecu.speed(20)                // timeScale
ecu.event('waterCut')        // start a world event now
ecu.ill('greyCough')
ecu.card('stickyValve')      // force a card
ecu.regard('corvel', 60)
ecu.hire('clerk')
ecu.evict()                  // jump the housing state to lockedOut
ecu.autoplay('frugal', 6)    // run a bot policy for 6 days headless, then reload the place
ecu.quality('low')
```

---

## 14. Work breakdown

### 14.0 Skeleton (one agent, first, about 1 session)

The skeleton must leave a game that runs (`npm run dev` on 5175), is walkable through **every** place as
stub rooms, offers every action in menus (stubs return `{ ok: false, text: 'Not yet built.' }`), and
passes `npm test` (purity, places-graph, originality). It contains:

1. `index.html`, `vite.config.js`, and `src/main.js` (complete, including key bindings and the frame
   order in §11.8).
2. `config.js` with **every number in this document**, in labelled sections.
3. `core/*` complete.
4. `sim/state.js` with `createState` producing the full schema and start values (§6.1).
5. `sim/index.js` facade, plus a minimal working `sim/simulate.js` (clock, flat needs drain, busy
   completion) that P1 then replaces in full.
6. `sim/actions/registry.js` complete. Every action id listed in §11.1 is registered as a stub in its
   owner's file, so owners replace bodies rather than create files. `travel` is implemented minimally
   (charge minutes, set location, emit `arrive`) so the stubs can be walked.
7. `data/places.js` with **all** places, exits, entries, hotspots and action strings from §7, with AQ,
   crowd, ambience and census values. Also `data/items.js` per §6.4.
8. `world/placeManager.js`, `builders/index.js`, `builders/stub.js` (a box room 30 × 30 m; anchors in a
   ring with floating canvas labels; locked exits shown red), and minimal `kit/*` with the final
   signatures.
9. `player/input.js`, `player.js` and `cameraRig.js` (basic and working, hearthward style).
10. `ui/ui.js` shell: 8 bars, clock, credits, prompt, toasts, the menu (list of ActionOptions with cost,
    time and detail), the card overlay, fades, the title screen; plus `style.css`.
11. `systems/simDriver.js` (§11.6, working) and a minimal `systems/travel.js` (fade only).
12. `test/purity`, `places-graph` and `originality`.
13. A short `README.md` stub with the code map. P8 finishes it.

**Hand-off rule.** After the skeleton, `main.js`, `sim/index.js`, `sim/state.js` and
`sim/actions/registry.js` are **frozen**. A change to them is requested in the package's final report,
not made directly. The exception is additive schema fields in `createState`: P1–P3 may add fields
*inside their own sub-objects*, through a `defaults` export in their module that `createState` merges.
The skeleton must implement this merge.

### 14.1 Parallel packages

| Pkg | Owns (exclusively) | Consumes | Delivers |
| --- | --- | --- | --- |
| **P1 Sim: body and time** | `sim/clock.js`, `needs.js`, `health.js`, `simulate.js`, `routes.js`, `actions/body.js`, `actions/health.js`, `actions/travel.js`; tests clock, needs, health, simulate, routes | `config`, `data/places`, `data/items`, `economy` / `inventory` / `clothing` / `housing` / `work` / `cards` / `events` / `goals` signatures (stubbed in S) | Correct time, light phase, needs (§5.1–5.3, 5.5, 5.8), conditions, collapse, busy completion, travel and habit routes, body and health actions |
| **P2 Sim: livelihood** | `sim/economy.js`, `inventory.js`, `clothing.js`, `housing.js`, `work.js`, `policies.js`, `actions/commerce.js`, `actions/housing.js`, `actions/clothing.js`, `actions/work.js`, `data/items.js`, `data/jobs.js`; tests economy, housing, work, clothing, actions, balance | `config`, `clock`, `cards.offer` | Money in tenths, prices and debts, shelf and spoilage, garments and presentable, the housing state machine, jobs, shifts and pay, the Exchange, the course and exam, permits, Lantern Close, bot policies and the balance test |
| **P3 Sim: society and content** | `sim/cards.js`, `events.js`, `npcs.js`, `news.js`, `census.js`, `goals.js`, `actions/social.js`, `data/cards.js`, `npcs.js`, `events.js`, `news.js`, `sectors.js`, `text.js`; text and tuning fields of `data/places.js` (observe, labels, census, vistas) | `config`, `clock`, `economy`, `inventory` | Cards and effects, at least 20 shift cards, 10 queue cards and 40 moments, world events, the NPC roster with schedules and lines (≥ 12 lines each), news (≥ 60 templates, ≥ 120 sector names), census, arcs and endings, intro cards (4), the Observe note for every place, the sixday card |
| **P4 World: kit and home places** | `world/kit/*`, `backdrop.js`, `lighting.js`, `builders/cell.js`, `well.js`, `corridor.js` | PlaceDef, PlaceView contract, `clock.lightPhase` | The shared look (palettes, merged modules, canvas signs), recessions, shaft rings with window wake, the light-phase driver with an AQ haze tint; builds cell, hive (+ lantern variants) and Tallow Row (+ the Kessendine palette) |
| **P5 World: away places** | `builders/hall.js`, `plaza.js`, `works.js`, `terraces.js`, `sump.js`, `overlook.js`, `upperside.js` | kit and backdrop (S signatures, P4 implementations) | infirmary, kessGate, exchange, vatWorks (mirror halls), terraces, sump, overlook (dome field, sky, weather), and optionally upperside |
| **P6 People and transit** | `world/human.js`, `crowd.js`, `npcActors.js`, `ride.js`, `builders/station.js`, `systems/travel.js` | PlaceView lanes and anchors, `npcsAt`, `canUseExit`, SimDriver | Near and far crowds (queues, rush density, parting), NPC actors and nameplates, the junction station, the expressway and lift ride scenes (Great Hollow), exit fades, habit montage, arrival loading |
| **P7 Player and UI** | `player/*`, `player/interaction.js`, `ui/ui.js`, `panels.js`, `map.js`, `style.css` | `select.*`, `listActions`, SimDriver, `data/sectors` (map) | Movement with slidewalks and crowd slowing, camera limits, crane, first person and orbits, the hotspot prompt and menus, the HUD (§3), panels (Tab / T / L / J / N), cards, the skip overlay, the 5-level map, title and ending screens |
| **P8 Glue, sound, persistence** | `world/placeManager.js`, `systems/simDriver.js`, `save.js`, `debug.js`, `audio/audio.js`, `README.md`, `test/save-roundtrip.test.js` | everything through `game` | A robust place lifecycle (dispose, fallbacks, per-place far plane and fog, quality toggle), autosave points, `ecu`, all audio, and the README with key table, code map and debug helpers |

**Ordering inside packages.** Each package keeps the game running at every commit. Stub-compatible
behaviour must hold until the real behaviour lands.

**Integration (after P1–P8).** One agent runs `npm test` and the balance bots, plays the checklist below
in the browser, fixes seams, and tunes `config.js`.

---

## 15. Acceptance criteria and playtest checklist

**Technical**

- [ ] `npm run dev` serves on 5175 with no console errors. `npm test` is green. `npm run build` succeeds.
- [ ] There are no files in the repo other than code, docs and config: no images, audio or models.
- [ ] Tallow Row at 06:00 holds ≥ 50 fps on integrated graphics, with ≤ 150 draw calls (check
      `renderer.info`).
- [ ] Reloading the page restores the place, position, time, money, needs and busy state.

**The needs.** Each of these is verified by playing:

- [ ] **Air:** an unmasked vat shift drops air by about 30, and a masked one doesn't. A cartridge runs
      out mid-shift and says so. An unpaid levy makes the vent register show 40.
- [ ] **Water:** the allotment counts down, and the flask holds 1 L. The grey tap gave gut fever at
      least once in a careless test. A water cut announced the day before shrinks the allotment.
- [ ] **Food:** the dole queue takes about an hour and is free. Variety 1 for days gives malnutrition.
      Shelf greens spoil.
- [ ] **Shelter:** missing rent walks the full ladder: arrears with a fee, notice, locked out with the
      hold, the sleep hall, then reclaiming.
- [ ] **Sleep:** going to bed at 01:00 for a 06:30 shift leaves you sluggish. Exhaustion collapse
      happens where you stand.
- [ ] **Clothing:** clean and wear fall per shift. The wash-hall and trough work (the trough's wet
      garment can't be worn). The Kessendine gate turns back a stained tunic.
- [ ] **Employment:** late and absent penalties apply. Dismissal is followed by the Exchange,
      registration and a day-labour draw. A shift card appears every shift.
- [ ] **Health:** each condition can be caught and treated at the infirmary and with remedies. A
      collapse wakes you at the hospital with debt.

**Scale**

- [ ] From the cell door: looking up and down the well shows rings fading into haze and light, with
      windows blinking as shifts change.
- [ ] Tallow Row's far ends never resolve, and the signs count metres.
- [ ] The expressway ride shows stops flashing past, an opposing car, and the Great Hollow on the
      Kessendine trip.
- [ ] The departure board lists 140 stops, 5 of them usable.
- [ ] The map zooms from the place plan to a globe on which your world is a speck, and then to the
      galaxy.
- [ ] The census strip ticks, and Observe works in every place.
- [ ] The Overlook goes quiet and shows the real sky, out of step with the sector's clock.

**Reach**

- [ ] Every locked exit names its reason. Nothing beyond the 12 places (+ optional ones) is enterable.

**Life**

- [ ] In 30 minutes you meet at least 5 named people. Corvel's stories appear in the journal. Moments
      fire with both kind and unkind outcomes.
- [ ] The news mixes the Imperial wire, the sector bulletin and the row notices.

**Session shape**

- [ ] 20 minutes covers at least 2 days, one crisis and one choice between need trade-offs.
- [ ] 60 minutes covers a rent day and progress on at least one ambition.
- [ ] Both endings are reachable through `ecu`, and their cards offer "Wake at the last dawn".
