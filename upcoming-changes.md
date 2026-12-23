# Upcoming Changes

## Phases (current and upcoming)

New requests go in `new.md` (untracked) and are turned into phases here. Each phase's details are further down; finished phases move to "Done" at the bottom.

**Up next**

- (empty)

**Then**

- (empty)

**Later**

- 7.4 TypeScript 7: blocked until typescript-eslint supports it.

---

Phases 1-6 came from the 2026-11-03 project review; later phases from requests. Each phase passes `npm run typecheck`, `npm run lint` and `npm test`, and is checked in the running app, before it merges.

---

## Phase 1: Scientific accuracy

The app aims to be scientifically accurate (README, "Accuracy & Validation"). These items make the shipped content match the physics it describes.

- [x] **1.1 Fix the Compton scattering energy** ([scenarios/compton-scattering.json](scenarios/compton-scattering.json))
  - Problem: a 100 eV photon scattered at 45 degrees comes out at 99.994 eV, but the scenario shows 80 eV.
  - **Decision (2026-11-03): 100 keV photon scattered at 90 deg.** Computed with E' = E / (1 + (E / m_e c^2)(1 - cos θ)), m_e c^2 = 510,998.95 eV:
    - Outgoing photon: 83,633.4 eV (-16.4%), wavelength 12.40 -> 14.82 pm, direction (0, 1, 0).
    - Recoil electron: 16,366.6 eV kinetic energy at 39.9 deg below the incoming direction (on the opposite side from the photon).
  - Scale the photon trail wavelength ([PhotonTrail.ts:22](src/renderer/particles/PhotonTrail.ts#L22), currently fixed at 2000) with the photon's real wavelength, so the scattered photon's wave is visibly about 20% longer.
  - Update `scientific.narrative`, `equations` and `constants` to these numbers. Mention Compton's 1923 molybdenum X-ray experiment in the "Fun fact" text.
  - Done when: photon energies in the JSON match the Compton formula to within 0.1%.

- [x] **1.2 Show the electron recoil in Compton scattering**
  - Problem: the narrative says the electron takes momentum, but nothing moves it.
  - Fix: at the scattering event, swap the electron for a moving one (`remove` + `spawn` with a `direction`), aimed according to momentum conservation. A new `move` event in [SimulationEngine.ts](src/renderer/physics/SimulationEngine.ts) would be cleaner if this comes up again.
  - Done when: the electron moves away at the correct recoil angle after the scattering event.

- [x] **1.3 Show that time is slowed down**
  - Problem: photons move 50 fm per displayed fs ([constants.ts](src/shared/constants.ts), `VISUAL_SPEED_FM_PER_FS`). Real light covers about 3.0e8 fm per fs, so the animation is about 6 million times slower than labeled. A photon crossing 80,000 fm really takes 0.00027 fs, not 1600 fs.
  - **Decision (2026-11-03): show real time.** Keep the animation speed; the timeline shows real time = animation time x 1.668e-7 (50 / c in fm/fs), with units chosen automatically (fs / as / zs). Example: a photon crossing 80,000 fm shows 267 zs.
  - Resolved: scenarios declare `compressions` (tick spans that stand for a real duration). The timeline shows `fast-forward: <label>` while one plays and "≈" afterwards.
  - Original issue: scripted waits are not light travel. The photon-emission scenario emits at animation time 500 (83 zs real), but the real 2p lifetime is about 1.6 ns, roughly 10^13 times longer. Such gaps must be marked as compressed (for example "~1.6 ns later") instead of showing a fake real time.
  - Done when: every time on screen is either real or clearly marked as compressed.

- [x] **1.4 Draw electron clouds at the right size** ([OrbitalMesh.ts:6](src/renderer/particles/OrbitalMesh.ts#L6))
  - Problem: the cloud radius is `n^2 * a0 * 0.4`, so the 1s cloud is 21 pm wide while the scenario text says the electron is most likely found at a0 (52.9 pm). The 2p cloud (85 pm) extends past the atom outline at 53,000 fm.
  - **Decision (2026-11-03): outer surface at the 90% boundary, inner sphere at the most likely distance.** The electron is inside the outer surface 90% of the time, as in textbook orbital pictures. Remove the unexplained 0.4 and say what the sizes mean in code and in the science panel.
  - Radii in units of a0 (52.918 pm), distance from the nucleus, computed by integrating the hydrogen radial probability (averages match a0/2 * (3n^2 - l(l+1))):

    | Orbital | Most likely (inner) | 90% boundary (outer) |
    | --- | --- | --- |
    | 1s | 1.00 | 2.66 |
    | 2p | 4.00 | 7.99 |
    | 3s | 13.07 | 19.44 |
    | 3p | 12.00 | 18.39 |
    | 4p | 23.58 | 32.59 |

  - Store these as a lookup table, or compute them, with a unit test against these numbers.
  - Follow-up: the 4p cloud is about 1.72e6 fm wide (32.6x the current 53,000 fm atom outline). Resize the atom outline sphere ([SceneManager.ts](src/renderer/scene/SceneManager.ts)), the starting camera position and the camera's far distance (500,000), and check that photon start positions (-80,000 fm) are still outside the clouds.
  - Done when: cloud sizes match the table, and the hydrogen scenario text states both the most likely distance and the 90% boundary.

- [x] **1.5 List simplifications in the app**
  - Problem: the README requires approximation warnings; the UI shows none.
  - Fix: add a "Simplifications" section to the science panel in [InfoPanel.ts](src/renderer/ui/InfoPanel.ts), covering slowed time, no forces, straight-line photons, hydrogen-like energies only, round and dumbbell shapes only, and the absorption tolerance (±0.05 eV, much wider than real line widths).
  - Done when: every scenario and the sandbox show the list.

---

## Phase 2: Interaction bugs

- [x] **2.1 Clicks that miss the floor place particles at the center** ([app.ts:79-80](src/renderer/app.ts#L79-L80))
  - Problem: the code ignores `intersectPlane`'s null return value and checks a variable that is always set. Clicking above the horizon places the particle at (0, 0, 0).
  - Fix: `const hit = raycaster.ray.intersectPlane(plane, intersection); if (hit) { ... }`
  - Done when: clicking the sky does nothing.

- [x] **2.2 Rotating the camera counts as a click**
  - Problem: releasing the mouse after a drag fires `click`. Rotating with a particle type selected places a particle; rotating without one closes the particle panel.
  - Fix: record the pointer position on `pointerdown` and ignore the click if the pointer moved more than about 5 px.
  - Done when: rotating and panning never place or deselect particles.

- [x] **2.3 Make particles visible and clickable**
  - Problem: particles are 3 fm wide while the camera starts 150,000 fm or more away, so they render smaller than a pixel. Clicking one to inspect it is practically impossible. Confirmed in screenshots 2026-11-03: only labels are visible.
  - Fix: give particles a minimum size on screen (sprites with `sizeAttenuation: false`, or scale by camera distance), and raycast against that size or the labels.
  - Done when: every particle in every scenario can be seen and clicked from the starting camera position.

- [x] **2.4 The label toggle (L key) doesn't stick** ([app.ts:103-109](src/renderer/app.ts#L103-L109), [ParticleManager.ts](src/renderer/particles/ParticleManager.ts))
  - Problem: new particles, and all particles after rewinding, get visible labels even when labels are switched off.
  - Fix: keep `labelsVisible` in `ParticleManager` and apply it in `addParticle`.
  - Done when: hiding labels lasts through placing particles, rewinding and loading scenarios.

- [x] **2.6 Labels at the nucleus overlap**
  - Problem: the proton and electron labels sit at the same point (electrons are placed at the nucleus), so they draw on top of each other ("el proton s)").
  - Fix: offset the electron label to the cloud's edge, or merge co-located labels into one line.
  - Done when: every label in every scenario is readable from the starting camera position.

- [x] **2.5 Remove photons that leave the scene**
  - Problem: photons that miss keep flying and are tracked forever.
  - Fix: remove a photon once it is well past the atom outline (for example 2x its radius). Do it as a time-based rule so rewinding still works.
  - Done when: the particle count goes back down after a photon misses.

---

## Phase 3: Validation and tests

- [x] **3.1 Add a test runner**
  - Vitest fits the existing Vite setup. Add an `npm test` script and run a trivial test first to confirm the setup works.

- [x] **3.2 Unit tests for the physics**
  - `transitions.ts`: each toolbar photon energy (10.2, 12.09, 12.75, 1.89 eV) produces the expected jump; 5.0 eV produces none; the allowed shape changes are respected.
  - `SimulationEngine`: rewinding and replaying gives the same scene; sandbox placements survive rewinding; an absorption event is only recorded once.

- [x] **3.3 Check scenario files against the expected format**
  - Problem: [ScenarioLoader.ts](src/renderer/scenarios/ScenarioLoader.ts) loads the JSON with `as unknown as Scenario`, so a malformed file isn't caught.
  - Fix: a checker that runs when scenarios load, plus a test that runs it on every file in [scenarios/](scenarios/). Also check the physics: photon energies against the energy formula, and that referenced particle ids exist.
  - **Decision (2026-11-03): use zod 4** (checked 2026-11-03: v4.6.7, MIT, no runtime dependencies). Measure the bundle size before and after adding it, and write the result down here.
  - Export a JSON Schema from the zod schema and point `.vscode/settings.json` `json.schemas` at it for `scenarios/*.json`, so VS Code autocompletes and flags errors while editing scenarios.

- [x] **3.4 Stop inserting scenario text as raw HTML (SEC-05)** ([InfoPanel.ts](src/renderer/ui/InfoPanel.ts))
  - Problem: scenario text is inserted with `innerHTML`. This is safe while scenarios ship with the app, but becomes a script-injection risk once users can load their own files (planned in the README).
  - Fix: build the panel with `textContent` / `createElement`, or escape every value inserted. Must land before user-loaded scenarios are added.

---

## Phase 4: Tooling and documentation

- [x] **4.1 Upgrade ESLint 8 to ESLint 9** (ESLint 8 is no longer supported), moving to `eslint.config.mjs` and the matching typescript-eslint config. Lint results should not change.
- [x] **4.2 Review `npm audit`**: 39 warnings, all in development tools (0 in what the app ships). Fix what upgrades without breaking changes; write down the rest.
- [x] **4.3 Add a "Status" section to the README** saying what is built versus planned (forces, worker threads, save/load, measuring tools, d/f orbitals), so readers don't take the wishlist as current features.
- [x] **4.4 Bundle size warning**: `chunkSizeWarningLimit: 800` (kB) in `vite.renderer.config.mts`. Measured 2026-11-03: splitting gives three.js 569.65 kB, zod 86.73 kB, app 50.82 kB, so three.js alone stays over the 500 kB default and a split could not clear the warning. Size doesn't matter for a desktop app loading from disk.

---

## Phase 5: Sandbox editing

Chosen 2026-11-03. From the README's interaction patterns: select, delete and drag particles. Edits are recorded in the engine's event log like placements, so rewinding before an edit undoes it and playing forward redoes it. Loading a scenario again resets all edits.

- [x] **5.1 Selection**
  - Clicking a particle selects it: the label is highlighted, the marker grows, and the info panel shows it. Escape or clicking empty space clears the selection. If the selected particle stops existing (rewound before its spawn, absorbed, departed), the selection clears.

- [x] **5.2 Delete**
  - Delete or Backspace (not while typing in a control), or a Delete button in the particle panel, removes the selected particle by recording a `remove` event at the current time.
  - Done when: deleting works for every particle type, and rewinding before the deletion brings the particle back.

- [x] **5.3 Drag**
  - Dragging a marker moves that particle in the horizontal plane through it. A nucleon drags its whole nucleus and the electron clouds centered on it, so an atom moves as one. Moving particles (photons in flight, a recoiling electron) can't be dragged: their path is fixed by their start point and time.
  - The camera doesn't rotate during a particle drag. Clouds are not drag handles, otherwise a cloud filling the view would block camera rotation.
  - Movement is limited to the scenario's framed extent. On release, one `move` event per moved particle is recorded at the current time.
  - New event type `move` (`targetId`, `position`) in the types, the zod schema and the physics checker (the target must exist and must not be moving).
  - Done when: dragging moves the atom, rewinding before the drag puts it back, and a photon fired after the move is absorbed at the atom's new position.

- [x] **5.4 Tests**: engine tests for `remove` and `move` across rewinds and for absorption at a moved atom; validator tests for `move`; the Electron interaction script extended with delete and drag.

## Phase 6: Continuous integration

Chosen 2026-11-03 (recommended earlier as small and protective of phases 1-5).

- [x] **6.1 GitHub Actions** ([.github/workflows/ci.yml](.github/workflows/ci.yml)): type-check, lint, tests and web build on ubuntu, macOS and Windows with Node 22 (oldest supported) and 26 (current LTS); packaging on all three OSes for pushes to `main` and manual runs. Actions pinned to commit SHAs, read-only token, no Electron download where it isn't needed.
- [x] **6.2 Line endings**: `*.json text eol=lf` in `.gitattributes`, so the generated JSON Schema matches its snapshot test on Windows checkouts.
- [x] **6.3 README badge** for CI status.

## Phase 7: Dependencies up to date

Requested 2026-11-03: upgrade Node and bring every package current.

- [x] **7.1 Node 26.13.0 LTS** on this machine (`brew upgrade node`, from the end-of-life 25.6.1).
- [x] **7.2 Packages to latest**: Vitest 5.1.0, ESLint 10.14.0 (+ `@eslint/js` 10.0.1), three and `@types/three` 0.187.0, Electron 45.2.2, TypeScript 6.0.3. `eslint-plugin-import` (supports ESLint only up to 9) replaced by `eslint-plugin-import-x` 4.17.1.
- [x] **7.3 TypeScript 6 config**: removed the deprecated, unused `baseUrl`; `strict` is now on (the TS 6 default, set explicitly). It found one real issue: a particle with energy 0 would have shown a stray "0" in the info panel.
- [ ] **7.4 TypeScript 7** (latest is 7.0.2), on the back burner (decided 2026-11-03): little to gain (typecheck takes 1.5-1.7 s today; builds use Vite, not `tsc`). Blocked until typescript-eslint supports it (8.72.1 peer range is `>=4.8.4 <6.1.0`). Recheck on typescript-eslint releases.


## Phase 8: Scientific accuracy review

Review requested 2026-11-03 ("I don't need perfect but I don't want to miss mistakes"). Every number was recomputed; constants checked against the NIST CODATA 2022 table.

- [x] **8.1 Hydrogen levels**: `E_n = -13.598 eV / n²` from the Rydberg energy with the reduced-mass factor (was a rounded 13.6, off by 1.7 meV at n = 1, 30 times more than the simplifications text admitted). Toolbar and scenario photon energies set to the exact gaps (10.1987, 12.0874, 12.7484, 1.8887 eV); a test ties each toolbar value to its labeled transition and checks Lyman-alpha = 121.567 nm.
- [x] **8.2 Sandbox simplifications listed**: hydrogen 1s cloud for every electron (any nucleus, or none), no Pauli exclusion, clouds left behind when a proton is deleted, absorption at the 90% surface, no ionization.
- [x] **8.3 Scenario text**: helium's origin (mostly Big Bang; Earth's from alpha decay), Pauli applies to identical fermions, photons above 13.6 eV ionize, lasers use stimulated emission, 2p decay rate 6.26 × 10⁸ /s (with reduced mass), helium 90% radius 83.5 pm, deuterium gamma 2.2232 MeV after 1.3 keV deuteron recoil, deuterium is one of two fusion fuels. Tests now compute the decay rate, helium radius, Lyman-alpha energies and gamma energy and compare them with the files.
- [x] **8.4 README** overview no longer claims a "scientifically accurate simulation" of "fermion fields" for research.
- [x] **8.5 Spin display**: intrinsic spin by type (1/2 or 1), plus m_s only when a scenario sets it; validator rejects impossible projections.
- [x] **8.6 Constants** updated from CODATA 2018 to 2022 (changes of about 1e-9; nothing visible). Added the deuteron mass.
- [ ] **8.7 (Latent)** p orbitals with m = ±1 would be drawn as dumbbells; the real |ψ|² is a ring around the axis. Nothing creates m ≠ 0 yet.
- [ ] **8.8 (Latent)** Absorption from 2p always picks 3s because d clouds aren't drawn, though 2p → 3d is also allowed. Revisit with d orbitals.

## Phase 9: Timeline controls

Requested 2026-11-04.

- [x] **9.1 Buttons**: reset (start, paused), step back, play/pause, step forward, in that order. The play icon follows the engine state, so reset and scrubbing keep it right.
- [x] **9.2 Scrubber**: a slider from 0 to the scene's end (`SimulationEngine.getDuration`: the last event, or the last moving particle leaving the scene, solved from its straight path). Dragging pauses playback and resumes it on release. The end grows with sandbox edits or when playing past it.

## Phase 10: Playback end and speed

Requested 2026-11-04: "the timer continues even after the scenario has completed" and the speed slider was too sensitive.

- [x] **10.1 Stop at the end**: playback pauses at `getDuration()` (moving in reverse, at 0). Play at the end starts over. Exits get a 1-tick margin so departed particles are gone when playback stops. Step forward stops at the end too.
- [x] **10.2 Speed slider**: stops at -10x, -5x, -2x, -1x, 0, 1x, 2x with 20 even steps between each (0.05x between -2x and 2x), clickable stop labels, a readout that resets to 1x when clicked, arrow keys step one position. Negative speeds play in reverse.
- [x] **10.3 Reverse playback cost**: going back without crossing an event or a departure only moves particles along their paths instead of rebuilding the scene each frame.

## Phase 11: Speed stops and resuming

Requested 2026-11-04.

- [x] **11.1 Stops** at -2x, -1x, -.5x, -.25x, 0, .25x, .5x, 1x, 2x, 10 steps between each (0.025x near 0, 0.1x between 1x and 2x). Slider widened to 320 px so the nine labels fit.
- [x] **11.2 Play continues from the current time**: play never moves the playhead (phase 10 restarted from the start when pressed at the end; now it stays paused there, and reset or the scrubber starts over). `tick` does nothing while paused, so a paused scene cannot drift. Speed changes, paused or playing, keep the current time.
- [x] **11.3 Steady speed controls**: the readout button has a fixed width for the longest value (7 characters, checked by a test), and only the scrubber and time text may shrink, so dragging the speed no longer resizes the slider. A long fast-forward label is cut with an ellipsis (full text in its tooltip) instead of overflowing the bar.

## Phase 12: Loop and default speed

Requested 2026-11-04.

- [x] **12.1 Default speed 0.25x** (`DEFAULT_PLAYBACK_SPEED`); clicking the readout returns to it. A test ties the slider's starting position and readout in `index.html` to the constant.
- [x] **12.2 Loop toggle** (looping-arrows button after step forward), on by default: at the end playback restarts from the start, in reverse it wraps from the start to the end, and play at the end starts over. With loop off, phase 11 behavior (stop at the end, play stays put).


## Phases 13-16: Sandbox tutorial, ionization scenario, user scenarios

Requested 2026-11-04: a sandbox tutorial showing how a neutron and proton release a photon, user-made scenarios, and a scenario for "the fission of a single hydrogen atom".

Decisions (2026-11-04):
- **"Hydrogen fission" becomes hydrogen photoionization.** Fission means a heavy nucleus splitting; a hydrogen-1 nucleus is a single proton and cannot split. The user chose ionization: a photon knocks the electron out, leaving a free proton and electron.
- **Tutorial:** guided steps that highlight each control and advance when the user does the step; skippable, reopenable.
- **User scenarios:** the scene plus editable text (title, description, optional plain-language and science sections), in the built-in scenario JSON format, checked by the same validator.
- **Storage:** JSON files (desktop: file dialog; browser: download/upload) plus a "My scenarios" list in the gallery, kept in app storage on this device.
- Order: 13 (capture physics) must land before 14 (the tutorial needs it). 15 and 16 are independent.

### Phase 13: Neutron capture in the sandbox (needed by the tutorial)

The sandbox has no nuclear physics today: a placed neutron sits still and nothing happens.

- [x] **13.1 Moving neutrons**: a neutron placed while a free proton exists heads for the nearest one, as photons head for electrons. With no free proton it stays where it is placed, so nuclei can still be built by hand. (Default chosen here; easy to change.)
- [x] **13.2 Fast-forwarded approach**: a thermal neutron (2,200 m/s = 7.34 × 10⁻⁶ c) moves 0.037 fm per tick, far too slow to watch, so its approach becomes a labeled compressed span ("thermal neutron approach (2,200 m/s)") with the real time computed from the distance, as in the deuterium scenario.
- [x] **13.3 Capture rule**: on reaching a free proton (crossing time solved exactly, like photon absorption), record a new `capture` event: the neutron binds next to the proton and a 2.2232 MeV gamma ray is emitted (binding energy minus the 1.3 keV deuteron recoil, as in phase 8). The gamma direction is chosen once and stored in the event, so replay and rewind are deterministic.
- [x] **13.4 Limits shown in the simplifications list**: free protons only (n + d → tritium not modeled); one approach at a time (others stay at rest); a neutron whose proton was moved stops where its approach ended; capture is certain here, while a real slow neutron meeting a free proton is about 60 times more likely to scatter: NIST gives capture 0.3326 b and bound scattering 82.03 b, so free-proton scattering is 82.03 × (A/(A+1))² ≈ 20.5 b; gamma direction random (chosen once, stored in the event). The Deuterium Formation preset now uses the same `capture` event, so the validator checks its gamma energy too.
- [x] **13.5 Validator and tests**: schema `capture` action; the validator checks the gamma energy against the n-p binding energy and that the target is a free proton; engine tests for capture, rewind before it, and replay.

### Phase 14: Sandbox tutorial

- [x] **14.1 Step card** in the sandbox panel: (1) place a proton: highlights the p⁺ button, then the floor; (2) place a neutron: it heads for the proton; (3) press play: highlights play; (4) explains what happened (deuteron formed, 2.22 MeV gamma carries the binding energy) and links to the Deuterium Formation scenario.
- [x] **14.2 Progress from real actions**: each step completes from engine events (particle placed, capture recorded), not from clicks on the card. Skip button; "Show tutorial" button in the sandbox panel; shown automatically on the first sandbox visit (remembered in browser storage, with a fallback to showing it if storage is unavailable).
- [x] **14.3 Checks**: scripted Electron run doing the steps with real mouse input; skip and reopen.

### Phase 15: Hydrogen ionization scenario

Numbers computed 2026-11-04 (CODATA 2022, reduced-mass hydrogen):
- Threshold: 13.598 eV (91.18 nm, the Lyman limit).
- Proposed photon: 21.218 eV, the helium resonance line (58.43 nm) that photoelectron spectroscopy lamps use, so the scenario ties to a real lab technique.
- Electron kinetic energy: 7.620 eV, speed 0.00546 c (27.3 fm per tick). Leaving a 300,000 fm scene takes about 22,000 ticks (0.37 fs of real time), so its departure needs a labeled fast-forward.
- The proton recoils with the same momentum as the electron (2,791 eV/c) but at 2.97 × 10⁻⁶ c, too slow to see.

- [x] **15.1 Engine and schema**: `ionize` event (photon, electron, outgoing direction): the electron loses its orbital and leaves as a free particle with speed from its kinetic energy. The validator checks kinetic energy = photon energy - binding energy of the starting level, and that the photon reaches the threshold.
- [x] **15.2 Scenario file**: plain-language and science text with every number computed and tested (threshold, wavelength, kinetic energy, speed); electron sent along the light's polarization axis, the most likely direction for a 1s electron (cos² θ distribution). Simplifications: the direction is random in reality; the proton recoil is too slow to draw; the electron's departure is fast-forwarded.
- [x] **15.3 Sandbox ionization**: photons above the threshold ionize instead of passing through; add an ionizing energy to the toolbar list. This removes the "Ionization is not modeled" simplification.
- [x] **15.4 Tests**: validator cases (photon below threshold, wrong kinetic energy), engine replay and rewind, numbers in the text.
- [x] **15.5 Found while building**: (a) the electron does not get the whole 7.620 eV excess: the proton recoils with equal momentum and takes m_e/(m_p + m_e) of it (0.0041 eV, 891 m/s), so the electron gets 7.6156 eV; the engine and validator use this share. (b) Positions now follow real elapsed time (distance = v × real time, including fast-forwarded spans) instead of ticks, so slow particles move at their real speed and are simply shown faster inside a compressed span. This removed the old trick of drawing the deuterium neutron at c, and the validator rule "massive particles at c only inside compressions" became "massive particles need a speed below c". (c) The info panel shows slow speeds in km/s or m/s.

### Phase 16: Saving and opening scenarios

- [x] **16.1 Format**: user scenarios use the built-in JSON format; the plain-language and science sections become optional for them (built-in presets still must have them, enforced by a test). Exporting from the sandbox writes its particles and recorded events (placements, moves, deletions, absorptions, captures).
- [x] **16.2 Save form**: title, description, optional sections, entered in the panel; all text shown back with `textContent` only.
- [x] **16.3 Desktop files**: the app's first IPC. The preload exposes exactly two calls, `saveScenario(text, suggestedName)` and `openScenario()`. The main process shows the system save or open dialog (`.json` filter), writes or reads only the chosen file, and refuses files over 1 MB. No other file system access; context isolation and the page security policy stay as they are.
- [x] **16.4 Browser files**: download (Blob link) and upload (file picker), same size limit.
- [x] **16.5 Opening untrusted files**: parse, then zod schema, then physics validator; on failure, list the problems and load nothing. Opened scenarios appear like presets, with an "Edit in sandbox" button.
- [x] **16.6 My scenarios**: saved scenarios listed in the gallery from browser storage (per device, try/catch, works without it); open, edit in sandbox, delete.
- [x] **16.7 Tests and checks**: unit tests for the main-process handlers (cancel, size limit before reading, safe default name, write errors, sender checks), file names, storage, parsing, and a full sandbox export → check → reopen → replay. End to end, the built main process and preload run with only the native dialogs replaced by fixed paths (a script cannot click them); the browser path uses the DevTools protocol to answer the file picker.
- [x] **16.8 Found while building**: (a) the DOM helper set `data-*` attributes through `dataset`, which rejects hyphenated names, so the My scenarios cards threw; it now uses `setAttribute`. (b) Reopened sandbox scenes reuse ids u1, u2, ...; new placements now continue after the highest id in the file. (c) Leaving a particle's details in the sandbox went back to the gallery instead of the sandbox panel.

---

## Phase 17: Second scientific accuracy review

Review requested 2026-11-04 ("Check the project for any scientific inaccuracies"). Every number shown in the app or written in scenario text was recomputed and matched; the fixes are all wording.

- [x] **17.1 Ionization harm**: X-rays and gamma rays ionize; the UV in sunlight (about 3 to 4.4 eV) cannot, and damages DNA by direct absorption (Hydrogen Ionization, "why it matters").
- [x] **17.2 Deuterium capture**: the text no longer implies capture always happens; the scenario lists that scattering is about 60 times likelier (20.5 b vs 0.333 b) and that a 2,200 m/s neutron is a wave about 180 pm long, comparable to the 282 pm drawn atom. A test computes both numbers.
- [x] **17.3 Absorption examples**: skin warming and solar panels removed (not discrete-level absorption); stellar absorption lines added; solids absorb bands.
- [x] **17.4 Smaller wording**: the ionization fast-forward travels 500,000 fm "until well outside the picture" (the frame shows about 275,000 fm); Pauli label says electrons in one atom; "four lines, all in the Balmer series".
- [x] **17.5 Constants comment**: deuteron charge radius 2.128 fm (CODATA 2022: 2.12778 fm), was 2.14.
- [x] **17.6 README**: intro lists hydrogen ionization; the wishlist no longer calls 100 particles the most an atom has (uranium-238 has 330, the heaviest over 400).

---

## Phases 18-23: Review improvements (2026-12-21)

Planned 2026-12-21 from the project review. Bug fixes first, then performance/docs hygiene, sandbox and viewport ergonomics, orbital visuals, educational material, and repeatable E2E tests. Open decisions in Phases 19-23 will be confirmed with the user before building each phase.

### Phase 18: Bug fixes

- [x] **18.1 Ignore `L` shortcut while typing in inputs** ([shortcuts.ts](src/renderer/ui/shortcuts.ts), [app.ts](src/renderer/app.ts)): unified `keydown` routing ignores `INPUT`, `TEXTAREA`, `SELECT` and `contentEditable` targets (plus modified `L` chords), so typing `l` in the Save as scenario form does not toggle 3D particle labels.
- [x] **18.2 Guard stale sandbox `absorb` events after rewind and edit** ([SimulationEngine.ts](src/renderer/physics/SimulationEngine.ts)): `absorb` and `ionize` now require both a live photon and a bound electron within cloud reach, and sandbox edits (`addUserParticle`, `addUserNeutron`, `removeUserParticle`, `moveParticles`) prune pending auto-recorded hits and their fast-forward spans so moved or deleted atoms recompute cleanly and export valid scenarios.
- [x] **18.3 Live-update the selected particle panel** ([InfoPanel.ts](src/renderer/ui/InfoPanel.ts), [app.ts](src/renderer/app.ts)): `InfoPanel.updateParticle()` updates coordinates, spin, orbital, energy and speed in place each frame without rebuilding the panel DOM.
- [x] **18.4 Tests**: engine tests for rewinding before an `absorb`/`ionize` then deleting or moving the atom ([SimulationEngine.test.ts](src/renderer/physics/SimulationEngine.test.ts)); unit/DOM tests for `L` inside inputs ([shortcuts.test.ts](src/renderer/ui/shortcuts.test.ts)) and live-updated particle fields ([InfoPanel.test.ts](src/renderer/ui/InfoPanel.test.ts)).

### Phase 19: Performance and docs hygiene

- [x] **19.1 Reuse `PhotonTrail` buffers and skip idle frame updates** ([PhotonTrail.ts](src/renderer/particles/PhotonTrail.ts), [ParticleManager.ts](src/renderer/particles/ParticleManager.ts), [PhotonTrail.test.ts](src/renderer/particles/PhotonTrail.test.ts)): pre-allocated a fixed `Float32Array` position buffer updated in place (`needsUpdate = true`) with no per-frame `Vector3` allocations, and skip `ParticleManager.update()` when time and scene state are unchanged while paused.
- [x] **19.2 Faster `hydrogenRadii` integration** ([hydrogen.ts](src/renderer/physics/hydrogen.ts), [physics.test.ts](src/renderer/physics/physics.test.ts)): replaced the 200,000-step midpoint loop (1.6 MB `Float64Array` per `(n, l)` pair) with 4,000-step composite Simpson's rule (32 KB) plus 24-iteration golden-section peak refinement, verified to 4-5 decimal places against closed forms.
- [x] **19.3 Clean up `README.md`, `CLAUDE.md`, and version alignment** (decisions 2026-12-21):
  - [x] Moved the v0 wishlist/requirements spec out of [README.md](README.md) into [docs/roadmap.md](docs/roadmap.md) and linked it from README and CLAUDE.md.
  - [x] Removed `save/load` from the unbuilt list in [CLAUDE.md](CLAUDE.md) (built in Phase 16).
  - [x] Aligned [package.json](package.json) and [package-lock.json](package-lock.json) version to `0.3.0-beta` to match the `v0.x.y-beta` pre-release tag scheme.

### Phase 20: Sandbox property editing and viewport ergonomics

- [x] **20.1 Edit selected particle properties** ([InfoPanel.ts](src/renderer/ui/InfoPanel.ts), [SimulationEngine.ts](src/renderer/physics/SimulationEngine.ts), [Toolbar.ts](src/renderer/ui/Toolbar.ts), [scenarioSchema.ts](src/shared/scenarioSchema.ts), [validateScenario.ts](src/renderer/scenarios/validateScenario.ts)): added timestamped `edit` event (orbital `n, l, m`, photon energy, spin `m_s`), numeric `x, y, z` position editing (moving a nucleon's whole drag group), custom photon energy input in the toolbar, schema snapshot regeneration, and validator + engine tests.
- [x] **20.2 Timeline event markers and compression shading** ([Timeline.ts](src/renderer/ui/Timeline.ts), [SimulationEngine.ts](src/renderer/physics/SimulationEngine.ts), [styles.css](src/renderer/styles.css)): clickable event markers (`absorb`, `emit`, `ionize`, `capture`) with tooltips and shaded `compressions` spans overlaid on the scrubber without changing speed-slider width.
- [x] **20.3 Viewport controls and keyboard shortcuts** ([SceneManager.ts](src/renderer/scene/SceneManager.ts), [scaleBar.ts](src/renderer/scene/scaleBar.ts), [shortcuts.ts](src/renderer/ui/shortcuts.ts), [app.ts](src/renderer/app.ts)): dynamic scale bar (fm/pm/nm), top-right Labels/Reset view/`?` shortcuts controls, and `Space` (play/pause, skipping focused buttons), `←/→` (step), and `R` (reset camera) shortcuts.
- **Decision (2026-12-21)**: editing a particle's properties in the sandbox records a timestamped `edit` event at the current tick (rewinding before it undoes the edit, matching `move` and `remove`).

### Phase 21: True orbital visuals, radial nodes, and `d` orbitals

Absorbs earlier Later items 8.7 (`m = ±1` rings) and 8.8 (`2p → 3d` transitions).

- [x] **21.1 Real `|ψ_{nlm}(r, θ, φ)|²` cloud rendering** ([OrbitalMesh.ts](src/renderer/particles/OrbitalMesh.ts), [hydrogen.ts](src/renderer/physics/hydrogen.ts), [ParticleManager.ts](src/renderer/particles/ParticleManager.ts)): replaced squashed-sphere `p` lobes with deterministically sampled 3,600-point `|ψ_{nlm}|²` probability clouds (radial CDF inversion + polar `|Y_l^m|²` rejection sampling) inside a faint 90% picking shell, showing radial nodes (`2s`, `3s`, `3p`, `4s`, `4p`), toroidal `m = ±1` `p` rings (8.7), and `d` orbitals (`3d`, `4d`, `l = 2`). Orbital `edit` events now swap clouds immediately even when paused at `t = 0`.
- [x] **21.2 Enable `d` transitions** ([transitions.ts](src/renderer/physics/transitions.ts), [validateScenario.ts](src/renderer/scenarios/validateScenario.ts), [SimulationEngine.ts](src/renderer/physics/SimulationEngine.ts), [InfoPanel.ts](src/renderer/ui/InfoPanel.ts), [index.html](src/renderer/index.html)): raised `MAX_RENDERED_L` from `1` to `2`, enabled `2p → 3d` (8.8), `3p → 4d`, `3d → 4p`, and `d` orbital editing in the Particle panel, and updated the general Simplifications text and README.
- [x] **21.3 Tests and visual check**: statistical wavefunction tests (`<r>`, `<cos²θ>`, 90% radius, `2s` radial node, `3d`/`4d` closed forms in [physics.test.ts](src/renderer/physics/physics.test.ts)), [OrbitalMesh.test.ts](src/renderer/particles/OrbitalMesh.test.ts), validator/engine `d`-orbital tests, and browser visual verification of `1s`, `2s`, `2p (m = 0, +1)`, and `3d (m = 0)`.
- **Decision (2026-12-21)**: render clouds as sampled 3D probability point clouds from `|ψ_{nlm}(r, θ, φ)|²` plus a subtle 90% boundary shell for picking (shows radial nodes, `m = ±1` rings, and `3d`/`4d` lobes at 60 fps).

### Phase 22: Energy-level diagram and new teaching scenarios

- [x] **22.1 Synchronized energy-level (Grotrian) diagram** ([EnergyDiagram.ts](src/renderer/ui/EnergyDiagram.ts), [EnergyDiagram.test.ts](src/renderer/ui/EnergyDiagram.test.ts), [InfoPanel.ts](src/renderer/ui/InfoPanel.ts)): compact SVG diagram of levels `n = 1..4` and the ionization continuum in the description and sandbox panels, synced live with the active orbital, `Z` charge scaling, ionization state, and photon energy indicator arrow.
- [x] **22.2 Z-scaled hydrogen-like transitions and `He⁺` scenario** ([transitions.ts](src/renderer/physics/transitions.ts), [validateScenario.ts](src/renderer/scenarios/validateScenario.ts), [SimulationEngine.ts](src/renderer/physics/SimulationEngine.ts), [helium-ion.json](scenarios/helium-ion.json)): scaled energy levels and ionization thresholds by `Z²` when `effectiveCharge` is set, updated validator and sandbox absorption/ionization to respect `effectiveCharge`, and added the `Helium Ion (He⁺)` preset (`40.79 eV` He II Lyman-alpha, contracted 70.4 pm / 211.5 pm clouds).
- [x] **22.3 First-class Compton `scatter` event** ([types.ts](src/shared/types.ts), [scenarioSchema.ts](src/shared/scenarioSchema.ts), [SimulationEngine.ts](src/renderer/physics/SimulationEngine.ts), [validateScenario.ts](src/renderer/scenarios/validateScenario.ts), [compton-scattering.json](scenarios/compton-scattering.json)): replaced raw `remove` + `spawn` with a validated `scatter` event checking the Compton formula, energy conservation, 3D relativistic momentum conservation, and recoil speed, plus a timeline marker.
- [x] **22.4 New preset scenarios**:
  - **Balmer-Alpha Emission** ([balmer-alpha.json](scenarios/balmer-alpha.json)): `3d → 2p` visible red emission (`1.8887 eV`, `656.5 nm`, `A = 6.47 × 10⁷ s⁻¹`, `τ = 15.5 ns`, `3d` 90% radius `836 pm`).
  - **Stimulated Emission** ([stimulated-emission.json](scenarios/stimulated-emission.json)): `2p → 1s` triggered by an incoming `10.1987 eV` photon, leaving two parallel `10.1987 eV` photons.
- [x] **22.5 Tests**: all new scenario numbers computed and asserted in [scenarios.test.ts](src/renderer/scenarios/scenarios.test.ts); validator tests for `scatter` and `Z > 1` transitions; unit tests in [EnergyDiagram.test.ts](src/renderer/ui/EnergyDiagram.test.ts).
- **Decision (2026-12-21)**: kept plain Unicode text for equations in the Science panel (zero new dependencies, strict CSP safe).

### Phase 23: Repeatable end-to-end UI tests

- [x] **23.1 Choose and set up E2E runner** (`npm run test:e2e`, [playwright.config.ts](playwright.config.ts)): installed `@playwright/test` `1.66.1` (pinned exact in `devDependencies`) with `web` (reusing system Edge on Windows, Chromium elsewhere) and `electron` projects; added `src/renderer/public/favicon.svg` to clear the browser `/favicon.ico` 404.
- [x] **23.2 Automate core user flows** ([e2e/web.spec.ts](e2e/web.spec.ts), [e2e/electron.spec.ts](e2e/electron.spec.ts)): gallery and science panels, energy-level diagram, clickable timeline markers/compression/speed/loop, scale bar and viewport controls, live particle inspector and paused orbital/spin editing, delete and rewind restore, sandbox deuteron tutorial, `L` key inside form inputs, user scenario save/open/invalid rejection, and Electron preload IPC security checks.
- [x] **23.3 CI integration**: kept `npm run test:e2e` local on demand only (`CLAUDE.md` and `README.md` documented) to preserve GitHub Actions minutes.
- **Decision (2026-12-21)**: use `@playwright/test` (pinned exact in `devDependencies`, zero impact on packaged app) and run `npm run test:e2e` locally on demand only (saves GitHub Actions minutes).

## Phase 24: Expanding dipole wavefront for spontaneous emission

Spontaneous atomic emission and unpolarized nuclear gamma emission do not shoot a localized bullet along one pre-chosen ray; they emit a single-photon wavepacket spreading outward in 3D according to the transition's angular probability distribution, localizing only on detection/absorption.

- **Decisions (2026-12-21)**:
  - For spontaneous atomic emission (`Photon Emission`, `Balmer-Alpha Emission`), replace the localized ray-dot with the expanding dipole wavefront only (no sample ray-dot). Stimulated emission remains directional.
  - For nuclear capture gamma rays (`Deuterium Formation` preset and sandbox `n + p -> d + gamma`), also use an expanding spherical (`isotropic`) wavefront.
- [x] **24.1 Wavefront schema and physics validation**: add optional `wavefront` (`'dipole-pi' | 'dipole-sigma' | 'isotropic'`) on photon particles in `types.ts`, `scenarioSchema.ts`, regenerated `scenario.schema.json`, and `validateScenario.ts` (validate photon-only and `Delta m` match on `emit`).
- [x] **24.2 `DipoleWavefront` 3D renderer and `SimulationEngine` support**: build `src/renderer/particles/DipoleWavefront.ts` (vertex-colored translucent 3D shell + subtle concentric wave-crest rings weighted by `sin^2(theta)` for `dipole-pi`, `(1+cos^2(theta))/2` for `dipole-sigma`, uniform for `isotropic`, clickable for selection, expanding at `c` in real time); integrate into `ParticleManager` and `SimulationEngine` (duration, reverse/scrub, departure at `2 * extent`, sandbox `addUserNeutron` isotropic capture gamma).
- [x] **24.3 Scenarios, UI text, and simplifications**: update `photon-emission.json`, `balmer-alpha.json`, `deuterium-formation.json`, `InfoPanel.ts` (`GENERAL_SIMPLIFICATIONS`, `SANDBOX_SIMPLIFICATIONS`, and particle inspector radius/wavefront readout), and `README.md`.
- [x] **24.4 Tests and browser verification**: unit tests (`DipoleWavefront.test.ts`, `SimulationEngine.test.ts`, `scenarios.test.ts`), `typecheck`, `lint`, `web:build`, live browser visual check, and Playwright E2E checks.

## Phase 25: Logarithmic Scale Explorer foundation

An interactive logarithmic scale explorer letting students zoom smoothly from a human hand (`10^-1 m`) through cells, molecules, atoms, nuclei, and nucleons/quarks down to the experimental probe limit for fundamental fermions (`<= 10^-18 m`), without WebGL `float32` breakdown.

- **Decisions (2026-12-21)**:
  - Enter Scale Explorer via a featured card in the Scenario Gallery (alongside Sandbox), returning via the `<- Scenarios` button.
  - Use pure procedural translucent/wireframe 3D geometry for the macro, cellular, molecular, nuclear, and hadronic bands (matching Suigen's dark scientific aesthetic and reusing `OrbitalMesh` / `DipoleWavefront` at the atomic band).
  - Phase 26 will build both cross-scale reaction chains: `40K` beta decay (hand -> quark/fermion) first, then UV on skin (hand -> atom/dipole).
- [x] **25.1 Logarithmic scale math & band model (`src/renderer/scale/scaleModel.ts` + tests)**: define `s = log10(meters)` from `-1` to `-18`, the 7 scale bands (`hand`, `cell`, `molecule`, `atom`, `nucleus`, `nucleon`, `fermion`), smooth band visibility/crossfade weights and local normalized scale factors (`1` to `1000` units per band), human-readable length/time/probe-energy (`E = hc / lambda`) formatters, and per-band scientific metadata and simplifications.
- [x] **25.2 Procedural 3D scale bands (`src/renderer/scale/ScaleBands.ts` + `ScaleExplorer.ts` + tests)**: build clean procedural translucent/wireframe Three.js groups for all 7 bands (stylized hand wireframe/silhouette, eukaryotic cell with membrane/organelles/nucleus/chromatin, hydrated `K+` & DNA base-pair molecular view, real `OrbitalMesh` atom, `40K` / `4He` nucleon cluster, QCD confined proton/neutron with `uud`/`udd` valence quarks and gluon flux tubes, and `< 10^-18 m` point-like Standard Model fermion field-excitation view), mounted in their own Three.js root group and crossfaded cleanly with `s`.
- [x] **25.3 Scale Explorer UI & controls**: add the `Scale Explorer` card to `InfoPanel` gallery (with `<- Scenarios` return), logarithmic scale slider with clickable band stops + mouse-wheel zoom override while in Scale Explorer mode, live HUD (length scale `10^n m`, characteristic time scale `10^k s`, de Broglie / photon probe energy `hc / lambda`), and per-band plain-language + Science + Simplifications panel.
- [x] **25.4 Tests, docs, and browser verification**: unit tests (`scaleModel.test.ts`, `ScaleBands.test.ts`), update `e2e/web.spec.ts` (gallery card count + Scale Explorer zoom & band navigation), `README.md`, `typecheck`, `lint`, `test`, `web:build`, live browser visual inspection across all 7 bands, and Playwright E2E.

## Phase 26: Cross-scale reaction chains

Synchronized step-through and scrubbable causal chains linking macro bodies directly down to quantum/subatomic interactions, animating each step at its real length and time scale while smoothly zooming between bands.

- [x] **26.1 Reaction chain runner & UI**: step list, next/prev/play-chain controls, smooth camera/scale tweening across bands, and per-step scientific equations & constants verified by unit tests against CODATA 2022 constants.
- [x] **26.2 Chain 1: Potassium-40 (`40K -> 40Ca`) beta-minus decay in a human hand**: Hand (~4,400 Bq natural `40K` in a 70 kg body) -> skin/muscle cell `K+` ion -> hydrated `K+` ion -> `40K` atom/nucleus (`19p, 21n`) -> neutron converts to proton (`Q = 1.311 MeV`) -> quark-level weak decay (`d -> u + W^- -> e^- + anti-nu_e`, virtual `W^-` at `80.4 GeV/c^2`).
- [x] **26.3 Chain 2: UV sunlight on skin**: Sunlight on hand -> skin cell nucleus -> UV photon (`~4.5 eV`, `~275 nm` UVB/UVC) interacting with DNA base pair -> atomic electron excitation/ionization and dipole emission (`OrbitalMesh` + `DipoleWavefront`).
- [x] **26.4 Verification**: unit tests for all chain energies/rates/steps, `typecheck`, `lint`, `web:build`, live browser visual check of both chains, and Playwright E2E.

## Phase 27: Interactive energy-probe sandbox

Let students choose a probe energy from infrared (`0.1 eV`) through visible, UV, X-ray, MeV gamma, up to GeV deep-inelastic lepton scattering (`lambda = hc / E`), fire it into Scale Explorer, and watch it pass through mismatched scales until interacting at the resonant scale band.

- [x] **27.1 Energy-to-scale resonance model & probe animation**: compute exact probe wavelength `lambda = hc / E` (photons) or de Broglie wavelength (electrons), map energy ranges to resonant interaction physics (molecular vibration, valence excitation/ionization, Compton/inner-shell X-ray, nuclear photoexcitation, deep-inelastic quark scattering), and animate the probe beam + interaction response at the matching band.
- [x] **27.2 Probe UI & verification**: energy preset + custom energy controls inside Scale Explorer, live wavelength/scale indicator, unit tests, browser verification, Playwright E2E, and `README.md` update.

## Phase 28: Lighting, Fresnel shaders, volumetric waves, and readability

Graphical uplift across core physics visuals and text readability using Three.js's built-in post-processing (`EffectComposer`, `UnrealBloomPass`, `OutputPass`) and custom GLSL shaders (zero new dependencies).

- **Decisions (2026-12-22)**:
  - Luminous scientific look: ACES Filmic tone mapping, 3-point lighting, subtle thresholded bloom with a top-right `FX` toggle button, Fresnel shaders, and procedural canvas textures.
  - Execute in order: Phase 28 -> Phase 29 -> Phase 30.
- [x] **28.1 Renderer pipeline & `FX` toggle (`SceneManager.ts`, `app.ts`, `styles.css`)**: ACES Filmic tone mapping, 3-point scientific lighting (hemisphere + key + cool rim light), subtle radial depth backdrop, thresholded `UnrealBloomPass` via `EffectComposer`, and a top-right `FX` button to toggle bloom on/off cleanly (persisting in `localStorage` and keeping software-WebGL CI fast).
- [x] **28.2 Custom Fresnel GLSL shaders (`DipoleWavefront.ts`, `OrbitalMesh.ts`) & orthogonal E+B `PhotonTrail.ts`**: upgrade `DipoleWavefront` to a Fresnel + angular-intensity (`sin²θ` / `(1+cos²θ)/2` / isotropic) wave shader with flowing phase bands; upgrade `OrbitalMesh`'s 90% picking boundary to a clean grazing-angle Fresnel rim shell; upgrade `PhotonTrail` to volumetric orthogonal E-field (gold) and B-field (soft cyan) wave ribbons showing transverse electromagnetic polarization.
- [x] **28.3 Screen-space label de-overlapping & Unicode math polish (`labelLayout.ts`, `SceneManager.ts`, `scaleModel.ts`, `reactionChains.ts`, `energyProbe.ts`)**: add a lightweight post-render 2D label repulsion pass so orbiting labels separate smoothly without overlapping, and polish Scale Explorer labels/equations/badges to clean Unicode math (`10⁻¹⁸ m`, `sin²θ`, `ν̄ₑ`, `→`, `λ`, `ħ`).
- [x] **28.4 Tests & browser verification**: unit tests (`labelLayout.test.ts`, updated `DipoleWavefront.test.ts`, `PhotonTrail.test.ts`, `scaleModel.test.ts`, `reactionChains.test.ts`, `energyProbe.test.ts`), `typecheck`, `lint`, `web:build`, Playwright E2E, and live browser visual inspection.

## Phase 29: Scale Explorer 3D textures, volumetric geometry, and water-like fermion field

Replace basic wireframe/line primitives in Scale Explorer with procedural canvas textures, Fresnel materials, volumetric `TubeGeometry` strands, and a shaded water-like wave surface for the interfering fermion spacetime foam.

- [x] **29.1 Procedural texture library (`src/renderer/scale/proceduralTextures.ts`)**: deterministic canvas-generated textures (dermal holographic hex/grid, phospholipid Voronoi bilayer, nuclear pore envelope, mitochondrial cristae, subtle nucleon bump map) guarded cleanly for headless Node tests.
- [x] **29.2 Upgraded 3D scale bands (`ScaleBands.ts`)**: Fresnel holographic jointed hand, lipid-textured cell membrane + nuclear pores + cristae mitochondria, volumetric `TubeGeometry` DNA double-helix with paired nucleotide base cylinders, bump-mapped protons/neutrons, volumetric animated `TubeGeometry` gluon flux tubes between the 3-body orbiting quarks, and a translucent lit water-like shader surface (with overlaid crisp grid lines) for the interfering multi-source fermion field.
- [x] **29.3 Tests & browser verification**: unit tests, `typecheck`, `lint`, `web:build`, Playwright E2E, and live browser visual inspection of all 7 upgraded bands.

## Phase 30: Visual audit & polish across all 10 presets and Scale Explorer

- [x] **30.1 Cross-app visual sweep**: visually inspect all 10 presets + Sandbox + Scale Explorer (`Free Zoom`, `Energy Probe`, `40K Decay`, `UV on Skin`) with bloom on and off, refine bloom thresholds, label contrast/depth cues, and simplification notes (`README.md` + `InfoPanel.ts`), and run full unit + Playwright E2E (web + Electron) checks.

## Done

_Move finished items here with their commit hash._

- **Phase 1 (1.1-1.5)**: `5581ca7` on branch `phase-1-science-accuracy`. Verified with typecheck, lint and Electron screenshots of every scenario.
  - Time model: animation ticks, light moves 5,000 fm per tick (`LIGHT_SPEED_FM_PER_TICK`), so 1 tick = 1.668e-5 fs real. Photon start positions moved to ±600,000 fm, outside the 2p cloud (423,000 fm).
  - Cloud radii computed at load from the hydrogen radial functions ([physics/hydrogen.ts](src/renderer/physics/hydrogen.ts)); matches the table in 1.4.
  - Removed the "atom boundary" sphere (it marked a0, which no longer matches any drawn surface); the camera now frames each scenario's `extent`.
  - Also fixed factual errors found in the scenario text: femtometer size (was 1000x off), X-ray image contrast, how the Sun makes deuterium, "all light comes from electron drops", hydrogen abundance, the stadium comparison (was about 8x off), a description of a glow effect that does not exist, and the deuteron capture narrative.
- **Phase 2 (2.1-2.6)**: `412f0a8`. Verified with typecheck, lint and a scripted Electron run using real mouse events (12/12 checks: nucleus and cloud picking, sky click, drag with and without a selected type, label toggle across rewind, photon removal and restore on rewind, merged labels).
  - Markers are screen-space sprites (constant pixel size); the femtometer-scale spheres remain for close zoom. A bound electron has no marker: clicking its cloud selects it, and markers take priority over clouds.
  - Departure rule: a moving particle heading away from the origin beyond 2x the scenario extent is removed.
  - Also fixed: photon trails were drawn at full length even behind the point where the photon was created (visible after Compton scattering).
- **Phase 3 (3.1-3.4)**: `bf9f8da`. `npm test`: 37 tests pass. Electron interaction checks (12/12) rerun after the info panel rewrite.
  - Vitest 4.1.12, not 5.x: vitest 5 supports Node `^22.12 || ^24 || >=26`, which excludes the Node 25.6.1 on this machine. Revisit when Node is upgraded to 26.
  - zod 4.6.7 bundle cost (web build, 2026-11-03): 576.31 kB -> 667.18 kB (+90.9 kB; gzip 149.04 -> 175.46 kB, +26.4 kB). Kept: negligible for a desktop app loaded from disk. `zod/mini` is the option if size ever matters.
  - JSON Schema at [src/shared/scenario.schema.json](src/shared/scenario.schema.json), checked by a test; regenerate with `npm test -- -u`. VS Code maps it to `scenarios/*.json` in `.vscode/settings.json`.
  - Bug found by the new engine tests and fixed: absorption was checked only at sampled frame times, so seeking or stepping past a cloud (or a long frame at high speed) let a matching photon pass through. The crossing time is now solved exactly.
  - Lint rule (`no-restricted-syntax`) rejects `innerHTML`/`outerHTML` assignment.
- **Phase 4 (4.1-4.3)**: `ba00e44`. Verified typecheck, lint, 37 tests, web build, `npm run package` (darwin arm64) and a launch of the packaged app.
  - ESLint 9.39.5, not 10: eslint-plugin-import 2.32.0 supports ESLint up to 9. Lint rules were checked to still fire (unresolved import, unused variable, `any`, `innerHTML`).
  - `npm audit fix` (compatible updates only) cleared all 5 high-severity findings: 39 -> 34, all moderate. The remaining 34 trace to two packages: `minimatch` < 11.0.1 (via ESLint 9) and `glob` 9-14.0.1 (via Electron Forge 8). Fixing them needs major-version changes those tools don't support (npm's suggested "fix" downgrades to Forge 7 / ESLint 4). Dev tooling only, never shipped, and it only processes the project's own file patterns. Recheck when ESLint or Forge release updates.
- **Phase 5 (5.1-5.4)**: `8dea1d5`. `npm test`: 42 tests pass. Scripted Electron run with real mouse and key events: 10/10 phase 5 checks (select and highlight, Escape, drag moves the atom with its cloud, camera stays put during a particle drag, rewind restores the position, Delete key, Delete button, empty-space drag still free), and the 12 phase 2 checks still pass.
  - Bug caught by the Electron run before commit: releasing a drag cleared the drag state before computing the drop position, so every drag snapped back.
- **Phase 6 (6.1-6.3)**: `8bb32f9` (CI), `4ae2800` (plan). First GitHub Actions run (41740227403) passed all 9 jobs: `check` on ubuntu, macos and windows with Node 22.x and 26.x (typecheck, lint, tests, web build), and `package` on all three OSes.
- **Phase 7 (7.1-7.3)**: Node 26.13.0; typecheck, lint, 42 tests, web build (707.44 kB, gzip 182.84 kB), `npm run package` (darwin arm64) and a launch of the packaged app all pass; the scripted Electron checks pass 22/22 (12 phase 2, 10 phase 5) on three 0.187. Lint rules checked to still fire (unresolved import, `any`, unused variable, `innerHTML`).
  - `npm audit`: still 34 moderate, 0 high. All are `minimatch` < 11.0.1 (GHSA-g3hv-75wg-m249) and `glob` 9-14.0.1 (GHSA-3g3m-2fjr-6pw4) pinned inside Electron Forge 8, ESLint 10 and typescript-eslint, which are already at their latest versions. npm's suggested fix downgrades them. Dev tooling only.
  - `fsevents` install script denied in `allowScripts` (npm 11.20 asks): its prebuilt binary ships in the package, so the script isn't needed.
- **Phase 8 (8.1-8.6)**: `5cbef8c`. Typecheck, lint, 50 tests; scripted Electron checks 22/22 plus the new sandbox and energy-level panel text.
- **Phase 9 (9.1-9.2)**: `819fa1d`. Typecheck, lint, 53 tests (duration for each scenario, nothing changes after it, reset). Scripted Electron run with real mouse input: button order, scrubber range, drag to 70%, step back/forward by 10 ticks, play icon, reset, pause during scrub and resume; the 22 phase 2 and 5 checks still pass.
- **Phase 10 (10.1-10.3)**: `e38fdc2`. Typecheck, lint, 60 tests (end stop and restart, reverse playback matches seeking, speed 0, slider mapping round-trip). Scripted Electron run with real mouse and keys: 9 speed checks (end stop, restart, drag through slow and reverse speeds, arrow-key step, reverse to 0, readout reset, stop label), 8 timeline checks, and the 22 phase 2 and 5 checks.
- **Phase 11 (11.1-11.2)**: `507b3d4`. Typecheck, lint, 61 tests (stops and steps, play after pause and speed changes continues from the same time and matches seeking, end behavior). Scripted Electron run with real mouse and keys: 13 speed checks (labels, no overlap, pause holds, resume after speed change, change while playing, reverse, 0x, end stop, play at end, reverse from end, drag, arrow key), plus the 30 timeline, phase 2 and phase 5 checks.
- **11.3**: `947706e`. 62 tests. Electron, every speed position swept at 1280 and 1024 px: speed slider, readout and scrubber widths constant, longest readout not clipped, no overflow with the longest fast-forward label; speed, timeline, phase 2 and 5 checks (43) pass.
- **Phase 12 (12.1-12.2)**: `875d180`. Typecheck, lint, 67 tests (defaults, loop forward and reverse, play at the end with loop, HTML default position). Electron: 8 loop checks (defaults, highlighted stop, wraps and keeps playing, toggle off stops at the end, play at the end with and without loop, readout reset), plus speed, timeline, phase 2 and 5 checks (43).
- **Phase 13 (13.1-13.5)**: `cf9a617`. Typecheck, lint, 76 tests (capture and its real time, rewind and replay, one approach at a time, deletion mid-approach, moved proton, preset, validator energy and bound-proton checks, constants). Electron with real clicks: place proton and neutron, fast-forward label during the approach, deuteron label and 2.223 MeV gamma after, simplifications, reset; loop, speed, timeline, phase 2 and 5 checks (51) pass. Cross-sections: NIST NCNR neutron scattering lengths table (1H).
- **Phase 14 (14.1-14.3)**: `393e28b`. Typecheck, lint, 80 tests (step logic: advance, never back, skip ahead; engine tutorial facts). Electron with real clicks in a fresh session: 9 tutorial checks (first-visit card and highlight per step, done text with the computed 2.223 MeV, link to Deuterium Formation, not shown again, Show tutorial, Skip, remembered after reload); capture, loop, speed, timeline, phase 2 and 5 checks (56) pass.
- **Phase 15 (15.1-15.5)**: `c81a2ef`. Typecheck, lint, 92 tests (ticks/real-time inverse, scenario numbers in text, validator cases, scenario and sandbox ionization, real-time motion), web build. Electron: 7 ionization checks (gallery, start state, free 7.616 eV electron with fast-forward label, km/s in the panel, sandbox 21.2 eV ionizes, simplification), plus tutorial, capture, loop, speed, timeline, phase 2 and 5 checks (65). Not run in CI: GitHub Actions disabled at the user's request.
- **Phase 16 (16.1-16.8)**: `98e3f13`. Typecheck, lint, 116 tests, web build, `npm run package` and a launch of the packaged app. End to end: 11 desktop checks on the built main process and preload (bridge exposes only two calls and no Node; save with safe default name; My scenarios; invalid JSON, physics-invalid, oversized and markup files handled; reopen; edit in sandbox replays; form prefilled), 5 browser checks (download name, file picker open, invalid file, delete), and the 72 earlier checks. Not run in CI (GitHub Actions disabled).
- **Phase 17 (17.1-17.6)**: `565ee62`. Typecheck, lint, 117 tests (thermal neutron wavelength and drawn cloud size in the text), web build. Electron: 8 checks that each corrected text shows in its scenario, no console errors; earlier science panel check passes. Deuteron radius from CODATA 2022 (NIST listing via mirror). Not run in CI (GitHub Actions disabled).
- **Phase 18 (18.1-18.4)**: `c4af981` on branch `fix/phase-18-bugs`. Typecheck, lint, 126 tests (9 new: keyboard shortcuts in editable fields and modifier chords, rewind+delete/move before recorded and scripted absorption/ionization, live particle inspector updates without DOM rebuild), web build. Browser verification against Vite dev server: typing `l`/`L` in `#save-name` leaves 3D labels visible while bare `l` outside inputs toggles them; Hydrogen Ionization selected electron panel updates live across ionization and motion (`y: 0.0 -> 221500.0 -> 326875.0 fm`, `orbital` hidden, `energy`/`speed` shown), zero console errors.
- **Phase 19 (19.1-19.3)**: `5c843fe` and `77cbad3` on branch `perf/phase-19-perf-docs`. Typecheck, lint, 128 tests (`PhotonTrail.test.ts` + tightened 4-5 decimal place closed-form checks in `physics.test.ts`, runtime dropped from 78 ms to 14 ms), web build. `PhotonTrail` pre-allocates and updates one `Float32Array` buffer in place; `ParticleManager.update()` skips idle frames while paused; `hydrogenRadii` uses 4,000-step Simpson's rule (32 KB) + golden-section peak refinement; moved v0 wishlist out of `README.md` into `docs/roadmap.md`, cleaned `CLAUDE.md`, aligned `package.json`/`package-lock.json` to `0.3.0-beta`.
- **Phase 20 (20.1-20.3)**: `faee1dd` on branch `feat/phase-20-editing-ergonomics`. Typecheck, lint, 136 tests (8 new across `scaleBar.test.ts`, `shortcuts.test.ts`, `SimulationEngine.test.ts`, `scenarios.test.ts`), updated `scenario.schema.json`, web build. Browser verification against Vite dev server: `#scale-bar` (`100 pm` / `50 pm`), `#viewport-controls` (`#btn-labels`, `#btn-reset-view`, `#btn-shortcuts` + `Escape`), `#scrubber-markers` compression shading and clickable `ionize` marker jumping to tick 80, custom photon energy input toggle, `#particle-editor` orbital (`1s -> 2p`) and spin (`+1/2`) editing, `Space`/`ArrowRight` shortcuts, zero console errors.
- **Phase 21 (21.1-21.3)**: `2971d5b` on branch `feat/phase-21-orbitals`. Typecheck, lint, 148 tests (12 new across `physics.test.ts` and `OrbitalMesh.test.ts`: `<r>`, `<cos²θ>`, 90% radius, `2s` radial node, `3d`/`4d` closed forms, `2p -> 3d` / `3p -> 4d` / `3d -> 4p` transitions), web build. Browser visual verification at `127.0.0.1:5179`: confirmed `1s`, `2s` (with radial node), `2p (m = 0)` vertical dumbbell, `2p (m = +1)` equatorial toroidal ring, and `3d (m = 0)` vertical lobes + equatorial torus render immediately even while paused at `t = 0` (also fixed `setOrbital()` instant swap for `edit` events and `<select>` value sync), zero console errors.
- **Phase 22 (22.1-22.5)**: `2b1926a` on branch `feat/phase-22-diagram-scenarios`. Typecheck, lint, 162 tests (14 new across `EnergyDiagram.test.ts` and `scenarios.test.ts`), updated `scenario.schema.json`, web build. Added synchronized SVG `EnergyDiagram`, `Z²`-scaled hydrogen-like transitions, first-class validated Compton `scatter` event, and three new presets (`Helium Ion (He⁺)`, `Balmer-Alpha Emission`, `Stimulated Emission`). Browser verification at `127.0.0.1:5179`: all 10 presets render, `He⁺` Z=2 diagram updates `1s -> 2p` on marker jump, `Balmer-Alpha` shows `3d` cloud + `average 3d lifetime` span + `n=3` active, `Stimulated Emission` yields two parallel 10.2 eV photons, and `Compton Scattering` shows the pink `scatter` marker and clean recoil, zero console errors.
- **Phase 23 (23.1-23.3)**: `f154c8f` on branch `test/phase-23-e2e-playwright`. Installed `@playwright/test` `1.66.1` (pinned exact in `devDependencies`, local on demand via `npm run test:e2e`), added `playwright.config.ts`, `e2e/web.spec.ts`, `e2e/electron.spec.ts`, and `src/renderer/public/favicon.svg`. Verified `typecheck`, `lint` (0 errors, 0 warnings), 162/162 Vitest tests, `web:build`, and 5/5 Playwright E2E tests (4 web + 1 Electron, 9.1 s total, zero console/page errors).
- **Phase 24 (24.1-24.4)**: `07e64ec` on branch `feat/phase-24-dipole-wavefront`. Replaced straight-line ray photons in spontaneous atomic emission (`Photon Emission`, `Balmer-Alpha`) and nuclear capture (`Deuterium Formation` and sandbox `n + p -> d + gamma`) with expanding 3D single-photon probability wavefronts (`DipoleWavefront`: `sin²θ` for `dipole-pi`, `(1+cos²θ)/2` for `dipole-sigma`, uniform for `isotropic`) with concentric crests, contour lines, live Particle panel readout, `Delta m` validation, updated `scenario.schema.json`, updated simplifications and README (`Stimulated Emission` stays directional). Verified `typecheck`, `lint` (0 errors, 0 warnings), 168/168 Vitest tests, `web:build`, 4/4 Playwright web E2E tests, and live browser visual inspection across all four presets with zero console errors.
- **Phase 25 (25.1-25.4)**: `45db0f2` on branch `feat/phase-25-scale-explorer`. Added Logarithmic Scale Explorer mode (`scaleModel.ts`, `ScaleBands.ts`, `ScaleExplorer.ts`) spanning 17 orders of magnitude (`10^-1 m` human hand down to `<= 10^-18 m` fundamental fermions) across 7 crossfaded procedural 3D bands (wireframe hand, eukaryotic cell, hydrated `K+`/DNA helix, exact `|ψₙₗₘ|²` `OrbitalMesh` atom, `40K` nucleus, QCD nucleon with valence quarks and gluon flux tubes, and quantum-field fermion excitation) with scroll-wheel zoom, notched logarithmic slider, live length/time/`E = hc / λ` HUD, and per-band Science/Simplifications panels. Verified `typecheck`, `lint` (0 errors, 0 warnings), 174/174 Vitest tests, `web:build`, 5/5 Playwright web E2E tests, and live browser visual inspection across all 7 bands (which caught and fixed `PointsMaterial.size` normalization on the `Atom` band, soft circular dots for cell ions/QCD sea, hand finger tucking, and `.sci-constants` bullet spacing) with zero console errors.
- **Phase 26 (26.1-26.4)**: `260744f` on branch `feat/phase-26-reaction-chains`. Added cross-scale reaction chains (`reactionChains.ts`, `ReactionOverlay.ts`, chain switcher, step dots, Prev/Play/Next controls, and `Space`/arrow shortcuts inside Scale Explorer): `Potassium-40 Beta Decay` (6 steps from ~4,440 Bq natural activity in a hand down to `40K -> 40Ca`, quark `d -> u` flip, and the `2.45 am` virtual `W-*` electroweak vertex) and `UV Sunlight on Skin` (4 steps from a `280 nm` / `4.428 eV` UVB photon hitting a hand to DNA absorption and atomic `DipoleWavefront` re-emission). Verified `typecheck`, `lint` (0 errors, 0 warnings), 177/177 Vitest tests (`reactionChains.test.ts` checks all CODATA numbers and 3D overlays), `web:build`, 5/5 Playwright web E2E tests, and live browser visual inspection of both chains with zero console errors.
- **Scale Explorer labels & dynamics polish**: on branch `feat/scale-labels-motion`. Added crossfaded 3D `CSS2DObject` labels across all 7 scale bands and reaction overlays (wired to the top-right `Labels` button and `L` key), upgraded the nucleon's three valence quarks to a slow zero-COM-drift 3-body braided orbit (`threeBodyQuarkPosition`) with dynamically stretching gluon flux tubes, and upgraded the fermion quantum field / spacetime foam (`fermionFieldHeight`) to superpose circular water-like interfering ripples radiating from every quantized excitation's live position with crest-height shading. Verified `typecheck`, `lint`, 179/179 Vitest tests, `web:build`, 5/5 Playwright E2E tests, and live browser visual inspection with zero console errors.
- **Phase 27 (27.1-27.2)**: on branch `feat/phase-27-energy-probe`. Added the interactive Energy Probe sandbox (`energyProbe.ts`, `energyProbe.test.ts`, transit & 7 resonant interaction overlays in `ReactionOverlay.ts`, `ScaleExplorer.fireProbe`, and the `Energy Probe` tab in `InfoPanel.ts` with `Photon (γ)` / `Electron (e⁻)` toggle, 6 quick-fire presets from `0.4 eV IR` to `1.24 TeV e⁻`, custom energy + unit selector, exact CODATA `lambda = hc / E` and relativistic de Broglie `lambda = hc / sqrt(T^2 + 2 T m_e c^2)` readouts, and passed-through scale tracking). Verified `typecheck`, `lint` (0 errors, 0 warnings), 182/182 Vitest tests, `web:build`, 5/5 Playwright web E2E tests (which caught and fixed the form-submit focus guard in `InfoPanel.ts`), and live browser visual inspection across nuclear gamma, GeV DIS, and TeV collider probes with zero console errors.
- **Phase 28 (28.1-28.4)**: on branch `feat/phase-28-visual-pipeline`. Upgraded `SceneManager` to ACES Filmic tone mapping, 3-point scientific lighting, radial depth backdrop, and built-in thresholded `UnrealBloomPass` with a persisted top-right `FX` toggle (`#btn-fx`); upgraded `DipoleWavefront` and `OrbitalMesh` 90% shells to custom Fresnel GLSL shaders; upgraded `PhotonTrail` to volumetric orthogonal E-field (gold ribbon + line) and B-field (cyan line) electromagnetic waves; added screen-space label de-overlapping (`labelLayout.ts` + `labelLayout.test.ts`); and polished Scale Explorer powers/equations to Unicode math (`10⁻¹⁸ m`, `sin²θ`, `ν̄ₑ`, `→`, `λ`). Verified `typecheck`, `lint` (0 errors, 0 warnings), 184/184 Vitest tests, `web:build`, 5/5 Playwright web E2E tests, and live browser visual inspection with bloom on/off and zero console errors.
- **Phase 29 (29.1-29.3)**: `65243e4` on branch `feat/phase-29-scale-textures`. Added deterministic cached procedural canvas textures (`src/renderer/scale/proceduralTextures.ts`: dermal ridge grid, phospholipid Voronoi bilayer, nuclear pores, mitochondrial cristae, nucleon bump map) guarded for headless Node; upgraded all Scale Explorer bands in `ScaleBands.ts` with Fresnel holographic/membrane/nuclear/QCD shells (crossfading `uOpacity`), jointed knuckle contour rings, volumetric `TubeGeometry` DNA double helix with paired color-coded base cylinders, bump-mapped `40K` nucleons, pre-allocated volumetric 3D gluon flux tubes between the 3-body orbiting quarks, and a lit translucent water-like wave surface with dynamic vertex normals + delicate wireframe overlay for the fermion spacetime foam. Verified `typecheck`, `lint` (0 errors, 0 warnings), 185/185 Vitest tests (`ScaleBands.test.ts` checks Fresnel `uOpacity` crossfade, DNA `TubeGeometry`, animated flux tubes, and tilted water-surface normals), `web:build`, 5/5 Playwright web E2E tests, and live browser visual inspection across all 7 bands with bloom ON/OFF and zero console errors.
- **Phase 30 (30.1)**: on branch `feat/phase-30-visual-audit`. Completed full live browser visual sweep across all 10 presets, Sandbox, and Scale Explorer (`Free Zoom`, `Energy Probe`, `40K Decay`, `UV on Skin`) with bloom ON and OFF; fixed every defect caught: added wavelength-accurate visible-spectrum tinting to `DipoleWavefront` (crimson-red 656 nm Balmer-alpha, UV/gamma gold), added downward emission arrows (spontaneous + stimulated) and fixed the `Continuum` / `e⁻ freed` overlap in `EnergyDiagram`, added a pre-allocated orthogonal cyan B-field wave ribbon in `PhotonTrail`, tuned `OrbitalMesh` additive cloud opacity and `ParticleFactory` marker `depthTest: false`/`renderOrder: 5` so the red proton pops cleanly inside `1s` clouds with no white core washout, polished all remaining ASCII math strings across Scale Explorer to Unicode (`10⁻¹⁸ m`, `MeV/c²`, `µm`, `→`, `λ`, `ħ`, `⁴⁰K`, `ν̄ₑ`), updated `e2e/electron.spec.ts` card count to 12, and updated `README.md`. Verified `typecheck`, `lint` (0 errors, 0 warnings), 187/187 Vitest tests, `web:build`, 6/6 Playwright E2E tests (5 web + 1 Electron desktop), and follow-up browser visual verification with zero console/page errors.
