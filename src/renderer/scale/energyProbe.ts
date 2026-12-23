import {
  ELECTRON_REST_ENERGY_EV,
  EV_TO_JOULES,
  PLANCK_CONSTANT,
  SPEED_OF_LIGHT,
} from '../../shared/constants';
import { SCALE_BANDS, ScaleBandId, formatLengthScale } from './scaleModel';

export type ProbeParticle = 'photon' | 'electron';

export type ProbeRegimeId =
  | 'radio-thermal'
  | 'infrared'
  | 'visible-uv'
  | 'xray'
  | 'gamma-nuclear'
  | 'gev-nucleon'
  | 'tev-fermion';

export interface ProbePreset {
  id: string;
  label: string;
  shortDesc: string;
  particle: ProbeParticle;
  energyEv: number;
}

export interface ProbeResult {
  particle: ProbeParticle;
  energyEv: number;
  energyText: string;
  wavelengthM: number;
  logWavelengthM: number;
  wavelengthText: string;
  regimeId: ProbeRegimeId;
  regimeName: string;
  targetBandId: ScaleBandId;
  targetBandName: string;
  targetLogMeters: number;
  passedBandNames: string[];
  interactionTitle: string;
  explanation: string;
  equation: { label: string; tex: string };
  beamColor: number;
  accentColor: number;
}

export const PROBE_PRESETS: readonly ProbePreset[] = [
  { id: 'ir', label: '0.4 eV IR', shortDesc: 'Water bond vibration', particle: 'photon', energyEv: 0.4 },
  { id: 'uv', label: '4.43 eV UV', shortDesc: 'DNA / valence excitation', particle: 'photon', energyEv: 4.428 },
  { id: 'xray', label: '100 keV X-ray', shortDesc: 'Compton / core electrons', particle: 'photon', energyEv: 100_000 },
  { id: 'gamma', label: '15 MeV \u03b3', shortDesc: 'Nuclear giant resonance', particle: 'photon', energyEv: 15_000_000 },
  { id: 'dis', label: '10 GeV e\u207b', shortDesc: 'Deep-inelastic quarks', particle: 'electron', energyEv: 10_000_000_000 },
  { id: 'tev', label: '1.24 TeV e\u207b', shortDesc: '10\u207b\u00b9\u2078 m fermion probe', particle: 'electron', energyEv: 1.24e12 },
];

export const PROBE_SIMPLIFICATIONS: readonly string[] = [
  'Real probe beams interact probabilistically (via cross-sections and mean free paths); here the probe smoothly glides through mismatched outer scales and displays the dominant resonant interaction at the matching scale.',
  'Wavelengths are computed from exact CODATA 2022 constants: \u03bb = hc / E for photons and the relativistic de Broglie wavelength \u03bb = hc / \u221a(T\u00b2 + 2 T m\u2091c\u00b2) for electrons.',
  'High-energy GeV and TeV probes create real particle showers (hadrons/jets) in detectors; the 3D view illustrates the underlying primary scattering event.',
];

const HC_EV_M = (PLANCK_CONSTANT * SPEED_OF_LIGHT) / EV_TO_JOULES; // 1.239841984e-6 eV*m

/** Exact wavelength in meters: hc / E for photons, relativistic de Broglie hc / pc for electrons. */
export function probeWavelengthMeters(energyEv: number, particle: ProbeParticle): number {
  const E = Math.max(1e-9, energyEv);
  if (particle === 'photon') {
    return HC_EV_M / E;
  }
  const pcEv = Math.sqrt(E * E + 2 * E * ELECTRON_REST_ENERGY_EV);
  return HC_EV_M / pcEv;
}

/** Formats an energy in eV with automatic SI prefix from ueV up to TeV. */
export function formatProbeEnergyEv(energyEv: number): string {
  const units: ReadonlyArray<[number, string]> = [
    [1e12, 'TeV'],
    [1e9, 'GeV'],
    [1e6, 'MeV'],
    [1e3, 'keV'],
    [1, 'eV'],
    [1e-3, 'meV'],
    [1e-6, '\u00b5eV'],
  ];
  for (const [factor, suffix] of units) {
    if (energyEv >= factor * 0.999) {
      const v = energyEv / factor;
      const num = v >= 99.95 ? v.toFixed(0) : v >= 9.995 ? v.toFixed(1) : v.toFixed(2);
      return `${num} ${suffix}`;
    }
  }
  return `${energyEv.toExponential(2)} eV`;
}

/** Formats any wavelength in meters cleanly (even beyond Scale Explorer's [-18, -1] bounds). */
export function formatWavelengthMeters(meters: number): string {
  const units: ReadonlyArray<[number, string]> = [
    [1, 'm'],
    [1e-2, 'cm'],
    [1e-3, 'mm'],
    [1e-6, '\u00b5m'],
    [1e-9, 'nm'],
    [1e-12, 'pm'],
    [1e-15, 'fm'],
    [1e-18, 'am'],
    [1e-21, 'zm'],
  ];
  for (const [factor, suffix] of units) {
    if (meters >= factor * 0.999) {
      const v = meters / factor;
      const num = v >= 99.95 ? v.toFixed(0) : v >= 9.995 ? v.toFixed(1) : v.toFixed(2);
      return `${num} ${suffix}`;
    }
  }
  return `${meters.toExponential(2)} m`;
}

function classifyRegime(energyEv: number, particle: ProbeParticle, wavelengthM: number): {
  regimeId: ProbeRegimeId;
  regimeName: string;
  targetBandId: ScaleBandId;
  interactionTitle: string;
  explanation: string;
  beamColor: number;
  accentColor: number;
} {
  if (particle === 'electron') {
    if (energyEv >= 2e11 || wavelengthM <= 6.2e-18) {
      return {
        regimeId: 'tev-fermion',
        regimeName: 'TeV Electroweak / Collider',
        targetBandId: 'fermion',
        interactionTitle: 'Point-like fermion resolution (< 10\u207b\u00b9\u2078 m)',
        explanation: 'At hundreds of GeV to TeV, the electron\'s de Broglie wavelength shrinks to ~1 attometer - resolving below quark confinement and testing whether fundamental fermions have any internal size at all.',
        beamColor: 0x66ffcc,
        accentColor: 0x88eeff,
      };
    }
    if (energyEv >= 5e8 || wavelengthM <= 2.5e-15) {
      return {
        regimeId: 'gev-nucleon',
        regimeName: 'GeV Deep-Inelastic Scattering',
        targetBandId: 'nucleon',
        interactionTitle: 'Quark & gluon scattering inside a nucleon',
        explanation: 'Just as in the historic SLAC experiments that discovered quarks, a GeV electron\'s sub-femtometer wavelength passes through tissue, atoms, and the nuclear shell to scatter directly off a single valence quark inside a proton or neutron.',
        beamColor: 0x55ffaa,
        accentColor: 0xffdd55,
      };
    }
    if (energyEv >= 2e7 || wavelengthM <= 6e-14) {
      return {
        regimeId: 'gamma-nuclear',
        regimeName: 'MeV Nuclear Electron Scattering',
        targetBandId: 'nucleus',
        interactionTitle: 'Nuclear charge-radius scattering',
        explanation: 'Tens to hundreds of MeV give an electron a few-femtometer de Broglie wavelength matching the 4.1 fm nucleus - allowing it to map proton charge distributions inside nuclei.',
        beamColor: 0xffcc44,
        accentColor: 0xff6655,
      };
    }
    if (energyEv >= 50) {
      return {
        regimeId: 'xray',
        regimeName: 'Electron Microscopy / Atomic Diffraction',
        targetBandId: 'atom',
        interactionTitle: 'Atomic-scale electron scattering',
        explanation: 'Because an electron has mass (511 keV/c\u00b2), even a modest kinetic energy produces a picometer-scale de Broglie wavelength - roughly 100\u00d7 shorter than a photon of the same energy, enabling atomic-resolution electron microscopy.',
        beamColor: 0x55ccff,
        accentColor: 0x88bbff,
      };
    }
    return {
      regimeId: 'infrared',
      regimeName: 'Low-Energy Electron-Molecule Scattering',
      targetBandId: 'molecule',
      interactionTitle: 'Molecular bond excitation',
      explanation: 'A low-energy electron carries a nanometer-to-angstrom de Broglie wavelength and transfers energy into molecular bond vibrations and outer hydration shells.',
      beamColor: 0xff8855,
      accentColor: 0xcc88ff,
    };
  }

  // Photon regimes
  if (energyEv < 0.01) {
    return {
      regimeId: 'radio-thermal',
      regimeName: 'Radio / Microwave / Far-IR',
      targetBandId: 'hand',
      interactionTitle: 'Bulk dielectric warming (non-ionizing)',
      explanation: 'Each photon carries far less energy than a chemical bond (~1-5 eV) and has a millimeter-to-meter wavelength much larger than a cell, so it cannot excite electrons or nuclei - it gently rotates water dipoles and warms bulk tissue.',
      beamColor: 0xff5544,
      accentColor: 0xffaa55,
    };
  }
  if (energyEv < 1.5) {
    return {
      regimeId: 'infrared',
      regimeName: 'Infrared (Molecular Vibration)',
      targetBandId: 'molecule',
      interactionTitle: 'Vibrational excitation of water & biomolecules',
      explanation: 'Infrared photons (0.01 to 1.5 eV) match the quantized stretching and bending frequencies of chemical bonds (like the 0.4 eV O-H stretch in water), making molecules vibrate as heat without ionizing atoms.',
      beamColor: 0xff6644,
      accentColor: 0xff9966,
    };
  }
  if (energyEv < 500) {
    return {
      regimeId: 'visible-uv',
      regimeName: 'Visible / Ultraviolet / EUV',
      targetBandId: 'atom',
      interactionTitle: 'Valence orbital excitation & photoionization',
      explanation: 'Photons from ~1.5 eV to hundreds of eV match outer atomic and molecular electron energy gaps (1.89 eV red Balmer-alpha, 4.43 eV DNA UV, 10.2 eV Lyman-alpha, >13.6 eV ionization), driving orbital jumps and dipole re-emission.',
      beamColor: 0xbb77ff,
      accentColor: 0xffdd44,
    };
  }
  if (energyEv < 500_000) {
    return {
      regimeId: 'xray',
      regimeName: 'X-Ray (Inner-Shell & Compton)',
      targetBandId: 'atom',
      interactionTitle: 'Core-electron ionization & Compton scattering',
      explanation: 'X-rays (0.5 to 500 keV) pass smoothly through soft tissue and cells to reach atomic scales (picometer wavelengths), knocking out tightly bound inner-shell electrons or Compton-scattering off electrons.',
      beamColor: 0x55ddff,
      accentColor: 0x88ccff,
    };
  }
  if (energyEv < 1.5e8) {
    return {
      regimeId: 'gamma-nuclear',
      regimeName: 'MeV Nuclear Gamma Ray',
      targetBandId: 'nucleus',
      interactionTitle: 'Nuclear photoexcitation & giant dipole resonance',
      explanation: 'MeV gamma rays carry energies matching nuclear level spacings (~1 to 30 MeV): they pass straight through tissue, cells, molecules, and electron clouds to shake the protons against the neutrons inside the 4.1 fm nucleus.',
      beamColor: 0xffdd44,
      accentColor: 0xff6655,
    };
  }
  if (energyEv < 2e11) {
    return {
      regimeId: 'gev-nucleon',
      regimeName: 'GeV High-Energy Photon',
      targetBandId: 'nucleon',
      interactionTitle: 'Quark-gluon photoproduction inside a nucleon',
      explanation: 'At GeV energies, the photon wavelength drops below the 0.84 fm proton radius, resolving individual quarks and gluons inside nucleons and creating meson/quark excitations.',
      beamColor: 0x55ffaa,
      accentColor: 0xffdd55,
    };
  }
  return {
    regimeId: 'tev-fermion',
    regimeName: 'TeV Electroweak Collider Scale',
    targetBandId: 'fermion',
    interactionTitle: 'Sub-attometer electroweak / fermion probe',
    explanation: 'At \u2265 200 GeV (and TeV collider scales), the probe wavelength shrinks toward 10\u207b\u00b9\u2078 m, probing point-like Standard Model fermions directly and exceeding the 80.4 GeV W-boson mass threshold.',
    beamColor: 0x66ffcc,
    accentColor: 0x88eeff,
  };
}

/** Computes exact probe wavelength, resonant Scale Explorer band, passed-through bands, and physics description. */
export function evaluateProbe(energyEv: number, particle: ProbeParticle): ProbeResult {
  const safeEnergy = Number.isFinite(energyEv) && energyEv > 0 ? energyEv : 10.2;
  const wavelengthM = probeWavelengthMeters(safeEnergy, particle);
  const logWavelengthM = Math.log10(wavelengthM);
  const energyText = formatProbeEnergyEv(safeEnergy);
  const wavelengthText = formatWavelengthMeters(wavelengthM);

  const regime = classifyRegime(safeEnergy, particle, wavelengthM);
  const targetIdx = SCALE_BANDS.findIndex(b => b.id === regime.targetBandId);
  const targetBand = SCALE_BANDS[targetIdx >= 0 ? targetIdx : 0];
  const passedBandNames = SCALE_BANDS.slice(0, Math.max(0, targetIdx)).map(b => b.shortLabel);

  const scaleInfo = formatLengthScale(targetBand.centerLogM);
  const equation = particle === 'photon'
    ? { label: 'Photon wavelength', tex: `\u03bb = hc / E = ${wavelengthText}  (E = ${energyText})` }
    : { label: 'Relativistic de Broglie wavelength', tex: `\u03bb = hc / \u221a(T\u00b2 + 2 T m\u2091c\u00b2) = ${wavelengthText}` };

  return {
    particle,
    energyEv: safeEnergy,
    energyText,
    wavelengthM,
    logWavelengthM,
    wavelengthText,
    regimeId: regime.regimeId,
    regimeName: regime.regimeName,
    targetBandId: targetBand.id,
    targetBandName: `${targetBand.name} (${scaleInfo.power})`,
    targetLogMeters: targetBand.centerLogM,
    passedBandNames,
    interactionTitle: regime.interactionTitle,
    explanation: regime.explanation,
    equation,
    beamColor: regime.beamColor,
    accentColor: regime.accentColor,
  };
}
