import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { createOrbitalMesh, disposeOrbitalMesh, orbitalRadius } from '../particles/OrbitalMesh';
import { ScaleBandId } from './scaleModel';

export interface BuiltScaleBand {
  id: ScaleBandId;
  group: THREE.Group;
  labels: CSS2DObject[];
  /** Optional subtle living animation driven by elapsed seconds. */
  animate?: (elapsedSec: number) => void;
  dispose: () => void;
}

export interface FieldRippleSource {
  x: number;
  z: number;
  amplitude: number;
  k: number;
  omega: number;
  decay: number;
  phase: number;
}

/**
 * Creates a DOM-backed 3D label inside a Scale Explorer band (returns null in headless Node tests).
 */
export function makeScaleLabel(text: string, x: number, y: number, z: number, extraClass = ''): CSS2DObject | null {
  if (typeof document === 'undefined') return null;
  const div = document.createElement('div');
  div.className = `particle-label scale-label ${extraClass}`.trim();
  div.textContent = text;
  const obj = new CSS2DObject(div);
  obj.position.set(x, y, z);
  return obj;
}

/**
 * Slow braided 3-body orbit for the 3 valence quarks inside a confined nucleon (period ~15 s).
 * Each harmonic sums identically to zero across k = 0, 1, 2 (phases spaced by 2*pi/3), keeping
 * the nucleon's center of mass fixed at (0, 0, 0).
 */
export function threeBodyQuarkPosition(index: 0 | 1 | 2, t: number): { x: number; y: number; z: number } {
  const phi = t * 0.42 + (index * Math.PI * 2) / 3;
  return {
    x: 34 * Math.sin(phi) + 15 * Math.sin(2 * phi),
    y: 26 * Math.cos(phi) - 12 * Math.cos(2 * phi),
    z: 24 * Math.sin(phi + 0.85) + 11 * Math.cos(2 * phi - 0.55),
  };
}

/**
 * Superposition of outgoing circular ripples on the quantum field / spacetime foam emanating
 * from each quantized fermion's live (x, z) position.
 */
export function fermionFieldHeight(x: number, z: number, sources: readonly FieldRippleSource[], t: number): number {
  let y = 0;
  for (const s of sources) {
    const r = Math.hypot(x - s.x, z - s.z);
    y += s.amplitude * Math.cos(s.k * r - s.omega * t + s.phase) * Math.exp(-s.decay * r);
  }
  return y;
}

let softDotTexture: THREE.Texture | undefined;

function getSoftDotTexture(): THREE.Texture | undefined {
  if (softDotTexture) return softDotTexture;
  if (typeof document === 'undefined') return undefined;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.65)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  softDotTexture = new THREE.CanvasTexture(canvas);
  softDotTexture.colorSpace = THREE.SRGBColorSpace;
  return softDotTexture;
}

function recordBaseOpacities(root: THREE.Object3D): void {
  root.traverse(obj => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
      const mat = obj.material as THREE.Material;
      if (mat.userData.baseOpacity === undefined) {
        mat.userData.baseOpacity = mat.opacity;
      }
      if (obj instanceof THREE.Points && mat instanceof THREE.PointsMaterial && mat.userData.basePointSize === undefined) {
        mat.userData.basePointSize = mat.size;
      }
    }
  });
}

/** Scales a band group and keeps any PointsMaterial sprite sizes proportional to the group scale. */
export function setBandScale(group: THREE.Object3D, scale: number): void {
  group.scale.setScalar(scale);
  group.traverse(obj => {
    if (obj instanceof THREE.Points && obj.material instanceof THREE.PointsMaterial) {
      const base = typeof obj.material.userData.basePointSize === 'number'
        ? obj.material.userData.basePointSize
        : obj.material.size;
      obj.material.size = base * scale;
    }
  });
}

/** Shows/crossfades a band's 3D labels only when that band is clearly in focus. */
export function setBandLabelsVisible(band: BuiltScaleBand, labelsEnabled: boolean, opacityFactor: number): void {
  const show = labelsEnabled && opacityFactor > 0.35;
  const cssOpacity = show ? Math.min(1, (opacityFactor - 0.35) / 0.45).toFixed(2) : '0';
  for (const label of band.labels) {
    label.visible = show;
    label.element.style.opacity = cssOpacity;
  }
}

function disposeLabels(labels: CSS2DObject[]): void {
  for (const label of labels) {
    label.parent?.remove(label);
    label.element.remove();
  }
  labels.length = 0;
}

function attachLabel(parent: THREE.Object3D, labels: CSS2DObject[], text: string, x: number, y: number, z: number, extraClass = ''): void {
  const label = makeScaleLabel(text, x, y, z, extraClass);
  if (!label) return;
  parent.add(label);
  labels.push(label);
}

/** Scales every material's opacity inside a band group relative to its recorded baseOpacity. */
export function setBandOpacity(group: THREE.Object3D, factor: number): void {
  const clamped = Math.max(0, Math.min(1, factor));
  group.visible = clamped > 0.002;
  if (!group.visible) return;
  group.traverse(obj => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
      const mat = obj.material as THREE.Material;
      const base = typeof mat.userData.baseOpacity === 'number' ? mat.userData.baseOpacity : 1;
      mat.opacity = base * clamped;
    }
  });
}

function disposeObjectTree(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse(obj => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
      geos.add(obj.geometry);
      if (Array.isArray(obj.material)) obj.material.forEach(m => mats.add(m));
      else mats.add(obj.material);
    }
  });
  geos.forEach(g => g.dispose());
  mats.forEach(m => m.dispose());
}

function translucentMat(color: number, opacity: number, wireframe = false): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    wireframe,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

function solidLitMat(color: number, emissive: number, opacity = 0.92): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: 0.45,
    transparent: true,
    opacity,
    roughness: 0.45,
  });
}

function circleLine(radius: number, color: number, opacity: number, segments = 64): THREE.LineLoop {
  const pts: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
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

/** Deterministic PRNG (Mulberry32) so procedural clouds and placements are repeatable. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Band 1 (10^-1 m): Stylized translucent wireframe human hand centered on the palm zoom target. */
function buildHandBand(): BuiltScaleBand {
  const group = new THREE.Group();
  const labels: CSS2DObject[] = [];
  const hand = new THREE.Group();
  // Slight natural tilt so the palm faces the default isometric camera cleanly.
  hand.rotation.set(-0.22, 0.35, 0.08);
  group.add(hand);

  const skinFill = translucentMat(0x3a9ec9, 0.16);
  const skinWire = translucentMat(0x66d4ff, 0.24, true);

  const addLimb = (geo: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const fill = new THREE.Mesh(geo, skinFill.clone());
    fill.position.set(x, y, z);
    fill.rotation.set(rx, ry, rz);
    fill.scale.set(sx, sy, sz);
    const wire = new THREE.Mesh(geo, skinWire.clone());
    wire.position.copy(fill.position);
    wire.rotation.copy(fill.rotation);
    wire.scale.copy(fill.scale);
    hand.add(fill, wire);
  };

  // Palm centered at (0, 0, 0) and wrist below.
  addLimb(new THREE.SphereGeometry(36, 20, 14), 0, -2, 0, 0, 0, 0, 1.05, 1.12, 0.36);
  addLimb(new THREE.CylinderGeometry(24, 21, 38, 16, 2), 0, -52, -1, 0, 0, 0, 1, 1, 0.55);

  // Four fingers (index, middle, ring, pinky): [x, baseY, length, radius, splayZ]
  const fingers: ReadonlyArray<[number, number, number, number, number]> = [
    [-24, 27, 50, 7.2, 0.11],
    [-8, 31, 58, 7.6, 0.02],
    [10, 29, 54, 7.3, -0.04],
    [25, 23, 43, 6.2, -0.13],
  ];
  for (const [fx, fy, len, rad, rz] of fingers) {
    const fingerGroup = new THREE.Group();
    fingerGroup.position.set(fx, fy, 0);
    fingerGroup.rotation.z = rz;
    const cap = new THREE.CapsuleGeometry(rad, len - 2 * rad, 6, 12);
    const fill = new THREE.Mesh(cap, skinFill.clone());
    fill.position.y = len / 2;
    fill.scale.z = 0.78;
    const wire = new THREE.Mesh(cap, skinWire.clone());
    wire.position.copy(fill.position);
    wire.scale.copy(fill.scale);
    fingerGroup.add(fill, wire);
    hand.add(fingerGroup);
  }

  // Thumb extending outward to the left.
  const thumbGroup = new THREE.Group();
  thumbGroup.position.set(-29, -8, 3);
  thumbGroup.rotation.set(0.15, 0.2, 0.68);
  const thumbGeo = new THREE.CapsuleGeometry(8.2, 28, 6, 12);
  const tFill = new THREE.Mesh(thumbGeo, skinFill.clone());
  tFill.position.y = 20;
  tFill.scale.z = 0.82;
  const tWire = new THREE.Mesh(thumbGeo, skinWire.clone());
  tWire.position.copy(tFill.position);
  tWire.scale.copy(tFill.scale);
  thumbGroup.add(tFill, tWire);
  hand.add(thumbGroup);

  // Pulsing skin zoom-target reticle right on the palm at (0, 0, 14).
  const reticle = new THREE.Group();
  reticle.position.set(0, 0, 14);
  reticle.add(circleLine(12, 0x88eeff, 0.7));
  reticle.add(circleLine(5.5, 0xffdd66, 0.85));
  hand.add(reticle);

  attachLabel(hand, labels, 'human hand (~10 cm)', 0, 96, 0);
  attachLabel(hand, labels, 'skin zoom target (epidermis)', 24, -4, 18, 'scale-label-accent');

  recordBaseOpacities(group);
  return {
    id: 'hand',
    group,
    labels,
    animate: (t) => {
      const pulse = 1 + 0.08 * Math.sin(t * 2.2);
      reticle.scale.setScalar(pulse);
    },
    dispose: () => {
      disposeLabels(labels);
      disposeObjectTree(group);
    },
  };
}

/** Band 2 (10^-5 m): Eukaryotic skin cell with lipid membrane, mitochondria, K+ ions, and nucleus. */
function buildCellBand(): BuiltScaleBand {
  const group = new THREE.Group();
  const labels: CSS2DObject[] = [];
  const rng = mulberry32(2502);

  // Outer lipid membrane + subtle geodesic mesh.
  group.add(new THREE.Mesh(new THREE.SphereGeometry(92, 32, 24), translucentMat(0x2888aa, 0.1)));
  group.add(new THREE.Mesh(new THREE.IcosahedronGeometry(92, 2), translucentMat(0x55bbdd, 0.18, true)));

  // Central cell nucleus (r = 34) centered at (0, 0, 0) with coiled chromatin filaments inside.
  group.add(new THREE.Mesh(new THREE.SphereGeometry(34, 28, 20), translucentMat(0x7755dd, 0.22)));
  group.add(new THREE.Mesh(new THREE.IcosahedronGeometry(34, 1), translucentMat(0xaa88ff, 0.28, true)));

  // Coiled chromatin strands inside the nucleus.
  for (let s = 0; s < 3; s++) {
    const pts: number[] = [];
    const phase = (s / 3) * Math.PI * 2;
    for (let i = 0; i <= 90; i++) {
      const u = i / 90;
      const theta = u * Math.PI * 5 + phase;
      const phi = u * Math.PI * 2.3 + s;
      const r = 10 + 18 * Math.sin(u * Math.PI);
      pts.push(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi),
        r * Math.sin(phi) * Math.sin(theta),
      );
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    group.add(new THREE.Line(geo, new THREE.LineBasicMaterial({
      color: s === 0 ? 0xff77cc : 0x66ccff,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })));
  }

  // Representative mitochondria capsules in the cytoplasm (r ~ 54-76).
  const mitoGeo = new THREE.CapsuleGeometry(5.5, 13, 5, 10);
  let labeledMitoPos: THREE.Vector3 | null = null;
  for (let i = 0; i < 9; i++) {
    const theta = rng() * Math.PI * 2;
    const cosPhi = 2 * rng() - 1;
    const sinPhi = Math.sqrt(1 - cosPhi * cosPhi);
    const r = 52 + rng() * 24;
    const m = new THREE.Mesh(mitoGeo, solidLitMat(0xee8844, 0x994411, 0.72));
    m.position.set(r * sinPhi * Math.cos(theta), r * cosPhi, r * sinPhi * Math.sin(theta));
    m.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
    group.add(m);
    if (i === 0) labeledMitoPos = m.position.clone();
  }

  // Dissolved cytoplasmic K+ ion cloud.
  const ionCount = 80;
  const ionPos = new Float32Array(ionCount * 3);
  for (let i = 0; i < ionCount; i++) {
    const theta = rng() * Math.PI * 2;
    const cosPhi = 2 * rng() - 1;
    const sinPhi = Math.sqrt(1 - cosPhi * cosPhi);
    const r = 38 + rng() * 48;
    ionPos[i * 3] = r * sinPhi * Math.cos(theta);
    ionPos[i * 3 + 1] = r * cosPhi;
    ionPos[i * 3 + 2] = r * sinPhi * Math.sin(theta);
  }
  const ionGeo = new THREE.BufferGeometry();
  ionGeo.setAttribute('position', new THREE.BufferAttribute(ionPos, 3));
  const dotTex = getSoftDotTexture();
  group.add(new THREE.Points(ionGeo, new THREE.PointsMaterial({
    ...(dotTex ? { map: dotTex } : {}),
    color: 0xcc88ff,
    size: 4.5,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })));

  attachLabel(group, labels, 'lipid membrane (~10 \u00b5m)', 0, 96, 0);
  attachLabel(group, labels, 'cell nucleus (DNA chromatin)', 0, 38, 0, 'scale-label-accent');
  if (labeledMitoPos) attachLabel(group, labels, 'mitochondrion', labeledMitoPos.x, labeledMitoPos.y + 12, labeledMitoPos.z);
  attachLabel(group, labels, 'cytoplasmic K\u207a ions', -58, -44, 24);

  recordBaseOpacities(group);
  return {
    id: 'cell',
    group,
    labels,
    animate: (t) => {
      group.rotation.y = t * 0.08;
    },
    dispose: () => {
      disposeLabels(labels);
      disposeObjectTree(group);
    },
  };
}

/** Band 3 (10^-9 m): Central hydrated K+ ion (6 oriented H2O molecules) flanked by a DNA double helix. */
function buildMoleculeBand(): BuiltScaleBand {
  const group = new THREE.Group();
  const labels: CSS2DObject[] = [];

  // Central K+ ion right at (0, 0, 0).
  const hydration = new THREE.Group();
  hydration.add(new THREE.Mesh(new THREE.SphereGeometry(10.5, 24, 18), solidLitMat(0xbb77ff, 0x6633aa, 0.92)));
  hydration.add(new THREE.Mesh(new THREE.SphereGeometry(16, 20, 16), translucentMat(0xbb77ff, 0.16)));

  // Octahedral hydration shell of 6 H2O molecules (exact 104.45 deg H-O-H bond angle, O pointing inward).
  const halfAngle = THREE.MathUtils.degToRad(104.45 / 2);
  const ohBond = 11;
  const oGeo = new THREE.SphereGeometry(5.2, 16, 12);
  const hGeo = new THREE.SphereGeometry(3.3, 12, 10);
  const bondGeo = new THREE.CylinderGeometry(1.1, 1.1, ohBond, 8);
  const axes: ReadonlyArray<THREE.Vector3> = [
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(-1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, -1, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(0, 0, -1),
  ];

  const coordDirs = new Float32Array(axes.length * 6);
  axes.forEach((dir, idx) => {
    const water = new THREE.Group();
    const oPos = dir.clone().multiplyScalar(32);
    water.position.copy(oPos);
    water.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

    water.add(new THREE.Mesh(oGeo, solidLitMat(0xff4455, 0x881122, 0.92)));
    for (const side of [-1, 1]) {
      const hx = side * Math.sin(halfAngle) * ohBond;
      const hy = Math.cos(halfAngle) * ohBond;
      const hAtom = new THREE.Mesh(hGeo, solidLitMat(0xddeeff, 0x446688, 0.92));
      hAtom.position.set(hx, hy, 0);
      water.add(hAtom);

      const bond = new THREE.Mesh(bondGeo, solidLitMat(0x88aacc, 0x223344, 0.72));
      bond.position.set(hx / 2, hy / 2, 0);
      bond.rotation.z = -side * halfAngle;
      water.add(bond);
    }
    hydration.add(water);

    // Ion-dipole coordination line from K+ to O.
    coordDirs[idx * 6] = dir.x * 12;
    coordDirs[idx * 6 + 1] = dir.y * 12;
    coordDirs[idx * 6 + 2] = dir.z * 12;
    coordDirs[idx * 6 + 3] = dir.x * 26;
    coordDirs[idx * 6 + 4] = dir.y * 26;
    coordDirs[idx * 6 + 5] = dir.z * 26;
  });

  const coordGeo = new THREE.BufferGeometry();
  coordGeo.setAttribute('position', new THREE.BufferAttribute(coordDirs, 3));
  hydration.add(new THREE.LineSegments(coordGeo, new THREE.LineBasicMaterial({
    color: 0xcc99ff,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })));
  group.add(hydration);

  // Flanking DNA double helix segment on the right (real 2.0 nm width / 0.34 nm rise proportions).
  const dna = new THREE.Group();
  dna.position.set(66, 0, -18);
  dna.rotation.z = 0.16;
  const strandA: number[] = [];
  const strandB: number[] = [];
  const rungs: number[] = [];
  const helixRadius = 18;
  const height = 148;
  const steps = 60;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const y = (u - 0.5) * height;
    const a = u * Math.PI * 3.2;
    const ax = Math.cos(a) * helixRadius;
    const az = Math.sin(a) * helixRadius;
    strandA.push(ax, y, az);
    strandB.push(-ax, y, -az);
    if (i % 5 === 0 && i > 0 && i < steps) {
      rungs.push(ax, y, az, -ax, y, -az);
    }
  }
  const addLine = (pts: number[], color: number, opacity: number, segments = false) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const mat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    dna.add(segments ? new THREE.LineSegments(geo, mat) : new THREE.Line(geo, mat));
  };
  addLine(strandA, 0x44ccff, 0.72);
  addLine(strandB, 0xff66aa, 0.72);
  addLine(rungs, 0xffdd66, 0.55, true);
  group.add(dna);

  attachLabel(hydration, labels, 'K\u207a ion', 0, -16, 0, 'scale-label-accent');
  attachLabel(hydration, labels, 'hydration shell (6 H\u2082O)', 0, 48, 0);
  attachLabel(dna, labels, 'DNA double helix (2.0 nm)', 0, 80, 0);

  recordBaseOpacities(group);
  return {
    id: 'molecule',
    group,
    labels,
    animate: (t) => {
      hydration.rotation.y = t * 0.25;
      hydration.rotation.x = Math.sin(t * 0.4) * 0.12;
      dna.rotation.y = -t * 0.2;
    },
    dispose: () => {
      disposeLabels(labels);
      disposeObjectTree(group);
    },
  };
}

/** Band 4 (10^-10 m): Single atom directly reusing Suigen's exact |psi_{nlm}|^2 OrbitalMesh. */
function buildAtomBand(): BuiltScaleBand {
  const group = new THREE.Group();
  const labels: CSS2DObject[] = [];
  const outerFm = orbitalRadius({ n: 2, l: 1, m: 0 }); // 422,800 fm
  const fmToLocal = 88 / outerFm;

  const p2 = createOrbitalMesh({ n: 2, l: 1, m: 0 });
  p2.scale.setScalar(fmToLocal);
  const s1 = createOrbitalMesh({ n: 1, l: 0, m: 0 });
  s1.scale.setScalar(fmToLocal);
  // Three.js PointsMaterial.size is in world units and ignores parent Object3D.scale, so rescale it explicitly.
  for (const cloud of [p2, s1]) {
    cloud.traverse(obj => {
      if (obj instanceof THREE.Points && obj.material instanceof THREE.PointsMaterial) {
        obj.material.size *= fmToLocal;
      }
    });
  }
  group.add(p2, s1);

  // Enlarged central nuclear marker (noted in Simplifications).
  group.add(new THREE.Mesh(new THREE.SphereGeometry(2.6, 16, 12), solidLitMat(0xff4444, 0xff2222, 0.95)));

  attachLabel(group, labels, '2p electron cloud (|\u03c8|\u00b2)', 0, 92, 0);
  attachLabel(group, labels, '1s core cloud', -36, -24, 0);
  attachLabel(group, labels, 'nucleus (enlarged)', 18, -6, 0, 'scale-label-accent');

  recordBaseOpacities(group);
  return {
    id: 'atom',
    group,
    labels,
    animate: (t) => {
      p2.rotation.y = t * 0.15;
    },
    dispose: () => {
      disposeLabels(labels);
      disposeOrbitalMesh(p2);
      disposeOrbitalMesh(s1);
      group.remove(p2, s1);
      disposeObjectTree(group);
    },
  };
}

/** Band 5 (10^-14.5 m): Atomic nucleus (40K: 19 protons + 21 neutrons) packed around a central neutron. */
function buildNucleusBand(): BuiltScaleBand {
  const group = new THREE.Group();
  const labels: CSS2DObject[] = [];
  const nucleonGeo = new THREE.SphereGeometry(9.2, 16, 12);
  const pMat = solidLitMat(0xff4444, 0x991111, 0.94);
  const nMat = solidLitMat(0x99a4b4, 0x334055, 0.94);

  // Central neutron right at (0, 0, 0) so diving deeper zooms straight inside it.
  const positions: THREE.Vector3[] = [new THREE.Vector3(0, 0, 0)];
  const isProton: boolean[] = [false];

  // Concentric Fibonacci shells packing 39 surrounding nucleons (19 protons, 20 more neutrons).
  const shells: ReadonlyArray<{ count: number; radius: number }> = [
    { count: 12, radius: 17.5 },
    { count: 27, radius: 32.5 },
  ];
  let protonsLeft = 19;
  let totalRemaining = 39;
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (const shell of shells) {
    for (let i = 0; i < shell.count; i++) {
      const y = 1 - ((i + 0.5) / shell.count) * 2;
      const rSlice = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * (i + shell.radius);
      positions.push(new THREE.Vector3(
        Math.cos(theta) * rSlice * shell.radius,
        y * shell.radius,
        Math.sin(theta) * rSlice * shell.radius,
      ));
      // Alternate protons and neutrons smoothly to preserve 19p / 21n exact count.
      const takeProton = protonsLeft > 0 && (i % 2 === 0 || protonsLeft >= totalRemaining);
      isProton.push(takeProton);
      if (takeProton) protonsLeft--;
      totalRemaining--;
    }
  }

  for (let i = 0; i < positions.length; i++) {
    const m = new THREE.Mesh(nucleonGeo, (isProton[i] ? pMat : nMat).clone());
    m.position.copy(positions[i]);
    group.add(m);
  }

  // Short-range residual strong-force (pion exchange) links between nearest neighbors.
  const links: number[] = [];
  for (let i = 0; i < positions.length; i++) {
    for (let j = i + 1; j < positions.length; j++) {
      if (positions[i].distanceTo(positions[j]) < 21) {
        links.push(positions[i].x, positions[i].y, positions[i].z, positions[j].x, positions[j].y, positions[j].z);
      }
    }
  }
  const linkGeo = new THREE.BufferGeometry();
  linkGeo.setAttribute('position', new THREE.Float32BufferAttribute(links, 3));
  group.add(new THREE.LineSegments(linkGeo, new THREE.LineBasicMaterial({
    color: 0xffaa66,
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })));

  // Soft nuclear-potential halo.
  group.add(new THREE.Mesh(new THREE.SphereGeometry(52, 28, 20), translucentMat(0xff6655, 0.08)));

  attachLabel(group, labels, '\u2074\u2070K nucleus (19 p, 21 n, R ~ 4.1 fm)', 0, 58, 0);
  attachLabel(group, labels, 'strong-force potential halo', 44, -36, 0);

  pMat.dispose();
  nMat.dispose();
  recordBaseOpacities(group);
  return {
    id: 'nucleus',
    group,
    labels,
    animate: (t) => {
      group.rotation.y = t * 0.18;
      group.rotation.x = Math.sin(t * 0.25) * 0.15;
    },
    dispose: () => {
      disposeLabels(labels);
      disposeObjectTree(group);
    },
  };
}

/** Band 6 (10^-15.5 m): Inside a confined neutron (u, d, d valence quarks in 3-body orbit + QCD gluon sea). */
function buildNucleonBand(): BuiltScaleBand {
  const group = new THREE.Group();
  const labels: CSS2DObject[] = [];
  const rng = mulberry32(2506);

  // Confining QCD boundary shell + 1,400-point gluon/virtual-sea density cloud.
  group.add(new THREE.Mesh(new THREE.SphereGeometry(82, 32, 24), translucentMat(0xbb4488, 0.09)));
  group.add(new THREE.Mesh(new THREE.IcosahedronGeometry(82, 1), translucentMat(0xdd66aa, 0.12, true)));

  const seaCount = 1400;
  const seaPos = new Float32Array(seaCount * 3);
  const seaCol = new Float32Array(seaCount * 3);
  for (let i = 0; i < seaCount; i++) {
    const theta = rng() * Math.PI * 2;
    const cosPhi = 2 * rng() - 1;
    const sinPhi = Math.sqrt(1 - cosPhi * cosPhi);
    // Denser near core, smoothly vanishing at confining radius 82.
    const r = 80 * Math.pow(rng(), 0.58);
    seaPos[i * 3] = r * sinPhi * Math.cos(theta);
    seaPos[i * 3 + 1] = r * cosPhi;
    seaPos[i * 3 + 2] = r * sinPhi * Math.sin(theta);
    const w = 1 - r / 84;
    seaCol[i * 3] = 0.55 + 0.35 * w;
    seaCol[i * 3 + 1] = 0.18 + 0.24 * w;
    seaCol[i * 3 + 2] = 0.55 + 0.35 * w;
  }
  const seaGeo = new THREE.BufferGeometry();
  seaGeo.setAttribute('position', new THREE.BufferAttribute(seaPos, 3));
  seaGeo.setAttribute('color', new THREE.BufferAttribute(seaCol, 3));
  const dotTex = getSoftDotTexture();
  group.add(new THREE.Points(seaGeo, new THREE.PointsMaterial({
    ...(dotTex ? { map: dotTex } : {}),
    size: 5.0,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })));

  // Three valence quarks (neutron: d, u, d; R/G/B QCD color charge) in a slow 3-body orbit.
  const quarkSpecs: ReadonlyArray<{ color: number; label: string }> = [
    { color: 0x44dd77, label: 'd quark (green)' },
    { color: 0xff5555, label: 'u quark (red)' },
    { color: 0x4499ff, label: 'd quark (blue)' },
  ];
  const qGeo = new THREE.SphereGeometry(7.2, 20, 16);
  const qGlowGeo = new THREE.SphereGeometry(14, 16, 12);
  const quarks = quarkSpecs.map((spec, idx) => {
    const qGroup = new THREE.Group();
    const p0 = threeBodyQuarkPosition(idx as 0 | 1 | 2, 0);
    qGroup.position.set(p0.x, p0.y, p0.z);
    qGroup.add(new THREE.Mesh(qGeo, solidLitMat(spec.color, spec.color, 0.96)));
    qGroup.add(new THREE.Mesh(qGlowGeo, translucentMat(spec.color, 0.22)));
    attachLabel(qGroup, labels, spec.label, 0, 15, 0, 'scale-label-accent');
    group.add(qGroup);
    return qGroup;
  });

  attachLabel(group, labels, 'QCD gluon & virtual quark sea (~99% mass)', 0, 88, 0);
  attachLabel(group, labels, 'gluon flux tubes', 0, -86, 0);

  // 3 animated coiled gluon flux tubes stretching between the three orbiting valence quarks.
  const fluxSegments = 48;
  const pairs: ReadonlyArray<[number, number]> = [[0, 1], [1, 2], [2, 0]];
  const fluxLines = pairs.map(() => {
    const arr = new Float32Array((fluxSegments + 1) * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({
      color: 0xffdd66,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    group.add(line);
    return { geo, arr };
  });

  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const perp1 = new THREE.Vector3();
  const perp2 = new THREE.Vector3();

  const updateFlux = (t: number) => {
    for (let k = 0; k < 3; k++) {
      const p = threeBodyQuarkPosition(k as 0 | 1 | 2, t);
      quarks[k].position.set(p.x, p.y, p.z);
    }

    pairs.forEach(([ia, ib], idx) => {
      tmpA.copy(quarks[ia].position);
      tmpB.copy(quarks[ib].position);
      axis.subVectors(tmpB, tmpA);
      const len = axis.length() || 1;
      axis.divideScalar(len);
      perp1.set(-axis.z, 0, axis.x);
      if (perp1.lengthSq() < 0.05) perp1.set(0, axis.z, -axis.y);
      perp1.normalize();
      perp2.crossVectors(axis, perp1).normalize();

      const arr = fluxLines[idx].arr;
      for (let i = 0; i <= fluxSegments; i++) {
        const u = i / fluxSegments;
        const env = Math.sin(u * Math.PI) * 5.2;
        const phase = u * Math.PI * 10 - t * 4.5 + idx * 2;
        const c = Math.cos(phase) * env;
        const s = Math.sin(phase) * env;
        const o = i * 3;
        arr[o] = tmpA.x + (tmpB.x - tmpA.x) * u + perp1.x * c + perp2.x * s;
        arr[o + 1] = tmpA.y + (tmpB.y - tmpA.y) * u + perp1.y * c + perp2.y * s;
        arr[o + 2] = tmpA.z + (tmpB.z - tmpA.z) * u + perp1.z * c + perp2.z * s;
      }
      fluxLines[idx].geo.getAttribute('position').needsUpdate = true;
    });
  };
  updateFlux(0);

  recordBaseOpacities(group);
  return {
    id: 'nucleon',
    group,
    labels,
    animate: updateFlux,
    dispose: () => {
      disposeLabels(labels);
      disposeObjectTree(group);
    },
  };
}

/** Band 7 (<= 10^-18 m): Point-like Standard Model fermion excitations with interfering ripples on the quantum field. */
function buildFermionBand(): BuiltScaleBand {
  const group = new THREE.Group();
  const labels: CSS2DObject[] = [];

  // Underlying quantum field / spacetime foam lattice with vertex-colored interference crests.
  const gridN = 38;
  const gridSize = 188;
  const fieldY = -26;
  const fieldGeo = new THREE.PlaneGeometry(gridSize, gridSize, gridN, gridN);
  fieldGeo.rotateX(-Math.PI / 2);
  const posAttr = fieldGeo.getAttribute('position');
  const colArr = new Float32Array(posAttr.count * 3);
  fieldGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  const fieldMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.34,
    wireframe: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const fieldMesh = new THREE.Mesh(fieldGeo, fieldMat);
  fieldMesh.position.y = fieldY;
  group.add(fieldMesh);

  // Central point-like fermion excitation + < 10^-18 m experimental upper-bound probe rings.
  const centerNode = new THREE.Group();
  centerNode.add(new THREE.Mesh(new THREE.SphereGeometry(2.4, 16, 12), solidLitMat(0xffffff, 0x88eeff, 1)));
  centerNode.add(new THREE.Mesh(new THREE.SphereGeometry(9, 16, 12), translucentMat(0x55ddff, 0.32)));
  group.add(centerNode);

  const boundRings = new THREE.Group();
  const r1 = circleLine(34, 0x66ccff, 0.42);
  const r2 = circleLine(34, 0x66ccff, 0.32);
  r2.rotation.x = Math.PI / 2;
  const r3 = circleLine(34, 0x66ccff, 0.32);
  r3.rotation.y = Math.PI / 2;
  boundRings.add(r1, r2, r3);
  group.add(boundRings);

  attachLabel(centerNode, labels, 'point-like excitation (< 10\u207b\u00b9\u2078 m bound)', 0, 40, 0, 'scale-label-accent');
  attachLabel(group, labels, 'quantum field / spacetime foam', -62, fieldY - 10, 62);

  // Orbiting 1st-generation matter fermions & force carriers, each radiating its own wave ripple into the field.
  const satSpecs: ReadonlyArray<{ color: number; label: string; radius: number; speed: number; angle0: number; phase: number }> = [
    { color: 0xff5555, label: 'u quark', radius: 64, speed: 0.22, angle0: 0.2, phase: 0 },
    { color: 0x44dd77, label: 'd quark', radius: 58, speed: -0.19, angle0: 1.3, phase: 1.1 },
    { color: 0x4488ff, label: 'electron (e\u207b)', radius: 70, speed: 0.17, angle0: 2.35, phase: 2.2 },
    { color: 0xaaeeff, label: 'neutrino (\u03bd\u2091)', radius: 62, speed: -0.24, angle0: 3.4, phase: 3.3 },
    { color: 0xffdd44, label: 'photon (\u03b3)', radius: 72, speed: 0.21, angle0: 4.45, phase: 4.4 },
    { color: 0xcc77ff, label: 'W / Z boson', radius: 56, speed: -0.16, angle0: 5.45, phase: 5.5 },
  ];
  const satGeo = new THREE.SphereGeometry(3.4, 14, 10);
  const satGlowGeo = new THREE.SphereGeometry(7.2, 12, 10);

  const sats = satSpecs.map(spec => {
    const satGroup = new THREE.Group();
    satGroup.add(new THREE.Mesh(satGeo, solidLitMat(spec.color, spec.color, 0.95)));
    satGroup.add(new THREE.Mesh(satGlowGeo, translucentMat(spec.color, 0.26)));
    attachLabel(satGroup, labels, spec.label, 0, 11, 0);
    group.add(satGroup);

    // Subtle tether connecting each floating excitation down to its wave crest on the field below.
    const stemArr = new Float32Array(6);
    const stemGeo = new THREE.BufferGeometry();
    stemGeo.setAttribute('position', new THREE.BufferAttribute(stemArr, 3));
    const stem = new THREE.Line(stemGeo, new THREE.LineBasicMaterial({
      color: spec.color,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    group.add(stem);

    return { spec, group: satGroup, stemGeo, stemArr };
  });

  // Reusable source descriptors updated every frame from live quantized point positions.
  const sources: FieldRippleSource[] = [
    { x: 0, z: 0, amplitude: 8.5, k: 0.15, omega: 2.7, decay: 0.015, phase: 0 },
    ...satSpecs.map(s => ({ x: 0, z: 0, amplitude: 5.0, k: 0.19, omega: 3.1, decay: 0.022, phase: s.phase })),
  ];

  const colAttr = fieldGeo.getAttribute('color');
  const animateField = (t: number) => {
    // 1. Update live orbital positions of the 6 quantized points and sync ripple source coordinates.
    sats.forEach((sat, idx) => {
      const a = sat.spec.angle0 + t * sat.spec.speed;
      const sx = Math.cos(a) * sat.spec.radius;
      const sz = Math.sin(a) * sat.spec.radius * 0.88;
      sources[idx + 1].x = sx;
      sources[idx + 1].z = sz;
    });

    // 2. Superpose outgoing circular water-like ripples from every live fermion excitation across the lattice.
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      const h = fermionFieldHeight(x, z, sources, t);
      posAttr.setY(i, h);
      // Brighten constructive-interference crests toward luminous cyan; troughs stay deep indigo.
      const crest = Math.max(0, Math.min(1, (h + 10) / 22));
      colArr[i * 3] = 0.18 + 0.34 * crest;
      colArr[i * 3 + 1] = 0.28 + 0.56 * crest;
      colArr[i * 3 + 2] = 0.65 + 0.35 * crest;
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;

    // 3. Float the central excitation and each orbiting quantum directly on top of its local wave height.
    const centerH = fermionFieldHeight(0, 0, sources, t);
    centerNode.position.y = fieldY + centerH + 26;
    boundRings.position.y = centerNode.position.y;
    boundRings.rotation.y = t * 0.22;
    boundRings.rotation.x = Math.sin(t * 0.3) * 0.18;

    sats.forEach((sat, idx) => {
      const src = sources[idx + 1];
      const localH = fermionFieldHeight(src.x, src.z, sources, t);
      const surfaceY = fieldY + localH;
      const floatY = surfaceY + 13;
      sat.group.position.set(src.x, floatY, src.z);
      sat.stemArr[0] = src.x;
      sat.stemArr[1] = surfaceY;
      sat.stemArr[2] = src.z;
      sat.stemArr[3] = src.x;
      sat.stemArr[4] = floatY;
      sat.stemArr[5] = src.z;
      sat.stemGeo.getAttribute('position').needsUpdate = true;
    });
  };
  animateField(0);

  recordBaseOpacities(group);
  return {
    id: 'fermion',
    group,
    labels,
    animate: animateField,
    dispose: () => {
      disposeLabels(labels);
      disposeObjectTree(group);
    },
  };
}

/** Builds all 7 procedural scale bands in normalized local coordinates (~80-100 units radius). */
export function buildAllScaleBands(): Map<ScaleBandId, BuiltScaleBand> {
  const list: BuiltScaleBand[] = [
    buildHandBand(),
    buildCellBand(),
    buildMoleculeBand(),
    buildAtomBand(),
    buildNucleusBand(),
    buildNucleonBand(),
    buildFermionBand(),
  ];
  return new Map(list.map(b => [b.id, b]));
}
