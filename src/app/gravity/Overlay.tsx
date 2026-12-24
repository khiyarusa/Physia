import { useEffect, useRef } from 'react';
import { GRAVITY_CONFIG } from '../../config/gravity';
import { useI18n } from '../../i18n';
import {
  applyFramePosition,
  bodyStatesMap,
  entityBodyKind,
  GRAV_ACCENT,
  isHiddenEntity,
  type FrameState,
} from './helpers';
import type { QualityTier } from '../../config/quality';
import type { RendererHandle } from '../../render/types';
import type { GravityBodyState } from '../../sim/gravity/core';
import type { SceneDocument, Vec3 } from '../../sim/ir';

export interface PredictionOverlay {
  readonly points: readonly Vec3[];
  readonly truncated: boolean;
  readonly bound: boolean;
  readonly peri: Vec3 | null;
  readonly apo: Vec3 | null;
  readonly primaryId: string | null;
}

interface OverlayProps {
  readonly handle: RendererHandle | null;
  readonly doc: SceneDocument;
  readonly bodies: readonly GravityBodyState[];
  readonly frame: FrameState;
  readonly scaleFactor: number;
  readonly selectedId: string | null;
  readonly trails: ReadonlyMap<string, readonly Vec3[]>;
  readonly prediction: PredictionOverlay | null;
  readonly dragArrow: {
    readonly tipScreen: { readonly x: number; readonly y: number };
    readonly speed: number;
    readonly boundLabel: 'bound' | 'escaping' | 'borderline';
  } | null;
  readonly showGrid: boolean;
  readonly showLensing: boolean;
  readonly showLabels: boolean;
  readonly showTrails: boolean;
  readonly tier: QualityTier;
  readonly theme: 'light' | 'dark';
  readonly reducedMotion: boolean;
  readonly uiTick: number;
}

function project(handle: RendererHandle | null, p: readonly [number, number, number]) {
  if (!handle) return null;
  const out = handle.projectToScreen(p);
  return out && out.visible ? out : null;
}

export function GravityOverlay({
  handle,
  doc,
  bodies,
  frame,
  scaleFactor,
  selectedId,
  trails,
  prediction,
  dragArrow,
  showGrid,
  showLensing,
  showLabels,
  showTrails,
  tier,
  theme,
  reducedMotion,
  uiTick,
}: OverlayProps) {
  const { t, language, number } = useI18n();
  void uiTick;
  if (!handle) return null;
  const bodyMap = bodyStatesMap({ bodies } as never);
  const mapPos = (p: Vec3) => applyFramePosition(p, frame, scaleFactor);
  const selected = selectedId ? bodyMap.get(selectedId) : undefined;
  const selectedScreen = selected ? project(handle, mapPos(selected.position)) : null;
  const star = bodies.find(
    (b) =>
      b.alive &&
      (entityBodyKind(doc.entities.find((e) => e.id === b.id) ?? doc.entities[0]!) === 'star' ||
        b.kind === 'star'),
  );
  const starPos = star ? mapPos(star.position) : null;

  // Trails (fading chunks, selected highlighted)
  const trailNodes: React.ReactNode[] = [];
  if (showTrails && bodies.length <= 300) {
    for (const [id, points] of trails) {
      if (points.length < 2) continue;
      const isSel = id === selectedId;
      const scr: { x: number; y: number }[] = [];
      for (const p of points) {
        const s = project(handle, mapPos(p));
        if (s) scr.push({ x: s.x, y: s.y });
      }
      if (scr.length < 2) continue;
      const chunks = 4;
      const chunkSize = Math.max(1, Math.ceil(scr.length / chunks));
      for (let c = 0; c < chunks; c += 1) {
        const from = Math.max(0, c * chunkSize - 1);
        const to = Math.min(scr.length, (c + 1) * chunkSize);
        if (to - from < 2) continue;
        const path = scr
          .slice(from, to)
          .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
          .join(' ');
        const opacity = (0.15 + 0.65 * ((c + 1) / chunks)) * (isSel ? 1 : 0.65);
        trailNodes.push(
          <path
            key={`${id}-${c}`}
            d={path}
            fill="none"
            stroke={
              isSel
                ? GRAV_ACCENT
                : (doc.entities.find((e) => e.id === id)?.appearance.color ?? '#94A3B8')
            }
            strokeWidth={isSel ? 2.6 : 1.3}
            strokeOpacity={opacity}
            strokeLinecap="round"
            strokeLinejoin="round"
          />,
        );
      }
    }
  }

  // Prediction polyline + peri/apo
  let predictionNode: React.ReactNode = null;
  if (prediction && prediction.points.length > 1) {
    const scr: { x: number; y: number }[] = [];
    for (const p of prediction.points) {
      const s = project(handle, mapPos(p));
      if (s) scr.push({ x: s.x, y: s.y });
    }
    if (scr.length > 1) {
      const d = scr
        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
        .join(' ');
      const color = prediction.bound ? (theme === 'dark' ? '#A78BFA' : '#6D28D9') : '#F97316';
      predictionNode = (
        <g data-testid="grav-prediction-line">
          <path
            d={d}
            fill="none"
            stroke={color}
            strokeWidth={2}
            strokeDasharray={prediction.truncated ? '7 5' : undefined}
            strokeOpacity={0.9}
            strokeLinecap="round"
          />
          {prediction.peri
            ? (() => {
                const s = project(handle, mapPos(prediction.peri));
                return s ? (
                  <g>
                    <circle
                      cx={s.x}
                      cy={s.y}
                      r={4}
                      fill={color}
                      stroke={theme === 'dark' ? '#0F172A' : '#FFFFFF'}
                      strokeWidth={1.5}
                    />
                    <text x={s.x + 6} y={s.y - 6} className="grav-label">
                      {t('grav.overlay.peri')}
                    </text>
                  </g>
                ) : null;
              })()
            : null}
          {prediction.apo
            ? (() => {
                const s = project(handle, mapPos(prediction.apo));
                return s ? (
                  <g>
                    <circle cx={s.x} cy={s.y} r={4} fill="none" stroke={color} strokeWidth={1.8} />
                    <text x={s.x + 6} y={s.y - 6} className="grav-label">
                      {t('grav.overlay.apo')}
                    </text>
                  </g>
                ) : null;
              })()
            : null}
        </g>
      );
    }
  }

  // Spacetime grid (visual model of Newtonian potential heightfield)
  let gridNode: React.ReactNode = null;
  if (showGrid && bodies.length <= 24) {
    const N = 17;
    const maxSceneR = Math.max(
      ...bodies
        .filter((b) => b.alive)
        .map((b) => {
          const mp = mapPos(b.position);
          return Math.hypot(mp[0], mp[1], mp[2]);
        }),
      1,
    );
    const extent = frame.warpSqrtUnits ? maxSceneR * 1.08 : Math.max(4, doc.camera.distance * 0.36);
    const gridPts: (readonly [number, number, number] | null)[][] = [];
    const massMax = Math.max(...bodies.filter((b) => b.alive).map((b) => b.massKg), 1);
    const sceneBodies = bodies
      .filter((b) => b.alive && b.massKg > 0)
      .map((b) => {
        const mp = mapPos(b.position);
        return { x: mp[0], z: mp[2], m: b.massKg / massMax };
      });
    const wellAt = (x: number, z: number): number => {
      let w = 0;
      for (const b of sceneBodies) {
        const d = Math.hypot(x - b.x, z - b.z);
        w += b.m / (d * d + 1.2);
      }
      return Math.min(2.4, w * 1.4);
    };
    for (let i = 0; i < N; i += 1) {
      const t01 = i / (N - 1);
      const coord = (t01 - 0.5) * 2 * extent;
      const col: (readonly [number, number, number] | null)[] = [];
      const row: (readonly [number, number, number] | null)[] = [];
      for (let j = 0; j < N; j += 1) {
        const c2 = (j / (N - 1) - 0.5) * 2 * extent;
        col.push([coord, -GRAVITY_CONFIG.visuals.gridWellDepthScale * wellAt(coord, c2), c2]);
        row.push([c2, -GRAVITY_CONFIG.visuals.gridWellDepthScale * wellAt(c2, coord), coord]);
      }
      gridPts.push(col, row);
    }
    const lines: string[] = [];
    for (const line of gridPts) {
      let started = false;
      let d = '';
      for (const p of line) {
        if (!p) continue;
        const s = project(handle, p);
        if (!s) {
          started = false;
          continue;
        }
        d += `${started ? 'L' : 'M'} ${s.x.toFixed(1)} ${s.y.toFixed(1)} `;
        started = true;
      }
      if (d.length > 0) lines.push(d);
    }
    gridNode = (
      <g data-testid="grav-grid" opacity={theme === 'dark' ? 0.38 : 0.26}>
        {lines.map((d, i) => (
          <path
            key={i}
            d={d}
            fill="none"
            stroke={theme === 'dark' ? '#A78BFA' : '#7C3AED'}
            strokeWidth={0.9}
          />
        ))}
      </g>
    );
  }

  // Lensing visual model (rings around massive bodies, High+ only)
  let lensingNode: React.ReactNode = null;
  const lensingAllowed = tier === 'high' || tier === 'ultra';
  if (showLensing && lensingAllowed && bodies.length <= 40) {
    const massive = bodies
      .filter((b) => b.alive && b.massKg > 0)
      .sort((a, b) => b.massKg - a.massKg)
      .slice(0, 4);
    lensingNode = (
      <g data-testid="grav-lensing" opacity={0.75}>
        {massive.map((b) => {
          const c = project(handle, mapPos(b.position));
          if (!c) return null;
          const imported = b.displayRadiusM / scaleFactor;
          const edgeRef = project(handle, [
            mapPos(b.position)[0] + imported * GRAVITY_CONFIG.visuals.blackholeRingScale,
            mapPos(b.position)[1],
            mapPos(b.position)[2],
          ]);
          const r = edgeRef ? Math.max(10, Math.hypot(edgeRef.x - c.x, edgeRef.y - c.y)) : 24;
          return (
            <g key={b.id}>
              {[1, 1.45, 1.95].map((f, idx) => (
                <circle
                  key={idx}
                  cx={c.x}
                  cy={c.y}
                  r={r * f}
                  fill="none"
                  stroke={idx === 0 ? '#C4B5FD' : '#60A5FA'}
                  strokeWidth={idx === 0 ? 1.8 : 1}
                  strokeDasharray={idx === 0 ? undefined : `${5 + idx * 2} ${4 + idx}`}
                  opacity={0.8 - idx * 0.2}
                />
              ))}
            </g>
          );
        })}
      </g>
    );
  }

  // Barycentre marker
  let baryNode: React.ReactNode = null;
  let mSum = 0;
  let bx = 0,
    by = 0,
    bz = 0;
  for (const b of bodies) {
    if (!b.alive || b.fixed) continue;
    mSum += b.massKg;
    bx += b.position[0] * b.massKg;
    by += b.position[1] * b.massKg;
    bz += b.position[2] * b.massKg;
  }
  if (mSum > 0 && bodies.filter((b) => b.alive && !b.fixed).length > 1) {
    const bc = project(handle, mapPos([bx / mSum, by / mSum, bz / mSum]));
    if (bc) {
      baryNode = (
        <g data-testid="grav-barycentre">
          <line x1={bc.x - 7} y1={bc.y} x2={bc.x + 7} y2={bc.y} stroke="#F59E0B" strokeWidth={2} />
          <line x1={bc.x} y1={bc.y - 7} x2={bc.x} y2={bc.y + 7} stroke="#F59E0B" strokeWidth={2} />
          <text x={bc.x + 9} y={bc.y - 8} className="grav-label">
            {t('grav.overlay.barycentre')}
          </text>
        </g>
      );
    }
  }

  // Lagrange / burn markers
  const markerNodes = doc.entities
    .filter(
      (e) =>
        e.kind === 'grav-marker' &&
        !(e.options?.hidden === true && e.options?.drawWhenHidden !== true),
    )
    .map((e) => {
      const s = project(handle, mapPos(e.position));
      if (!s) return null;
      const label = e.toolId === 'grav.burnMarker' ? 'GEO' : e.name;
      return (
        <g key={e.id} data-marker-id={e.id}>
          <rect
            x={s.x - 4}
            y={s.y - 4}
            width={8}
            height={8}
            transform={`rotate(45 ${s.x} ${s.y})`}
            fill={e.appearance.color}
            stroke={theme === 'dark' ? '#0F172A' : '#FFFFFF'}
            strokeWidth={0.9}
          />
          <text x={s.x + 8} y={s.y - 6} className="grav-label">
            {label}
          </text>
        </g>
      );
    });

  // Comet tails visual model
  const cometNodes = doc.entities
    .filter((e) => e.kind === 'grav-body' && entityBodyKind(e) === 'comet')
    .map((e) => {
      const b = bodyMap.get(e.id);
      if (!b?.alive || !starPos) return null;
      const p = mapPos(b.position);
      const dir: Vec3 = [p[0] - starPos[0], p[1] - starPos[1], p[2] - starPos[2]];
      const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
      const tailLen = Math.max(0.6, (b.displayRadiusM / scaleFactor) * 4);
      const tip = project(handle, [
        p[0] + (dir[0] / len) * tailLen,
        p[1] + (dir[1] / len) * tailLen,
        p[2] + (dir[2] / len) * tailLen,
      ]);
      const base = project(handle, p);
      if (!base || !tip) return null;
      return (
        <g key={`tail-${e.id}`}>
          <line
            x1={base.x}
            y1={base.y}
            x2={tip.x}
            y2={tip.y}
            stroke="#BAE6FD"
            strokeWidth={3}
            opacity={0.45}
            strokeLinecap="round"
          />
          <line
            x1={base.x}
            y1={base.y}
            x2={tip.x}
            y2={tip.y}
            stroke="#E0F2FE"
            strokeWidth={1.2}
            opacity={0.8}
            strokeLinecap="round"
          />
        </g>
      );
    });

  // Labels
  const labelNodes =
    showLabels && doc.entities.length <= 16
      ? doc.entities
          .filter((e) => e.kind === 'grav-body' && !isHiddenEntity(e) && e.id !== selectedId)
          .map((e) => {
            const b = bodyMap.get(e.id);
            if (!b?.alive) return null;
            const s = project(handle, mapPos(b.position));
            if (!s) return null;
            return (
              <text
                key={`${e.id}-label`}
                x={s.x + 10}
                y={s.y - 8}
                className="grav-label grav-label--body"
              >
                {e.name}
              </text>
            );
          })
      : null;

  // Selection ring
  const selectedRing =
    selected && selectedScreen
      ? (() => {
          const r = Math.max(14, Math.min(90, (selected.displayRadiusM / scaleFactor) * 40));
          return (
            <circle
              cx={selectedScreen.x}
              cy={selectedScreen.y}
              r={r}
              className={`grav-selection${reducedMotion ? ' grav-selection--static' : ''}`}
            />
          );
        })()
      : null;

  // Drag velocity arrow
  const arrowNode =
    selected && selectedScreen && dragArrow ? (
      <g data-testid="grav-velocity-arrow">
        <line
          x1={selectedScreen.x}
          y1={selectedScreen.y}
          x2={dragArrow.tipScreen.x}
          y2={dragArrow.tipScreen.y}
          stroke={dragArrow.boundLabel === 'escaping' ? '#F97316' : '#22C55E'}
          strokeWidth={2.6}
          markerEnd="url(#grav-arrowhead)"
        />
        <circle
          cx={dragArrow.tipScreen.x}
          cy={dragArrow.tipScreen.y}
          r={5}
          fill={dragArrow.boundLabel === 'escaping' ? '#F97316' : '#22C55E'}
        />
        <text
          x={dragArrow.tipScreen.x + 10}
          y={dragArrow.tipScreen.y - 8}
          className="grav-label grav-label--strong"
        >
          {t('grav.overlay.velocity', {
            speed: `${number(dragArrow.speed / 1000, { maximumFractionDigits: 2 })} km/s`,
          })}
        </text>
        <text x={dragArrow.tipScreen.x + 10} y={dragArrow.tipScreen.y + 8} className="grav-label">
          {dragArrow.boundLabel === 'escaping'
            ? `↗ ${t('grav.overlay.escaping')}`
            : dragArrow.boundLabel === 'borderline'
              ? `± ${t('grav.overlay.borderline')}`
              : `● ${t('grav.overlay.bound')}`}
        </text>
      </g>
    ) : null;

  const gridLabel = showGrid && bodies.length <= 24 ? t('grav.overlay.gridLabel') : null;
  const lensLabel =
    showLensing && lensingAllowed && bodies.length <= 40 ? t('grav.overlay.lensingLabel') : null;
  void language;
  return (
    <>
      <svg className="grav-overlay" aria-hidden="true" data-testid="grav-overlay">
        <defs>
          <marker
            id="grav-arrowhead"
            markerWidth="10"
            markerHeight="10"
            refX="8"
            refY="3"
            orient="auto"
          >
            <path d="M0,0 L0,6 L9,3 z" fill="currentColor" />
          </marker>
        </defs>
        {gridNode}
        {lensingNode}
        {trailNodes}
        {predictionNode}
        {cometNodes}
        {markerNodes}
        {baryNode}
        {labelNodes}
        {selectedRing}
        {arrowNode}
      </svg>
      {gridLabel || lensLabel ? (
        <div className="grav-model-tags" data-testid="grav-model-tags">
          {gridLabel ? <span className="grav-chip grav-chip--model">{gridLabel}</span> : null}
          {lensLabel ? <span className="grav-chip grav-chip--model">{lensLabel}</span> : null}
        </div>
      ) : null}
    </>
  );
}

export function GalaxyCanvas({
  bodies,
  scaleFactor,
  theme,
  tick,
}: {
  readonly bodies: readonly GravityBodyState[];
  readonly scaleFactor: number;
  readonly theme: 'light' | 'dark';
  readonly tick: number;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const alive = bodies.filter((b) => b.alive);
    const maxExtent = Math.max(
      1,
      ...alive.map((b) => Math.max(Math.abs(b.position[0]), Math.abs(b.position[2])) / scaleFactor),
    );
    ctx.clearRect(0, 0, w, h);
    const grad = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, Math.max(w, h) * 0.7);
    if (theme === 'dark') {
      grad.addColorStop(0, '#1e1b4b');
      grad.addColorStop(0.55, '#0b1026');
      grad.addColorStop(1, '#05070f');
    } else {
      grad.addColorStop(0, '#eef2ff');
      grad.addColorStop(0.6, '#dbeafe');
      grad.addColorStop(1, '#c7d2fe');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    const scale = (Math.min(w, h) * 0.455) / maxExtent;
    ctx.globalCompositeOperation = theme === 'dark' ? 'lighter' : 'source-over';
    for (const b of alive) {
      const x = w / 2 + (b.position[0] / scaleFactor) * scale;
      const y = h / 2 + (b.position[2] / scaleFactor) * scale;
      ctx.fillStyle = b.color;
      ctx.globalAlpha = b.kind === 'star' ? 0.95 : 0.78;
      const radius = b.kind === 'star' ? 2.2 : 1.35;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      if (b.kind === 'star' && theme === 'dark') {
        const g = ctx.createRadialGradient(x, y, 0, x, y, 12);
        g.addColorStop(0, 'rgba(253,230,138,0.45)');
        g.addColorStop(1, 'rgba(253,230,138,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, 12, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }, [bodies, scaleFactor, theme, tick]);
  return (
    <canvas
      ref={ref}
      className="grav-galaxy-canvas"
      data-testid="grav-galaxy-canvas"
      width={1000}
      height={620}
      aria-hidden="true"
    />
  );
}
