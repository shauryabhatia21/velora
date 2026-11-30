# VELORA Power Update — working milestone checkpoint

## Power update — 8 November 2026

- [x] Synchronize source and preserve checkpoint/speed-before-20261108 at 56441eae847eee62161996b0c8e126bc01d72067.
- [x] Increase the configurable speed range from 80–320 to 80–400 km/h; use 360 km/h for fresh/default settings. Existing saved limits remain adjustable and persist normally.
- [x] Stronger engine acceleration and nitro; taller seventh gear for the new top speed; stronger service brakes. Steering correction is retained.
- [x] npm test: reachable 400 km/h, nitro governor, lower-limit braking, upgraded acceleration, 400 km/h thin-wall collision, save/reload at 400, existing steering/reverse/drift/transmission/world checks.
- [x] Previous Handling release: public deployment succeeded; hosted Restore Handling and reload persistence verified. Real-time steering feel verification was limited by a throttled/disconnected browser session; no physical-controller test.
- [ ] Power release browser verification: update the current browser's test-era 100 km/h limit to 400 and turn off the test telemetry overlay when the published version loads.

Empty-road fixed-step simulation, full throttle without nitro: 0–100 km/h 1.80 s, 0–200 3.92 s, 0–300 6.74 s, 0–399 11.88 s. Prior release at its 320 km/h maximum: 2.48 / 5.76 / 11.73 s to 100 / 200 / 300. The new 400 km/h maximum is reachable and remains enforced with nitro. These are gameplay simulation measurements, not real-car data or browser performance claims.

Application changes: dist/driving.js, dist/settings.js, dist/index.html. Validation: physics-check.mjs, upgrade-check.mjs. No dependencies added. Power-specific UI values and the user's browser preference require hosted verification after deployment.

## Steering correction — 4 November 2026

- [x] Open/synchronize the existing Site, run the prior test suite, and retain checkpoint/steering-before-20261104 at c39991977e75ef3794eba61e1f9dc9695dde8563.
- [x] Reproduce the reported regression: the post-input lateral-acceleration cap saturated 20%, 50% and 100% steering into the same yaw at 100/200 km/h. The older direction-only tests could not catch this.
- [x] Limit full-lock authority before multiplying by the actual input. Preserve A/left, D/right, analog input, reverse direction, handbrake and mode differences. Smoothly reduce full-lock yaw with speed.
- [x] Faster steering release and countersteering; no instant body rotation or displacement.
- [x] Add Restore Handling in settings. Restore Sport, RWD, steering strength, deadzone, traction and ABS; preserve speed governor, graphics, paint, audio, discoveries and trial records.
- [x] Add steering-check.mjs to npm test: proportional small/half/full input at 50/100/200 km/h; turn authority; release; countersteer; all modes' strength slider; stationary/straight stability; left/right symmetry; mixed-input 30/60/120 FPS agreement. The proportionality test failed on the previous code, then passed after the correction.
- [ ] Hosted browser verification and release: record separately after deployment. Physical-controller testing remains unavailable.

Controlled-speed simulation, Sport / 100% strength / traction assist on (not an on-road lap or real-car measurement):

| Measurement | Prior release | Handling update |
| --- | ---: | ---: |
| Half-stick / full-stick yaw at 100 km/h | 100% | 50% |
| Full-lock radius at 50 km/h | 17.54 m | 10.51 m |
| Full-lock radius at 100 km/h | 70.15 m | 26.67 m |
| Full-lock radius at 200 km/h | 280.58 m | 90.03 m |
| Opposite-input yaw reversal at 100 km/h | 167 ms | 108 ms |
| Additional heading during 0.5 s after key release at 100 km/h | 8.17° | 6.14° |

Run `node steering-check.mjs --baseline` while the checkpoint branch exists to reproduce the comparison. Browser feel still needs user feedback; this remains assisted arcade handling, including in the preset named Simulation.

Modified application files: dist/driving.js, dist/main.js, dist/settings.js, dist/index.html, dist/style.css. Checks/documentation: steering-check.mjs, checks.mjs, upgrade-check.mjs, DEVELOPMENT.md. No dependencies or world assets changed. npm test now checks 85 UI IDs; other existing module/world/gate counts below are unchanged.

Existing project and public Site preserved. Baseline safety branch: checkpoint/ultimate-baseline-20261104, source 7b049179243437f7877ac8457d46d852141e7ea2.

## Delivered in this checkpoint

- Seven-speed automatic transmission with wheel/ratio-based engine RPM, upshift/downshift hysteresis, shift cooldown and brief torque interruption. HUD and synthesized engine audio use that same RPM.
- Arcade, Sport and Simulation handling profiles change steering response, grip and cornering limits. These remain simplified browser vehicle dynamics, not a full tire simulator.
- RWD/FWD/AWD selectable tuning affects power delivery and lateral traction. ABS assist preserves braking grip; disabling it reduces grip under hard braking. This is an assist model, not per-wheel ABS simulation.
- Damped sprung-body pitch and roll driven by longitudinal/lateral load. Independent wheel suspension/contact remains outstanding.
- Camera boom collision against existing solid footprints and final camera terrain clearance. Footprints lack obstacle height, so camera avoidance is intentionally conservative. Decorative meshes without colliders are not covered.
- Four graphics presets: Low (0.8 pixel-ratio cap, no shadows), Medium (1.15, 1024 shadow map), High (1.6, 2048), Ultra (2, 4096).
- Versioned settings with legacy migration, input validation, blocked-storage fallback and future-version overwrite protection. Original discoveries and time-trial best preserved.
- Optional live performance monitor: raw frame-time median/p95 over up to 300 frames, renderer draw/triangle and geometry/texture counts, startup time and JS heap when supported. Startup measures module initialization through first render, not full network navigation time.

## Architecture and audit

Buildless ES modules; bundled Three.js, procedural assets, Web Audio. DrivingModel uses 120 Hz substeps and three-circle/AABB collisions. main.js orchestrates UI/rendering/time trial/traffic. world.js composes bridge, districts, metro and airport. Existing world: 18 roads, eight destinations. No large dependencies added.

Remaining bottleneck candidates: linear collider and road-segment scans; world-wide instance batches reduce spatial culling; all regions currently resident; traffic uses constant-speed route following. Profile these before optimization. Gear/RPM HUD and audio were previously independent speed thresholds; now unified. Existing camera corrected bridge pitch but did not test buildings; now swept against solid footprints.

## Validation

npm test passes: 13 source modules, 84 UI elements, 11 original physics checks, 16 steering cases, 2,924 road samples, all eight arrivals, 13 trial gates and transport animation/pause. upgrade-check.mjs verifies RPM limits, shifting, reverse transitions, zero-dt stability, distinct profiles/drivetrains, thin-wall/diagonal camera collisions, terrain clearance and settings migration/round trip/future-version protection.

Node CPU microbenchmark, 100,000 empty-road fixed steps, median of five runs after one warmup: original 18.09 ms; updated 22.84 ms. This isolates physics CPU work and is NOT an FPS or browser performance measurement. Reproduce with node benchmark-physics.mjs while the baseline branch exists. Browser/GPU measurements and physical-controller verification are separate.

## Milestone checklist and continuation

- [x] M0: source checkpoint, architecture audit, regression baseline and CPU benchmark.
- [ ] M0 remaining: representative foreground browser/GPU baseline across multiple devices.
- [x] M1 foundation: transmission, modes, drivetrain tuning, body dynamics, camera safety and regression coverage.
- [ ] M1 remaining: per-wheel suspension/contact, richer tire model, varied vehicles, comprehensive terrain/mesh camera occlusion.
- [x] M2 foundation: four functional presets and runtime telemetry; existing PBR/clearcoat/sky/shadows retained.
- [ ] M2 remaining: measured visual/material/lighting work, supported postprocessing and quality budgets.
- [ ] M3: five-region expansion, elevation-aware terrain, navigation and streaming/LOD.
- [ ] M4: lane/intersection traffic, signals, safe gaps and density.
- [ ] M5: garage, vehicle models, ownership/customization/upgrades.
- [ ] M6: three complete festival events, opponents, credits/XP and career saves.
- [ ] M7: weather, additional audio buses and photo/cinematic features.
- [ ] M8: multi-device benchmarks, complete regression suite and final release.

Resume from this checkpoint, preserving the public audience and prior features. Complete M1/M2 verification before larger world or career changes. Do not present the entire Ultimate brief as completed.
