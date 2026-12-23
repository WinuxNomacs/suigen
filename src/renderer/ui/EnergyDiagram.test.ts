import { describe, expect, it } from 'vitest';
import { diagramStateFromParticles } from './EnergyDiagram';
import { ParticleData } from '../../shared/types';

const p = (partial: Partial<ParticleData> & Pick<ParticleData, 'id' | 'type'>): ParticleData => ({
  position: { x: 0, y: 0, z: 0 },
  momentum: { x: 0, y: 0, z: 0 },
  ...partial,
});

describe('energy-level diagram state', () => {
  it('returns null when no atom is present', () => {
    expect(diagramStateFromParticles([])).toBeNull();
    expect(diagramStateFromParticles([p({ id: 'e', type: 'electron' })])).toBeNull();
  });

  it('classifies matching, ionizing, and non-matching photons for hydrogen and He+', () => {
    const h = [
      p({ id: 'p0', type: 'proton' }),
      p({ id: 'e1', type: 'electron', orbital: { n: 1, l: 0, m: 0 } }),
    ];
    expect(diagramStateFromParticles(h, 10.1987)).toMatchObject({
      effectiveCharge: 1,
      ionized: false,
      photonKind: 'absorb',
      targetN: 2,
    });
    expect(diagramStateFromParticles(h, 21.218)).toMatchObject({
      photonKind: 'ionize',
    });
    expect(diagramStateFromParticles(h, 5)).toMatchObject({
      photonKind: 'miss',
    });

    const hePlus = [
      p({ id: 'p0', type: 'proton' }),
      p({ id: 'e1', type: 'electron', orbital: { n: 1, l: 0, m: 0 }, effectiveCharge: 2 }),
      p({ id: 'g1', type: 'photon', energy: 40.7949 }),
    ];
    expect(diagramStateFromParticles(hePlus)).toMatchObject({
      effectiveCharge: 2,
      photonKind: 'absorb',
      targetN: 2,
    });
  });

  it('marks the continuum active when an atom has been ionized', () => {
    const freed = [
      p({ id: 'p0', type: 'proton' }),
      p({ id: 'e1', type: 'electron', energy: 7.6156, speed: 0.00546 }),
    ];
    expect(diagramStateFromParticles(freed)).toMatchObject({
      ionized: true,
      effectiveCharge: 1,
    });
  });

  it('marks spontaneous wavefront emission and stimulated downward resonance as emit transitions', () => {
    const emitted = [
      p({ id: 'p0', type: 'proton' }),
      p({ id: 'e1', type: 'electron', orbital: { n: 2, l: 1, m: 0 } }),
      p({ id: 'g1', type: 'photon', energy: 1.88865, wavefront: 'dipole-pi' }),
    ];
    expect(diagramStateFromParticles(emitted)).toMatchObject({
      photonKind: 'emit',
      targetN: 3,
    });

    const stimulated = [
      p({ id: 'p0', type: 'proton' }),
      p({ id: 'e1', type: 'electron', orbital: { n: 2, l: 1, m: 0 } }),
      p({ id: 'g1', type: 'photon', energy: 10.1987 }),
    ];
    expect(diagramStateFromParticles(stimulated)).toMatchObject({
      photonKind: 'emit',
      targetN: 1,
    });
  });
});
