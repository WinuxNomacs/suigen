# suigen

[![CI](https://github.com/WinuxNomacs/suigen/actions/workflows/ci.yml/badge.svg)](https://github.com/WinuxNomacs/suigen/actions/workflows/ci.yml)

## Project Overview
Electron-based desktop application that animates events inside a single atom in 3D (photon absorption and emission, hydrogen ionization, Compton scattering, deuterium formation) for teaching. The numbers it shows are computed from physical constants and every simplification is listed in the app; it is an animation of known results, not a physics simulation (no forces or fields are computed).

The name "suigen" and resulting common nickname "sui" are based on the latin term "Sui Generis" - Of its own kind; constituting a class alone.

---

## Getting Started

**Prerequisites:** [Git](https://git-scm.com) and [Node.js](https://nodejs.org) 22.13 or newer.

| OS | Install Node |
|---|---|
| Windows | `winget install OpenJS.NodeJS.LTS`, then open a new terminal |
| macOS | `brew install node` |
| Linux | your package manager, or [fnm](https://github.com/Schniz/fnm) |

Then clone and run. The first run installs dependencies and downloads Electron (~150 MB); later runs start straight away.

```bash
git clone <repo-url> suigen
cd suigen
./run.sh        # macOS / Linux
.\run.cmd       # Windows (or double-click run.cmd)
```

| Option | Effect |
|---|---|
| `--setup-only` | Install everything, don't launch |
| `--web` | Open in your browser instead of the desktop app |
| `--dev` | Open DevTools alongside the app |

**Developing on Windows with WSL:** run the app from the environment you installed in. `node_modules` contains a platform-specific Electron binary, so don't share one folder between WSL and Windows. Native Windows is faster than WSLg for 3D.

### npm scripts

| Script | Purpose |
|---|---|
| `npm start` | Launch the desktop app with hot reload |
| `npm run web` | Serve the app for a browser |
| `npm run typecheck` | Type-check with `tsc` |
| `npm run lint` | Lint with ESLint |
| `npm test` | Run the Vitest suite (physics, engine, scenario validation) |
| `npm run test:e2e` | Run the Playwright E2E suite (browser + Electron; run `npm run package` first for Electron) |
| `npm run package` | Build a runnable app in `out/` for the current OS |
| `npm run make` | Build installers (Windows: Squirrel; macOS: zip; Linux: deb/rpm, built on Linux) |

---

## Status

This is what exists today:

| Area | Built | Not yet |
|---|---|---|
| Scenarios | Ten presets (hydrogen, helium, helium ion He⁺, photon absorption, spontaneous and stimulated emission, Balmer-alpha visible red emission, hydrogen ionization, Compton scattering, deuterium formation), each with plain-language and scientific explanations, a live energy-level diagram where applicable, checked by a validator and tests | |
| Your scenarios | Save the sandbox scene with a name, description and optional text as a JSON file (desktop: system dialog; browser: download), reopen it (checked like the built-in ones), edit it in the sandbox; recent ones listed under My scenarios in the gallery | Sharing online |
| Sandbox | Place, select, drag (a nucleus moves with its clouds), edit properties (position, orbital, custom photon energy, spin) and delete protons, neutrons, electrons and photons; edits are undone by rewinding; a photon is absorbed when its energy matches a hydrogen transition; a neutron heads for a free proton and forms a deuteron, releasing a 2.22 MeV gamma ray; a guided tutorial on the first visit walks through it | |
| Scale Explorer | Logarithmic zoom (`10⁻¹ m` human hand down to `≤ 10⁻¹⁸ m` fundamental fermions) across 7 crossfaded 3D procedural bands with procedural canvas textures and Fresnel shaders (holographic dermal hand, Voronoi lipid-membrane cell with nuclear pores and cristae mitochondria, hydrated `K⁺` and volumetric `TubeGeometry` DNA helix, exact `|ψₙₗₘ|²` atom, bump-mapped `⁴⁰K` nucleus, QCD nucleon with 3-body orbiting quarks and volumetric 3D gluon flux tubes, and lit translucent water-like interfering fermion quantum field), crossfaded 3D labels, scroll-wheel and slider controls, live length/time/`E = hc / λ` HUD, animated cross-scale reaction chains (`⁴⁰K` beta decay; UV on skin), and an interactive Energy Probe sandbox (photon & relativistic electron de Broglie probes from IR to TeV) | |
| Timeline | Reset, step back, play/pause, step forward, loop (on by default); a slider with clickable event markers and fast-forward span shading (it spans from the start until the last particle leaves, and playback stops there); playback speed from -2x (reverse) to 2x, 0.25x by default, with stops at 0.25x, 0.5x and 1x each way and 0.025x steps near 0; real elapsed time; keyboard shortcuts (`Space`, arrows, `L`, `R`, `Del`, `Esc`) | |
| Viewport | ACES Filmic 3-point lighting with radial depth backdrop, toggleable thresholded bloom (`FX` button), automatic screen-space label de-overlapping, dynamic scale bar (fm/pm/nm), camera reset button, label toggle button, shortcuts popover | Measurement ruler between arbitrary points |
| Physics | Hydrogen energy levels and absorption/emission rules (s, p and d, up to n = 4); photoionization with the electron's share of the energy; neutron capture by a free proton; electron clouds sampled from exact hydrogen probability densities `|ψₙₗₘ|²` inside Fresnel 90% boundary shells (showing radial nodes and m = ±1 rings); directional photons rendered as orthogonal E (gold) and B (cyan) transverse electromagnetic wave ribbons; expanding Fresnel single-photon dipole (`sin²θ` / `(1+cos²θ)/2`, tinted by visible spectral wavelength) and isotropic wavefronts for spontaneous atomic and nuclear emission; real elapsed time | Forces (Coulomb, nuclear), field visualization, Pauli and uncertainty enforcement, f orbitals |
| Architecture | All logic in the renderer; the main process opens the window and saves/opens scenario files through the system dialog (two IPC calls, nothing else) | Worker threads |
| Accuracy | Every simplification is listed in the app's science panel | Measurement tools |

Ongoing work is tracked in [upcoming-changes.md](upcoming-changes.md). The original long-term vision and aspirational requirements list live in [docs/roadmap.md](docs/roadmap.md).
