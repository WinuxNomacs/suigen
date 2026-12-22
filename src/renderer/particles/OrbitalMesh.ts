import * as THREE from 'three';
import { OrbitalState } from '../../shared/types';
import { BOHR_RADIUS_FM } from '../../shared/constants';
import { hydrogenRadii, sampleOrbitalPoints } from '../physics/hydrogen';

const CLOUD_POINT_COUNT = 3600;
let pointTexture: THREE.Texture | undefined;

function getPointTexture(): THREE.Texture | undefined {
  if (pointTexture) return pointTexture;
  if (typeof document === 'undefined') return undefined;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.65)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.18)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  pointTexture = new THREE.CanvasTexture(canvas);
  pointTexture.colorSpace = THREE.SRGBColorSpace;
  return pointTexture;
}

/**
 * Cloud radii in fm, measured from the nucleus. `outer` encloses 90% of the probability (the outer
 * boundary shell); `mostLikely` is the peak of the radial probability.
 */
export function orbitalRadii(orbital: OrbitalState, effectiveCharge = 1): { mostLikely: number; outer: number } {
  const r = hydrogenRadii(orbital.n, orbital.l);
  const scale = BOHR_RADIUS_FM / effectiveCharge;
  return { mostLikely: r.mostLikely * scale, outer: r.outer * scale };
}

export function orbitalRadius(orbital: OrbitalState, effectiveCharge = 1): number {
  return orbitalRadii(orbital, effectiveCharge).outer;
}

function shellMaterial(opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: 0x4488ff,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/**
 * Renders an electron orbital as a 3D probability point cloud sampled from |psi_{nlm}(r, theta, phi)|^2
 * (showing radial nodes, m = +-1 rings, and s/p/d shapes) inside a faint 90% boundary shell used
 * both as a visual scale reference and for click picking.
 */
export function createOrbitalMesh(orbital: OrbitalState, effectiveCharge = 1): THREE.Object3D {
  const group = new THREE.Group();
  const { outer } = orbitalRadii(orbital, effectiveCharge);
  const scale = BOHR_RADIUS_FM / effectiveCharge;

  const { positions, intensities } = sampleOrbitalPoints(orbital.n, orbital.l, orbital.m, CLOUD_POINT_COUNT);
  const scaled = new Float32Array(positions.length);
  const colors = new Float32Array(positions.length);
  for (let i = 0; i < CLOUD_POINT_COUNT; i++) {
    const o = i * 3;
    scaled[o] = positions[o] * scale;
    scaled[o + 1] = positions[o + 1] * scale;
    scaled[o + 2] = positions[o + 2] * scale;
    const w = intensities[i];
    // Denser probability regions glow brighter cyan-blue; outer tails stay deep royal blue.
    colors[o] = 0.14 + 0.38 * w;
    colors[o + 1] = 0.36 + 0.48 * w;
    colors[o + 2] = 0.85 + 0.15 * w;
  }

  const pointGeo = new THREE.BufferGeometry();
  pointGeo.setAttribute('position', new THREE.BufferAttribute(scaled, 3));
  pointGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const tex = getPointTexture();
  const pointMat = new THREE.PointsMaterial({
    ...(tex ? { map: tex } : {}),
    size: outer * 0.06,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(pointGeo, pointMat);
  // Picking uses the 90% boundary shell so raycasts stay fast and predictable.
  points.raycast = () => {};
  group.add(points);

  // Subtle 90% boundary shell (visual reference and raycast picking surface).
  group.add(new THREE.Mesh(new THREE.SphereGeometry(outer, 32, 24), shellMaterial(0.045)));

  group.traverse(obj => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
      const mat = obj.material as THREE.Material;
      mat.userData.baseOpacity = mat.opacity;
    }
  });

  return group;
}

export function setOrbitalOpacity(group: THREE.Object3D, factor: number): void {
  group.traverse(obj => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
      const mat = obj.material as THREE.Material;
      mat.opacity = mat.userData.baseOpacity * factor;
    }
  });
}

export function disposeOrbitalMesh(group: THREE.Object3D): void {
  group.traverse(obj => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
      obj.geometry.dispose();
      (obj.material as THREE.Material).dispose();
    }
  });
}
