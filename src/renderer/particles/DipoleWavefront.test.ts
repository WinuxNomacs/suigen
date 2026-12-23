import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DipoleWavefront, wavefrontColorHex, wavefrontIntensity } from './DipoleWavefront';

describe('wavefrontIntensity', () => {
  it('computes sin^2(theta) for dipole-pi (Delta m = 0)', () => {
    expect(wavefrontIntensity('dipole-pi', 1)).toBeCloseTo(0, 8);
    expect(wavefrontIntensity('dipole-pi', -1)).toBeCloseTo(0, 8);
    expect(wavefrontIntensity('dipole-pi', 0)).toBeCloseTo(1, 8);
    expect(wavefrontIntensity('dipole-pi', 0.5)).toBeCloseTo(0.75, 8);
  });

  it('computes (1 + cos^2(theta))/2 for dipole-sigma (Delta m = +-1)', () => {
    expect(wavefrontIntensity('dipole-sigma', 1)).toBeCloseTo(1, 8);
    expect(wavefrontIntensity('dipole-sigma', -1)).toBeCloseTo(1, 8);
    expect(wavefrontIntensity('dipole-sigma', 0)).toBeCloseTo(0.5, 8);
    expect(wavefrontIntensity('dipole-sigma', 0.5)).toBeCloseTo(0.625, 8);
  });

  it('is uniform for isotropic capture gamma wavefronts', () => {
    expect(wavefrontIntensity('isotropic', 1)).toBe(1);
    expect(wavefrontIntensity('isotropic', 0)).toBe(1);
    expect(wavefrontIntensity('isotropic', -0.7)).toBe(1);
  });
});

describe('DipoleWavefront', () => {
  it('weights sphere vertex colors by angular probability, expands crests, fades, and disposes cleanly', () => {
    const scene = new THREE.Scene();
    const wf = new DipoleWavefront(scene, 'dipole-pi', 'ph1', new THREE.Vector3(0, 0, 0));

    expect(wf.group.visible).toBe(false);
    expect(wf.pickMesh.userData.particleId).toBe('ph1');

    // Pole vertices (|y| ≈ 1) have zero brightness; equatorial vertices (|y| ≈ 0) have peak brightness.
    const pos = wf.pickMesh.geometry.getAttribute('position');
    const col = wf.pickMesh.geometry.getAttribute('color');
    let maxPole = 0;
    let minEquator = Infinity;
    for (let i = 0; i < pos.count; i++) {
      const ay = Math.abs(pos.getY(i));
      const brightness = col.getX(i) + col.getY(i) + col.getZ(i);
      if (ay > 0.999) maxPole = Math.max(maxPole, brightness);
      if (ay < 0.01) minEquator = Math.min(minEquator, brightness);
    }
    expect(maxPole).toBeLessThan(1e-5);
    expect(minEquator).toBeGreaterThan(1.5);

    // At small positive radius, only the leading crest is visible; at larger radius, trailing crests appear.
    wf.update(50000, 900000, 10.1987);
    expect(wf.group.visible).toBe(true);
    expect(wf.pickMesh.scale.x).toBe(50000);
    const meshes = wf.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
    expect(meshes).toHaveLength(3);
    expect(meshes[0].visible).toBe(true);
    expect(meshes[1].visible).toBe(false);

    wf.update(300000, 900000, 10.1987);
    expect(meshes[0].visible).toBe(true);
    expect(meshes[1].visible).toBe(true);
    expect(meshes[2].visible).toBe(true);

    // Selection boosts opacity; exceeding maxRadius hides the wavefront.
    const baseOpacity = (wf.pickMesh.material as THREE.ShaderMaterial).opacity;
    wf.setSelected(true);
    expect((wf.pickMesh.material as THREE.ShaderMaterial).opacity).toBeGreaterThan(baseOpacity);

    wf.update(900001, 900000, 10.1987);
    expect(wf.group.visible).toBe(false);

    wf.dispose(scene);
    expect(scene.children).not.toContain(wf.group);
  });

  it('tints visible photons (e.g. 656 nm Balmer-alpha red) by wavelength while keeping UV/gamma gold', () => {
    const balmerRed = new THREE.Color(wavefrontColorHex(1.88865));
    expect(balmerRed.r).toBeGreaterThan(0.85);
    expect(balmerRed.g).toBeLessThan(0.35);
    expect(balmerRed.b).toBeLessThan(0.35);

    // Non-visible UV (10.2 eV) and gamma (2.22 MeV) stay symbolic photon gold
    expect(wavefrontColorHex(10.1987)).toBe(0xffdd44);
    expect(wavefrontColorHex(2_223_250)).toBe(0xffdd44);
  });
});
