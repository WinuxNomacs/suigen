import { describe, expect, it } from 'vitest';
import { InfoPanel, speedText, spinText } from './InfoPanel';
import { SimulationEngine } from '../physics/SimulationEngine';
import { FakeParticleManager } from '../../test/FakeParticleManager';
import { ParticleData } from '../../shared/types';

class FakeElement {
  tagName: string;
  id = '';
  className = '';
  hidden = false;
  attrs = new Map<string, string>();
  children: Array<FakeElement | string> = [];
  style: Record<string, string> = {};
  classList = { toggle: () => {}, add: () => {}, remove: () => {} };

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }

  get textContent(): string {
    return this.children.map(c => (typeof c === 'string' ? c : c.textContent)).join('');
  }

  set textContent(v: string) {
    this.children = v === '' ? [] : [v];
  }

  setAttribute(k: string, v: string): void {
    if (k === 'id') this.id = v;
    this.attrs.set(k, v);
  }

  append(...nodes: Array<FakeElement | string>): void {
    this.children.push(...nodes);
  }

  replaceChildren(...nodes: Array<FakeElement | string>): void {
    this.children = [...nodes];
  }

  addEventListener(): void {}

  findById(id: string): FakeElement | undefined {
    if (this.id === id) return this;
    for (const c of this.children) {
      if (c instanceof FakeElement) {
        const hit = c.findById(id);
        if (hit) return hit;
      }
    }
    return undefined;
  }

  visibleTexts(): string[] {
    if (this.hidden) return [];
    const out: string[] = [];
    for (const c of this.children) {
      if (c instanceof FakeElement) {
        if (!c.hidden && c.tagName === 'P') out.push(c.textContent);
        else out.push(...c.visibleTexts());
      }
    }
    return out;
  }
}

describe('spin display', () => {
  it('shows intrinsic spin by type and m_s only when set', () => {
    expect(spinText({ type: 'photon' })).toBe('spin: 1');
    expect(spinText({ type: 'proton' })).toBe('spin: 1/2');
    expect(spinText({ type: 'electron', spin: 0.5 })).toBe('spin: 1/2, m_s = +1/2');
    expect(spinText({ type: 'electron', spin: -0.5 })).toBe('spin: 1/2, m_s = −1/2');
  });
});

describe('speed display', () => {
  it('uses c for fast particles and km/s or m/s for slow ones', () => {
    expect(speedText(1)).toBe('speed: 1 c');
    expect(speedText(0.2472)).toBe('speed: 0.247 c');
    expect(speedText(0.005459492)).toBe('speed: 1637 km/s (0.00546 c)');
    expect(speedText(2200 / 2.99792458e8)).toBe('speed: 2200 m/s');
  });
});

describe('live particle inspector', () => {
  it('updates coordinates, orbital, energy, and speed in place without rebuilding the panel', () => {
    const prevDoc = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = {
      createElement: (tag: string) => new FakeElement(tag),
      createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
      querySelector: () => null,
    };
    try {
      const container = new FakeElement('div');
      const engine = new SimulationEngine(new FakeParticleManager().asManager());
      const panel = new InfoPanel(container as unknown as HTMLElement, engine);

      const bound: ParticleData = {
        id: 'e1',
        type: 'electron',
        position: { x: 0, y: 0, z: 0 },
        momentum: { x: 0, y: 0, z: 0 },
        orbital: { n: 1, l: 0, m: 0 },
      };
      panel.showParticle(bound, () => {});
      const deleteBtn = container.findById('delete-particle');
      expect(deleteBtn).toBeDefined();
      expect(container.visibleTexts()).toContain('x: 0.0 fm');
      expect(container.visibleTexts()).toContain('orbital: n=1, l=0, m=0');

      // Excited to 2p and moved
      panel.updateParticle({ ...bound, position: { x: 123.4, y: -56.7, z: 89 }, orbital: { n: 2, l: 1, m: 0 } });
      expect(container.findById('delete-particle')).toBe(deleteBtn);
      expect(container.visibleTexts()).toContain('x: 123.4 fm');
      expect(container.visibleTexts()).toContain('y: -56.7 fm');
      expect(container.visibleTexts()).toContain('z: 89.0 fm');
      expect(container.visibleTexts()).toContain('orbital: n=2, l=1, m=0');

      // Ionized: loses orbital, gains kinetic energy and speed
      panel.updateParticle({
        id: 'e1',
        type: 'electron',
        position: { x: 0, y: 250000, z: 0 },
        momentum: { x: 0, y: 0, z: 0 },
        energy: 7.6156,
        speed: 0.005459492,
      });
      expect(container.findById('delete-particle')).toBe(deleteBtn);
      const texts = container.visibleTexts();
      expect(texts).toContain('y: 250000.0 fm');
      expect(texts.some(t => t.startsWith('orbital:'))).toBe(false);
      expect(texts).toContain('energy: 7.616 eV');
      expect(texts).toContain('speed: 1637 km/s (0.00546 c)');
    } finally {
      if (prevDoc === undefined) delete (globalThis as { document?: unknown }).document;
      else (globalThis as { document?: unknown }).document = prevDoc;
    }
  });
});
