// Compact SVG energy-level (Grotrian) diagram synchronized with the active scene.
// Built strictly with createElementNS + textContent (no HTML strings).
import { OrbitalState, ParticleData } from '../../shared/types';
import { energyLevel, findTransition, ionizationKineticEnergy } from '../physics/transitions';
import { formatEnergy } from '../particles/ParticleLabels';

const SVG_NS = 'http://www.w3.org/2000/svg';
const LEVEL_Y: Record<number, number> = { 1: 114, 2: 78, 3: 56, 4: 40 };
const CONTINUUM_Y = 22;

export interface EnergyDiagramState {
  effectiveCharge: number;
  orbital?: OrbitalState;
  ionized: boolean;
  photonEv?: number;
  photonKind?: 'absorb' | 'emit' | 'ionize' | 'miss';
  targetN?: number;
}

function findDownwardTargetN(n: number, photonEv: number, Z: number): number | undefined {
  const fromE = energyLevel(n, Z);
  for (let lower = n - 1; lower >= 1; lower--) {
    if (Math.abs((fromE - energyLevel(lower, Z)) - photonEv) <= 0.05) return lower;
  }
  return undefined;
}

/** Extracts the active atomic energy-level state from the scene's particles. */
export function diagramStateFromParticles(
  particles: ParticleData[],
  fallbackPhotonEv?: number,
): EnergyDiagramState | null {
  const bound = particles.find(p => p.type === 'electron' && p.orbital);
  const freeElectron = particles.find(p => p.type === 'electron' && !p.orbital);
  const hasProton = particles.some(p => p.type === 'proton');

  if (!bound && !(freeElectron && hasProton)) return null;

  const Z = bound?.effectiveCharge ?? 1;
  const photon = particles.find(p => p.type === 'photon' && p.energy !== undefined);
  const photonEv = photon?.energy ?? fallbackPhotonEv;

  if (!bound) {
    return { effectiveCharge: Z, ionized: true, photonEv };
  }

  let photonKind: EnergyDiagramState['photonKind'];
  let targetN: number | undefined;
  if (photonEv !== undefined && bound.orbital) {
    const up = findTransition(bound.orbital, photonEv, Z);
    const downN = findDownwardTargetN(bound.orbital.n, photonEv, Z);
    if (photon?.wavefront && up) {
      photonKind = 'emit';
      targetN = up.n;
    } else if (downN !== undefined) {
      photonKind = 'emit';
      targetN = downN;
    } else if (up) {
      photonKind = 'absorb';
      targetN = up.n;
    } else if (ionizationKineticEnergy(photonEv, bound.orbital.n, Z) !== null) {
      photonKind = 'ionize';
    } else {
      photonKind = 'miss';
    }
  }

  return {
    effectiveCharge: Z,
    orbital: bound.orbital,
    ionized: false,
    photonEv,
    photonKind,
    targetN,
  };
}

function svgEl(tag: string, attrs: Record<string, string> = {}, text?: string): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text !== undefined) el.textContent = text;
  return el;
}

export class EnergyDiagram {
  readonly element: HTMLElement;
  private svg: SVGElement;
  private lastKey = '';

  constructor() {
    this.element = document.createElement('div');
    this.element.className = 'energy-diagram';
    this.element.id = 'energy-diagram';
    const title = document.createElement('div');
    title.className = 'diagram-title';
    title.textContent = 'Energy Levels';
    this.svg = svgEl('svg', { viewBox: '0 0 248 128', role: 'img', 'aria-label': 'Atomic energy levels diagram' });
    this.element.append(title, this.svg);
  }

  update(state: EnergyDiagramState | null): void {
    if (!state) {
      if (!this.element.hidden) this.element.hidden = true;
      return;
    }
    if (this.element.hidden) this.element.hidden = false;

    const key = [
      state.effectiveCharge.toFixed(3),
      state.orbital ? `${state.orbital.n},${state.orbital.l},${state.orbital.m}` : 'none',
      state.ionized ? '1' : '0',
      state.photonEv !== undefined ? state.photonEv.toFixed(3) : '',
      state.photonKind ?? '',
      state.targetN ?? '',
    ].join('|');
    if (key === this.lastKey) return;
    this.lastKey = key;

    const Z = state.effectiveCharge;
    const nodes: SVGElement[] = [];

    // Shaded ionization continuum band (E >= 0)
    nodes.push(svgEl('rect', {
      x: '36', y: '4', width: '132', height: String(CONTINUUM_Y - 4),
      fill: state.ionized ? 'rgba(68, 136, 255, 0.25)' : 'rgba(68, 136, 255, 0.08)',
      rx: '2',
    }));
    nodes.push(svgEl('line', {
      x1: '36', y1: String(CONTINUUM_Y), x2: '168', y2: String(CONTINUUM_Y),
      stroke: '#5577aa', 'stroke-width': '1', 'stroke-dasharray': '3 3',
    }));
    nodes.push(svgEl('text', { x: '40', y: '16', fill: '#7799cc', 'font-size': '8.5' }, state.ionized ? 'Continuum' : 'Continuum (free)'));
    nodes.push(svgEl('text', { x: '174', y: String(CONTINUUM_Y + 3), fill: '#778', 'font-size': '8.5' }, '0 eV'));

    // Bound levels n = 1..4
    for (const n of [1, 2, 3, 4]) {
      const y = LEVEL_Y[n];
      const active = !state.ionized && state.orbital?.n === n;
      const e = energyLevel(n, Z);
      nodes.push(svgEl('line', {
        x1: '36', y1: String(y), x2: '168', y2: String(y),
        stroke: active ? '#66bbff' : '#3a4666',
        'stroke-width': active ? '2.2' : '1.2',
      }));
      nodes.push(svgEl('text', {
        x: '4', y: String(y + 3),
        fill: active ? '#99ddff' : '#778',
        'font-size': '9',
        'font-weight': active ? '700' : '400',
      }, `n=${n}`));
      nodes.push(svgEl('text', {
        x: '174', y: String(y + 3),
        fill: active ? '#cceeff' : '#889',
        'font-size': '8.5',
      }, `${e.toFixed(Math.abs(e) >= 10 ? 1 : 2)} eV`));
    }

    // Active electron marker
    if (state.ionized) {
      nodes.push(svgEl('circle', { cx: '104', cy: '13', r: '3.8', fill: '#66bbff' }));
      nodes.push(svgEl('text', { x: '112', y: '16', fill: '#cceeff', 'font-size': '8.5', 'font-weight': '600' }, 'e\u207b freed'));
    } else if (state.orbital && LEVEL_Y[state.orbital.n] !== undefined) {
      const y = LEVEL_Y[state.orbital.n];
      const sub = 'spdf'[state.orbital.l] ?? '?';
      nodes.push(svgEl('circle', { cx: '64', cy: String(y), r: '4', fill: '#66bbff' }));
      nodes.push(svgEl('text', {
        x: '73', y: String(y - 4), fill: '#cceeff', 'font-size': '8.5', 'font-weight': '600',
      }, `${state.orbital.n}${sub}`));

      // Photon energy indicator arrow
      if (state.photonEv !== undefined) {
        const x = 132;
        if (state.photonKind === 'emit' && state.targetN && LEVEL_Y[state.targetN] !== undefined) {
          const highY = LEVEL_Y[Math.max(state.orbital.n, state.targetN)];
          const lowY = LEVEL_Y[Math.min(state.orbital.n, state.targetN)];
          const color = state.photonEv >= 1.75 && state.photonEv <= 2.05 ? '#ff5544' : '#ffdd44';
          nodes.push(svgEl('line', {
            x1: String(x), y1: String(highY + 2), x2: String(x), y2: String(lowY - 4),
            stroke: color, 'stroke-width': '1.6',
          }));
          nodes.push(svgEl('polygon', {
            points: `${x},${lowY} ${x - 3.5},${lowY - 6} ${x + 3.5},${lowY - 6}`,
            fill: color,
          }));
          nodes.push(svgEl('text', {
            x: String(x - 4), y: String((highY + lowY) / 2 + 3),
            fill: color, 'font-size': '8', 'text-anchor': 'end',
          }, formatEnergy(state.photonEv)));
        } else {
          let toY: number;
          let color = '#ffdd44';
          let dash = '';
          if (state.photonKind === 'absorb' && state.targetN && LEVEL_Y[state.targetN] !== undefined) {
            toY = LEVEL_Y[state.targetN];
          } else if (state.photonKind === 'ionize') {
            toY = 10;
            color = '#ff9955';
          } else {
            // Non-matching photon: place proportionally between occupied level and continuum.
            const eStart = energyLevel(state.orbital.n, Z);
            const frac = Math.max(0.15, Math.min(0.88, state.photonEv / Math.abs(eStart)));
            toY = y - frac * (y - CONTINUUM_Y);
            color = '#998855';
            dash = '2 2';
          }
          nodes.push(svgEl('line', {
            x1: String(x), y1: String(y - 2), x2: String(x), y2: String(toY + 4),
            stroke: color, 'stroke-width': '1.6', ...(dash ? { 'stroke-dasharray': dash } : {}),
          }));
          nodes.push(svgEl('polygon', {
            points: `${x},${toY} ${x - 3.5},${toY + 6} ${x + 3.5},${toY + 6}`,
            fill: color,
          }));
          nodes.push(svgEl('text', {
            x: String(x - 4), y: String((y + toY) / 2 + 3),
            fill: color, 'font-size': '8', 'text-anchor': 'end',
          }, formatEnergy(state.photonEv)));
        }
      }
    }

    this.svg.replaceChildren(...nodes);
  }
}
