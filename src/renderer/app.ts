import * as THREE from 'three';
import { SceneManager } from './scene/SceneManager';
import { computeScaleBar } from './scene/scaleBar';
import { ParticleManager } from './particles/ParticleManager';
import { particleIdOf } from './particles/ParticleFactory';
import { SimulationEngine } from './physics/SimulationEngine';
import { Toolbar } from './ui/Toolbar';
import { Timeline } from './ui/Timeline';
import { InfoPanel, ScaleExplorerTab } from './ui/InfoPanel';
import { h } from './ui/dom';
import { resolveShortcut } from './ui/shortcuts';
import { ParticleData, ParticleType, Vec3 } from '../shared/types';
import { TICKS_PER_REAL_SECOND } from '../shared/constants';
import { SCALE_EXPLORER_EXTENT, ScaleExplorer } from './scale/ScaleExplorer';
import {
  SCALE_BANDS,
  formatLengthScale,
  formatProbeEnergy,
  formatTimeScale,
  logMetersToSlider,
  sliderToLogMeters,
} from './scale/scaleModel';
import { ReactionChain, getReactionChain } from './scale/reactionChains';
import { ProbeParticle, ProbeResult, evaluateProbe } from './scale/energyProbe';

const appEl = document.getElementById('app')!;
const toolbarEl = document.getElementById('toolbar')!;
const timelineEl = document.getElementById('timeline')!;
const scaleExplorerBar = document.getElementById('scale-explorer-bar')!;
const scaleBandStopsEl = document.getElementById('scale-band-stops')!;
const scaleSliderEl = document.getElementById('scale-slider') as HTMLInputElement;
const scaleBarReadoutEl = document.getElementById('scale-bar-readout')!;
const viewport = document.getElementById('viewport')!;
const sceneManager = new SceneManager(viewport);
const particleManager = new ParticleManager(sceneManager.scene);
const scaleExplorer = new ScaleExplorer(sceneManager.scene);
const engine = new SimulationEngine(particleManager);
engine.setOnLoad(() => {
  sceneManager.frame(engine.getExtent());
  // Scenario particle ids repeat between scenarios (s0, s1, ...), so a selection must not carry over.
  clearSelection();
});

const toolbar = new Toolbar();
const timeline = new Timeline(engine);
const infoPanel = new InfoPanel(document.getElementById('info-panel')!, engine, () => toolbar.getPhotonEnergy());

// Add color legend to viewport
const legend = document.createElement('div');
legend.id = 'legend';
for (const [type, color] of [['proton', '#ff4444'], ['electron', '#4488ff'], ['neutron', '#888888'], ['photon', '#ffdd44']]) {
  const item = document.createElement('div');
  item.className = 'legend-item';
  const dot = document.createElement('span');
  dot.className = 'legend-dot';
  dot.style.background = color;
  item.append(dot, ` ${type}`);
  legend.append(item);
}
viewport.appendChild(legend);

// Viewport controls overlay (top-right): labels toggle, bloom FX toggle, reset camera, shortcuts help.
let labelsVisible = true;
const FX_STORAGE_KEY = 'suigen.fx';
let fxEnabled = (() => {
  try { return window.localStorage?.getItem(FX_STORAGE_KEY) !== 'off'; } catch { return true; }
})();
sceneManager.setBloomEnabled(fxEnabled);

const btnLabels = h('button', {
  id: 'btn-labels',
  class: 'viewport-btn on',
  type: 'button',
  title: 'Toggle particle labels (L)',
  'aria-pressed': 'true',
}, 'Labels') as HTMLButtonElement;
const btnFx = h('button', {
  id: 'btn-fx',
  class: `viewport-btn${fxEnabled ? ' on' : ''}`,
  type: 'button',
  title: 'Toggle glow / bloom effects',
  'aria-pressed': String(fxEnabled),
}, 'FX') as HTMLButtonElement;
const btnResetView = h('button', {
  id: 'btn-reset-view',
  class: 'viewport-btn',
  type: 'button',
  title: 'Reset camera view (R)',
}, 'Reset view') as HTMLButtonElement;
const btnShortcuts = h('button', {
  id: 'btn-shortcuts',
  class: 'viewport-btn',
  type: 'button',
  title: 'Keyboard shortcuts',
  'aria-expanded': 'false',
}, '?') as HTMLButtonElement;
const shortcutsPopover = h('div', { id: 'shortcuts-popover', class: 'shortcuts-popover' },
  h('div', { class: 'shortcuts-title' }, 'Shortcuts'),
  ...[
    ['Space', 'Play / pause'],
    ['\u2190 / \u2192', 'Step back / forward'],
    ['L', 'Toggle labels'],
    ['R', 'Reset camera view'],
    ['Del', 'Delete selected'],
    ['Esc', 'Clear selection'],
  ].map(([k, desc]) => h('div', { class: 'shortcut-row' }, h('kbd', {}, k), h('span', {}, desc))),
);
shortcutsPopover.hidden = true;

function toggleLabels(): void {
  labelsVisible = !labelsVisible;
  particleManager.setLabelsVisible(labelsVisible);
  scaleExplorer.setLabelsVisible(labelsVisible);
  btnLabels.classList.toggle('on', labelsVisible);
  btnLabels.setAttribute('aria-pressed', String(labelsVisible));
}

btnLabels.addEventListener('click', toggleLabels);
btnFx.addEventListener('click', () => {
  fxEnabled = !fxEnabled;
  sceneManager.setBloomEnabled(fxEnabled);
  btnFx.classList.toggle('on', fxEnabled);
  btnFx.setAttribute('aria-pressed', String(fxEnabled));
  try { window.localStorage?.setItem(FX_STORAGE_KEY, fxEnabled ? 'on' : 'off'); } catch { /* ignore */ }
});
btnResetView.addEventListener('click', () => sceneManager.resetCamera());
btnShortcuts.addEventListener('click', () => {
  shortcutsPopover.hidden = !shortcutsPopover.hidden;
  btnShortcuts.classList.toggle('on', !shortcutsPopover.hidden);
  btnShortcuts.setAttribute('aria-expanded', String(!shortcutsPopover.hidden));
});

const viewportControls = h('div', { id: 'viewport-controls' }, btnLabels, btnFx, btnResetView, btnShortcuts, shortcutsPopover);
viewport.appendChild(viewportControls);

// Dynamic scale bar (bottom-right of viewport)
const scaleBarLine = h('div', { class: 'scale-bar-line' });
const scaleBarLabel = h('span', { class: 'scale-bar-label' });
const scaleBar = h('div', { id: 'scale-bar', title: 'Scale at the camera orbit target' }, scaleBarLabel, scaleBarLine);
viewport.appendChild(scaleBar);
let lastScaleKey = '';

// Scale Explorer viewport HUD (bottom-left; shown only while Scale Explorer is active).
const hudLengthEl = h('span', { id: 'scale-hud-length', class: 'scale-hud-value' });
const hudTimeEl = h('span', { id: 'scale-hud-time', class: 'scale-hud-value' });
const hudProbeEl = h('span', { id: 'scale-hud-probe', class: 'scale-hud-value' });
const scaleHud = h('div', { id: 'scale-hud' },
  h('div', { class: 'scale-hud-row' }, h('span', { class: 'scale-hud-key' }, 'Length'), hudLengthEl),
  h('div', { class: 'scale-hud-row' }, h('span', { class: 'scale-hud-key' }, 'Time'), hudTimeEl),
  h('div', { class: 'scale-hud-row' }, h('span', { class: 'scale-hud-key' }, 'Probe E = hc/\u03bb'), hudProbeEl),
  h('div', { class: 'scale-hud-hint' }, 'Scroll or slider to zoom \u00b7 Drag to orbit'),
);
scaleHud.hidden = true;
viewport.appendChild(scaleHud);

const CHAIN_STEP_DURATION_SEC = 4.5;
let scaleTab: ScaleExplorerTab = 'free';
let activeChain: ReactionChain | null = null;
let chainStepIndex = 0;
let chainPlaying = false;
let chainElapsedSec = 0;
let activeProbe: ProbeResult | null = null;
let lastProbeParticle: ProbeParticle = 'photon';
let lastProbeEnergyEv = 100_000;

function syncScalePanel(): void {
  if (!scaleExplorer.isActive()) return;
  infoPanel.showScaleBand({
    band: scaleExplorer.getActiveBand(),
    tab: scaleTab,
    chain: activeChain,
    stepIndex: chainStepIndex,
    playing: chainPlaying,
    probe: activeProbe,
    probeParticle: lastProbeParticle,
    probeEnergyEv: lastProbeEnergyEv,
    onSelectTab: selectScaleTab,
    onSelectStep: goToChainStep,
    onTogglePlay: toggleChainPlay,
    onFireProbe: fireEnergyProbe,
  });
}

function clearReactionChain(): void {
  if (scaleTab === 'free' && !activeChain && !activeProbe && !chainPlaying) return;
  scaleTab = 'free';
  activeChain = null;
  activeProbe = null;
  chainStepIndex = 0;
  chainPlaying = false;
  chainElapsedSec = 0;
  scaleExplorer.setReactionEffect(null);
  syncScalePanel();
}

function goToChainStep(index: number): void {
  if (!activeChain) return;
  const clamped = Math.max(0, Math.min(activeChain.steps.length - 1, index));
  chainStepIndex = clamped;
  chainElapsedSec = 0;
  const step = activeChain.steps[clamped];
  scaleExplorer.setReactionEffect(step.effect);
  scaleExplorer.glideTo(step.logMeters);
  syncScalePanel();
}

function fireEnergyProbe(energyEv: number, particle: ProbeParticle): void {
  scaleTab = 'energy-probe';
  activeChain = null;
  chainPlaying = false;
  lastProbeParticle = particle;
  lastProbeEnergyEv = energyEv;
  activeProbe = evaluateProbe(energyEv, particle);
  scaleExplorer.fireProbe(activeProbe, true);
  syncScalePanel();
}

function selectScaleTab(tab: ScaleExplorerTab): void {
  if (tab === 'free') {
    clearReactionChain();
    return;
  }
  if (tab === 'energy-probe') {
    fireEnergyProbe(lastProbeEnergyEv, lastProbeParticle);
    return;
  }
  const chain = getReactionChain(tab);
  if (!chain) return;
  scaleTab = tab;
  activeProbe = null;
  activeChain = chain;
  chainPlaying = false;
  chainElapsedSec = 0;
  goToChainStep(0);
}

function toggleChainPlay(): void {
  if (!activeChain) return;
  if (!chainPlaying && chainStepIndex >= activeChain.steps.length - 1) {
    goToChainStep(0);
  }
  chainPlaying = !chainPlaying;
  chainElapsedSec = 0;
  syncScalePanel();
}

const scaleBandButtons = new Map<string, HTMLButtonElement>();
for (const band of SCALE_BANDS) {
  const btn = h('button', {
    type: 'button',
    class: 'scale-stop-btn',
    'data-band': band.id,
    title: `${band.name} (${formatLengthScale(band.centerLogM).power})`,
  }, band.shortLabel) as HTMLButtonElement;
  btn.addEventListener('click', () => {
    clearReactionChain();
    scaleExplorer.jumpToBand(band.id);
  });
  scaleBandStopsEl.appendChild(btn);
  scaleBandButtons.set(band.id, btn);
}

scaleSliderEl.addEventListener('input', () => {
  clearReactionChain();
  scaleExplorer.setLogMeters(sliderToLogMeters(Number(scaleSliderEl.value)));
});

scaleExplorer.setOnChange((logMeters, band) => {
  const len = formatLengthScale(logMeters);
  const time = formatTimeScale(logMeters);
  const probe = formatProbeEnergy(logMeters);
  const sliderVal = logMetersToSlider(logMeters).toFixed(4);
  if (document.activeElement !== scaleSliderEl) scaleSliderEl.value = sliderVal;
  scaleBarReadoutEl.textContent = `${len.human} (${len.power})`;
  hudLengthEl.textContent = `${len.human} (${len.power})`;
  hudTimeEl.textContent = `~${time.human} (${time.power})`;
  hudProbeEl.textContent = probe;
  for (const [id, btn] of scaleBandButtons) {
    const on = id === band.id;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', String(on));
  }
  syncScalePanel();
});

function enterScaleExplorer(): void {
  engine.pause();
  clearSelection();
  engine.loadScenario([], []);
  scaleTab = 'free';
  activeChain = null;
  activeProbe = null;
  chainStepIndex = 0;
  chainPlaying = false;
  chainElapsedSec = 0;
  appEl.classList.add('scale-mode');
  toolbarEl.hidden = true;
  timelineEl.hidden = true;
  legend.hidden = true;
  scaleBar.hidden = true;
  scaleExplorerBar.hidden = false;
  scaleHud.hidden = false;
  sceneManager.setAxesVisible(false);
  sceneManager.controls.enableZoom = false;
  sceneManager.resize();
  sceneManager.frame(SCALE_EXPLORER_EXTENT);
  scaleExplorer.setLabelsVisible(labelsVisible);
  scaleExplorer.enter();
}

function exitScaleExplorer(): void {
  if (!scaleExplorer.isActive()) return;
  scaleTab = 'free';
  activeChain = null;
  activeProbe = null;
  chainPlaying = false;
  scaleExplorer.exit();
  appEl.classList.remove('scale-mode');
  toolbarEl.hidden = false;
  timelineEl.hidden = false;
  legend.hidden = false;
  scaleBar.hidden = false;
  scaleExplorerBar.hidden = true;
  scaleHud.hidden = true;
  sceneManager.setAxesVisible(true);
  sceneManager.controls.enableZoom = true;
  sceneManager.resize();
  sceneManager.frame(engine.getExtent());
}

infoPanel.setScaleExplorerHandlers({ onEnter: enterScaleExplorer, onExit: exitScaleExplorer });

// Capture mouse wheel inside Scale Explorer so scrolling zooms logarithmically instead of OrbitControls dolly.
viewport.addEventListener('wheel', (event) => {
  if (!scaleExplorer.isActive()) return;
  event.preventDefault();
  clearReactionChain();
  scaleExplorer.zoomByWheel(event.deltaY);
}, { passive: false, capture: true });

function updateScaleBar(): void {
  const spec = computeScaleBar(sceneManager.fmPerPixel());
  if (!spec) return;
  const key = `${spec.label}|${spec.widthPx}`;
  if (key === lastScaleKey) return;
  lastScaleKey = key;
  scaleBarLabel.textContent = spec.label;
  scaleBarLine.style.width = `${spec.widthPx}px`;
}

function nearest(type: ParticleType, pos: Vec3): ParticleData | undefined {
  let best: ParticleData | undefined;
  let bestDist = Infinity;
  for (const p of particleManager.getAllParticles()) {
    if (p.type !== type) continue;
    const d = Math.hypot(p.position.x - pos.x, p.position.y - pos.y, p.position.z - pos.z);
    if (d < bestDist) {
      best = p;
      bestDist = d;
    }
  }
  return best;
}

// Sandbox defaults: electrons settle into 1s around a proton, photons aim at the atom.
function placementDefaults(type: ParticleType, pos: Vec3): { position: Vec3; extra: Partial<ParticleData> } {
  if (type === 'electron') {
    const proton = nearest('proton', pos);
    return {
      position: proton ? { ...proton.position } : pos,
      extra: { orbital: { n: 1, l: 0, m: 0 } },
    };
  }
  if (type === 'photon') {
    const target = nearest('electron', pos)?.position ?? nearest('proton', pos)?.position ?? { x: 0, y: 0, z: 0 };
    let direction = { x: target.x - pos.x, y: target.y - pos.y, z: target.z - pos.z };
    if (Math.hypot(direction.x, direction.y, direction.z) < 1e-6) direction = { x: 1, y: 0, z: 0 };
    return { position: pos, extra: { direction, energy: toolbar.getPhotonEnergy() } };
  }
  return { position: pos, extra: {} };
}

// Raycaster
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
const placementPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function setRay(event: MouseEvent): void {
  const rect = viewport.getBoundingClientRect();
  mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(mouse, sceneManager.camera);
}

// --- Selection -------------------------------------------------------------------------------

let selectedId: string | null = null;

function moveSelectedTo(id: string, target: Vec3): void {
  const handle = particleManager.getParticle(id);
  if (!handle || engine.isMoving(id)) return;
  const limit = engine.getExtent();
  const to = new THREE.Vector3(target.x, target.y, target.z);
  if (to.length() > limit) to.setLength(limit);
  const from = handle.data.position;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const moves = particleManager.getDragGroup(id).map(gid => {
    const p = particleManager.getParticle(gid)!.data.position;
    return { id: gid, position: { x: p.x + dx, y: p.y + dy, z: p.z + dz } };
  });
  engine.moveParticles(moves);
}

function select(id: string): void {
  const p = particleManager.getParticle(id);
  if (!p) return;
  selectedId = id;
  particleManager.setSelected(id);
  infoPanel.showParticle(p.data, {
    onDelete: deleteSelected,
    isMoving: engine.isMoving(id),
    onMove: pos => moveSelectedTo(id, pos),
    onEdit: patch => { engine.editParticle(id, patch); },
  });
}

function clearSelection(): void {
  selectedId = null;
  particleManager.setSelected(null);
  infoPanel.clearSelection();
}

function deleteSelected(): void {
  if (!selectedId) return;
  const id = selectedId;
  clearSelection();
  engine.removeUserParticle(id);
}

infoPanel.setOnLeaveParticle(() => {
  selectedId = null;
  particleManager.setSelected(null);
});

document.addEventListener('keydown', (e) => {
  const action = resolveShortcut(e, selectedId !== null);
  if (scaleExplorer.isActive()) {
    if (action === 'clear-selection') {
      shortcutsPopover.hidden = true;
      btnShortcuts.classList.remove('on');
      btnShortcuts.setAttribute('aria-expanded', 'false');
    } else if (action === 'toggle-labels') {
      toggleLabels();
    } else if (action === 'reset-view') {
      sceneManager.frame(SCALE_EXPLORER_EXTENT);
    } else if (action === 'toggle-play' && activeChain) {
      e.preventDefault();
      toggleChainPlay();
    } else if (action === 'step-forward' || action === 'step-back') {
      e.preventDefault();
      if (activeChain) {
        goToChainStep(chainStepIndex + (action === 'step-forward' ? 1 : -1));
      } else {
        const idx = SCALE_BANDS.findIndex(b => b.id === scaleExplorer.getActiveBand().id);
        const next = action === 'step-forward' ? Math.min(SCALE_BANDS.length - 1, idx + 1) : Math.max(0, idx - 1);
        scaleExplorer.jumpToBand(SCALE_BANDS[next].id);
      }
    }
    return;
  }
  if (action === 'delete') {
    e.preventDefault();
    deleteSelected();
  } else if (action === 'clear-selection') {
    clearSelection();
    shortcutsPopover.hidden = true;
    btnShortcuts.classList.remove('on');
    btnShortcuts.setAttribute('aria-expanded', 'false');
  } else if (action === 'toggle-labels') {
    toggleLabels();
  } else if (action === 'reset-view') {
    sceneManager.resetCamera();
  } else if (action === 'toggle-play') {
    e.preventDefault();
    engine.togglePlay();
  } else if (action === 'step-back') {
    e.preventDefault();
    engine.stepBack();
  } else if (action === 'step-forward') {
    e.preventDefault();
    engine.stepForward();
  }
});

// --- Dragging --------------------------------------------------------------------------------
// A drag that starts on a marker moves that particle (a nucleon moves its whole atom) in the
// horizontal plane through it. Clouds are not handles, so the camera can still be rotated.

// A click that ends a drag is not a click: ignore it if the pointer moved more than this.
const DRAG_THRESHOLD_PX = 5;
let pointerDown: { x: number; y: number } | null = null;

interface Drag {
  handleId: string;
  start: Map<string, THREE.Vector3>;
  plane: THREE.Plane;
  grab: THREE.Vector3;
  moved: boolean;
  pointerId: number;
}
let drag: Drag | null = null;

function markerUnderPointer(event: MouseEvent): string | undefined {
  if (scaleExplorer.isActive()) return;
  setRay(event);
  const hits = raycaster.intersectObjects(particleManager.getMarkers(), false);
  return hits.length > 0 ? particleIdOf(hits[0].object) : undefined;
}

// Capture phase: runs before OrbitControls' own pointerdown on the canvas, so it can disable them.
viewport.addEventListener('pointerdown', (event) => {
  pointerDown = { x: event.clientX, y: event.clientY };
  if (event.button !== 0 || toolbar.getSelectedType()) return;
  const id = markerUnderPointer(event);
  if (!id || engine.isMoving(id)) return;
  const handle = particleManager.getParticle(id)!;
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -handle.data.position.y);
  const grab = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
  if (!grab) return;
  const start = new Map<string, THREE.Vector3>();
  for (const gid of particleManager.getDragGroup(id)) {
    const p = particleManager.getParticle(gid)!.data.position;
    start.set(gid, new THREE.Vector3(p.x, p.y, p.z));
  }
  drag = { handleId: id, start, plane, grab, moved: false, pointerId: event.pointerId };
  sceneManager.controls.enabled = false;
  viewport.setPointerCapture(event.pointerId);
}, { capture: true });

function dragTargets(event: PointerEvent): Map<string, THREE.Vector3> | null {
  if (!drag || scaleExplorer.isActive()) return null;
  setRay(event);
  const hit = raycaster.ray.intersectPlane(drag.plane, new THREE.Vector3());
  if (!hit) return null;
  const delta = hit.sub(drag.grab);
  // Keep the dragged particle within the framed extent.
  const handleTo = drag.start.get(drag.handleId)!.clone().add(delta);
  const limit = engine.getExtent();
  if (handleTo.length() > limit) {
    handleTo.setLength(limit);
    delta.copy(handleTo).sub(drag.start.get(drag.handleId)!);
  }
  const targets = new Map<string, THREE.Vector3>();
  for (const [id, from] of drag.start) targets.set(id, from.clone().add(delta));
  return targets;
}

viewport.addEventListener('pointermove', (event) => {
  if (!drag || event.pointerId !== drag.pointerId) return;
  if (!drag.moved && pointerDown && Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y) <= DRAG_THRESHOLD_PX) return;
  drag.moved = true;
  const targets = dragTargets(event);
  if (!targets) return;
  // Preview only; the move is recorded in the event log on release.
  for (const [id, pos] of targets) particleManager.updatePosition(id, { x: pos.x, y: pos.y, z: pos.z });
});

function endDrag(event: PointerEvent, commit: boolean): void {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const d = drag;
  const targets = commit && d.moved ? dragTargets(event) : null; // needs `drag` still set
  drag = null;
  sceneManager.controls.enabled = true;
  if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
  if (!d.moved) return;
  if (targets) {
    engine.moveParticles([...targets].map(([id, p]) => ({ id, position: { x: p.x, y: p.y, z: p.z } })));
  } else {
    // Cancelled: put the previewed particles back.
    for (const [id, p] of d.start) particleManager.updatePosition(id, { x: p.x, y: p.y, z: p.z });
  }
  select(d.handleId);
}

viewport.addEventListener('pointerup', (event) => endDrag(event, true));
viewport.addEventListener('pointercancel', (event) => endDrag(event, false));

// --- Clicking --------------------------------------------------------------------------------

viewport.addEventListener('click', (event) => {
  const start = pointerDown;
  pointerDown = null;
  if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > DRAG_THRESHOLD_PX) return;

  if (scaleExplorer.isActive()) return;
  setRay(event);
  const selectedType = toolbar.getSelectedType();

  if (selectedType) {
    // intersectPlane returns null when the ray misses the floor (e.g. clicking the sky).
    const hit = raycaster.ray.intersectPlane(placementPlane, new THREE.Vector3());
    if (hit) {
      const clicked = { x: hit.x, y: hit.y, z: hit.z };
      if (selectedType === 'neutron') {
        engine.addUserNeutron(clicked); // heads for the nearest free proton, if any
      } else {
        const { position, extra } = placementDefaults(selectedType, clicked);
        engine.addUserParticle(selectedType, position, extra);
      }
      toolbar.clearSelection();
    }
    return;
  }

  // Markers take priority over clouds, and clouds over expanding wavefronts, so inner atoms stay clickable.
  const hits = raycaster.intersectObjects(particleManager.getMarkers(), false);
  if (hits.length === 0) hits.push(...raycaster.intersectObjects(particleManager.getClouds(), true));
  if (hits.length === 0) hits.push(...raycaster.intersectObjects(particleManager.getWavefronts(), false));
  const id = hits.length > 0 ? particleIdOf(hits[0].object) : undefined;
  if (id && particleManager.getParticle(id)) {
    select(id);
  } else {
    clearSelection();
  }
});

// Animation loop
let lastTime = performance.now();

function animate(): void {
  requestAnimationFrame(animate);

  const now = performance.now();
  const deltaSec = (now - lastTime) / 1000;
  lastTime = now;

  if (scaleExplorer.isActive()) {
    if (activeChain && chainPlaying) {
      chainElapsedSec += deltaSec;
      if (chainElapsedSec >= CHAIN_STEP_DURATION_SEC) {
        if (chainStepIndex < activeChain.steps.length - 1) {
          goToChainStep(chainStepIndex + 1);
        } else {
          chainPlaying = false;
          syncScalePanel();
        }
      }
    }
    scaleExplorer.update(deltaSec);
    sceneManager.render();
    return;
  }

  if (engine.state.playing) {
    engine.tick(deltaSec * TICKS_PER_REAL_SECOND);
  }

  // The selection ends when its particle stops existing (rewound before its spawn, absorbed, departed).
  const selected = selectedId ? particleManager.getParticle(selectedId) : undefined;
  if (selected) infoPanel.updateParticle(selected.data);
  else if (selectedId) clearSelection();

  particleManager.update(engine.state.time);
  timeline.update();
  infoPanel.update();
  sceneManager.render();
  updateScaleBar();
}

animate();
