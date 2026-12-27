import { WAVES_CONFIG } from '../../config/waves';
import { STATE_STRIDE } from '../solvers';
import {
  OpticsBench,
  type OpticsComponent,
  type OpticsKind,
  type RaySegment,
  type ScreenHit,
} from './optics';
import { SoundSystem, waveformSamples, spectrumMagnitude } from './sound';
import { MembraneSystem, StringSystem, type StringDiagnostics } from './string';
import {
  WaveTank,
  type WaveTankBarrierSpec,
  type WaveTankDiagnostics,
  type WaveTankSourceSpec,
} from './wave-tank';
import type { SimCommand } from '../commands';
import type {
  EntityIR,
  SceneDocument,
  WaveEnvIR,
  WaveOpticsComponentIR,
  WaveSourceIR,
} from '../ir';
import type { Solver, StepEvents } from '../solvers';
import type { PhysiaCore } from '../wasm/core';

export type WaveMode = 'ripple' | 'string' | 'membrane' | 'optics' | 'sound';

export interface OpticsDiagnosticsBundle {
  readonly timeSec: number;
  readonly components: readonly OpticsComponent[];
  readonly segments: readonly RaySegment[];
  readonly hits: readonly ScreenHit[];
  readonly screenHits: readonly (ScreenHit & { readonly componentId: string })[];
  readonly screenIrradiance: Float32Array;
  readonly rayCount: number;
  readonly prunedCount: number;
  readonly nonFinite: boolean;
  readonly stepMs: number;
}

export interface MembraneDiagnostics {
  readonly sizeM: number;
  readonly waveSpeedMps: number;
  readonly modeM: number;
  readonly modeN: number;
  readonly frequencyHz: number;
  readonly nodes: Float32Array;
}

export interface WaveDiagnostics {
  readonly mode: WaveMode;
  readonly stepIndex: number;
  readonly timeSec: number;
  readonly nonFinite: boolean;
  readonly stepMs: number;
  readonly tank: WaveTankDiagnostics | null;
  readonly string: StringDiagnostics | null;
  readonly membrane: MembraneDiagnostics | null;
  readonly optics: OpticsDiagnosticsBundle | null;
  readonly sound: ReturnType<SoundSystem['diagnostics']> | null;
  readonly tools: readonly {
    readonly id: string;
    readonly kind: string;
    readonly enabled: boolean;
  }[];
}

function numericParam(entity: EntityIR, key: string, fallback: number): number {
  const value = entity.params[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function opticsKindFromTool(toolId: string | undefined): OpticsKind | null {
  switch (toolId) {
    case 'optics.laser':
      return 'laser';
    case 'optics.source':
      return 'source';
    case 'optics.lensConvex':
    case 'optics.lensConcave':
      return 'lens';
    case 'optics.mirrorPlane':
    case 'optics.mirrorCurved':
      return 'mirror';
    case 'optics.prism':
      return 'prism';
    case 'optics.slab':
      return 'slab';
    case 'optics.aperture':
      return 'aperture';
    case 'optics.screen':
      return 'screen';
    default:
      return null;
  }
}

function mapIrComponent(comp: WaveOpticsComponentIR): OpticsComponent {
  let kind: OpticsKind;
  switch (comp.kind) {
    case 'lens-convex':
    case 'lens-concave':
      kind = 'lens';
      break;
    case 'mirror-plane':
    case 'mirror-concave':
    case 'mirror-convex':
      kind = 'mirror';
      break;
    default:
      kind = comp.kind as OpticsKind;
  }
  const focal = comp.focalM;
  return {
    id: comp.id,
    kind,
    xM: comp.xM,
    yM: comp.yM,
    angleDeg: comp.angleDeg,
    ...(focal !== undefined
      ? { focalM: comp.kind === 'lens-concave' ? -Math.abs(focal) : focal }
      : {}),
    ...(comp.apertureM !== undefined ? { radiusM: comp.apertureM } : {}),
    ...(comp.thicknessM !== undefined ? { thicknessM: comp.thicknessM } : {}),
    ...(comp.heightM !== undefined ? { heightM: comp.heightM } : {}),
    ...(comp.widthM !== undefined ? { widthM: comp.widthM } : {}),
    ...(comp.apexDeg !== undefined ? { apexDeg: comp.apexDeg } : {}),
    ...(comp.material !== undefined ? { material: comp.material } : {}),
    ...(comp.kind === 'prism' ? { dispersion: true } : {}),
    ...(comp.wavelengthNm !== undefined ? { wavelengthNm: comp.wavelengthNm } : {}),
    ...(comp.rayCount !== undefined ? { rayCount: comp.rayCount } : {}),
    ...(comp.coneDeg !== undefined ? { spreadDeg: comp.coneDeg } : {}),
    ...(comp.enabled !== undefined ? { enabled: comp.enabled } : {}),
  };
}

export function resolveWaveFromDoc(doc: SceneDocument): WaveEnvIR | null {
  if (doc.wave) return doc.wave;
  const entities = doc.entities.filter(
    (e) =>
      (e.toolId ?? '').startsWith('wave.') ||
      (e.toolId ?? '').startsWith('optics.') ||
      (e.toolId ?? '').startsWith('sound.') ||
      e.kind === 'wave-tool',
  );
  if (entities.length === 0) return null;
  const hasOptics = entities.some((e) => (e.toolId ?? '').startsWith('optics.'));
  const hasSound = entities.some((e) => (e.toolId ?? '').startsWith('sound.'));
  const hasString = entities.some((e) => e.toolId === 'wave.string');
  const hasMembrane = entities.some((e) => e.toolId === 'wave.membrane');
  if (hasOptics) {
    const components: WaveOpticsComponentIR[] = [];
    for (const e of entities) {
      const kind = opticsKindFromTool(e.toolId);
      if (!kind) continue;
      const localKind: WaveOpticsComponentIR['kind'] =
        e.toolId === 'optics.lensConvex'
          ? 'lens-convex'
          : e.toolId === 'optics.lensConcave'
            ? 'lens-concave'
            : e.toolId === 'optics.mirrorPlane'
              ? 'mirror-plane'
              : e.toolId === 'optics.mirrorCurved'
                ? 'mirror-concave'
                : (kind as WaveOpticsComponentIR['kind']);
      components.push({
        id: e.id,
        kind: localKind,
        xM: e.position[0],
        yM: e.position[1],
        angleDeg: numericParam(e, 'angleDeg', e.toolId === 'optics.laser' ? 0 : 90),
        ...(e.toolId?.startsWith('optics.lens') || e.toolId === 'optics.mirrorCurved'
          ? { focalM: numericParam(e, 'focalM', WAVES_CONFIG.optics.defaultFocalM) }
          : {}),
        ...(e.toolId === 'optics.laser' || e.toolId === 'optics.source'
          ? {
              wavelengthNm: numericParam(
                e,
                'wavelengthNm',
                WAVES_CONFIG.optics.defaultWavelengthNm,
              ),
            }
          : {}),
        ...(e.toolId === 'optics.prism'
          ? {
              apexDeg: numericParam(e, 'apexDeg', WAVES_CONFIG.optics.defaultApexDeg),
              material: String(e.options?.material ?? 'crown'),
              heightM: numericParam(e, 'heightM', 0.12),
            }
          : {}),
        ...(e.toolId === 'optics.slab'
          ? {
              widthM: numericParam(e, 'widthM', 0.2),
              heightM: numericParam(e, 'heightM', 0.1),
              material: String(e.options?.material ?? 'crown'),
            }
          : {}),
        ...(e.toolId === 'optics.aperture'
          ? { apertureM: numericParam(e, 'apertureM', 0.02) }
          : {}),
        ...(e.toolId === 'optics.screen' ? { heightM: numericParam(e, 'heightM', 0.16) } : {}),
        ...(e.toolId === 'optics.lensConvex' || e.toolId === 'optics.lensConcave'
          ? {
              heightM: numericParam(e, 'heightM', 0.08),
              apertureM: numericParam(e, 'apertureM', 0.06),
            }
          : {}),
        ...(e.toolId === 'optics.mirrorPlane' || e.toolId === 'optics.mirrorCurved'
          ? { heightM: numericParam(e, 'heightM', 0.2) }
          : {}),
        enabled: e.options?.enabled !== false,
      });
    }
    return {
      mode: 'optics',
      optics: {
        wavelengthNm: WAVES_CONFIG.optics.defaultWavelengthNm,
        rayCount: WAVES_CONFIG.optics.defaultRayCount,
        components,
      },
    };
  }
  if (hasSound) {
    const speaker = entities.find((e) => e.toolId === 'sound.speaker');
    const tube = entities.find((e) => e.toolId === 'sound.tube');
    return {
      mode: 'sound',
      sound: {
        mode: tube ? 'resonance' : 'doppler',
        frequencyHz: speaker ? numericParam(speaker, 'frequencyHz', 440) : 440,
        waveform: 'sine',
        ...(tube ? { tubeLengthM: numericParam(tube, 'lengthM', 0.1949) } : {}),
      },
    };
  }
  if (hasString) {
    const str = entities.find((e) => e.toolId === 'wave.string')!;
    return {
      mode: 'string',
      string: {
        lengthM: numericParam(str, 'lengthM', 1),
        tensionN: numericParam(str, 'tensionN', 100),
        densityKgM: numericParam(str, 'densityKgM', 0.01),
        harmonic: Math.max(1, Math.round(numericParam(str, 'harmonic', 1))),
        endMode: str.options?.endMode === 'fixed-free' ? 'fixed-free' : 'fixed-fixed',
      },
    };
  }
  if (hasMembrane) {
    const m = entities.find((e) => e.toolId === 'wave.membrane')!;
    return {
      mode: 'membrane',
      membrane: {
        sizeM: numericParam(m, 'sizeM', 1),
        waveSpeedMps: numericParam(m, 'waveSpeedMps', 120),
        modeM: Math.max(1, Math.round(numericParam(m, 'modeM', 1))),
        modeN: Math.max(1, Math.round(numericParam(m, 'modeN', 1))),
      },
    };
  }
  // Default ripple tank from point/line source/barrier tools.
  const sizeM = WAVES_CONFIG.tank.defaultSizeM;
  const sources: WaveSourceIR[] = [];
  let barrier: WaveTankBarrierSpec | null = null;
  for (const e of entities) {
    if (e.toolId === 'wave.pointSource' || e.toolId === 'wave.lineSource') {
      sources.push({
        id: e.id,
        kind: e.toolId === 'wave.lineSource' ? 'line' : 'point',
        xM: e.position[0] + sizeM / 2,
        yM: e.position[2] + sizeM / 2,
        frequencyHz: numericParam(e, 'frequencyHz', WAVES_CONFIG.tank.defaultFrequencyHz),
        amplitude: numericParam(e, 'amplitude', WAVES_CONFIG.tank.defaultAmplitude),
        phaseRad: numericParam(e, 'phaseRad', 0),
        ...(e.toolId === 'wave.lineSource'
          ? { lengthM: numericParam(e, 'lengthM', 1), angleDeg: numericParam(e, 'angleDeg', 90) }
          : {}),
        enabled: e.options?.enabled !== false,
      });
    } else if (e.toolId === 'wave.barrier') {
      barrier = {
        xM: numericParam(e, 'xM', sizeM / 2),
        slitCount: Math.max(1, Math.round(numericParam(e, 'slitCount', 2))),
        slitWidthM: numericParam(e, 'slitWidthM', WAVES_CONFIG.tank.defaultSlitWidthM),
        slitSpacingM: numericParam(e, 'slitSpacingM', WAVES_CONFIG.tank.defaultSlitSpacingM),
      };
    }
  }
  return {
    mode: 'ripple',
    tank: {
      sizeM,
      gridSize: Math.max(
        32,
        Math.min(512, Math.round(numericParam(entities[0]!, 'gridSize', 192))),
      ),
      waveSpeedMps: numericParam(
        entities[0]!,
        'waveSpeedMps',
        WAVES_CONFIG.tank.defaultWaveSpeedMps,
      ),
      sources,
      ...(barrier ? { barrier } : {}),
    },
  };
}

export class WaveSolver implements Solver {
  readonly id = 'waves';
  private readonly wasmCore: PhysiaCore | null;

  constructor(wasmCore?: PhysiaCore | null) {
    this.wasmCore = wasmCore ?? null;
  }

  get solverId(): string {
    return this.tank?.wasmAccelerated ? 'wave-wasm' : this.id;
  }
  private mode: WaveMode = 'ripple';
  private tank: WaveTank | null = null;
  private stringSys: StringSystem | null = null;
  private membrane: MembraneSystem | null = null;
  private bench: OpticsBench | null = null;
  private sound: SoundSystem | null = null;
  private sortedEntities: EntityIR[] = [];
  private previous = new Float64Array(0);
  private current = new Float64Array(0);
  private stepIndex = 0;
  private cached: WaveDiagnostics | null = null;

  init(doc: SceneDocument): void {
    this.sortedEntities = [...doc.entities].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
    this.previous = new Float64Array(this.sortedEntities.length * STATE_STRIDE);
    this.current = new Float64Array(this.sortedEntities.length * STATE_STRIDE);
    this.build(doc);
    this.stepIndex = 0;
    this.writeState(this.previous);
    this.writeState(this.current);
    this.cached = this.buildDiagnostics(0);
  }

  private build(doc: SceneDocument): void {
    this.tank = null;
    this.stringSys = null;
    this.membrane = null;
    this.bench = null;
    this.sound = null;
    const env = resolveWaveFromDoc(doc);
    const mode: WaveMode = env?.mode ?? 'ripple';
    this.mode = mode;
    const seed = doc.environment.seed ?? 17;
    if (mode === 'ripple') {
      const cfg = env?.tank ?? {
        sizeM: WAVES_CONFIG.tank.defaultSizeM,
        waveSpeedMps: WAVES_CONFIG.tank.defaultWaveSpeedMps,
      };
      const gridSize = Math.max(32, Math.min(512, Math.round(cfg.gridSize ?? 192)));
      this.tank = new WaveTank({
        gridSize,
        sizeM: cfg.sizeM,
        waveSpeedMps: cfg.waveSpeedMps,
        damping: cfg.damping ?? WAVES_CONFIG.tank.defaultDamping,
        absorbing: cfg.absorbing ?? !(cfg.reflective ?? false),
        reflective: cfg.reflective ?? false,
        sources: cfg.sources ?? [],
        barriers: cfg.barrier ? [cfg.barrier] : [],
        maxSubsteps: WAVES_CONFIG.tank.maxSubstepsByTier.medium,
        seed,
        ...(this.wasmCore ? { wasmCore: this.wasmCore } : {}),
      });
    } else if (mode === 'string') {
      const cfg = env?.string ?? {
        lengthM: WAVES_CONFIG.string.defaultLengthM,
        tensionN: WAVES_CONFIG.string.defaultTensionN,
        densityKgM: WAVES_CONFIG.string.defaultDensityKgM,
      };
      this.stringSys = new StringSystem({
        lengthM: cfg.lengthM,
        tensionN: cfg.tensionN,
        densityKgM: cfg.densityKgM,
        harmonic: cfg.harmonic ?? 1,
        amplitude: cfg.amplitude ?? WAVES_CONFIG.string.defaultAmplitude,
        damping: cfg.damping ?? 0.002,
        endMode: cfg.endMode ?? 'fixed-fixed',
        driveAtEnd: cfg.driven ?? false,
        ...(cfg.driveFrequencyHz !== undefined ? { driveFrequencyHz: cfg.driveFrequencyHz } : {}),
      });
    } else if (mode === 'membrane') {
      const cfg = env?.membrane ?? { sizeM: 1, waveSpeedMps: 120, modeM: 1, modeN: 1 };
      this.membrane = new MembraneSystem({
        sizeM: cfg.sizeM,
        waveSpeedMps: cfg.waveSpeedMps,
        modeM: cfg.modeM,
        modeN: cfg.modeN,
      });
    } else if (mode === 'optics') {
      const cfg = env?.optics ?? { components: [] };
      this.bench = new OpticsBench(cfg.components.map(mapIrComponent), {
        ...(cfg.wavelengthNm !== undefined ? { wavelengthNm: cfg.wavelengthNm } : {}),
        ...(cfg.rayCount !== undefined ? { rayCount: cfg.rayCount } : {}),
        ...(cfg.fresnelSplit !== undefined ? { fresnelSplit: cfg.fresnelSplit } : {}),
        ...(cfg.maxBounces !== undefined ? { maxBounces: cfg.maxBounces } : {}),
      });
    } else {
      const cfg = env?.sound ?? { mode: 'doppler', frequencyHz: 440 };
      this.sound = new SoundSystem({
        mode: cfg.mode,
        frequencyHz: cfg.frequencyHz,
        ...(cfg.secondFrequencyHz !== undefined
          ? { secondFrequencyHz: cfg.secondFrequencyHz }
          : {}),
        ...(cfg.waveform !== undefined ? { waveform: cfg.waveform } : {}),
        ...(cfg.sourceSpeedMps !== undefined ? { sourceSpeedMps: cfg.sourceSpeedMps } : {}),
        ...(cfg.observerSpeedMps !== undefined ? { observerSpeedMps: cfg.observerSpeedMps } : {}),
        ...(cfg.temperatureC !== undefined ? { temperatureC: cfg.temperatureC } : {}),
        ...(cfg.tubeLengthM !== undefined ? { tubeLengthM: cfg.tubeLengthM } : {}),
        ...(cfg.sourceX !== undefined ? { sourceX: cfg.sourceX } : {}),
        ...(cfg.observerX !== undefined ? { observerX: cfg.observerX } : {}),
        ...(cfg.autoMove !== undefined ? { autoMove: cfg.autoMove } : {}),
      });
    }
  }

  private writeState(out: Float64Array): void {
    for (let i = 0; i < this.sortedEntities.length; i += 1) {
      const entity = this.sortedEntities[i]!;
      const base = i * STATE_STRIDE;
      out[base] = entity.position[0];
      out[base + 1] = entity.position[1];
      out[base + 2] = entity.position[2];
      if (this.tank) {
        const src = this.tank.sources.find((s) => s.id === entity.id);
        if (src) {
          const half = this.tank.sizeM / 2;
          out[base] = src.xM - half;
          out[base + 2] = src.yM - half;
        }
      } else if (this.bench) {
        const comp = this.bench.components.find((c) => c.id === entity.id);
        if (comp) {
          out[base] = comp.xM;
          out[base + 1] = comp.yM;
        }
      }
      out[base + 3] = 0;
      out[base + 4] = 0;
      out[base + 5] = 0;
      out[base + 6] = 1;
    }
  }

  private buildOpticsDiagnostics(stepMs: number): OpticsDiagnosticsBundle | null {
    if (!this.bench) return null;
    const trace = this.bench.trace();
    const screen = this.bench.components.find((c) => c.kind === 'screen');
    // Map hits to the screen component they land on (fallback: nearest screen id).
    const screenHits = trace.hits.map((hit) => ({ ...hit, componentId: screen?.id ?? 'screen' }));
    return {
      timeSec: this.bench.timeSec,
      components: this.bench.components.map((c) => ({ ...c })),
      segments: trace.segments,
      hits: trace.hits,
      screenHits,
      screenIrradiance: trace.screenIrradiance,
      rayCount: trace.rayCount,
      prunedCount: trace.prunedCount,
      nonFinite: trace.nonFinite,
      stepMs,
    };
  }

  private buildDiagnostics(stepMs: number): WaveDiagnostics {
    const tankDiag = this.tank ? this.tank.diagnostics(stepMs) : null;
    const stringDiag = this.stringSys ? this.stringSys.diagnostics() : null;
    const membraneDiag: MembraneDiagnostics | null = this.membrane
      ? {
          sizeM: this.membrane.sizeM,
          waveSpeedMps: this.membrane.waveSpeedMps,
          modeM: this.membrane.modeM,
          modeN: this.membrane.modeN,
          frequencyHz: this.membrane.frequency(this.membrane.modeM, this.membrane.modeN),
          nodes: this.membrane.nodalPattern(this.membrane.modeM, this.membrane.modeN, 48),
        }
      : null;
    const opticsDiag = this.buildOpticsDiagnostics(stepMs);
    const soundDiag = this.sound ? this.sound.diagnostics() : null;
    const tools: { id: string; kind: string; enabled: boolean }[] = [];
    if (this.tank) {
      for (const s of this.tank.sources) {
        tools.push({ id: s.id, kind: s.kind, enabled: s.enabled !== false });
      }
    }
    if (this.bench) {
      for (const c of this.bench.components) {
        tools.push({ id: c.id, kind: c.kind, enabled: c.enabled !== false });
      }
    }
    const timeSec =
      tankDiag?.timeSec ?? stringDiag?.timeSec ?? opticsDiag?.timeSec ?? soundDiag?.timeSec ?? 0;
    const nonFinite =
      (tankDiag?.nonFinite ?? false) ||
      (stringDiag?.nonFinite ?? false) ||
      (opticsDiag?.nonFinite ?? false) ||
      (soundDiag?.nonFinite ?? false);
    return {
      mode: this.mode,
      stepIndex: this.stepIndex,
      timeSec,
      nonFinite,
      stepMs,
      tank: tankDiag,
      string: stringDiag,
      membrane: membraneDiag,
      optics: opticsDiag,
      sound: soundDiag,
      tools,
    };
  }

  step(dt: number): StepEvents {
    const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 1 / 120;
    this.previous.set(this.current);
    if (this.tank) this.tank.step(safeDt);
    if (this.stringSys) this.stringSys.step(safeDt);
    if (this.bench) this.bench.step(safeDt);
    if (this.sound) this.sound.step(safeDt);
    this.stepIndex += 1;
    this.writeState(this.current);
    this.cached = this.buildDiagnostics(
      typeof performance !== 'undefined' ? performance.now() - started : 0,
    );
    this.cached = { ...this.cached, stepIndex: this.stepIndex };
    return {
      contacts: [],
      jointBreaks: [],
      sleeps: [],
      wakes: [],
      missionSignals: {},
      nonFinite: this.cached.nonFinite ? ['waves'] : [],
    };
  }

  readState(out: Float64Array): void {
    out.set(this.current);
  }

  readPreviousState(out: Float64Array): void {
    out.set(this.previous);
  }

  stepIndexNow(): number {
    return this.stepIndex;
  }

  rngState(): number {
    return 1;
  }

  snapshot(): Uint8Array {
    if (this.tank) return this.tank.snapshot();
    if (this.stringSys) return this.stringSys.snapshot();
    if (this.sound) return this.sound.snapshot();
    if (this.bench) return this.bench.snapshot();
    if (this.membrane) return new Uint8Array([12, this.membrane.modeM, this.membrane.modeN]);
    return new Uint8Array([0]);
  }

  restore(bytes: Uint8Array): void {
    const snapshotIndex = this.stepIndex;
    if (this.tank) this.tank.restore(bytes);
    else if (this.stringSys) this.stringSys.restore(bytes);
    else if (this.sound) this.sound.restore(bytes);
    else if (this.bench) this.bench.restore(bytes);
    this.stepIndex = snapshotIndex;
    this.previous.set(this.current);
    this.writeState(this.current);
    this.cached = this.buildDiagnostics(0);
  }

  hash(): string {
    if (this.tank) return this.tank.hash();
    if (this.stringSys) return this.stringSys.hash();
    if (this.sound) return this.sound.hash();
    if (this.bench) return this.bench.hash();
    if (this.membrane) {
      const f = this.membrane.frequency(this.membrane.modeM, this.membrane.modeN);
      return Math.round(f * 1000)
        .toString(16)
        .padStart(16, '0');
    }
    return '0000000000000000';
  }

  dispose(): void {
    this.tank?.dispose();
    this.tank = null;
    this.stringSys = null;
    this.membrane = null;
    this.bench = null;
    this.sound = null;
  }

  readWaveDiagnostics(): WaveDiagnostics {
    return this.cached ?? this.buildDiagnostics(0);
  }

  get liveTank(): WaveTank | null {
    return this.tank;
  }

  get liveBench(): OpticsBench | null {
    return this.bench;
  }

  get liveString(): StringSystem | null {
    return this.stringSys;
  }

  get liveSound(): SoundSystem | null {
    return this.sound;
  }

  updateDocument(doc: SceneDocument, command?: SimCommand): void {
    if (!command) return;
    if (command.type === 'waveSetting') {
      if (command.key === 'damping' && this.tank && typeof command.value === 'number') {
        this.tank.setDamping(command.value);
        this.cached = this.buildDiagnostics(0);
        return;
      }
      this.build(doc);
      this.cached = this.buildDiagnostics(0);
      return;
    }
    if (command.type === 'waveSource' && this.tank) {
      this.tank.setSources((doc.wave?.tank?.sources ?? this.tank.sources).map((s) => ({ ...s })));
      this.cached = this.buildDiagnostics(0);
      return;
    }
    if (command.type === 'waveOptics' && this.bench) {
      const ir = doc.wave?.optics?.components ?? [];
      this.bench.setComponents(ir.map(mapIrComponent));
      this.cached = this.buildDiagnostics(0);
    }
  }

  applyTransientCommand(
    command: SimCommand,
    doc: SceneDocument,
  ): { readonly ok: boolean; readonly messageKey: string | null } {
    if (command.type === 'wavePulse') {
      if (!this.tank) return { ok: false, messageKey: 'sim.error.commandFailed' };
      this.tank.pulse(
        command.xM,
        command.yM,
        command.amplitude,
        command.radiusM ?? WAVES_CONFIG.tank.defaultSlitWidthM,
      );
      this.cached = this.buildDiagnostics(0);
      return { ok: true, messageKey: null };
    }
    if (command.type === 'waveSource') {
      if (!this.tank) return { ok: false, messageKey: 'sim.error.commandFailed' };
      const patch: Partial<WaveTankSourceSpec> = {};
      if (command.enabled !== undefined) patch.enabled = command.enabled;
      if (command.frequencyHz !== undefined) patch.frequencyHz = command.frequencyHz;
      if (command.amplitude !== undefined) patch.amplitude = command.amplitude;
      if (command.phaseRad !== undefined) patch.phaseRad = command.phaseRad;
      if (command.xM !== undefined) patch.xM = command.xM;
      if (command.yM !== undefined) patch.yM = command.yM;
      const ok = this.tank.updateSource(command.sourceId, patch);
      if (ok) this.cached = this.buildDiagnostics(0);
      return { ok, messageKey: ok ? null : 'sim.error.missingEntity' };
    }
    if (command.type === 'waveOptics') {
      if (!this.bench) return { ok: false, messageKey: 'sim.error.commandFailed' };
      const patch: Partial<OpticsComponent> = {};
      if (command.xM !== undefined) patch.xM = command.xM;
      if (command.yM !== undefined) patch.yM = command.yM;
      if (command.angleDeg !== undefined) patch.angleDeg = command.angleDeg;
      if (command.focalM !== undefined) patch.focalM = command.focalM;
      if (command.apertureM !== undefined) patch.radiusM = command.apertureM;
      if (command.enabled !== undefined) patch.enabled = command.enabled;
      if (command.wavelengthNm !== undefined) patch.wavelengthNm = command.wavelengthNm;
      const ok = this.bench.updateComponent(command.componentId, patch);
      if (ok) this.cached = this.buildDiagnostics(0);
      return { ok, messageKey: ok ? null : 'sim.error.missingEntity' };
    }
    if (command.type === 'waveSetting') {
      if (command.key === 'pluck' && this.stringSys) {
        this.stringSys.pluck();
        return { ok: true, messageKey: null };
      }
      if (this.sound && command.key === 'soundFrequency' && typeof command.value === 'number') {
        this.sound.setFrequency(command.value);
      }
      if (this.bench && command.key === 'fresnelSplit') {
        this.bench.setRaySettings({ fresnelSplit: Boolean(command.value) });
      }
      if (
        this.bench &&
        typeof command.value === 'number' &&
        command.value > 0 &&
        command.key === 'rayCount'
      ) {
        this.bench.setRaySettings({ rayCount: Math.round(command.value) });
      }
      if (
        this.tank &&
        (command.key === 'waveSpeed' || command.key === 'tankSize' || command.key === 'gridSize')
      ) {
        this.build(doc);
      }
      this.cached = this.buildDiagnostics(0);
      void waveformSamples;
      void spectrumMagnitude;
      return { ok: true, messageKey: null };
    }
    return { ok: true, messageKey: null };
  }

  setWaveToolEnabled(id: string, enabled: boolean): boolean {
    if (this.tank) {
      const ok = this.tank.updateSource(id, { enabled });
      if (ok) {
        this.cached = this.buildDiagnostics(0);
        return true;
      }
    }
    if (this.bench) {
      const comp = this.bench.components.find((c) => c.id === id);
      if (comp) {
        comp.enabled = enabled;
        const ok = this.bench.updateComponent(id, { enabled });
        if (ok) this.cached = this.buildDiagnostics(0);
        return ok;
      }
    }
    return false;
  }
}
