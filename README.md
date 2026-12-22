# NSW driving test simulator

A real-time 3D driving game for practising the NSW Class C driving test. Built for phones first (landscape, two thumbs) and also playable with a keyboard, gamepad or wheel.

## Run it

```
npm start
```

Then open http://localhost:8080. There is no build step and nothing to install. A web server is required because browsers do not load ES modules from `file://`.

## What is in it

- **Car**: tyre-slip handling model, automatic gearbox with creep, weight transfer, hills, kerbs, wet grip and collisions.
- **Streets**: two maps in the style of Bankstown (flat, multi-lane, lights, shops, rail viaduct) and Seven Hills (hills, roundabouts, brick homes).
- **Traffic**: vehicles that obey signals, stop and give way signs, roundabouts, zip merges and crossings, change lanes and pull out from the kerb. Density rises and falls through the drive.
- **Instructor**: spoken directions with captions, re-routing after a wrong turn, and exercises (kerbside stop, reverse park, three-point turn, lane changes).
- **Assessment**: mirrors and shoulder checks count only if the driver's view really turns there. The report lists rule violations, missed observations, driving errors, a map of where they happened and what to work on.

## Limits

- Street layouts and names are invented. They are not surveyed streets or official test routes.
- The five performance areas, the 90% pass mark and the idea of fail items follow the published test. Which events count, their thresholds and their weighting are this project's own.
- The instructor uses the device's text-to-speech voices, so the accent depends on the device.

## Code map

| File | Purpose |
| --- | --- |
| `src/maps.js` | Map definitions and practice routes |
| `src/network.js` | Road geometry, lanes, junction paths, priority |
| `src/layout.js` | Buildings, signs, trees, parked cars |
| `src/vehicle.js` | Car physics |
| `src/traffic.js` | Signals, traffic, pedestrians |
| `src/session.js` | Instructor and drive flow |
| `src/assess.js` | Assessment rules |
| `src/render/` | 3D world, vehicles, cockpit |
| `src/input.js`, `src/main.js`, `src/report.js` | Controls, game loop, report |

## Tests

`npm test` runs traffic soak tests and complete drives of every route using a scripted driver on the real physics. `node tests/touch.browser.cjs` (needs Playwright and a running server) checks the touch and keyboard controls.

Uses [three.js](https://threejs.org) (MIT, licence in `vendor/`).
