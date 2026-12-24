import { MECHANICS_CONFIG } from '../../config/mechanics';
import { useI18n } from '../../i18n';
import type { ExperimentMeasurements } from '../../labs/mechanics/types';
import type { RendererHandle } from '../../render/types';
import type { SceneDocument } from '../../sim/ir';
import type { MechanicsDiagnostics } from '../../sim/solvers';

type Vec3 = readonly [number, number, number];

export interface OverlayForces {
  readonly gravity: Vec3;
  readonly contactTotal: Vec3;
  readonly contactNormal: Vec3;
  readonly contactFriction: Vec3;
  readonly applied: Vec3;
}

export interface GhostPreview {
  readonly screen: { readonly x: number; readonly y: number } | null;
  readonly radiusPx: number;
  readonly shape: 'sphere' | 'box';
  readonly overlap: boolean;
  readonly rotationDeg: number;
}

export interface PushArrow {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export interface GrabTether {
  readonly fromScreen: { readonly x: number; readonly y: number } | null;
  readonly targetScreen: { readonly x: number; readonly y: number } | null;
  readonly targetWorld: Vec3 | null;
}

export interface ImpactParticle {
  readonly id: number;
  readonly position: Vec3;
  readonly sizePx: number;
  readonly color: string;
  readonly kind: 'dust' | 'spark';
}

export interface ExplosionFlash {
  readonly id: number;
  readonly position: Vec3;
  readonly radiusM: number;
}

interface VectorArrowSpec {
  readonly id: string;
  readonly origin: Vec3;
  readonly vector: Vec3;
  readonly scale: number;
  readonly color: string;
  readonly label?: string;
}

interface OverlaysProps {
  readonly handle: RendererHandle;
  readonly doc: SceneDocument;
  readonly transforms: ReadonlyMap<
    string,
    {
      readonly position: Vec3;
      readonly quaternion: readonly [number, number, number, number];
    }
  >;
  readonly velocities: ReadonlyMap<string, Vec3>;
  readonly accelerations: ReadonlyMap<string, Vec3>;
  readonly diagnostics: MechanicsDiagnostics | null;
  readonly selectedId: string | null;
  readonly vectorsEnabled: boolean;
  readonly fbdEnabled: boolean;
  readonly colorBlindPalette: boolean;
  readonly reducedMotion: boolean;
  readonly forces: OverlayForces | null;
  readonly ghost: GhostPreview | null;
  readonly pushArrow: PushArrow | null;
  readonly grabTether: GrabTether | null;
  readonly particles: readonly ImpactParticle[];
  readonly flash: ExplosionFlash | null;
  readonly uiTick: number;
  readonly measurements: ExperimentMeasurements | null;
}

function projectVec(handle: RendererHandle, point: Vec3) {
  return handle.projectToScreen(point);
}

function addVec(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scaleVec(a: Vec3, k: number): Vec3 {
  return [a[0] * k, a[1] * k, a[2] * k];
}

function vecLength(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

function Arrow({
  handle,
  spec,
  maxLengthM,
}: {
  readonly handle: RendererHandle;
  readonly spec: VectorArrowSpec;
  readonly maxLengthM: number;
}) {
  const lengthWorld = vecLength(spec.vector) * spec.scale;
  if (!Number.isFinite(lengthWorld) || lengthWorld < 0.02) {
    return null;
  }
  const capped = lengthWorld > maxLengthM;
  const effectiveScale = capped ? (spec.scale * maxLengthM) / lengthWorld : spec.scale;
  const origin = projectVec(handle, spec.origin);
  const tipWorld = addVec(spec.origin, scaleVec(spec.vector, effectiveScale));
  const tip = projectVec(handle, tipWorld);
  if (!origin?.visible || !tip?.visible) {
    return null;
  }
  const dx = tip.x - origin.x;
  const dy = tip.y - origin.y;
  const lengthPx = Math.hypot(dx, dy);
  if (lengthPx < 5) {
    return null;
  }
  const ux = dx / lengthPx;
  const uy = dy / lengthPx;
  const head = Math.min(13, Math.max(7, lengthPx * 0.28));
  const bx = tip.x - ux * head;
  const by = tip.y - uy * head;
  const px = -uy * head * 0.55;
  const py = ux * head * 0.55;
  return (
    <g className="mech-arrow" data-arrow-id={spec.id}>
      <line
        x1={origin.x}
        y1={origin.y}
        x2={bx}
        y2={by}
        stroke={spec.color}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <polygon
        points={`${tip.x},${tip.y} ${bx + px},${by + py} ${bx - px},${by - py}`}
        fill={spec.color}
      />
      {spec.label ? (
        <text x={tip.x + 7} y={tip.y - 6} className="mech-arrow__label" fill={spec.color}>
          {spec.label}
        </text>
      ) : null}
      {capped ? (
        <text x={tip.x + 7} y={tip.y + 11} className="mech-arrow__overflow" fill={spec.color}>
          »
        </text>
      ) : null}
    </g>
  );
}

function JointLines({
  handle,
  doc,
  transforms,
  reducedMotion,
}: {
  readonly handle: RendererHandle;
  readonly doc: SceneDocument;
  readonly transforms: OverlaysProps['transforms'];
  readonly reducedMotion: boolean;
}) {
  return (
    <g className="mech-joints">
      {doc.constraints.map((constraint) => {
        const a = transforms.get(constraint.a);
        const b = transforms.get(constraint.b);
        if (!a || !b) {
          return null;
        }
        const pa = projectVec(handle, a.position);
        const pb = projectVec(handle, b.position);
        if (!pa?.visible || !pb?.visible) {
          return null;
        }
        if (constraint.type === 'spring') {
          const dx = pb.x - pa.x;
          const dy = pb.y - pa.y;
          const len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len;
          const ny = dx / len;
          const coils = reducedMotion ? 4 : 7;
          const amp = 7;
          const points: string[] = [`${pa.x},${pa.y}`];
          for (let i = 1; i <= coils; i += 1) {
            const t = i / (coils + 1);
            const side = i % 2 === 0 ? 1 : -1;
            points.push(`${pa.x + dx * t + nx * amp * side},${pa.y + dy * t + ny * amp * side}`);
          }
          points.push(`${pb.x},${pb.y}`);
          return (
            <polyline
              key={constraint.id}
              points={points.join(' ')}
              fill="none"
              stroke="#F97316"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          );
        }
        if (constraint.type === 'rope') {
          return (
            <line
              key={constraint.id}
              x1={pa.x}
              y1={pa.y}
              x2={pb.x}
              y2={pb.y}
              stroke="#A16207"
              strokeWidth="2"
              strokeDasharray="5 3"
            />
          );
        }
        if (constraint.type === 'hinge' || constraint.type === 'ball') {
          const cx = (pa.x + pb.x) / 2;
          const cy = (pa.y + pb.y) / 2;
          return (
            <g key={constraint.id}>
              <circle
                cx={cx}
                cy={cy}
                r="8"
                fill="rgba(148,163,184,0.85)"
                stroke="#334155"
                strokeWidth="2"
              />
              <circle cx={cx} cy={cy} r="2.5" fill="#F8FAFC" />
            </g>
          );
        }
        if (constraint.type === 'slider') {
          return (
            <line
              key={constraint.id}
              x1={pa.x}
              y1={pa.y}
              x2={pb.x}
              y2={pb.y}
              stroke="#64748B"
              strokeWidth="4"
              strokeLinecap="round"
            />
          );
        }
        if (constraint.type === 'fixed') {
          return (
            <rect
              key={constraint.id}
              x={(pa.x + pb.x) / 2 - 5}
              y={(pa.y + pb.y) / 2 - 5}
              width="10"
              height="10"
              fill="#94A3B8"
              stroke="#334155"
              strokeWidth="2"
            />
          );
        }
        return null;
      })}
    </g>
  );
}

export function Overlays({
  handle,
  doc,
  transforms,
  velocities,
  accelerations,
  diagnostics,
  selectedId,
  vectorsEnabled,
  fbdEnabled,
  colorBlindPalette,
  reducedMotion,
  forces,
  ghost,
  pushArrow,
  grabTether,
  particles,
  flash,
  measurements,
  uiTick,
}: OverlaysProps) {
  const { t } = useI18n();
  void uiTick;
  void measurements;
  const selectedEntity = doc.entities.find((entity) => entity.id === selectedId) ?? null;
  const selectedTransform = selectedId ? transforms.get(selectedId) : undefined;
  const selectedBody = diagnostics?.bodies.find((body) => body.entityId === selectedId);
  const selectedVelocity: Vec3 = selectedId ? (velocities.get(selectedId) ?? [0, 0, 0]) : [0, 0, 0];
  const selectedAccel: Vec3 = selectedId ? (accelerations.get(selectedId) ?? [0, 0, 0]) : [0, 0, 0];
  const arrowColors = colorBlindPalette
    ? MECHANICS_CONFIG.presentation.arrowColors.colorBlind
    : MECHANICS_CONFIG.presentation.arrowColors;
  const maxArrow = MECHANICS_CONFIG.overlays.maxArrowLengthM;

  const arrows: VectorArrowSpec[] = [];
  if (selectedTransform && selectedBody && selectedBody.bodyType === 'dynamic') {
    if (vectorsEnabled) {
      arrows.push({
        id: 'velocity',
        origin: selectedTransform.position,
        vector: selectedVelocity,
        scale: MECHANICS_CONFIG.overlays.velocityScaleM,
        color: arrowColors.velocity,
        label: t('mech.overlay.velocity'),
      });
      arrows.push({
        id: 'acceleration',
        origin: selectedTransform.position,
        vector: selectedAccel,
        scale: MECHANICS_CONFIG.overlays.accelerationScaleM,
        color: arrowColors.acceleration,
        label: t('mech.overlay.acceleration'),
      });
      arrows.push({
        id: 'net-force',
        origin: selectedTransform.position,
        vector: scaleVec(selectedAccel, selectedBody.mass),
        scale: MECHANICS_CONFIG.overlays.forceScaleM,
        color: arrowColors.force,
        label: t('mech.overlay.netForce'),
      });
    }
    if (fbdEnabled && forces) {
      arrows.push({
        id: 'gravity',
        origin: selectedTransform.position,
        vector: forces.gravity,
        scale: MECHANICS_CONFIG.overlays.forceScaleM,
        color: arrowColors.force,
        label: t('mech.overlay.gravity'),
      });
      arrows.push({
        id: 'normal',
        origin: selectedTransform.position,
        vector: forces.contactNormal,
        scale: MECHANICS_CONFIG.overlays.forceScaleM,
        color: colorBlindPalette ? '#0072B2' : '#3B82F6',
        label: t('mech.overlay.normal'),
      });
      arrows.push({
        id: 'friction',
        origin: selectedTransform.position,
        vector: forces.contactFriction,
        scale: MECHANICS_CONFIG.overlays.forceScaleM,
        color: '#F59E0B',
        label: t('mech.overlay.friction'),
      });
      if (vecLength(forces.applied) > 0.001) {
        arrows.push({
          id: 'applied',
          origin: selectedTransform.position,
          vector: forces.applied,
          scale: MECHANICS_CONFIG.overlays.forceScaleM,
          color: '#8B5CF6',
          label: t('mech.overlay.applied'),
        });
      }
    }
  }

  let selectionRing: { x: number; y: number; radius: number } | null = null;
  if (selectedEntity && selectedTransform) {
    const center = projectVec(handle, selectedTransform.position);
    if (center?.visible) {
      const radiusWorld = Math.max(...selectedEntity.appearance.size) / 2;
      const edge = projectVec(handle, [
        selectedTransform.position[0] + radiusWorld,
        selectedTransform.position[1],
        selectedTransform.position[2],
      ]);
      const radiusPx = edge
        ? Math.max(18, Math.hypot(edge.x - center.x, edge.y - center.y) * 1.15)
        : 28;
      selectionRing = { x: center.x, y: center.y, radius: radiusPx };
    }
  }

  const ghostPoint = ghost?.screen ? ghost : null;
  const flashScreen = flash ? projectVec(handle, flash.position) : null;

  return (
    <svg className="mech-overlay" aria-hidden="true" data-testid="mech-overlay">
      <JointLines handle={handle} doc={doc} transforms={transforms} reducedMotion={reducedMotion} />

      {selectionRing ? (
        <circle
          cx={selectionRing.x}
          cy={selectionRing.y}
          r={selectionRing.radius}
          className={`mech-selection-ring${reducedMotion ? ' mech-selection-ring--static' : ''}`}
        />
      ) : null}

      {grabTether?.fromScreen && grabTether.targetScreen ? (
        <g className="mech-tether">
          <line
            x1={grabTether.fromScreen.x}
            y1={grabTether.fromScreen.y}
            x2={grabTether.targetScreen.x}
            y2={grabTether.targetScreen.y}
            stroke="#22C55E"
            strokeWidth="2.5"
            strokeDasharray="6 4"
          />
          <circle
            cx={grabTether.targetScreen.x}
            cy={grabTether.targetScreen.y}
            r="7"
            fill="none"
            stroke="#22C55E"
            strokeWidth="2.5"
          />
        </g>
      ) : null}

      {ghostPoint ? (
        <g className={`mech-ghost${ghost?.overlap ? ' mech-ghost--overlap' : ' mech-ghost--ok'}`}>
          {ghost?.shape === 'sphere' ? (
            <circle cx={ghostPoint.screen!.x} cy={ghostPoint.screen!.y} r={ghost?.radiusPx ?? 24} />
          ) : (
            <rect
              x={ghostPoint.screen!.x - (ghost?.radiusPx ?? 24)}
              y={ghostPoint.screen!.y - (ghost?.radiusPx ?? 24)}
              width={(ghost?.radiusPx ?? 24) * 2}
              height={(ghost?.radiusPx ?? 24) * 2}
              rx="6"
              transform={`rotate(${ghost?.rotationDeg ?? 0} ${ghostPoint.screen!.x} ${ghostPoint.screen!.y})`}
            />
          )}
          <circle cx={ghostPoint.screen!.x} cy={ghostPoint.screen!.y} r="3" />
        </g>
      ) : null}

      {pushArrow ? (
        <g className="mech-push-arrow">
          <line
            x1={pushArrow.x1}
            y1={pushArrow.y1}
            x2={pushArrow.x2}
            y2={pushArrow.y2}
            stroke="#8B5CF6"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <circle cx={pushArrow.x2} cy={pushArrow.y2} r="5" fill="#8B5CF6" />
        </g>
      ) : null}

      {arrows.map((spec) => (
        <Arrow key={spec.id} handle={handle} spec={spec} maxLengthM={maxArrow} />
      ))}

      {(!reducedMotion ? particles : []).map((particle) => {
        const point = projectVec(handle, particle.position);
        if (!point?.visible) {
          return null;
        }
        return (
          <circle
            key={particle.id}
            cx={point.x}
            cy={point.y}
            r={particle.sizePx}
            fill={particle.color}
            className={`mech-particle mech-particle--${particle.kind}`}
          />
        );
      })}

      {flash && flashScreen?.visible ? (
        <circle
          key={`flash-${flash.id}`}
          cx={flashScreen.x}
          cy={flashScreen.y}
          r="16"
          className={`mech-flash${reducedMotion ? ' mech-flash--calm' : ''}`}
          data-testid="mech-flash"
        />
      ) : null}

      <text x="0" y="0" className="sr-only">
        {t('mech.overlay.arrowOverflow')}
      </text>
    </svg>
  );
}
