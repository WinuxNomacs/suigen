import * as THREE from 'three';
import {
  SCALE_BANDS,
  SCALE_MAX_LOG_M,
  ScaleBand,
  ScaleBandId,
  activeScaleBand,
  clampLogMeters,
  evaluateScaleBands,
} from './scaleModel';
import { BuiltScaleBand, buildAllScaleBands, setBandLabelsVisible, setBandOpacity, setBandScale } from './ScaleBands';
import { ReactionEffectKind } from './reactionChains';
import { ProbeResult } from './energyProbe';
import { ReactionOverlay } from './ReactionOverlay';

/** Normalized world extent framed by SceneManager while in Scale Explorer mode. */
export const SCALE_EXPLORER_EXTENT = 120;

const TWEEN_RATE = 7.5; // exponential smoothing per second when jumping between band stops

export class ScaleExplorer {
  readonly root: THREE.Group;
  private scene: THREE.Scene;
  private bands: Map<ScaleBandId, BuiltScaleBand> | null = null;
  private overlay: ReactionOverlay;
  private active = false;
  private labelsVisible = true;
  private activeProbe: ProbeResult | null = null;
  private logMeters = SCALE_MAX_LOG_M;
  private targetLogMeters = SCALE_MAX_LOG_M;
  private elapsedSec = 0;
  private lastAppliedLogMeters = NaN;
  private onChange?: (logMeters: number, band: ScaleBand) => void;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.visible = false;
    this.scene.add(this.root);
    this.overlay = new ReactionOverlay(this.root);
  }

  setOnChange(cb: (logMeters: number, band: ScaleBand) => void): void {
    this.onChange = cb;
  }

  isActive(): boolean {
    return this.active;
  }

  getLogMeters(): number {
    return this.logMeters;
  }

  getActiveBand(): ScaleBand {
    return activeScaleBand(this.logMeters);
  }

  enter(startLogMeters = SCALE_MAX_LOG_M): void {
    this.ensureBuilt();
    this.active = true;
    this.root.visible = true;
    this.logMeters = clampLogMeters(startLogMeters);
    this.targetLogMeters = this.logMeters;
    this.lastAppliedLogMeters = NaN;
    this.applyScale();
  }

  exit(): void {
    this.active = false;
    this.activeProbe = null;
    this.root.visible = false;
    this.overlay.setEffect(null);
    if (this.bands) {
      for (const built of this.bands.values()) setBandLabelsVisible(built, false, 0);
    }
  }

  /** Fires an interactive energy probe from the macro edge smoothly down to its resonant scale band. */
  fireProbe(probe: ProbeResult | null, startFromMacro = true): void {
    this.activeProbe = probe;
    if (!probe) {
      this.overlay.setProbe(null, false);
      return;
    }
    if (startFromMacro && probe.targetLogMeters < SCALE_MAX_LOG_M - 0.5) {
      this.logMeters = SCALE_MAX_LOG_M;
      this.lastAppliedLogMeters = NaN;
    }
    this.targetLogMeters = probe.targetLogMeters;
    this.syncProbeOverlay();
    if (this.active) this.applyScale();
  }

  /** Shows or hides all 3D labels inside Scale Explorer (synced with the top-right Labels toggle / L key). */
  setLabelsVisible(visible: boolean): void {
    this.labelsVisible = visible;
    this.overlay.setLabelsVisible(visible);
    if (this.active) this.applyScale();
  }

  /** Sets or clears the 3D animated reaction overlay for the current reaction-chain step. */
  setReactionEffect(effect: ReactionEffectKind | null): void {
    this.activeProbe = null;
    this.overlay.setEffect(effect);
  }

  /** Smoothly glides to any logarithmic scale coordinate. */
  glideTo(logMeters: number, immediate = false): void {
    this.targetLogMeters = clampLogMeters(logMeters);
    if (immediate) {
      this.logMeters = this.targetLogMeters;
      if (this.active) this.applyScale();
    }
  }

  /** Sets logarithmic scale immediately (used by the continuous slider). */
  setLogMeters(logMeters: number): void {
    this.logMeters = clampLogMeters(logMeters);
    this.targetLogMeters = this.logMeters;
    if (this.active) this.applyScale();
  }

  /** Smoothly glides to a named band stop (used by band stop buttons and future reaction chains). */
  jumpToBand(id: ScaleBandId, immediate = false): void {
    const band = SCALE_BANDS.find(b => b.id === id);
    if (!band) return;
    this.targetLogMeters = band.centerLogM;
    if (immediate) {
      this.logMeters = band.centerLogM;
      if (this.active) this.applyScale();
    }
  }

  /** Wheel deltaY < 0 zooms IN (deeper, smaller logMeters); deltaY > 0 zooms OUT. */
  zoomByWheel(deltaY: number): void {
    if (!this.active) return;
    const step = THREE.MathUtils.clamp(deltaY * 0.0022, -0.45, 0.45);
    // Scrolling up/forward (deltaY < 0) moves deeper into smaller scales (more negative logMeters).
    this.targetLogMeters = clampLogMeters(this.targetLogMeters + step);
  }

  update(deltaSec: number): void {
    if (!this.active || !this.bands) return;
    this.elapsedSec += deltaSec;

    const diff = this.targetLogMeters - this.logMeters;
    if (Math.abs(diff) > 1e-4) {
      const k = 1 - Math.exp(-TWEEN_RATE * Math.min(deltaSec, 0.1));
      this.logMeters = Math.abs(diff) < 0.003 ? this.targetLogMeters : this.logMeters + diff * k;
    }

    if (this.logMeters !== this.lastAppliedLogMeters) {
      this.applyScale();
    }
    this.syncProbeOverlay();

    for (const built of this.bands.values()) {
      if (built.group.visible && built.animate) {
        built.animate(this.elapsedSec);
      }
    }
    this.overlay.update(deltaSec);
  }

  private syncProbeOverlay(): void {
    if (!this.activeProbe) return;
    const inTransit = Math.abs(this.logMeters - this.activeProbe.targetLogMeters) > 0.45;
    this.overlay.setProbe(this.activeProbe, inTransit);
  }

  private ensureBuilt(): void {
    if (this.bands) return;
    this.bands = buildAllScaleBands();
    for (const built of this.bands.values()) {
      this.root.add(built.group);
    }
  }

  private applyScale(): void {
    if (!this.bands) return;
    this.lastAppliedLogMeters = this.logMeters;
    const states = evaluateScaleBands(this.logMeters);
    for (const st of states) {
      const built = this.bands.get(st.band.id);
      if (!built) continue;
      setBandOpacity(built.group, st.opacity);
      setBandLabelsVisible(built, this.active && this.labelsVisible, st.opacity);
      if (built.group.visible) {
        setBandScale(built.group, st.scale);
      }
    }
    this.onChange?.(this.logMeters, activeScaleBand(this.logMeters));
  }

  dispose(): void {
    this.overlay.dispose();
    if (this.bands) {
      for (const built of this.bands.values()) built.dispose();
      this.bands.clear();
      this.bands = null;
    }
    this.scene.remove(this.root);
  }
}
