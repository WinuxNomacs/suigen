import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createOrbitalMesh, disposeOrbitalMesh, setOrbitalOpacity } from './OrbitalMesh';

describe('OrbitalMesh', () => {
  it.each([
    { n: 1, l: 0, m: 0 },
    { n: 2, l: 1, m: 1 },
    { n: 3, l: 2, m: 0 },
  ])('builds a point cloud and 90%% picking shell for %o and scales opacity cleanly', (orbital) => {
    const group = createOrbitalMesh(orbital);
    let points: THREE.Points | undefined;
    let shell: THREE.Mesh | undefined;
    group.traverse(obj => {
      if (obj instanceof THREE.Points) points = obj;
      if (obj instanceof THREE.Mesh) shell = obj;
    });
    expect(points).toBeDefined();
    expect(shell).toBeDefined();
    expect(points!.geometry.getAttribute('position').count).toBeGreaterThan(1000);
    expect(points!.geometry.getAttribute('color').count).toBe(points!.geometry.getAttribute('position').count);

    const pBase = (points!.material as THREE.PointsMaterial).opacity;
    const sBase = (shell!.material as THREE.MeshBasicMaterial).opacity;
    setOrbitalOpacity(group, 0.5);
    expect((points!.material as THREE.PointsMaterial).opacity).toBeCloseTo(pBase * 0.5, 6);
    expect((shell!.material as THREE.MeshBasicMaterial).opacity).toBeCloseTo(sBase * 0.5, 6);

    disposeOrbitalMesh(group);
  });
});
