import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { RAW_PRESETS, validateScenario, loadPreset } from './ScenarioLoader';
import { ScenarioSchema } from '../../shared/scenarioSchema';
import {
  DEUTERON_MASS, ELECTRON_MASS, EV_TO_JOULES, FINE_STRUCTURE, HBAR, NEUTRON_MASS, PLANCK_CONSTANT, PROTON_MASS,
  SPEED_OF_LIGHT, THERMAL_NEUTRON_SPEED_M_S,
} from '../../shared/constants';
import { energyLevel, ionizationKineticEnergy } from '../physics/transitions';
import { electronSpeed } from '../physics/SimulationEngine';
import { orbitalRadius } from '../particles/OrbitalMesh';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const problemsOf = (raw: unknown) => {
  const r = validateScenario(raw);
  return 'problems' in r ? r.problems : [];
};

describe('bundled scenarios', () => {
  it.each(Object.keys(RAW_PRESETS))('%s is valid', key => {
    expect(problemsOf(RAW_PRESETS[key])).toEqual([]);
  });

  it.each(Object.keys(RAW_PRESETS))('%s has every plain-language and science section (optional only for user scenarios)', key => {
    const s = loadPreset(key)!;
    expect(Object.keys(s.layman!.sections).sort()).toEqual(['funFact', 'whatToWatch', 'whatsHappening', 'whyItMatters']);
    expect(s.scientific!.narrative.length).toBeGreaterThan(0);
    expect(s.scientific!.equations.length).toBeGreaterThan(0);
  });
});

describe('scenario validation catches mistakes', () => {
  const absorption = RAW_PRESETS['photon-absorption'] as { events: Array<Record<string, unknown>> };

  it('a misspelled key', () => {
    const s = clone(RAW_PRESETS['hydrogen-ground-state']) as Record<string, unknown>;
    s.particels = [];
    expect(problemsOf(s).join()).toMatch(/particels/);
  });

  it('a photon energy that matches no transition', () => {
    const s = clone(absorption);
    (s.events[0].particle as Record<string, unknown>).energy = 11;
    expect(problemsOf(s).join()).toMatch(/does not match 1s -> 2p/);
  });

  it('a transition that breaks the selection rule', () => {
    const s = clone(absorption);
    s.events[1].targetOrbital = { n: 2, l: 0, m: 0 };
    expect(problemsOf(s).join()).toMatch(/selection rule/);
  });

  it('an event that refers to a missing particle', () => {
    const s = clone(RAW_PRESETS['compton-scattering']) as { events: Array<Record<string, unknown>> };
    s.events[1].electronId = 'nobody';
    expect(problemsOf(s).join()).toMatch(/no electron nobody/);
  });

  it('a Compton scatter event that violates energy, momentum, or speed', () => {
    const base = () => clone(RAW_PRESETS['compton-scattering']) as { events: Array<Record<string, any>> }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const wrongE = base();
    wrongE.events[1].photon.energy = 90000;
    expect(problemsOf(wrongE).join()).toMatch(/does not match Compton formula/);

    const wrongDir = base();
    wrongDir.events[1].electron.direction = { x: 1, y: 0, z: 0 };
    expect(problemsOf(wrongDir).join()).toMatch(/do not conserve momentum/);

    const wrongSpeed = base();
    wrongSpeed.events[1].electron.speed = 0.5;
    expect(problemsOf(wrongSpeed).join()).toMatch(/recoil electron speed/);
  });

  it('a Z > 1 transition checks energy against Z^2 scaling', () => {
    const s = clone(RAW_PRESETS['helium-ion']) as { events: Array<Record<string, any>> }; // eslint-disable-line @typescript-eslint/no-explicit-any
    s.events[0].particle.energy = 10.1987; // hydrogen energy, too small for He+ (Z = 2)
    expect(problemsOf(s).join()).toMatch(/does not match 1s -> 2p \(40\.795 eV\)/);
  });

  it('a move event for a missing or moving particle', () => {
    const s = clone(RAW_PRESETS['photon-absorption']) as { events: Array<Record<string, unknown>> };
    s.events.push({ time: 5, action: 'move', targetId: 'photon1', position: { x: 0, y: 0, z: 0 } });
    s.events.push({ time: 6, action: 'move', targetId: 'ghost', position: { x: 0, y: 0, z: 0 } });
    const problems = problemsOf(s).join();
    expect(problems).toMatch(/photon1 is moving/);
    expect(problems).toMatch(/no particle ghost/);
  });

  it('accepts a valid move event', () => {
    const s = clone(RAW_PRESETS['hydrogen-ground-state']) as { events: Array<Record<string, unknown>> };
    s.events.push({ time: 5, action: 'move', targetId: 's0', position: { x: 1, y: 0, z: 0 } });
    expect(problemsOf(s)).toEqual([]);
  });

  it('validates edit events (orbital, photon energy, spin)', () => {
    const ok = clone(RAW_PRESETS['hydrogen-ground-state']) as { events: Array<Record<string, unknown>> };
    ok.events.push({ time: 5, action: 'edit', targetId: 's1', orbital: { n: 3, l: 2, m: 0 }, spin: 0.5 });
    ok.events.push({ time: 10, action: 'edit', targetId: 's1', spin: null });
    expect(problemsOf(ok)).toEqual([]);

    const bad = clone(RAW_PRESETS['hydrogen-ground-state']) as { events: Array<Record<string, unknown>> };
    bad.events.push({ time: 5, action: 'edit', targetId: 's0', orbital: { n: 2, l: 1, m: 0 } });
    bad.events.push({ time: 6, action: 'edit', targetId: 's1', energy: 10.2 });
    bad.events.push({ time: 7, action: 'edit', targetId: 's1', spin: 1 });
    bad.events.push({ time: 8, action: 'edit', targetId: 'ghost', spin: 0.5 });
    bad.events.push({ time: 9, action: 'edit', targetId: 's1', orbital: { n: 4, l: 3, m: 0 } });
    const textProblems = problemsOf(bad).join('\n');
    expect(textProblems).toMatch(/only a bound electron can change orbital/);
    expect(textProblems).toMatch(/only a photon's energy can be edited/);
    expect(textProblems).toMatch(/spin projection must be 0.5 or -0.5/);
    expect(textProblems).toMatch(/no particle ghost/);
    expect(textProblems).toMatch(/orbital 4f cannot be drawn/);
  });

  it('an impossible spin projection', () => {
    const s = clone(RAW_PRESETS['helium-atom']) as { particles: Array<Record<string, unknown>> };
    s.particles[4].spin = 1;
    expect(problemsOf(s).join()).toMatch(/spin projection must be 0.5 or -0.5/);
  });

  it('an ionization below threshold or with the wrong electron energy or speed', () => {
    const base = () => clone(RAW_PRESETS['hydrogen-ionization']) as { events: Array<Record<string, any>> }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const low = base();
    low.events[0].particle.energy = 12;
    expect(problemsOf(low).join()).toMatch(/below the 1s binding energy \(13\.598 eV\)/);
    const wrongT = base();
    wrongT.events[1].particle.energy = 7.6197; // ignores the proton's recoil share
    expect(problemsOf(wrongT).join()).toMatch(/should be 7\.6156 eV/);
    const wrongV = base();
    wrongV.events[1].particle.speed = 0.006;
    expect(problemsOf(wrongV).join()).toMatch(/does not match 7\.615601 eV/);
  });

  it('a capture with the wrong gamma energy or a bound proton', () => {
    const s = clone(RAW_PRESETS['deuterium-formation']) as { events: Array<Record<string, unknown>> };
    (s.events[0].particle as Record<string, unknown>).energy = 2224566; // binding energy, ignoring the recoil
    expect(problemsOf(s).join()).toMatch(/does not match n \+ p -> d/);
    const twice = clone(RAW_PRESETS['deuterium-formation']) as { particles: unknown[]; events: Array<Record<string, unknown>> };
    twice.particles.push({ id: 'n2', type: 'neutron', position: { x: 9, y: 0, z: 0 } });
    twice.events.push({ ...clone(twice.events[0]), time: 130, neutronId: 'n2', particle: { type: 'photon', direction: { x: 1, y: 0, z: 0 }, energy: 2223249 } });
    expect(problemsOf(twice).join()).toMatch(/only a free neutron and a free proton/);
  });

  it('a massive particle moving at c', () => {
    const s = clone(RAW_PRESETS['deuterium-formation']) as { particles: Array<Record<string, unknown>> };
    delete s.particles[1].speed;
    expect(problemsOf(s).join()).toMatch(/neutron cannot move at c/);
  });

  it('invalid wavefront usage (non-photon, direction conflict, wrong Delta m, non-isotropic capture)', () => {
    const nonPhoton = clone(RAW_PRESETS['hydrogen-ground-state']) as { particles: Array<Record<string, unknown>> };
    nonPhoton.particles[0].wavefront = 'isotropic';
    expect(problemsOf(nonPhoton).join()).toMatch(/only photons can have a wavefront/);

    const both = clone(RAW_PRESETS['photon-emission']) as { events: Array<Record<string, any>> }; // eslint-disable-line @typescript-eslint/no-explicit-any
    both.events[0].particle.direction = { x: 1, y: 0, z: 0 };
    expect(problemsOf(both).join()).toMatch(/should not set a direction/);

    const wrongDm = clone(RAW_PRESETS['photon-emission']) as { events: Array<Record<string, any>> }; // eslint-disable-line @typescript-eslint/no-explicit-any
    wrongDm.events[0].particle.wavefront = 'dipole-sigma';
    expect(problemsOf(wrongDm).join()).toMatch(/\|Delta m\| = 0 expects wavefront "dipole-pi"/);

    const wrongCapture = clone(RAW_PRESETS['deuterium-formation']) as { events: Array<Record<string, any>> }; // eslint-disable-line @typescript-eslint/no-explicit-any
    wrongCapture.events[0].particle.wavefront = 'dipole-pi';
    expect(problemsOf(wrongCapture).join()).toMatch(/capture gamma wavefront should be isotropic/);
  });
});

describe('Compton scenario physics', () => {
  const s = loadPreset('compton-scattering')!;
  const incoming = s.events.find(e => e.action === 'spawn' && e.particle?.id === 'photon1')!.particle!;
  const scatter = s.events.find(e => e.action === 'scatter')!;
  const mc2 = (ELECTRON_MASS * SPEED_OF_LIGHT ** 2) / EV_TO_JOULES; // 510,998.95 eV
  const E = incoming.energy!;
  const scattered = scatter.photon!;
  const electron = scatter.electron!;
  const theta = Math.PI / 2; // photon1 along +x, photon2 along +y

  it('scattered photon energy follows the Compton formula', () => {
    const expected = E / (1 + (E / mc2) * (1 - Math.cos(theta)));
    expect(Math.abs(scattered.energy! - expected) / expected).toBeLessThan(1e-3);
  });

  it('conserves energy and momentum', () => {
    const T = electron.energy!;
    expect(Math.abs(E - scattered.energy! - T) / T).toBeLessThan(1e-3);
    // Momentum in eV/c: incoming photon (E, 0) = scattered photon (0, E') + electron p·(cos φ, sin φ)
    const p = Math.sqrt(T * T + 2 * T * mc2);
    const d = electron.direction!;
    const len = Math.hypot(d.x, d.y, d.z);
    expect(Math.abs((p * d.x) / len - E) / E).toBeLessThan(1e-3);
    expect(Math.abs((p * d.y) / len + scattered.energy!) / scattered.energy!).toBeLessThan(1e-3);
  });

  it('electron speed matches its kinetic energy', () => {
    const gamma = 1 + electron.energy! / mc2;
    expect(electron.speed!).toBeCloseTo(Math.sqrt(1 - 1 / gamma ** 2), 3);
  });
});

const mc2Ev = (kg: number) => (kg * SPEED_OF_LIGHT ** 2) / EV_TO_JOULES;
const text = (key: string) => JSON.stringify(RAW_PRESETS[key]);

describe('numbers in scenario text', () => {
  it('Lyman-alpha photons carry the 1s-2p gap', () => {
    const gap = energyLevel(2) - energyLevel(1);
    for (const key of ['photon-absorption', 'photon-emission']) {
      const s = loadPreset(key)!;
      const photon = s.events.map(e => e.particle).find(p => p?.type === 'photon')!;
      expect(Math.abs(photon.energy! - gap)).toBeLessThan(1e-4);
    }
  });

  it('2p decay rate: A = (2/3)^8 α^5 m_e c² / ħ × μ/m_e = 6.26 × 10^8 /s', () => {
    const mu = 1 / (1 + ELECTRON_MASS / PROTON_MASS);
    const A = (2 / 3) ** 8 * FINE_STRUCTURE ** 5 * (ELECTRON_MASS * SPEED_OF_LIGHT ** 2) / HBAR * mu;
    expect(text('photon-emission')).toContain(`A₂₁ = ${(A / 1e8).toFixed(2)} × 10⁸ s⁻¹`);
    expect(1e9 / A).toBeCloseTo(1.596, 3); // ns, shown rounded as 1.6 ns
    expect(text('photon-emission')).toContain(`about ${(SPEED_OF_LIGHT / A).toFixed(2)} m long`);
  });

  it('helium cloud radius in the text matches the drawn cloud', () => {
    const pm = orbitalRadius({ n: 1, l: 0, m: 0 }, 27 / 16) / 1000;
    expect(text('helium-atom')).toContain(`${pm.toFixed(1)} pm`);
  });

  it('deuterium gamma ray: E = (M² - m_d²) / 2M with M = m_p + m_n (deuteron recoil included)', () => {
    const M = mc2Ev(PROTON_MASS) + mc2Ev(NEUTRON_MASS);
    const md = mc2Ev(DEUTERON_MASS);
    expect(M - md).toBeCloseTo(2224566, -1); // binding energy, eV
    const s = loadPreset('deuterium-formation')!;
    const photon = s.events.map(e => e.particle).find(p => p?.type === 'photon')!;
    expect(Math.abs(photon.energy! - (M * M - md * md) / (2 * M))).toBeLessThan(2);
  });

  it('thermal neutron wavelength λ = h / m_n v compared with the drawn 1s cloud', () => {
    const pm = (PLANCK_CONSTANT / (NEUTRON_MASS * THERMAL_NEUTRON_SPEED_M_S)) * 1e12;
    const cloudPm = (2 * orbitalRadius({ n: 1, l: 0, m: 0 })) / 1000;
    expect(text('deuterium-formation')).toContain(`about ${Math.round(pm / 10) * 10} pm long`);
    expect(text('deuterium-formation')).toContain(`${Math.round(cloudPm)} pm across`);
  });

  it('Balmer-alpha (3d -> 2p) energy, wavelength, and 3d radius match computed values', () => {
    const gap = energyLevel(3) - energyLevel(2);
    const lamNm = (PLANCK_CONSTANT * SPEED_OF_LIGHT / (gap * EV_TO_JOULES)) * 1e9;
    const r3dPm = orbitalRadius({ n: 3, l: 2, m: 0 }) / 1000;
    expect(text('balmer-alpha')).toContain(`${gap.toFixed(4)} eV`);
    expect(text('balmer-alpha')).toContain(`${lamNm.toFixed(1)} nm`);
    expect(text('balmer-alpha')).toContain(`${Math.round(r3dPm)} pm`);
    const s = loadPreset('balmer-alpha')!;
    const tauS = s.compressions![0].realFs * 1e-15;
    expect(text('balmer-alpha')).toContain(`about ${(SPEED_OF_LIGHT * tauS).toFixed(1)} m long`);
  });

  it('He+ (Z = 2) gap, wavelength, and contracted cloud radii match computed values', () => {
    const gap = energyLevel(2, 2) - energyLevel(1, 2);
    const lamNm = (PLANCK_CONSTANT * SPEED_OF_LIGHT / (gap * EV_TO_JOULES)) * 1e9;
    const r1sPm = orbitalRadius({ n: 1, l: 0, m: 0 }, 2) / 1000;
    const r2pPm = orbitalRadius({ n: 2, l: 1, m: 0 }, 2) / 1000;
    expect(text('helium-ion')).toContain(`${gap.toFixed(2)} eV`);
    expect(text('helium-ion')).toContain(`${lamNm.toFixed(2)} nm`);
    expect(text('helium-ion')).toContain(`${r1sPm.toFixed(1)} pm`);
    expect(text('helium-ion')).toContain(`${r2pPm.toFixed(1)} pm`);
  });

  it('stimulated emission keeps the incoming photon and emits a second parallel photon', () => {
    const s = loadPreset('stimulated-emission')!;
    const spawn = s.events.find(e => e.action === 'spawn')!.particle!;
    const emit = s.events.find(e => e.action === 'emit')!.particle!;
    expect(emit.energy).toBeCloseTo(spawn.energy!, 4);
    expect(emit.direction).toEqual(spawn.direction);
  });
});

describe('hydrogen ionization scenario numbers', () => {
  const s = loadPreset('hydrogen-ionization')!;
  const photon = s.events[0].particle!;
  const electron = s.events.find(e => e.action === 'ionize')!.particle!;
  const T = ionizationKineticEnergy(photon.energy!, 1)!;
  const v = electronSpeed(T);
  const mpc2 = mc2Ev(PROTON_MASS);
  const pe = Math.sqrt(T * T + 2 * T * mc2Ev(ELECTRON_MASS)); // electron momentum, eV/c
  const t = text('hydrogen-ionization');

  it('photon is the He I line, 58.4334 nm', () => {
    expect(1239.84198433 / photon.energy!).toBeCloseTo(58.4334, 3);
  });

  it('electron energy and speed follow from the photon (proton recoil share included)', () => {
    expect(electron.energy).toBeCloseTo(T, 5);
    expect(electron.speed).toBeCloseTo(v, 8);
    expect(t).toContain(`${T.toFixed(4)} eV`);
    expect(t).toContain(`${(v * SPEED_OF_LIGHT / 1e3).toLocaleString('en-US', { maximumFractionDigits: 0 })} km/s`);
    expect(t).toContain(`${(photon.energy! + energyLevel(1)).toFixed(4)} eV`); // shared excess
  });

  it('proton recoil numbers', () => {
    expect(t).toContain(`${Math.round((pe / mpc2) * SPEED_OF_LIGHT)} m/s`);
    expect(t).toContain(`${(photon.energy! + energyLevel(1) - T).toFixed(4)} eV`);
    const recoilFm = (pe / mpc2) * SPEED_OF_LIGHT * s.compressions![0].realFs; // m/s × fs = fm
    expect(Math.abs(recoilFm - 270)).toBeLessThan(5);
    expect(t).toContain('about 270 fm');
  });

  it('the fast-forward stands for the electron crossing twice the extent at its real speed', () => {
    const c = s.compressions![0];
    expect(c.realFs).toBeCloseTo((2 * s.extent!) / (v * SPEED_OF_LIGHT), 6); // 1 m/s = 1 fm/fs
    expect(t).toContain(`${c.realFs.toFixed(2)} fs`);
  });
});

describe('JSON Schema for editors', () => {
  it('is up to date (regenerate with: npm test -- -u)', async () => {
    const schema = JSON.stringify(z.toJSONSchema(ScenarioSchema), null, 2) + '\n';
    await expect(schema).toMatchFileSnapshot('../../shared/scenario.schema.json');
  });
});
