import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildAllScaleBands, fermionFieldHeight, setBandOpacity, threeBodyQuarkPosition } from './ScaleBands';
import { ScaleExplorer } from './ScaleExplorer';
import { SCALE_BANDS } from './scaleModel';

describe('ScaleBands and ScaleExplorer', () => {
  it('builds all 7 procedural bands without DOM and scales material opacities cleanly', () => {
    const bands = buildAllScaleBands();
    expect(bands.size).toBe(SCALE_BANDS.length);
    for (const def of SCALE_BANDS) {
      const built = bands.get(def.id);
      expect(built).toBeDefined();
      expect(built!.group.children.length).toBeGreaterThan(0);

      setBandOpacity(built!.group, 0);
      expect(built!.group.visible).toBe(false);

      setBandOpacity(built!.group, 0.5);
      expect(built!.group.visible).toBe(true);
      built!.group.traverse(obj => {
        if (obj instanceof THREE.Points && obj.material instanceof THREE.PointsMaterial) {
          // Point sizes must be normalized to the ~100-unit band frame (never raw femtometer sizes).
          expect(obj.material.size).toBeGreaterThan(0.5);
          expect(obj.material.size).toBeLessThan(20);
        }
      });
      built!.animate?.(1.25);
      built!.dispose();
    }
  });

  it('enters, glides to bands, zooms with wheel, exits, and disposes cleanly', () => {
    const scene = new THREE.Scene();
    const explorer = new ScaleExplorer(scene);
    const changes: string[] = [];
    explorer.setOnChange((_s, band) => changes.push(band.id));

    expect(explorer.isActive()).toBe(false);
    expect(explorer.root.visible).toBe(false);

    explorer.enter();
    expect(explorer.isActive()).toBe(true);
    expect(explorer.root.visible).toBe(true);
    expect(explorer.getActiveBand().id).toBe('hand');

    // Jump smoothly to nucleon and advance animation frames
    explorer.jumpToBand('nucleon');
    for (let i = 0; i < 40; i++) explorer.update(0.05);
    expect(explorer.getActiveBand().id).toBe('nucleon');
    expect(explorer.getLogMeters()).toBeCloseTo(-15.5, 1);

    // Wheel up (negative deltaY) zooms deeper toward fermion scale
    const before = explorer.getLogMeters();
    explorer.zoomByWheel(-120);
    for (let i = 0; i < 20; i++) explorer.update(0.05);
    expect(explorer.getLogMeters()).toBeLessThan(before);

    explorer.exit();
    expect(explorer.isActive()).toBe(false);
    expect(explorer.root.visible).toBe(false);
    expect(changes).toContain('hand');
    expect(changes).toContain('nucleon');

    explorer.dispose();
    expect(scene.children).not.toContain(explorer.root);
  });

  it('keeps the 3-body quark orbit centered at (0,0,0), non-colliding, and inside the confining bag', () => {
    const start0 = threeBodyQuarkPosition(0, 0);
    const later0 = threeBodyQuarkPosition(0, 3.5);
    expect(Math.hypot(later0.x - start0.x, later0.y - start0.y, later0.z - start0.z)).toBeGreaterThan(20);

    for (let t = 0; t <= 16; t += 0.5) {
      const pts = [threeBodyQuarkPosition(0, t), threeBodyQuarkPosition(1, t), threeBodyQuarkPosition(2, t)];
      // Exact zero center-of-mass drift
      expect(pts[0].x + pts[1].x + pts[2].x).toBeCloseTo(0, 6);
      expect(pts[0].y + pts[1].y + pts[2].y).toBeCloseTo(0, 6);
      expect(pts[0].z + pts[1].z + pts[2].z).toBeCloseTo(0, 6);
      // Confined inside the r = 82 nucleon bag and well separated from each other
      for (let i = 0; i < 3; i++) {
        expect(Math.hypot(pts[i].x, pts[i].y, pts[i].z)).toBeLessThan(70);
        for (let j = i + 1; j < 3; j++) {
          const sep = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y, pts[i].z - pts[j].z);
          expect(sep).toBeGreaterThan(15);
        }
      }
    }
  });

  it('superposes circular ripples radiating from each fermion excitation position', () => {
    const a = { x: 40, z: 10, amplitude: 6, k: 0.2, omega: 3, decay: 0.02, phase: 0 };
    const b = { x: -30, z: -20, amplitude: 4, k: 0.2, omega: 3, decay: 0.02, phase: 1.2 };
    // Peak directly at source a when t = 0, decaying with distance
    expect(fermionFieldHeight(40, 10, [a], 0)).toBeCloseTo(6, 6);
    expect(Math.abs(fermionFieldHeight(90, 10, [a], 0))).toBeLessThan(6);
    // Exact linear wave superposition
    const hA = fermionFieldHeight(5, -5, [a], 1.4);
    const hB = fermionFieldHeight(5, -5, [b], 1.4);
    expect(fermionFieldHeight(5, -5, [a, b], 1.4)).toBeCloseTo(hA + hB, 8);
  });

  it('crossfades Fresnel ShaderMaterials, animates volumetric gluon flux tubes, and updates fermion water normals', () => {
    const bands = buildAllScaleBands();

    // 1. Fresnel ShaderMaterial uOpacity uniform must scale with setBandOpacity
    const hand = bands.get('hand')!;
    const fresnelMats: THREE.ShaderMaterial[] = [];
    hand.group.traverse(obj => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial && obj.material.uniforms.uOpacity) {
        fresnelMats.push(obj.material);
      }
    });
    expect(fresnelMats.length).toBeGreaterThan(0);
    const fullOpacity = fresnelMats[0].uniforms.uOpacity.value as number;
    setBandOpacity(hand.group, 0.25);
    expect(fresnelMats[0].uniforms.uOpacity.value as number).toBeCloseTo(fullOpacity * 0.25, 6);

    // 2. Molecule band includes volumetric TubeGeometry DNA strands
    const molecule = bands.get('molecule')!;
    let tubeMeshes = 0;
    molecule.group.traverse(obj => {
      if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.TubeGeometry) tubeMeshes++;
    });
    expect(tubeMeshes).toBe(2);

    // 3. Nucleon band updates volumetric gluon flux tube vertices in place as quarks orbit
    const nucleon = bands.get('nucleon')!;
    const fluxMeshes: THREE.Mesh[] = [];
    nucleon.group.traverse(obj => {
      if (obj instanceof THREE.Mesh && obj.geometry.index && !(obj.geometry instanceof THREE.SphereGeometry)) {
        fluxMeshes.push(obj);
      }
    });
    expect(fluxMeshes.length).toBe(3);
    const pos0 = fluxMeshes[0].geometry.getAttribute('position');
    const beforeX = pos0.getX(15);
    nucleon.animate!(2.5);
    const afterX = pos0.getX(15);
    expect(Number.isFinite(afterX)).toBe(true);
    expect(Math.abs(afterX - beforeX)).toBeGreaterThan(0.5);

    // 4. Fermion band computes lit water-like vertex normals tilted by the ripples
    const fermion = bands.get('fermion')!;
    let waterMesh: THREE.Mesh | null = null;
    fermion.group.traverse(obj => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial && obj.material.vertexColors) {
        waterMesh = obj;
      }
    });
    expect(waterMesh).not.toBeNull();
    fermion.animate!(1.0);
    const normAttr = waterMesh!.geometry.getAttribute('normal');
    let tilted = 0;
    for (let i = 0; i < normAttr.count; i++) {
      if (Math.abs(normAttr.getX(i)) > 0.05 || Math.abs(normAttr.getZ(i)) > 0.05) tilted++;
    }
    expect(tilted).toBeGreaterThan(20);

    bands.forEach(b => b.dispose());
  });
});
