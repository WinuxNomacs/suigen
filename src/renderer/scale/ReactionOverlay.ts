import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { DipoleWavefront } from '../particles/DipoleWavefront';
import { ReactionEffectKind } from './reactionChains';
import { ProbeResult } from './energyProbe';
import { makeScaleLabel } from './ScaleBands';

const CYCLE_SEC = 3.2;

function disposeGroup(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse(obj => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.LineSegments || obj instanceof THREE.Points) {
      geos.add(obj.geometry);
      if (Array.isArray(obj.material)) obj.material.forEach(m => mats.add(m));
      else mats.add(obj.material);
    }
  });
  geos.forEach(g => g.dispose());
  mats.forEach(m => m.dispose());
}

function makeWaveLine(from: THREE.Vector3, to: THREE.Vector3, color: number, amplitude: number, cycles: number, segments = 48): THREE.Line {
  const axis = new THREE.Vector3().subVectors(to, from);
  const len = axis.length() || 1;
  const dir = axis.clone().divideScalar(len);
  const perp = new THREE.Vector3(-dir.z, 0, dir.x);
  if (perp.lengthSq() < 0.05) perp.set(0, dir.z, -dir.y);
  perp.normalize();

  const pts = new Float32Array((segments + 1) * 3);
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const w = Math.sin(u * Math.PI * 2 * cycles) * amplitude * Math.sin(u * Math.PI);
    pts[i * 3] = from.x + axis.x * u + perp.x * w;
    pts[i * 3 + 1] = from.y + axis.y * u + perp.y * w;
    pts[i * 3 + 2] = from.z + axis.z * u + perp.z * w;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  return new THREE.Line(geo, new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
}

function makeTrack(from: THREE.Vector3, to: THREE.Vector3, color: number, opacity = 0.7): THREE.Line {
  const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
  return new THREE.Line(geo, new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
}

function makeOrb(radius: number, color: number, opacity = 0.9): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 18, 14),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
}

function makeRing(radius: number, color: number, opacity = 0.75): THREE.LineLoop {
  const segs = 56;
  const pts: number[] = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push(Math.cos(a) * radius, Math.sin(a) * radius, 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return new THREE.LineLoop(geo, new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
}

/**
 * Renders animated 3D causal reaction cues layered inside ScaleExplorer.root for the active
 * reaction-chain step (e.g. 40K beta decay tracks, quark flip, electroweak vertex, UV wave beam,
 * and atomic DipoleWavefront re-emission).
 */
export class ReactionOverlay {
  readonly group: THREE.Group;
  private effect: ReactionEffectKind | null = null;
  private probeKey: string | null = null;
  private effectGroup: THREE.Group | null = null;
  private labels: CSS2DObject[] = [];
  private labelsVisible = true;
  private dipole: DipoleWavefront | null = null;
  private animator: ((phase: number) => void) | null = null;
  private elapsed = 0;

  constructor(parent: THREE.Group) {
    this.group = new THREE.Group();
    parent.add(this.group);
  }

  getEffect(): ReactionEffectKind | null {
    return this.effect;
  }

  setLabelsVisible(visible: boolean): void {
    this.labelsVisible = visible;
    for (const l of this.labels) l.visible = visible;
  }

  private addLabel(parent: THREE.Object3D, text: string, x: number, y: number, z: number): void {
    const label = makeScaleLabel(text, x, y, z, 'scale-label-reaction');
    if (!label) return;
    label.visible = this.labelsVisible;
    parent.add(label);
    this.labels.push(label);
  }

  setEffect(effect: ReactionEffectKind | null): void {
    if (this.effect === effect && this.probeKey === null) return;
    this.clearCurrent();
    this.effect = effect;
    this.elapsed = 0;
    if (!effect) return;

    const g = new THREE.Group();
    this.group.add(g);
    this.effectGroup = g;
    this.animator = this.buildEffect(effect, g);
    this.animator?.(0);
  }

  /** Renders either an energy probe passing through a mismatched scale or interacting at its resonant scale. */
  setProbe(probe: ProbeResult | null, inTransit: boolean): void {
    if (!probe) {
      if (this.probeKey !== null) this.clearCurrent();
      return;
    }
    const key = `${probe.particle}|${probe.energyText}|${probe.regimeId}|${inTransit ? 'transit' : 'hit'}`;
    if (this.probeKey === key) return;
    this.clearCurrent();
    this.probeKey = key;
    this.elapsed = 0;

    const g = new THREE.Group();
    this.group.add(g);
    this.effectGroup = g;
    this.animator = inTransit ? this.buildProbeTransit(probe, g) : this.buildProbeHit(probe, g);
    this.animator?.(0);
  }

  update(deltaSec: number): void {
    if (!this.animator) return;
    this.elapsed += deltaSec;
    const phase = (this.elapsed % CYCLE_SEC) / CYCLE_SEC;
    this.animator(phase);
  }

  private clearCurrent(): void {
    for (const label of this.labels) {
      label.parent?.remove(label);
      label.element.remove();
    }
    this.labels.length = 0;
    if (this.dipole && this.effectGroup) {
      this.dipole.dispose(this.effectGroup as unknown as THREE.Scene);
      this.dipole = null;
    }
    if (this.effectGroup) {
      this.group.remove(this.effectGroup);
      disposeGroup(this.effectGroup);
      this.effectGroup = null;
    }
    this.animator = null;
    this.effect = null;
    this.probeKey = null;
  }

  private buildProbeTransit(probe: ProbeResult, g: THREE.Group): (phase: number) => void {
    const from = new THREE.Vector3(-125, 22, 16);
    const to = new THREE.Vector3(125, -22, -16);
    const beam = probe.particle === 'photon'
      ? makeWaveLine(from, to, probe.beamColor, 4.5, 10, 64)
      : makeTrack(from, to, probe.beamColor, 0.8);
    const orb = makeOrb(5.0, probe.beamColor, 0.95);
    g.add(beam, orb);
    const sym = probe.particle === 'photon' ? '\u03b3' : 'e\u207b';
    this.addLabel(orb, `${probe.energyText} ${sym} passing through (\u03bb = ${probe.wavelengthText})`, 0, 14, 0);
    return (p) => {
      const u = (p * 1.8) % 1;
      orb.position.lerpVectors(from, to, u);
    };
  }

  private buildProbeHit(probe: ProbeResult, g: THREE.Group): (phase: number) => void {
    const sym = probe.particle === 'photon' ? '\u03b3' : 'e\u207b';
    const from = new THREE.Vector3(-122, 18, 12);
    const origin = new THREE.Vector3(0, 0, 0);
    const beam = probe.particle === 'photon'
      ? makeWaveLine(from, origin, probe.beamColor, 5.0, 9, 60)
      : makeTrack(from, origin, probe.beamColor, 0.85);
    const orb = makeOrb(5.2, probe.beamColor, 0.95);
    g.add(beam, orb);
    this.addLabel(orb, `${probe.energyText} ${sym} (\u03bb = ${probe.wavelengthText})`, 0, 13, 0);

    switch (probe.regimeId) {
      case 'radio-thermal':
      case 'infrared': {
        const r1 = makeRing(14, probe.accentColor, 0.85);
        const r2 = makeRing(14, probe.beamColor, 0.6);
        const glow = makeOrb(16, probe.accentColor, 0.35);
        g.add(r1, r2, glow);
        this.addLabel(g, probe.regimeId === 'infrared' ? 'vibrational resonance' : 'bulk dielectric warming', 0, -34, 0);
        return (p) => {
          const hit = p >= 0.42;
          orb.visible = !hit;
          orb.position.lerpVectors(from, origin, Math.min(1, p / 0.42));
          const u = hit ? (p - 0.42) / 0.58 : 0;
          r1.visible = hit;
          r2.visible = hit;
          glow.visible = hit;
          r1.scale.setScalar(0.8 + u * 3.4);
          (r1.material as THREE.LineBasicMaterial).opacity = (1 - u) * 0.85;
          r2.scale.setScalar(0.5 + u * 2.4);
          (r2.material as THREE.LineBasicMaterial).opacity = (1 - u) * 0.6;
          glow.scale.setScalar(1 + Math.sin(u * Math.PI * 4) * 0.25);
        };
      }
      case 'visible-uv': {
        this.dipole = new DipoleWavefront(g as unknown as THREE.Scene, 'dipole-pi', 'probe-dipole', origin);
        this.addLabel(g, 'dipole re-emission (sin\u00b2\u03b8)', 72, -14, 0);
        return (p) => {
          const hit = p >= 0.38;
          orb.visible = !hit;
          beam.visible = !hit;
          orb.position.lerpVectors(from, origin, Math.min(1, p / 0.38));
          if (hit && this.dipole) {
            const u = (p - 0.38) / 0.62;
            this.dipole.update(u * 124, 124, probe.energyEv);
          } else if (this.dipole) {
            this.dipole.update(0, 124, probe.energyEv);
          }
        };
      }
      case 'xray': {
        const scatEnd = new THREE.Vector3(64, 96, 18);
        const recEnd = new THREE.Vector3(96, -56, -14);
        const scatBeam = probe.particle === 'photon'
          ? makeWaveLine(origin, scatEnd, probe.beamColor, 4.5, 7, 48)
          : makeTrack(origin, scatEnd, probe.beamColor, 0.8);
        const recTrack = makeTrack(origin, recEnd, 0x4499ff, 0.8);
        const scatOrb = makeOrb(4.8, probe.beamColor, 0.95);
        const recOrb = makeOrb(4.4, 0x66bbff, 0.95);
        g.add(scatBeam, recTrack, scatOrb, recOrb);
        this.addLabel(scatOrb, `scattered ${sym}`, 0, 12, 0);
        this.addLabel(recOrb, 'recoil / ionized e\u207b', 0, -12, 0);
        return (p) => {
          const hit = p >= 0.4;
          const u = hit ? (p - 0.4) / 0.6 : 0;
          orb.visible = !hit;
          orb.position.lerpVectors(from, origin, Math.min(1, p / 0.4));
          scatOrb.visible = hit;
          recOrb.visible = hit;
          scatOrb.position.lerpVectors(origin, scatEnd, u);
          recOrb.position.lerpVectors(origin, recEnd, u);
          (scatBeam.material as THREE.LineBasicMaterial).opacity = hit ? 0.8 : 0.12;
          (recTrack.material as THREE.LineBasicMaterial).opacity = hit ? 0.8 : 0.12;
        };
      }
      case 'gamma-nuclear': {
        this.dipole = new DipoleWavefront(g as unknown as THREE.Scene, 'isotropic', 'probe-nuclear-wave', origin);
        const flash = makeOrb(38, probe.accentColor, 0.32);
        g.add(flash);
        this.addLabel(g, 'nuclear giant dipole resonance', 0, -56, 0);
        return (p) => {
          const hit = p >= 0.36;
          const u = hit ? (p - 0.36) / 0.64 : 0;
          orb.visible = !hit;
          beam.visible = !hit;
          orb.position.lerpVectors(from, origin, Math.min(1, p / 0.36));
          flash.visible = hit;
          flash.scale.setScalar(1 + Math.sin(u * Math.PI * 5) * 0.22);
          (flash.material as THREE.MeshBasicMaterial).opacity = (1 - u) * 0.35;
          if (hit && this.dipole) {
            this.dipole.update(u * 124, 124, probe.energyEv);
          } else if (this.dipole) {
            this.dipole.update(0, 124, probe.energyEv);
          }
        };
      }
      case 'gev-nucleon': {
        const scatEnd = new THREE.Vector3(82, 74, 16);
        const jetA = new THREE.Vector3(96, -24, 28);
        const jetB = new THREE.Vector3(84, -52, -26);
        const scatTrack = makeTrack(origin, scatEnd, probe.beamColor, 0.85);
        const jTrackA = makeTrack(origin, jetA, 0xffaa44, 0.8);
        const jTrackB = makeTrack(origin, jetB, 0xff6688, 0.75);
        const scatOrb = makeOrb(4.8, probe.beamColor, 0.95);
        const jetOrbA = makeOrb(4.6, 0xffcc55, 0.95);
        const jetOrbB = makeOrb(4.2, 0xff6688, 0.9);
        g.add(scatTrack, jTrackA, jTrackB, scatOrb, jetOrbA, jetOrbB);
        this.addLabel(scatOrb, `deflected ${sym}`, 0, 12, 0);
        this.addLabel(jetOrbA, 'struck quark / hadron jet', 0, -12, 0);
        return (p) => {
          const hit = p >= 0.38;
          const u = hit ? (p - 0.38) / 0.62 : 0;
          orb.visible = !hit;
          orb.position.lerpVectors(from, origin, Math.min(1, p / 0.38));
          scatOrb.visible = hit;
          jetOrbA.visible = hit;
          jetOrbB.visible = hit;
          scatOrb.position.lerpVectors(origin, scatEnd, u);
          jetOrbA.position.lerpVectors(origin, jetA, u);
          jetOrbB.position.lerpVectors(origin, jetB, u);
          (scatTrack.material as THREE.LineBasicMaterial).opacity = hit ? 0.85 : 0.1;
          (jTrackA.material as THREE.LineBasicMaterial).opacity = hit ? 0.8 : 0.1;
          (jTrackB.material as THREE.LineBasicMaterial).opacity = hit ? 0.75 : 0.1;
        };
      }
      case 'tev-fermion': {
        const ring = makeRing(14, 0x66ffcc, 0.9);
        ring.rotation.x = Math.PI / 2;
        const outA = new THREE.Vector3(88, 56, 26);
        const outB = new THREE.Vector3(84, -44, -34);
        const tA = makeTrack(origin, outA, 0x66ffcc, 0.85);
        const tB = makeTrack(origin, outB, 0xcc88ff, 0.85);
        const oA = makeOrb(4.8, 0x66ffcc, 0.95);
        const oB = makeOrb(4.8, 0xcc88ff, 0.95);
        g.add(ring, tA, tB, oA, oB);
        this.addLabel(oA, 'scattered fermion', 0, 12, 0);
        this.addLabel(oB, 'electroweak boson / pair', 0, -12, 0);
        return (p) => {
          const hit = p >= 0.38;
          const u = hit ? (p - 0.38) / 0.62 : 0;
          orb.visible = !hit;
          orb.position.lerpVectors(from, origin, Math.min(1, p / 0.38));
          ring.visible = hit;
          oA.visible = hit;
          oB.visible = hit;
          ring.scale.setScalar(0.8 + u * 5.2);
          (ring.material as THREE.LineBasicMaterial).opacity = (1 - u) * 0.9;
          oA.position.lerpVectors(origin, outA, u);
          oB.position.lerpVectors(origin, outB, u);
          (tA.material as THREE.LineBasicMaterial).opacity = hit ? 0.85 : 0.1;
          (tB.material as THREE.LineBasicMaterial).opacity = hit ? 0.85 : 0.1;
        };
      }
    }
  }

  private buildEffect(kind: ReactionEffectKind, g: THREE.Group): (phase: number) => void {
    switch (kind) {
      case 'k40-hand': {
        // Soft amber radioactive-decay ripples pulsing from the palm target.
        const r1 = makeRing(10, 0xffbb44, 0.85);
        const r2 = makeRing(10, 0xff8833, 0.6);
        const core = makeOrb(4.5, 0xffdd66, 0.7);
        r1.position.set(0, 0, 16);
        r2.position.set(0, 0, 16);
        core.position.set(0, 0, 16);
        g.add(r1, r2, core);
        this.addLabel(core, '\u2074\u2070K decay flash', 0, -14, 0);
        return (p) => {
          r1.scale.setScalar(0.6 + p * 3.0);
          (r1.material as THREE.LineBasicMaterial).opacity = (1 - p) * 0.85;
          const p2 = (p + 0.5) % 1;
          r2.scale.setScalar(0.6 + p2 * 3.0);
          (r2.material as THREE.LineBasicMaterial).opacity = (1 - p2) * 0.65;
          core.scale.setScalar(0.8 + 0.4 * Math.sin(p * Math.PI * 2));
        };
      }
      case 'k40-cell': {
        // Highlight a cytoplasmic 40K+ ion inside the cell with pulsing violet-amber halos.
        const target = new THREE.Vector3(46, 18, 22);
        const orb = makeOrb(6.5, 0xffcc55, 0.9);
        const ring = makeRing(10, 0xdd88ff, 0.85);
        orb.position.copy(target);
        ring.position.copy(target);
        g.add(orb, ring);
        this.addLabel(orb, '\u2074\u2070K\u207a ion', 0, 14, 0);
        return (p) => {
          ring.scale.setScalar(0.7 + p * 2.4);
          (ring.material as THREE.LineBasicMaterial).opacity = (1 - p) * 0.85;
          orb.scale.setScalar(0.85 + 0.35 * Math.sin(p * Math.PI * 2));
        };
      }
      case 'k40-molecule': {
        // Central K+ -> Ca2+ charge-jump shimmer + outgoing beta electron streak.
        const shell = makeOrb(18, 0x66ddff, 0.35);
        const betaStart = new THREE.Vector3(0, 0, 0);
        const betaEnd = new THREE.Vector3(96, 44, 34);
        const betaTrack = makeTrack(betaStart, betaEnd, 0x55aaff, 0.6);
        const betaOrb = makeOrb(4.5, 0x66ccff, 0.95);
        g.add(shell, betaTrack, betaOrb);
        this.addLabel(betaOrb, '\u03b2\u207b electron', 0, 10, 0);
        return (p) => {
          const emit = p > 0.3 ? (p - 0.3) / 0.7 : 0;
          shell.scale.setScalar(1 + 0.35 * Math.sin(p * Math.PI * 2));
          (shell.material as THREE.MeshBasicMaterial).color.setHex(p > 0.3 ? 0x55ddff : 0xcc77ff);
          betaOrb.visible = emit > 0;
          betaOrb.position.lerpVectors(betaStart, betaEnd, emit);
          (betaTrack.material as THREE.LineBasicMaterial).opacity = emit > 0 ? 0.65 * (1 - emit * 0.5) : 0.12;
        };
      }
      case 'k40-nucleus': {
        // Central neutron converts to red proton while e- and anti-nu_e shoot out of the 40K nucleus.
        const core = makeOrb(12.5, 0xffaa44, 0.65);
        const origin = new THREE.Vector3(0, 0, 0);
        const eEnd = new THREE.Vector3(102, 46, 30);
        const nuEnd = new THREE.Vector3(-88, -50, 38);
        const eTrack = makeTrack(origin, eEnd, 0x4499ff, 0.75);
        const nuTrack = makeTrack(origin, nuEnd, 0x88ffee, 0.45);
        const eOrb = makeOrb(5.2, 0x55bbff, 0.95);
        const nuOrb = makeOrb(3.8, 0x99ffee, 0.75);
        g.add(core, eTrack, nuTrack, eOrb, nuOrb);
        this.addLabel(eOrb, '\u03b2\u207b e\u207b (\u2264 1.31 MeV)', 0, 11, 0);
        this.addLabel(nuOrb, 'anti-\u03bd\u2091', 0, -11, 0);
        return (p) => {
          const decayed = p >= 0.3;
          const u = decayed ? (p - 0.3) / 0.7 : 0;
          (core.material as THREE.MeshBasicMaterial).color.setHex(decayed ? 0xff4444 : 0xffcc55);
          core.scale.setScalar(decayed ? 1.15 - u * 0.15 : 0.9 + p * 0.9);
          eOrb.visible = decayed;
          nuOrb.visible = decayed;
          eOrb.position.lerpVectors(origin, eEnd, u);
          nuOrb.position.lerpVectors(origin, nuEnd, u);
          (eTrack.material as THREE.LineBasicMaterial).opacity = decayed ? 0.75 * (1 - u * 0.4) : 0.1;
          (nuTrack.material as THREE.LineBasicMaterial).opacity = decayed ? 0.45 * (1 - u * 0.4) : 0.08;
        };
      }
      case 'k40-nucleon': {
        // Valence d quark at center flips to u (red-orange), emits short W-* wavy boson -> e- + anti-nu_e.
        const origin = new THREE.Vector3(0, 0, 0);
        const wEnd = new THREE.Vector3(34, 16, 10);
        const eEnd = new THREE.Vector3(96, 52, 24);
        const nuEnd = new THREE.Vector3(88, -18, -32);
        const quarkFlash = makeOrb(12, 0x44dd77, 0.65);
        const wWave = makeWaveLine(origin, wEnd, 0xffdd44, 4.5, 4);
        const eTrack = makeTrack(wEnd, eEnd, 0x4499ff, 0.8);
        const nuTrack = makeTrack(wEnd, nuEnd, 0x99ffee, 0.5);
        const eOrb = makeOrb(4.5, 0x55bbff, 0.95);
        const nuOrb = makeOrb(3.4, 0x99ffee, 0.8);
        g.add(quarkFlash, wWave, eTrack, nuTrack, eOrb, nuOrb);
        this.addLabel(g, 'virtual W\u207b*', 18, 22, 10);
        this.addLabel(eOrb, '\u03b2\u207b e\u207b', 0, 10, 0);
        this.addLabel(nuOrb, 'anti-\u03bd\u2091', 0, -10, 0);
        return (p) => {
          const flipped = p >= 0.25;
          const postW = p >= 0.45;
          (quarkFlash.material as THREE.MeshBasicMaterial).color.setHex(flipped ? 0xff5544 : 0x44dd77);
          quarkFlash.scale.setScalar(flipped ? 1.05 : 0.9 + p * 1.4);
          wWave.visible = flipped;
          (wWave.material as THREE.LineBasicMaterial).opacity = postW ? Math.max(0.2, 1 - (p - 0.45) * 1.4) : 0.9;
          const u = postW ? (p - 0.45) / 0.55 : 0;
          eOrb.visible = postW;
          nuOrb.visible = postW;
          eOrb.position.lerpVectors(wEnd, eEnd, u);
          nuOrb.position.lerpVectors(wEnd, nuEnd, u);
          (eTrack.material as THREE.LineBasicMaterial).opacity = postW ? 0.8 : 0.1;
          (nuTrack.material as THREE.LineBasicMaterial).opacity = postW ? 0.5 : 0.08;
        };
      }
      case 'k40-fermion': {
        // 3D electroweak Feynman vertex at 10^-18 m: d -> u + W-* (2.45 am) -> e- + anti-nu_e.
        const dIn = new THREE.Vector3(-82, 0, 0);
        const v1 = new THREE.Vector3(0, 0, 0);
        const uOut = new THREE.Vector3(82, -34, 0);
        const v2 = new THREE.Vector3(34, 24, 0);
        const eOut = new THREE.Vector3(84, 58, 16);
        const nuOut = new THREE.Vector3(80, 18, -32);

        const dTrack = makeTrack(dIn, v1, 0x44dd77, 0.8);
        const uTrack = makeTrack(v1, uOut, 0xff5555, 0.8);
        const wWave = makeWaveLine(v1, v2, 0xffdd44, 4.2, 5);
        const eTrack = makeTrack(v2, eOut, 0x4499ff, 0.85);
        const nuTrack = makeTrack(v2, nuOut, 0x99ffee, 0.55);

        const dOrb = makeOrb(4.5, 0x44dd77, 0.95);
        const uOrb = makeOrb(4.5, 0xff5555, 0.95);
        const wOrb = makeOrb(5.2, 0xffdd44, 0.9);
        const eOrb = makeOrb(4.2, 0x55bbff, 0.95);
        const nuOrb = makeOrb(3.2, 0x99ffee, 0.8);
        g.add(dTrack, uTrack, wWave, eTrack, nuTrack, dOrb, uOrb, wOrb, eOrb, nuOrb);
        this.addLabel(g, 'd quark (in)', -52, 12, 0);
        this.addLabel(g, 'u quark (out)', 52, -32, 0);
        this.addLabel(g, 'virtual W\u207b* (2.45 am)', 18, 30, 0);
        this.addLabel(eOrb, 'e\u207b', 0, 10, 0);
        this.addLabel(nuOrb, 'anti-\u03bd\u2091', 0, -10, 0);

        return (p) => {
          // Stage A (0..0.33): d arrives at v1. Stage B (0.33..0.55): u leaves + W-* bridges v1->v2. Stage C (0.55..1): e- & anti-nu_e depart.
          const a = Math.min(1, p / 0.33);
          const b = p > 0.33 ? Math.min(1, (p - 0.33) / 0.22) : 0;
          const c = p > 0.55 ? (p - 0.55) / 0.45 : 0;

          dOrb.visible = p <= 0.35;
          dOrb.position.lerpVectors(dIn, v1, a);

          uOrb.visible = p >= 0.33;
          uOrb.position.lerpVectors(v1, uOut, p >= 0.33 ? (p - 0.33) / 0.67 : 0);

          wOrb.visible = p >= 0.33 && p <= 0.58;
          wOrb.position.lerpVectors(v1, v2, b);

          eOrb.visible = p >= 0.55;
          nuOrb.visible = p >= 0.55;
          eOrb.position.lerpVectors(v2, eOut, c);
          nuOrb.position.lerpVectors(v2, nuOut, c);
        };
      }
      case 'uv-hand': {
        // Incoming 280 nm violet UV wave beam hitting the hand palm reticle.
        const from = new THREE.Vector3(-115, 52, 65);
        const to = new THREE.Vector3(0, 0, 15);
        const beam = makeWaveLine(from, to, 0xbb77ff, 5.5, 9, 64);
        const photon = makeOrb(5, 0xdd99ff, 0.95);
        const splash = makeRing(8, 0xdd99ff, 0.85);
        splash.position.copy(to);
        g.add(beam, photon, splash);
        this.addLabel(photon, '280 nm UVB (4.43 eV)', 0, 12, 0);
        return (p) => {
          const hit = p >= 0.55;
          const travel = Math.min(1, p / 0.55);
          photon.visible = !hit;
          photon.position.lerpVectors(from, to, travel);
          const s = hit ? (p - 0.55) / 0.45 : 0;
          splash.visible = hit;
          splash.scale.setScalar(0.7 + s * 2.8);
          (splash.material as THREE.LineBasicMaterial).opacity = (1 - s) * 0.85;
        };
      }
      case 'uv-cell': {
        // UV photon penetrating the cell membrane to reach the central nucleus.
        const from = new THREE.Vector3(-110, 42, 32);
        const to = new THREE.Vector3(0, 0, 0);
        const beam = makeWaveLine(from, to, 0xbb77ff, 4.5, 8, 64);
        const photon = makeOrb(5, 0xdd99ff, 0.95);
        const glow = makeOrb(22, 0xaa66ff, 0.35);
        g.add(beam, photon, glow);
        this.addLabel(photon, '280 nm UV photon', 0, 12, 0);
        return (p) => {
          const hit = p >= 0.55;
          photon.visible = !hit;
          photon.position.lerpVectors(from, to, Math.min(1, p / 0.55));
          const s = hit ? (p - 0.55) / 0.45 : 0;
          glow.visible = hit;
          glow.scale.setScalar(0.6 + s * 1.1);
          (glow.material as THREE.MeshBasicMaterial).opacity = (1 - s) * 0.4;
        };
      }
      case 'uv-molecule': {
        // UV wave strikes a DNA base-pair rung at the flanking double helix (x = 66).
        const from = new THREE.Vector3(-85, 34, 24);
        const target = new THREE.Vector3(66, 12, -18);
        const beam = makeWaveLine(from, target, 0xbb77ff, 4.5, 8, 64);
        const photon = makeOrb(4.8, 0xdd99ff, 0.95);
        const excite = makeOrb(16, 0xff77dd, 0.55);
        excite.position.copy(target);
        g.add(beam, photon, excite);
        this.addLabel(excite, 'DNA base \u03c0\u2192\u03c0* excitation', 0, 22, 0);
        return (p) => {
          const hit = p >= 0.5;
          photon.visible = !hit;
          photon.position.lerpVectors(from, target, Math.min(1, p / 0.5));
          const s = hit ? (p - 0.5) / 0.5 : 0;
          excite.visible = hit;
          excite.scale.setScalar(0.6 + Math.sin(s * Math.PI) * 1.1);
          (excite.material as THREE.MeshBasicMaterial).opacity = Math.sin(s * Math.PI) * 0.6;
        };
      }
      case 'uv-atom': {
        // Incoming UV absorption pulse followed by Suigen's real expanding sin^2(theta) DipoleWavefront!
        const from = new THREE.Vector3(-125, 0, 0);
        const origin = new THREE.Vector3(0, 0, 0);
        const beam = makeWaveLine(from, origin, 0xbb77ff, 5, 7, 56);
        const photon = makeOrb(4.6, 0xdd99ff, 0.95);
        this.dipole = new DipoleWavefront(g as unknown as THREE.Scene, 'dipole-pi', 'scale-dipole', origin);
        g.add(beam, photon);
        this.addLabel(photon, 'UV excitation', 0, 12, 0);
        this.addLabel(g, 'dipole wave (sin\u00b2\u03b8)', 76, -12, 0);
        return (p) => {
          const emit = p >= 0.35;
          photon.visible = !emit;
          beam.visible = !emit;
          photon.position.lerpVectors(from, origin, Math.min(1, p / 0.35));
          if (emit && this.dipole) {
            const u = (p - 0.35) / 0.65;
            this.dipole.update(u * 125, 125, 4.428);
          } else if (this.dipole) {
            this.dipole.update(0, 125, 4.428);
          }
        };
      }
    }
  }

  dispose(): void {
    this.clearCurrent();
    this.group.parent?.remove(this.group);
  }
}
