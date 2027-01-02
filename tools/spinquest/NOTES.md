# SpinQuest notes

Indoor bike trainer game. Live at https://noobscrubgames.com/spinquest (marked noindex, not linked from the homepage).
The whole app is one self-contained file: `public/spinquest/index.html`. No build step, no libraries.

## What it does
- **Turbo GP:** 3-minute races against 7 computer racers, 1-minute lobby, choice of 3 of 6 courses with average racer speed, 4 buffs and 4 weapons.
- **Structured workouts** (ERG) and **free rides** (SIM) on 4 routes.
- Saves a `.tcx` for manual upload to Strava, plus a share image with races, wins, average place, items and medal.

## How it fits together (search for the section comments)
- `update()` / `drawScene()` run normal rides; `updateGP()` / `drawGP()` run races. `loop()` picks.
- Races keep two bodies. `ride.rider` is real physics and is what gets recorded. Each racer's `b`/`d` is the game world at 10x speed with items applied. Never let game speed reach the recording.
- Being hit must never change trainer resistance.
- `gpSim()` predicts the field's average speed for the lobby. Retune `FIELD_M` if race physics change.
- `setGrade()` eases resistance: at most 1.2% per second, one command per 0.5 s.
- Watts come from the cycling power service (0x1818), falling back to FTMS (0x1826). Android rejects overlapping Bluetooth requests, so finish subscribing before sending control commands.
- `ride.demo` is fixed when the ride starts. A trainer dropout must record zeros, never demo numbers.
- Storage is `LS`, which falls back to memory when the browser gives the page none.

## Status
- Used on a real ride: Android Chrome with a Wahoo KICKR CORE. One race finished with the trainer connected.
- **Not confirmed on real hardware: Zwift controllers.** The first real attempt failed. Since then a second hello (`RideOn` + `02 03`) and an on-screen Controller log were added. The model is unknown. Ask for it and the log text.
- **Not confirmed:** the ride file saving on the phone from the live site, and a completed Strava upload.
- The left Click V2 pod is locked by Zwift after about a minute. Do not work around that lock; the right pod is the supported route.

## Ideas raised, not started
- Direct Strava upload: needs a Strava API app (paid Strava subscription) and a small server part to hold the secret.
- Racing real people: needs a server.

## Checking changes
Phone is the main device, so check at 412x777 with the address bar showing. `100vh` is too tall on Android; use `dvh`.

```
python3 tools/spinquest/test_phone_layout.py
python3 tools/spinquest/test_devices.py
python3 tools/spinquest/test_races.py
python3 tools/spinquest/test_rides.py
```
These print results for reading rather than pass/fail. They use mock devices, so they cannot prove real hardware works.
