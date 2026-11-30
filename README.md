# VELORA — Open Road · World Expansion

[![Play Live](https://img.shields.io/badge/Live%20Website-Play%20Now-10B981?style=for-the-badge&logo=googlechrome&logoColor=white)](https://shauryabhatia21.github.io/velora/)

🌐 **Play Live:** [https://shauryabhatia21.github.io/velora/](https://shauryabhatia21.github.io/velora/)

A playable, standalone 3D coastal driving game, built with Three.js and native browser APIs. Procedural scenery and original car geometry; no remote game assets are needed.

## Run locally

Install Node.js from its official website if it is not already installed. In this folder run:

```sh
node serve.mjs
```

Open http://127.0.0.1:4173 in Chrome or Edge. Do not open index.html directly: JavaScript modules need an HTTP server. The included fonts and rendering library also work without an internet connection after download.

## Drive

| Action | Keyboard | Standard controller |
| --- | --- | --- |
| Accelerate | W / Up | RT / R2, analog |
| Brake, then reverse | S / Down | LT / L2, analog |
| Steer | A D / Left Right | Left stick |
| Handbrake / drift | Space | A / Cross |
| Nitro | Shift | B / Circle |
| Camera | C | Y / Triangle |
| Recover car | R | X / Square |
| World map | M | View / Share |
| Pause | Escape | Start / Options |
| Fullscreen | F | — |

Press a controller button after connecting it. The browser must recognize its standard mapping; hardware and browser support vary. The controller must return to neutral after menus or focus changes. Analog trigger pressure controls acceleration/braking. Keyboard W/S use full input; release W to coast. Set the speed governor from 80 to 320 km/h in Settings. Nitro improves acceleration while respecting that limit.

## Included

- Expanded coastal world with 18 connected roads, beach, marina, downtown, park, mountain backdrop and looping traffic.
- Driveable Sapphire Bay suspension bridge with smooth elevated ramps across a new bay channel.
- Azure Galleria shopping mall with stores, cinema, glass atrium, parking and cafes.
- Old Town market streets, clock tower and fountain square; new Skyline District with modern towers and hotel.
- Azure Central railway station with an elevated railway and continuously moving four-car metro.
- Azure Airport with terminal, control tower, hangar, runway, parked passenger jets and a flying aircraft circuit.
- Eight named destinations, map markers, discovery tracking and instant fast travel. Select **Explore places** on the main menu or press **M** while driving.
- Detailed VXR GT coupe with five paint options, rotating wheels, steering, brake lights and soft shadows.
- Free roam, night driving and a 13-gate coastal time trial; local personal best.
- Drift handling, skid marks, dust, offroad resistance, collisions and recovery.
- Chase, wide chase and hood cameras; minimap, full map and fast travel.
- Adjustable top speed, steering sensitivity, traction assist, controller deadzone, graphics quality and volume.
- Synthesized engine, wind, tire, impact and checkpoint audio.
- Touch driving buttons on touch devices; saved settings in browser storage.

This is a lightweight browser driving game with arcade physics and a procedural world. It is not a commercial AAA simulator. The bridge is elevated; other roads are level and mountains are a backdrop. The train and aircraft are animated world scenery. Buildings have exterior detail and solid collision boundaries; walking inside shops or piloting aircraft is not part of this driving game.

## Validation

Run `npm test` for source, world, input and physics checks. Eleven physics checks cover governors, nitro, brake/reverse transitions, collision tunnelling, offroad drag and frame-rate independence. Sixteen steering checks cover forward and reverse across four headings. Expansion checks cover eight destinations, 2,924 road-clearance samples, smooth bridge ramps, moving trains/aircraft and pause behavior, plus all 13 trial gates, 77 UI elements, imports and analog input mapping. The original game flows were also checked in a real browser: launch, acceleration, braking/reverse, pause, the 120 km/h limiter, night mode, countdown and checkpoint progression. A physical controller was not available for hardware testing. A complete race and physical audio playback have not been verified.

## Research and credits

- [W3C Gamepad specification](https://www.w3.org/TR/gamepad/): standard button and axis mapping.
- [MDN: Using the Gamepad API](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API/Using_the_Gamepad_API): fresh polling, activation and connection handling.
- [MDN: requestAnimationFrame](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame): animation timestamps and variable refresh rates.
- [Three.js: Optimize Lots of Objects](https://threejs.org/manual/en/optimize-lots-of-objects.html): batching repeated scenery.
- [Three.js: Responsive Design](https://threejs.org/manual/en/responsive.html): render resolution and device pixel ratio.
- Three.js 0.180.0, MIT license, included in `dist/vendor/THREE-LICENSE.txt`.
- Barlow and Barlow Condensed by Jeremy Tribby, SIL Open Font License, included in `dist/vendor/BARLOW-LICENSE.txt`.

All gameplay code, procedural environment and vehicle geometry were created for this project.
