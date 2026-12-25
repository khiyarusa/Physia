import { ELECTRICITY_CONFIG } from '../../config/electricity';
import { Button } from '../../design/components';
import { fieldExtent } from './helpers';
import type { QualityTier } from '../../config/quality';
import type { I18nApi, TranslationKey } from '../../i18n';
import type { SimCommand } from '../../sim/commands';
import type { ElectricityDiagnostics } from '../../sim/electricity/solver';
import type { SceneDocument } from '../../sim/ir';
import type { ReactElement } from 'react';

export interface HistorySample {
  readonly t: number;
  readonly v: number;
  readonly i: number;
}

export interface PanelProps {
  readonly doc: SceneDocument;
  readonly diag: ElectricityDiagnostics | null;
  readonly t: I18nApi['t'];
  readonly number: I18nApi['number'];
  readonly language: 'fa' | 'en';
  readonly advanced: boolean;
  readonly applyCmd: (cmd: SimCommand) => void;
  readonly selectedId: string | null;
  readonly setSelectedId: (id: string | null) => void;
  readonly history: readonly HistorySample[];
  readonly tier: QualityTier;
  readonly colorBlindSafe: boolean;
  readonly wireFrom: string | null;
  readonly onTerminalClick: (terminalId: string) => void;
}

export function fmt(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const a = Math.abs(value);
  if (a !== 0 && (a >= 1e5 || a < 1e-3)) return `${value.toExponential(2)}`;
  return value.toFixed(digits);
}

export function fmtCurrent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const a = Math.abs(value);
  if (a >= 1) return `${value.toFixed(2)} A`;
  if (a >= 1e-3) return `${(value * 1e3).toFixed(2)} mA`;
  if (a >= 1e-6) return `${(value * 1e6).toFixed(1)} µA`;
  return `${value.toExponential(1)} A`;
}

export function fmtVoltage(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const a = Math.abs(value);
  if (a >= 1) return `${value.toFixed(2)} V`;
  if (a >= 1e-3) return `${(value * 1e3).toFixed(2)} mV`;
  return `${value.toExponential(1)} V`;
}

export function fmtResistance(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (Math.abs(value) >= 1e6) return `${(value / 1e6).toFixed(2)} MΩ`;
  if (Math.abs(value) >= 1e3) return `${(value / 1e3).toFixed(2)} kΩ`;
  return `${value.toFixed(2)} Ω`;
}

function fmtCap(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (Math.abs(value) >= 1) return `${value.toFixed(2)} F`;
  if (Math.abs(value) >= 1e-3) return `${(value * 1e3).toFixed(2)} mF`;
  if (Math.abs(value) >= 1e-6) return `${(value * 1e6).toFixed(1)} µF`;
  return `${(value * 1e9).toFixed(1)} nF`;
}

function fmtInd(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (Math.abs(value) >= 1) return `${value.toFixed(2)} H`;
  if (Math.abs(value) >= 1e-3) return `${(value * 1e3).toFixed(2)} mH`;
  return `${(value * 1e6).toFixed(1)} µH`;
}

function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return `${(v * 100).toFixed(2)}%`;
}

export function paramValueText(key: string, value: number): string {
  if (key === 'resistance') return fmtResistance(value);
  if (key === 'capacitance') return fmtCap(value);
  if (key === 'inductance') return fmtInd(value);
  if (
    key === 'voltage' ||
    key === 'forwardVoltage' ||
    key === 'ratedVoltage' ||
    key === 'initialVoltage' ||
    key === 'amplitude'
  ) {
    return fmtVoltage(value);
  }
  if (key === 'internalResistance' || key === 'armatureResistance') return fmtResistance(value);
  if (key === 'frequency') return `${value.toFixed(1)} Hz`;
  if (key === 'phase') return `${value.toFixed(2)} rad`;
  if (key === 'ratingCurrent') return fmtCurrent(value);
  return fmt(value, 3);
}

export function paramRange(
  key: string,
  fallback = 0.1,
): { min: number; max: number; step: number } {
  const r = ELECTRICITY_CONFIG.componentRanges as Record<string, readonly [number, number]>;
  const range = r[key] ?? [0, Math.max(10, fallback * 10)];
  const span = range[1] - range[0];
  return { min: range[0], max: range[1], step: Math.max(span / 200, 1e-9) };
}

interface SliderRowProps {
  readonly id: string;
  readonly testId: string;
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly display: string;
  readonly onChange: (value: number) => void;
}

export function SliderRow(props: SliderRowProps) {
  return (
    <div className="fluid-stack">
      <label className="field-label" htmlFor={props.id}>
        {props.label}: {props.display}
      </label>
      <input
        id={props.id}
        type="range"
        className="fluid-slider"
        min={props.min}
        max={props.max}
        step={props.step}
        value={Number.isFinite(props.value) ? props.value : props.min}
        data-testid={props.testId}
        onChange={(event) => props.onChange(Number(event.target.value))}
      />
    </div>
  );
}

export interface GraphSeries {
  readonly points: readonly (readonly [number, number])[];
  readonly color: string;
  readonly label: string;
}

export function MiniGraph(props: {
  readonly series: readonly GraphSeries[];
  readonly xLabel: string;
  readonly yLabel: string;
  readonly testId: string;
}) {
  const all = props.series.flatMap((s) => s.points);
  const xMin = Math.min(...all.map((p) => p[0]), 0);
  const xMax = Math.max(...all.map((p) => p[0]), 1e-6);
  let yMin = Math.min(...all.map((p) => p[1]), 0);
  let yMax = Math.max(...all.map((p) => p[1]), 1e-9);
  if (Math.abs(yMax - yMin) < 1e-12) {
    yMax += 1;
    yMin -= 1;
  }
  const W = 228;
  const H = 84;
  const padL = 8;
  const padR = 4;
  const padT = 6;
  const padB = 18;
  const sx = (x: number) => padL + ((x - xMin) / (xMax - xMin || 1)) * (W - padL - padR);
  const sy = (y: number) => padT + (1 - (y - yMin) / (yMax - yMin || 1)) * (H - padT - padB);
  return (
    <svg
      className="fluid-graph"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`${props.yLabel} vs ${props.xLabel}`}
      data-testid={props.testId}
    >
      <line x1={padL} y1={sy(yMin)} x2={W - padR} y2={sy(yMin)} className="fluid-axis" />
      <line x1={padL} y1={padT} x2={padL} y2={sy(yMin)} className="fluid-axis" />
      {props.series.map((s, idx) =>
        s.points.length > 1 ? (
          <polyline
            key={idx}
            points={s.points.map((p) => `${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(' ')}
            fill="none"
            stroke={s.color}
            strokeWidth={1.8}
          />
        ) : null,
      )}
      <text
        x={W - padR}
        y={H - 4}
        textAnchor="end"
        className="fluid-graph-label"
        style={{ direction: 'ltr' }}
      >
        {props.xLabel}
      </text>
      <text x={padL + 2} y={H - 4} className="fluid-graph-label" style={{ direction: 'ltr' }}>
        {props.yLabel}
      </text>
      <g>
        {props.series.map((s, idx) => (
          <text
            key={idx}
            x={padL + 4 + idx * 70}
            y={10}
            className="fluid-graph-label"
            fill={s.color}
            style={{ direction: 'ltr' }}
          >
            {s.label}
          </text>
        ))}
      </g>
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Circuit panel
// ---------------------------------------------------------------------------

const PARAM_ORDER: Record<string, readonly string[]> = {
  battery: ['voltage', 'internalResistance'],
  acSource: ['amplitude', 'frequency', 'phase', 'internalResistance'],
  resistor: ['resistance'],
  capacitor: ['capacitance', 'initialVoltage'],
  inductor: ['inductance', 'initialCurrent'],
  switch: ['closed'],
  led: ['forwardVoltage', 'seriesResistance', 'color'],
  lamp: ['ratedVoltage', 'ratedPower'],
  fuse: ['ratingCurrent', 'i2t'],
  motor: ['ke', 'kt', 'armatureResistance', 'inertia', 'loadTorque'],
  generator: ['ke', 'kt', 'armatureResistance', 'inertia', 'loadTorque', 'driveSpeed'],
};

function CircuitPanel(props: PanelProps) {
  const {
    doc,
    diag,
    t,
    number,
    advanced,
    applyCmd,
    selectedId,
    setSelectedId,
    history,
    wireFrom,
    onTerminalClick,
  } = props;
  const circuit = doc.electricity?.circuit;
  const comps = circuit?.components ?? [];
  const wires = circuit?.wires ?? [];
  const snap = diag?.circuit ?? null;
  const selected = comps.find((c) => c.id === selectedId) ?? null;
  const reading = selectedId ? snap?.readings[selectedId] : undefined;
  const rows = comps
    .map((c) => ({ comp: c, reading: snap?.readings[c.id] }))
    .filter((r) => r.reading);

  const terminalHint = selectedId
    ? t('electricity.wire.hint')
    : t('electricity.selected.hint', { id: selectedId ?? '—' });

  return (
    <>
      {snap?.blownFuses && snap.blownFuses.length > 0 ? (
        <section className="grav-card fluid-card elec-alert" data-testid="elec-fuse-alert">
          <p className="grav-card__err" role="alert">
            {t('electricity.fuse.blown')}
          </p>
          {snap.blownFuses.map((id) => (
            <Button
              key={id}
              variant="primary"
              onClick={() => applyCmd({ type: 'circuitResetFuse', componentId: id })}
              data-testid={`elec-fuse-reset-${id}`}
            >
              {t('electricity.fuse.replace')}
            </Button>
          ))}
        </section>
      ) : null}
      <section className="grav-card fluid-card" data-testid="elec-circuit-panel">
        <header className="grav-card__head">
          <h2 className="sim-panel__title">{t('electricity.readouts.title')}</h2>
          <span className="grav-muted num">
            {snap ? `${t('electricity.readouts.reference')}: ${snap.referenceLabel}` : '—'}
          </span>
        </header>
        <table className="fluid-table num" data-testid="elec-circuit-table">
          <thead>
            <tr>
              <th scope="col">{t('electricity.parts.title')}</th>
              <th scope="col">V</th>
              <th scope="col">I</th>
              <th scope="col">P</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ comp, reading: r }) =>
              r ? (
                <tr
                  key={comp.id}
                  className={selectedId === comp.id ? 'elec-row--selected' : undefined}
                  onClick={() => setSelectedId(comp.id)}
                >
                  <th scope="row">
                    <button
                      type="button"
                      className="elec-row-btn"
                      data-testid={`elec-row-${comp.id}`}
                      aria-pressed={selectedId === comp.id}
                      onClick={(event) => {
                        event.stopPropagation();
                        setSelectedId(comp.id);
                      }}
                    >
                      {comp.id}{' '}
                      <span className="grav-muted">
                        ({t(`electricity.part.${comp.kind}` as TranslationKey)})
                      </span>
                    </button>
                  </th>
                  <td>{fmtVoltage(r.voltageV)}</td>
                  <td>{fmtCurrent(r.currentA)}</td>
                  <td>{fmt(r.powerW, 3)} W</td>
                </tr>
              ) : null,
            )}
          </tbody>
        </table>
        {snap?.floating && snap.floating.length > 0 ? (
          <p className="grav-card__err" data-testid="elec-floating-hint">
            {t('electricity.readouts.floating', { ids: snap.floating.join(', ') })}
          </p>
        ) : null}
        <table className="fluid-table num">
          <tbody>
            <tr>
              <th scope="row">{t('electricity.readouts.kcl')}</th>
              <td data-testid="elec-kcl">{`${fmt(snap?.kclResidualA ?? 0, 9)} A`}</td>
            </tr>
            <tr>
              <th scope="row">{t('electricity.readouts.kvl')}</th>
              <td data-testid="elec-kvl">{`${fmt(snap?.kvlResidualV ?? 0, 9)} V`}</td>
            </tr>
            <tr>
              <th scope="row">MNA</th>
              <td data-testid="elec-solve-ms">{`${fmt(snap?.solveMs ?? 0, 3)} ms`}</td>
            </tr>
            <tr>
              <th scope="row">{t('electricity.readouts.unknowns')}</th>
              <td>{number(snap?.unknownCount ?? 0)}</td>
            </tr>
            <tr>
              <th scope="row">{t('electricity.readouts.iterations')}</th>
              <td>{number(snap?.iterations ?? 0)}</td>
            </tr>
            <tr>
              <th scope="row">{t('electricity.readouts.stored')}</th>
              <td>{`${fmt(snap?.storedEnergyJ ?? 0, 5)} J`}</td>
            </tr>
          </tbody>
        </table>
        {snap?.diagnostics && snap.diagnostics.length > 0 ? (
          <p className="field-description num" data-testid="elec-diagnostics">
            {snap.diagnostics.join(' · ')}
          </p>
        ) : null}
      </section>

      {history.length > 1 ? (
        <section className="grav-card fluid-card" data-testid="elec-graph-card">
          <header className="grav-card__head">
            <h2 className="sim-panel__title">
              {selected ? `${selected.id}` : t('electricity.readouts.title')}
            </h2>
          </header>
          <MiniGraph
            testId="elec-graph"
            xLabel={t('electricity.time.clock', { time: 't' })}
            yLabel={selectedId ? `${selectedId} V / I` : ''}
            series={[
              {
                points: history.map((s) => [s.t, s.v] as const),
                color: '#22d3ee',
                label: 'V',
              },
              {
                points: history.map((s) => [s.t, s.i] as const),
                color: '#f59e0b',
                label: 'I',
              },
            ]}
          />
        </section>
      ) : null}

      <section className="grav-card fluid-card" data-testid="elec-selection-card">
        <header className="grav-card__head">
          <h2 className="sim-panel__title">{t('electricity.inspector.title')}</h2>
          <span className="grav-muted num">{selectedId ?? '—'}</span>
        </header>
        {selected ? (
          <>
            <p className="field-description" data-testid="elec-selected-kind">
              {selected.id} · {t(`electricity.part.${selected.kind}` as TranslationKey)}
            </p>
            {reading ? (
              <table className="fluid-table num">
                <tbody>
                  <tr>
                    <th scope="row">V</th>
                    <td data-testid="elec-selected-v">{fmtVoltage(reading.voltageV)}</td>
                  </tr>
                  <tr>
                    <th scope="row">I</th>
                    <td data-testid="elec-selected-i">{fmtCurrent(reading.currentA)}</td>
                  </tr>
                  <tr>
                    <th scope="row">P</th>
                    <td>{`${fmt(reading.powerW, 4)} W`}</td>
                  </tr>
                  <tr>
                    <th scope="row">{t('electricity.readouts.stored')}</th>
                    <td>{`${fmt(reading.storedEnergyJ, 5)} J`}</td>
                  </tr>
                  {reading.forwardVoltage !== undefined ? (
                    <tr>
                      <th scope="row">Vf</th>
                      <td>{fmtVoltage(reading.forwardVoltage)}</td>
                    </tr>
                  ) : null}
                  {reading.brightness !== undefined ? (
                    <tr>
                      <th scope="row">{t('electricity.readouts.brightness')}</th>
                      <td>{fmt(reading.brightness, 3)}</td>
                    </tr>
                  ) : null}
                  {reading.i2t !== undefined ? (
                    <tr>
                      <th scope="row">∫I²dt</th>
                      <td>{`${fmt(reading.i2t, 4)} A²·s`}</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            ) : null}
            {selected.kind === 'switch' ? (
              <div className="grav-card__actions">
                <button
                  type="button"
                  className="grav-chip-btn"
                  data-testid="elec-switch-toggle"
                  onClick={() =>
                    applyCmd({
                      type: 'circuitSwitch',
                      componentId: selected.id,
                      closed: (selected.params.closed ?? 0) < 0.5,
                    })
                  }
                >
                  {(selected.params.closed ?? 0) > 0.5
                    ? t('electricity.part.switchOpen')
                    : t('electricity.part.switchClosed')}
                </button>
              </div>
            ) : null}
            {(PARAM_ORDER[selected.kind] ?? Object.keys(selected.params)).map((key) => {
              const value = selected.params[key] ?? 0;
              if (key === 'color') {
                return (
                  <div key={key} className="grav-card__actions">
                    {[0, 1, 2].map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`grav-chip-btn${Math.round(value) === c ? ' grav-chip-btn--active' : ''}`}
                        aria-pressed={Math.round(value) === c}
                        data-testid={`elec-param-color-${c}`}
                        onClick={() =>
                          applyCmd({
                            type: 'circuitParam',
                            componentId: selected.id,
                            key,
                            value: c,
                          })
                        }
                      >
                        {c === 0 ? 'orange' : c === 1 ? 'green' : 'blue'}
                      </button>
                    ))}
                  </div>
                );
              }
              if (key === 'closed') return null;
              const rangeKeyMap: Record<string, string> = {
                voltage: 'batteryVoltage',
                internalResistance: 'batteryInternalResistance',
                amplitude: 'acAmplitude',
                frequency: 'acFrequency',
                phase: 'acPhase',
                resistance: 'resistance',
                capacitance: 'capacitance',
                initialVoltage: 'initialVoltage',
                inductance: 'inductance',
                initialCurrent: 'initialCurrent',
                forwardVoltage: 'ledForwardVoltage',
                seriesResistance: 'ledSeriesResistance',
                ratedVoltage: 'lampRatedVoltage',
                ratedPower: 'lampRatedPower',
                ratingCurrent: 'fuseRatingCurrent',
                i2t: 'fuseI2t',
              };
              const rk = rangeKeyMap[key] ?? 'resistance';
              const range = (
                ELECTRICITY_CONFIG.componentRanges as Record<string, readonly [number, number]>
              )[rk] ?? [0, 10];
              const logScale =
                key === 'resistance' || key === 'capacitance' || key === 'inductance';
              if (logScale) {
                const min = Math.max(range[0], 1e-12);
                const max = range[1];
                const logMin = Math.log10(min);
                const logMax = Math.log10(max);
                const logVal = Math.log10(Math.max(min, value));
                const sliderValue = ((logVal - logMin) / (logMax - logMin)) * 100;
                return (
                  <SliderRow
                    key={key}
                    id={`elec-param-${selected.id}-${key}`}
                    testId={`elec-param-${key}`}
                    label={t(`electricity.param.${key}` as TranslationKey)}
                    value={sliderValue}
                    min={0}
                    max={100}
                    step={0.5}
                    display={paramValueText(key, value)}
                    onChange={(v) => {
                      const next = Math.pow(10, logMin + ((logMax - logMin) * v) / 100);
                      applyCmd({
                        type: 'circuitParam',
                        componentId: selected.id,
                        key,
                        value: next,
                      });
                    }}
                  />
                );
              }
              return (
                <SliderRow
                  key={key}
                  id={`elec-param-${selected.id}-${key}`}
                  testId={`elec-param-${key}`}
                  label={t(`electricity.param.${key}` as TranslationKey)}
                  value={value}
                  min={range[0]}
                  max={range[1]}
                  step={Math.max((range[1] - range[0]) / 200, 1e-6)}
                  display={paramValueText(key, value)}
                  onChange={(v) =>
                    applyCmd({ type: 'circuitParam', componentId: selected.id, key, value: v })
                  }
                />
              );
            })}
          </>
        ) : (
          <p className="field-description">{terminalHint}</p>
        )}
        {advanced ? (
          <div className="wave-toggle-row">
            <label className="wave-check">
              <input
                type="checkbox"
                checked={circuit?.wireResistance === true}
                data-testid="elec-wire-resistance"
                onChange={(e) =>
                  applyCmd({
                    type: 'electricSetting',
                    key: 'wireResistance',
                    value: e.target.checked,
                  })
                }
              />
              <span>{t('electricity.circuit.wireResistance')}</span>
            </label>
          </div>
        ) : null}
      </section>

      {selected ? (
        <section className="grav-card fluid-card" data-testid="elec-terminals-card">
          <header className="grav-card__head">
            <h2 className="sim-panel__title">{t('electricity.parts.title')}</h2>
          </header>
          <p className="field-description">{t('electricity.wire.hint')}</p>
          <div className="grav-card__actions">
            {Object.keys(
              selected.kind === 'ground'
                ? { gnd: 1 }
                : selected.kind === 'battery' || selected.kind === 'acSource'
                  ? { pos: 1, neg: 1 }
                  : { a: 1, b: 1 },
            ).map((term) => {
              const tid = `${selected.id}:${term}`;
              return (
                <button
                  key={term}
                  type="button"
                  className={`grav-chip-btn num${wireFrom === tid ? ' grav-chip-btn--active' : ''}`}
                  aria-pressed={wireFrom === tid}
                  aria-label={t('electricity.wire.terminal', { terminal: tid })}
                  data-testid={`elec-terminal-${selected.id}-${term}`}
                  onClick={() => onTerminalClick(tid)}
                >
                  {tid}
                </button>
              );
            })}
          </div>
          {wires.length > 0 ? (
            <table className="fluid-table num">
              <tbody>
                {wires.map((w) => (
                  <tr key={w.id}>
                    <th scope="row">{w.from}</th>
                    <td>{w.to}</td>
                    <td>
                      {advanced ? (
                        <button
                          type="button"
                          className="sim-chip-btn"
                          data-testid={`elec-remove-wire-${w.id}`}
                          onClick={() => applyCmd({ type: 'circuitRemoveWire', wireId: w.id })}
                        >
                          ×
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </section>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Fields panel
// ---------------------------------------------------------------------------

function FieldsPanel(props: PanelProps) {
  const { doc, diag, t, number, applyCmd } = props;
  const fields = doc.electricity?.fields;
  const sources = fields?.sources ?? [];
  const probeDiag = diag?.fields?.probe ?? null;
  const extent = fieldExtent(sources);
  const firstSource = sources[0];
  const q = firstSource?.params.q ?? ELECTRICITY_CONFIG.fields.defaultChargeC;
  const probeX = fields?.probe?.xM ?? probeDiag?.xM ?? ELECTRICITY_CONFIG.fields.probeDefault.xM;
  const probeY = fields?.probe?.yM ?? probeDiag?.yM ?? ELECTRICITY_CONFIG.fields.probeDefault.yM;
  const testCharge =
    fields?.testChargeC ?? probeDiag?.testChargeC ?? ELECTRICITY_CONFIG.fields.testChargeC;
  return (
    <>
      <section className="grav-card fluid-card" data-testid="elec-fields-panel">
        <header className="grav-card__head">
          <h2 className="sim-panel__title">{t('electricity.fields.title')}</h2>
          <span className="grav-muted num">
            {t('electricity.fields.sources', { count: number(sources.length) })}
          </span>
        </header>
        <table className="fluid-table num" data-testid="elec-probe-table">
          <tbody>
            <tr>
              <th scope="row">|E|</th>
              <td data-testid="elec-probe-e">
                {probeDiag ? `${probeDiag.magnitudeE.toExponential(3)} V/m` : '—'}
              </td>
            </tr>
            <tr>
              <th scope="row">V</th>
              <td data-testid="elec-probe-v">
                {probeDiag ? `${probeDiag.potentialV.toExponential(3)} V` : '—'}
              </td>
            </tr>
            <tr>
              <th scope="row">F = qE</th>
              <td data-testid="elec-probe-force">
                {probeDiag ? `${probeDiag.forceMagnitude.toExponential(3)} N` : '—'}
              </td>
            </tr>
            <tr>
              <th scope="row">{t('electricity.fields.capped')}</th>
              <td data-testid="elec-probe-capped">
                {probeDiag?.capped
                  ? t('electricity.fields.cappedYes')
                  : t('electricity.fields.cappedNo')}
              </td>
            </tr>
            <tr>
              <th scope="row">{t('electricity.fields.capacitance')}</th>
              <td data-testid="elec-plate-cap">
                {sources.find((s) => s.kind === 'plates')
                  ? fmt(
                      ((ELECTRICITY_CONFIG.constants.epsilon0 *
                        (sources.find((s) => s.kind === 'plates')?.params.areaM2 ??
                          ELECTRICITY_CONFIG.fields.defaultPlateAreaM2) *
                        (sources.find((s) => s.kind === 'plates')?.params.dielectric ?? 1)) /
                        Math.max(
                          1e-9,
                          sources.find((s) => s.kind === 'plates')?.params.gapM ??
                            ELECTRICITY_CONFIG.fields.defaultPlateGapM,
                        )) *
                        1e12,
                      2,
                    )
                  : '—'}
                {sources.find((s) => s.kind === 'plates') ? ' pF' : ''}
              </td>
            </tr>
          </tbody>
        </table>
        <SliderRow
          id="elec-probe-x"
          testId="elec-probe-x"
          label={t('electricity.fields.probeX')}
          value={probeX}
          min={-extent}
          max={extent}
          step={extent / 100}
          display={`${number(probeX, { maximumFractionDigits: 3 })} m`}
          onChange={(v) => applyCmd({ type: 'electricSetting', key: 'fieldProbeX', value: v })}
        />
        <SliderRow
          id="elec-probe-y"
          testId="elec-probe-y"
          label={t('electricity.fields.probeY')}
          value={probeY}
          min={-extent}
          max={extent}
          step={extent / 100}
          display={`${number(probeY, { maximumFractionDigits: 3 })} m`}
          onChange={(v) => applyCmd({ type: 'electricSetting', key: 'fieldProbeY', value: v })}
        />
        <SliderRow
          id="elec-test-charge"
          testId="elec-test-charge"
          label={t('electricity.fields.testCharge')}
          value={Math.log10(Math.max(1e-12, testCharge))}
          min={-9}
          max={-3}
          step={0.1}
          display={`${(testCharge * 1e9).toFixed(2)} nC`}
          onChange={(v) =>
            applyCmd({ type: 'electricSetting', key: 'fieldTestCharge', value: Math.pow(10, v) })
          }
        />
        {firstSource && (firstSource.kind === 'pointCharge' || firstSource.kind === 'dipole') ? (
          <SliderRow
            id="elec-charge-q"
            testId="elec-charge-q"
            label={t('electricity.fields.charge')}
            value={q * 1e6}
            min={-5}
            max={5}
            step={0.1}
            display={`${(q * 1e6).toFixed(2)} µC`}
            onChange={(v) =>
              applyCmd({
                type: 'fieldSourceParam',
                sourceId: firstSource.id,
                key: 'q',
                value: v * 1e-6,
              })
            }
          />
        ) : null}
        {firstSource?.kind === 'plates' ? (
          <>
            <SliderRow
              id="elec-plate-v"
              testId="elec-plate-v"
              label={t('electricity.fields.plateVoltage')}
              value={firstSource.params.voltageV ?? 100}
              min={0}
              max={500}
              step={1}
              display={`${fmt(firstSource.params.voltageV ?? 100, 0)} V`}
              onChange={(v) =>
                applyCmd({
                  type: 'fieldSourceParam',
                  sourceId: firstSource.id,
                  key: 'voltageV',
                  value: v,
                })
              }
            />
            <SliderRow
              id="elec-plate-gap"
              testId="elec-plate-gap"
              label={t('electricity.fields.plateGap')}
              value={(firstSource.params.plateHeightM ?? 0.012) * 1000}
              min={2}
              max={20}
              step={0.5}
              display={`${fmt((firstSource.params.plateHeightM ?? 0.012) * 1000, 1)} mm`}
              onChange={(v) =>
                applyCmd({
                  type: 'fieldSourceParam',
                  sourceId: firstSource.id,
                  key: 'plateHeightM',
                  value: v / 1000,
                })
              }
            />
          </>
        ) : null}
        <div className="wave-toggle-row">
          <label className="wave-check">
            <input
              type="checkbox"
              checked={fields?.showLines !== false}
              data-testid="elec-show-lines"
              onChange={(e) =>
                applyCmd({
                  type: 'electricSetting',
                  key: 'fieldShowLines',
                  value: e.target.checked,
                })
              }
            />
            <span>{t('electricity.fields.lines')}</span>
          </label>
          <label className="wave-check">
            <input
              type="checkbox"
              checked={fields?.showEquipotentials === true}
              data-testid="elec-show-equipotentials"
              onChange={(e) =>
                applyCmd({
                  type: 'electricSetting',
                  key: 'fieldShowEquipotentials',
                  value: e.target.checked,
                })
              }
            />
            <span>{t('electricity.fields.equipotentials')}</span>
          </label>
          <label className="wave-check">
            <input
              type="checkbox"
              checked={fields?.showVectors !== false}
              data-testid="elec-show-vectors"
              onChange={(e) =>
                applyCmd({
                  type: 'electricSetting',
                  key: 'fieldShowVectors',
                  value: e.target.checked,
                })
              }
            />
            <span>{t('electricity.fields.vectors')}</span>
          </label>
        </div>
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------
// Magnet panel
// ---------------------------------------------------------------------------

function MagnetPanel(props: PanelProps) {
  const { doc, diag, t, number, applyCmd } = props;
  const magnet = doc.electricity?.magnet;
  const lDoc = magnet?.lorentz;
  const l = diag?.magnet?.lorentz ?? null;
  const hallDoc = magnet?.hall;
  const hall = diag?.magnet?.hall ?? null;
  const bMag = l
    ? Math.hypot(...l.fields.magnetic)
    : lDoc?.magneticField
      ? Math.hypot(...lDoc.magneticField)
      : 0.1;
  const eY = l ? (l.fields.electric[1] ?? 0) : (lDoc?.electricField?.[1] ?? 0);
  return (
    <>
      {l ? (
        <section className="grav-card fluid-card" data-testid="elec-magnet-panel">
          <header className="grav-card__head">
            <h2 className="sim-panel__title">{t('electricity.magnet.title')}</h2>
            <span className="grav-muted num">{l.particle}</span>
          </header>
          <table className="fluid-table num" data-testid="elec-lorentz-table">
            <tbody>
              <tr>
                <th scope="row">{t('electricity.magnet.radiusMeasured')}</th>
                <td data-testid="elec-radius-measured">{`${number(l.radiusMeasuredM, { maximumFractionDigits: 4 })} m`}</td>
              </tr>
              <tr>
                <th scope="row">{t('electricity.magnet.radiusAnalytic')}</th>
                <td data-testid="elec-radius-analytic">{`${number(l.radiusAnalyticM, { maximumFractionDigits: 4 })} m`}</td>
              </tr>
              <tr>
                <th scope="row">{t('electricity.magnet.radiusError')}</th>
                <td data-testid="elec-radius-error">
                  {l.radiusAnalyticM > 0
                    ? fmtPct(Math.abs(l.radiusMeasuredM - l.radiusAnalyticM) / l.radiusAnalyticM)
                    : '—'}
                </td>
              </tr>
              <tr>
                <th scope="row">{t('electricity.magnet.period')}</th>
                <td data-testid="elec-period">{`${l.periodS.toExponential(3)} s`}</td>
              </tr>
              <tr>
                <th scope="row">{t('electricity.magnet.drift')}</th>
                <td data-testid="elec-energy-drift">{fmtPct(l.energyDriftRel)}</td>
              </tr>
              <tr>
                <th scope="row">{t('electricity.magnet.selectorSpeed')}</th>
                <td data-testid="elec-selector-speed">{`${l.selectorPassSpeedMps.toExponential(2)} m/s`}</td>
              </tr>
              <tr>
                <th scope="row">{t('electricity.magnet.pitch')}</th>
                <td data-testid="elec-helix-pitch">{`${number(l.helixPitchM, { maximumFractionDigits: 4 })} m`}</td>
              </tr>
              <tr>
                <th scope="row">{t('electricity.magnet.exbDrift')}</th>
                <td data-testid="elec-exb-drift">
                  {`${Math.hypot(...l.driftVelocity).toExponential(2)} m/s`}
                </td>
              </tr>
              <tr>
                <th scope="row">{t('electricity.magnet.timeWarp')}</th>
                <td data-testid="elec-time-warp">{`×${l.timeWarpFactor.toExponential(2)}`}</td>
              </tr>
              <tr>
                <th scope="row">{t('electricity.magnet.steps')}</th>
                <td data-testid="elec-lorentz-steps">{number(l.steps)}</td>
              </tr>
            </tbody>
          </table>
          <div className="grav-card__actions">
            {(['cyclotron', 'selector', 'helix'] as const).map((preset) => (
              <button
                key={preset}
                type="button"
                className={`grav-chip-btn${(lDoc?.preset ?? '') === preset ? ' grav-chip-btn--active' : ''}`}
                aria-pressed={(lDoc?.preset ?? '') === preset}
                data-testid={`elec-lorentz-preset-${preset}`}
                onClick={() =>
                  applyCmd({ type: 'electricSetting', key: 'lorentzPreset', value: preset })
                }
              >
                {t(`electricity.magnet.preset.${preset}` as TranslationKey)}
              </button>
            ))}
          </div>
          <div className="grav-card__actions">
            {(['proton', 'electron'] as const).map((particle) => (
              <button
                key={particle}
                type="button"
                className={`grav-chip-btn${l.particle === particle ? ' grav-chip-btn--active' : ''}`}
                aria-pressed={l.particle === particle}
                data-testid={`elec-particle-${particle}`}
                onClick={() =>
                  applyCmd({ type: 'electricSetting', key: 'lorentzParticle', value: particle })
                }
              >
                {t(`electricity.magnet.${particle}` as TranslationKey)}
              </button>
            ))}
          </div>
          <SliderRow
            id="elec-lorentz-speed"
            testId="elec-lorentz-speed"
            label={t('electricity.magnet.speedLabel')}
            value={l.speedMps / 1e6}
            min={0.1}
            max={5}
            step={0.05}
            display={`${fmt(l.speedMps / 1e6, 2)} ×10⁶ m/s`}
            onChange={(v) =>
              applyCmd({ type: 'electricSetting', key: 'lorentzSpeed', value: v * 1e6 })
            }
          />
          <SliderRow
            id="elec-lorentz-b"
            testId="elec-lorentz-b"
            label={t('electricity.magnet.bLabel')}
            value={bMag}
            min={0.0005}
            max={0.5}
            step={0.0005}
            display={`${number(bMag, { maximumFractionDigits: 4 })} T`}
            onChange={(v) =>
              applyCmd({ type: 'electricSetting', key: 'lorentzMagneticMag', value: v })
            }
          />
          <SliderRow
            id="elec-lorentz-e"
            testId="elec-lorentz-e"
            label={t('electricity.magnet.eLabel')}
            value={eY}
            min={-20000}
            max={20000}
            step={100}
            display={`${fmt(eY, 0)} V/m`}
            onChange={(v) =>
              applyCmd({ type: 'electricSetting', key: 'lorentzElectricY', value: v })
            }
          />
          {(lDoc?.preset ?? '') === 'helix' ? (
            <SliderRow
              id="elec-lorentz-angle"
              testId="elec-lorentz-angle"
              label={t('electricity.magnet.angle')}
              value={lDoc?.angleDeg ?? 30}
              min={5}
              max={85}
              step={1}
              display={`${number(lDoc?.angleDeg ?? 30, { maximumFractionDigits: 0 })}°`}
              onChange={(v) => applyCmd({ type: 'electricSetting', key: 'lorentzAngle', value: v })}
            />
          ) : null}
        </section>
      ) : null}
      {hallDoc || hall ? (
        <section className="grav-card fluid-card" data-testid="elec-hall-panel">
          <header className="grav-card__head">
            <h2 className="sim-panel__title">{t('electricity.hall.title')}</h2>
          </header>
          {hall ? (
            <table className="fluid-table num">
              <tbody>
                <tr>
                  <th scope="row">V_H</th>
                  <td data-testid="elec-hall-v">{`${fmt(hall.voltageV * 1e6, 3)} µV`}</td>
                </tr>
                <tr>
                  <th scope="row">I</th>
                  <td>{fmtCurrent(hall.currentA)}</td>
                </tr>
                <tr>
                  <th scope="row">B</th>
                  <td>{`${fmt(hall.magneticFieldT, 3)} T`}</td>
                </tr>
              </tbody>
            </table>
          ) : null}
          <SliderRow
            id="elec-hall-current"
            testId="elec-hall-current"
            label={t('electricity.hall.current')}
            value={hallDoc?.currentA ?? 1}
            min={0}
            max={10}
            step={0.1}
            display={fmtCurrent(hallDoc?.currentA ?? 1)}
            onChange={(v) => applyCmd({ type: 'electricSetting', key: 'hallCurrent', value: v })}
          />
          <SliderRow
            id="elec-hall-b"
            testId="elec-hall-b"
            label={t('electricity.magnet.bLabel')}
            value={hallDoc?.magneticFieldT ?? 0.1}
            min={-1}
            max={1}
            step={0.01}
            display={`${fmt(hallDoc?.magneticFieldT ?? 0.1, 2)} T`}
            onChange={(v) => applyCmd({ type: 'electricSetting', key: 'hallB', value: v })}
          />
          <p className="field-description">{t('electricity.hall.note')}</p>
        </section>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Induction panel
// ---------------------------------------------------------------------------

function InductionPanel(props: PanelProps) {
  const { doc, diag, t, number, applyCmd } = props;
  const indDoc = doc.electricity?.induction;
  const ind = diag?.induction ?? null;
  const isCoil = (indDoc?.kind ?? ind?.kind ?? 'coil') === 'coil';
  const coil = ind?.coil ?? null;
  const coilParams = ind?.coilParams ?? null;
  const tr = ind?.transformer ?? null;
  const trIn = ind?.transformerInput ?? null;
  return (
    <>
      <section className="grav-card fluid-card" data-testid="elec-induction-panel">
        <header className="grav-card__head">
          <h2 className="sim-panel__title">{t('electricity.induction.title')}</h2>
          <span className="grav-muted num">{isCoil ? 'coil' : 'transformer'}</span>
        </header>
        {isCoil && coil ? (
          <>
            <table className="fluid-table num" data-testid="elec-induction-table">
              <tbody>
                <tr>
                  <th scope="row">Φ</th>
                  <td data-testid="elec-flux">{`${coil.fluxWb.toExponential(3)} Wb`}</td>
                </tr>
                <tr>
                  <th scope="row">EMF</th>
                  <td data-testid="elec-emf">{fmtVoltage(coil.emfV)}</td>
                </tr>
                <tr>
                  <th scope="row">I</th>
                  <td data-testid="elec-induction-current">{fmtCurrent(coil.currentA)}</td>
                </tr>
                <tr>
                  <th scope="row">F</th>
                  <td data-testid="elec-induction-force">{`${fmt(coil.forceN, 4)} N`}</td>
                </tr>
                <tr>
                  <th scope="row">P</th>
                  <td>{`${fmt(coil.powerW, 4)} W`}</td>
                </tr>
              </tbody>
            </table>
            <SliderRow
              id="elec-ind-speed"
              testId="elec-ind-speed"
              label={t('electricity.induction.speed')}
              value={coilParams?.speedMps ?? 0.35}
              min={0}
              max={2}
              step={0.01}
              display={`${fmt(coilParams?.speedMps ?? 0.35, 2)} m/s`}
              onChange={(v) =>
                applyCmd({ type: 'electricSetting', key: 'inductionSpeed', value: v })
              }
            />
            <SliderRow
              id="elec-ind-turns"
              testId="elec-ind-turns"
              label={t('electricity.induction.turns')}
              value={coilParams?.turns ?? 200}
              min={10}
              max={1000}
              step={10}
              display={number(coilParams?.turns ?? 200)}
              onChange={(v) =>
                applyCmd({ type: 'electricSetting', key: 'inductionTurns', value: v })
              }
            />
            <SliderRow
              id="elec-ind-load"
              testId="elec-ind-load"
              label={t('electricity.induction.load')}
              value={coilParams?.loadOhm ?? 10}
              min={0.5}
              max={100}
              step={0.5}
              display={fmtResistance(coilParams?.loadOhm ?? 10)}
              onChange={(v) =>
                applyCmd({ type: 'electricSetting', key: 'inductionLoad', value: v })
              }
            />
            <div className="wave-toggle-row">
              <label className="wave-check">
                <input
                  type="checkbox"
                  checked={coilParams?.circuitOpen === true}
                  data-testid="elec-ind-open"
                  onChange={(e) =>
                    applyCmd({
                      type: 'electricSetting',
                      key: 'inductionOpen',
                      value: e.target.checked,
                    })
                  }
                />
                <span>{t('electricity.induction.openCoil')}</span>
              </label>
              <button
                type="button"
                className="sim-chip-btn"
                data-testid="elec-ind-reset"
                onClick={() =>
                  applyCmd({ type: 'electricSetting', key: 'inductionReset', value: 1 })
                }
              >
                {t('electricity.induction.reset')}
              </button>
            </div>
            <p className="field-description">{t('electricity.caption.induction')}</p>
          </>
        ) : null}
        {!isCoil && tr && trIn ? (
          <>
            <table className="fluid-table num" data-testid="elec-transformer-table">
              <tbody>
                <tr>
                  <th scope="row">{t('electricity.induction.ratio')}</th>
                  <td data-testid="elec-transformer-ratio">{fmt(tr.ratio, 4)}</td>
                </tr>
                <tr>
                  <th scope="row">{t('electricity.induction.secondaryV')}</th>
                  <td data-testid="elec-transformer-vs">{fmtVoltage(tr.secondaryRmsV)}</td>
                </tr>
                <tr>
                  <th scope="row">{t('electricity.induction.secondaryI')}</th>
                  <td data-testid="elec-transformer-is">{fmtCurrent(tr.secondaryCurrentA)}</td>
                </tr>
                <tr>
                  <th scope="row">{t('electricity.induction.primaryI')}</th>
                  <td data-testid="elec-transformer-ip">{fmtCurrent(tr.primaryCurrentA)}</td>
                </tr>
                <tr>
                  <th scope="row">{t('electricity.readouts.power')}</th>
                  <td>{`${fmt(tr.loadPowerW, 2)} W`}</td>
                </tr>
                <tr>
                  <th scope="row">{t('electricity.machine.efficiency')}</th>
                  <td data-testid="elec-transformer-eff">{fmtPct(tr.efficiency)}</td>
                </tr>
              </tbody>
            </table>
            <SliderRow
              id="elec-tr-prim"
              testId="elec-tr-prim"
              label={t('electricity.induction.primaryTurns')}
              value={trIn.primaryTurns}
              min={100}
              max={2000}
              step={10}
              display={number(trIn.primaryTurns)}
              onChange={(v) =>
                applyCmd({ type: 'electricSetting', key: 'transformerPrimaryTurns', value: v })
              }
            />
            <SliderRow
              id="elec-tr-sec"
              testId="elec-tr-sec"
              label={t('electricity.induction.secondaryTurns')}
              value={trIn.secondaryTurns}
              min={10}
              max={1000}
              step={1}
              display={number(trIn.secondaryTurns)}
              onChange={(v) =>
                applyCmd({ type: 'electricSetting', key: 'transformerSecondaryTurns', value: v })
              }
            />
            <SliderRow
              id="elec-tr-v"
              testId="elec-tr-v"
              label={t('electricity.induction.primaryV')}
              value={trIn.primaryVoltageV}
              min={10}
              max={500}
              step={1}
              display={fmtVoltage(trIn.primaryVoltageV)}
              onChange={(v) =>
                applyCmd({ type: 'electricSetting', key: 'transformerVoltage', value: v })
              }
            />
            <div className="wave-toggle-row">
              <label className="wave-check">
                <input
                  type="checkbox"
                  checked={trIn.lossy}
                  data-testid="elec-tr-lossy"
                  onChange={(e) =>
                    applyCmd({
                      type: 'electricSetting',
                      key: 'transformerLossy',
                      value: e.target.checked,
                    })
                  }
                />
                <span>{t('electricity.induction.lossy')}</span>
              </label>
              <label className="wave-check">
                <input
                  type="checkbox"
                  checked={trIn.sourceType === 'dc'}
                  data-testid="elec-tr-dc"
                  onChange={(e) =>
                    applyCmd({
                      type: 'electricSetting',
                      key: 'transformerSource',
                      value: e.target.checked ? 'dc' : 'ac',
                    })
                  }
                />
                <span>{t('electricity.induction.dc')}</span>
              </label>
            </div>
            {trIn.sourceType === 'dc' ? (
              <p className="grav-card__err" data-testid="elec-tr-dc-hint">
                {t('electricity.induction.dcNote')}
              </p>
            ) : (
              <p className="field-description">{t('electricity.caption.induction')}</p>
            )}
          </>
        ) : null}
      </section>
      {ind?.kind === 'coil' && ind.samples.length > 1 ? (
        <section className="grav-card fluid-card" data-testid="elec-induction-graph-card">
          <MiniGraph
            testId="elec-induction-graph"
            xLabel={t('electricity.time.clock', { time: 't' })}
            yLabel="EMF / I"
            series={[
              {
                points: ind.samples.map((s) => [s.t, s.emfV] as const),
                color: '#f59e0b',
                label: 'EMF',
              },
              {
                points: ind.samples.map((s) => [s.t, s.currentA] as const),
                color: '#22d3ee',
                label: 'I',
              },
            ]}
          />
          <p className="field-description">{t('electricity.induction.graphNote')}</p>
        </section>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------
// Machine panel
// ---------------------------------------------------------------------------

function MachinePanel(props: PanelProps) {
  const { doc, diag, t, number, applyCmd, history } = props;
  const mDoc = doc.electricity?.machine;
  const machine = diag?.machine ?? null;
  const s = machine?.state ?? null;
  const p = machine?.params ?? null;
  const kind = (mDoc?.kind ?? p?.kind ?? 'motor') as 'motor' | 'generator';
  const voltage = mDoc?.voltageV ?? 6;
  return (
    <>
      <section className="grav-card fluid-card" data-testid="elec-machine-panel">
        <header className="grav-card__head">
          <h2 className="sim-panel__title">
            {kind === 'motor'
              ? `${t('electricity.part.motor')} · ${t('electricity.machine.title')}`
              : `${t('electricity.part.generator')} · ${t('electricity.machine.title')}`}
          </h2>
          <span className="grav-muted num">
            {number(s?.omega ?? 0, { maximumFractionDigits: 1 })} rad/s
          </span>
        </header>
        <table className="fluid-table num" data-testid="elec-machine-table">
          <tbody>
            <tr>
              <th scope="row">ω</th>
              <td data-testid="elec-omega">{`${number(s?.omega ?? 0, { maximumFractionDigits: 2 })} rad/s`}</td>
            </tr>
            <tr>
              <th scope="row">rpm</th>
              <td data-testid="elec-rpm">
                {number(((s?.omega ?? 0) * 60) / (2 * Math.PI), { maximumFractionDigits: 1 })}
              </td>
            </tr>
            <tr>
              <th scope="row">I</th>
              <td data-testid="elec-machine-current">{fmtCurrent(s?.currentA ?? 0)}</td>
            </tr>
            <tr>
              <th scope="row">{t('electricity.machine.emf')}</th>
              <td data-testid="elec-back-emf">{fmtVoltage(s?.emfV ?? 0)}</td>
            </tr>
            <tr>
              <th scope="row">{t('electricity.machine.terminalV')}</th>
              <td data-testid="elec-terminal-v">{fmtVoltage(s?.voltageV ?? 0)}</td>
            </tr>
            <tr>
              <th scope="row">τ</th>
              <td data-testid="elec-torque">{`${fmt(s?.torqueNm ?? 0, 4)} N·m`}</td>
            </tr>
            <tr>
              <th scope="row">{t('electricity.machine.efficiency')}</th>
              <td data-testid="elec-machine-efficient">{fmtPct(s?.efficiency ?? 0)}</td>
            </tr>
            <tr>
              <th scope="row">{t('electricity.machine.energyIn')}</th>
              <td data-testid="elec-energy-in">{`${fmt(s?.electricalInJ ?? 0, 4)} J`}</td>
            </tr>
            <tr>
              <th scope="row">{t('electricity.machine.mechOut')}</th>
              <td>{`${fmt(s?.mechanicalOutJ ?? 0, 4)} J`}</td>
            </tr>
            <tr>
              <th scope="row">{t('electricity.machine.heat')}</th>
              <td>{`${fmt(s?.heatJ ?? 0, 4)} J`}</td>
            </tr>
            <tr>
              <th scope="row">{t('electricity.machine.residual')}</th>
              <td data-testid="elec-residual">{fmtPct(s?.residualRel ?? 0)}</td>
            </tr>
          </tbody>
        </table>
        {kind === 'motor' ? (
          <>
            <SliderRow
              id="elec-machine-v"
              testId="elec-machine-v"
              label={t('electricity.machine.voltage')}
              value={voltage}
              min={-24}
              max={24}
              step={0.1}
              display={fmtVoltage(voltage)}
              onChange={(v) =>
                applyCmd({ type: 'electricSetting', key: 'machineVoltage', value: v })
              }
            />
            <SliderRow
              id="elec-machine-load"
              testId="elec-machine-load"
              label={t('electricity.machine.loadTorque')}
              value={mDoc?.loadTorque ?? 0}
              min={0}
              max={0.2}
              step={0.002}
              display={`${fmt(mDoc?.loadTorque ?? 0, 3)} N·m`}
              onChange={(v) =>
                applyCmd({ type: 'electricSetting', key: 'machineLoadTorque', value: v })
              }
            />
          </>
        ) : (
          <>
            <SliderRow
              id="elec-machine-drive"
              testId="elec-machine-drive"
              label={t('electricity.machine.drive')}
              value={mDoc?.driveSpeed ?? 104}
              min={0}
              max={300}
              step={1}
              display={`${number(mDoc?.driveSpeed ?? 104, { maximumFractionDigits: 1 })} rad/s`}
              onChange={(v) =>
                applyCmd({ type: 'electricSetting', key: 'machineDriveSpeed', value: v })
              }
            />
            <SliderRow
              id="elec-machine-rload"
              testId="elec-machine-rload"
              label={t('electricity.machine.loadR')}
              value={mDoc?.loadResistanceOhm ?? 10}
              min={0.5}
              max={100}
              step={0.5}
              display={fmtResistance(mDoc?.loadResistanceOhm ?? 10)}
              onChange={(v) =>
                applyCmd({ type: 'electricSetting', key: 'machineLoadResistance', value: v })
              }
            />
          </>
        )}
        <SliderRow
          id="elec-machine-ra"
          testId="elec-machine-ra"
          label={t('electricity.param.armatureResistance')}
          value={mDoc?.armatureResistance ?? 2}
          min={0.1}
          max={20}
          step={0.1}
          display={fmtResistance(mDoc?.armatureResistance ?? 2)}
          onChange={(v) =>
            applyCmd({ type: 'electricSetting', key: 'machineArmatureResistance', value: v })
          }
        />
        <div className="grav-card__actions">
          <button
            type="button"
            className="sim-chip-btn"
            data-testid="elec-machine-reset"
            onClick={() => applyCmd({ type: 'electricSetting', key: 'machineReset', value: 1 })}
          >
            {t('electricity.induction.reset')}
          </button>
        </div>
      </section>
      {history.length > 1 ? (
        <section className="grav-card fluid-card" data-testid="elec-machine-graph-card">
          <MiniGraph
            testId="elec-machine-graph"
            xLabel={t('electricity.time.clock', { time: 't' })}
            yLabel="ω / I"
            series={[
              { points: history.map((h) => [h.t, h.v] as const), color: '#22d3ee', label: 'ω' },
              { points: history.map((h) => [h.t, h.i] as const), color: '#f59e0b', label: 'I' },
            ]}
          />
        </section>
      ) : null}
    </>
  );
}

export function ModePanel(props: PanelProps): ReactElement {
  const mode = props.doc.electricity?.mode ?? 'circuit';
  if (mode === 'circuit') return <CircuitPanel {...props} />;
  if (mode === 'fields') return <FieldsPanel {...props} />;
  if (mode === 'magnet') return <MagnetPanel {...props} />;
  if (mode === 'induction') return <InductionPanel {...props} />;
  return <MachinePanel {...props} />;
}

export const MODE_NOTES: Record<string, TranslationKey> = {
  circuit: 'electricity.inspector.circuitNote',
  fields: 'electricity.inspector.fieldsNote',
  magnet: 'electricity.inspector.magnetNote',
  induction: 'electricity.inspector.inductionNote',
  machine: 'electricity.inspector.machineNote',
};

export function GlossaryCard(props: {
  readonly t: I18nApi['t'];
  readonly mode: string;
  readonly advanced: boolean;
}) {
  const { t } = props;
  return (
    <section className="grav-card fluid-card" data-testid="elec-inspector-card">
      <header className="grav-card__head">
        <h2 className="sim-panel__title">{t('electricity.inspector.title')}</h2>
        <span className="grav-muted num">{props.mode}</span>
      </header>
      <p className="field-description" data-testid="elec-model-note">
        {t(MODE_NOTES[props.mode] ?? 'electricity.inspector.circuitNote')}
      </p>
      <details className="grav-details" open={props.advanced}>
        <summary>{t('electricity.glossary.title')}</summary>
        <dl className="field-description">
          <dt>{t('electricity.glossary.voltage')}</dt>
          <dd>{t('electricity.glossary.voltageDef')}</dd>
          <dt>{t('electricity.glossary.current')}</dt>
          <dd>{t('electricity.glossary.currentDef')}</dd>
          <dt>{t('electricity.glossary.resistance')}</dt>
          <dd>{t('electricity.glossary.resistanceDef')}</dd>
          <dt>{t('electricity.glossary.emf')}</dt>
          <dd>{t('electricity.glossary.emfDef')}</dd>
          <dt>{t('electricity.glossary.flux')}</dt>
          <dd>{t('electricity.glossary.fluxDef')}</dd>
        </dl>
      </details>
      <details className="grav-details">
        <summary>{t('electricity.inspector.limitsTitle')}</summary>
        <p className="field-description">{t('electricity.note.limits')}</p>
        <p className="field-description">{t('electricity.note.sign')}</p>
      </details>
    </section>
  );
}
