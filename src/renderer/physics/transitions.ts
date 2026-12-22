import { OrbitalState } from '../../shared/types';
import { HYDROGEN_BINDING_EV, ABSORPTION_TOLERANCE_EV, ELECTRON_MASS, PROTON_MASS } from '../../shared/constants';

const MAX_N = 4;
const MAX_RENDERED_L = 2; // s, p, and d clouds up to n = 4

// Hydrogen-like Bohr levels E_n = -Z^2 * 13.598 eV / n^2 (hydrogen reduced-mass corrected; fine structure ignored).
export function energyLevel(n: number, effectiveCharge = 1): number {
  return (-HYDROGEN_BINDING_EV * effectiveCharge * effectiveCharge) / (n * n);
}

// Find an upward transition (Δl = ±1) whose energy gap matches the photon energy.
export function findTransition(orbital: OrbitalState, energyEv: number, effectiveCharge = 1): OrbitalState | null {
  const { n, l } = orbital;
  for (let n2 = n + 1; n2 <= MAX_N; n2++) {
    const gap = energyLevel(n2, effectiveCharge) - energyLevel(n, effectiveCharge);
    if (Math.abs(gap - energyEv) > ABSORPTION_TOLERANCE_EV) continue;
    for (const l2 of [l + 1, l - 1]) {
      if (l2 >= 0 && l2 <= Math.min(MAX_RENDERED_L, n2 - 1)) {
        return { n: n2, l: l2, m: 0 };
      }
    }
  }
  return null;
}

/**
 * Kinetic energy of the electron freed from level n by a photon, or null below the threshold.
 * The excess E - |E_n| is shared by the electron and the recoiling nucleus in inverse proportion to their
 * masses (equal and opposite momenta): for hydrogen the electron gets m_p / (m_p + m_e) of it.
 */
export function ionizationKineticEnergy(photonEv: number, n: number, effectiveCharge = 1): number | null {
  const excess = photonEv + energyLevel(n, effectiveCharge);
  return excess > 0 ? (excess * PROTON_MASS) / (PROTON_MASS + ELECTRON_MASS) : null;
}
