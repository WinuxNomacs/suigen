import * as THREE from 'three';
import {
  HC_EV_PM,
  TRAIL_REF_WAVELENGTH_PM,
  TRAIL_REF_DRAWN_FM,
  TRAIL_MIN_DRAWN_FM,
  TRAIL_MAX_DRAWN_FM,
} from '../../shared/constants';

// Drawn wavelength is proportional to the real one (λ = hc / E) within the clamp range, so the ratio
// between two X-ray photons (e.g. before and after Compton scattering) is shown to scale.
export function drawnWavelength(energyEv: number | undefined): number {
  if (!energyEv) return TRAIL_REF_DRAWN_FM;
  const drawn = TRAIL_REF_DRAWN_FM * (HC_EV_PM / energyEv) / TRAIL_REF_WAVELENGTH_PM;
  return THREE.MathUtils.clamp(drawn, TRAIL_MIN_DRAWN_FM, TRAIL_MAX_DRAWN_FM);
}

const TRAIL_SEGMENTS = 200;
const TRAIL_AMPLITUDE = 25000;
const TRAIL_MAX_LENGTH = 400000;

export class PhotonTrail {
  private line: THREE.Line;
  private geometry: THREE.BufferGeometry;
  private positions: Float32Array;
  private positionAttr: THREE.BufferAttribute;

  constructor(scene: THREE.Scene) {
    const material = new THREE.LineBasicMaterial({
      color: 0xffdd44,
      transparent: true,
      opacity: 0.6,
      blending: THREE.AdditiveBlending,
    });
    this.positions = new Float32Array((TRAIL_SEGMENTS + 1) * 3);
    this.positionAttr = new THREE.BufferAttribute(this.positions, 3);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', this.positionAttr);
    this.line = new THREE.Line(this.geometry, material);
    scene.add(this.line);
  }

  // `traveled` caps the trail so it never extends behind the point where the photon was created.
  update(position: THREE.Vector3, direction: THREE.Vector3, time: number, energyEv?: number, traveled = Infinity): void {
    const wavelength = drawnWavelength(energyEv);
    const trailLength = Math.min(TRAIL_MAX_LENGTH, traveled);

    // Perpendicular unit vector: direction x (0, 1, 0), falling back to direction x (1, 0, 0).
    let px = -direction.z;
    let py = 0;
    let pz = direction.x;
    let plen = Math.hypot(px, py, pz);
    if (plen < 0.1) {
      px = 0;
      py = direction.z;
      pz = -direction.y;
      plen = Math.hypot(px, py, pz) || 1;
    }
    px /= plen;
    py /= plen;
    pz /= plen;

    const k = (Math.PI * 2) / wavelength;
    const phase = time * 0.01;
    const arr = this.positions;
    for (let i = 0; i <= TRAIL_SEGMENTS; i++) {
      const t = i / TRAIL_SEGMENTS;
      const dist = t * trailLength;
      const wave = Math.sin(dist * k + phase) * TRAIL_AMPLITUDE * (1 - t);
      const offset = i * 3;
      arr[offset] = position.x - direction.x * dist + px * wave;
      arr[offset + 1] = position.y - direction.y * dist + py * wave;
      arr[offset + 2] = position.z - direction.z * dist + pz * wave;
    }

    this.positionAttr.needsUpdate = true;
    this.geometry.computeBoundingSphere();
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.line);
    this.geometry.dispose();
    (this.line.material as THREE.Material).dispose();
  }
}
