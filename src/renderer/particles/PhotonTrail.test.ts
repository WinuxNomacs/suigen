import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { PhotonTrail, drawnWavelength } from './PhotonTrail';

describe('PhotonTrail', () => {
  it('pre-allocates and reuses one position BufferAttribute and Float32Array across updates', () => {
    const scene = new THREE.Scene();
    const trail = new PhotonTrail(scene);
    const line = scene.children[0] as THREE.Line;

    const initialAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    expect(initialAttr).toBeDefined();
    const initialArray = initialAttr!.array;

    trail.update(new THREE.Vector3(100000, 0, 0), new THREE.Vector3(1, 0, 0), 10, 100000, 200000);
    const firstVersion = initialAttr!.version;

    trail.update(new THREE.Vector3(150000, 0, 0), new THREE.Vector3(1, 0, 0), 20, 83633.4, 250000);
    const secondAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute;

    expect(secondAttr).toBe(initialAttr);
    expect(secondAttr.array).toBe(initialArray);
    expect(secondAttr.version).toBeGreaterThan(firstVersion);
    // Point 0 stays on the photon plane (x = 150000) and the last point stops at `traveled` behind it.
    expect(secondAttr.getX(0)).toBeCloseTo(150000, 5);
    expect(secondAttr.getX(secondAttr.count - 1)).toBeCloseTo(-100000, 5);
    expect(secondAttr.getY(secondAttr.count - 1)).toBeCloseTo(0, 5);
    expect(secondAttr.getZ(secondAttr.count - 1)).toBeCloseTo(0, 5);

    // Also handles a photon moving straight along +y (fallback perpendicular axis).
    trail.update(new THREE.Vector3(0, 50000, 0), new THREE.Vector3(0, 1, 0), 0, 100000, 50000);
    expect(secondAttr.getY(0)).toBeCloseTo(50000, 5);
    expect(secondAttr.getY(secondAttr.count - 1)).toBeCloseTo(0, 5);

    // Renders both orthogonal E and B wave lines plus the E-field envelope ribbon, and disposes all 3 cleanly.
    expect(scene.children).toHaveLength(3);
    trail.dispose(scene);
    expect(scene.children).toHaveLength(0);
  });

  it('scales drawn wavelength inversely with X-ray photon energy', () => {
    const before = drawnWavelength(100000);
    const after = drawnWavelength(83633.4);
    expect(after / before).toBeCloseTo(100000 / 83633.4, 4);
  });
});
