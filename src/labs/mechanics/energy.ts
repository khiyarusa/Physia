import { MECHANICS_CONFIG } from '../../config/mechanics';
import type { SceneDocument } from '../../sim/ir';
import type { MechanicsDiagnostics } from '../../sim/solvers';

export type Vec3 = readonly [number, number, number];

export interface BodyEnergy {
  readonly id: string;
  readonly mass: number;
  readonly keTrans: number;
  readonly keRot: number;
  readonly ke: number;
  readonly peGrav: number;
  readonly total: number;
}

export interface EnergyBreakdown {
  readonly bodies: readonly BodyEnergy[];
  readonly byId: ReadonlyMap<string, BodyEnergy>;
  readonly system: {
    readonly ke: number;
    readonly peGrav: number;
    readonly peSpring: number;
    readonly total: number;
    readonly lost: number;
    readonly input: number;
    readonly driftRatio: number;
    readonly driftAmber: boolean;
  };
}

export function computeEnergy(
  doc: SceneDocument,
  transforms: ReadonlyMap<
    string,
    { readonly position: Vec3; readonly quaternion: readonly [number, number, number, number] }
  >,
  diagnostics: MechanicsDiagnostics | null,
  options?: {
    readonly datumY?: number;
    readonly startEnergy?: number | null;
  },
): EnergyBreakdown {
  const datumY = options?.datumY ?? MECHANICS_CONFIG.energy.datumY;
  const gravity = doc.environment.gravity;
  const g = Math.hypot(gravity[0], gravity[1], gravity[2]);
  const bodies: BodyEnergy[] = [];
  const byId = new Map<string, BodyEnergy>();
  let systemKe = 0;
  let systemPe = 0;
  for (const body of diagnostics?.bodies ?? []) {
    if (body.bodyType !== 'dynamic') {
      continue;
    }
    const transform = transforms.get(body.entityId);
    const y = transform?.position[1] ?? 0;
    const keTrans = body.keTrans ?? 0;
    const keRot = body.keRot ?? 0;
    const ke = keTrans + keRot;
    // Uniform-field PE relative to the floor datum; g sign comes from gravity.y.
    const peGrav = body.mass * g * (y - datumY);
    const entry: BodyEnergy = {
      id: body.entityId,
      mass: body.mass,
      keTrans,
      keRot,
      ke,
      peGrav,
      total: ke + peGrav,
    };
    bodies.push(entry);
    byId.set(entry.id, entry);
    systemKe += ke;
    systemPe += peGrav;
  }
  let peSpring = 0;
  for (const constraint of doc.constraints) {
    if (constraint.type !== 'spring') {
      continue;
    }
    const a = transforms.get(constraint.a);
    const b = transforms.get(constraint.b);
    if (!a || !b) {
      continue;
    }
    const dx = b.position[0] - a.position[0];
    const dy = b.position[1] - a.position[1];
    const dz = b.position[2] - a.position[2];
    const distance = Math.hypot(dx, dy, dz);
    const rest = constraint.restLength ?? distance;
    const k = constraint.stiffness ?? 0;
    peSpring += 0.5 * k * (distance - rest) * (distance - rest);
  }
  const total = systemKe + systemPe + peSpring;
  const lost = diagnostics?.lostEnergyJ ?? 0;
  const input = diagnostics?.inputEnergyJ ?? 0;
  const startEnergy = options?.startEnergy ?? null;
  const baseline =
    startEnergy === null ? Math.max(1, Math.abs(total)) : Math.max(1, Math.abs(startEnergy));
  const driftRatio = startEnergy === null ? 0 : (total + lost - input - startEnergy) / baseline;
  return {
    bodies,
    byId,
    system: {
      ke: systemKe,
      peGrav: systemPe,
      peSpring,
      total,
      lost,
      input,
      driftRatio,
      driftAmber: Math.abs(driftRatio) > MECHANICS_CONFIG.energy.amberDriftRatio,
    },
  };
}
