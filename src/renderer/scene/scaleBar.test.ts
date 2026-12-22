import { describe, expect, it } from 'vitest';
import { computeScaleBar, formatLength } from './scaleBar';

describe('scale bar', () => {
  it('formats lengths automatically in fm, pm, and nm', () => {
    expect(formatLength(50)).toBe('50 fm');
    expect(formatLength(500)).toBe('500 fm');
    expect(formatLength(1000)).toBe('1 pm');
    expect(formatLength(50000)).toBe('50 pm');
    expect(formatLength(1e6)).toBe('1 nm');
    expect(formatLength(2.5e6)).toBe('2.5 nm');
  });

  it('picks a 1/2/5 round distance fitting within maxPx', () => {
    const a = computeScaleBar(1000, 120); // max 120,000 fm -> 100,000 fm (100 pm) at 100 px
    expect(a).toEqual({ fm: 100000, widthPx: 100, label: '100 pm' });

    const b = computeScaleBar(450, 120); // max 54,000 fm -> 50,000 fm (50 pm) at 111 px
    expect(b).toEqual({ fm: 50000, widthPx: 111, label: '50 pm' });

    const c = computeScaleBar(20, 120); // max 2,400 fm -> 2,000 fm (2 pm) at 100 px
    expect(c).toEqual({ fm: 2000, widthPx: 100, label: '2 pm' });
  });

  it('returns null for invalid scales', () => {
    expect(computeScaleBar(0)).toBeNull();
    expect(computeScaleBar(-10)).toBeNull();
    expect(computeScaleBar(Number.NaN)).toBeNull();
  });
});
