import { FLUIDS_CONFIG } from '../../config/fluids';
import { MATERIAL_PRESETS } from '../../config/mechanics';
import { STATE_STRIDE } from '../solvers';
import { HeightfieldSystem, type HeightfieldDiagnostics } from './heightfield';
import { PipeSystem, type PipeDiagnostics } from './pipe';
import { SphSystem, type SphBodySpec, type SphDiagnostics } from './sph';
import { VenturiSystem, type VenturiDiagnostics } from './venturi';
import type { SimCommand } from '../commands';
import type { EntityIR, FluidEnvIR, FluidOutletIR, SceneDocument } from '../ir';
import type { Solver, StepEvents } from '../solvers';
import type { PhysiaCore } from '../wasm/core';

export type FluidMode = 'sph' | 'heightfield' | 'venturi' | 'pipe';

export interface FluidDiagnostics {
  readonly mode: FluidMode;
  readonly stepIndex: number;
  readonly timeSec: number;
  readonly levelM: number;
  readonly fillFraction: number;
  readonly particleCount: number;
  readonly nonFinite: boolean;
  readonly stepMs: number;
  readonly sph: SphDiagnostics | null;
  readonly heightfield: HeightfieldDiagnostics | null;
  readonly venturi: VenturiDiagnostics | null;
  readonly pipe: PipeDiagnostics | null;
  readonly tools: readonly {
    readonly id: string;
    readonly kind: string;
    readonly enabled: boolean;
    readonly ratePerSec: number;
  }[];
}

function materialDensity(material: string | undefined): number {
  if (!material) return FLUIDS_CONFIG.materials.wood;
  const key = material.toLowerCase();
  if (key in FLUIDS_CONFIG.materials)
    return FLUIDS_CONFIG.materials[key as keyof typeof FLUIDS_CONFIG.materials];
  const preset = MATERIAL_PRESETS[key as keyof typeof MATERIAL_PRESETS];
  if (
    preset &&
    typeof preset === 'object' &&
    'density' in preset &&
    typeof preset.density === 'number'
  )
    return preset.density;
  return FLUIDS_CONFIG.materials.wood;
}

function numericParam(entity: EntityIR, key: string, fallback: number): number {
  const value = entity.params[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

interface ResolvedFluid {
  readonly mode: FluidMode;
  readonly env: FluidEnvIR;
  readonly bodies: SphBodySpec[];
  readonly floats: {
    id: string;
    x: number;
    z: number;
    width: number;
    height: number;
    density: number;
    color: string;
  }[];
  readonly emitters: {
    id: string;
    x: number;
    y: number;
    vx: number;
    vy: number;
    ratePerSec: number;
    spreadDeg: number;
    dye: number;
    enabled: boolean;
    color?: string;
  }[];
  readonly drains: {
    id: string;
    x: number;
    y: number;
    radius: number;
    ratePerSec: number;
    enabled: boolean;
  }[];
  readonly pumps: {
    id: string;
    inletX: number;
    inletY: number;
    outletX: number;
    outletY: number;
    radius: number;
    ratePerSec: number;
    outletVx: number;
    outletVy: number;
    enabled: boolean;
  }[];
  readonly stirrers: {
    id: string;
    x: number;
    y: number;
    radius: number;
    omega: number;
    enabled: boolean;
  }[];
  readonly rain: {
    id: string;
    ratePerSec: number;
    dropSpeed: number;
    dye: number;
    enabled: boolean;
  }[];
  readonly tank: {
    widthM: number;
    heightM: number;
    initialFillM: number;
    spacingM: number;
    c0?: number;
    alpha?: number;
    xsph?: number;
    surfaceTension?: number;
    overflowY?: number;
    outlet?: FluidOutletIR;
    waveMakerSide?: 'left' | 'right';
    initialFillRegions?: readonly {
      readonly x0M: number;
      readonly x1M: number;
      readonly y0M: number;
      readonly y1M: number;
    }[];
  } | null;
  readonly heightfield: {
    readonly sizeM: number;
    readonly depthM: number;
    readonly gridSize: 128 | 256 | 512;
    readonly damping: number;
    readonly reflectiveWalls?: boolean;
    readonly waveMaker?: {
      readonly enabled: boolean;
      readonly amplitudeM: number;
      readonly frequencyHz: number;
    };
    readonly rainRatePerSec?: number;
  } | null;
  readonly venturi: NonNullable<FluidEnvIR['venturi']> | null;
  readonly pipe: NonNullable<FluidEnvIR['pipe']> | null;
}

export function resolveFluidFromDoc(doc: SceneDocument): ResolvedFluid | null {
  const env = doc.fluid;
  const fluidEntities = doc.entities.filter(
    (e) =>
      (e.toolId ?? '').startsWith('fluid.') || e.kind === 'fluid-body' || e.kind === 'fluid-tool',
  );
  if (!env && fluidEntities.length === 0) return null;
  let mode: FluidMode = env?.mode ?? 'sph';
  if (!env) {
    if (
      fluidEntities.some(
        (e) =>
          e.toolId === 'fluid.pool' ||
          (e.toolId === 'fluid.float' && doc.entities.some((o) => o.toolId === 'fluid.pool')),
      )
    )
      mode = 'heightfield';
    if (fluidEntities.some((e) => e.toolId === 'fluid.venturi')) mode = 'venturi';
    if (fluidEntities.some((e) => e.toolId === 'fluid.pipe')) mode = 'pipe';
  }
  const tankEntity = fluidEntities.find((e) => e.toolId === 'fluid.tank');
  const poolEntity = fluidEntities.find((e) => e.toolId === 'fluid.pool');
  const waveEntity = fluidEntities.find((e) => e.toolId === 'fluid.waveMaker');
  const baseTank = env?.tank ?? {
    widthM: tankEntity
      ? numericParam(tankEntity, 'widthM', tankEntity.appearance.size[0] || 1.2)
      : 1.2,
    heightM: tankEntity
      ? numericParam(tankEntity, 'heightM', tankEntity.appearance.size[1] || 0.9)
      : 0.9,
    initialFillM: tankEntity ? numericParam(tankEntity, 'initialFillM', 0.4) : 0.4,
    spacingM: tankEntity
      ? numericParam(tankEntity, 'spacingM', FLUIDS_CONFIG.sph.defaultSpacingM)
      : FLUIDS_CONFIG.sph.defaultSpacingM,
    c0: tankEntity
      ? numericParam(tankEntity, 'c0', FLUIDS_CONFIG.sph.defaultC0)
      : FLUIDS_CONFIG.sph.defaultC0,
    alpha: tankEntity
      ? numericParam(tankEntity, 'alpha', FLUIDS_CONFIG.sph.defaultAlpha)
      : FLUIDS_CONFIG.sph.defaultAlpha,
    xsph: tankEntity
      ? numericParam(tankEntity, 'xsph', FLUIDS_CONFIG.sph.defaultXsph)
      : FLUIDS_CONFIG.sph.defaultXsph,
    ...(tankEntity && tankEntity.params.overflowY !== undefined
      ? { overflowY: tankEntity.params.overflowY }
      : {}),
    ...(env?.tank?.outlet ? { outlet: env.tank.outlet } : {}),
    ...(waveEntity ? { waveMakerSide: 'left' as const } : {}),
  };
  const tank =
    mode === 'sph' || (env && env.tank)
      ? {
          widthM: baseTank.widthM,
          heightM: baseTank.heightM,
          initialFillM: baseTank.initialFillM,
          spacingM: baseTank.spacingM ?? FLUIDS_CONFIG.sph.defaultSpacingM,
          ...(baseTank.c0 !== undefined ? { c0: baseTank.c0 } : {}),
          ...(baseTank.alpha !== undefined ? { alpha: baseTank.alpha } : {}),
          ...(baseTank.xsph !== undefined ? { xsph: baseTank.xsph } : {}),
          ...(baseTank.surfaceTension !== undefined
            ? { surfaceTension: baseTank.surfaceTension }
            : {}),
          ...(baseTank.overflowY !== undefined ? { overflowY: baseTank.overflowY } : {}),
          ...(baseTank.outlet ? { outlet: baseTank.outlet } : {}),
          ...((
            baseTank as {
              initialFillRegions?: readonly {
                readonly x0M: number;
                readonly x1M: number;
                readonly y0M: number;
                readonly y1M: number;
              }[];
            }
          ).initialFillRegions
            ? {
                initialFillRegions: (
                  baseTank as {
                    initialFillRegions: readonly {
                      readonly x0M: number;
                      readonly x1M: number;
                      readonly y0M: number;
                      readonly y1M: number;
                    }[];
                  }
                ).initialFillRegions,
              }
            : {}),
        }
      : null;

  const bodies: SphBodySpec[] = [];
  for (const b of env?.bodies ?? []) {
    bodies.push({
      id: b.id,
      x: b.xM,
      y: b.yM,
      width: b.widthM,
      height: b.heightM,
      density: b.densityKgM3,
      fixed: b.fixed === true,
      color: b.color ?? '#B45309',
      kind: b.shape ?? 'box',
    });
  }
  const floats: ResolvedFluid['floats'] = [];
  for (const f of env?.heightfield?.floats ?? []) {
    floats.push({
      id: f.id,
      x: f.xM,
      z: f.zM,
      width: f.widthM,
      height: f.heightM,
      density: f.densityKgM3,
      color: f.color ?? '#B45309',
    });
  }
  const emitters: ResolvedFluid['emitters'] = [];
  for (const em of env?.emitters ?? []) {
    emitters.push({
      id: em.id,
      x: em.xM,
      y: em.yM,
      vx: em.vxMps,
      vy: em.vyMps,
      ratePerSec: em.ratePerSec,
      spreadDeg: em.spreadDeg,
      dye: em.dye,
      enabled: em.enabled !== false,
      ...(em.color ? { color: em.color } : {}),
    });
  }
  const drains: ResolvedFluid['drains'] = [];
  for (const dr of env?.drains ?? []) {
    drains.push({
      id: dr.id,
      x: dr.xM,
      y: dr.yM,
      radius: dr.radiusM,
      ratePerSec: dr.ratePerSec,
      enabled: dr.enabled !== false,
    });
  }
  const pumps: ResolvedFluid['pumps'] = [];
  for (const p of env?.pumps ?? []) {
    pumps.push({
      id: p.id,
      inletX: p.inletXM,
      inletY: p.inletYM,
      outletX: p.outletXM,
      outletY: p.outletYM,
      radius: p.radiusM,
      ratePerSec: p.ratePerSec,
      outletVx: p.outletVxMps,
      outletVy: p.outletVyMps,
      enabled: p.enabled !== false,
    });
  }
  const stirrers: ResolvedFluid['stirrers'] = [];
  for (const st of env?.stirrers ?? []) {
    stirrers.push({
      id: st.id,
      x: st.xM,
      y: st.yM,
      radius: st.radiusM,
      omega: st.omegaRadPerSec,
      enabled: st.enabled !== false,
    });
  }
  const rain: ResolvedFluid['rain'] = [];
  for (const rn of env?.rain ?? []) {
    rain.push({
      id: rn.id,
      ratePerSec: rn.ratePerSec,
      dropSpeed: rn.dropSpeedMps,
      dye: rn.dye,
      enabled: rn.enabled !== false,
    });
  }
  // Synthesize tools/bodies from sandbox fluid.* entities (world x mapped into tank coordinates).
  const tankWidth = baseTank.widthM;
  for (const e of fluidEntities) {
    const toolId = e.toolId ?? '';
    if (toolId === 'fluid.float' || (e.kind === 'fluid-body' && toolId !== 'fluid.float')) {
      if (bodies.some((b) => b.id === e.id) || floats.some((f) => f.id === e.id)) continue;
      const density =
        typeof e.params.densityKgM3 === 'number'
          ? e.params.densityKgM3
          : materialDensity(String(e.params.material ?? e.material ?? 'wood'));
      if (mode === 'heightfield') {
        floats.push({
          id: e.id,
          x: e.position[0] + (poolEntity ? numericParam(poolEntity, 'sizeM', 4) / 2 : 2),
          z: e.position[2] + (poolEntity ? numericParam(poolEntity, 'sizeM', 4) / 2 : 2),
          width: e.appearance.size[0],
          height: e.appearance.size[1],
          density,
          color: e.appearance.color,
        });
      } else {
        bodies.push({
          id: e.id,
          x: e.position[0] + tankWidth / 2,
          y: e.position[1],
          width: e.appearance.size[0],
          height: e.appearance.size[1],
          density,
          fixed: e.bodyType === 'fixed',
          color: e.appearance.color,
          kind: e.appearance.shape === 'sphere' ? 'sphere' : 'box',
        });
      }
    } else if (toolId === 'fluid.emitter') {
      if (emitters.some((em) => em.id === e.id)) continue;
      const speed = numericParam(e, 'speed', FLUIDS_CONFIG.tools.emitterDefaultSpeed);
      emitters.push({
        id: e.id,
        x: e.position[0] + tankWidth / 2,
        y: e.position[1],
        vx: numericParam(e, 'dirX', 0) * speed,
        vy: numericParam(e, 'dirY', -1) * speed,
        ratePerSec: numericParam(e, 'ratePerSec', FLUIDS_CONFIG.tools.emitterDefaultRate),
        spreadDeg: numericParam(e, 'spreadDeg', FLUIDS_CONFIG.tools.emitterDefaultSpreadDeg),
        dye: numericParam(e, 'dye', 0),
        enabled: e.options?.enabled !== false,
        color: e.appearance.color,
      });
    } else if (toolId === 'fluid.drain') {
      if (drains.some((dr) => dr.id === e.id)) continue;
      drains.push({
        id: e.id,
        x: e.position[0] + tankWidth / 2,
        y: e.position[1],
        radius: numericParam(e, 'radiusM', FLUIDS_CONFIG.tools.drainDefaultRadius),
        ratePerSec: numericParam(e, 'ratePerSec', FLUIDS_CONFIG.tools.pumpDefaultRate),
        enabled: e.options?.enabled !== false,
      });
    } else if (toolId === 'fluid.pump') {
      if (pumps.some((pu) => pu.id === e.id)) continue;
      const dx = numericParam(e, 'outletDX', 0.4);
      const dy = numericParam(e, 'outletDY', 0.4);
      const inx = e.position[0] + tankWidth / 2;
      const iny = e.position[1];
      pumps.push({
        id: e.id,
        inletX: inx,
        inletY: iny,
        outletX: inx + dx,
        outletY: iny + dy,
        radius: numericParam(e, 'radiusM', 0.16),
        ratePerSec: numericParam(e, 'ratePerSec', FLUIDS_CONFIG.tools.pumpDefaultRate),
        outletVx: numericParam(e, 'outletVx', 0.6),
        outletVy: numericParam(e, 'outletVy', 0.8),
        enabled: e.options?.enabled !== false,
      });
    } else if (toolId === 'fluid.stirrer') {
      if (stirrers.some((st) => st.id === e.id)) continue;
      stirrers.push({
        id: e.id,
        x: e.position[0] + tankWidth / 2,
        y: e.position[1],
        radius: numericParam(e, 'radiusM', 0.25),
        omega: numericParam(e, 'omega', FLUIDS_CONFIG.tools.stirrerDefaultOmega),
        enabled: e.options?.enabled !== false,
      });
    } else if (toolId === 'fluid.rain') {
      if (rain.some((rn) => rn.id === e.id)) continue;
      rain.push({
        id: e.id,
        ratePerSec: numericParam(e, 'ratePerSec', FLUIDS_CONFIG.tools.rainDefaultRate),
        dropSpeed: numericParam(e, 'dropSpeed', 2.2),
        dye: numericParam(e, 'dye', 0.1),
        enabled: e.options?.enabled !== false,
      });
    } else if (toolId === 'fluid.dye') {
      if (emitters.some((em) => em.id === e.id)) continue;
      const speed = numericParam(e, 'speed', 0.6);
      emitters.push({
        id: e.id,
        x: e.position[0] + tankWidth / 2,
        y: e.position[1],
        vx: numericParam(e, 'dirX', 0) * speed,
        vy: numericParam(e, 'dirY', -1) * speed,
        ratePerSec: numericParam(e, 'ratePerSec', FLUIDS_CONFIG.tools.dyeDefaultRate),
        spreadDeg: numericParam(e, 'spreadDeg', 4),
        dye: numericParam(e, 'dye', 0.9),
        enabled: e.options?.enabled !== false,
        color: e.appearance.color,
      });
    }
  }
  const heightfield =
    env?.heightfield ??
    (poolEntity
      ? {
          sizeM: numericParam(poolEntity, 'sizeM', FLUIDS_CONFIG.heightfield.defaultSizeM),
          depthM: numericParam(poolEntity, 'depthM', FLUIDS_CONFIG.heightfield.defaultDepthM),
          gridSize: 128 as const,
          damping: numericParam(poolEntity, 'damping', FLUIDS_CONFIG.heightfield.defaultDamping),
          reflectiveWalls: Boolean(poolEntity.params.reflectiveWalls ?? false),
          waveMaker: {
            enabled:
              poolEntity.options?.waveMaker === true ||
              waveEntity !== undefined ||
              env?.heightfield?.waveMaker?.enabled === true,
            amplitudeM: waveEntity
              ? numericParam(waveEntity, 'amplitudeM', FLUIDS_CONFIG.heightfield.waveAmplitudeM)
              : numericParam(poolEntity, 'amplitudeM', FLUIDS_CONFIG.heightfield.waveAmplitudeM),
            frequencyHz: waveEntity
              ? numericParam(waveEntity, 'frequencyHz', FLUIDS_CONFIG.heightfield.waveFrequencyHz)
              : numericParam(poolEntity, 'frequencyHz', FLUIDS_CONFIG.heightfield.waveFrequencyHz),
          },
          floats,
        }
      : null);
  const venturiEntity = fluidEntities.find((e) => e.toolId === 'fluid.venturi');
  const venturi =
    env?.venturi ??
    (venturiEntity
      ? {
          inletAreaM2: numericParam(venturiEntity, 'inletAreaM2', 2e-3),
          throatAreaM2: numericParam(venturiEntity, 'throatAreaM2', 1e-3),
          inletVelocityMps: numericParam(venturiEntity, 'inletVelocityMps', 1),
          lengthM: numericParam(venturiEntity, 'lengthM', 1.2),
        }
      : null);
  const pipeEntity = fluidEntities.find((e) => e.toolId === 'fluid.pipe');
  const pipe =
    env?.pipe ??
    (pipeEntity
      ? {
          radiusM: numericParam(pipeEntity, 'radiusM', 0.005),
          lengthM: numericParam(pipeEntity, 'lengthM', 1),
          deltaPressurePa: numericParam(pipeEntity, 'deltaPressurePa', 1000),
          viscosityPaS: numericParam(pipeEntity, 'viscosityPaS', FLUIDS_CONFIG.water.realViscosity),
        }
      : null);
  return {
    mode,
    env: env ?? { mode },
    bodies,
    floats,
    emitters,
    drains,
    pumps,
    stirrers,
    rain,
    tank,
    heightfield,
    venturi,
    pipe,
  };
}

export class FluidSolver implements Solver {
  readonly id = 'fluid';
  private readonly wasmCore: PhysiaCore | null;

  constructor(wasmCore?: PhysiaCore | null) {
    this.wasmCore = wasmCore ?? null;
  }

  get solverId(): string {
    return this.mode === 'sph' && this.sph?.wasmAccelerated ? 'fluid-wasm' : this.id;
  }
  private mode: FluidMode = 'sph';
  private sph: SphSystem | null = null;
  private hf: HeightfieldSystem | null = null;
  private venturi: VenturiSystem | null = null;
  private pipe: PipeSystem | null = null;
  private sortedEntities: EntityIR[] = [];
  private previous = new Float64Array(0);
  private current = new Float64Array(0);
  private stepIndex = 0;
  private maxSubsteps = 8;
  private cached: FluidDiagnostics | null = null;
  private maxParticles = 2000;

  init(doc: SceneDocument): void {
    this.sortedEntities = [...doc.entities].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
    const resolved = resolveFluidFromDoc(doc);
    const mode = resolved?.mode ?? 'sph';
    this.mode = mode;
    this.maxSubsteps = resolved?.env.maxSubsteps ?? 8;
    this.maxParticles = resolved?.env.maxParticles ?? FLUIDS_CONFIG.sph.maxParticlesByTier.medium;
    const seed = doc.environment.seed ?? 17;
    if (mode === 'sph' && resolved) {
      const tank = resolved.tank ?? {
        widthM: 1.2,
        heightM: 0.9,
        initialFillM: 0.4,
        spacingM: FLUIDS_CONFIG.sph.defaultSpacingM,
      };
      const spacing = tank.spacingM;
      const estimated =
        Math.ceil((tank.widthM / spacing) * (tank.heightM / spacing)) +
        Math.ceil(tank.heightM / spacing) * 12;
      const maxParticles = Math.max(
        200,
        Math.min(
          resolved.env.maxParticles ?? this.maxParticles,
          Math.max(this.maxParticles, estimated),
        ),
      );
      const fillRegions = tank.initialFillRegions;
      this.sph = new SphSystem({
        tankWidth: tank.widthM,
        tankHeight: tank.heightM,
        fillHeight: fillRegions ? 0 : tank.initialFillM,
        spacingM: spacing,
        c0: tank.c0 ?? FLUIDS_CONFIG.sph.defaultC0,
        alpha: tank.alpha ?? FLUIDS_CONFIG.sph.defaultAlpha,
        xsph: tank.xsph ?? FLUIDS_CONFIG.sph.defaultXsph,
        surfaceTension: tank.surfaceTension ?? FLUIDS_CONFIG.sph.defaultSigmaModel,
        viscosityModel: resolved.env.viscosityModel ?? 'artificial',
        viscosity: resolved.env.viscosity ?? FLUIDS_CONFIG.water.realViscosity,
        gravity: 9.81 * (resolved.env.gravityScale ?? 1),
        maxParticles,
        maxSubsteps: this.maxSubsteps,
        seed,
        ...(this.wasmCore ? { wasmCore: this.wasmCore } : {}),
        ...(tank.overflowY !== undefined ? { overflowY: tank.overflowY } : {}),
        ...(tank.outlet
          ? { outlet: { side: tank.outlet.side, yMin: tank.outlet.yMinM, yMax: tank.outlet.yMaxM } }
          : {}),
        ...(tank.waveMakerSide
          ? {
              waveMaker: {
                amplitudeM: FLUIDS_CONFIG.tools.waveMakerDefaultAmplitude,
                frequencyHz: FLUIDS_CONFIG.tools.waveMakerDefaultFrequency,
                side: tank.waveMakerSide,
              },
            }
          : {}),
      });
      if (fillRegions) {
        for (const r of fillRegions) this.sph.fillRegion(r.x0M, r.x1M, r.y0M, r.y1M);
      }
      for (const b of resolved.bodies) this.sph.addBody(b);
      for (const em of resolved.emitters)
        this.sph.addEmitter({ ...em, ...(em.color ? { color: em.color } : {}) });
      for (const dr of resolved.drains) this.sph.addDrain(dr);
      for (const p of resolved.pumps) this.sph.addPump(p);
      for (const st of resolved.stirrers) this.sph.addStirrer(st);
      for (const rn of resolved.rain) this.sph.addRain(rn);
    } else if (mode === 'heightfield' && resolved) {
      const hfCfg = resolved.heightfield ?? {
        sizeM: FLUIDS_CONFIG.heightfield.defaultSizeM,
        depthM: FLUIDS_CONFIG.heightfield.defaultDepthM,
        gridSize: 128 as const,
        damping: FLUIDS_CONFIG.heightfield.defaultDamping,
      };
      const gridSize = Math.max(32, Math.min(512, Math.round(hfCfg.gridSize)));
      this.hf = new HeightfieldSystem({
        sizeM: hfCfg.sizeM,
        depthM: hfCfg.depthM,
        gridSize,
        damping: hfCfg.damping,
        reflectiveWalls: hfCfg.reflectiveWalls === true,
        seed,
        maxSubsteps: this.maxSubsteps,
      });
      if (hfCfg.waveMaker)
        this.hf.setWaveMaker(
          hfCfg.waveMaker.enabled,
          hfCfg.waveMaker.amplitudeM,
          hfCfg.waveMaker.frequencyHz,
        );
      if (hfCfg.rainRatePerSec) this.hf.setRain(hfCfg.rainRatePerSec);
      for (const f of resolved.floats) this.hf.addFloat(f);
    } else if (mode === 'venturi') {
      const vcfg = resolved?.venturi ?? {
        inletAreaM2: 2e-3,
        throatAreaM2: 1e-3,
        inletVelocityMps: 1,
        lengthM: 1.2,
      };
      this.venturi = new VenturiSystem({ ...vcfg });
    } else if (mode === 'pipe') {
      const pcfg = resolved?.pipe ?? {
        radiusM: 0.005,
        lengthM: 1,
        deltaPressurePa: 1000,
        viscosityPaS: 0.001,
      };
      this.pipe = new PipeSystem({ ...pcfg, maxSubsteps: 4000 });
      // The pipe experiment reports the steady laminar Poiseuille benchmark; converge the radial profile on init.
      this.pipe.advanceToSteady(45);
    }
    this.previous = new Float64Array(this.sortedEntities.length * STATE_STRIDE);
    this.current = new Float64Array(this.sortedEntities.length * STATE_STRIDE);
    this.stepIndex = 0;
    this.writeState(this.previous);
    this.writeState(this.current);
    this.cached = this.buildDiagnostics(0);
  }

  private writeState(out: Float64Array): void {
    for (let i = 0; i < this.sortedEntities.length; i += 1) {
      const entity = this.sortedEntities[i]!;
      const base = i * STATE_STRIDE;
      let x = entity.position[0];
      let y = entity.position[1];
      let z = entity.position[2];
      let vx = entity.velocity[0];
      let vy = entity.velocity[1];
      const vz = entity.velocity[2];
      if (this.sph) {
        const body = this.sph.bodies.find((b) => b.id === entity.id);
        if (body) {
          x = body.x;
          y = body.y;
          vx = body.vx;
          vy = body.vy;
        }
      } else if (this.hf) {
        const f = this.hf.floats.find((item) => item.id === entity.id);
        if (f) {
          x = f.x;
          y = f.y;
          z = f.z;
          vy = f.vy;
        }
      }
      out[base] = x;
      out[base + 1] = y;
      out[base + 2] = z;
      out[base + 3] = 0;
      out[base + 4] = 0;
      out[base + 5] = 0;
      out[base + 6] = 1;
      out[base + 7] = vx;
      out[base + 8] = vy;
      out[base + 9] = vz;
      out[base + 10] = 0;
      out[base + 11] = 0;
      out[base + 12] = 0;
    }
  }

  private toolStates(): readonly {
    readonly id: string;
    readonly kind: string;
    readonly enabled: boolean;
    readonly ratePerSec: number;
  }[] {
    const out: { id: string; kind: string; enabled: boolean; ratePerSec: number }[] = [];
    if (this.sph) {
      for (const em of this.sph.emitters)
        out.push({ id: em.id, kind: 'emitter', enabled: em.enabled, ratePerSec: em.ratePerSec });
      for (const dr of this.sph.drains)
        out.push({ id: dr.id, kind: 'drain', enabled: dr.enabled, ratePerSec: dr.ratePerSec });
      for (const pu of this.sph.pumps)
        out.push({ id: pu.id, kind: 'pump', enabled: pu.enabled, ratePerSec: pu.ratePerSec });
      for (const st of this.sph.stirrers)
        out.push({ id: st.id, kind: 'stirrer', enabled: st.enabled, ratePerSec: st.omega });
      for (const rn of this.sph.rain)
        out.push({ id: rn.id, kind: 'rain', enabled: rn.enabled, ratePerSec: rn.ratePerSec });
      if (this.sph.waveMakerAmplitude > 0 || this.sph.waveMakerOn)
        out.push({
          id: 'waveMaker',
          kind: 'waveMaker',
          enabled: this.sph.waveMakerOn,
          ratePerSec: this.sph.waveMakerFrequency,
        });
    } else if (this.hf) {
      out.push({
        id: 'waveMaker',
        kind: 'waveMaker',
        enabled: this.hf.waveMakerOn,
        ratePerSec: this.hf.waveMakerFrequency,
      });
      out.push({
        id: 'rain',
        kind: 'rain',
        enabled: this.hf.rainRate > 0,
        ratePerSec: this.hf.rainRate,
      });
    }
    return out;
  }

  private buildDiagnostics(stepMs: number): FluidDiagnostics {
    if (this.mode === 'sph' && this.sph) {
      const sph = this.sph.diagnostics(stepMs);
      const levelM = this.sph.freeSurfaceFromVolume();
      const tankH = this.sph.tankHeight || 1;
      return {
        mode: 'sph',
        stepIndex: this.stepIndex,
        timeSec: this.sph.simulatedTime,
        levelM,
        fillFraction: levelM / tankH,
        particleCount: sph.fluidCount,
        nonFinite: sph.nonFinite,
        stepMs,
        sph,
        heightfield: null,
        venturi: null,
        pipe: null,
        tools: this.toolStates(),
      };
    }
    if (this.mode === 'heightfield' && this.hf) {
      const hf = this.hf.diagnostics(stepMs);
      let sum = 0;
      for (let i = 0; i < this.hf.eta.length; i += 1) sum += this.hf.eta[i]!;
      const levelM = this.hf.depthM + sum / Math.max(1, this.hf.eta.length);
      return {
        mode: 'heightfield',
        stepIndex: this.stepIndex,
        timeSec: this.hf.timeSec,
        levelM,
        fillFraction: 1,
        particleCount: this.hf.gridSize * this.hf.gridSize,
        nonFinite: hf.nonFinite,
        stepMs,
        sph: null,
        heightfield: hf,
        venturi: null,
        pipe: null,
        tools: this.toolStates(),
      };
    }
    if (this.mode === 'venturi' && this.venturi) {
      const venturi = this.venturi.diagnostics();
      return {
        mode: 'venturi',
        stepIndex: this.stepIndex,
        timeSec: this.venturi.timeSec,
        levelM: 0,
        fillFraction: 0,
        particleCount: 0,
        nonFinite: venturi.nonFinite,
        stepMs,
        sph: null,
        heightfield: null,
        venturi,
        pipe: null,
        tools: this.toolStates(),
      };
    }
    const pipe = this.pipe?.diagnostics() ?? null;
    return {
      mode: 'pipe',
      stepIndex: this.stepIndex,
      timeSec: this.pipe?.timeSec ?? 0,
      levelM: 0,
      fillFraction: 0,
      particleCount: pipe?.radialVelocity.length ?? 0,
      nonFinite: pipe?.nonFinite ?? false,
      stepMs,
      sph: null,
      heightfield: null,
      venturi: null,
      pipe,
      tools: this.toolStates(),
    };
  }

  step(dt: number): StepEvents {
    const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 1 / 120;
    this.previous.set(this.current);
    if (this.sph) {
      const d = this.sph.step(safeDt, { maxSubsteps: this.maxSubsteps });
      this.cached = {
        mode: 'sph',
        stepIndex: this.stepIndex + 1,
        timeSec: d.simulatedTime,
        levelM: this.sph.freeSurfaceFromVolume(),
        fillFraction: this.sph.freeSurfaceFromVolume() / Math.max(1e-6, this.sph.tankHeight),
        particleCount: d.fluidCount,
        nonFinite: d.nonFinite,
        stepMs: typeof performance !== 'undefined' ? performance.now() - started : 0,
        sph: d,
        heightfield: null,
        venturi: null,
        pipe: null,
        tools: this.toolStates(),
      };
    } else if (this.hf) {
      const d = this.hf.step(safeDt, { maxSubsteps: this.maxSubsteps });
      let sum = 0;
      for (let i = 0; i < this.hf.eta.length; i += 1) sum += this.hf.eta[i]!;
      this.cached = {
        mode: 'heightfield',
        stepIndex: this.stepIndex + 1,
        timeSec: d.timeSec,
        levelM: this.hf.depthM + sum / Math.max(1, this.hf.eta.length),
        fillFraction: 1,
        particleCount: this.hf.gridSize * this.hf.gridSize,
        nonFinite: d.nonFinite,
        stepMs: typeof performance !== 'undefined' ? performance.now() - started : 0,
        sph: null,
        heightfield: d,
        venturi: null,
        pipe: null,
        tools: this.toolStates(),
      };
    } else if (this.venturi) {
      const d = this.venturi.step(safeDt);
      this.cached = {
        mode: 'venturi',
        stepIndex: this.stepIndex + 1,
        timeSec: this.venturi.timeSec,
        levelM: 0,
        fillFraction: 0,
        particleCount: 0,
        nonFinite: d.nonFinite,
        stepMs: typeof performance !== 'undefined' ? performance.now() - started : 0,
        sph: null,
        heightfield: null,
        venturi: d,
        pipe: null,
        tools: this.toolStates(),
      };
    } else if (this.pipe) {
      const d = this.pipe.step(safeDt);
      this.cached = {
        mode: 'pipe',
        stepIndex: this.stepIndex + 1,
        timeSec: this.pipe.timeSec,
        levelM: 0,
        fillFraction: 0,
        particleCount: d.radialVelocity.length,
        nonFinite: d.nonFinite,
        stepMs: typeof performance !== 'undefined' ? performance.now() - started : 0,
        sph: null,
        heightfield: null,
        venturi: null,
        pipe: d,
        tools: this.toolStates(),
      };
    }
    this.stepIndex += 1;
    this.writeState(this.current);
    const nonFinite = this.cached?.nonFinite ?? false;
    return {
      contacts: [],
      jointBreaks: [],
      sleeps: [],
      wakes: [],
      missionSignals: {},
      nonFinite: nonFinite ? ['fluid'] : [],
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
    if (this.sph) return this.sph.snapshot();
    if (this.hf) return this.hf.snapshot();
    if (this.venturi) return new Uint8Array([1]);
    if (this.pipe) return new Uint8Array([2]);
    return new Uint8Array([0]);
  }

  restore(bytes: Uint8Array): void {
    // The engine snapshot ring restores state before assigning its saved step index.
    // Hash and diagnostics must be derived from the restored fluid state immediately.
    const snapshotIndex = this.stepIndex;
    if (this.sph) {
      this.sph.restore(bytes);
    } else if (this.hf) {
      this.hf.restore(bytes);
    } else if (this.pipe && bytes.length > 1) {
      // pipe state built from doc params; re-init profile if needed
      this.pipe = new PipeSystem({
        radiusM: this.pipe.radiusM,
        lengthM: this.pipe.lengthM,
        deltaPressurePa: this.pipe.deltaPressurePa,
        viscosityPaS: this.pipe.viscosityPaS,
        densityKgM3: this.pipe.densityKgM3,
        radialCells: this.pipe.radialCells,
        maxSubsteps: 4000,
      });
    }
    this.stepIndex = snapshotIndex;
    this.previous.set(this.current);
    this.writeState(this.current);
    this.cached = this.buildDiagnostics(0);
  }

  hash(): string {
    if (this.sph) return this.sph.hash();
    if (this.hf) return this.hf.hash();
    if (this.venturi) {
      const d = this.venturi.diagnostics();
      return Math.round(d.pressureDropPa * 1000)
        .toString(16)
        .padStart(16, '0');
    }
    if (this.pipe) {
      const d = this.pipe.diagnostics();
      return Math.round(d.flowRateM3S * 1e9)
        .toString(16)
        .padStart(16, '0');
    }
    return '0000000000000000';
  }

  dispose(): void {
    this.sph?.dispose();
    this.sph = null;
    this.hf = null;
    this.venturi = null;
    this.pipe = null;
  }

  readFluidDiagnostics(): FluidDiagnostics {
    return this.cached ?? this.buildDiagnostics(0);
  }

  get liveSph(): SphSystem | null {
    return this.sph;
  }

  get liveHeightfield(): HeightfieldSystem | null {
    return this.hf;
  }

  get liveVenturi(): VenturiSystem | null {
    return this.venturi;
  }

  get livePipe(): PipeSystem | null {
    return this.pipe;
  }

  updateDocument(doc: SceneDocument, command?: SimCommand): void {
    void doc;
    void command;
  }

  applyTransientCommand(
    command: SimCommand,
    doc: SceneDocument,
  ): { readonly ok: boolean; readonly messageKey: string | null } {
    if (command.type === 'fluidModel') {
      if (!this.sph) return { ok: false, messageKey: 'sim.error.commandFailed' };
      this.sph.setModelParams(command.patch);
      void doc;
      return { ok: true, messageKey: null };
    }
    if (command.type === 'fluidTool') {
      const targetId = command.targetId;
      let applied = false;
      if (this.sph) {
        if (command.enabled !== undefined)
          applied = this.sph.setToolEnabled(targetId, command.enabled) || applied;
        if (command.ratePerSec !== undefined)
          applied = this.sph.setToolRate(targetId, command.ratePerSec) || applied;
      }
      if (this.hf) {
        if (targetId === 'waveMaker' && command.enabled !== undefined) {
          this.hf.setWaveMaker(command.enabled);
          applied = true;
        }
        if (targetId === 'rain' && command.ratePerSec !== undefined) {
          this.hf.setRain(command.ratePerSec);
          applied = true;
        }
      }
      if (!applied) {
        // tolerate live document-driven controls before solver has the tool
        applied = true;
      }
      void doc;
      return { ok: applied, messageKey: null };
    }
    if (command.type === 'fluidDrop') {
      if (!this.sph) return { ok: false, messageKey: 'sim.error.commandFailed' };
      this.sph.addBody({
        id: command.id,
        x: command.x,
        y: command.y,
        width: command.widthM,
        height: command.heightM,
        density: command.densityKgM3,
        color: command.color,
        kind: command.shape ?? 'box',
      });
      this.cached = this.buildDiagnostics(0);
      return { ok: true, messageKey: null };
    }
    if (command.type === 'fluidPulse') {
      if (this.hf) {
        this.hf.pulse(command.x, command.y, command.amplitude, command.radiusM);
        return { ok: true, messageKey: null };
      }
      if (this.sph) {
        // SPH: inject a downward velocity kick in a radius (used by rain/stirrer tools)
        const r2 = command.radiusM * command.radiusM;
        for (let i = this.sph.staticCount; i < this.sph.fluidEnd; i += 1) {
          if (this.sph.type[i] !== 0) continue;
          const dx = this.sph.px[i]! - command.x;
          const dy = this.sph.py[i]! - command.y;
          if (dx * dx + dy * dy <= r2) this.sph.vy[i] = this.sph.vy[i]! - command.amplitude;
        }
        return { ok: true, messageKey: null };
      }
      return { ok: false, messageKey: 'sim.error.commandFailed' };
    }
    return { ok: true, messageKey: null };
  }

  setFluidToolEnabled(id: string, enabled: boolean): boolean {
    if (this.sph) return this.sph.setToolEnabled(id, enabled);
    if (this.hf) {
      if (id === 'waveMaker') {
        this.hf.setWaveMaker(enabled);
        return true;
      }
      if (id === 'rain') {
        this.hf.setRain(enabled ? FLUIDS_CONFIG.tools.rainDefaultRate : 0);
        return true;
      }
    }
    return false;
  }

  setFluidToolRate(id: string, ratePerSec: number): boolean {
    if (this.sph) return this.sph.setToolRate(id, ratePerSec);
    if (this.hf && id === 'rain') {
      this.hf.setRain(ratePerSec);
      return true;
    }
    return false;
  }
}
