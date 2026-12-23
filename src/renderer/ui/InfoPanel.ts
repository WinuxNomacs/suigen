import { OrbitalState, ParticleData, Scenario, Vec3, WavefrontMode } from '../../shared/types';
import { getPresets, loadPreset } from '../scenarios/ScenarioLoader';
import { ParticleEdit, SimulationEngine } from '../physics/SimulationEngine';
import { formatEnergy } from '../particles/ParticleLabels';
import { SPEED_OF_LIGHT } from '../../shared/constants';
import { Child, h } from './dom';
import { EnergyDiagram, diagramStateFromParticles } from './EnergyDiagram';
import { Tutorial, tutorialSeen } from './Tutorial';
import {
  MyScenarios, ScenarioText, buildScenario, parseScenarioText, serializeScenario, textOf,
} from '../scenarios/userScenarios';
import { openScenarioFile, saveScenarioFile } from '../files';
import { GENERAL_SCALE_SIMPLIFICATIONS, ScaleBand, formatLengthScale, formatProbeEnergy, formatTimeScale } from '../scale/scaleModel';
import { REACTION_CHAINS, ReactionChain, ReactionChainId } from '../scale/reactionChains';
import { PROBE_PRESETS, PROBE_SIMPLIFICATIONS, ProbeParticle, ProbeResult } from '../scale/energyProbe';

type PanelMode = 'gallery' | 'description' | 'particle' | 'scale';

export type ScaleExplorerTab = 'free' | 'energy-probe' | ReactionChainId;

export interface ScalePanelState {
  band: ScaleBand;
  tab: ScaleExplorerTab;
  chain: ReactionChain | null;
  stepIndex: number;
  playing: boolean;
  probe: ProbeResult | null;
  probeParticle: ProbeParticle;
  probeEnergyEv: number;
  onSelectTab: (tab: ScaleExplorerTab) => void;
  onSelectStep: (index: number) => void;
  onTogglePlay: () => void;
  onFireProbe: (energyEv: number, particle: ProbeParticle) => void;
}

const PROBE_UNIT_OPTIONS: ReadonlyArray<[number, string]> = [
  [1, 'eV'],
  [1e3, 'keV'],
  [1e6, 'MeV'],
  [1e9, 'GeV'],
  [1e12, 'TeV'],
];

function splitEnergyUnit(ev: number): { value: number; multiplier: number } {
  for (let i = PROBE_UNIT_OPTIONS.length - 1; i >= 0; i--) {
    const [mult] = PROBE_UNIT_OPTIONS[i];
    if (ev >= mult * 0.999) {
      return { value: Number((ev / mult).toPrecision(4)), multiplier: mult };
    }
  }
  return { value: Number(ev.toPrecision(4)), multiplier: 1 };
}

export interface ParticleActions {
  onDelete?: () => void;
  onMove?: (position: Vec3) => void;
  onEdit?: (patch: ParticleEdit) => void;
  isMoving?: boolean;
}

interface ParticleEditorControls {
  posGroup?: HTMLElement;
  posX?: HTMLInputElement;
  posY?: HTMLInputElement;
  posZ?: HTMLInputElement;
  orbitalGroup?: HTMLElement;
  nSelect?: HTMLSelectElement;
  lSelect?: HTMLSelectElement;
  mSelect?: HTMLSelectElement;
  energyGroup?: HTMLElement;
  energyInput?: HTMLInputElement;
  spinSelect?: HTMLSelectElement;
}

interface ParticleView {
  id: string;
  type: HTMLElement;
  x: HTMLElement;
  y: HTMLElement;
  z: HTMLElement;
  spin: HTMLElement;
  orbital: HTMLElement;
  energy: HTMLElement;
  speed: HTMLElement;
  wavefront: HTMLElement;
  editor?: ParticleEditorControls;
}

function isFocused(el: HTMLElement | undefined): boolean {
  return !!el && typeof document !== 'undefined' && document.activeElement === el;
}

function populateSelect(select: HTMLSelectElement, options: Array<[string, string]>, value: string): void {
  const sig = options.map(([v, l]) => `${v}:${l}`).join('|');
  if (select.dataset?.optionsSig !== sig) {
    select.replaceChildren(...options.map(([v, l]) => h('option', { value: v }, l)));
    if (select.dataset) select.dataset.optionsSig = sig;
    select.value = value;
  } else if (!isFocused(select) && select.value !== value) {
    select.value = value;
  }
}

function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

function setOptionalText(el: HTMLElement, text: string | null): void {
  const hide = text === null;
  if (el.hidden !== hide) el.hidden = hide;
  if (text !== null && el.textContent !== text) el.textContent = text;
}

// Shown with every scenario and in the sandbox. Numbers are computed; see upcoming-changes.md, Phase 1.
const GENERAL_SIMPLIFICATIONS = [
  'No forces are simulated. Particles stay where they are placed; directional photons and scripted massive particles move in straight lines at constant speed, while spontaneous atomic and nuclear capture emissions are drawn as expanding single-photon probability wavefronts (dipole or spherical) whose full energy localizes to one point on detection.',
  'Energy levels use the hydrogen formula E = -13.598 eV / n\u00b2 (corrected for the proton\u2019s finite mass). It ignores fine structure and smaller corrections, which shift the n = 2 levels by 1 to 6 \u00d7 10\u207b\u2075 eV.',
  'Only s, p and d clouds up to n = 4 are drawn (4f is omitted). Points are sampled from the exact hydrogen probability density |\u03c8\u2099\u2097\u2098|\u00b2 (showing radial nodes and m = \u00b11 rings), inside a faint 90% boundary sphere.',
  'An electron absorbs a photon within \u00b10.05 eV of a transition energy. Real absorption is about 100,000 times more selective: the 2p level\u2019s natural width is about 0.4 \u00b5eV.',
  'The change between clouds is drawn as a short crossfade; how long a transition really takes is not modeled.',
  'Directional photon trails show orthogonal electric (gold) and magnetic (cyan) field oscillations; wave trails and wavefront crest spacings are drawn in proportion to the real wavelength only between about 4 pm and 31 pm (X-rays). Ultraviolet and visible light have wavelengths hundreds to thousands of times larger than the atom and are drawn shorter; gamma rays are drawn longer.',
  'Particle balls are markers, not sizes: electrons have no known size, and a proton\u2019s radius is about 0.84 fm.',
  'Times are real elapsed time. \u201c\u2248\u201d means the time includes a fast-forwarded span, labeled \u201cfast-forward\u201d while it plays.',
];

// Shown in the sandbox in addition to the general list.
const SANDBOX_SIMPLIFICATIONS = [
  'Every placed electron gets a hydrogen 1s cloud (charge Z = 1), on the nearest proton or, with no proton, where you click. The number of protons does not change its cloud or levels: around a helium nucleus the real jump from 1s to 2p takes 40.8 eV, not 10.2 eV.',
  'The Pauli principle is not enforced: any number of placed electrons share the 1s cloud, where only two fit.',
  'Deleting a proton leaves its electron clouds in place; nothing frees the electrons.',
  'A photon is absorbed as it enters the cloud\u2019s 90% surface. Real absorption has no single point of impact.',
  'A photon above the binding energy (13.6 eV from 1s) that reaches a cloud frees the electron. It leaves perpendicular to the photon\u2019s path, at a random angle around it (the most likely direction for polarized light, chosen once), and its slow departure is fast-forwarded. The proton\u2019s small recoil is not drawn.',
  'A placed neutron heads for the nearest free proton (no other proton or neutron within 20 fm) at 2,200 m/s, the speed of a room-temperature neutron. Its approach is fast-forwarded. Only one neutron approaches at a time; one placed during another approach, or with no free proton, stays where it is placed.',
  'Capture is certain here. A real slow neutron meeting a free proton is about 60 times more likely to bounce off (scattering, 20.5 barn) than to be captured (0.333 barn; NIST neutron data).',
  'Only a free proton captures a neutron; heavier captures such as n + d \u2192 tritium are real but not modeled. A neutron whose proton was moved away before it arrived stops where its approach ended.',
  'The capture gamma ray (2.22 MeV) is drawn as an expanding isotropic spherical wavepacket, matching unpolarized n + p capture; on detection it lands at a single point.',
];


/** Speed as a fraction of c for fast particles, in km/s or m/s for slow ones. */
export function speedText(v: number): string {
  if (v >= 0.01) return `speed: ${+v.toPrecision(3)} c`;
  const ms = v * SPEED_OF_LIGHT;
  return ms >= 1e4 ? `speed: ${+(ms / 1e3).toPrecision(4)} km/s (${+v.toPrecision(3)} c)` : `speed: ${+ms.toPrecision(4)} m/s`;
}

/** Intrinsic spin from the particle type, plus the projection m_s when the scenario sets it. */
export function spinText(p: Pick<ParticleData, 'type' | 'spin'>): string {
  if (p.type === 'photon') return 'spin: 1';
  if (p.spin === undefined) return 'spin: 1/2';
  return `spin: 1/2, m_s = ${p.spin > 0 ? '+' : '\u2212'}1/2`;
}

/** Angular distribution and live radius of an expanding single-photon wavefront. */
export function wavefrontText(mode: WavefrontMode, radiusFm?: number): string {
  const label = mode === 'dipole-pi' ? 'dipole (sin\u00b2\u03b8)'
    : mode === 'dipole-sigma' ? 'dipole ((1 + cos\u00b2\u03b8)/2)'
    : 'isotropic (spherical)';
  if (radiusFm === undefined) return `wavefront: ${label}`;
  const r = radiusFm >= 1000 ? `${(radiusFm / 1000).toFixed(1)} pm` : `${radiusFm.toFixed(1)} fm`;
  return `wavefront: ${label}, r = ${r}`;
}

function simplifications(extra: string[] = []): HTMLElement {
  return h('details', { class: 'simplifications' },
    h('summary', {}, 'Simplifications'),
    h('ul', {}, ...[...GENERAL_SIMPLIFICATIONS, ...extra].map(t => h('li', {}, t))),
  );
}

export class InfoPanel {
  private container: HTMLElement;
  private engine: SimulationEngine;
  private mode: PanelMode = 'gallery';
  private currentScenario: Scenario | null = null;
  private currentIsUser = false; // opened from a file or My scenarios: offers "Edit in sandbox"
  private inSandbox = false;
  private sandboxBase: Scenario | null = null; // the user scenario being edited, if any (prefills the save form)
  private galleryMessage: HTMLElement | null = null; // problems from the last file opened
  private myScenarios = new MyScenarios();
  private onLeaveParticle?: () => void;
  private onEnterScaleExplorer?: () => void;
  private onExitScaleExplorer?: () => void;
  private activeScaleKey: string | null = null;
  private activeProbeSig: string | null = null;
  private particleView: ParticleView | null = null;

  private tutorial: Tutorial;
  private energyDiagram = new EnergyDiagram();
  private getToolbarPhotonEnergy?: () => number;

  constructor(container: HTMLElement, engine: SimulationEngine, getToolbarPhotonEnergy?: () => number) {
    this.container = container;
    this.engine = engine;
    this.getToolbarPhotonEnergy = getToolbarPhotonEnergy;
    this.tutorial = new Tutorial(
      () => engine.tutorialFacts(),
      () => this.openPreset('deuterium-formation'),
      () => { if (this.mode === 'description' && this.inSandbox) this.renderSandbox(); },
    );
    this.renderGallery();
  }

  /** Called every frame. */
  update(): void {
    this.tutorial.update();
    if (this.mode === 'description') {
      const fallback = this.inSandbox ? this.getToolbarPhotonEnergy?.() : undefined;
      this.energyDiagram.update(diagramStateFromParticles(this.engine.getParticles(), fallback));
    }
  }

  private openPreset(key: string): void {
    const scenario = loadPreset(key);
    if (scenario) this.openScenario(scenario, false);
  }

  private openScenario(scenario: Scenario, isUser: boolean): void {
    this.tutorial.stop(false);
    this.engine.loadScenario(scenario.particles, scenario.events, scenario.compressions, scenario.extent);
    this.renderDescription(scenario, isUser);
  }

  private openSandbox(base: Scenario | null): void {
    this.sandboxBase = base;
    if (base) this.engine.loadScenario(base.particles, base.events, base.compressions, base.extent);
    else this.engine.loadScenario([], []);
    if (!base && !tutorialSeen()) this.tutorial.start(); // first visit
    this.renderSandbox();
  }

  /** Back from a particle's details: to whatever the panel showed before. */
  private renderCurrent(): void {
    if (this.inSandbox) this.renderSandbox();
    else if (this.currentScenario) this.renderDescription(this.currentScenario, this.currentIsUser);
    else this.renderGallery();
  }

  /** Called when the particle view is closed from inside the panel (back button). */
  setOnLeaveParticle(cb: () => void): void {
    this.onLeaveParticle = cb;
  }

  /** Connects the Gallery card and back button to Scale Explorer mode. */
  setScaleExplorerHandlers(handlers: { onEnter: () => void; onExit: () => void }): void {
    this.onEnterScaleExplorer = handlers.onEnter;
    this.onExitScaleExplorer = handlers.onExit;
  }

  /** Displays Scale Explorer details (free zoom, energy probe, or active reaction chain); skips DOM rebuild when unchanged. */
  showScaleBand(state: ScalePanelState): void {
    const { band, tab, chain, stepIndex, playing, probe, probeParticle, probeEnergyEv } = state;
    const probeSig = `${probe?.particle ?? probeParticle}|${probe?.energyEv ?? probeEnergyEv}`;
    const key = `${band.id}|${tab}|${stepIndex}|${playing}|${probeSig}`;
    if (this.mode === 'scale' && this.activeScaleKey === key) return;
    // Do not disrupt typing/selecting in the custom energy inputs during background band glides,
    // while still always updating immediately when the user fires a new probe.
    if (this.mode === 'scale' && tab === 'energy-probe' && this.activeProbeSig === probeSig && typeof document !== 'undefined') {
      const active = document.activeElement;
      if ((active instanceof HTMLInputElement || active instanceof HTMLSelectElement) && active.closest('#probe-form')) return;
    }
    this.mode = 'scale';
    this.activeScaleKey = key;
    this.activeProbeSig = probeSig;
    this.particleView = null;
    this.currentScenario = null;
    this.inSandbox = false;

    const back = this.backButton('back-to-gallery', '\u2190 Scenarios', () => {
      this.onExitScaleExplorer?.();
      this.renderGallery();
    });

    const tabBtn = (id: ScaleExplorerTab, label: string) => {
      const active = tab === id;
      const btn = h('button', {
        type: 'button',
        class: `chain-tab${active ? ' active' : ''}`,
        'data-chain': id,
        'aria-pressed': String(active),
      }, label);
      btn.addEventListener('click', () => state.onSelectTab(id));
      return btn;
    };
    const tabs = h('div', { id: 'scale-chain-tabs', class: 'scale-chain-tabs' },
      tabBtn('free', 'Free Zoom'),
      tabBtn('energy-probe', 'Energy Probe'),
      ...REACTION_CHAINS.map(c => tabBtn(c.id, c.shortLabel)),
    );

    const len = formatLengthScale(band.centerLogM);
    const time = formatTimeScale(band.centerLogM);
    const probeScaleE = formatProbeEnergy(band.centerLogM);

    let probeEl: HTMLElement | null = null;
    if (tab === 'energy-probe') {
      let chosenParticle: ProbeParticle = probe?.particle ?? probeParticle;
      const split = splitEnergyUnit(probe?.energyEv ?? probeEnergyEv);
      const input = h('input', {
        id: 'probe-energy-input',
        type: 'number',
        min: '0.000001',
        step: 'any',
        value: String(split.value),
        'aria-label': 'Probe energy value',
      }) as HTMLInputElement;
      const unitSelect = h('select', { id: 'probe-energy-unit', 'aria-label': 'Probe energy unit' },
        ...PROBE_UNIT_OPTIONS.map(([mult, label]) => h('option', { value: String(mult) }, label)),
      ) as HTMLSelectElement;
      unitSelect.value = String(split.multiplier);

      const currentEnergyEv = () => {
        const val = Number.parseFloat(input.value);
        const mult = Number(unitSelect.value) || 1;
        return Number.isFinite(val) && val > 0 ? val * mult : probeEnergyEv;
      };

      const makeParticleBtn = (p: ProbeParticle, label: string, id: string) => {
        const btn = h('button', {
          type: 'button',
          id,
          class: `probe-type-btn${chosenParticle === p ? ' active' : ''}`,
          'aria-pressed': String(chosenParticle === p),
        }, label);
        btn.addEventListener('click', () => {
          chosenParticle = p;
          state.onFireProbe(currentEnergyEv(), p);
        });
        return btn;
      };

      const presets = h('div', { id: 'probe-presets', class: 'probe-presets' }, ...PROBE_PRESETS.map(pr => {
        const active = probe !== null && probe.particle === pr.particle && Math.abs(probe.energyEv - pr.energyEv) / pr.energyEv < 0.01;
        const btn = h('button', {
          type: 'button',
          class: `probe-preset-btn${active ? ' active' : ''}`,
          'data-probe-preset': pr.id,
          title: pr.shortDesc,
        }, pr.label);
        btn.addEventListener('click', () => state.onFireProbe(pr.energyEv, pr.particle));
        return btn;
      }));

      const form = h('form', { id: 'probe-form', class: 'probe-form' },
        h('div', { class: 'probe-input-row' }, input, unitSelect),
        h('button', { type: 'submit', id: 'probe-fire-btn', class: 'probe-fire-btn' }, 'Fire probe'),
      );
      form.addEventListener('submit', e => {
        e.preventDefault();
        const ev = currentEnergyEv();
        if (Number.isFinite(ev) && ev > 0) state.onFireProbe(ev, chosenParticle);
      });

      const resultCard = probe ? h('div', { id: 'probe-result', class: 'probe-result' },
        h('div', { class: 'probe-regime-badge' }, probe.regimeName),
        h('div', { class: 'probe-target-line', id: 'probe-target-line' }, `Resonates at: ${probe.targetBandName}`),
        h('div', { class: 'probe-lambda-line', id: 'probe-lambda-line' }, `Wavelength \u03bb = ${probe.wavelengthText}`),
        probe.passedBandNames.length > 0 && h('div', { class: 'probe-passed-line' }, `Passes through: ${probe.passedBandNames.join(' \u2192 ')}`),
        h('div', { class: 'chain-step-title' }, probe.interactionTitle),
        h('p', { class: 'chain-step-narrative' }, probe.explanation),
        h('div', { class: 'equation chain-equation' },
          h('span', { class: 'eq-label' }, `${probe.equation.label}: `),
          h('span', { class: 'eq-tex' }, probe.equation.tex),
        ),
      ) : null;

      probeEl = h('div', { id: 'probe-panel', class: 'probe-panel' },
        h('div', { class: 'probe-type-row' },
          makeParticleBtn('photon', 'Photon (\u03b3)', 'probe-type-photon'),
          makeParticleBtn('electron', 'Electron (e\u207b)', 'probe-type-electron'),
        ),
        presets,
        form,
        resultCard,
      );
    }

    let chainEl: HTMLElement | null = null;
    if (chain) {
      const step = chain.steps[stepIndex] ?? chain.steps[0];
      const prevBtn = h('button', { type: 'button', id: 'chain-prev', class: 'chain-nav-btn' }, '\u2190 Prev') as HTMLButtonElement;
      prevBtn.disabled = stepIndex <= 0;
      prevBtn.addEventListener('click', () => state.onSelectStep(Math.max(0, stepIndex - 1)));

      const playBtn = h('button', {
        type: 'button',
        id: 'chain-play',
        class: `chain-nav-btn chain-play-btn${playing ? ' playing' : ''}`,
      }, playing ? 'Pause' : 'Play chain') as HTMLButtonElement;
      playBtn.addEventListener('click', state.onTogglePlay);

      const nextBtn = h('button', { type: 'button', id: 'chain-next', class: 'chain-nav-btn' }, 'Next \u2192') as HTMLButtonElement;
      nextBtn.disabled = stepIndex >= chain.steps.length - 1;
      nextBtn.addEventListener('click', () => state.onSelectStep(Math.min(chain.steps.length - 1, stepIndex + 1)));

      const dots = h('div', { class: 'chain-dots', id: 'chain-dots' }, ...chain.steps.map((s, idx) => {
        const dot = h('button', {
          type: 'button',
          class: `chain-dot${idx === stepIndex ? ' active' : ''}${idx < stepIndex ? ' done' : ''}`,
          'data-step': String(idx),
          title: s.title,
        }, String(idx + 1));
        dot.addEventListener('click', () => state.onSelectStep(idx));
        return dot;
      }));

      chainEl = h('div', { id: 'chain-stepper', class: 'chain-stepper' },
        h('div', { class: 'chain-header' },
          h('span', { class: 'chain-name' }, chain.name),
          h('span', { class: 'chain-counter', id: 'chain-counter' }, `Step ${stepIndex + 1} of ${chain.steps.length}`),
        ),
        dots,
        h('div', { class: 'chain-controls' }, prevBtn, playBtn, nextBtn),
        h('div', { class: 'chain-step-meta' }, `${step.scaleText} \u00b7 ${step.timeText}`),
        h('div', { class: 'chain-step-title', id: 'chain-step-title' }, step.title),
        h('p', { class: 'chain-step-narrative' }, step.narrative),
        h('div', { class: 'equation chain-equation' },
          h('span', { class: 'eq-label' }, `${step.equation.label}: `),
          h('span', { class: 'eq-tex' }, step.equation.tex),
        ),
        h('p', { class: 'chain-step-science' }, step.scienceNote),
      );
    }

    const sciBox = h('div', { id: 'science-content', class: 'science-content' },
      h('p', { class: 'sci-narrative' }, band.scienceNarrative),
      h('div', { class: 'sci-equations' }, ...band.equations.map(eq =>
        h('div', { class: 'equation' },
          h('span', { class: 'eq-label' }, `${eq.label}: `),
          h('span', { class: 'eq-tex' }, eq.tex),
        ),
      )),
      h('div', { class: 'sci-constants' },
        h('ul', {},
          h('li', {}, `Characteristic scale: ${len.human} (${len.power})`),
          h('li', {}, `Characteristic timescale: ~${time.human} (${time.power})`),
          h('li', {}, `Resolution probe energy (hc/\u03bb): ${probeScaleE}`),
          ...band.constants.map(c => h('li', {}, c)),
        ),
      ),
    );
    sciBox.hidden = true;
    const sciBtn = h('button', { id: 'toggle-science', class: 'toggle-science' }, 'Show Science \u25bc');
    sciBtn.addEventListener('click', () => {
      sciBox.hidden = !sciBox.hidden;
      sciBtn.textContent = sciBox.hidden ? 'Show Science \u25bc' : 'Hide Science \u25b2';
    });

    const simpItems = [
      ...(tab === 'energy-probe' ? PROBE_SIMPLIFICATIONS : []),
      ...(chain?.simplifications ?? []),
      ...band.simplifications,
      ...GENERAL_SCALE_SIMPLIFICATIONS,
    ];
    const simp = h('details', { class: 'simplifications' },
      h('summary', {}, 'Simplifications'),
      h('ul', {}, ...simpItems.map(t => h('li', {}, t))),
    );

    this.show(
      back,
      tabs,
      probeEl,
      chainEl,
      h('div', { class: 'desc-header' },
        h('div', { class: 'scale-band-badge', id: 'scale-band-badge' }, `${len.power} \u00b7 ${len.human}`),
        h('div', { class: 'desc-title', id: 'scale-band-title' }, band.name),
        h('div', { class: 'desc-summary' }, band.title),
      ),
      tab === 'free' && h('div', { class: 'desc-sections' },
        h('details', { open: 'true' }, h('summary', {}, 'What you are seeing'), h('p', {}, band.whatsHere)),
        h('details', {}, h('summary', {}, 'Why this scale matters'), h('p', {}, band.whyItMatters)),
      ),
      sciBtn,
      sciBox,
      simp,
    );
  }

  private show(...children: Child[]): void {
    this.container.replaceChildren(...children.filter((c): c is Node | string => !!c));
  }

  private card(key: string, name: string, title: string, summary: string, extraClass = ''): HTMLElement {
    const card = h('div', { class: `scenario-card ${extraClass}`.trim(), 'data-scenario': key },
      h('div', { class: 'card-name' }, name),
      h('div', { class: 'card-title' }, title),
      h('div', { class: 'card-summary' }, summary),
    );
    card.addEventListener('click', () => {
      if (key === 'sandbox') this.openSandbox(null);
      else if (key === 'scale-explorer') this.onEnterScaleExplorer?.();
      else this.openPreset(key);
    });
    return card;
  }

  private backButton(id: string, text: string, onClick: () => void): HTMLElement {
    const btn = h('button', { class: 'back-btn', id }, text);
    btn.addEventListener('click', onClick);
    return btn;
  }

  private renderGallery(): void {
    this.tutorial.stop(false);
    this.mode = 'gallery';
    this.activeScaleKey = null;
    this.particleView = null;
    this.currentScenario = null;
    this.inSandbox = false;
    const cards = Object.entries(getPresets()).map(([key, s]) => this.card(key, s.name, s.layman?.title ?? s.name, s.layman?.summary ?? s.description));

    const open = h('button', { class: 'panel-btn', id: 'open-scenario-file' }, 'Open scenario file\u2026');
    open.addEventListener('click', () => void this.openFromFile());

    this.show(
      h('h3', {}, 'Explore'),
      h('div', { class: 'scenario-gallery' }, ...cards),
      this.card(
        'scale-explorer',
        'Scale Explorer',
        'Hand to Fermions',
        'Zoom smoothly across 17 orders of magnitude from living tissue to quarks and quantum fields',
        'scale-explorer-card',
      ),
      this.card('sandbox', 'Sandbox', 'Free Exploration', 'Place particles freely and watch them interact', 'sandbox-card'),
      h('h3', {}, 'My scenarios'),
      this.galleryMessage,
      this.myScenarioList(),
      open,
    );
  }

  private myScenarioList(): HTMLElement {
    if (!this.myScenarios.available()) {
      return h('p', { class: 'hint' }, 'Browser storage is not available, so saved scenarios can only be reopened from their files.');
    }
    const entries = this.myScenarios.list();
    if (entries.length === 0) {
      return h('p', { class: 'hint', id: 'my-scenarios-empty' }, 'Scenarios you save from the sandbox appear here (kept in this browser on this device).');
    }
    return h('div', { class: 'scenario-gallery', id: 'my-scenarios' }, ...entries.map(entry => {
      // Stored text is checked again on every read: storage can be edited outside the app.
      const result = parseScenarioText(entry.text);
      const scenario = 'scenario' in result ? result.scenario : null;
      const del = h('button', { class: 'card-delete', title: 'Remove from My scenarios' }, '\u00d7');
      del.addEventListener('click', e => {
        e.stopPropagation();
        this.myScenarios.remove(entry.id);
        this.renderGallery();
      });
      const card = h('div', { class: 'scenario-card user-card', 'data-user-scenario': entry.id },
        del,
        h('div', { class: 'card-name' }, scenario ? scenario.name : 'Invalid scenario'),
        h('div', { class: 'card-summary' }, scenario
          ? scenario.description
          : `Fails the checks: ${'problems' in result ? result.problems[0] : ''}`),
        h('div', { class: 'card-date' }, `Saved ${new Date(entry.savedAt).toLocaleString()}`),
      );
      if (scenario) card.addEventListener('click', () => this.openScenario(scenario, true));
      return card;
    }));
  }

  private async openFromFile(): Promise<void> {
    const result = await openScenarioFile();
    if (!result.ok) {
      if (result.reason === 'canceled') return;
      this.showGalleryProblems('The file could not be opened', [
        result.reason === 'too-large' ? 'It is larger than 1 MB.' : result.message ?? 'Unknown error.',
      ]);
      return;
    }
    const parsed = parseScenarioText(result.text);
    if (!('scenario' in parsed)) {
      this.showGalleryProblems(`${result.fileName} was not loaded: it fails the checks`, parsed.problems);
      return;
    }
    this.galleryMessage = null;
    this.myScenarios.add(serializeScenario(parsed.scenario));
    this.openScenario(parsed.scenario, true);
  }

  private showGalleryProblems(title: string, problems: string[]): void {
    this.galleryMessage = h('div', { class: 'problems', id: 'open-problems' },
      h('strong', {}, title),
      h('ul', {}, ...problems.slice(0, 20).map(p => h('li', {}, p))),
      problems.length > 20 && h('p', {}, `and ${problems.length - 20} more`),
    );
    this.renderGallery();
  }

  private renderSandbox(): void {
    this.mode = 'description';
    this.particleView = null;
    this.currentScenario = null;
    this.inSandbox = true;
    const back = this.backButton('back-to-gallery', '\u2190 Scenarios', () => this.renderGallery());
    let tutorialArea: HTMLElement = this.tutorial.element;
    if (!this.tutorial.isActive()) {
      tutorialArea = h('button', { class: 'tutorial-open', id: 'tutorial-open' }, 'Show tutorial: make a deuteron');
      tutorialArea.addEventListener('click', () => {
        this.sandboxBase = null;
        this.engine.loadScenario([], []);
        this.tutorial.start();
        this.renderSandbox();
      });
    }
    const save = h('button', { class: 'panel-btn', id: 'save-scenario' }, 'Save as scenario\u2026');
    const formArea = h('div', { id: 'save-area' });
    save.addEventListener('click', () => formArea.replaceChildren(this.saveForm(formArea)));
    this.show(
      back,
      h('h3', {}, this.sandboxBase ? `Sandbox: editing \u201c${this.sandboxBase.name}\u201d` : 'Sandbox Mode'),
      tutorialArea,
      this.energyDiagram.element,
      h('p', { class: 'hint' }, 'Select a particle type from the toolbar, then click in the viewport to place it.'),
      h('p', { class: 'hint' }, 'Electrons settle around the nearest proton. Photons fly toward the nearest electron with the energy chosen under the \u03b3 button. Neutrons head for the nearest free proton and bind to it, releasing a gamma ray.'),
      h('p', { class: 'hint' }, 'An electron absorbs a photon only if its energy matches a jump to a higher orbital (10.2 eV takes 1s to 2p). A photon with more than the binding energy (13.6 eV from 1s; try 21.2 eV) frees the electron instead. Otherwise the photon passes straight through.'),
      save,
      formArea,
      simplifications(SANDBOX_SIMPLIFICATIONS),
    );
  }

  /** Name and description are required; the plain-language and science sections are optional. */
  private saveForm(area: HTMLElement): HTMLElement {
    const start = textOf(this.sandboxBase);
    const field = (key: keyof ScenarioText, label: string, multiline: boolean, required = false) => {
      const input = multiline ? h('textarea', { rows: '3' }) as HTMLTextAreaElement : h('input', { type: 'text' }) as HTMLInputElement;
      input.id = `save-${key}`;
      input.value = start[key] ?? '';
      if (required) input.required = true;
      return { key, input, row: h('label', { class: 'form-row' }, h('span', {}, required ? `${label} (required)` : label), input) };
    };
    const fields = [
      field('name', 'Name', false, true),
      field('description', 'Description', false, true),
      field('whatsHappening', "What's happening", true),
      field('whyItMatters', 'Why it matters', true),
      field('whatToWatch', 'What to watch', true),
      field('funFact', 'Fun fact', true),
      field('science', 'Science notes', true),
    ];
    const status = h('div', { class: 'form-status', id: 'save-status' });
    const submit = h('button', { class: 'panel-btn', id: 'save-submit', type: 'submit' }, window.suigenFiles ? 'Save\u2026' : 'Download file');
    const cancel = h('button', { class: 'panel-btn', type: 'button', id: 'save-cancel' }, 'Cancel');
    cancel.addEventListener('click', () => area.replaceChildren());
    const form = h('form', { class: 'save-form', id: 'save-form' },
      ...fields.map(f => f.row),
      h('p', { class: 'hint' }, 'Saves the scene from the start: every particle, placement, move and deletion, and what happened to them.'),
      h('div', { class: 'form-actions' }, submit, cancel),
      status,
    ) as HTMLFormElement;
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const text = Object.fromEntries(fields.map(f => [f.key, f.input.value])) as unknown as ScenarioText;
      if (!text.name.trim() || !text.description.trim()) {
        status.textContent = 'A name and a description are required.';
        return;
      }
      const scenario = buildScenario(this.engine.exportScenarioData(), text);
      const json = serializeScenario(scenario);
      const check = parseScenarioText(json); // the same checks a reopened file goes through
      if (!('scenario' in check)) {
        status.replaceChildren(h('strong', {}, 'Not saved: the scene fails the checks'), h('ul', {}, ...check.problems.map(p => h('li', {}, p))));
        return;
      }
      const kept = this.myScenarios.add(json);
      const saved = await saveScenarioFile(json, scenario.name);
      const parts: string[] = [];
      if (saved.ok) parts.push(`Saved ${saved.fileName}.`);
      else if (saved.reason === 'canceled') parts.push('No file saved.');
      else parts.push(`The file was not saved: ${saved.reason === 'too-large' ? 'larger than 1 MB' : saved.message ?? saved.reason}.`);
      parts.push(kept.ok ? 'Kept in My scenarios.' : kept.message);
      status.textContent = parts.join(' ');
      this.sandboxBase = scenario;
    });
    return form;
  }

  private renderDescription(scenario: Scenario, isUser = false): void {
    this.mode = 'description';
    this.particleView = null;
    this.currentScenario = scenario;
    this.currentIsUser = isUser;
    this.inSandbox = false;
    const back = this.backButton('back-to-gallery', '\u2190 Scenarios', () => this.renderGallery());

    const sec = scenario.layman?.sections ?? {};
    const section = (title: string, text: string | undefined, open = false) => {
      if (!text) return null;
      const d = h('details', {}, h('summary', {}, title), h('p', {}, text));
      (d as HTMLDetailsElement).open = open;
      return d;
    };

    let toggle: HTMLElement | null = null;
    let science: HTMLElement | null = null;
    const sci = scenario.scientific;
    if (sci) {
      science = h('div', { class: 'science-content', id: 'science-content' },
        h('p', { class: 'sci-narrative' }, sci.narrative),
        sci.equations.length > 0 && h('div', { class: 'sci-equations' }, ...sci.equations.map(eq =>
          h('div', { class: 'equation' },
            h('span', { class: 'eq-label' }, `${eq.label}:`),
            ' ',
            h('span', { class: 'eq-tex' }, eq.tex),
          ),
        )),
        sci.constants.length > 0 && h('div', { class: 'sci-constants' },
          h('strong', {}, 'Constants:'),
          h('ul', {}, ...sci.constants.map(c => h('li', {}, c))),
        ),
      );
      science.style.display = 'none';
      const content = science;
      const button = h('button', { class: 'toggle-science', id: 'toggle-science' }, 'Show Science \u25BC');
      button.addEventListener('click', () => {
        const showing = content.style.display !== 'none';
        content.style.display = showing ? 'none' : 'block';
        button.textContent = showing ? 'Show Science \u25BC' : 'Hide Science \u25B2';
      });
      toggle = button;
    }

    let edit: HTMLElement | null = null;
    if (isUser) {
      edit = h('button', { class: 'panel-btn', id: 'edit-in-sandbox' }, 'Edit in sandbox');
      edit.addEventListener('click', () => this.openSandbox(scenario));
    }

    this.show(
      back,
      h('div', { class: 'desc-header' },
        h('div', { class: 'desc-title' }, scenario.layman?.title ?? scenario.name),
        h('div', { class: 'desc-summary' }, scenario.layman?.summary ?? scenario.description),
      ),
      isUser && h('p', { class: 'hint' }, 'A user-made scenario. It passed the same checks as the built-in ones.'),
      edit,
      this.energyDiagram.element,
      h('div', { class: 'desc-sections' },
        section("What's happening", sec.whatsHappening, true),
        section('Why it matters', sec.whyItMatters),
        section('What to watch', sec.whatToWatch),
        section('Fun fact', sec.funFact),
      ),
      toggle,
      science,
      simplifications(scenario.simplifications),
    );
  }

  showParticle(p: ParticleData, actionsOrDelete?: ParticleActions | (() => void)): void {
    const actions: ParticleActions = typeof actionsOrDelete === 'function'
      ? { onDelete: actionsOrDelete }
      : (actionsOrDelete ?? {});
    this.mode = 'particle';
    const type = h('strong', {});
    const view: ParticleView = {
      id: p.id,
      type,
      x: h('p', {}),
      y: h('p', {}),
      z: h('p', {}),
      spin: h('p', {}),
      orbital: h('p', {}),
      energy: h('p', {}),
      speed: h('p', {}),
      wavefront: h('p', {}),
    };

    const editorEl = this.buildParticleEditor(p, actions, view);
    this.particleView = view;
    this.syncParticleView(p);

    let del: HTMLElement | null = null;
    if (actions.onDelete) {
      del = h('button', { class: 'delete-btn', id: 'delete-particle', title: 'Delete (Del)' }, 'Delete particle');
      del.addEventListener('click', actions.onDelete);
    }
    this.show(
      this.backButton('back-to-desc', '\u2190 Description', () => {
        this.onLeaveParticle?.();
        this.renderCurrent();
      }),
      h('h3', {}, 'Particle'),
      h('p', {}, type),
      view.x,
      view.y,
      view.z,
      view.spin,
      view.orbital,
      view.energy,
      view.speed,
      view.wavefront,
      editorEl,
      del,
      h('p', { class: 'hint' }, 'Drag a marker to move it (a nucleus moves with its electron clouds). Esc clears the selection.'),
    );
  }

  private buildParticleEditor(p: ParticleData, actions: ParticleActions, view: ParticleView): HTMLElement | null {
    if (!actions.onMove && !actions.onEdit) return null;
    const controls: ParticleEditorControls = {};
    const rows: Child[] = [];

    if (actions.onMove && !actions.isMoving) {
      const numInput = (id: string, label: string) => {
        const input = h('input', { id, type: 'number', step: 'any' }) as HTMLInputElement;
        return { input, cell: h('label', { class: 'coord-cell' }, h('span', {}, label), input) };
      };
      const x = numInput('edit-pos-x', 'x');
      const y = numInput('edit-pos-y', 'y');
      const z = numInput('edit-pos-z', 'z');
      const apply = h('button', { type: 'submit', class: 'panel-btn', id: 'edit-pos-apply' }, 'Move');
      const form = h('form', { class: 'editor-group', id: 'edit-pos-form' },
        h('div', { class: 'editor-label' }, 'Position (fm)'),
        h('div', { class: 'coord-row' }, x.cell, y.cell, z.cell),
        apply,
      );
      form.addEventListener('submit', e => {
        e.preventDefault();
        const nx = Number.parseFloat(x.input.value);
        const ny = Number.parseFloat(y.input.value);
        const nz = Number.parseFloat(z.input.value);
        if (Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)) {
          actions.onMove!({ x: nx, y: ny, z: nz });
        }
      });
      controls.posGroup = form;
      controls.posX = x.input;
      controls.posY = y.input;
      controls.posZ = z.input;
      rows.push(form);
    }

    if (actions.onEdit) {
      if (p.type === 'electron') {
        const nSelect = h('select', { id: 'edit-orbital-n', 'aria-label': 'Principal quantum number n' }) as HTMLSelectElement;
        const lSelect = h('select', { id: 'edit-orbital-l', 'aria-label': 'Orbital shape l' }) as HTMLSelectElement;
        const mSelect = h('select', { id: 'edit-orbital-m', 'aria-label': 'Magnetic quantum number m' }) as HTMLSelectElement;
        const applyOrbital = () => {
          const n = Number(nSelect.value);
          const maxL = Math.min(2, n - 1);
          const l = Math.min(Math.max(0, Number(lSelect.value)), maxL);
          const m = Math.min(Math.max(-l, Number(mSelect.value)), l);
          const orbital: OrbitalState = { n, l, m };
          actions.onEdit!({ orbital });
        };
        nSelect.addEventListener('change', applyOrbital);
        lSelect.addEventListener('change', applyOrbital);
        mSelect.addEventListener('change', applyOrbital);
        const group = h('div', { class: 'editor-group', id: 'edit-orbital-group' },
          h('div', { class: 'editor-label' }, 'Orbital'),
          h('div', { class: 'orbital-row' },
            h('label', {}, 'n', nSelect),
            h('label', {}, 'l', lSelect),
            h('label', {}, 'm', mSelect),
          ),
        );
        controls.orbitalGroup = group;
        controls.nSelect = nSelect;
        controls.lSelect = lSelect;
        controls.mSelect = mSelect;
        rows.push(group);
      }

      if (p.type === 'photon') {
        const energyInput = h('input', { id: 'edit-energy', type: 'number', min: '0.001', step: 'any' }) as HTMLInputElement;
        const apply = h('button', { type: 'submit', class: 'panel-btn', id: 'edit-energy-apply' }, 'Set eV');
        const form = h('form', { class: 'editor-group', id: 'edit-energy-form' },
          h('div', { class: 'editor-label' }, 'Photon energy (eV)'),
          h('div', { class: 'inline-row' }, energyInput, apply),
        );
        form.addEventListener('submit', e => {
          e.preventDefault();
          const ev = Number.parseFloat(energyInput.value);
          if (Number.isFinite(ev) && ev > 0) actions.onEdit!({ energy: ev });
        });
        controls.energyGroup = form;
        controls.energyInput = energyInput;
        rows.push(form);
      }

      const spinSelect = h('select', { id: 'edit-spin', 'aria-label': 'Spin projection' }) as HTMLSelectElement;
      const spinOpts: Array<[string, string]> = p.type === 'photon'
        ? [['', 'unset'], ['1', '+1'], ['-1', '\u22121']]
        : [['', 'unset'], ['0.5', '+1/2'], ['-0.5', '\u22121/2']];
      populateSelect(spinSelect, spinOpts, p.spin === undefined ? '' : String(p.spin));
      spinSelect.addEventListener('change', () => {
        const val = spinSelect.value;
        actions.onEdit!({ spin: val === '' ? null : Number(val) });
      });
      controls.spinSelect = spinSelect;
      rows.push(h('div', { class: 'editor-group', id: 'edit-spin-group' },
        h('label', { class: 'editor-label' }, 'Spin projection (m_s)', spinSelect),
      ));
    }

    if (rows.length === 0) return null;
    view.editor = controls;
    return h('div', { class: 'particle-editor', id: 'particle-editor' },
      h('div', { class: 'editor-heading' }, 'Edit at current time'),
      ...rows,
    );
  }

  /** Refreshes the displayed fields of the currently shown particle in place. */
  updateParticle(p: ParticleData): void {
    if (this.mode !== 'particle' || !this.particleView || this.particleView.id !== p.id) return;
    this.syncParticleView(p);
  }

  private syncParticleView(p: ParticleData): void {
    const view = this.particleView;
    if (!view) return;
    setText(view.type, p.type);
    setText(view.x, `x: ${p.position.x.toFixed(1)} fm`);
    setText(view.y, `y: ${p.position.y.toFixed(1)} fm`);
    setText(view.z, `z: ${p.position.z.toFixed(1)} fm`);
    setText(view.spin, spinText(p));
    setOptionalText(view.orbital, p.orbital ? `orbital: n=${p.orbital.n}, l=${p.orbital.l}, m=${p.orbital.m}` : null);
    setOptionalText(view.energy, p.energy !== undefined ? `energy: ${formatEnergy(p.energy)}` : null);
    setOptionalText(view.speed, p.speed !== undefined ? speedText(p.speed) : null);
    setOptionalText(view.wavefront, p.wavefront ? wavefrontText(p.wavefront, p.wavefrontRadius) : null);

    const ed = view.editor;
    if (!ed) return;
    if (ed.posX && !isFocused(ed.posX)) ed.posX.value = String(Math.round(p.position.x * 10) / 10);
    if (ed.posY && !isFocused(ed.posY)) ed.posY.value = String(Math.round(p.position.y * 10) / 10);
    if (ed.posZ && !isFocused(ed.posZ)) ed.posZ.value = String(Math.round(p.position.z * 10) / 10);
    if (ed.orbitalGroup && ed.nSelect && ed.lSelect && ed.mSelect) {
      const bound = !!p.orbital;
      if (ed.orbitalGroup.hidden !== !bound) ed.orbitalGroup.hidden = !bound;
      if (p.orbital) {
        const { n, l, m } = p.orbital;
        populateSelect(ed.nSelect, [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']], String(n));
        const allL: Array<[string, string]> = [['0', '0 (s)'], ['1', '1 (p)'], ['2', '2 (d)']];
        const lOpts = allL.slice(0, Math.min(3, n));
        populateSelect(ed.lSelect, lOpts, String(l));
        const mOpts: Array<[string, string]> = [];
        for (let mv = -l; mv <= l; mv++) mOpts.push([String(mv), mv > 0 ? `+${mv}` : String(mv)]);
        populateSelect(ed.mSelect, mOpts, String(m));
      }
    }
    if (ed.energyInput && !isFocused(ed.energyInput) && p.energy !== undefined) {
      ed.energyInput.value = String(Number(p.energy.toPrecision(6)));
    }
    if (ed.spinSelect && !isFocused(ed.spinSelect)) {
      const target = p.spin === undefined ? '' : String(p.spin);
      if (ed.spinSelect.value !== target) ed.spinSelect.value = target;
    }
  }

  clearSelection(): void {
    if (this.mode === 'particle') {
      this.particleView = null;
      this.renderCurrent();
    }
  }
}
