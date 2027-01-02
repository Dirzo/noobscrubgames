# SpinQuest notes

Indoor bike trainer game. Live at https://noobscrubgames.com/spinquest (marked noindex, not linked from the homepage).
No build step, no libraries. Pushing to `main` deploys the whole site.

## Files
- `public/spinquest/index.html`: the page, trainer Bluetooth, workouts, free rides, race screens, ride files, Strava sheet.
- `tracks.js`: eight courses, four cups, six bikes. Data and maths only.
- `race.js`: race rules (steering, items, bikes, rivals, points). No page access, so tests can run it in Node.
- `world.js`: WebGL2 renderer, scenery and bikes, all built in code.
- `controls.js`: Zwift controllers, game controllers, keyboard and touch, turned into one steering value and a few actions.
- `img/`: course pictures. Remake with `node tools/spinquest/shoot_courses.mjs` after changing a course or scenery.
- `worker/index.js`: server half of the Strava upload. Off until its secrets exist.

## What it does
- **Turbo GP:** 3-minute races against 7 computer racers with a 1-minute lobby. Cups are four races with points, a podium and a trophy per class (Chill, Even, Fast). Finishing Pedal unlocks Mirror, finishing Chain unlocks Crown. Endless series offers three courses each time.
- **Bikes:** two each for cadence, sprinting and steady power. A bike charges from how you pedal and only changes game speed.
- **Items:** one in hand, one in the pocket. Use fires the hand (or the pocket if the hand is empty). Store moves, swaps or brings back. Either button in mid-air does a trick.
- **Steering:** Auto, Assisted (bends held for you), Full control (bends push you wide). Holding the turn through a bend charges a corner boost.
- **Structured workouts** (ERG) and **free rides** (SIM) on 4 routes.

## Rules to keep
- Races keep two bodies. `ride.rider` is real physics and is what gets recorded. Each racer's `b`/`d` is the game world at 10x speed. Never let game speed reach the recording.
- Being hit, and bike bonuses, must never change trainer resistance.
- `SQR.fieldAvg()` predicts the field's speed for the lobby. If race rules change, run `test_balance.mjs` and retune `FIELD_M` (prediction) and `EDGE` (how strong rivals are).
- `setGrade()` eases resistance: at most 1.2% per second, one command per 0.5 s.
- Watts come from the cycling power service (0x1818), falling back to FTMS (0x1826). Android rejects overlapping Bluetooth requests, so finish subscribing before sending control commands.
- `ride.demo` is fixed when the ride starts. A trainer dropout must record zeros, never demo numbers.
- Storage is `LS`, which falls back to memory when the browser gives the page none.
- Use `dvh`, not `vh`. The main device is an Android phone at 412x777.

## Zwift controllers
- A paddle pulled left reads negative and right reads positive, on both sides. Steering follows the pull, not which paddle it is.
- Defaults: Left/Z/paddle left and Right/A/paddle right steer. Y, Up, + and the right side button use. B, Down, − and the left side button store. Riders can change any of them on the setup screen (`cfg.ctlMap`).
- The small Click only has + and −: each steers one way, both together use, holding both stores.
- The left Click V2 pod is locked by Zwift after about a minute. Do not work around that lock; the right pod is the supported route.

## Turning on one-tap Strava upload
Without this the Strava sheet saves the ride file and opens Strava's upload page, which always works.
1. Create an API application at https://www.strava.com/settings/api (Strava asks for a subscription). Set the callback domain to `noobscrubgames.com`.
2. Add the two secrets to the site's Worker: `npx wrangler secret put STRAVA_CLIENT_ID`, then `npx wrangler secret put STRAVA_CLIENT_SECRET`.
3. Open the Strava sheet and press Connect with Strava.

A new Strava app only accepts its owner's account until Strava approves it for more people. Strava wants its official Connect button artwork on public apps; the sheet uses a plain orange button for now.

## Not confirmed on real hardware
- Zwift controllers: the first real attempt failed, and the model is unknown. If one fails, ask for the model and the Controller log text.
- Frame rate of the 3D courses on the phone. Resolution drops by itself when frames run slow.
- A completed Strava upload, and the Worker running on Cloudflare (tested only in Node against a pretend Strava).

## Checking changes
Needs Node 22+ and Chrome. Nothing to install. Each prints ok or FAIL; screenshots go to `tools/spinquest/out/`.

```
node tools/spinquest/test_balance.mjs field     # also: bikes, rules
node tools/spinquest/test_races.mjs
node tools/spinquest/test_devices.mjs
node tools/spinquest/test_upload.mjs
node tools/spinquest/test_phone_layout.mjs
node tools/spinquest/test_strava.mjs
```
The devices are pretend ones, so passing does not prove real hardware works.
