import {
  ELECTRON_REST_ENERGY_EV,
  EV_TO_JOULES,
  HBAR,
  PLANCK_CONSTANT,
  SPEED_OF_LIGHT,
} from '../../shared/constants';
import { ScaleBandId } from './scaleModel';

export type ReactionChainId = 'k40-beta-decay' | 'uv-skin-dna';

export type ReactionEffectKind =
  | 'k40-hand'
  | 'k40-cell'
  | 'k40-molecule'
  | 'k40-nucleus'
  | 'k40-nucleon'
  | 'k40-fermion'
  | 'uv-hand'
  | 'uv-cell'
  | 'uv-molecule'
  | 'uv-atom';

export interface ReactionStep {
  id: string;
  bandId: ScaleBandId;
  logMeters: number;
  title: string;
  scaleText: string;
  timeText: string;
  narrative: string;
  scienceNote: string;
  equation: { label: string; tex: string };
  effect: ReactionEffectKind;
}

export interface ReactionChain {
  id: ReactionChainId;
  shortLabel: string;
  name: string;
  subtitle: string;
  summary: string;
  steps: readonly ReactionStep[];
  simplifications: readonly string[];
}

// Computed physical quantities (CODATA 2022 + nuclear data, verified by reactionChains.test.ts).
const AVOGADRO = 6.02214076e23; // exact by SI definition
const NATURAL_K_MOLAR_MASS_G = 39.0983;
const BODY_K_MASS_G = 140; // typical 70 kg adult
const K40_ISOTOPIC_FRACTION = 1.17e-4; // 0.0117% of natural potassium
const K40_HALF_LIFE_S = 1.248e9 * 365.25 * 86400; // 1.248 Gyr
const K40_BETA_Q_EV = 1.3109e6; // 1.311 MeV beta-minus endpoint (89.28% branch)
const W_BOSON_MASS_EV = 80.377e9; // 80.377 GeV/c^2 (PDG 2022/2024)
const UV_WAVELENGTH_M = 280e-9; // 280 nm UVB photon

const k40AtomsInBody = (BODY_K_MASS_G / NATURAL_K_MOLAR_MASS_G) * AVOGADRO * K40_ISOTOPIC_FRACTION;
const k40DecayRatePerS = Math.LN2 / K40_HALF_LIFE_S;
const k40BetaGamma = 1 + K40_BETA_Q_EV / ELECTRON_REST_ENERGY_EV;

export const CHAIN_PHYSICS = {
  /** Natural 40K activity in a 70 kg human body (~4,441 Bq). */
  K40_BODY_ACTIVITY_BQ: k40AtomsInBody * k40DecayRatePerS,
  /** Beta-minus endpoint energy for 40K -> 40Ca (1.3109 MeV). */
  K40_BETA_Q_MEV: K40_BETA_Q_EV / 1e6,
  /** Maximum beta electron speed as a fraction of c (~0.9598 c at 1.311 MeV). */
  K40_BETA_MAX_SPEED_C: Math.sqrt(1 - 1 / (k40BetaGamma * k40BetaGamma)),
  /** Weak-force range r_W = hbar / (m_W c) in attometers (~2.455 am = 2.455e-18 m). */
  W_BOSON_RANGE_AM: ((HBAR * SPEED_OF_LIGHT) / (W_BOSON_MASS_EV * EV_TO_JOULES)) * 1e18,
  /** Energy of a 280 nm UVB photon in eV (~4.428 eV). */
  UV_280NM_ENERGY_EV: (PLANCK_CONSTANT * SPEED_OF_LIGHT) / (UV_WAVELENGTH_M * EV_TO_JOULES),
  /** Nuclear radius of A = 40 via R = 1.2 fm * A^(1/3) (~4.10 fm). */
  K40_NUCLEAR_RADIUS_FM: 1.2 * Math.cbrt(40),
} as const;

export const REACTION_CHAINS: readonly ReactionChain[] = [
  {
    id: 'k40-beta-decay',
    shortLabel: '40K Decay',
    name: 'Potassium-40 Beta Decay',
    subtitle: 'From a living human hand down to a single quark flip',
    summary: 'Follow one of the ~4,400 natural radioactive decays happening in your body every second all the way to the weak-force quark vertex.',
    steps: [
      {
        id: 'k40-hand',
        bandId: 'hand',
        logMeters: -1,
        title: '1. Natural radioactivity in a human hand',
        scaleText: '10 cm (10^-1 m)',
        timeText: '~0.1 s',
        narrative: 'Every human body contains about 140 g of potassium, vital for nerve and muscle function. Roughly 0.0117% of it is radioactive potassium-40 (40K), producing about 4,440 decays per second across the body - dozens every second inside one hand.',
        scienceNote: 'With a 1.248 billion-year half-life, 40K is primordial: forged in supernovae before Earth formed and still decaying inside living tissue today.',
        equation: { label: 'Body 40K decay rate', tex: 'A = N * ln(2) / T_1/2 ~ 4,440 Bq' },
        effect: 'k40-hand',
      },
      {
        id: 'k40-cell',
        bandId: 'cell',
        logMeters: -5,
        title: '2. Potassium ions inside a skin cell',
        scaleText: '10 um (10^-5 m)',
        timeText: '~1 ms',
        narrative: 'Zooming 10,000x into the palm enters a single living cell. Membrane ion pumps pack roughly a billion dissolved K+ ions into the cytoplasm (~140 mM) - about 100,000 of which are 40K+ ions indistinguishable chemically from stable 39K+.',
        scienceNote: 'Because chemical behavior depends on electrons rather than nuclear neutron count, cells transport 40K+ identically to stable potassium.',
        equation: { label: 'Intracellular potassium', tex: '[K+] ~ 140 mmol/L  (~10^5 40K+ ions/cell)' },
        effect: 'k40-cell',
      },
      {
        id: 'k40-molecule',
        bandId: 'molecule',
        logMeters: -9,
        title: '3. Hydrated 40K+ ion in water',
        scaleText: '1 nm (10^-9 m)',
        timeText: '~10 fs',
        narrative: 'At the nanometer scale, one dissolved 40K+ ion sits surrounded by water molecules whose negatively polarized oxygen atoms orient toward its +1 charge. In a moment, a nuclear decay deep inside this ion will suddenly raise its charge to +2 (40Ca2+), tightening the surrounding hydration shell.',
        scienceNote: 'The nuclear decay occurs 100,000x smaller than the surrounding hydration shell and is unaffected by the water molecules around it.',
        equation: { label: 'Chemical transmutation', tex: '40K+(aq) -> 40Ca2+(aq) + e- + anti-nu_e' },
        effect: 'k40-molecule',
      },
      {
        id: 'k40-nucleus',
        bandId: 'nucleus',
        logMeters: -14.5,
        title: '4. The 40K nucleus decays to 40Ca',
        scaleText: '~4.1 fm (10^-14.5 m)',
        timeText: '~1 zs',
        narrative: 'Inside the 4.1 fm nucleus (19 protons, 21 neutrons), one neutron transforms into a proton (turning 40K into stable calcium-40: 20 protons, 20 neutrons) and ejects a relativistic beta electron plus an electron antineutrino sharing up to 1.311 MeV.',
        scienceNote: 'Beta-minus decay accounts for 89.28% of 40K decays (the rest are electron capture to 40Ar). At the 1.311 MeV endpoint, the electron leaves at 0.960 c.',
        equation: { label: 'Beta-minus decay (89.28%)', tex: '40K -> 40Ca + e- + anti-nu_e   (Q = 1.311 MeV)' },
        effect: 'k40-nucleus',
      },
      {
        id: 'k40-nucleon',
        bandId: 'nucleon',
        logMeters: -15.5,
        title: '5. A down quark flips inside the neutron',
        scaleText: '~0.3 fm (10^-15.5 m)',
        timeText: '~10 ys',
        narrative: 'Zooming inside that single decaying neutron (u, d, d) reveals what actually changed: the weak nuclear interaction flips one valence down quark (charge -1/3) into an up quark (charge +2/3), turning the neutral neutron (udd) into a +1 proton (uud).',
        scienceNote: 'Electric charge is strictly conserved: (-1/3) -> (+2/3) + (-1), with the -1 charge carried away by a virtual W- boson.',
        equation: { label: 'Valence quark flavor change', tex: 'n (u d d) -> p (u u d) + e- + anti-nu_e' },
        effect: 'k40-nucleon',
      },
      {
        id: 'k40-fermion',
        bandId: 'fermion',
        logMeters: -18,
        title: '6. Electroweak vertex at the 10^-18 m scale',
        scaleText: '~2.5 am (10^-18 m)',
        timeText: '~10^-25 s',
        narrative: 'At the fundamental fermion scale, the point-like down quark emits a virtual W- boson (mass 80.38 GeV/c^2). Because the W- is ~60,000 times heavier than the available energy, Heisenberg uncertainty restricts it to a range of just 2.45 attometers before it decays into the outgoing electron and antineutrino.',
        scienceNote: 'This enormous mass barrier is why the weak force is "weak" and why 40K lives for over a billion years instead of decaying instantaneously.',
        equation: { label: 'Weak vertex & W- range', tex: 'd -> u + W-* -> u + e- + anti-nu_e   (r_W = 2.45 am)' },
        effect: 'k40-fermion',
      },
    ],
    simplifications: [
      'The beta-decay animation replays continuously at each step; in reality a single 40K nucleus waits on average 1.8 billion years before decaying once.',
      'The 3D weak vertex at 10^-18 m illustrates the Feynman interaction topology (d -> u + W-* -> e- + anti-nu_e), not classical trajectories of point balls.',
    ],
  },
  {
    id: 'uv-skin-dna',
    shortLabel: 'UV on Skin',
    name: 'UV Sunlight on Skin',
    subtitle: 'From sunlight on a hand to DNA absorption and dipole emission',
    summary: 'Follow a single 280 nm ultraviolet photon from the surface of a hand into a cell nucleus, a DNA base pair, and an atomic electron cloud.',
    steps: [
      {
        id: 'uv-hand',
        bandId: 'hand',
        logMeters: -1,
        title: '1. Ultraviolet sunlight reaches the skin',
        scaleText: '10 cm (10^-1 m)',
        timeText: '~0.1 s',
        narrative: 'Sunlight warming a hand is a torrent of photons across many wavelengths. Most are harmless infrared and visible photons, but ultraviolet-B (UVB) photons near 280 nm carry 4.43 eV each - enough energy to trigger electronic excitations inside skin molecules.',
        scienceNote: 'By Planck\'s relation E = hc / lambda, a 280 nm photon carries 4.428 eV - more than double a red light photon (1.89 eV).',
        equation: { label: '280 nm UVB photon energy', tex: 'E = hc / 280 nm = 4.428 eV' },
        effect: 'uv-hand',
      },
      {
        id: 'uv-cell',
        bandId: 'cell',
        logMeters: -5,
        title: '2. Photon penetrates an epidermal cell',
        scaleText: '10 um (10^-5 m)',
        timeText: '~1 ms',
        narrative: 'After traveling tens of micrometers into the epidermis, the UV wave passes through a keratinocyte membrane and enters the 6 um cell nucleus where tightly coiled DNA resides.',
        scienceNote: 'Melanin pigments absorb most UV photons before they reach the nucleus, converting the electronic energy safely into heat; here we follow one that gets through.',
        equation: { label: 'Epidermal penetration', tex: 'depth ~ 50 - 100 um  (keratinocyte layer)' },
        effect: 'uv-cell',
      },
      {
        id: 'uv-molecule',
        bandId: 'molecule',
        logMeters: -9,
        title: '3. Absorption by a DNA base pair',
        scaleText: '1 nm (10^-9 m)',
        timeText: '~10 fs',
        narrative: 'At the 2.0 nm-wide DNA double helix, the 4.43 eV UV photon matches the electronic pi -> pi* absorption band of DNA bases (peaking near 260-280 nm). Absorbing it lifts a molecular bonding electron into an excited state, which usually relaxes harmlessly as heat in picoseconds - or rarely cross-links adjacent bases.',
        scienceNote: 'DNA bases evolved ultrafast non-radiative relaxation pathways (~0.5-1 ps) that dissipate >99% of absorbed UV energy before chemical damage can occur.',
        equation: { label: 'DNA UV absorption band', tex: 'lambda_peak ~ 260 - 280 nm  (E ~ 4.4 - 4.8 eV)' },
        effect: 'uv-molecule',
      },
      {
        id: 'uv-atom',
        bandId: 'atom',
        logMeters: -10,
        title: '4. Electronic excitation and dipole re-emission',
        scaleText: '100 pm (10^-10 m)',
        timeText: '~100 as',
        narrative: 'Zooming to the single-atom level illustrates the underlying quantum mechanism: an electron cloud absorbs a resonant photon to reach an excited orbital, and when it decays radiatively it releases a single-photon expanding dipole wave (sin^2 theta) - shown here with Suigen\'s exact orbital and dipole-wavefront renderer.',
        scienceNote: 'In real DNA, molecular orbitals span entire aromatic rings and mostly relax via vibrational heat rather than radiative emission; this final step uses a hydrogen-like 2p -> 1s dipole transition to show the exact quantum cloud and sin^2(theta) wavefront.',
        equation: { label: 'Electric dipole radiation pattern', tex: 'I(theta) ~ sin^2(theta)   (Delta l = +-1, Delta m = 0)' },
        effect: 'uv-atom',
      },
    ],
    simplifications: [
      'A 280 nm UV photon\'s wavelength is ~140x wider than a 2 nm DNA helix; the incoming wave beam is drawn compressed so its interaction with the cell and helix is visible.',
      'Step 4 uses a hydrogen-like 2p orbital and expanding dipole wavefront to illustrate the quantum emission mechanism; DNA base excitations live in multi-atom pi orbitals and relax predominantly into heat rather than fluorescence.',
    ],
  },
];

export function getReactionChain(id: ReactionChainId): ReactionChain | undefined {
  return REACTION_CHAINS.find(c => c.id === id);
}
