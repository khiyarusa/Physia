export interface FringeReading {
  readonly spacingM: number;
  readonly peakCount: number;
  readonly peaksM: readonly number[];
}

/** Peak finder for a probe scan line (mean-removed, parabolic sub-cell interpolation). */
export function findFringePeaks(
  profile: readonly number[],
  y0M: number,
  y1M: number,
  options?: { readonly minFraction?: number; readonly minSpacingM?: number },
): FringeReading {
  const n = profile.length;
  if (n < 5) return { spacingM: 0, peakCount: 0, peaksM: [] };
  let mean = 0;
  for (const v of profile) mean += v;
  mean /= n;
  let maxAbs = 0;
  for (const v of profile) maxAbs = Math.max(maxAbs, Math.abs(v - mean));
  if (!(maxAbs > 1e-12)) return { spacingM: 0, peakCount: 0, peaksM: [] };
  const minFrac = options?.minFraction ?? 0.15;
  const peaks: number[] = [];
  for (let i = 1; i < n - 1; i += 1) {
    const p = (profile[i - 1] ?? 0) - mean;
    const c = (profile[i] ?? 0) - mean;
    const nx = (profile[i + 1] ?? 0) - mean;
    if (c > p && c >= nx && c > minFrac * maxAbs) {
      const denom = p - 2 * c + nx;
      const off =
        Math.abs(denom) > 1e-12 ? Math.max(-0.5, Math.min(0.5, (0.5 * (p - nx)) / denom)) : 0;
      const frac = (i + off) / (n - 1);
      peaks.push(y0M + (y1M - y0M) * frac);
    }
  }
  const diffs: number[] = [];
  for (let i = 1; i < peaks.length; i += 1) {
    const d = Math.abs((peaks[i] ?? 0) - (peaks[i - 1] ?? 0));
    if (d > (options?.minSpacingM ?? 1e-9)) diffs.push(d);
  }
  if (diffs.length === 0) return { spacingM: 0, peakCount: peaks.length, peaksM: peaks };
  diffs.sort((a, b) => a - b);
  const spacingM = diffs[Math.floor(diffs.length / 2)] ?? diffs[0]!;
  return { spacingM, peakCount: peaks.length, peaksM: peaks };
}
