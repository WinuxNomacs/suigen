// Physics consistency checks for a scenario that already passed ScenarioSchema.
// Replays the event list and reports anything the engine would show that contradicts the physics.
import { OrbitalState, ParticleData, ParticleType, Scenario } from '../../shared/types';
import { ABSORPTION_TOLERANCE_EV, CAPTURE_GAMMA_TOLERANCE_EV, NP_CAPTURE_GAMMA_EV } from '../../shared/constants';
import { electronSpeed } from '../physics/SimulationEngine';
import { energyLevel, ionizationKineticEnergy } from '../physics/transitions';

const MAX_RENDERED_N = 4;
const MAX_RENDERED_L = 2;

type ScenarioParticle = Partial<ParticleData> & { type: ParticleType };

interface Alive {
  type: ParticleType;
  orbital?: OrbitalState;
  energy?: number;
  moving?: boolean;
  bound?: boolean; // a nucleon already in a nucleus (after a capture)
  effectiveCharge?: number;
}

const fmt = (o: OrbitalState) => `${o.n}${'spdf'[o.l] ?? '?'}`;

export function checkScenarioPhysics(s: Scenario): string[] {
  const problems: string[] = [];
  const compressions = [...(s.compressions ?? [])].sort((a, b) => a.start - b.start);

  for (let i = 1; i < compressions.length; i++) {
    if (compressions[i].start < compressions[i - 1].end) problems.push(`compressions overlap at tick ${compressions[i].start}`);
  }

  const checkParticle = (p: ScenarioParticle, time: number, where: string) => {
    if (p.orbital) {
      if (p.type !== 'electron') problems.push(`${where}: only electrons have orbitals`);
      if (p.orbital.n > MAX_RENDERED_N || p.orbital.l > MAX_RENDERED_L) {
        problems.push(`${where}: orbital ${fmt(p.orbital)} cannot be drawn (s, p and d up to n = ${MAX_RENDERED_N})`);
      }
    }
    if (p.spin !== undefined) {
      const allowed = p.type === 'photon' ? [1, -1] : [0.5, -0.5];
      if (!allowed.includes(p.spin)) problems.push(`${where}: a ${p.type}'s spin projection must be ${allowed.join(' or ')}`);
    }
    if (p.type === 'photon' && p.speed !== undefined && p.speed !== 1) problems.push(`${where}: photons move at c`);
    if (p.type !== 'photon' && p.direction && (p.speed === undefined || p.speed >= 1)) {
      problems.push(`${where}: a ${p.type} cannot move at c; give it a speed below 1 (fraction of c)`);
    }
  };

  const alive = new Map<string, Alive>();
  s.particles.forEach((p, i) => {
    const id = p.id ?? `s${i}`;
    checkParticle(p, 0, `particle ${id}`);
    alive.set(id, { type: p.type, orbital: p.orbital, energy: p.energy, moving: !!p.direction, effectiveCharge: p.effectiveCharge });
  });

  const events = [...s.events].sort((a, b) => a.time - b.time);
  for (const e of events) {
    const where = `${e.action} at tick ${e.time}`;
    switch (e.action) {
      case 'spawn': {
        if (!e.particle) break;
        checkParticle(e.particle, e.time, where);
        if (e.particle.id) {
          if (alive.has(e.particle.id)) problems.push(`${where}: id ${e.particle.id} already exists`);
          alive.set(e.particle.id, { type: e.particle.type, orbital: e.particle.orbital, energy: e.particle.energy, moving: !!e.particle.direction });
        }
        break;
      }
      case 'remove': {
        if (!e.targetId || !alive.delete(e.targetId)) problems.push(`${where}: no particle ${e.targetId}`);
        break;
      }
      case 'move': {
        const target = e.targetId ? alive.get(e.targetId) : undefined;
        if (!target) problems.push(`${where}: no particle ${e.targetId}`);
        else if (target.moving) problems.push(`${where}: ${e.targetId} is moving; its path is fixed by its start point and time`);
        break;
      }
      case 'edit': {
        const target = e.targetId ? alive.get(e.targetId) : undefined;
        if (!target) { problems.push(`${where}: no particle ${e.targetId}`); break; }
        if (e.orbital !== undefined) {
          if (target.type !== 'electron' || !target.orbital) {
            problems.push(`${where}: only a bound electron can change orbital`);
          } else if (e.orbital.n > MAX_RENDERED_N || e.orbital.l > MAX_RENDERED_L) {
            problems.push(`${where}: orbital ${fmt(e.orbital)} cannot be drawn (s, p and d up to n = ${MAX_RENDERED_N})`);
          } else {
            target.orbital = e.orbital;
          }
        }
        if (e.energy !== undefined) {
          if (target.type !== 'photon') problems.push(`${where}: only a photon's energy can be edited`);
          else target.energy = e.energy;
        }
        if (e.spin !== undefined && e.spin !== null) {
          const allowed = target.type === 'photon' ? [1, -1] : [0.5, -0.5];
          if (!allowed.includes(e.spin)) problems.push(`${where}: a ${target.type}'s spin projection must be ${allowed.join(' or ')}`);
        }
        break;
      }
      case 'absorb': {
        const photon = e.photonId ? alive.get(e.photonId) : undefined;
        const electron = e.electronId ? alive.get(e.electronId) : undefined;
        if (!photon || photon.type !== 'photon') { problems.push(`${where}: no photon ${e.photonId}`); break; }
        if (!electron?.orbital) { problems.push(`${where}: no bound electron ${e.electronId}`); break; }
        if (!e.targetOrbital) break;
        problems.push(...checkTransition(where, electron.orbital, e.targetOrbital, photon.energy, 'absorb'));
        electron.orbital = e.targetOrbital;
        alive.delete(e.photonId!);
        break;
      }
      case 'ionize': {
        const photon = e.photonId ? alive.get(e.photonId) : undefined;
        const electron = e.electronId ? alive.get(e.electronId) : undefined;
        if (!photon || photon.type !== 'photon') { problems.push(`${where}: no photon ${e.photonId}`); break; }
        if (!electron?.orbital) { problems.push(`${where}: no bound electron ${e.electronId}`); break; }
        if (!e.particle) break;
        if (e.particle.type !== 'electron') problems.push(`${where}: ionization frees an electron`);
        if ((electron.effectiveCharge ?? 1) !== 1) problems.push(`${where}: ionization energies are only checked for hydrogen (Z = 1)`);
        const E = photon.energy ?? 0;
        const expected = ionizationKineticEnergy(E, electron.orbital.n);
        if (expected === null) {
          problems.push(`${where}: photon energy ${E} eV is below the ${fmt(electron.orbital)} binding energy (${(-energyLevel(electron.orbital.n)).toFixed(3)} eV)`);
        } else {
          const T = e.particle.energy;
          if (T === undefined || Math.abs(T - expected) > 1e-3) {
            problems.push(`${where}: electron kinetic energy ${T} eV should be ${expected.toFixed(4)} eV (photon minus binding energy, less the proton's recoil share)`);
          } else if (e.particle.speed === undefined || Math.abs(e.particle.speed - electronSpeed(T)) > 1e-3 * electronSpeed(T)) {
            problems.push(`${where}: electron speed ${e.particle.speed} c does not match ${T} eV (${electronSpeed(T).toPrecision(5)} c)`);
          }
        }
        checkParticle(e.particle, e.time, where);
        alive.delete(e.photonId!);
        electron.orbital = undefined;
        electron.moving = true;
        break;
      }
      case 'capture': {
        const neutron = e.neutronId ? alive.get(e.neutronId) : undefined;
        const proton = e.protonId ? alive.get(e.protonId) : undefined;
        if (!neutron || neutron.type !== 'neutron') { problems.push(`${where}: no neutron ${e.neutronId}`); break; }
        if (!proton || proton.type !== 'proton') { problems.push(`${where}: no proton ${e.protonId}`); break; }
        if (neutron.bound || proton.bound) problems.push(`${where}: only a free neutron and a free proton can form a deuteron`);
        if (!e.particle) break;
        if (e.particle.type !== 'photon') problems.push(`${where}: n + p capture emits a gamma-ray photon`);
        checkParticle(e.particle, e.time, where);
        const E = e.particle.energy;
        if (E === undefined || Math.abs(E - NP_CAPTURE_GAMMA_EV) > CAPTURE_GAMMA_TOLERANCE_EV) {
          problems.push(`${where}: gamma energy ${E} eV does not match n + p -> d (${NP_CAPTURE_GAMMA_EV.toFixed(0)} eV)`);
        }
        neutron.bound = proton.bound = true;
        neutron.moving = false;
        if (e.particle.id) alive.set(e.particle.id, { type: 'photon', energy: E, moving: true });
        break;
      }
      case 'emit': {
        const electron = e.electronId ? alive.get(e.electronId) : undefined;
        if (!electron?.orbital) { problems.push(`${where}: no bound electron ${e.electronId}`); break; }
        if (!e.targetOrbital || !e.particle) break;
        if (e.particle.type !== 'photon') problems.push(`${where}: an emitted particle must be a photon`);
        checkParticle(e.particle, e.time, where);
        problems.push(...checkTransition(where, electron.orbital, e.targetOrbital, e.particle.energy, 'emit'));
        electron.orbital = e.targetOrbital;
        if (e.particle.id) alive.set(e.particle.id, { type: 'photon', energy: e.particle.energy, moving: true });
        break;
      }
    }
  }
  return problems;
}

function checkTransition(
  where: string,
  from: OrbitalState,
  to: OrbitalState,
  photonEnergy: number | undefined,
  kind: 'absorb' | 'emit',
): string[] {
  const problems: string[] = [];
  if (Math.abs(to.l - from.l) !== 1) problems.push(`${where}: ${fmt(from)} -> ${fmt(to)} breaks the selection rule (l must change by 1)`);
  if (kind === 'absorb' ? to.n <= from.n : to.n >= from.n) {
    problems.push(`${where}: ${kind === 'absorb' ? 'absorption must raise' : 'emission must lower'} n`);
  }
  const gap = Math.abs(energyLevel(to.n) - energyLevel(from.n));
  if (photonEnergy === undefined) {
    problems.push(`${where}: photon has no energy`);
  } else if (Math.abs(photonEnergy - gap) > ABSORPTION_TOLERANCE_EV) {
    problems.push(`${where}: photon energy ${photonEnergy} eV does not match ${fmt(from)} -> ${fmt(to)} (${gap.toFixed(3)} eV)`);
  }
  return problems;
}
