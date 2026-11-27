# Ecumenopolis

The daily life of an unremarkable person on a planet that is one city. You are Teo Vey, thirty-four, a vat
tender on the dawn shift at Culture Works No. 3, living in cell 4417-K of Hive 12 on Level −62 of Ostrevane
Sector: one of forty-one billion people under a roof of metal. The game is the small daily sums of keeping a
life going inside a machine that does not know you are there — air, water, food, a door that locks, sleep,
clean clothes, a job and a body that holds out — and, over the weeks, perhaps a clerk's collar, nine levels
of cleaner air, or an afternoon under the real sky.

Low-poly 3D in the browser. Every mesh, texture and sound is generated in code; there are no asset files.
The full design is in [`docs/DESIGN.md`](docs/DESIGN.md).

> Skeleton build: every place is a labelled stub room and most actions answer "Not yet built."

## Run it

```bash
npm install
npm run dev      # http://localhost:5175
npm test         # vitest: purity, place graph, originality, unit and balance tests
npm run build    # a static copy in dist/
```

## Play

| Key | Does |
| --- | --- |
| W A S D | walk (Shift: hurry) |
| Mouse drag / arrow keys | look; wheel zooms |
| E | use the hotspot or exit in front of you |
| 1–9 / click | choose a menu option or card choice |
| Enter / Space | confirm a card |
| Q | observe: the camera cranes to the vantage; the place's note and its numbers |
| V | first-person gaze (look only) |
| F | mask on or off |
| R | sleep here (bunk, sleep-hall cot, or a bench) |
| Z | wait: 15 min, 1 h, or until a chosen hour |
| H | habit travel: known destinations from here |
| Tab / T / L / J / N | pockets / tally / ledger / journal / news |
| M | map (wheel or + / − through the 5 levels) |
| Esc | close, or pause (save, sound, begin a new life) |

## How the code is laid out

```
src/
  main.js              renderer, the game object, the frame loop, key bindings (frozen)
  config.js            every tunable number, in sections
  core/                event bus, seeded rng, math, text formatting
  sim/                 the pure simulation (no three.js, no DOM): state, clock, needs, money, housing,
                       work, cards, events, people, news, census, goals; actions/ holds every action
    index.js           the facade — the only sim module the stage imports
  data/                places, items, jobs, cards, people, events, news, sectors, prose
  world/
    placeManager.js    builds one place at a time, disposes the last, fills missing anchors
    builders/          one builder per kind of place (stub.js until each lands)
    kit/               shared geometry, materials and palettes, canvas textures, instancing
    backdrop.js        recessions, shaft rings, glow cards — the scale tricks
    lighting.js        the ceiling-panel light phases and the air-quality haze
    crowd.js, human.js, npcActors.js, ride.js
  player/              input, the player body, the camera rig, interaction
  systems/
    simDriver.js       the bridge: real seconds → game hours, sim events → the stage
    travel.js          exits, fades, rides, habit travel, arrival
    save.js            the localStorage save
    debug.js           window.ecu
  ui/                  HUD, menus, cards, panels, map, stylesheet
  audio/audio.js       all sound, synthesised with WebAudio
test/                  vitest
```

Everything hangs off one `game` object made in `main.js`. The sim is plain JSON in `game.sim`; the stage
reads it through `sim/index.js` and never writes it except through `perform`, `chooseCard` and `advance`.

## Tinkering

In the browser console, `ecu` (see `src/systems/debug.js`):

```js
ecu.credits(200)                 // set credits
ecu.needs({ air: 20 })           // set stored needs
ecu.give('cartridge', 3)         // any item id
ecu.goto('vatWorks', 'fromJunction')
ecu.time(6)                      // advance 6 game hours through the sim
ecu.setHour(5.5)                 // jump forward to the next 05:30
ecu.speed(20)                    // time scale
```

## Smoke run

`http://localhost:5175/?smoke=1` runs `src/systems/smoke.js`: it begins a life, builds and renders every
place, performs every menu row on a copy of the state, walks a tour of real exits, takes a habit route,
waits and sleeps through 48 game hours, and round-trips the save (your own save is put back afterwards).
The console ends with `SMOKE OK {…}` or `SMOKE FAIL {…}`, and `<body data-smoke>` says the same. Headless:

```bash
npx vite --port 5175 --strictPort &
google-chrome --headless=new --use-angle=swiftshader --enable-unsafe-swiftshader --enable-logging=stderr \
  --virtual-time-budget=30000 --dump-dom 'http://localhost:5175/?smoke=1' 2>&1 | grep -oE 'SMOKE (OK|FAIL).*'
```
