import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PROBE_PRESETS, evaluateProbe, probeWavelengthMeters } from './energyProbe';
import { ReactionOverlay } from './ReactionOverlay';
import { ScaleExplorer } from './ScaleExplorer';

describe('energyProbe physics', () => {
  it('computes exact CODATA photon wavelength hc / E and relativistic electron de Broglie wavelength', () => {
    // 12.3984 keV photon -> 100 pm (1 angstrom)
    expect(probeWavelengthMeters(12398.42, 'photon')).toBeCloseTo(1e-10, 14);
    // 100 keV Compton photon -> 12.398 pm
    expect(probeWavelengthMeters(100_000, 'photon') * 1e12).toBeCloseTo(12.3984, 3);
    // 100 eV electron has pc = sqrt(100^2 + 2*100*510998.95) = 10,110 eV -> lambda = 122.64 pm (~100x shorter than a 100 eV photon!)
    expect(probeWavelengthMeters(100, 'electron') * 1e12).toBeCloseTo(122.64, 1);
    expect(probeWavelengthMeters(100, 'electron')).toBeLessThan(probeWavelengthMeters(100, 'photon') / 50);
    // At 1.24 TeV (ultra-relativistic), electron and photon wavelengths converge to ~1.00 am
    expect(probeWavelengthMeters(1.24e12, 'electron') * 1e18).toBeCloseTo(1.0, 2);
    expect(probeWavelengthMeters(1.24e12, 'photon') * 1e18).toBeCloseTo(1.0, 2);
  });

  it('maps every physical energy regime to its expected resonant scale band and passed-through list', () => {
    expect(evaluateProbe(1e-4, 'photon').targetBandId).toBe('hand');
    expect(evaluateProbe(0.4, 'photon').targetBandId).toBe('molecule');
    expect(evaluateProbe(4.428, 'photon').targetBandId).toBe('atom');
    expect(evaluateProbe(100_000, 'photon').targetBandId).toBe('atom');
    const gamma = evaluateProbe(15_000_000, 'photon');
    expect(gamma.targetBandId).toBe('nucleus');
    expect(gamma.passedBandNames).toEqual(['Hand', 'Cell', 'Molecule', 'Atom']);

    const dis = evaluateProbe(10e9, 'electron');
    expect(dis.targetBandId).toBe('nucleon');
    expect(dis.passedBandNames).toEqual(['Hand', 'Cell', 'Molecule', 'Atom', 'Nucleus']);

    const tev = evaluateProbe(1.24e12, 'electron');
    expect(tev.targetBandId).toBe('fermion');
    expect(tev.passedBandNames).toHaveLength(6);
  });

  it('renders and animates both transit and hit 3D overlays for every probe preset and glides ScaleExplorer', () => {
    const root = new THREE.Group();
    const overlay = new ReactionOverlay(root);
    for (const preset of PROBE_PRESETS) {
      const res = evaluateProbe(preset.energyEv, preset.particle);
      overlay.setProbe(res, true);
      overlay.update(0.5);
      overlay.setProbe(res, false);
      for (let i = 0; i < 6; i++) overlay.update(0.5);
    }
    overlay.setProbe(null, false);
    overlay.dispose();

    const scene = new THREE.Scene();
    const explorer = new ScaleExplorer(scene);
    explorer.enter();
    explorer.fireProbe(evaluateProbe(15_000_000, 'photon'), true);
    expect(explorer.getActiveBand().id).toBe('hand'); // starts at macro edge in transit
    for (let i = 0; i < 60; i++) explorer.update(0.05);
    expect(explorer.getActiveBand().id).toBe('nucleus'); // arrives at resonant nucleus band
    explorer.dispose();
  });
});
