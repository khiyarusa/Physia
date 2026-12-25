import { THERMO_CONFIG } from '../../config/thermo';
import type { SceneDocument } from '../../sim/ir';
import type { ThermoDiagnostics } from '../../sim/thermo/solver';

export interface ThermoExperimentMeta {
  readonly file: string;
  readonly id: string;
}

export const THERMO_EXPERIMENTS: readonly ThermoExperimentMeta[] =
  THERMO_CONFIG.experiments.files.map((file) => ({
    file,
    id: file.replace(/^\d+-/, '').replace(/\.physia\.json$/, ''),
  }));

export function experimentIdOf(doc: SceneDocument): string {
  return doc.meta?.preset?.id ?? doc.id.replace(/^thermo-/, '');
}

export function cloneDoc(doc: SceneDocument): SceneDocument {
  return JSON.parse(JSON.stringify(doc)) as SceneDocument;
}

export function buildGuidedScene(): SceneDocument {
  return {
    schemaVersion: 2,
    id: 'thermo-guided-boyle',
    name: 'Guided Boyle squeeze',
    createdAt: '2026-01-01T00:00:00.000Z',
    modifiedAt: '2026-01-01T00:00:00.000Z',
    lab: 'thermo',
    environment: {
      gravity: [0, -9.81, 0],
      airDensity: 1.225,
      dtHz: 120,
      integrator: 'semi-implicit-euler',
      seed: 1001,
      timeScaleDefault: 1,
    },
    entities: [],
    constraints: [],
    probes: [],
    camera: { target: [0, 0, 0], distance: 10, azimuth: 0, polar: 1.2 },
    groups: [],
    logic: [],
    wires: [],
    thermo: {
      mode: 'gas',
      gas: {
        species: 'N2',
        temperatureK: 300,
        targetTemperatureK: 300,
        moles: 1,
        volumeM3: 0.02494,
        pistonMode: 'locked',
        wallMode: 'isothermal',
        particleCount: 1500,
        seed: 1001,
        collisions: false,
      },
      notes: {
        en: 'Guided Boyle squeeze: 1 mol N₂ at 300 K, 24.94 L. Halve the volume isothermally and verify measured pressure ≈ 2×nRT/V.',
        fa: 'فشردن راهنمای بویل: ۱ مول نیتروژن در ۳۰۰ کلوین و ۲۴٫۹۴ لیتر. حجم را هم‌دما نصف کن و ببین فشار اندازه‌گیری‌شده ≈ ۲ برابر nRT/V است.',
      },
    },
    meta: {
      description:
        'Guided Boyle squeeze: 1 mol N₂ at 300 K; halve volume isothermally and verify P doubles.',
      tags: ['thermo', 'guided'],
      preset: {
        id: 'guided',
        source:
          'Ideal-gas kinetic theory: P = nRT/V with measured wall-impulse pressure vs analytic overlay; isothermal thermostat rescaling model disclosed.',
        epoch: 'bench-scale idealised',
        lengthScale: 'box scaled for visibility; particle radii illustrative',
        timeScale: 'gas motion slowed by stated time-warp factor shown in UI',
        massScale: 'kg (SI)',
        notesEn:
          'Guided Boyle squeeze: 1 mol N₂ at 300 K in 24.94 L gives ≈1.00×10⁵ Pa. Halving volume at constant T doubles pressure. Particles are visual packets, not literal molecule count.',
        notesFa:
          'فشردن راهنمای بویل: ۱ مول نیتروژن در ۳۰۰ کلوین و ۲۴٫۹۴ لیتر فشار ≈ ۱٫۰۰×۱۰⁵ پاسکال می‌دهد. نصف کردن حجم در دمای ثابت فشار را دو برابر می‌کند. ذرات بسته‌های نمایشی‌اند نه تعداد واقعی مولکول‌ها.',
      },
    },
  };
}

export interface ThermoCsvRow {
  readonly t: number;
  readonly metric: string;
  readonly value: number;
  readonly unit: string;
}

export function buildThermoCsv(
  rows: readonly ThermoCsvRow[],
  meta: { readonly sceneId: string; readonly sceneName: string; readonly mode: string },
): string {
  const lines = [
    `# Physia thermo measurement scene="${meta.sceneName}" sceneId=${meta.sceneId} mode=${meta.mode}`,
    't_s,metric,value,unit',
  ];
  for (const r of rows) {
    lines.push(
      [
        r.t.toPrecision(9),
        r.metric,
        Number.isFinite(r.value) ? r.value.toPrecision(9) : 'NaN',
        r.unit,
      ].join(','),
    );
  }
  return `${lines.join('\n')}\n`;
}

export function summarizeThermo(
  diag: ThermoDiagnostics | null,
): { metric: string; value: number; unit: string } | null {
  if (!diag) return null;
  if (diag.mode === 'gas' && diag.gas) {
    return { metric: 'pressure_measured_pa', value: diag.gas.pressureMeasuredPa, unit: 'Pa' };
  }
  if (diag.mode === 'cycles' && diag.cycle) {
    return { metric: 'cycle_efficiency', value: diag.cycle.efficiency, unit: '1' };
  }
  if (diag.mode === 'conduction' && diag.conduction) {
    return { metric: 'conduction_rate_w', value: diag.conduction.heatRateW, unit: 'W' };
  }
  if (diag.mode === 'radiation' && diag.radiation) {
    return { metric: 'radiation_power_w', value: diag.radiation.powerW, unit: 'W' };
  }
  if (diag.mode === 'phase' && diag.phase) {
    return { metric: 'phase_temp_c', value: diag.phase.tempC, unit: 'C' };
  }
  return null;
}
