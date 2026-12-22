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

const cache = new Map<string, OrbitalRadii>();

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

/** Radii in units of a0 for Z = 1. Integrates P(r) with composite Simpson's rule out to where it is negligible. */
export function hydrogenRadii(n: number, l: number): OrbitalRadii {
  const key = `${n},${l}`;
  const hit = cache.get(key);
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

  let total = 0;
  for (let i = 0; i < SIMPSON_STEPS; i += 2) {
    total += (h / 3) * (density[i] + 4 * density[i + 1] + density[i + 2]);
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

  const radii = { mostLikely, outer };
  cache.set(key, radii);
  return radii;
}
