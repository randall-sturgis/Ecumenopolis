# Ecumenopolis

The daily life of an unremarkable person on a planet that is one city. You are Teo Vey, thirty-four, a vat
tender on the dawn shift at Culture Works No. 3. You live in cell 4417-K of Hive 12, opening onto Tallow Row,
on Level −62 of Ostrevane Sector: one of 38,416 people in your hive, 212,000 on your corridor, 51 million in
your sector, and about forty-one billion on a world roofed in metal.

The ceiling panels brighten at 06:00 whether you slept or not. Your flask holds a litre, your mask cartridge
has three hours left in it, and you have 34 credits with rent due on Restday. The game is the small daily sums
of keeping a life going inside a machine that does not know you are there: air, water, food, a door that
locks, sleep, clean clothes, a job and a body that holds out. Over the weeks you might pass the clerical exam
and work in Kessendine, move nine levels up to cleaner air, or spend a month's savings to stand under the real
sky for an afternoon. None of it is remarkable, and that is the point.

Low-poly 3D in the browser. Every mesh, texture and sound is generated in code; there are no asset files.
The full design is in [`docs/DESIGN.md`](docs/DESIGN.md).

## Run it

```bash
npm install
npm run dev      # http://localhost:5175
npm test         # vitest: purity, place graph, originality, save round-trip, unit and balance tests
npm run build    # a static copy in dist/
```

Sound starts with the first click (browsers insist). Esc → Sound toggles it.

## Play

| Key | Does |
| --- | --- |
| W A S D | walk (Shift hurries: faster, and tiring) |
| Mouse drag / arrow keys | look around; wheel zooms |
| E | use the hotspot or exit in front of you: a menu where every option shows its price, time and effect |
| 1–9, 0 / click | choose a menu option (0 is the tenth) or a card's choice; ↑ ↓ and Enter also work in menus |
| Enter / Space | confirm a card with a single button (a card with choices wants a number or a click) |
| Q | **observe**: the camera cranes up to the place's vantage, with a note and the numbers (how many people, how far down) |
| V | first-person gaze (look only) |
| F | mask on or off |
| R | sleep here: your bunk, a sleep-hall cot, or a bench |
| Z | wait: 15 minutes, an hour, or until a chosen hour |
| H | habit travel: any route you have already made by hand, as one quick trip |
| Tab | pockets: items, outfits, the flask, the shelf (in the cell) |
| T | tally: the eight needs, what each is doing to you |
| L | ledger: credits, this sixday's in and out, bills, debts, the forecast to Restday |
| J | journal: things on your mind, people you know, how the life is going |
| N | news: the Imperial wire, the sector bulletin, the row noticeboard |
| M | map (wheel or + / − through five levels, from this room to the Empire) |
| Esc | close, or pause (save now, sound on or off, begin a new life) |

**The shape of a day.** Wake about 05:30. Drink, eat from the shelf, draw water at the tap gallery (there is
a queue at the morning rush), buy food and a mask cartridge, ride the Ring Line three stops to Marrow Reach and
clock in by 06:30. The shift is a quick skip with a choice or two in it. Then the evening, 14:30 to 22:00,
which is the heart of it: the dole queue, the wash-hall, the infirmary, the steward and the evening classes all
keep their own hours, and you cannot do them all, so you decide which need to let slide. The hour you go to bed
sets tomorrow's rest.

**The week** has six days, Primday to Restday. You work five. Rent (66 cr) is due Restday at noon. A day takes
five to eight minutes; an hour of play covers a full sixday with a rent day in it.

**The eight bars** are Breath, Water, Food, Shelter, Rest, Clothes, Standing (Registration while you have no post) and Health. Health does not drain on
its own: it is the account every other neglected need charges. A bar pulses amber below 40 and red below 20;
hover it for the reason in plain words. If health reaches zero you wake at the Sector Hospital, in debt.

**Ambitions** (in the journal): keep the door four sixdays running, clear the books, breathe easier, earn the
clerk's collar, move up nine levels to Lantern Close, see the sky, be known on the Row. There is no win
screen. There are two endings, both telegraphed long before; each offers to wake you at the last dawn.

The game saves itself when the panels come up at dawn, each time you wake, each time you arrive somewhere,
after rent, after each thing you do, every half game hour in free roam, and when the tab is hidden or closed
(never mid-journey). Esc → Save now saves on demand. Reloading the page puts you back where you stood, at the
same minute, with the same money, needs and whatever you were in the middle of. A second slot keeps the last
dawn (written as the panels come up, and at the start of a life); an ending's "Wake at the last dawn" loads that.
Beginning a new life over a saved one asks first, since the new life writes over the save. Sound and detail
settings carry over to a new life.

The key strip at the bottom right shows the everyday keys, plus F when the air is bad and H once you know a
route from where you stand.

## How the code is laid out

```
src/
  main.js              renderer, the game object, the frame loop, key bindings
  config.js            every tunable number, in labelled sections (TIME, NEEDS, ECON, HOUSING, JOBS, …)
  core/                event bus, seeded rng, math, text formatting
  sim/                 the pure simulation (no three.js, no DOM, no unseeded randomness); plain JSON state
    index.js           the facade: the only sim module the stage imports
    state.js           the state schema, a fresh life, migrate() for loading saves
    clock.js           time, weekdays, the ceiling-panel light phases, crowd density, opening hours
    simulate.js        advance(state, hours): substeps, needs, health, work, housing, events, goals, endings
    needs.js, health.js, economy.js, inventory.js, clothing.js, housing.js, work.js
    cards.js, events.js, npcs.js, news.js, census.js, goals.js, routes.js, policies.js (balance bots)
    actions/           every action: registry.js plus one file per area (body, work, commerce, social, …)
  data/                places, items, jobs, cards, people, world events, news templates, sectors, prose
  world/
    placeManager.js    builds one place at a time, completes and guards it, disposes the last one's GPU
                       memory, sets the fog and the near/far planes, the quality toggle
    builders/          one builder per kind of place: cell, well, corridor, hall, station, works, plaza,
                       terraces, sump, overlook, upperside (and the stub room)
    kit/               shared geometry, materials and palettes, canvas textures, instancing
    backdrop.js        recessions, shaft rings, glow cards: the scale tricks
    lighting.js        the light phases and the air-quality haze
    crowd.js, human.js crowds near and far
    npcActors.js       the named people
    ride.js            the expressway and lift rides
  player/              input, the player body, the camera rig and its collision (cameraCollider.js: the arm
                       stops at the place's walls, vats and awnings), interaction (prompts and menus)
  systems/
    simDriver.js       the bridge: real seconds → game hours, sim events → the bus, cards, endings, autosaves
    travel.js          exits, fades, rides, habit travel, arrival
    save.js            the localStorage save
    debug.js           window.ecu
    smoke.js           the ?smoke=1 harness
  ui/                  HUD, menus, cards, panels, the map, the stylesheet
  audio/audio.js       all sound, synthesised with WebAudio
test/                  vitest
```

Everything hangs off one `game` object made in `main.js`; each system reaches the others through it
(`game.driver`, `game.places`, `game.audio`, …). The sim is plain JSON in `game.sim`, and it is the save. The
stage reads it through `sim/index.js` and changes it only through `perform`, `chooseCard` and `advance`.
Every sim event goes out on `game.bus` as `sim:<type>`, so the HUD, the crowd and the sound all listen to the
same stream.

**Sound.** There are no samples. The machine bed is brown noise through a lowpass plus a 41/55 Hz hum that
rises with depth, with a slow forty-second breath in it; vents are filtered noise that gets louder in bad air;
the crowd is noise through moving formants, scaled by the hour's density; each place gets a reverb generated to
its size, from the cell's 0.2 s to the well's six. Relays clack away from you as the panels come up; the
junction has its belts and passing cars; the express whines and the lift hums up to speed. At the Overlook the
machine drops away to nearly nothing and you hear the wind.

## Tinkering

In the browser console, `ecu` (`ecu.help()` lists everything):

```js
ecu.give('cartridge', 3)         // any item id; a garment id adds that garment
ecu.credits(200)                 // set credits (cr)
ecu.needs({ air: 20 })           // set stored needs
ecu.goto('vatWorks', 'fromJunction')
ecu.time(6)                      // advance 6 game hours through the sim
ecu.setHour(5.5)                 // jump forward to the next 05:30 (stays put if it is 05:30 already)
ecu.speed(20)                    // time scale
ecu.event('waterCut')            // start a world event now
ecu.ill('greyCough')             // start a condition
ecu.card('stickyValve')          // force a card
ecu.regard('corvel', 60)
ecu.hire('clerk')                // any post in data/jobs.js: 'seniorClerk', 'leadTender', 'ductCrew'…
ecu.evict()                      // jump the housing state to lockedOut
ecu.autoplay('frugal', 6)        // run a bot policy for 6 days headless, then reload the place
ecu.quality('low')               // 'low' halves far geometry and the crowd, and the pixel ratio
ecu.end('outshipped')            // end the life now, to see an ending card
ecu.save(); ecu.load(); ecu.wipe()
ecu.info()                       // draw calls, triangles, GPU memory, the last load time
ecu.cue('coin')                  // play a sound cue
```

Dev URLs: `?place=tallowRow&hour=6` opens straight into a place at an hour (no title, never touches your save;
the body is held steady through the jump, so `hour=3` lands at 03:00 the next day in that place, not in hospital);
add `&entry=fromJunction` to choose the door and `&vantage=1` to start at the observe view.

Good first knobs in `config.js`: `TIME.realSecondsPerGameHour` (the pace of free roam while you stand still) and
`TIME.walkRealSecondsPerGameHour` (the slower clock while you walk, so crossing a place costs minutes, not hours), `TIME.skipRates`
(how fast sleep, queues and shifts pass), the drain rates in `NEEDS`, the prices and fees in `ECON`, and
`HOUSING.rentCr`.

## Smoke run

`http://localhost:5175/?smoke=1` runs `src/systems/smoke.js`: it begins a life, builds and renders every place
(checking the draw-call and triangle budget), laps every place twice to check GPU memory does not grow, flips the
quality, performs every menu row on a copy of the state, walks a tour of real exits, takes a habit route, waits
and sleeps through 48 game hours, saves and reloads (also mid-wait), calls every `ecu` helper, ends a life and
wakes at the last dawn, and plays every sound cue. Your own save is put back afterwards. The console ends with
`SMOKE OK {…}` or `SMOKE FAIL {…}`, and `<body data-smoke>` says the same. Headless:

```bash
npm run dev &
google-chrome --headless=new --use-angle=swiftshader --enable-unsafe-swiftshader --enable-logging=stderr \
  --virtual-time-budget=300000 --dump-dom 'http://localhost:5175/?smoke=1' 2>&1 | grep -oE 'SMOKE (OK|FAIL).*'
```

## Not done / ideas

- Hand-walking a commute takes about 1.4× the habit-travel time shown on signs and the map: route minutes
  count the rides and corridors between places, not the walking inside them.
- The cell's fixed camera uses a 92° lens so the room fits; first person (V) uses the normal one.
- Balance is by reasoning and the bot tests (`test/balance.test.js`), not by many long playthroughs.
- The renderer has no logarithmic depth buffer; the Overlook's 80 km view gets a longer near plane instead.
- Sound has no footstep variety beyond floor and grating, and the crowd never says a real word, on purpose.
- Upperside and Lantern Close are the optional places: built last, and the first to be cut.
