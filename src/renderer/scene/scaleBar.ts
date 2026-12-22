// Dynamic scale bar calculation for the 3D viewport (distances in fm).

const NICE_FACTORS = [1, 2, 5];

export interface ScaleBarSpec {
  fm: number;
  widthPx: number;
  label: string;
}

/** Formats a length in fm with an automatic unit (fm, pm, nm). */
export function formatLength(fm: number): string {
  if (fm >= 1e6) return `${+(fm / 1e6).toPrecision(3)} nm`;
  if (fm >= 1e3) return `${+(fm / 1e3).toPrecision(3)} pm`;
  return `${+fm.toPrecision(3)} fm`;
}

/**
 * Picks the largest 1/2/5 x 10^k distance whose drawn width is at most `maxPx` pixels.
 * Returns null when the scale is invalid (non-positive or non-finite).
 */
export function computeScaleBar(fmPerPixel: number, maxPx = 120): ScaleBarSpec | null {
  if (!Number.isFinite(fmPerPixel) || fmPerPixel <= 0 || maxPx <= 0) return null;
  const maxFm = fmPerPixel * maxPx;
  const exp = Math.floor(Math.log10(maxFm));
  let chosen = 10 ** exp;
  for (const f of NICE_FACTORS) {
    const candidate = f * 10 ** exp;
    if (candidate <= maxFm) chosen = candidate;
  }
  return {
    fm: chosen,
    widthPx: Math.round(chosen / fmPerPixel),
    label: formatLength(chosen),
  };
}
