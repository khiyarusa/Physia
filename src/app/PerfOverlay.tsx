import { useEffect, useRef, useState } from 'react';
import { PERF_BUDGETS } from '../config/performance';
import { useI18n } from '../i18n';
import { getActiveRenderer } from '../state/active-lab';
import { useDataStore } from '../state/data';
import { useSettingsStore } from '../state/settings';

interface PerfSample {
  readonly fps: number;
  readonly p95Ms: number;
  readonly drawCalls: number | null;
  readonly triangles: number | null;
  readonly tier: string | null;
  readonly dropped: number;
  readonly session: string;
}

function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.ceil((p / PERF_BUDGETS.meter.percentScale) * sorted.length) - 1,
  );
  return sorted[index] ?? 0;
}

/** Optional performance meter (Settings → Performance meter), localized and throttled. */
export function PerfOverlay() {
  const { t, number } = useI18n();
  const enabled = useSettingsStore((state) => state.settings.showPerfMeter);
  const reducedMotion = useSettingsStore((state) => state.settings.reducedMotion);
  const dropped = useDataStore((state) => state.session?.droppedSamples ?? 0);
  const sessionStatus = useDataStore((state) => state.session?.status ?? 'idle');
  const [sample, setSample] = useState<PerfSample | null>(null);
  const framesRef = useRef<number[]>([]);
  const lastRef = useRef<number | null>(null);
  const lastUpdateRef = useRef(0);

  useEffect(() => {
    if (!enabled) {
      framesRef.current = [];
      lastRef.current = null;
      setSample(null);
      return;
    }
    let raf = 0;
    const frame = (now: number) => {
      if (lastRef.current !== null && now > lastRef.current) {
        const delta = now - lastRef.current;
        framesRef.current.push(delta);
        if (framesRef.current.length > PERF_BUDGETS.meter.frameWindow) framesRef.current.shift();
      }
      lastRef.current = now;
      if (now - lastUpdateRef.current >= PERF_BUDGETS.meter.updateMs) {
        lastUpdateRef.current = now;
        const frames = framesRef.current;
        const p50 = percentile(frames, PERF_BUDGETS.meter.p50);
        const p95 = percentile(frames, PERF_BUDGETS.meter.p95);
        const renderer = getActiveRenderer();
        const stats = renderer?.stats() ?? null;
        setSample({
          fps: p50 > 0 ? Math.round(PERF_BUDGETS.meter.msPerSecond / p50) : 0,
          p95Ms: p95,
          drawCalls: stats?.drawCalls ?? null,
          triangles: stats?.triangles ?? null,
          tier: stats?.tier ?? null,
          dropped,
          session: sessionStatus,
        });
      }
      raf = requestAnimationFrame(frame);
    };
    if (!reducedMotion) {
      raf = requestAnimationFrame(frame);
    } else {
      // Reduced-motion users still get a static, non-animated reading.
      lastUpdateRef.current = 0;
    }
    return () => cancelAnimationFrame(raf);
  }, [enabled, dropped, sessionStatus, reducedMotion]);

  if (!enabled) return null;
  const heap = (() => {
    if (typeof performance === 'undefined') return null;
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    return memory ? memory.usedJSHeapSize / PERF_BUDGETS.meter.bytesPerMb : null;
  })();
  const budget = PERF_BUDGETS.tiers.medium.frameP95Ms;

  return (
    <aside className="perf-overlay glass" data-testid="perf-overlay" aria-live="off">
      <strong className="perf-overlay__title">{t('perf.title')}</strong>
      {sample ? (
        <>
          <span className="num" data-testid="perf-fps">
            {t('perf.fps', {
              fps: number(sample.fps),
              p95: number(sample.p95Ms, { maximumFractionDigits: 1 }),
            })}
            {sample.p95Ms > budget * 2 ? ` (${t('perf.software')})` : ''}
          </span>
          <span className="num">
            {t('perf.render', {
              calls: sample.drawCalls ?? '—',
              tris: sample.triangles ?? '—',
              tier: sample.tier ?? '—',
            })}
          </span>
          <span className="num">
            {t('perf.recorder', {
              status: sample.session,
              dropped: number(sample.dropped),
              heap: heap !== null ? number(heap, { maximumFractionDigits: 0 }) : '—',
            })}
          </span>
        </>
      ) : (
        <span className="num">{t('perf.reduced')}</span>
      )}
    </aside>
  );
}
