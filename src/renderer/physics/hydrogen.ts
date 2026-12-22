// Radial probability of hydrogen-like orbitals, used to size the electron clouds.
// Distances are in Bohr radii (a0) for Z = 1; for effective charge Z they scale as 1/Z.
//
// R_nl(r) ∝ ρ^l · e^(-ρ/2) · L_{n-l-1}^{2l+1}(ρ),  ρ = 2r/n  (generalized Laguerre L)
// P(r) = r² · R_nl(r)²  is the probability density of finding the electron at distance r.

export interface OrbitalRadii {
  /** Distance where P(r) peaks: where the electron is most likely found. */
  mostLikely: number;
  /** Distance that encloses 90% of the probability: the drawn cloud surface. */
  outer: number;
}

function laguerre(k: number, alpha: number, x: number): number {
  if (k === 0) return 1;
  let prev = 1;
  let curr = 1 + alpha - x;
  for (let i = 1; i < k; i++) {
    const next = ((2 * i + 1 + alpha - x) * curr - (i + alpha) * prev) / (i + 1);
    prev = curr;
    curr = next;
  }
  return curr;
}

function radialDensity(n: number, l: number, r: number): number {
  const rho = (2 * r) / n;
  const R = rho ** l * Math.exp(-rho / 2) * laguerre(n - l - 1, 2 * l + 1, rho);
  return r * r * R * R;
}

interface RadialTable {
  radii: OrbitalRadii;
  rMax: number;
  cdf: Float64Array; // normalized cumulative probability at panel boundaries r = 2k * h
  peakDensity: number;
}

const tableCache = new Map<string, RadialTable>();

const SIMPSON_STEPS = 4000; // even: 2,000 Simpson panels (~32 KB instead of 1.6 MB)
const INV_PHI = (Math.sqrt(5) - 1) / 2;

function refinePeak(n: number, l: number, low: number, high: number): number {
  let a = low;
  let b = high;
  let c = b - INV_PHI * (b - a);
  let d = a + INV_PHI * (b - a);
  let fc = radialDensity(n, l, c);
  let fd = radialDensity(n, l, d);
  for (let i = 0; i < 24; i++) {
    if (fc < fd) {
      a = c;
      c = d;
      fc = fd;
      d = a + INV_PHI * (b - a);
      fd = radialDensity(n, l, d);
    } else {
      b = d;
      d = c;
      fd = fc;
      c = b - INV_PHI * (b - a);
      fc = radialDensity(n, l, c);
    }
  }
  return (a + b) / 2;
}

function getRadialTable(n: number, l: number): RadialTable {
  const key = `${n},${l}`;
  const hit = tableCache.get(key);
  if (hit) return hit;

  const rMax = 10 * n * n + 20; // P(r) decays as e^(-2r/n); beyond this it is < 1e-12 of the peak
  const h = rMax / SIMPSON_STEPS;
  const density = new Float64Array(SIMPSON_STEPS + 1);
  let peak = 0;
  let peakIdx = 0;
  for (let i = 0; i <= SIMPSON_STEPS; i++) {
    const p = radialDensity(n, l, i * h);
    density[i] = p;
    if (p > peak) {
      peak = p;
      peakIdx = i;
    }
  }

  const mostLikely = refinePeak(n, l, Math.max(0, (peakIdx - 1) * h), Math.min(rMax, (peakIdx + 1) * h));
  const peakDensity = radialDensity(n, l, mostLikely);

  const panels = SIMPSON_STEPS / 2;
  const cdf = new Float64Array(panels + 1);
  let total = 0;
  for (let k = 0; k < panels; k++) {
    const i = k * 2;
    total += (h / 3) * (density[i] + 4 * density[i + 1] + density[i + 2]);
    cdf[k + 1] = total;
  }

  const target = 0.9 * total;
  let cumulative = 0;
  let outer = rMax;
  for (let i = 0; i < SIMPSON_STEPS; i += 2) {
    const f0 = density[i];
    const f1 = density[i + 1];
    const f2 = density[i + 2];
    const area = (h / 3) * (f0 + 4 * f1 + f2);
    if (cumulative + area >= target) {
      const rem = target - cumulative;
      const half1 = (h / 12) * (5 * f0 + 8 * f1 - f2);
      if (half1 > 0 && rem <= half1) {
        outer = (i + rem / half1) * h;
      } else {
        const half2 = area - half1;
        outer = (i + 1 + (half2 > 0 ? (rem - half1) / half2 : 0)) * h;
      }
      break;
    }
    cumulative += area;
  }

  if (total > 0) {
    for (let k = 1; k <= panels; k++) cdf[k] /= total;
    cdf[panels] = 1;
  }

  const table: RadialTable = { radii: { mostLikely, outer }, rMax, cdf, peakDensity };
  tableCache.set(key, table);
  return table;
}

/** Radii in units of a0 for Z = 1. Integrates P(r) with composite Simpson's rule out to where it is negligible. */
export function hydrogenRadii(n: number, l: number): OrbitalRadii {
  return getRadialTable(n, l).radii;
}

/** Associated Legendre polynomial P_l^|m|(u) without Condon-Shortley phase (squared for |Y_l^m|^2). */
function associatedLegendre(l: number, absM: number, u: number): number {
  let pmm = 1;
  if (absM > 0) {
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    let fact = 1;
    for (let i = 1; i <= absM; i++) {
      pmm *= fact * s;
      fact += 2;
    }
  }
  if (l === absM) return pmm;
  let pmmp1 = u * (2 * absM + 1) * pmm;
  if (l === absM + 1) return pmmp1;
  for (let ll = absM + 2; ll <= l; ll++) {
    const pll = ((2 * ll - 1) * u * pmmp1 - (ll + absM - 1) * pmm) / (ll - absM);
    pmm = pmmp1;
    pmmp1 = pll;
  }
  return pmmp1;
}

/** Unnormalized polar probability density |Y_l^m(theta, phi)|^2 as a function of u = cos(theta). */
export function angularDensity(l: number, m: number, cosTheta: number): number {
  const p = associatedLegendre(l, Math.abs(m), cosTheta);
  return p * p;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleRadius(table: RadialTable, q: number): number {
  const { cdf, rMax } = table;
  const panels = cdf.length - 1;
  let lo = 0;
  let hi = panels;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1;
    if (cdf[mid] <= q) lo = mid;
    else hi = mid;
  }
  const c0 = cdf[lo];
  const c1 = cdf[lo + 1];
  const frac = c1 > c0 ? (q - c0) / (c1 - c0) : 0;
  return ((lo + frac) / panels) * rMax;
}

export interface OrbitalSamples {
  /** Interleaved (x, y, z) coordinates in units of a0 for Z = 1, with y as the quantization axis. */
  positions: Float32Array;
  /** Relative local probability intensity in [0, 1] for shading each point. */
  intensities: Float32Array;
}

/**
 * Deterministically samples `count` 3D points from the hydrogen eigenstate |psi_{nlm}(r, theta, phi)|^2
 * using exact radial CDF inversion (preserving all radial nodes) and exact polar |Y_l^m(cos theta)|^2
 * rejection sampling (producing dumbbells for m = 0, rings for m = +-1, and d-orbital lobes/tori).
 */
export function sampleOrbitalPoints(n: number, l: number, m: number, count: number): OrbitalSamples {
  const table = getRadialTable(n, l);
  const rand = mulberry32((n * 73856093) ^ (l * 19349663) ^ ((m + 10) * 83492791));

  let maxAng = 0;
  for (let i = 0; i <= 200; i++) {
    const u = -1 + (2 * i) / 200;
    const a = angularDensity(l, m, u);
    if (a > maxAng) maxAng = a;
  }
  maxAng = (maxAng || 1) * 1.001;

  const positions = new Float32Array(count * 3);
  const intensities = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const r = sampleRadius(table, rand());
    let u: number;
    let ang: number;
    for (;;) {
      u = 2 * rand() - 1;
      ang = angularDensity(l, m, u);
      if (rand() * maxAng <= ang) break;
    }
    const phi = rand() * Math.PI * 2;
    const sinT = Math.sqrt(Math.max(0, 1 - u * u));
    const offset = i * 3;
    positions[offset] = r * sinT * Math.cos(phi);
    positions[offset + 1] = r * u;
    positions[offset + 2] = r * sinT * Math.sin(phi);

    const radRel = table.peakDensity > 0 ? radialDensity(n, l, r) / table.peakDensity : 0;
    const angRel = ang / maxAng;
    intensities[i] = Math.min(1, Math.sqrt(Math.max(0, radRel * angRel)));
  }

  return { positions, intensities };
}
