import { EV_TO_JOULES, PLANCK_CONSTANT, SPEED_OF_LIGHT } from '../../shared/constants';

export type ScaleBandId =
  | 'hand'
  | 'cell'
  | 'molecule'
  | 'atom'
  | 'nucleus'
  | 'nucleon'
  | 'fermion';

export interface ScaleBandEquation {
  label: string;
  tex: string;
}

export interface ScaleBand {
  id: ScaleBandId;
  shortLabel: string;
  name: string;
  title: string;
  /** Characteristic scale as log10(meters), from -1 (10 cm) down to -18 (1 am). */
  centerLogM: number;
  /** Characteristic dynamical time scale at this level as log10(seconds). */
  timeLogS: number;
  summary: string;
  whatsHere: string;
  whyItMatters: string;
  scienceNarrative: string;
  equations: ScaleBandEquation[];
  constants: string[];
  simplifications: string[];
}

export const SCALE_MIN_LOG_M = -18;
export const SCALE_MAX_LOG_M = -1;

// Ordered from macroscopic (-1) down to subatomic (-18).
export const SCALE_BANDS: readonly ScaleBand[] = [
  {
    id: 'hand',
    shortLabel: 'Hand',
    name: 'Human Hand',
    title: 'Macroscopic Living Tissue',
    centerLogM: -1,
    timeLogS: -1,
    summary: 'At ~10 cm, trillions of cells cooperate as skin, muscle, bone, and nerves.',
    whatsHere: 'A human hand spans roughly 10 to 20 centimeters and contains on the order of 10^12 cells and ~10^26 atoms. Every macroscopic sensation - warmth from sunlight, a muscle twitch, or trace natural radioactivity - is the collective outcome of quantum and chemical events far below.',
    whyItMatters: 'Every human body naturally holds roughly 140 grams of potassium, including trace radioactive potassium-40 (~4,400 decays per second), and constantly absorbs sunlight photons at the skin surface. Zooming into the palm connects everyday experience straight down to subatomic physics.',
    scienceNarrative: 'At L ~ 0.1 m, classical continuum mechanics and thermodynamics describe bulk tissue to extraordinary accuracy because quantum wavelengths (lambda = h / p) are negligible and statistical fluctuations scale as 1 / sqrt(N) with N ~ 10^26 atoms.',
    equations: [
      { label: 'Atoms in ~0.4 kg hand', tex: 'N ~ 10^25 - 10^26 atoms' },
      { label: 'Natural 40K activity (70 kg adult)', tex: 'A ~ 4,400 Bq  (0.0117% of natural K)' },
    ],
    constants: [
      'Typical palm width: ~8 - 10 cm (10^-1 m)',
      'Characteristic physiological timescale: ~0.01 - 1 s',
      'Skin epidermal thickness: ~50 - 150 um',
    ],
    simplifications: [
      'The hand is rendered as a stylized translucent anatomical silhouette centered on the palm zoom target rather than a medical-grade mesh.',
    ],
  },
  {
    id: 'cell',
    shortLabel: 'Cell',
    name: 'Eukaryotic Skin Cell',
    title: 'Living Molecular Factory',
    centerLogM: -5,
    timeLogS: -3,
    summary: 'At ~10 um, a lipid membrane encloses organelles, potassium ions, and the DNA-packed nucleus.',
    whatsHere: 'A human skin cell (keratinocyte) is roughly 10 to 30 micrometers across. Inside its thin lipid membrane sit mitochondria that generate ATP, dissolved ions (especially K+ at ~140 mM), and a central nucleus (~5-8 um) holding 2 meters of coiled DNA.',
    whyItMatters: 'Cells sit at the bridge between chemistry and life: ion pumps maintain electrical voltages across the membrane, enzymes catalyze millions of reactions per second, and UV photons or ionizing radiation that reach the nucleus can directly alter DNA bases.',
    scienceNarrative: 'At L ~ 10^-5 m, fluid flow is dominated by viscosity (low Reynolds number) and thermal diffusion (k_B T ~ 0.026 eV at 310 K) drives molecular encounters on millisecond timescales.',
    equations: [
      { label: 'Thermal energy at 310 K', tex: 'k_B T = 0.0267 eV' },
      { label: 'Intracellular K+ concentration', tex: '[K+] ~ 140 mmol/L (~10^9 K+ ions/cell)' },
    ],
    constants: [
      'Typical skin cell diameter: ~10 - 30 um (10^-5 m)',
      'Cell nucleus diameter: ~5 - 8 um',
      'Lipid bilayer thickness: ~4 - 5 nm',
    ],
    simplifications: [
      'Only major landmarks (plasma membrane, representative mitochondria, dissolved K+ ions, and the nucleus with chromatin loops) are drawn; a real cell is densely crowded with proteins and cytoskeleton.',
    ],
  },
  {
    id: 'molecule',
    shortLabel: 'Molecule',
    name: 'Biomolecules & Ions',
    title: 'Chemical Bonds and Hydration Shells',
    centerLogM: -9,
    timeLogS: -14,
    summary: 'At ~1 nm, atoms link by sharing electrons in DNA helices and surround dissolved ions like K+ with water.',
    whatsHere: 'At the nanometer scale, a DNA double helix is 2.0 nm wide with stacked base pairs spaced 0.34 nm apart. Nearby, water molecules (O-H bond 95.8 pm, H-O-H angle 104.5 deg) orient their negative oxygen ends around dissolved potassium ions (K+), forming a dynamic hydration shell.',
    whyItMatters: 'Chemical bonds (1-5 eV) and hydrogen bonds (~0.2 eV) are set entirely by quantum electron sharing. Infrared light (~0.1-0.4 eV) vibrates these bonds, while ultraviolet photons (~4-5 eV) carry enough energy to excite or break DNA bonds.',
    scienceNarrative: 'Molecular geometry emerges from the Born-Oppenheimer separation of fast electronic orbitals and slower nuclear vibrations (periods ~10-100 fs). Water has an equilibrium bond length of 95.84 pm and bond angle 104.45 deg.',
    equations: [
      { label: 'Covalent bond energy scale', tex: 'E_bond ~ 1 - 5 eV  (100 - 500 kJ/mol)' },
      { label: 'DNA double helix geometry', tex: 'diameter = 2.0 nm,  base rise = 0.34 nm' },
    ],
    constants: [
      'Water O-H bond length: 95.84 pm (0.096 nm)',
      'Water H-O-H bond angle: 104.45 deg',
      'DNA helix width: 2.0 nm (2 x 10^-9 m)',
    ],
    simplifications: [
      'Molecules are shown as rigid ball-and-stick structures around a central hydrated ion; real molecules vibrate continuously and exchange surrounding water molecules on picosecond timescales.',
    ],
  },
  {
    id: 'atom',
    shortLabel: 'Atom',
    name: 'Single Atom',
    title: 'Quantum Electron Cloud',
    centerLogM: -10,
    timeLogS: -16,
    summary: 'At ~100 pm (1 angstrom), electrons form 3D standing probability clouds around a tiny nucleus.',
    whatsHere: 'An atom is ~99.999999999999% empty space by volume: the electron probability cloud (drawn here using Suigen\'s exact |psi_{nlm}|^2 hydrogen-like sampler) spans hundreds of picometers, while the nucleus at its center is ~100,000 times smaller.',
    whyItMatters: 'Electrons occupy discrete standing-wave orbitals governed by the Schrodinger equation. Jumping between orbitals absorbs or emits photons with exact energies (eV for valence electrons, keV for inner shells), giving every element its spectral fingerprint.',
    scienceNarrative: 'Atomic sizes are set by the Bohr radius a_0 = hbar / (m_e c alpha) = 52.92 pm, and electronic binding energies by the Rydberg scale E_H = 13.60 eV. Characteristic orbital timescales are ~10^-16 s (hundreds of attoseconds).',
    equations: [
      { label: 'Bohr radius', tex: 'a_0 = 52.918 pm  (0.529 A)' },
      { label: 'Hydrogen-like levels', tex: 'E_n = -Z^2 * 13.598 eV / n^2' },
    ],
    constants: [
      'Bohr radius a_0: 52.918 pm (5.29 x 10^-11 m)',
      '2p cloud 90% boundary (H): 423 pm',
      'Atom-to-nucleus radius ratio: ~10^5',
    ],
    simplifications: [
      'Uses Suigen\'s exact hydrogen-like |psi_{nlm}|^2 point cloud (2p + 1s visualization) to illustrate atomic orbital structure; multi-electron atoms such as potassium (Z = 19) have screened shell orbitals.',
      'The central nucleus marker is drawn enlarged so it remains visible; to true scale it would be smaller than a single pixel.',
    ],
  },
  {
    id: 'nucleus',
    shortLabel: 'Nucleus',
    name: 'Atomic Nucleus',
    title: 'Protons and Neutrons Bound by the Strong Force',
    centerLogM: -14.5,
    timeLogS: -21,
    summary: 'At ~3-4 fm, protons and neutrons pack tightly together under the residual strong nuclear force.',
    whatsHere: 'Zooming 100,000 times deeper than the atom reveals the nucleus (shown here with 40 nucleons, like potassium-40: 19 protons and 21 neutrons). Positively charged protons repel electrically, but the short-range residual strong force (mediated by pions over ~1-2 fm) binds them together.',
    whyItMatters: 'Nuclear binding energies are ~MeV per nucleon - a million times larger than chemical bonds. Imbalances in proton-neutron ratios drive radioactive decay (such as 40K -> 40Ca beta decay), while fusing light nuclei powers stars.',
    scienceNarrative: 'Nuclear radii follow the empirical relation R = r_0 A^(1/3) with r_0 ~ 1.2 fm, giving R ~ 4.1 fm for A = 40 (potassium-40). Nuclear density is nearly constant at ~2.3 x 10^17 kg/m^3 across all nuclei.',
    equations: [
      { label: 'Nuclear radius scaling', tex: 'R ~ 1.2 fm * A^(1/3)  (~4.1 fm for A = 40)' },
      { label: 'Nuclear binding scale', tex: 'B / A ~ 8 MeV per nucleon' },
    ],
    constants: [
      'Femtometer: 1 fm = 10^-15 m',
      'Strong force effective range: ~1 - 2 fm',
      '40K nucleus: 19 protons, 21 neutrons (R ~ 4.1 fm)',
    ],
    simplifications: [
      'Nucleons are shown as tightly packed spheres with brief exchange links; real nucleons are quantum wavefunctions overlapping inside the nuclear potential well.',
    ],
  },
  {
    id: 'nucleon',
    shortLabel: 'Nucleon',
    name: 'Inside a Nucleon (Quarks & Gluons)',
    title: 'Quantum Chromodynamics (QCD) Confinement',
    centerLogM: -15.5,
    timeLogS: -23,
    summary: 'Inside a ~0.84 fm proton or neutron, three valence quarks swim in a dense sea of gluons and virtual quark pairs.',
    whatsHere: 'A proton (uud) or neutron (udd) is not three little marbles in empty space. Three valence quarks carrying red, green, and blue color charge constantly exchange gluons inside a boiling sea of virtual quark-antiquark pairs. That gluon field energy creates ~99% of the nucleon\'s mass.',
    whyItMatters: 'Because the strong force does not weaken with distance (color confinement), an isolated quark can never be pulled free. Meanwhile, the weak interaction can flip a single down quark into an up quark inside a neutron (d -> u + W-), turning a neutron into a proton.',
    scienceNarrative: 'The proton RMS charge radius is 0.84075 fm (CODATA 2022). Up and down current quark masses (~2.2 and ~4.7 MeV/c^2) account for only ~1% of the 938-940 MeV/c^2 nucleon mass; the remainder arises from QCD kinetic and gluon field energy.',
    equations: [
      { label: 'Proton & neutron valence content', tex: 'p = (u, u, d),   n = (u, d, d)' },
      { label: 'Proton charge radius (CODATA 2022)', tex: 'r_p = 0.84075 fm' },
    ],
    constants: [
      'Proton mass: 938.272 MeV/c^2; neutron mass: 939.565 MeV/c^2',
      'Valence quark bare masses: u ~ 2.2 MeV/c^2, d ~ 4.7 MeV/c^2',
      'QCD strong timescale: hbar / (1 GeV) ~ 6.6 x 10^-25 s',
    ],
    simplifications: [
      'Red, green, and blue colors represent QCD color charge (an abstract SU(3) quantum number), not optical colors.',
      'The cloud and flux tubes symbolize the confining gluon field and virtual sea; quarks and gluons do not have classical trajectories inside a nucleon.',
    ],
  },
  {
    id: 'fermion',
    shortLabel: 'Fermions',
    name: 'Fundamental Fermions & Fields',
    title: 'Point-Like Excitations of Quantum Fields',
    centerLogM: -18,
    timeLogS: -25,
    summary: 'At <= 10^-18 m (1 attometer), quarks, electrons, and neutrinos show no internal structure at all.',
    whatsHere: 'High-energy collider experiments (up to TeV energies, probing down to ~10^-19 m) have found zero physical radius or internal substructure for quarks, electrons, or neutrinos. In the Standard Model, each elementary fermion is a point-like quantized ripple in a field filling all of space.',
    whyItMatters: 'All ordinary matter in your hand - skin, DNA, atoms, and nuclei - reduces to just four fundamental spin-1/2 fermions (up quark, down quark, electron, electron neutrino) interacting via force-carrying bosons (gluons, photons, W/Z).',
    scienceNarrative: 'Resolving structure at length L requires momentum transfer p ~ hbar / L (energy E ~ hc / L ~ 1.24 TeV at L = 10^-18 m). Within the Standard Model, fermions are treated as local excitations of spinor fields with experimental radius limits < 10^-18 to 10^-19 m.',
    equations: [
      { label: 'Probe energy-wavelength relation', tex: 'E = hc / lambda  (~1.24 TeV at 10^-18 m)' },
      { label: 'Weak beta-decay quark vertex', tex: 'd -> u + W^- -> u + e^- + anti-nu_e' },
    ],
    constants: [
      'Experimental fermion radius bound: < 10^-18 - 10^-19 m',
      'W boson mass: 80.37 GeV/c^2 (weak range ~0.002 fm)',
      'First-generation matter fermions: u, d, e^-, nu_e (all spin 1/2)',
    ],
    simplifications: [
      'The glowing core and dashed sphere mark the experimental upper bound (< 10^-18 m), not a solid surface: elementary fermions have no known size.',
      'The rippling grid illustrates the idea of an underlying quantum field; real quantum fields exist throughout 3D space (and spacetime), not on a 2D sheet.',
    ],
  },
];

export const GENERAL_SCALE_SIMPLIFICATIONS: readonly string[] = [
  'Zooming spans 17 orders of magnitude (10^-1 m to 10^-18 m) using separate normalized local coordinate bands that crossfade cleanly so WebGL stays free of floating-point jitter.',
  'Characteristic time scales shift by ~24 orders of magnitude from the hand (~0.1 s) down to sub-nuclear processes (~10^-25 s); animations are slowed to human-viewable pace.',
  'Colors at and below the molecular scale are symbolic (element/charge/QCD color charge) because objects smaller than visible light (~400-700 nm) have no optical color.',
  'Elementary fermions (quarks, electrons, neutrinos) have no measured radius; markers at 10^-18 m represent current experimental resolution bounds.',
];

export interface BandRenderState {
  band: ScaleBand;
  /** Opacity multiplier in [0, 1]; 0 means hidden. */
  opacity: number;
  /** Local scale factor in the normalized band coordinate frame (~0.04 to ~25). */
  scale: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Clamps a logarithmic scale coordinate to the supported [SCALE_MIN_LOG_M, SCALE_MAX_LOG_M] range. */
export function clampLogMeters(logMeters: number): number {
  return Math.max(SCALE_MIN_LOG_M, Math.min(SCALE_MAX_LOG_M, logMeters));
}

/**
 * Evaluates smooth crossfade opacities and normalized local scale factors for all 7 bands at
 * `logMeters`. Only the 1 or 2 bands bracketing `logMeters` are visible, so local scales stay
 * bounded within [~0.04, ~25] and WebGL float32 precision never degrades.
 */
export function evaluateScaleBands(logMeters: number): BandRenderState[] {
  const s = clampLogMeters(logMeters);
  const n = SCALE_BANDS.length;
  const states: BandRenderState[] = SCALE_BANDS.map(band => ({ band, opacity: 0, scale: 1 }));

  // Find bracketing pair: SCALE_BANDS[i].centerLogM >= s >= SCALE_BANDS[i + 1].centerLogM.
  let idx = 0;
  for (let i = 0; i < n - 1; i++) {
    if (s <= SCALE_BANDS[i].centerLogM && s >= SCALE_BANDS[i + 1].centerLogM) {
      idx = i;
      break;
    }
  }

  const outer = SCALE_BANDS[idx];
  const inner = SCALE_BANDS[idx + 1];
  const gap = outer.centerLogM - inner.centerLogM; // positive
  const u = gap > 0 ? Math.max(0, Math.min(1, (outer.centerLogM - s) / gap)) : 0;

  // Keep per-band visual growth comfortable (up to ~16x) even across 4-decade jumps like Hand -> Cell.
  const visualDecades = Math.min(1.2, gap);
  const outerScale = Math.pow(10, u * visualDecades);
  const innerScale = Math.pow(10, (u - 1) * visualDecades);

  // Overlapping crossfade so total opacity stays >= ~0.9 through every transition.
  const outerOpacity = 1 - smoothstep(0.2, 0.85, u);
  const innerOpacity = smoothstep(0.15, 0.8, u);

  states[idx] = { band: outer, opacity: outerOpacity, scale: outerScale };
  states[idx + 1] = { band: inner, opacity: innerOpacity, scale: innerScale };
  return states;
}

/** The band whose center is closest (in log10 meters) to `logMeters`. */
export function activeScaleBand(logMeters: number): ScaleBand {
  const s = clampLogMeters(logMeters);
  let best = SCALE_BANDS[0];
  let bestDist = Infinity;
  for (const band of SCALE_BANDS) {
    const d = Math.abs(band.centerLogM - s);
    if (d < bestDist) {
      best = band;
      bestDist = d;
    }
  }
  return best;
}

/** Interpolated characteristic time exponent log10(seconds) at `logMeters`. */
export function characteristicTimeLogS(logMeters: number): number {
  const s = clampLogMeters(logMeters);
  for (let i = 0; i < SCALE_BANDS.length - 1; i++) {
    const a = SCALE_BANDS[i];
    const b = SCALE_BANDS[i + 1];
    if (s <= a.centerLogM && s >= b.centerLogM) {
      const u = (a.centerLogM - s) / (a.centerLogM - b.centerLogM);
      return a.timeLogS + u * (b.timeLogS - a.timeLogS);
    }
  }
  return SCALE_BANDS[SCALE_BANDS.length - 1].timeLogS;
}

/** Photon energy E = h * c / lambda (in eV) required to resolve wavelength lambda = 10^logMeters. */
export function probeEnergyEv(logMeters: number): number {
  const lambdaMeters = Math.pow(10, clampLogMeters(logMeters));
  return (PLANCK_CONSTANT * SPEED_OF_LIGHT) / (lambdaMeters * EV_TO_JOULES);
}

function formatScaledUnit(value: number, units: ReadonlyArray<[number, string]>): string {
  for (const [factor, suffix] of units) {
    if (value >= factor * 0.999) {
      const v = value / factor;
      const text = v >= 99.95 ? v.toFixed(0) : v >= 9.995 ? v.toFixed(1) : v.toFixed(2);
      return `${text} ${suffix}`;
    }
  }
  const [lastFactor, lastSuffix] = units[units.length - 1];
  return `${(value / lastFactor).toPrecision(2)} ${lastSuffix}`;
}

const LENGTH_UNITS: ReadonlyArray<[number, string]> = [
  [1, 'm'],
  [1e-2, 'cm'],
  [1e-3, 'mm'],
  [1e-6, '\u00b5m'],
  [1e-9, 'nm'],
  [1e-12, 'pm'],
  [1e-15, 'fm'],
  [1e-18, 'am'],
];

const TIME_UNITS: ReadonlyArray<[number, string]> = [
  [1, 's'],
  [1e-3, 'ms'],
  [1e-6, '\u00b5s'],
  [1e-9, 'ns'],
  [1e-12, 'ps'],
  [1e-15, 'fs'],
  [1e-18, 'as'],
  [1e-21, 'zs'],
  [1e-24, 'ys'],
];

const ENERGY_UNITS: ReadonlyArray<[number, string]> = [
  [1e12, 'TeV'],
  [1e9, 'GeV'],
  [1e6, 'MeV'],
  [1e3, 'keV'],
  [1, 'eV'],
  [1e-3, 'meV'],
  [1e-6, '\u00b5eV'],
];

const SUPERSCRIPTS: Record<string, string> = {
  '-': '\u207b',
  '0': '\u2070',
  '1': '\u00b9',
  '2': '\u00b2',
  '3': '\u00b3',
  '4': '\u2074',
  '5': '\u2075',
  '6': '\u2076',
  '7': '\u2077',
  '8': '\u2078',
  '9': '\u2079',
  '.': '\u00b7',
};

/** Converts an exponent string like "-14.5" to Unicode superscript "⁻¹⁴·⁵". */
export function formatPowerOfTen(exp: number): string {
  const raw = Math.abs(exp - Math.round(exp)) < 0.05 ? String(Math.round(exp)) : exp.toFixed(1);
  const sup = [...raw].map(ch => SUPERSCRIPTS[ch] ?? ch).join('');
  return `10${sup}`;
}

/** Formats a length from log10(meters) as both a human SI unit and scientific power, e.g. "100 pm (10⁻¹⁰ m)". */
export function formatLengthScale(logMeters: number): { human: string; power: string } {
  const s = clampLogMeters(logMeters);
  const meters = Math.pow(10, s);
  const human = formatScaledUnit(meters, LENGTH_UNITS);
  return { human, power: `${formatPowerOfTen(s)} m` };
}

/** Formats the characteristic dynamical time scale at `logMeters`. */
export function formatTimeScale(logMeters: number): { human: string; power: string } {
  const tExp = characteristicTimeLogS(logMeters);
  const sec = Math.pow(10, tExp);
  const human = formatScaledUnit(sec, TIME_UNITS);
  return { human, power: `${formatPowerOfTen(tExp)} s` };
}

/** Formats the probe photon energy E = hc / lambda at `logMeters`. */
export function formatProbeEnergy(logMeters: number): string {
  return formatScaledUnit(probeEnergyEv(logMeters), ENERGY_UNITS);
}

/** Converts slider position [0, 1] (left = macro Hand, right = subatomic Fermions) to log10(meters). */
export function sliderToLogMeters(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return SCALE_MAX_LOG_M + clamped * (SCALE_MIN_LOG_M - SCALE_MAX_LOG_M);
}

/** Converts log10(meters) to slider position [0, 1]. */
export function logMetersToSlider(logMeters: number): number {
  const s = clampLogMeters(logMeters);
  return (SCALE_MAX_LOG_M - s) / (SCALE_MAX_LOG_M - SCALE_MIN_LOG_M);
}
