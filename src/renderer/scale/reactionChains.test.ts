import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CHAIN_PHYSICS, REACTION_CHAINS, getReactionChain } from './reactionChains';
import { ReactionOverlay } from './ReactionOverlay';
import { activeScaleBand } from './scaleModel';

describe('reactionChains physics and consistency', () => {
  it('computes 40K beta decay and 280 nm UVB numbers from CODATA constants and matches step text', () => {
    // 70 kg adult (~140 g K, 0.0117% 40K, T_1/2 = 1.248 Gyr) -> ~4,441 Bq
    expect(CHAIN_PHYSICS.K40_BODY_ACTIVITY_BQ).toBeGreaterThan(4400);
    expect(CHAIN_PHYSICS.K40_BODY_ACTIVITY_BQ).toBeLessThan(4480);

    // 1.3109 MeV beta electron max speed -> 0.960 c
    expect(CHAIN_PHYSICS.K40_BETA_MAX_SPEED_C).toBeCloseTo(0.9598, 3);

    // W- boson weak range hbar / (m_W c) -> 2.455 am
    expect(CHAIN_PHYSICS.W_BOSON_RANGE_AM).toBeCloseTo(2.455, 2);

    // 280 nm UVB photon -> 4.428 eV
    expect(CHAIN_PHYSICS.UV_280NM_ENERGY_EV).toBeCloseTo(4.428, 3);

    // A = 40 nuclear radius -> 4.10 fm
    expect(CHAIN_PHYSICS.K40_NUCLEAR_RADIUS_FM).toBeCloseTo(4.104, 2);

    const k40Text = JSON.stringify(getReactionChain('k40-beta-decay'));
    expect(k40Text).toContain('4,440 Bq');
    expect(k40Text).toContain('1.311 MeV');
    expect(k40Text).toContain('0.960 c');
    expect(k40Text).toContain('2.45 am');
    expect(k40Text).toContain('4.1 fm');

    const uvText = JSON.stringify(getReactionChain('uv-skin-dna'));
    expect(uvText).toContain('4.428 eV');
    expect(uvText).toContain('280 nm');
  });

  it('orders every chain step strictly deeper in scale and matches its scale band', () => {
    expect(REACTION_CHAINS).toHaveLength(2);
    for (const chain of REACTION_CHAINS) {
      expect(chain.steps.length).toBeGreaterThanOrEqual(4);
      for (let i = 0; i < chain.steps.length; i++) {
        const step = chain.steps[i];
        expect(activeScaleBand(step.logMeters).id).toBe(step.bandId);
        if (i > 0) {
          expect(step.logMeters).toBeLessThan(chain.steps[i - 1].logMeters);
        }
      }
    }
  });

  it('builds, animates, switches, and disposes every ReactionOverlay effect cleanly', () => {
    const root = new THREE.Group();
    const overlay = new ReactionOverlay(root);

    for (const chain of REACTION_CHAINS) {
      for (const step of chain.steps) {
        overlay.setEffect(step.effect);
        expect(overlay.getEffect()).toBe(step.effect);
        for (let t = 0; t < 10; t++) overlay.update(0.4);
      }
    }

    overlay.setEffect(null);
    expect(overlay.getEffect()).toBeNull();
    overlay.dispose();
    expect(root.children).not.toContain(overlay.group);
  });
});
