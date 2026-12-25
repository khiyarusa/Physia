import { ELECTRICITY_CONFIG, type ElectricityMode } from '../../config/electricity';
import {
  equipotentialContours,
  seedFieldLines,
  traceFieldLine,
  type ContourSegment,
  type FieldLine,
} from '../../sim/electricity/fields';
import type { QualityTier } from '../../config/quality';
import type { ElectricityDiagnostics } from '../../sim/electricity/solver';
import type {
  CircuitComponentIR,
  CircuitWireIR,
  FieldSourceIR,
  SceneDocument,
  Vec3,
  Vec4,
} from '../../sim/ir';

export interface ElectricityExperimentMeta {
  readonly file: string;
  readonly id: string;
}

export const ELECTRICITY_EXPERIMENTS: readonly ElectricityExperimentMeta[] =
  ELECTRICITY_CONFIG.experiments.files.map((file) => ({
    file,
    id: file.replace(/^\d+-/, '').replace(/\.physia\.json$/, ''),
  }));

export function experimentIdOf(doc: SceneDocument): string {
  return doc.meta?.preset?.id ?? doc.id.replace(/^electricity-/, '');
}

export function cloneDoc(doc: SceneDocument): SceneDocument {
  return JSON.parse(JSON.stringify(doc)) as SceneDocument;
}

export function modeOfDoc(doc: SceneDocument): ElectricityMode {
  return doc.electricity?.mode ?? 'circuit';
}

export function buildGuidedScene(): SceneDocument {
  return {
    schemaVersion: 2,
    id: 'electricity-guided-first-light',
    name: 'Guided first light',
    createdAt: '2026-01-01T00:00:00.000Z',
    modifiedAt: '2026-01-01T00:00:00.000Z',
    lab: 'electricity',
    environment: {
      gravity: [0, -9.81, 0],
      airDensity: 1.225,
      dtHz: 120,
      integrator: 'semi-implicit-euler',
      seed: 801,
      timeScaleDefault: 1,
    },
    electricity: {
      mode: 'circuit',
      circuit: {
        components: [
          {
            id: 'battery',
            kind: 'battery',
            params: { voltage: 9, internalResistance: 0.5 },
            position: [0.75, 1.35, 0],
            rotationY: 0,
          },
          {
            id: 'sw',
            kind: 'switch',
            params: { closed: 0 },
            position: [1.9, 1.35, 0],
            rotationY: 0,
          },
          {
            id: 'resistor',
            kind: 'resistor',
            params: { resistance: 220 },
            position: [2.95, 1.35, 0],
            rotationY: 0,
          },
          {
            id: 'led',
            kind: 'led',
            params: { forwardVoltage: 2, seriesResistance: 5, color: 0 },
            position: [3.75, 1.35, 0],
            rotationY: 0,
          },
        ],
        wires: [
          { id: 'w1', from: 'battery:pos', to: 'sw:a', waypoints: [] },
          { id: 'w2', from: 'sw:b', to: 'resistor:a', waypoints: [] },
          { id: 'w3', from: 'resistor:b', to: 'led:a', waypoints: [] },
          { id: 'w4', from: 'led:b', to: 'battery:neg', waypoints: [] },
        ],
      },
      notes: {
        en: 'Guided first circuit: close the switch, play, measure LED current and verify KVL/Ohm with the piecewise LED model.',
        fa: 'نخستین مدار راهنما: کلید را ببند، اجرا کن، جریان LED را اندازه بگیر و قانون اهم و کیرشهف را با مدل تکه‌ای LED بررسی کن.',
      },
    },
    entities: [],
    constraints: [],
    probes: [],
    camera: { target: [0, 0, 0], distance: 10, azimuth: 0, polar: 1.2 },
    groups: [],
    logic: [],
    wires: [],
    meta: {
      description: 'Guided first circuit: battery, switch, resistor and LED; verify KVL and Ohm.',
      tags: ['electricity', 'guided'],
      preset: {
        id: 'guided',
        source:
          'Modified nodal analysis with 9 V battery (0.5 Ω internal), 220 Ω resistor, piecewise LED (Vf=2 V, Rs=5 Ω): I=(9−2)/(0.5+220+5)≈31.0 mA; KVL residual checked live.',
        epoch: 'bench-scale lumped circuit',
        lengthScale: 'bench units, schematic layout only',
        timeScale: '1 s sim = 1 s real',
        massScale: 'kg (SI)',
        notesEn:
          'Guided first circuit: close the switch, press play, read the LED current (≈31 mA) and verify V=IR and KVL. LED is a simplified piecewise model, not exponential semiconductor physics.',
        notesFa:
          'مدار راهنمای نخست: کلید را ببند، پخش را بزن، جریان LED (حدود ۳۱ میلی‌آمپر) را بخوان و V=IR و کیرشهف را بررسی کن. LED مدل تکه‌ای ساده‌شده است نه فیزیک نمایی نیمه‌رسانا.',
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Component geometry shared with the canvas renderer and pointer hit-testing
// ---------------------------------------------------------------------------

export const TERMINAL_HALF_SPAN = 0.52;

export function rotate2(x: number, y: number, angle: number): [number, number] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [x * c - y * s, x * s + y * c];
}

export function terminalLocalOffsets(kind: string): Record<string, [number, number]> {
  if (kind === 'ground') return { gnd: [0, 0.16] };
  if (kind === 'battery' || kind === 'acSource') {
    return { neg: [-TERMINAL_HALF_SPAN, 0], pos: [TERMINAL_HALF_SPAN, 0] };
  }
  return { a: [-TERMINAL_HALF_SPAN, 0], b: [TERMINAL_HALF_SPAN, 0] };
}

export function componentTerminalWorld(
  comp: CircuitComponentIR,
  terminal: string,
): [number, number] {
  const offset = terminalLocalOffsets(comp.kind)[terminal] ?? [0, 0];
  const [rx, ry] = rotate2(offset[0], offset[1], comp.rotationY ?? 0);
  return [comp.position[0] + rx, comp.position[1] + ry];
}

export function allTerminalWorldPositions(
  components: readonly CircuitComponentIR[],
): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  for (const comp of components) {
    for (const name of Object.keys(terminalLocalOffsets(comp.kind))) {
      out.set(`${comp.id}:${name}`, componentTerminalWorld(comp, name));
    }
  }
  return out;
}

export const CIRCUIT_WORLD = {
  minX: -0.3,
  maxX: 4.35,
  minY: 0.05,
  maxY: 2.05,
} as const;

export interface CanvasTransform {
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly worldToScreen: (x: number, y: number) => [number, number];
  readonly screenToWorld: (sx: number, sy: number) => [number, number];
}

export function fitWorld(
  w: number,
  h: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  margins: {
    readonly start: number;
    readonly end: number;
    readonly top: number;
    readonly bottom: number;
  },
): CanvasTransform {
  const availW = Math.max(80, w - margins.start - margins.end);
  const availH = Math.max(80, h - margins.top - margins.bottom);
  const worldW = Math.max(1e-6, maxX - minX);
  const worldH = Math.max(1e-6, maxY - minY);
  const scale = Math.min(availW / worldW, availH / worldH);
  const drawW = worldW * scale;
  const drawH = worldH * scale;
  const originX = margins.start + (availW - drawW) / 2;
  const originY = margins.top + (availH - drawH) / 2;
  const offsetX = originX - minX * scale;
  const offsetY = originY + maxY * scale;
  return {
    scale,
    offsetX,
    offsetY,
    worldToScreen: (x, y) => [offsetX + x * scale, offsetY - y * scale],
    screenToWorld: (sx, sy) => [(sx - offsetX) / scale, (offsetY - sy) / scale],
  };
}

export function circuitTransform(w: number, h: number): CanvasTransform {
  const narrow = w < 1020;
  const margins = {
    start: narrow ? 24 : Math.min(345, w * 0.26),
    end: narrow ? 24 : Math.min(365, w * 0.28),
    top: 150,
    bottom: narrow ? 205 : 195,
  };
  return fitWorld(
    w,
    h,
    CIRCUIT_WORLD.minX,
    CIRCUIT_WORLD.maxX,
    CIRCUIT_WORLD.minY,
    CIRCUIT_WORLD.maxY,
    margins,
  );
}

export function fieldExtent(sources: readonly FieldSourceIR[]): number {
  const cfg = ELECTRICITY_CONFIG.fields;
  let extent = 0.16;
  for (const source of sources) {
    if (source.kind === 'plates') {
      const gap = source.params.gapM ?? cfg.defaultPlateGapM;
      extent = Math.max(extent, Math.min(0.4, gap * 14));
    } else {
      const posR = Math.hypot(source.position[0], source.position[1]);
      extent = Math.max(extent, posR + 0.1);
      if (source.kind === 'dipole') {
        extent = Math.max(
          extent,
          posR + (source.params.separationM ?? cfg.defaultPairSeparationM) * 1.4 + 0.08,
        );
      }
      if (source.kind === 'barMagnet') {
        extent = Math.max(extent, posR + (source.params.lengthM ?? 0.1) * 1.8);
      }
      if (source.kind === 'solenoid') {
        extent = Math.max(extent, posR + (source.params.lengthM ?? 0.2) * 1.2);
      }
    }
  }
  return Math.min(cfg.lineDomainHalfM, Math.max(0.018, extent));
}

export interface FieldSceneLine {
  readonly points: readonly Vec3[];
  readonly terminated: string;
}

export interface FieldSceneData {
  readonly lines: readonly FieldSceneLine[];
  readonly contourSegments: readonly ContourSegment[];
  readonly contourGridSize: number;
  readonly extentM: number;
  readonly seedCount: number;
}

export function computeFieldScene(
  doc: SceneDocument,
  tier: QualityTier,
  options?: { readonly magnetic?: boolean },
): FieldSceneData {
  const cfg = ELECTRICITY_CONFIG.fields;
  const sources =
    doc.electricity?.mode === 'magnet'
      ? (doc.electricity.magnet?.sources ?? [])
      : (doc.electricity?.fields?.sources ?? []);
  const extent = fieldExtent(sources);
  const hasPlates = sources.some((s) => s.kind === 'plates');
  const budget = cfg.linesByTier[tier] ?? cfg.linesByTier.medium;
  const lines: FieldSceneLine[] = [];
  let seedCount = 0;
  if (
    !options?.magnetic &&
    !hasPlates &&
    sources.some((s) => s.kind === 'pointCharge' || s.kind === 'dipole')
  ) {
    const seeds = seedFieldLines(sources, budget);
    seedCount = seeds.starts.length;
    for (const start of seeds.starts) {
      const line: FieldLine = traceFieldLine(sources, start.point, start.direction, {
        domainHalfM: extent,
        maxSteps: 600,
      });
      const points = start.direction === 1 ? line.points : [...line.points].reverse();
      lines.push({ points, terminated: line.terminated });
    }
  }
  let contourSegments: readonly ContourSegment[] = [];
  let contourGridSize = 0;
  if (doc.electricity?.fields?.showEquipotentials) {
    const grid = cfg.equipotentialGridByTier[tier] ?? cfg.equipotentialGridByTier.medium;
    const result = equipotentialContours(sources, extent, grid);
    contourSegments = result.segments;
    contourGridSize = result.gridSize;
  }
  return { lines, contourSegments, contourGridSize, extentM: extent, seedCount };
}

export interface CircuitCsvRow {
  readonly timeSec: number;
  readonly metric: string;
  readonly measured: number;
  readonly analytic: number;
  readonly unit: string;
}

export function buildCircuitCsv(
  rows: readonly CircuitCsvRow[],
  meta: { readonly sceneId: string; readonly sceneName: string; readonly mode: string },
): string {
  const lines = [
    `# Physia electricity measurement scene="${meta.sceneName}" sceneId=${meta.sceneId} mode=${meta.mode}`,
    't_s,metric,measured,analytic,unit',
  ];
  for (const r of rows) {
    lines.push(
      [
        r.timeSec.toPrecision(9),
        r.metric,
        Number.isFinite(r.measured) ? r.measured.toPrecision(9) : 'NaN',
        Number.isFinite(r.analytic) ? r.analytic.toPrecision(9) : 'NaN',
        r.unit,
      ].join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

export function quatAxisVec(q: Vec4): Vec3 {
  const [x, y, z, w] = q;
  // rotate (1,0,0) by quaternion
  const ix = w * 1 + y * 0 - z * 0;
  const iy = w * 0 + z * 1 - x * 0;
  const iz = w * 0 + x * 0 - y * 1;
  const iw = -x * 1 - y * 0 - z * 0;
  return [
    ix * w + iw * -x + iy * -z - iz * -y,
    iy * w + iw * -y + iz * -x - ix * -z,
    iz * w + iw * -z + ix * -y - iy * -x,
  ];
}

export function componentIdsInDoc(doc: SceneDocument): readonly CircuitComponentIR[] {
  return doc.electricity?.circuit?.components ?? [];
}

export function wiresInDoc(doc: SceneDocument): readonly CircuitWireIR[] {
  return doc.electricity?.circuit?.wires ?? [];
}

export function nextId(prefix: string, existing: readonly string[]): string {
  let n = 1;
  while (existing.includes(`${prefix}${n}`)) n += 1;
  return `${prefix}${n}`;
}

export function diodeColorHex(colorIndex: number | undefined): string {
  const idx = Math.round(colorIndex ?? 0);
  if (idx === 1) return '#22c55e';
  if (idx === 2) return '#3b82f6';
  return '#f97316';
}

export function formatElectricalOhms(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e6) return `${(value / 1e6).toFixed(digits)} MΩ`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(digits)} kΩ`;
  return `${value.toFixed(digits)} Ω`;
}

export function formatCapacitance(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (value >= 1) return `${value.toFixed(2)} F`;
  if (value >= 1e-3) return `${(value * 1e3).toFixed(1)} mF`;
  if (value >= 1e-6) return `${(value * 1e6).toFixed(1)} µF`;
  return `${(value * 1e9).toFixed(1)} nF`;
}

export function formatInductance(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (value >= 1) return `${value.toFixed(2)} H`;
  if (value >= 1e-3) return `${(value * 1e3).toFixed(1)} mH`;
  return `${(value * 1e6).toFixed(1)} µH`;
}

export function formatCurrent(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1) return `${value.toFixed(2)} A`;
  if (abs >= 1e-3) return `${(value * 1e3).toFixed(2)} mA`;
  if (abs >= 1e-6) return `${(value * 1e6).toFixed(1)} µA`;
  return `${value.toExponential(1)} A`;
}

export function formatVoltage(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1) return `${value.toFixed(2)} V`;
  if (abs >= 1e-3) return `${(value * 1e3).toFixed(2)} mV`;
  return `${value.toExponential(1)} V`;
}

export function summarizeReading(diag: ElectricityDiagnostics | null): {
  readonly metric: string;
  readonly measured: number;
  readonly analytic: number;
  readonly unit: string;
} | null {
  if (!diag) return null;
  if (diag.mode === 'circuit' && diag.circuit) {
    const c = diag.circuit;
    if (c.readings.led) {
      const r = c.readings.led;
      return { metric: 'led_current_a', measured: r.currentA, analytic: 0, unit: 'A' };
    }
    const first = Object.values(c.readings).find((r) => r.kind !== 'ground');
    if (first) {
      return {
        metric: `${first.kind}_current_a`,
        measured: first.currentA,
        analytic: 0,
        unit: 'A',
      };
    }
  }
  if (diag.mode === 'fields' && diag.fields) {
    return {
      metric: 'field_magnitude_v_per_m',
      measured: diag.fields.probe.magnitudeE,
      analytic: 0,
      unit: 'V/m',
    };
  }
  if (diag.mode === 'magnet' && diag.magnet?.lorentz) {
    const l = diag.magnet.lorentz;
    return {
      metric: 'cyclotron_radius_m',
      measured: l.radiusMeasuredM,
      analytic: l.radiusAnalyticM,
      unit: 'm',
    };
  }
  if (diag.mode === 'induction' && diag.induction) {
    if (diag.induction.kind === 'coil' && diag.induction.coil) {
      return {
        metric: 'emf_v',
        measured: diag.induction.coil.emfV,
        analytic: diag.induction.coil.emfV,
        unit: 'V',
      };
    }
    if (diag.induction.transformer) {
      const t = diag.induction.transformer;
      return {
        metric: 'secondary_rms_v',
        measured: t.secondaryRmsV,
        analytic: t.ratio * t.primaryRmsV,
        unit: 'V',
      };
    }
  }
  if (diag.mode === 'machine' && diag.machine) {
    return {
      metric: 'omega_rad_per_s',
      measured: diag.machine.state.omega,
      analytic: diag.machine.params.kind === 'motor' ? 0 : diag.machine.params.driveSpeed,
      unit: 'rad/s',
    };
  }
  return null;
}

export type { FieldLine };
