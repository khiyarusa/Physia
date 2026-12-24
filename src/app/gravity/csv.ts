export interface GravityProbeRow {
  readonly timeSec: number;
  readonly distanceM: number;
  readonly speedMps: number;
  readonly specificEnergy: number;
  readonly angularMomentum: number;
  readonly periodSec: number | null;
}

export function measuredPeriodFromSamples(samples: readonly GravityProbeRow[]): number | null {
  if (samples.length < 5) return null;
  const distances = samples.map((s) => s.distanceM);
  const meanDist = distances.reduce((a, b) => a + b, 0) / distances.length;
  if (!(meanDist > 0)) return null;
  const spread = (Math.max(...distances) - Math.min(...distances)) / meanDist;
  if (spread < 0.02) return null;
  const minima: number[] = [];
  for (let i = 1; i < samples.length - 1; i += 1) {
    const prev = samples[i - 1];
    const cur = samples[i];
    const next = samples[i + 1];
    if (!prev || !cur || !next) continue;
    if (cur.distanceM <= prev.distanceM && cur.distanceM <= next.distanceM) {
      if (minima.length === 0 || cur.timeSec - (minima[minima.length - 1] ?? 0) > 0) {
        minima.push(cur.timeSec);
      }
    }
  }
  if (minima.length < 2) return null;
  const span = (minima[minima.length - 1] ?? 0) - (minima[0] ?? 0);
  const period = span / (minima.length - 1);
  return Number.isFinite(period) && period > 0 ? period : null;
}

export function buildGravityProbeCsv(
  samples: readonly GravityProbeRow[],
  meta: {
    readonly sceneId: string;
    readonly sceneName: string;
    readonly bodyId: string;
    readonly primary: string;
    readonly G: number;
    readonly softeningM: number;
    readonly integrator: string;
    readonly dtSeconds: number;
  },
): string {
  const lines = [
    `# Physia gravity probe scene="${meta.sceneName}" sceneId=${meta.sceneId} body=${meta.bodyId} primary=${meta.primary}`,
    `# G=${meta.G} softening_m=${meta.softeningM} integrator=${meta.integrator} dt_s=${meta.dtSeconds}`,
    't_s,distance_m,speed_mps,specific_energy_j_per_kg,angular_momentum_m2_per_s,kepler_period_s',
  ];
  for (const s of samples) {
    lines.push(
      [
        s.timeSec.toPrecision(12),
        s.distanceM.toPrecision(12),
        s.speedMps.toPrecision(12),
        s.specificEnergy.toPrecision(12),
        s.angularMomentum.toPrecision(12),
        s.periodSec === null ? '' : s.periodSec.toPrecision(12),
      ].join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

export function buildGravityMessage(raw: string): string {
  return raw.trim();
}
