import * as THREE from 'three';
import { WavefrontMode } from '../../shared/types';
import { PARTICLE_COLORS } from '../../shared/constants';
import { drawnWavelength } from './PhotonTrail';

const CREST_OPACITIES = [0.16, 0.09, 0.045] as const;
const RING_BASE_OPACITY = 0.42;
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

function buildWeightedSphere(mode: WavefrontMode, base: THREE.Color): THREE.SphereGeometry {
  const geo = new THREE.SphereGeometry(1, 48, 32);
  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const w = wavefrontIntensity(mode, pos.getY(i));
    colors[i * 3] = base.r * w;
    colors[i * 3 + 1] = base.g * w;
    colors[i * 3 + 2] = base.b * w;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function buildContourLines(mode: WavefrontMode, base: THREE.Color): THREE.BufferGeometry {
  // 5 latitude circles + 2 orthogonal meridian circles (xy and yz) as line segments on the unit sphere.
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
 * Renders an expanding single-photon wavepacket as concentric spherical phase fronts whose brightness
 * is weighted by the real angular emission probability (dipole sin^2(theta), (1+cos^2(theta))/2, or
 * isotropic). The leading shell is raycastable for particle inspection.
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

  constructor(scene: THREE.Scene, mode: WavefrontMode, particleId: string, origin: THREE.Vector3) {
    const base = new THREE.Color(PARTICLE_COLORS.photon);
    this.sphereGeo = buildWeightedSphere(mode, base);
    this.contourGeo = buildContourLines(mode, base);

    this.group = new THREE.Group();
    this.group.position.copy(origin);
    this.group.userData.particleId = particleId;
    this.group.visible = false;

    this.crests = CREST_OPACITIES.map((opacity, idx) => {
      const mat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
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
    for (let i = 0; i < this.crests.length; i++) {
      const r = radius - i * spacing;
      const mesh = this.crests[i];
      if (r > 0) {
        mesh.visible = true;
        mesh.scale.setScalar(r);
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
      (this.crests[i].material as THREE.MeshBasicMaterial).opacity = Math.min(0.65, CREST_OPACITIES[i] * fade * boost);
    }
    (this.contour.material as THREE.LineBasicMaterial).opacity = Math.min(0.9, RING_BASE_OPACITY * fade * boost);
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
