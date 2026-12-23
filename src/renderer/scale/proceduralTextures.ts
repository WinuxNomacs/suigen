import * as THREE from 'three';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace,
  repeat = 1,
): THREE.CanvasTexture | undefined {
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (repeat !== 1) tex.repeat.set(repeat, repeat);
  return tex;
}

let dermalTex: THREE.CanvasTexture | undefined;
let lipidTex: THREE.CanvasTexture | undefined;
let nuclearPoreTex: THREE.CanvasTexture | undefined;
let cristaeTex: THREE.CanvasTexture | undefined;
let nucleonBumpTex: THREE.CanvasTexture | undefined;

/** Fine anatomical dermal ridge & scan-grid texture for the holographic human hand. */
export function getDermalGridTexture(): THREE.CanvasTexture | undefined {
  if (dermalTex) return dermalTex;
  dermalTex = makeCanvasTexture(256, (ctx, s) => {
    ctx.fillStyle = '#0f2d42';
    ctx.fillRect(0, 0, s, s);
    // Subtle epidermal ridge contours
    ctx.strokeStyle = 'rgba(110, 220, 255, 0.24)';
    ctx.lineWidth = 1.2;
    for (let y = 0; y < s; y += 10) {
      ctx.beginPath();
      for (let x = 0; x <= s; x += 8) {
        const wave = Math.sin((x / s) * Math.PI * 4 + y * 0.08) * 2.5;
        if (x === 0) ctx.moveTo(x, y + wave);
        else ctx.lineTo(x, y + wave);
      }
      ctx.stroke();
    }
    // Fine vertical meridian lines
    ctx.strokeStyle = 'rgba(130, 235, 255, 0.14)';
    for (let x = 0; x < s; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, s);
      ctx.stroke();
    }
  }, THREE.SRGBColorSpace, 2);
  return dermalTex;
}

/** Seamless cellular phospholipid Voronoi mosaic texture for the plasma membrane. */
export function getLipidBilayerTexture(): THREE.CanvasTexture | undefined {
  if (lipidTex) return lipidTex;
  lipidTex = makeCanvasTexture(256, (ctx, s) => {
    const rng = mulberry32(2902);
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < 42; i++) pts.push([rng() * s, rng() * s]);

    const img = ctx.createImageData(s, s);
    const data = img.data;
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        let d1 = Infinity;
        let d2 = Infinity;
        for (const [px, py] of pts) {
          let dx = Math.abs(x - px);
          let dy = Math.abs(y - py);
          if (dx > s * 0.5) dx = s - dx;
          if (dy > s * 0.5) dy = s - dy;
          const d = Math.hypot(dx, dy);
          if (d < d1) { d2 = d1; d1 = d; }
          else if (d < d2) { d2 = d; }
        }
        const edge = Math.max(0, 1 - (d2 - d1) / 3.8);
        const o = (y * s + x) * 4;
        data[o] = Math.round(28 + 90 * edge);
        data[o + 1] = Math.round(115 + 115 * edge);
        data[o + 2] = Math.round(158 + 92 * edge);
        data[o + 3] = Math.round(75 + 150 * edge);
      }
    }
    ctx.putImageData(img, 0, 0);
  }, THREE.SRGBColorSpace, 3);
  return lipidTex;
}

/** Nuclear envelope texture with glowing circular nuclear pore complexes. */
export function getNuclearPoreTexture(): THREE.CanvasTexture | undefined {
  if (nuclearPoreTex) return nuclearPoreTex;
  nuclearPoreTex = makeCanvasTexture(256, (ctx, s) => {
    const rng = mulberry32(2903);
    ctx.fillStyle = '#332266';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 65; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const r = 4 + rng() * 3;
      const g = ctx.createRadialGradient(x, y, 0.5, x, y, r);
      g.addColorStop(0, 'rgba(20, 10, 40, 0.9)');
      g.addColorStop(0.55, 'rgba(185, 145, 255, 0.85)');
      g.addColorStop(1, 'rgba(120, 85, 220, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }, THREE.SRGBColorSpace, 2);
  return nuclearPoreTex;
}

/** Banded inner-membrane cristae texture for mitochondria. */
export function getMitoCristaeTexture(): THREE.CanvasTexture | undefined {
  if (cristaeTex) return cristaeTex;
  cristaeTex = makeCanvasTexture(128, (ctx, s) => {
    ctx.fillStyle = '#cc6a2e';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(255, 215, 145, 0.55)';
    ctx.lineWidth = 4;
    for (let y = 12; y < s; y += 20) {
      ctx.beginPath();
      ctx.moveTo(8, y);
      ctx.bezierCurveTo(s * 0.35, y - 6, s * 0.65, y + 6, s - 8, y);
      ctx.stroke();
    }
  });
  return cristaeTex;
}

/** Tactile organic bump map for protons and neutrons so 3-point lighting reveals nuclear surface depth. */
export function getNucleonBumpTexture(): THREE.CanvasTexture | undefined {
  if (nucleonBumpTex) return nucleonBumpTex;
  nucleonBumpTex = makeCanvasTexture(128, (ctx, s) => {
    const rng = mulberry32(2905);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 180; i++) {
      const x = rng() * s;
      const y = rng() * s;
      const r = 4 + rng() * 14;
      const bright = rng() > 0.5 ? 215 : 45;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${bright},${bright},${bright},0.35)`);
      g.addColorStop(1, `rgba(${bright},${bright},${bright},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }, THREE.NoColorSpace, 2);
  return nucleonBumpTex;
}
