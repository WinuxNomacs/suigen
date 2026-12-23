import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { createOrbitalMesh, disposeOrbitalMesh, orbitalRadius } from '../particles/OrbitalMesh';
import { ScaleBandId } from './scaleModel';
import {
  getDermalGridTexture,
  getLipidBilayerTexture,
  getMitoCristaeTexture,
  getNuclearPoreTexture,
  getNucleonBumpTexture,
} from './proceduralTextures';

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

const FRESNEL_VERT = /* glsl */ `
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRESNEL_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uPower;
  uniform float uFill;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    float ndotv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
    float rim = pow(1.0 - clamp(ndotv, 0.0, 1.0), uPower);
    float alpha = uOpacity * (uFill + (1.0 - uFill) * rim);
    gl_FragColor = vec4(uColor * (0.85 + 0.55 * rim), alpha);
  }
`;

function fresnelMat(color: number, opacity: number, power = 2.0, fill = 0.12): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
      uPower: { value: power },
      uFill: { value: fill },
    },
    vertexShader: FRESNEL_VERT,
    fragmentShader: FRESNEL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  mat.opacity = opacity;
  return mat;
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

/** Scales every material's opacity inside a band group relative to its recorded baseOpacity. */
export function setBandOpacity(group: THREE.Object3D, factor: number): void {
  const clamped = Math.max(0, Math.min(1, factor));
  group.visible = clamped > 0.002;
  if (!group.visible) return;
  group.traverse(obj => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
      const mat = obj.material as THREE.Material;
      const base = typeof mat.userData.baseOpacity === 'number' ? mat.userData.baseOpacity : 1;
      const next = base * clamped;
      mat.opacity = next;
      if (mat instanceof THREE.ShaderMaterial && mat.uniforms.uOpacity) {
        mat.uniforms.uOpacity.value = next;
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

function solidLitMat(
  color: number,
  emissive: number,
  opacity = 0.92,
  extra?: Partial<THREE.MeshStandardMaterialParameters>,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: 0.42,
    transparent: true,
    opacity,
    roughness: 0.38,
    metalness: 0.08,
    ...extra,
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

/** Band 1 (10^-1 m): Fresnel holographic anatomical hand with dermal ridge texture and jointed fingers. */
function buildHandBand(): BuiltScaleBand {
  const group = new THREE.Group();
  const labels: CSS2DObject[] = [];
  const hand = new THREE.Group();
  hand.rotation.set(-0.22, 0.35, 0.08);
  group.add(hand);

  const dermalTex = getDermalGridTexture();
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0x4cc4e8,
    emissive: 0x164a66,
    emissiveIntensity: 0.55,
    ...(dermalTex ? { map: dermalTex } : {}),
    transparent: true,
    opacity: 0.36,
    roughness: 0.45,
    depthWrite: false,
  });
  const rimTemplate = fresnelMat(0x72e2ff, 0.46, 1.85, 0.05);

  const addSegment = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    sx = 1,
    sy = 1,
    sz = 1,
  ) => {
    const body = new THREE.Mesh(geo, skinMat.clone());
    body.position.set(x, y, z);
    body.scale.set(sx, sy, sz);
    const rim = new THREE.Mesh(geo, rimTemplate.clone());
    rim.position.copy(body.position);
    rim.scale.copy(body.scale);
    parent.add(body, rim);
  };

  // Sculpted palm + wrist
  addSegment(hand, new THREE.SphereGeometry(36, 32, 24), 0, -2, 0, 1.05, 1.12, 0.35);
  addSegment(hand, new THREE.CylinderGeometry(23, 20, 38, 24, 4), 0, -52, -1, 1, 1, 0.55);

  // Four jointed fingers (proximal + middle + distal phalanges with subtle knuckle rings)
  const fingers: ReadonlyArray<[number, number, number, number, number]> = [
    [-24, 27, 50, 7.0, 0.11],
    [-8, 31, 58, 7.4, 0.02],
    [10, 29, 54, 7.1, -0.04],
    [25, 23, 43, 6.0, -0.13],
  ];
  for (const [fx, fy, len, rad, rz] of fingers) {
    const fingerGroup = new THREE.Group();
    fingerGroup.position.set(fx, fy, 0);
    fingerGroup.rotation.z = rz;
    const cap = new THREE.CapsuleGeometry(rad, len - 2 * rad, 10, 20);
    addSegment(fingerGroup, cap, 0, len / 2, 0, 1, 1, 0.78);
    // Subtle anatomical joint contour rings at proximal & middle knuckles
    for (const frac of [0.36, 0.68]) {
      const joint = circleLine(rad * 0.98, 0x8ceeff, 0.36, 32);
      joint.rotation.x = Math.PI / 2;
      joint.position.y = len * frac;
      joint.scale.y = 0.78;
      fingerGroup.add(joint);
    }
    hand.add(fingerGroup);
  }

  // Thumb with knuckle contour ring
  const thumbGroup = new THREE.Group();
  thumbGroup.position.set(-29, -8, 3);
  thumbGroup.rotation.set(0.15, 0.2, 0.68);
  const thumbGeo = new THREE.CapsuleGeometry(8.0, 28, 10, 20);
  addSegment(thumbGroup, thumbGeo, 0, 20, 0, 1, 1, 0.82);
  const thumbJoint = circleLine(7.8, 0x8ceeff, 0.36, 32);
  thumbJoint.rotation.x = Math.PI / 2;
  thumbJoint.position.y = 18;
  thumbGroup.add(thumbJoint);
  hand.add(thumbGroup);

  // Pulsing skin zoom-target reticle right on the palm at (0, 0, 14)
  const reticle = new THREE.Group();
  reticle.position.set(0, 0, 14);
  reticle.add(circleLine(13, 0x88eeff, 0.75));
  reticle.add(circleLine(6, 0xffdd66, 0.9));
  hand.add(reticle);

  skinMat.dispose();
  rimTemplate.dispose();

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

/** Band 2 (10^-5 m): Eukaryotic skin cell with lipid-bilayer texture, nuclear pores, and cristae mitochondria. */
function buildCellBand(): BuiltScaleBand {
  const group = new THREE.Group();
  const labels: CSS2DObject[] = [];
  const rng = mulberry32(2502);

  // Phospholipid Voronoi bilayer membrane + crisp Fresnel rim shell
  const lipidTex = getLipidBilayerTexture();
  const membraneGeo = new THREE.SphereGeometry(92, 48, 36);
  group.add(new THREE.Mesh(membraneGeo, new THREE.MeshStandardMaterial({
    color: 0x3eb0d4,
    emissive: 0x113344,
    emissiveIntensity: 0.45,
    ...(lipidTex ? { map: lipidTex } : {}),
    transparent: true,
    opacity: 0.24,
    roughness: 0.32,
    depthWrite: false,
    side: THREE.DoubleSide,
  })));
  group.add(new THREE.Mesh(membraneGeo, fresnelMat(0x55d4ff, 0.42, 2.2, 0.04)));

  // Nuclear-pore textured central cell nucleus (r = 34) + Fresnel nuclear envelope rim
  const poreTex = getNuclearPoreTexture();
  const nucGeo = new THREE.SphereGeometry(34, 36, 28);
  group.add(new THREE.Mesh(nucGeo, new THREE.MeshStandardMaterial({
    color: 0x8e6eff,
    emissive: 0x2d1b66,
    emissiveIntensity: 0.55,
    ...(poreTex ? { map: poreTex } : {}),
    transparent: true,
    opacity: 0.42,
    roughness: 0.4,
    depthWrite: false,
    side: THREE.DoubleSide,
  })));
  group.add(new THREE.Mesh(nucGeo, fresnelMat(0xb896ff, 0.5, 2.0, 0.08)));

  // Coiled chromatin strands inside the nucleus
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
      opacity: 0.52,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })));
  }

  // Cristae-textured mitochondria capsules in the cytoplasm (r ~ 52-76)
  const cristaeTex = getMitoCristaeTexture();
  const mitoGeo = new THREE.CapsuleGeometry(5.5, 13, 8, 16);
  let labeledMitoPos: THREE.Vector3 | null = null;
  for (let i = 0; i < 9; i++) {
    const theta = rng() * Math.PI * 2;
    const cosPhi = 2 * rng() - 1;
    const sinPhi = Math.sqrt(1 - cosPhi * cosPhi);
    const r = 52 + rng() * 24;
    const m = new THREE.Mesh(mitoGeo, solidLitMat(0xee8844, 0x883a10, 0.85, {
      ...(cristaeTex ? { map: cristaeTex } : {}),
      roughness: 0.42,
    }));
    m.position.set(r * sinPhi * Math.cos(theta), r * cosPhi, r * sinPhi * Math.sin(theta));
    m.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
    group.add(m);
    if (i === 0) labeledMitoPos = m.position.clone();
  }

  // Dissolved cytoplasmic K+ ion cloud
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
    size: 4.8,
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

/** Band 3 (10^-9 m): Central hydrated K+ ion (6 oriented H2O) + volumetric TubeGeometry DNA double helix. */
function buildMoleculeBand(): BuiltScaleBand {
  const group = new THREE.Group();
  const labels: CSS2DObject[] = [];

  // Central K+ ion right at (0, 0, 0) with glossy Fresnel hydration halo
  const hydration = new THREE.Group();
  hydration.add(new THREE.Mesh(new THREE.SphereGeometry(10.5, 28, 20), solidLitMat(0xbb77ff, 0x6633aa, 0.94, { roughness: 0.25 })));
  hydration.add(new THREE.Mesh(new THREE.SphereGeometry(17.5, 24, 18), fresnelMat(0xd49eff, 0.42, 1.9, 0.08)));

  // Octahedral hydration shell of 6 H2O molecules (exact 104.45 deg H-O-H bond angle, O pointing inward)
  const halfAngle = THREE.MathUtils.degToRad(104.45 / 2);
  const ohBond = 11;
  const oGeo = new THREE.SphereGeometry(5.2, 20, 14);
  const hGeo = new THREE.SphereGeometry(3.3, 14, 12);
  const bondGeo = new THREE.CylinderGeometry(1.15, 1.15, ohBond, 10);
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
    water.position.copy(dir).multiplyScalar(32);
    water.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

    water.add(new THREE.Mesh(oGeo, solidLitMat(0xff4455, 0x881122, 0.94, { roughness: 0.25 })));
    for (const side of [-1, 1]) {
      const hx = side * Math.sin(halfAngle) * ohBond;
      const hy = Math.cos(halfAngle) * ohBond;
      const hAtom = new THREE.Mesh(hGeo, solidLitMat(0xe4f2ff, 0x446688, 0.94, { roughness: 0.28 }));
      hAtom.position.set(hx, hy, 0);
      water.add(hAtom);

      const bond = new THREE.Mesh(bondGeo, solidLitMat(0x88aacc, 0x223344, 0.78));
      bond.position.set(hx / 2, hy / 2, 0);
      bond.rotation.z = -side * halfAngle;
      water.add(bond);
    }
    hydration.add(water);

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

  // Volumetric 3D TubeGeometry DNA double helix on the right (real 2.0 nm width / 0.34 nm rise proportions)
  const dna = new THREE.Group();
  dna.position.set(66, 0, -18);
  dna.rotation.z = 0.16;
  const helixRadius = 18;
  const height = 148;
  const steps = 48;
  const ptsA: THREE.Vector3[] = [];
  const ptsB: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const y = (u - 0.5) * height;
    const a = u * Math.PI * 3.2;
    ptsA.push(new THREE.Vector3(Math.cos(a) * helixRadius, y, Math.sin(a) * helixRadius));
    ptsB.push(new THREE.Vector3(-Math.cos(a) * helixRadius, y, -Math.sin(a) * helixRadius));
  }
  const tubeA = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ptsA), 72, 1.9, 10, false);
  const tubeB = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ptsB), 72, 1.9, 10, false);
  dna.add(new THREE.Mesh(tubeA, solidLitMat(0x44ccff, 0x165577, 0.92, { roughness: 0.3 })));
  dna.add(new THREE.Mesh(tubeB, solidLitMat(0xff66aa, 0x661a44, 0.92, { roughness: 0.3 })));

  // Paired nucleotide base cylinders (A-T gold/teal, G-C coral/violet meeting at the hydrogen-bond gap)
  const halfLen = helixRadius - 2.4;
  const baseGeo = new THREE.CylinderGeometry(1.25, 1.25, halfLen, 8);
  const upVec = new THREE.Vector3(0, 1, 0);
  const pairColors: ReadonlyArray<[number, number]> = [
    [0xffcc44, 0x44ddaa], // A - T
    [0xff7755, 0xaa77ff], // G - C
  ];
  for (let i = 4; i < steps; i += 4) {
    const a = ptsA[i];
    const b = ptsB[i];
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const dir = new THREE.Vector3().subVectors(b, a).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(upVec, dir);
    const [c1, c2] = pairColors[(i / 4) % 2];

    const seg1 = new THREE.Mesh(baseGeo, solidLitMat(c1, c1, 0.86, { emissiveIntensity: 0.32 }));
    seg1.position.lerpVectors(a, mid, 0.5);
    seg1.quaternion.copy(quat);
    const seg2 = new THREE.Mesh(baseGeo, solidLitMat(c2, c2, 0.86, { emissiveIntensity: 0.32 }));
    seg2.position.lerpVectors(mid, b, 0.5);
    seg2.quaternion.copy(quat);
    dna.add(seg1, seg2);
  }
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
  for (const cloud of [p2, s1]) {
    cloud.traverse(obj => {
      if (obj instanceof THREE.Points && obj.material instanceof THREE.PointsMaterial) {
        obj.material.size *= fmToLocal;
      }
    });
  }
  group.add(p2, s1);

  group.add(new THREE.Mesh(new THREE.SphereGeometry(2.6, 18, 14), solidLitMat(0xff4444, 0xff2222, 0.96)));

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

/** Band 5 (10^-14.5 m): Bump-mapped 40K atomic nucleus (19 protons + 21 neutrons) inside a Fresnel potential halo. */
function buildNucleusBand(): BuiltScaleBand {
  const group = new THREE.Group();
  const labels: CSS2DObject[] = [];
  const bumpTex = getNucleonBumpTexture();
  const nucleonGeo = new THREE.SphereGeometry(9.2, 22, 16);
  const pMat = solidLitMat(0xff4444, 0x881414, 0.96, {
    ...(bumpTex ? { bumpMap: bumpTex, bumpScale: 0.7 } : {}),
    roughness: 0.32,
  });
  const nMat = solidLitMat(0x9aa8ba, 0x2c394d, 0.96, {
    ...(bumpTex ? { bumpMap: bumpTex, bumpScale: 0.7 } : {}),
    roughness: 0.34,
  });

  const positions: THREE.Vector3[] = [new THREE.Vector3(0, 0, 0)];
  const isProton: boolean[] = [false];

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

  // Short-range residual strong-force (pion exchange) links between nearest neighbors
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
    opacity: 0.28,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })));

  // Smooth Fresnel nuclear-potential halo
  group.add(new THREE.Mesh(new THREE.SphereGeometry(52, 36, 26), fresnelMat(0xff6b5a, 0.3, 2.2, 0.05)));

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

/** Pre-allocated volumetric 3-sided glowing tube updated in place along an animated coil (zero per-frame GC). */
function createFluxTube(segments: number, tubeRadius: number, color: number): {
  mesh: THREE.Mesh;
  updateFromCenterline: (center: Float32Array, p1: THREE.Vector3, p2: THREE.Vector3) => void;
} {
  const radial = 3;
  const vertCount = (segments + 1) * radial;
  const positions = new Float32Array(vertCount * 3);
  const indices: number[] = [];
  for (let i = 0; i < segments; i++) {
    for (let r = 0; r < radial; r++) {
      const nextR = (r + 1) % radial;
      const a = i * radial + r;
      const b = i * radial + nextR;
      const c = (i + 1) * radial + r;
      const d = (i + 1) * radial + nextR;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  geo.setAttribute('position', posAttr);
  geo.setIndex(indices);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));

  const cosR = [Math.cos(0), Math.cos((Math.PI * 2) / 3), Math.cos((Math.PI * 4) / 3)];
  const sinR = [Math.sin(0), Math.sin((Math.PI * 2) / 3), Math.sin((Math.PI * 4) / 3)];

  const updateFromCenterline = (center: Float32Array, p1: THREE.Vector3, p2: THREE.Vector3) => {
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      // Taper smoothly toward quark endpoints
      const rad = tubeRadius * (0.45 + 0.55 * Math.sin(u * Math.PI));
      const cx = center[i * 3];
      const cy = center[i * 3 + 1];
      const cz = center[i * 3 + 2];
      for (let r = 0; r < radial; r++) {
        const vx = (p1.x * cosR[r] + p2.x * sinR[r]) * rad;
        const vy = (p1.y * cosR[r] + p2.y * sinR[r]) * rad;
        const vz = (p1.z * cosR[r] + p2.z * sinR[r]) * rad;
        const o = (i * radial + r) * 3;
        positions[o] = cx + vx;
        positions[o + 1] = cy + vy;
        positions[o + 2] = cz + vz;
      }
    }
    posAttr.needsUpdate = true;
    geo.computeBoundingSphere();
  };

  return { mesh, updateFromCenterline };
}

/** Band 6 (10^-15.5 m): Confined QCD neutron (3-body orbiting quarks + volumetric gluon flux tubes + Fresnel bag). */
function buildNucleonBand(): BuiltScaleBand {
  const group = new THREE.Group();
  const labels: CSS2DObject[] = [];
  const rng = mulberry32(2506);

  // Smooth Fresnel confining QCD bag (no harsh low-poly wireframe triangles)
  group.add(new THREE.Mesh(new THREE.SphereGeometry(82, 42, 30), fresnelMat(0xd45ca8, 0.36, 2.0, 0.06)));

  // 1,400-point soft glowing gluon/virtual-sea density cloud
  const seaCount = 1400;
  const seaPos = new Float32Array(seaCount * 3);
  const seaCol = new Float32Array(seaCount * 3);
  for (let i = 0; i < seaCount; i++) {
    const theta = rng() * Math.PI * 2;
    const cosPhi = 2 * rng() - 1;
    const sinPhi = Math.sqrt(1 - cosPhi * cosPhi);
    const r = 80 * Math.pow(rng(), 0.58);
    seaPos[i * 3] = r * sinPhi * Math.cos(theta);
    seaPos[i * 3 + 1] = r * cosPhi;
    seaPos[i * 3 + 2] = r * sinPhi * Math.sin(theta);
    const w = 1 - r / 84;
    seaCol[i * 3] = 0.58 + 0.36 * w;
    seaCol[i * 3 + 1] = 0.2 + 0.26 * w;
    seaCol[i * 3 + 2] = 0.58 + 0.36 * w;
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
    opacity: 0.52,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })));

  // Three valence quarks (neutron: d, u, d; R/G/B QCD color charge) in a slow 3-body orbit
  const quarkSpecs: ReadonlyArray<{ color: number; label: string }> = [
    { color: 0x44dd77, label: 'd quark (green)' },
    { color: 0xff5555, label: 'u quark (red)' },
    { color: 0x4499ff, label: 'd quark (blue)' },
  ];
  const qGeo = new THREE.SphereGeometry(7.2, 22, 16);
  const qGlowGeo = new THREE.SphereGeometry(14.5, 18, 14);
  const quarks = quarkSpecs.map((spec, idx) => {
    const qGroup = new THREE.Group();
    const p0 = threeBodyQuarkPosition(idx as 0 | 1 | 2, 0);
    qGroup.position.set(p0.x, p0.y, p0.z);
    qGroup.add(new THREE.Mesh(qGeo, solidLitMat(spec.color, spec.color, 0.96, { emissiveIntensity: 0.72, roughness: 0.2 })));
    qGroup.add(new THREE.Mesh(qGlowGeo, fresnelMat(spec.color, 0.42, 1.8, 0.14)));
    attachLabel(qGroup, labels, spec.label, 0, 16, 0, 'scale-label-accent');
    group.add(qGroup);
    return qGroup;
  });

  attachLabel(group, labels, 'QCD gluon & virtual quark sea (~99% mass)', 0, 88, 0);
  attachLabel(group, labels, 'gluon flux tubes', 0, -86, 0);

  // 3 volumetric coiled 3D gluon flux tubes stretching dynamically between the orbiting valence quarks
  const fluxSegments = 48;
  const pairs: ReadonlyArray<[number, number]> = [[0, 1], [1, 2], [2, 0]];
  const fluxTubes = pairs.map(() => {
    const centerline = new Float32Array((fluxSegments + 1) * 3);
    const tube = createFluxTube(fluxSegments, 1.35, 0xffdd55);
    group.add(tube.mesh);
    return { centerline, tube };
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

      const arr = fluxTubes[idx].centerline;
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
      fluxTubes[idx].tube.updateFromCenterline(arr, perp1, perp2);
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

/** Band 7 (<= 10^-18 m): Point-like Standard Model fermions floating on a shaded water-like interfering quantum field. */
function buildFermionBand(): BuiltScaleBand {
  const group = new THREE.Group();
  const labels: CSS2DObject[] = [];

  // Two-layer quantum field / spacetime foam: lit glossy water-like surface + whisper-thin glowing coordinate lattice.
  const gridN = 40;
  const gridSize = 188;
  const fieldY = -26;
  const fieldGeo = new THREE.PlaneGeometry(gridSize, gridSize, gridN, gridN);
  fieldGeo.rotateX(-Math.PI / 2);
  const posAttr = fieldGeo.getAttribute('position');
  const colArr = new Float32Array(posAttr.count * 3);
  fieldGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));

  const waterSurface = new THREE.Mesh(fieldGeo, new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.16,
    metalness: 0.3,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));
  waterSurface.position.y = fieldY;
  group.add(waterSurface);

  const wireOverlay = new THREE.Mesh(fieldGeo, new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.16,
    wireframe: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  wireOverlay.position.y = fieldY + 0.25;
  group.add(wireOverlay);

  // Central point-like fermion excitation + < 10^-18 m experimental upper-bound probe rings
  const centerNode = new THREE.Group();
  centerNode.add(new THREE.Mesh(new THREE.SphereGeometry(2.6, 18, 14), solidLitMat(0xffffff, 0x99f4ff, 1, { emissiveIntensity: 0.9 })));
  centerNode.add(new THREE.Mesh(new THREE.SphereGeometry(10, 20, 16), fresnelMat(0x66e8ff, 0.48, 1.8, 0.15)));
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

  // Orbiting 1st-generation matter fermions & force carriers, each radiating its own wave ripple into the field
  const satSpecs: ReadonlyArray<{ color: number; label: string; radius: number; speed: number; angle0: number; phase: number }> = [
    { color: 0xff5555, label: 'u quark', radius: 64, speed: 0.22, angle0: 0.2, phase: 0 },
    { color: 0x44dd77, label: 'd quark', radius: 58, speed: -0.19, angle0: 1.3, phase: 1.1 },
    { color: 0x4488ff, label: 'electron (e\u207b)', radius: 70, speed: 0.17, angle0: 2.35, phase: 2.2 },
    { color: 0xaaeeff, label: 'neutrino (\u03bd\u2091)', radius: 62, speed: -0.24, angle0: 3.4, phase: 3.3 },
    { color: 0xffdd44, label: 'photon (\u03b3)', radius: 72, speed: 0.21, angle0: 4.45, phase: 4.4 },
    { color: 0xcc77ff, label: 'W / Z boson', radius: 56, speed: -0.16, angle0: 5.45, phase: 5.5 },
  ];
  const satGeo = new THREE.SphereGeometry(3.4, 16, 12);
  const satGlowGeo = new THREE.SphereGeometry(7.6, 14, 12);

  const sats = satSpecs.map(spec => {
    const satGroup = new THREE.Group();
    satGroup.add(new THREE.Mesh(satGeo, solidLitMat(spec.color, spec.color, 0.96, { emissiveIntensity: 0.72, roughness: 0.2 })));
    satGroup.add(new THREE.Mesh(satGlowGeo, translucentMat(spec.color, 0.26)));
    attachLabel(satGroup, labels, spec.label, 0, 12, 0);
    group.add(satGroup);

    const stemArr = new Float32Array(6);
    const stemGeo = new THREE.BufferGeometry();
    stemGeo.setAttribute('position', new THREE.BufferAttribute(stemArr, 3));
    const stem = new THREE.Line(stemGeo, new THREE.LineBasicMaterial({
      color: spec.color,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    group.add(stem);

    return { spec, group: satGroup, stemGeo, stemArr };
  });

  const sources: FieldRippleSource[] = [
    { x: 0, z: 0, amplitude: 8.5, k: 0.15, omega: 2.7, decay: 0.015, phase: 0 },
    ...satSpecs.map(s => ({ x: 0, z: 0, amplitude: 5.0, k: 0.19, omega: 3.1, decay: 0.022, phase: s.phase })),
  ];

  const colAttr = fieldGeo.getAttribute('color');
  const animateField = (t: number) => {
    sats.forEach((sat, idx) => {
      const a = sat.spec.angle0 + t * sat.spec.speed;
      sources[idx + 1].x = Math.cos(a) * sat.spec.radius;
      sources[idx + 1].z = Math.sin(a) * sat.spec.radius * 0.88;
    });

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      const h = fermionFieldHeight(x, z, sources, t);
      posAttr.setY(i, h);
      // Deep midnight indigo in troughs -> bright aqua-cyan on constructive interference crests.
      const crest = Math.max(0, Math.min(1, (h + 10) / 22));
      colArr[i * 3] = 0.08 + 0.36 * crest;
      colArr[i * 3 + 1] = 0.16 + 0.62 * crest;
      colArr[i * 3 + 2] = 0.42 + 0.56 * crest;
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    fieldGeo.computeVertexNormals();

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
