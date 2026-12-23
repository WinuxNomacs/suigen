import * as THREE from 'three';
import { WavefrontMode } from '../../shared/types';
import { HC_EV_PM, PARTICLE_COLORS } from '../../shared/constants';
import { drawnWavelength } from './PhotonTrail';

/**
 * Returns the physical optical spectral color for visible photons (380-750 nm, e.g. crimson red
 * for 656.3 nm Balmer-alpha at 1.889 eV), or symbolic photon gold for non-visible bands.
 */
export function wavefrontColorHex(energyEv?: number): number {
  if (!energyEv || energyEv <= 0) return PARTICLE_COLORS.photon;
  const nm = HC_EV_PM / energyEv / 1000;
  if (nm < 380 || nm > 750) return PARTICLE_COLORS.photon;
  let r = 0;
  let g = 0;
  let b = 0;
  if (nm < 440) { r = -(nm - 440) / 60; b = 1; }
  else if (nm < 490) { g = (nm - 440) / 50; b = 1; }
  else if (nm < 510) { g = 1; b = -(nm - 510) / 20; }
  else if (nm < 580) { r = (nm - 510) / 70; g = 1; }
  else if (nm < 645) { r = 1; g = -(nm - 645) / 65; }
  else { r = 1; g = 0.22; b = 0.18; }
  // Slight lift near edges so dark red/violet remains legible on dark space background.
  const ri = Math.round(Math.min(1, r * 0.92 + 0.08) * 255);
  const gi = Math.round(Math.min(1, g * 0.92 + 0.04) * 255);
  const bi = Math.round(Math.min(1, b * 0.92 + 0.06) * 255);
  return (ri << 16) | (gi << 8) | bi;
}

const CREST_OPACITIES = [0.24, 0.13, 0.065] as const;
const RING_BASE_OPACITY = 0.34;
const RING_SEGMENTS = 72;
const LATITUDE_ANGLES = [Math.PI / 6, Math.PI / 3, Math.PI / 2, (2 * Math.PI) / 3, (5 * Math.PI) / 6];

/**
 * Normalized angular emission probability density I(theta) in [0, 1], where theta is the polar
 * angle from the quantization axis (+y, matching OrbitalMesh and hydrogen.ts):
 * - dipole-pi (Delta m = 0): sin^2(theta) = 1 - cos^2(theta)
 * - dipole-sigma (Delta m = +-1): (1 + cos^2(theta)) / 2
 * - isotropic (unpolarized M1 nuclear capture): 1
 */
export function wavefrontIntensity(mode: WavefrontMode, cosTheta: number): number {
  const c = Math.max(-1, Math.min(1, cosTheta));
  switch (mode) {
    case 'dipole-pi': return 1 - c * c;
    case 'dipole-sigma': return 0.5 * (1 + c * c);
    case 'isotropic': return 1;
  }
}

const WAVEFRONT_VERT = /* glsl */ `
  attribute float aWeight;
  varying float vWeight;
  varying float vCosTheta;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    vWeight = aWeight;
    vCosTheta = position.y;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const WAVEFRONT_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uPhase;
  uniform float uRimPower;
  varying float vWeight;
  varying float vCosTheta;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    float ndotv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
    float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), uRimPower);
    float band = 0.88 + 0.12 * sin(vCosTheta * 12.0 - uPhase);
    float intensity = vWeight * (0.24 + 1.05 * fresnel) * band;
    float alpha = uOpacity * intensity;
    if (alpha < 0.002) discard;
    gl_FragColor = vec4(uColor * (0.95 + 0.45 * fresnel), alpha);
  }
`;

function buildWeightedSphere(mode: WavefrontMode, base: THREE.Color): THREE.SphereGeometry {
  const geo = new THREE.SphereGeometry(1, 56, 36);
  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const weights = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const w = wavefrontIntensity(mode, pos.getY(i));
    weights[i] = w;
    colors[i * 3] = base.r * w;
    colors[i * 3 + 1] = base.g * w;
    colors[i * 3 + 2] = base.b * w;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aWeight', new THREE.BufferAttribute(weights, 1));
  return geo;
}

function makeWavefrontMaterial(base: THREE.Color, opacity: number, rimPower: number): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: base.clone() },
      uOpacity: { value: opacity },
      uPhase: { value: 0 },
      uRimPower: { value: rimPower },
    },
    vertexShader: WAVEFRONT_VERT,
    fragmentShader: WAVEFRONT_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  mat.opacity = opacity;
  return mat;
}

function buildContourLines(mode: WavefrontMode, base: THREE.Color): THREE.BufferGeometry {
  const totalSegments = (LATITUDE_ANGLES.length + 2) * RING_SEGMENTS;
  const positions = new Float32Array(totalSegments * 2 * 3);
  const colors = new Float32Array(totalSegments * 2 * 3);
  let cursor = 0;

  const pushSegment = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
    const w0 = wavefrontIntensity(mode, y0);
    const w1 = wavefrontIntensity(mode, y1);
    positions[cursor] = x0;
    positions[cursor + 1] = y0;
    positions[cursor + 2] = z0;
    colors[cursor] = base.r * w0;
    colors[cursor + 1] = base.g * w0;
    colors[cursor + 2] = base.b * w0;
    cursor += 3;
    positions[cursor] = x1;
    positions[cursor + 1] = y1;
    positions[cursor + 2] = z1;
    colors[cursor] = base.r * w1;
    colors[cursor + 1] = base.g * w1;
    colors[cursor + 2] = base.b * w1;
    cursor += 3;
  };

  for (const theta of LATITUDE_ANGLES) {
    const y = Math.cos(theta);
    const rho = Math.sin(theta);
    for (let i = 0; i < RING_SEGMENTS; i++) {
      const a0 = (i / RING_SEGMENTS) * Math.PI * 2;
      const a1 = ((i + 1) / RING_SEGMENTS) * Math.PI * 2;
      pushSegment(rho * Math.cos(a0), y, rho * Math.sin(a0), rho * Math.cos(a1), y, rho * Math.sin(a1));
    }
  }

  for (let m = 0; m < 2; m++) {
    for (let i = 0; i < RING_SEGMENTS; i++) {
      const a0 = (i / RING_SEGMENTS) * Math.PI * 2;
      const a1 = ((i + 1) / RING_SEGMENTS) * Math.PI * 2;
      const s0 = Math.sin(a0), c0 = Math.cos(a0);
      const s1 = Math.sin(a1), c1 = Math.cos(a1);
      if (m === 0) pushSegment(s0, c0, 0, s1, c1, 0);
      else pushSegment(0, c0, s0, 0, c1, s1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Renders an expanding single-photon wavepacket as Fresnel-lit concentric spherical phase fronts
 * whose brightness is weighted by the real angular emission probability (dipole sin^2(theta),
 * (1+cos^2(theta))/2, or isotropic). The leading shell is raycastable for particle inspection.
 */
export class DipoleWavefront {
  readonly group: THREE.Group;
  readonly pickMesh: THREE.Mesh;
  private sphereGeo: THREE.SphereGeometry;
  private contourGeo: THREE.BufferGeometry;
  private crests: THREE.Mesh[];
  private contour: THREE.LineSegments;
  private selected = false;
  private lastRadius = 0;
  private lastMaxRadius = 1;
  private lastEnergyEv?: number;

  constructor(scene: THREE.Scene, mode: WavefrontMode, particleId: string, origin: THREE.Vector3, energyEv?: number) {
    const base = new THREE.Color(wavefrontColorHex(energyEv));
    this.lastEnergyEv = energyEv;
    this.sphereGeo = buildWeightedSphere(mode, base);
    this.contourGeo = buildContourLines(mode, base);

    this.group = new THREE.Group();
    this.group.position.copy(origin);
    this.group.userData.particleId = particleId;
    this.group.visible = false;

    this.crests = CREST_OPACITIES.map((opacity, idx) => {
      const mat = makeWavefrontMaterial(base, opacity, idx === 0 ? 1.55 : 1.9);
      const mesh = new THREE.Mesh(this.sphereGeo, mat);
      mesh.userData.particleId = particleId;
      if (idx > 0) mesh.raycast = () => {};
      mesh.visible = false;
      this.group.add(mesh);
      return mesh;
    });
    this.pickMesh = this.crests[0];

    const contourMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: RING_BASE_OPACITY,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.contour = new THREE.LineSegments(this.contourGeo, contourMat);
    this.contour.raycast = () => {};
    this.group.add(this.contour);

    scene.add(this.group);
  }

  setSelected(on: boolean): void {
    this.selected = on;
    this.applyFade();
  }

  update(radius: number, maxRadius: number, energyEv?: number): void {
    this.lastRadius = radius;
    this.lastMaxRadius = Math.max(1, maxRadius);
    this.lastEnergyEv = energyEv;

    if (radius <= 0 || radius > this.lastMaxRadius) {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;
    const spacing = Math.min(drawnWavelength(energyEv), this.lastMaxRadius * 0.12);
    const phase = (radius / Math.max(1, spacing)) * Math.PI * 2;
    for (let i = 0; i < this.crests.length; i++) {
      const r = radius - i * spacing;
      const mesh = this.crests[i];
      if (r > 0) {
        mesh.visible = true;
        mesh.scale.setScalar(r);
        (mesh.material as THREE.ShaderMaterial).uniforms.uPhase.value = phase - i * 1.1;
      } else {
        mesh.visible = false;
      }
    }
    this.contour.scale.setScalar(radius);
    this.applyFade();
  }

  private applyFade(): void {
    const frac = THREE.MathUtils.clamp(this.lastRadius / this.lastMaxRadius, 0, 1);
    const fade = Math.max(0, 1 - Math.pow(frac, 1.5));
    const boost = this.selected ? 1.4 : 1;
    for (let i = 0; i < this.crests.length; i++) {
      const mat = this.crests[i].material as THREE.ShaderMaterial;
      const next = Math.min(0.75, CREST_OPACITIES[i] * fade * boost);
      mat.opacity = next;
      mat.uniforms.uOpacity.value = next;
    }
    (this.contour.material as THREE.LineBasicMaterial).opacity = Math.min(0.85, RING_BASE_OPACITY * fade * boost);
  }

  getEnergy(): number | undefined {
    return this.lastEnergyEv;
  }

  getMaxRadius(): number {
    return this.lastMaxRadius;
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.group);
    this.sphereGeo.dispose();
    this.contourGeo.dispose();
    for (const mesh of this.crests) (mesh.material as THREE.Material).dispose();
    (this.contour.material as THREE.Material).dispose();
  }
}
