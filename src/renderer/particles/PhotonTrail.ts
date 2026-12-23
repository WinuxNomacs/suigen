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

/**
 * Renders a directional photon's transverse electromagnetic wave:
 * - Primary gold electric-field (E) wave line + translucent glowing field ribbon (pre-allocated)
 * - Orthogonal soft-cyan magnetic-field (B = k x E) wave line 90 deg perpendicular to E
 * All buffers are pre-allocated once for zero per-frame garbage collection.
 */
export class PhotonTrail {
  private eLine: THREE.Line;
  private eGeometry: THREE.BufferGeometry;
  private ePositions: Float32Array;
  private ePosAttr: THREE.BufferAttribute;

  private bLine: THREE.Line;
  private bGeometry: THREE.BufferGeometry;
  private bPositions: Float32Array;
  private bPosAttr: THREE.BufferAttribute;

  private ribbon: THREE.Mesh;
  private ribbonGeometry: THREE.BufferGeometry;
  private ribbonPositions: Float32Array;
  private ribbonPosAttr: THREE.BufferAttribute;

  private bRibbon: THREE.Mesh;
  private bRibbonGeometry: THREE.BufferGeometry;
  private bRibbonPositions: Float32Array;
  private bRibbonPosAttr: THREE.BufferAttribute;

  constructor(scene: THREE.Scene) {
    // 1. Electric-field wave line (kept as scene's first added object for deterministic tests).
    this.ePositions = new Float32Array((TRAIL_SEGMENTS + 1) * 3);
    this.ePosAttr = new THREE.BufferAttribute(this.ePositions, 3);
    this.eGeometry = new THREE.BufferGeometry();
    this.eGeometry.setAttribute('position', this.ePosAttr);
    this.eLine = new THREE.Line(this.eGeometry, new THREE.LineBasicMaterial({
      color: 0xffdd44,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
    }));
    scene.add(this.eLine);

    // 2. Orthogonal magnetic-field wave line (90 deg perpendicular to E, in phase with E).
    this.bPositions = new Float32Array((TRAIL_SEGMENTS + 1) * 3);
    this.bPosAttr = new THREE.BufferAttribute(this.bPositions, 3);
    this.bGeometry = new THREE.BufferGeometry();
    this.bGeometry.setAttribute('position', this.bPosAttr);
    this.bLine = new THREE.Line(this.bGeometry, new THREE.LineBasicMaterial({
      color: 0x55ddff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
    }));
    scene.add(this.bLine);

    // 3. Translucent E-field (gold) and orthogonal B-field (cyan) envelope ribbons.
    const vertCount = (TRAIL_SEGMENTS + 1) * 2;
    this.ribbonPositions = new Float32Array(vertCount * 3);
    this.ribbonPosAttr = new THREE.BufferAttribute(this.ribbonPositions, 3);
    this.bRibbonPositions = new Float32Array(vertCount * 3);
    this.bRibbonPosAttr = new THREE.BufferAttribute(this.bRibbonPositions, 3);
    const colors = new Float32Array(vertCount * 3);
    const bColors = new Float32Array(vertCount * 3);
    const indices: number[] = [];
    for (let i = 0; i <= TRAIL_SEGMENTS; i++) {
      const fade = 1 - i / TRAIL_SEGMENTS;
      const cOff = i * 6;
      // E-field gold (axis softer, crest brighter)
      colors[cOff] = 1.0 * fade * 0.25;
      colors[cOff + 1] = 0.85 * fade * 0.25;
      colors[cOff + 2] = 0.25 * fade * 0.25;
      colors[cOff + 3] = 1.0 * fade;
      colors[cOff + 4] = 0.86 * fade;
      colors[cOff + 5] = 0.3 * fade;
      // B-field cyan (orthogonal plane)
      bColors[cOff] = 0.12 * fade * 0.25;
      bColors[cOff + 1] = 0.72 * fade * 0.25;
      bColors[cOff + 2] = 1.0 * fade * 0.25;
      bColors[cOff + 3] = 0.28 * fade;
      bColors[cOff + 4] = 0.86 * fade;
      bColors[cOff + 5] = 1.0 * fade;
      if (i < TRAIL_SEGMENTS) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }
    this.ribbonGeometry = new THREE.BufferGeometry();
    this.ribbonGeometry.setAttribute('position', this.ribbonPosAttr);
    this.ribbonGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.ribbonGeometry.setIndex(indices);
    this.ribbon = new THREE.Mesh(this.ribbonGeometry, new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    this.ribbon.raycast = () => {};
    scene.add(this.ribbon);

    this.bRibbonGeometry = new THREE.BufferGeometry();
    this.bRibbonGeometry.setAttribute('position', this.bRibbonPosAttr);
    this.bRibbonGeometry.setAttribute('color', new THREE.BufferAttribute(bColors, 3));
    this.bRibbonGeometry.setIndex(indices);
    this.bRibbon = new THREE.Mesh(this.bRibbonGeometry, new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    this.bRibbon.raycast = () => {};
    scene.add(this.bRibbon);
  }

  // `traveled` caps the trail so it never extends behind the point where the photon was created.
  update(position: THREE.Vector3, direction: THREE.Vector3, time: number, energyEv?: number, traveled = Infinity): void {
    const wavelength = drawnWavelength(energyEv);
    const trailLength = Math.min(TRAIL_MAX_LENGTH, traveled);

    // E-field perpendicular unit vector: direction x (0, 1, 0), falling back to direction x (1, 0, 0).
    let ex = -direction.z;
    let ey = 0;
    let ez = direction.x;
    let elen = Math.hypot(ex, ey, ez);
    if (elen < 0.1) {
      ex = 0;
      ey = direction.z;
      ez = -direction.y;
      elen = Math.hypot(ex, ey, ez) || 1;
    }
    ex /= elen;
    ey /= elen;
    ez /= elen;

    // B-field perpendicular unit vector: direction x E (mutually orthogonal to direction and E).
    let bx = direction.y * ez - direction.z * ey;
    let by = direction.z * ex - direction.x * ez;
    let bz = direction.x * ey - direction.y * ex;
    const blen = Math.hypot(bx, by, bz) || 1;
    bx /= blen;
    by /= blen;
    bz /= blen;

    const k = (Math.PI * 2) / wavelength;
    const phase = time * 0.01;
    const eArr = this.ePositions;
    const bArr = this.bPositions;
    const rArr = this.ribbonPositions;
    const brArr = this.bRibbonPositions;

    for (let i = 0; i <= TRAIL_SEGMENTS; i++) {
      const t = i / TRAIL_SEGMENTS;
      const dist = t * trailLength;
      const wave = Math.sin(dist * k + phase) * TRAIL_AMPLITUDE * (1 - t);
      const ax = position.x - direction.x * dist;
      const ay = position.y - direction.y * dist;
      const az = position.z - direction.z * dist;
      const off = i * 3;
      const ewx = ax + ex * wave;
      const ewy = ay + ey * wave;
      const ewz = az + ez * wave;
      const bwx = ax + bx * wave * 0.85;
      const bwy = ay + by * wave * 0.85;
      const bwz = az + bz * wave * 0.85;

      eArr[off] = ewx;
      eArr[off + 1] = ewy;
      eArr[off + 2] = ewz;

      bArr[off] = bwx;
      bArr[off + 1] = bwy;
      bArr[off + 2] = bwz;

      const rOff = i * 6;
      rArr[rOff] = ax;
      rArr[rOff + 1] = ay;
      rArr[rOff + 2] = az;
      rArr[rOff + 3] = ewx;
      rArr[rOff + 4] = ewy;
      rArr[rOff + 5] = ewz;

      brArr[rOff] = ax;
      brArr[rOff + 1] = ay;
      brArr[rOff + 2] = az;
      brArr[rOff + 3] = bwx;
      brArr[rOff + 4] = bwy;
      brArr[rOff + 5] = bwz;
    }

    this.ePosAttr.needsUpdate = true;
    this.eGeometry.computeBoundingSphere();
    this.bPosAttr.needsUpdate = true;
    this.bGeometry.computeBoundingSphere();
    this.ribbonPosAttr.needsUpdate = true;
    this.ribbonGeometry.computeBoundingSphere();
    this.bRibbonPosAttr.needsUpdate = true;
    this.bRibbonGeometry.computeBoundingSphere();
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.eLine, this.bLine, this.ribbon, this.bRibbon);
    this.eGeometry.dispose();
    (this.eLine.material as THREE.Material).dispose();
    this.bGeometry.dispose();
    (this.bLine.material as THREE.Material).dispose();
    this.ribbonGeometry.dispose();
    (this.ribbon.material as THREE.Material).dispose();
    this.bRibbonGeometry.dispose();
    (this.bRibbon.material as THREE.Material).dispose();
  }
}
