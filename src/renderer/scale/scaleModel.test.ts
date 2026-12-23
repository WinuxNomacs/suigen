import { describe, expect, it } from 'vitest';
import {
  SCALE_BANDS,
  SCALE_MAX_LOG_M,
  SCALE_MIN_LOG_M,
  activeScaleBand,
  evaluateScaleBands,
  formatLengthScale,
  formatProbeEnergy,
  formatTimeScale,
  logMetersToSlider,
  probeEnergyEv,
  sliderToLogMeters,
} from './scaleModel';

describe('scaleModel', () => {
  it('orders scale bands strictly from macro (-1) to subatomic (-18) with monotonic time scales', () => {
    expect(SCALE_BANDS).toHaveLength(7);
    expect(SCALE_BANDS[0].centerLogM).toBe(SCALE_MAX_LOG_M);
    expect(SCALE_BANDS[SCALE_BANDS.length - 1].centerLogM).toBe(SCALE_MIN_LOG_M);
    for (let i = 1; i < SCALE_BANDS.length; i++) {
      expect(SCALE_BANDS[i].centerLogM).toBeLessThan(SCALE_BANDS[i - 1].centerLogM);
      expect(SCALE_BANDS[i].timeLogS).toBeLessThan(SCALE_BANDS[i - 1].timeLogS);
    }
  });

  it('keeps local band scales bounded and total opacity seamless across all 17 orders of magnitude', () => {
    for (let s = SCALE_MAX_LOG_M; s >= SCALE_MIN_LOG_M; s -= 0.25) {
      const states = evaluateScaleBands(s);
      const visible = states.filter(st => st.opacity > 0.001);
      expect(visible.length).toBeGreaterThanOrEqual(1);
      expect(visible.length).toBeLessThanOrEqual(2);
      const totalOpacity = visible.reduce((sum, st) => sum + st.opacity, 0);
      expect(totalOpacity).toBeGreaterThan(0.85);
      for (const st of visible) {
        // Guaranteed float32-safe normalized local scale range
        expect(st.scale).toBeGreaterThan(0.05);
        expect(st.scale).toBeLessThan(20);
      }
    }

    // At each band's exact center, that band renders at scale = 1, opacity = 1.
    for (const band of SCALE_BANDS) {
      const states = evaluateScaleBands(band.centerLogM);
      const self = states.find(st => st.band.id === band.id)!;
      expect(self.opacity).toBeCloseTo(1, 6);
      expect(self.scale).toBeCloseTo(1, 6);
      expect(activeScaleBand(band.centerLogM).id).toBe(band.id);
    }
  });

  it('computes probe photon energy E = hc / lambda from CODATA constants', () => {
    // 10^-10 m = 1 angstrom -> 12.3984 keV
    expect(probeEnergyEv(-10)).toBeCloseTo(12398.42, 1);
    // 10^-15 m = 1 fm -> 1.23984 GeV
    expect(probeEnergyEv(-15) / 1e9).toBeCloseTo(1.23984, 4);
    // 10^-18 m = 1 am -> 1.23984 TeV
    expect(probeEnergyEv(-18) / 1e12).toBeCloseTo(1.23984, 4);

    expect(formatProbeEnergy(-10)).toBe('12.4 keV');
    expect(formatProbeEnergy(-15)).toBe('1.24 GeV');
    expect(formatProbeEnergy(-18)).toBe('1.24 TeV');
  });

  it('formats length, time, and round-trips slider coordinates cleanly', () => {
    expect(formatLengthScale(-1)).toEqual({ human: '10.0 cm', power: '10\u207b\u00b9 m' });
    expect(formatLengthScale(-10)).toEqual({ human: '100 pm', power: '10\u207b\u00b9\u2070 m' });
    expect(formatLengthScale(-18)).toEqual({ human: '1.00 am', power: '10\u207b\u00b9\u2078 m' });
    expect(formatTimeScale(-10)).toEqual({ human: '100 as', power: '10\u207b\u00b9\u2076 s' });

    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      expect(logMetersToSlider(sliderToLogMeters(t))).toBeCloseTo(t, 8);
    }
  });
});
