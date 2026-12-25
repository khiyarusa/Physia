import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DATA_CONFIG } from '../../config/data';
import { getQuantity } from '../../data/quantities';
import { useI18n, type TranslationKey } from '../../i18n';
import { useDataStore, type DataSource } from '../../state/data';
import { useSettingsStore } from '../../state/settings';
import { downloadText } from './download';
import { translateDataLabel } from './labels';
import type { RendererHandle } from '../../render/types';

interface InstrumentsProps {
  readonly renderer: RendererHandle | null;
  readonly source: DataSource | null;
}

type InstrumentTab = 'stopwatch' | 'gauge' | 'vector' | 'energy' | 'ruler' | 'protractor';

type Vec3 = readonly [number, number, number];

interface ScenePoint {
  readonly world: Vec3;
  readonly label: string;
}

function fmt(value: number | null | undefined, formatter: (n: number) => string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return formatter(value);
}

export function Instruments({ renderer, source }: InstrumentsProps) {
  const { t, number } = useI18n();
  const reducedMotion = useSettingsStore((state) => state.settings.reducedMotion);
  const simTime = useDataStore((state) => state.simTime);
  const live = useDataStore((state) => state.live);
  const probes = useDataStore((state) => state.probes);
  const targets = useDataStore((state) => state.targets);
  const instrument = useDataStore((state) => state.instrument);
  const instrumentTarget = useDataStore((state) => state.instrumentTarget);
  const setInstrumentTarget = useDataStore((state) => state.setInstrumentTarget);
  const [tab, setTab] = useState<InstrumentTab>('stopwatch');

  // Stopwatch (simulation time)
  const [swRunning, setSwRunning] = useState(false);
  const [swStart, setSwStart] = useState<number | null>(null);
  const [swElapsed, setSwElapsed] = useState(0);
  const [laps, setLaps] = useState<number[]>([]);
  const swTime = swRunning && swStart !== null ? Math.max(0, simTime - swStart) : swElapsed;

  // Gauge
  const [gaugeProbeId, setGaugeProbeId] = useState<string>('');
  const [gaugeAuto, setGaugeAuto] = useState(true);
  const [gaugeMin, setGaugeMin] = useState('-1');
  const [gaugeMax, setGaugeMax] = useState('1');

  // Ruler / protractor
  const [tool, setTool] = useState<'ruler' | 'protractor' | null>(null);
  const [points, setPoints] = useState<ScenePoint[]>([]);
  const [snap, setSnap] = useState(true);
  const [overlayTick, setOverlayTick] = useState(0);
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const pointsRef = useRef(points);
  pointsRef.current = points;

  const bodyTargets = useMemo(
    () => targets.filter((target) => target.kind === 'body' || target.kind === 'orbit-body'),
    [targets],
  );
  const activeTarget = instrumentTarget ?? bodyTargets[0]?.id ?? null;
  useEffect(() => {
    if (tab === 'vector' || tab === 'energy') {
      if (!instrumentTarget && bodyTargets[0]) {
        setInstrumentTarget(bodyTargets[0].id);
      } else if (instrumentTarget) {
        useDataStore.getState().setInstrumentTarget(instrumentTarget);
      }
    }
  }, [tab, instrumentTarget, bodyTargets, setInstrumentTarget]);

  const effectiveGaugeProbeId =
    probes.find((p) => p.id === gaugeProbeId)?.id ?? probes[0]?.id ?? '';
  const gaugeProbe = probes.find((p) => p.id === effectiveGaugeProbeId) ?? null;
  const gaugeDef = gaugeProbe ? getQuantity(gaugeProbe.quantity) : null;
  const gaugeValue = gaugeProbe ? (live[gaugeProbe.id] ?? null) : null;
  const gaugeBounds = useMemo(() => {
    if (!gaugeAuto) {
      const min = Number(gaugeMin);
      const max = Number(gaugeMax);
      return Number.isFinite(min) && Number.isFinite(max) && max > min
        ? { min, max }
        : { min: 0, max: 1 };
    }
    const v = gaugeValue ?? 0;
    const hint = gaugeDef?.rangeHint ?? [0, 1];
    if (v >= hint[0] && v <= hint[1] && hint[1] > hint[0]) {
      return { min: hint[0], max: hint[1] };
    }
    const span = Math.max(Math.abs(v) * 1.25, 1e-9);
    return v < 0 ? { min: -span, max: 0 } : { min: 0, max: span };
  }, [gaugeAuto, gaugeMin, gaugeMax, gaugeValue, gaugeDef]);

  const rulerSlice = useMemo(() => (tool === 'ruler' ? points.slice(0, 2) : []), [tool, points]);
  const protractorSlice = useMemo(
    () => (tool === 'protractor' ? points.slice(0, 3) : []),
    [tool, points],
  );
  const rulerResult = useMemo(() => {
    if (rulerSlice.length < 2) return null;
    const a = rulerSlice[0]!.world;
    const b = rulerSlice[1]!.world;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    return { dx, dy, dz, distance: Math.hypot(dx, dy, dz) };
  }, [rulerSlice]);
  const protractorResult = useMemo(() => {
    if (protractorSlice.length < 3) return null;
    const a = protractorSlice[0]!.world;
    const b = protractorSlice[1]!.world;
    const c = protractorSlice[2]!.world;
    const u: Vec3 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const v: Vec3 = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
    const lu = Math.hypot(u[0], u[1], u[2]);
    const lv = Math.hypot(v[0], v[1], v[2]);
    if (lu < 1e-9 || lv < 1e-9) return null;
    const cos = Math.min(1, Math.max(-1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv)));
    return { angleDeg: (Math.acos(cos) * 180) / Math.PI };
  }, [protractorSlice]);

  const addScenePoint = useCallback(
    async (clientX: number, clientY: number) => {
      if (!renderer) return;
      const ray = renderer.screenToRay(clientX, clientY);
      if (!ray) return;
      let world: Vec3 | null = null;
      let label = '';
      if (source?.pick) {
        const hit = await source.pick(ray.origin, ray.direction, 500);
        if (hit) {
          world = hit.point;
          label = hit.entityId;
        }
      }
      if (!world && Math.abs(ray.direction[1]) > 1e-6) {
        const tHit = -ray.origin[1] / ray.direction[1];
        if (tHit > 0 && Number.isFinite(tHit)) {
          const raw: Vec3 = [
            ray.origin[0] + ray.direction[0] * tHit,
            0,
            ray.origin[2] + ray.direction[2] * tHit,
          ];
          const snapTo = DATA_CONFIG.instruments.snapM;
          world = snap
            ? [Math.round(raw[0] / snapTo) * snapTo, 0, Math.round(raw[2] / snapTo) * snapTo]
            : raw;
        }
      }
      if (!world) return;
      const max = toolRef.current === 'protractor' ? 3 : 2;
      const current = pointsRef.current;
      const next = current.length >= max ? [{ world, label }] : [...current, { world, label }];
      setPoints(next);
    },
    [renderer, source, snap],
  );

  useEffect(() => {
    if (!tool || !renderer) return;
    const canvas = renderer.getCanvas();
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      if (event.target !== canvas) return;
      event.preventDefault();
      event.stopPropagation();
      void addScenePoint(event.clientX, event.clientY);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [tool, renderer, addScenePoint]);

  useEffect(() => {
    if (!tool || reducedMotion) return;
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      if (now - last > 80) {
        last = now;
        setOverlayTick((v) => v + 1);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [tool, reducedMotion]);

  const switchTool = (next: 'ruler' | 'protractor') => {
    setTool((prev) => (prev === next ? null : next));
    setPoints([]);
  };

  const overlay = useMemo(() => {
    if (!tool || !renderer) return null;
    const activePoints = tool === 'protractor' ? protractorSlice : rulerSlice;
    const projected = activePoints.map((point) => {
      void overlayTick;
      const screen = renderer.projectToScreen(point.world);
      if (!screen) return null;
      const rect = renderer.getCanvas().getBoundingClientRect();
      return { x: screen.x + rect.left, y: screen.y + rect.top, label: point.label };
    });
    return { projected, activePoints };
  }, [tool, renderer, overlayTick, rulerSlice, protractorSlice]);

  const lapCsv = () =>
    downloadText(
      ['lap,time_s', ...laps.map((lap, i) => `${i + 1},${lap.toFixed(6)}`)].join('\n') + '\n',
      'physia-stopwatch-laps.csv',
      'text/csv',
    );

  const gaugeAngle = (() => {
    if (gaugeValue === null || !Number.isFinite(gaugeValue)) return -90;
    const frac = Math.min(
      1,
      Math.max(0, (gaugeValue - gaugeBounds.min) / (gaugeBounds.max - gaugeBounds.min)),
    );
    return -180 + frac * 180;
  })();

  const vec = (key: string): number | null => instrument[key] ?? null;
  const momentum =
    vec('body.px') !== null && vec('body.py') !== null && vec('body.pz') !== null
      ? Math.hypot(vec('body.px')!, vec('body.py')!, vec('body.pz')!)
      : null;
  const energyValues = [vec('body.ke'), vec('body.pe'), vec('body.total_energy')];
  const energyScale = Math.max(1e-12, ...energyValues.map((v) => Math.abs(v ?? 0)));

  return (
    <div className="data-instruments" data-testid="data-instruments">
      <div className="data-subtabs" role="tablist">
        {(
          [
            ['stopwatch', 'data.instruments.stopwatch'],
            ['gauge', 'data.instruments.gauge'],
            ['vector', 'data.instruments.vector'],
            ['energy', 'data.instruments.energy'],
            ['ruler', 'data.instruments.ruler'],
            ['protractor', 'data.instruments.protractor'],
          ] as readonly [InstrumentTab, TranslationKey][]
        ).map(([id, key]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`data-subtab${tab === id ? ' data-subtab--active' : ''}`}
            onClick={() => setTab(id)}
            data-testid={`instrument-tab-${id}`}
          >
            {t(key)}
          </button>
        ))}
      </div>

      {tab === 'stopwatch' ? (
        <div className="data-instrument" data-testid="instrument-stopwatch">
          <div className="data-stopwatch__time num" data-testid="stopwatch-time">
            {number(swTime, { maximumFractionDigits: 3 })} s
          </div>
          <p className="data-hint">{t('data.instruments.simTime')}</p>
          <div className="data-toolbar">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => {
                if (swRunning) {
                  setSwElapsed(swTime);
                  setSwRunning(false);
                } else {
                  setSwStart(simTime - swElapsed);
                  setSwRunning(true);
                }
              }}
              data-testid="stopwatch-start"
            >
              {swRunning ? t('data.instruments.stop') : t('data.instruments.start')}
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => setLaps((prev) => [...prev, swTime])}
              disabled={!swRunning}
              data-testid="stopwatch-lap"
            >
              {t('data.instruments.lap')}
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => {
                setSwRunning(false);
                setSwStart(null);
                setSwElapsed(0);
                setLaps([]);
              }}
              data-testid="stopwatch-reset"
            >
              {t('data.instruments.reset')}
            </button>
          </div>
          {laps.length > 0 ? (
            <div>
              <h4>{t('data.instruments.laps')}</h4>
              <ol className="data-laps num" data-testid="stopwatch-laps">
                {laps.map((lap, i) => (
                  <li key={i}>
                    {t('data.instruments.lapRow', {
                      index: number(i + 1),
                      time: number(lap, { maximumFractionDigits: 3 }),
                    })}
                  </li>
                ))}
              </ol>
              <button type="button" className="data-link-btn" onClick={lapCsv}>
                {t('data.instruments.exportLaps')}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === 'gauge' ? (
        <div className="data-instrument" data-testid="instrument-gauge">
          {probes.length === 0 ? (
            <p className="data-hint">{t('data.probe.none')}</p>
          ) : (
            <>
              <label className="data-field data-field--inline">
                <span>{t('data.instruments.gaugeSeries')}</span>
                <select
                  value={effectiveGaugeProbeId}
                  onChange={(event) => setGaugeProbeId(event.target.value)}
                  data-testid="gauge-series"
                >
                  {probes.map((probe) => (
                    <option key={probe.id} value={probe.id}>
                      {translateDataLabel(
                        probe.label ?? getQuantity(probe.quantity)?.labelKey ?? probe.quantity,
                        t,
                      )}
                    </option>
                  ))}
                </select>
              </label>
              <svg
                viewBox="0 0 200 116"
                className="data-gauge"
                role="img"
                aria-label={`${gaugeValue ?? '—'} ${gaugeDef?.unit ?? ''}`}
              >
                <path
                  d="M 20 100 A 80 80 0 0 1 180 100"
                  fill="none"
                  stroke="var(--color-border)"
                  strokeWidth="12"
                />
                <path
                  d="M 20 100 A 80 80 0 0 1 180 100"
                  fill="none"
                  stroke="var(--color-accent)"
                  strokeWidth="12"
                  strokeDasharray={`${((gaugeAngle + 180) / 180) * 251.3} 251.3`}
                />
                <g transform={`rotate(${gaugeAngle + 90} 100 100)`}>
                  <line
                    x1="100"
                    y1="100"
                    x2="100"
                    y2="32"
                    stroke="var(--color-text)"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </g>
                <circle cx="100" cy="100" r="5" fill="var(--color-text)" />
                <text x="100" y="96" textAnchor="middle" className="data-gauge__value">
                  {fmt(gaugeValue, (n) => number(n, { maximumFractionDigits: 3 }))}
                </text>
                <text x="100" y="112" textAnchor="middle" className="data-gauge__unit">
                  {gaugeDef?.unit ?? ''}
                </text>
              </svg>
              <div className="data-toolbar">
                <label className="data-check">
                  <input
                    type="checkbox"
                    checked={gaugeAuto}
                    onChange={(event) => setGaugeAuto(event.target.checked)}
                  />
                  {t('data.instruments.autoRange')}
                </label>
                <label className="data-field data-field--inline">
                  <span>{t('data.instruments.min')}</span>
                  <input
                    type="number"
                    value={gaugeMin}
                    disabled={gaugeAuto}
                    onChange={(event) => setGaugeMin(event.target.value)}
                    style={{ width: '5rem' }}
                  />
                </label>
                <label className="data-field data-field--inline">
                  <span>{t('data.instruments.max')}</span>
                  <input
                    type="number"
                    value={gaugeMax}
                    disabled={gaugeAuto}
                    onChange={(event) => setGaugeMax(event.target.value)}
                    style={{ width: '5rem' }}
                  />
                </label>
              </div>
            </>
          )}
        </div>
      ) : null}

      {tab === 'vector' || tab === 'energy' ? (
        <div className="data-instrument" data-testid={`instrument-${tab}`}>
          <label className="data-field data-field--inline">
            <span>
              {t(
                tab === 'vector'
                  ? 'data.instruments.vectorTarget'
                  : 'data.instruments.energyTarget',
              )}
            </span>
            <select
              value={activeTarget ?? ''}
              onChange={(event) => setInstrumentTarget(event.target.value || null)}
              data-testid="instrument-target"
            >
              {bodyTargets.length === 0 ? <option value="">—</option> : null}
              {bodyTargets.map((target) => (
                <option key={target.id} value={target.id}>
                  {target.label}
                </option>
              ))}
            </select>
          </label>
          {tab === 'vector' ? (
            <div className="data-instrument__grid">
              <div className="data-metric">
                <span>vx</span>
                <strong className="num">
                  {fmt(vec('body.vx'), (n) => number(n, { maximumFractionDigits: 3 }))} m/s
                </strong>
              </div>
              <div className="data-metric">
                <span>vy</span>
                <strong className="num">
                  {fmt(vec('body.vy'), (n) => number(n, { maximumFractionDigits: 3 }))} m/s
                </strong>
              </div>
              <div className="data-metric">
                <span>vz</span>
                <strong className="num">
                  {fmt(vec('body.vz'), (n) => number(n, { maximumFractionDigits: 3 }))} m/s
                </strong>
              </div>
              <div className="data-metric">
                <span>|v|</span>
                <strong className="num">
                  {fmt(vec('body.speed'), (n) => number(n, { maximumFractionDigits: 3 }))} m/s
                </strong>
              </div>
              <div className="data-metric">
                <span>|F|</span>
                <strong className="num">
                  {fmt(vec('body.force_mag'), (n) => number(n, { maximumFractionDigits: 3 }))} N
                </strong>
              </div>
              <div className="data-metric">
                <span>|a|</span>
                <strong className="num">
                  {fmt(vec('body.accel'), (n) => number(n, { maximumFractionDigits: 3 }))} m/s²
                </strong>
              </div>
              <div className="data-metric">
                <span>θ(v)</span>
                <strong className="num">
                  {vec('body.vy') !== null && vec('body.vx') !== null
                    ? `${number((Math.atan2(vec('body.vy')!, vec('body.vx')!) * 180) / Math.PI, { maximumFractionDigits: 1 })}°`
                    : '—'}
                </strong>
              </div>
              <svg viewBox="-60 -60 120 120" className="data-vector-mini" aria-hidden="true">
                <circle cx="0" cy="0" r="52" fill="none" stroke="var(--color-border)" />
                <line
                  x1="0"
                  y1="0"
                  x2={(vec('body.vx') ?? 0) * 6}
                  y2={-(vec('body.vy') ?? 0) * 6}
                  stroke="var(--vector-velocity)"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <circle cx="0" cy="0" r="3" fill="var(--color-text)" />
              </svg>
            </div>
          ) : (
            <div className="data-instrument__grid">
              {(
                [
                  ['data.instruments.ke', 'body.ke', 'J'],
                  ['data.instruments.pe', 'body.pe', 'J'],
                  ['data.instruments.total', 'body.total_energy', 'J'],
                ] as readonly [TranslationKey, string, string][]
              ).map(([labelKey, q, unit]) => {
                const value = vec(q);
                const pct = Math.max(0, Math.min(100, ((value ?? 0) / energyScale) * 100));
                return (
                  <div key={q} className="data-bar-row">
                    <span>{t(labelKey)}</span>
                    <div className="data-bar">
                      <div className="data-bar__fill" style={{ width: `${pct}%` }} />
                    </div>
                    <strong className="num">
                      {fmt(value, (n) => number(n, { maximumFractionDigits: 3 }))} {unit}
                    </strong>
                  </div>
                );
              })}
              <div className="data-metric">
                <span>{t('data.instruments.momentum')}</span>
                <strong className="num">
                  {fmt(momentum, (n) => number(n, { maximumFractionDigits: 3 }))} kg·m/s
                </strong>
              </div>
              <p className="data-hint">{t('data.instruments.energyNote')}</p>
            </div>
          )}
        </div>
      ) : null}

      {tab === 'ruler' || tab === 'protractor' ? (
        <div className="data-instrument" data-testid={`instrument-${tab}`}>
          <div className="data-toolbar">
            <button
              type="button"
              className={`btn ${tool === tab ? 'btn--primary' : 'btn--secondary'}`}
              onClick={() => switchTool(tab)}
              data-testid={`tool-${tab}`}
            >
              {t(tab === 'ruler' ? 'data.instruments.ruler' : 'data.instruments.protractor')}
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => setPoints([])}
              data-testid="instrument-clear-points"
            >
              {t('data.instruments.rulerReset')}
            </button>
            <label className="data-check">
              <input
                type="checkbox"
                checked={snap}
                onChange={(event) => setSnap(event.target.checked)}
              />
              {t('data.instruments.snap')}
            </label>
          </div>
          {!renderer ? <p className="data-hint">{t('data.instruments.noRenderer')}</p> : null}
          {tool ? (
            <p className="data-hint" data-testid="instrument-pick-hint">
              {t('data.instruments.pick', {
                n: Math.min(points.length + 1, tab === 'protractor' ? 3 : 2),
                total: tab === 'protractor' ? 3 : 2,
              })}
            </p>
          ) : (
            <p className="data-hint">
              {t(
                tab === 'ruler' ? 'data.instruments.rulerHint' : 'data.instruments.protractorHint',
              )}
            </p>
          )}
          {tab === 'ruler' && rulerResult ? (
            <div className="data-instrument__grid" data-testid="ruler-result">
              <div className="data-metric">
                <span>{t('data.instruments.distance')}</span>
                <strong className="num">
                  {number(rulerResult.distance, { maximumFractionDigits: 4 })} m
                </strong>
              </div>
              <div className="data-metric">
                <span>Δx</span>
                <strong className="num">
                  {number(rulerResult.dx, { maximumFractionDigits: 4 })} m
                </strong>
              </div>
              <div className="data-metric">
                <span>Δy</span>
                <strong className="num">
                  {number(rulerResult.dy, { maximumFractionDigits: 4 })} m
                </strong>
              </div>
              <div className="data-metric">
                <span>Δz</span>
                <strong className="num">
                  {number(rulerResult.dz, { maximumFractionDigits: 4 })} m
                </strong>
              </div>
            </div>
          ) : null}
          {tab === 'protractor' && protractorResult ? (
            <div className="data-instrument__grid" data-testid="protractor-result">
              <div className="data-metric">
                <span>{t('data.instruments.angle')}</span>
                <strong className="num">
                  {number(protractorResult.angleDeg, { maximumFractionDigits: 2 })}°
                </strong>
              </div>
              <div className="data-metric">
                <span>rad</span>
                <strong className="num">
                  {number((protractorResult.angleDeg * Math.PI) / 180, {
                    maximumFractionDigits: 4,
                  })}
                </strong>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {overlay && tool ? (
        <svg className="data-scene-overlay" aria-hidden="true" data-testid="instrument-overlay">
          {overlay.projected.map((point, index) =>
            point ? (
              <g key={index}>
                <circle
                  cx={point.x}
                  cy={point.y}
                  r="5"
                  fill="var(--color-accent)"
                  stroke="var(--color-surface)"
                  strokeWidth="1.5"
                />
                <text x={point.x + 8} y={point.y - 8} className="data-scene-overlay__label">
                  {point.label || number(index + 1)}
                </text>
              </g>
            ) : null,
          )}
          {overlay.projected.length >= 2 && overlay.projected[0] && overlay.projected[1] ? (
            <line
              x1={overlay.projected[0].x}
              y1={overlay.projected[0].y}
              x2={overlay.projected[1].x}
              y2={overlay.projected[1].y}
              stroke="var(--color-accent)"
              strokeWidth="2"
            />
          ) : null}
          {tool === 'protractor' &&
          overlay.projected.length >= 3 &&
          overlay.projected[0] &&
          overlay.projected[1] &&
          overlay.projected[2] ? (
            <line
              x1={overlay.projected[1].x}
              y1={overlay.projected[1].y}
              x2={overlay.projected[2].x}
              y2={overlay.projected[2].y}
              stroke="var(--color-accent)"
              strokeWidth="2"
            />
          ) : null}
        </svg>
      ) : null}
    </div>
  );
}
