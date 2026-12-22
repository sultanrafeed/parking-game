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
- Assessment follows the NSW [Testing Officer's Manual](https://www.nsw.gov.au/sites/default/files/2021-09/testing-officers-manual.pdf) (version 3) and the [Guide to the Driving Test](https://www.nsw.gov.au/sites/default/files/2021-08/guide-to-driving-test.pdf), including the fail item numbers. The manual may have been updated since. How moments are counted into a percentage is this project's own.
- Fail items simulated: 1 to 6, 8, 12, 14, 17, 18 and 19. Not simulated: 7, 9, 10, 11, 13, 15 and 16 (for example emergency vehicles and people directing traffic).
- Regular mirror checks and looking both ways at intersections are scored as good practice here, but they do not count toward fail item 19.
- A stop more than 1.5 m short of a stop line is an error here (the manual says 1 m), because distance is harder to judge on a screen.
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
