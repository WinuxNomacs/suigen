import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildAllScaleBands, setBandOpacity } from './ScaleBands';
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
});
