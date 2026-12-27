import { FLUIDS_CONFIG, type FluidColorMap } from '../../config/fluids';
import { colorMapCss, mapForMode, tankDimsOf, tankSpacingOf } from './helpers';
import type { FluidDiagnostics } from '../../sim/fluids/solver';
import type { SceneDocument } from '../../sim/ir';

export interface ProbeMarker {
  readonly id: string;
  readonly xM: number;
  readonly yM: number;
}

export interface FluidRenderState {
  readonly diag: FluidDiagnostics | null;
  readonly doc: SceneDocument;
  readonly theme: 'light' | 'dark';
  readonly visualMode: FluidColorMap;
  readonly colorBlindSafe: boolean;
  readonly probes: readonly ProbeMarker[];
  readonly flowProbeX: number | null;
  readonly screenshot: boolean;
  readonly reducedMotion: boolean;
}

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: 'light' | 'dark',
): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  if (theme === 'dark') {
    g.addColorStop(0, '#08111f');
    g.addColorStop(0.55, '#0b1a2c');
    g.addColorStop(1, '#071420');
  } else {
    g.addColorStop(0, '#eff8ff');
    g.addColorStop(0.55, '#e2f2fc');
    g.addColorStop(1, '#d7ebf7');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // soft lab glow
  const glow = ctx.createRadialGradient(
    w * 0.5,
    h * 0.45,
    10,
    w * 0.5,
    h * 0.45,
    Math.max(w, h) * 0.62,
  );
  if (theme === 'dark') {
    glow.addColorStop(0, 'rgba(14,165,233,0.16)');
    glow.addColorStop(1, 'rgba(14,165,233,0)');
  } else {
    glow.addColorStop(0, 'rgba(255,255,255,0.65)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
  }
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
}

export function fitFluidTank(
  w: number,
  h: number,
  tankW: number,
  tankH: number,
): { rect: Rect; scale: number } {
  const isNarrow = w < 980;
  const leftMargin = isNarrow ? Math.min(60, w * 0.05) : Math.min(330, w * 0.24);
  const rightMargin = isNarrow ? Math.min(60, w * 0.05) : Math.min(350, w * 0.25);
  const topMargin = isNarrow ? 150 : 150;
  const bottomMargin = isNarrow ? 140 : 178;
  const availW = Math.max(120, w - leftMargin - rightMargin);
  const availH = Math.max(120, h - topMargin - bottomMargin);
  const scale = Math.min(availW / tankW, availH / tankH);
  const rectW = tankW * scale;
  const rectH = tankH * scale;
  const x = leftMargin + (availW - rectW) / 2;
  const y = topMargin + (availH - rectH) / 2;
  return { rect: { x, y, w: rectW, h: rectH }, scale };
}

function drawProbeMarker(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  label: string,
  theme: 'light' | 'dark',
): void {
  ctx.save();
  ctx.strokeStyle = '#f97316';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(sx, sy, 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(sx - 13, sy);
  ctx.lineTo(sx + 13, sy);
  ctx.moveTo(sx, sy - 13);
  ctx.lineTo(sx, sy + 13);
  ctx.stroke();
  ctx.fillStyle = theme === 'dark' ? '#e2e8f0' : '#0f172a';
  ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(label, sx + 12, sy - 10);
  ctx.restore();
}

function drawSph(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: FluidRenderState,
): void {
  const { doc, diag, theme, visualMode } = state;
  const tank = tankDimsOf(doc);
  const spacing = tankSpacingOf(doc);
  const { rect, scale } = fitFluidTank(w, h, tank.widthM, tank.heightM);
  const sx = (x: number): number => rect.x + x * scale;
  const sy = (y: number): number => rect.y + rect.h - y * scale;
  const sph = diag?.sph ?? null;
  const dark = theme === 'dark';

  // tank glass body
  ctx.save();
  roundedRect(ctx, rect.x - 14, rect.y - 10, rect.w + 28, rect.h + 22, 22);
  ctx.fillStyle = dark ? 'rgba(15,23,42,0.55)' : 'rgba(255,255,255,0.55)';
  ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(125,211,252,0.55)' : 'rgba(2,132,199,0.45)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = dark ? 'rgba(226,232,240,0.16)' : 'rgba(15,23,42,0.12)';
  ctx.lineWidth = 1;
  ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
  // glass highlight
  const sheen = ctx.createLinearGradient(rect.x, rect.y, rect.x + rect.w, rect.y);
  sheen.addColorStop(0, 'rgba(255,255,255,0.20)');
  sheen.addColorStop(0.18, 'rgba(255,255,255,0.03)');
  sheen.addColorStop(0.82, 'rgba(255,255,255,0.02)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.16)');
  ctx.fillStyle = sheen;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  // floor / tank base
  ctx.fillStyle = dark ? 'rgba(2,132,199,0.18)' : 'rgba(2,132,199,0.10)';
  ctx.fillRect(rect.x, rect.y + rect.h - 7, rect.w, 7);
  ctx.restore();

  // depth ruler
  ctx.save();
  ctx.fillStyle = dark ? 'rgba(148,163,184,0.85)' : 'rgba(51,65,85,0.75)';
  ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
  const stepM = tank.heightM >= 1 ? 0.25 : 0.1;
  for (let d = 0; d <= tank.heightM + 1e-9; d += stepM) {
    const yy = sy(d);
    ctx.fillRect(rect.x - 7, yy, 7, 1);
    if (Math.abs(d / stepM - Math.round(d / stepM)) < 1e-6) {
      ctx.fillText(`${d.toFixed(2)} m`, rect.x - 45, yy + 3);
    }
  }
  ctx.restore();

  // outlet gap markers / overflow brim
  const outlet = doc.fluid?.tank?.outlet;
  if (outlet) {
    const y0 = sy(outlet.yMaxM);
    const y1 = sy(outlet.yMinM);
    ctx.save();
    ctx.strokeStyle = '#f97316';
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 2;
    if (outlet.side === 'right') {
      ctx.strokeRect(rect.x + rect.w - 3, y0, 6, y1 - y0);
    } else {
      ctx.strokeRect(rect.x - 3, y0, 6, y1 - y0);
    }
    ctx.restore();
  }
  const overflowY = doc.fluid?.tank?.overflowY;
  if (overflowY !== undefined) {
    const yy = sy(overflowY);
    ctx.save();
    ctx.strokeStyle = '#f97316';
    ctx.setLineDash([8, 5]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(rect.x - 10, yy);
    ctx.lineTo(rect.x + rect.w + 10, yy);
    ctx.stroke();
    ctx.restore();
  }

  // particles
  if (sph) {
    const particles = sph.particles;
    const stride = sph.particleStride;
    const count = Math.floor(particles.length / stride);
    const stops = mapForMode(visualMode, state.colorBlindSafe);
    let maxPressure = 1;
    let maxSpeed = 0.1;
    for (let k = 0; k < particles.length; k += stride) {
      const p = particles[k + 4] ?? 0;
      const s = Math.hypot(particles[k + 2] ?? 0, particles[k + 3] ?? 0);
      if (p > maxPressure) maxPressure = p;
      if (s > maxSpeed) maxSpeed = s;
    }
    const radius = Math.max(2.2, spacing * scale * (visualMode === 'particles' ? 0.44 : 0.62));
    ctx.save();
    // water body faint fill for realistic mode
    if (visualMode === 'realistic' && count > 0) {
      const level = diag?.levelM ?? 0;
      const top = sy(Math.min(tank.heightM, level + spacing));
      const g = ctx.createLinearGradient(0, top, 0, rect.y + rect.h);
      g.addColorStop(0, dark ? 'rgba(56,189,248,0.16)' : 'rgba(14,165,233,0.14)');
      g.addColorStop(1, dark ? 'rgba(2,132,199,0.32)' : 'rgba(2,132,199,0.24)');
      ctx.fillStyle = g;
      ctx.fillRect(rect.x + 2, top, rect.w - 4, rect.y + rect.h - top - 2);
    }
    for (let k = 0; k < particles.length; k += stride) {
      const px = particles[k] ?? 0;
      const py = particles[k + 1] ?? 0;
      const vx = particles[k + 2] ?? 0;
      const vy = particles[k + 3] ?? 0;
      const pressure = particles[k + 4] ?? 0;
      const dye = particles[k + 5] ?? 0;
      const cx = sx(px);
      const cy = sy(py);
      if (visualMode === 'realistic') {
        if (count > 900) {
          ctx.fillStyle = dark ? 'rgba(56,189,248,0.62)' : 'rgba(14,165,233,0.56)';
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const grad = ctx.createRadialGradient(
            cx - radius * 0.3,
            cy - radius * 0.35,
            radius * 0.15,
            cx,
            cy,
            radius,
          );
          grad.addColorStop(0, dark ? 'rgba(186,230,253,0.82)' : 'rgba(224,242,254,0.88)');
          grad.addColorStop(0.55, dark ? 'rgba(56,189,248,0.68)' : 'rgba(14,165,233,0.62)');
          grad.addColorStop(1, dark ? 'rgba(2,132,199,0.45)' : 'rgba(2,132,199,0.38)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (visualMode === 'particles') {
        ctx.fillStyle = dark ? 'rgba(125,211,252,0.88)' : 'rgba(2,132,199,0.78)';
        ctx.strokeStyle = dark ? 'rgba(8,47,73,0.9)' : 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (visualMode === 'pressure') {
        ctx.fillStyle = colorMapCss(stops, pressure / maxPressure);
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();
      } else if (visualMode === 'velocity') {
        const speed = Math.hypot(vx, vy);
        ctx.fillStyle = colorMapCss(stops, speed / maxSpeed);
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = colorMapCss(stops, dye);
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // velocity vector field / streamlines (velocity view): coarse cell-averaged arrows
    if (visualMode === 'velocity' && count > 0) {
      const cols = 16;
      const rows = 10;
      const cellW = tank.widthM / cols;
      const cellH = tank.heightM / rows;
      const sumVx = new Float64Array(cols * rows);
      const sumVy = new Float64Array(cols * rows);
      const sumN = new Uint32Array(cols * rows);
      for (let k = 0; k < particles.length; k += stride) {
        const px = particles[k] ?? 0;
        const py = particles[k + 1] ?? 0;
        const ix = Math.max(0, Math.min(cols - 1, Math.floor(px / cellW)));
        const iy = Math.max(0, Math.min(rows - 1, Math.floor(py / cellH)));
        const cell = iy * cols + ix;
        sumVx[cell] = (sumVx[cell] ?? 0) + (particles[k + 2] ?? 0);
        sumVy[cell] = (sumVy[cell] ?? 0) + (particles[k + 3] ?? 0);
        sumN[cell] = (sumN[cell] ?? 0) + 1;
      }
      ctx.globalAlpha = dark ? 0.85 : 0.7;
      ctx.lineCap = 'round';
      for (let iy = 0; iy < rows; iy += 1) {
        for (let ix = 0; ix < cols; ix += 1) {
          const cell = iy * cols + ix;
          const n = sumN[cell] ?? 0;
          if (n === 0) continue;
          const avx = (sumVx[cell] ?? 0) / n;
          const avy = (sumVy[cell] ?? 0) / n;
          const speed = Math.hypot(avx, avy);
          if (speed < 1e-3) continue;
          const cx = sx((ix + 0.5) * cellW);
          const cy = sy((iy + 0.5) * cellH);
          const len = Math.min(28, 8 + (speed / maxSpeed) * 22);
          const ux = avx / speed;
          const uy = avy / speed;
          const x2 = cx + ux * len;
          const y2 = cy - uy * len;
          ctx.strokeStyle = colorMapCss(stops, speed / maxSpeed);
          ctx.fillStyle = ctx.strokeStyle;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(cx - ux * len * 0.5, cy + uy * len * 0.5);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          const head = 4;
          const ang = Math.atan2(-uy, ux);
          ctx.beginPath();
          ctx.moveTo(x2, y2);
          ctx.lineTo(x2 - Math.cos(ang - 0.5) * head, y2 - Math.sin(ang - 0.5) * head);
          ctx.lineTo(x2 - Math.cos(ang + 0.5) * head, y2 - Math.sin(ang + 0.5) * head);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }
    // surface glint line (realistic only)
    if (visualMode === 'realistic' && (diag?.levelM ?? 0) > 0.02) {
      const surf = sy(Math.min(tank.heightM, diag?.levelM ?? 0));
      const glint = ctx.createLinearGradient(rect.x, surf, rect.x + rect.w, surf);
      glint.addColorStop(0, 'rgba(255,255,255,0)');
      glint.addColorStop(0.4, dark ? 'rgba(224,242,254,0.55)' : 'rgba(255,255,255,0.75)');
      glint.addColorStop(0.7, 'rgba(255,255,255,0.12)');
      glint.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = glint;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(rect.x + 4, surf);
      ctx.lineTo(rect.x + rect.w - 4, surf);
      ctx.stroke();
    }
    ctx.restore();
  }

  // bodies
  if (sph) {
    ctx.save();
    for (const body of sph.bodies) {
      const cx = sx(body.x);
      const cy = sy(body.y);
      const bw = body.width * scale;
      const bh = body.height * scale;
      if (body.kind === 'sphere') {
        const grad = ctx.createRadialGradient(cx - bw * 0.25, cy - bh * 0.3, 2, cx, cy, bw * 0.55);
        grad.addColorStop(0, 'rgba(255,255,255,0.85)');
        grad.addColorStop(0.5, body.color);
        grad.addColorStop(1, 'rgba(0,0,0,0.35)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, bw * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        roundedRect(ctx, cx - bw / 2, cy - bh / 2, bw, bh, Math.min(8, bw * 0.12));
        const grad = ctx.createLinearGradient(cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2);
        grad.addColorStop(0, body.color);
        grad.addColorStop(1, dark ? 'rgba(15,23,42,0.55)' : 'rgba(255,255,255,0.35)');
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.strokeStyle = dark ? 'rgba(255,255,255,0.55)' : 'rgba(15,23,42,0.45)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      if (sph.bodies.length <= 8) {
        const label = `${body.id} · ${Math.round(body.density)} kg/m³ · ${Math.round(body.submergedFraction * 100)}%`;
        ctx.font = '700 10px ui-sans-serif, system-ui, sans-serif';
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = dark ? 'rgba(2,6,23,0.78)' : 'rgba(255,255,255,0.82)';
        roundedRect(ctx, cx - tw / 2 - 6, cy - bh / 2 - 20, tw + 12, 15, 7);
        ctx.fill();
        ctx.fillStyle = dark ? '#e2e8f0' : '#0f172a';
        ctx.fillText(label, cx - tw / 2, cy - bh / 2 - 9);
      }
      if (body.impulseClamped) {
        ctx.fillStyle = '#f97316';
        ctx.font = '800 11px ui-sans-serif, system-ui, sans-serif';
        ctx.fillText('clamped', cx + bw / 2 + 4, cy - bh / 2);
      }
    }
    ctx.restore();
  }

  // tools markers
  const env = doc.fluid;
  if (env) {
    ctx.save();
    ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
    for (const em of env.emitters ?? []) {
      const cx = sx(em.xM);
      const cy = sy(em.yM);
      ctx.fillStyle = em.enabled === false ? '#94a3b8' : '#0ea5e9';
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = dark ? '#e2e8f0' : '#0f172a';
      ctx.fillText(em.id, cx + 10, cy - 6);
    }
    for (const dr of env.drains ?? []) {
      const cx = sx(dr.xM);
      const cy = sy(dr.yM);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 9, 0, Math.PI * 2);
      ctx.moveTo(cx - 5, cy - 5);
      ctx.lineTo(cx + 5, cy + 5);
      ctx.moveTo(cx + 5, cy - 5);
      ctx.lineTo(cx - 5, cy + 5);
      ctx.stroke();
      ctx.fillStyle = dark ? '#e2e8f0' : '#0f172a';
      ctx.fillText(dr.id, cx + 12, cy + 4);
    }
    for (const pu of env.pumps ?? []) {
      const x1 = sx(pu.inletXM);
      const y1 = sy(pu.inletYM);
      const x2 = Math.min(rect.x + rect.w - 6, sx(Math.min(pu.outletXM, tank.widthM + 0.2)));
      const y2 = sy(pu.outletYM);
      ctx.strokeStyle = pu.enabled === false ? '#94a3b8' : '#f59e0b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.beginPath();
      ctx.arc(x1, y1, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = dark ? '#e2e8f0' : '#0f172a';
      ctx.fillText(pu.id, x1 + 9, y1 - 8);
    }
    for (const st of env.stirrers ?? []) {
      const cx = sx(st.xM);
      const cy = sy(st.yM);
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, st.radiusM * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 9, cy);
      ctx.lineTo(cx + 9, cy);
      ctx.moveTo(cx, cy - 9);
      ctx.lineTo(cx, cy + 9);
      ctx.stroke();
    }
    for (const rn of env.rain ?? []) {
      ctx.fillStyle = '#60a5fa';
      for (let i = 0; i < 8; i += 1) {
        const xx = rect.x + ((i + 0.5) / 8) * rect.w;
        const yy = rect.y + 12 + ((i * 37) % 60);
        ctx.fillRect(xx, yy, 2, 10);
      }
      void rn;
    }
    ctx.restore();
  }

  // probes and flow section
  ctx.save();
  for (const p of state.probes) {
    drawProbeMarker(ctx, sx(p.xM), sy(p.yM), p.id, theme);
  }
  if (state.flowProbeX !== null) {
    const xx = sx(state.flowProbeX);
    ctx.strokeStyle = '#22c55e';
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(xx, rect.y + 4);
    ctx.lineTo(xx, rect.y + rect.h - 4);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#22c55e';
    ctx.font = '700 10px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(
      `Q @ x=${state.flowProbeX.toFixed(2)} m`,
      Math.min(rect.x + rect.w - 105, xx + 6),
      rect.y + 16,
    );
  }
  ctx.restore();

  // tank caption
  ctx.save();
  ctx.fillStyle = dark ? 'rgba(148,163,184,0.9)' : 'rgba(51,65,85,0.78)';
  ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(
    `WCSPH vertical slice · thickness ${FLUIDS_CONFIG.water.restDensity > 0 ? '1.0' : ''} m · Δx = ${spacing.toFixed(3)} m · ${sph?.fluidCount ?? 0} fluid particles`,
    rect.x,
    rect.y + rect.h + 32,
  );
  ctx.restore();
}

function drawHeightfield(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: FluidRenderState,
): void {
  const { doc, diag, theme } = state;
  const hf = diag?.heightfield ?? null;
  const cfg = doc.fluid?.heightfield;
  const sizeM = cfg?.sizeM ?? 4;
  const depthM = cfg?.depthM ?? 0.5;
  const gridSize = hf?.gridSize ?? cfg?.gridSize ?? 128;
  const dark = theme === 'dark';
  const isNarrow = w < 980;
  const leftMargin = isNarrow ? 40 : Math.min(330, w * 0.24);
  const rightMargin = isNarrow ? 40 : Math.min(350, w * 0.25);
  const topMargin = 150;
  const bottomMargin = 170;
  const availW = Math.max(180, w - leftMargin - rightMargin);
  const availH = Math.max(180, h - topMargin - bottomMargin);
  const panel = Math.min(availW, availH) * 0.92;
  const x0 = leftMargin + (availW - panel) / 2;
  const y0 = topMargin + (availH - panel) / 2;
  const cell = panel / gridSize;
  // pool panel glass frame
  ctx.save();
  roundedRect(ctx, x0 - 16, y0 - 16, panel + 32, panel + 32, 24);
  ctx.fillStyle = dark ? 'rgba(15,23,42,0.62)' : 'rgba(255,255,255,0.62)';
  ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(125,211,252,0.55)' : 'rgba(2,132,199,0.4)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  if (hf) {
    const eta = hf.eta;
    const stride = gridSize > 128 ? 4 : 2;
    const maxAbs = Math.max(1e-4, Math.abs(hf.maxEta), Math.abs(hf.minEta), 0.02);
    const lightX = -0.55;
    const lightZ = -0.45;
    ctx.save();
    for (let z = 0; z < gridSize; z += stride) {
      for (let x = 0; x < gridSize; x += stride) {
        const idx = z * gridSize + x;
        const e = eta[idx] ?? 0;
        const ex = eta[Math.min(gridSize - 1, x + 1) + z * gridSize] ?? e;
        const ez = eta[x + Math.min(gridSize - 1, z + 1) * gridSize] ?? e;
        const gx = (ex - e) / (stride * (sizeM / gridSize));
        const gz = (ez - e) / (stride * (sizeM / gridSize));
        const slope = Math.hypot(gx, gz);
        const t = Math.max(0, Math.min(1, 0.5 + 0.5 * (e / maxAbs)));
        let r = 10 + 34 * t;
        let g = 88 + 108 * t;
        let b = 150 + 84 * t;
        const shade = Math.max(-0.22, Math.min(0.22, (gx * lightX + gz * lightZ) * 0.07));
        r = Math.max(0, Math.min(255, r * (1 + shade * 2.4)));
        g = Math.max(0, Math.min(255, g * (1 + shade * 2.4)));
        b = Math.max(0, Math.min(255, b * (1 + shade * 1.6)));
        const foam = slope > FLUIDS_CONFIG.heightfield.foamSlopeThreshold * 0.35;
        if (foam) {
          const f = Math.min(0.75, 0.3 + slope * 0.4);
          r = r * (1 - f) + 235 * f;
          g = g * (1 - f) + 248 * f;
          b = b * (1 - f) + 255 * f;
        }
        ctx.fillStyle = `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
        const px = x0 + (x / gridSize) * panel;
        const py = y0 + (z / gridSize) * panel;
        const pw = Math.ceil(cell * stride + 0.6);
        ctx.fillRect(px, py, pw, pw);
      }
    }
    ctx.restore();
    // pool glass sheen and border
    ctx.save();
    roundedRect(ctx, x0, y0, panel, panel, 12);
    const sheen = ctx.createLinearGradient(x0, y0, x0 + panel, y0 + panel);
    sheen.addColorStop(0, 'rgba(255,255,255,0.20)');
    sheen.addColorStop(0.35, 'rgba(255,255,255,0.0)');
    sheen.addColorStop(1, 'rgba(255,255,255,0.10)');
    ctx.fillStyle = sheen;
    ctx.fill();
    ctx.strokeStyle = dark ? 'rgba(186,230,253,0.5)' : 'rgba(3,105,161,0.4)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    // wave maker paddle
    if (hf.waveMakerOn) {
      ctx.save();
      const paddleX = x0 + Math.sin(2 * Math.PI * hf.waveMakerFrequency * hf.timeSec) * 4;
      ctx.fillStyle = '#f97316';
      roundedRect(ctx, paddleX - 5, y0 + panel * 0.16, 10, panel * 0.68, 5);
      ctx.fill();
      ctx.fillStyle = dark ? '#e2e8f0' : '#0f172a';
      ctx.font = '700 11px ui-sans-serif, system-ui, sans-serif';
      ctx.fillText(
        `wave paddle · ${hf.waveMakerFrequency.toFixed(1)} Hz · ${(hf.waveMakerAmplitude * 100).toFixed(1)} cm`,
        x0 + 10,
        y0 - 24,
      );
      ctx.restore();
    }
    // floats
    ctx.save();
    for (const f of hf.floats) {
      const cx = x0 + (f.x / sizeM) * panel;
      const cy = y0 + (f.z / sizeM) * panel;
      const bw = Math.max(10, (f.width / sizeM) * panel);
      const bh = Math.max(10, (f.height / sizeM) * panel);
      roundedRect(ctx, cx - bw / 2, cy - bh / 2, bw, bh, 6);
      ctx.fillStyle = f.color;
      ctx.fill();
      ctx.strokeStyle = dark ? 'rgba(255,255,255,0.7)' : 'rgba(15,23,42,0.5)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      const label = `${f.id} ${Math.round(f.density)} · ${Math.round(f.submergedFraction * 100)}%`;
      ctx.font = '700 10px ui-sans-serif, system-ui, sans-serif';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = dark ? 'rgba(2,6,23,0.78)' : 'rgba(255,255,255,0.86)';
      roundedRect(ctx, cx - tw / 2 - 5, cy - bh / 2 - 18, tw + 10, 15, 7);
      ctx.fill();
      ctx.fillStyle = dark ? '#e2e8f0' : '#0f172a';
      ctx.fillText(label, cx - tw / 2, cy - bh / 2 - 7);
    }
    ctx.restore();
    // cross-section profile along z = size/2 at bottom? draw in caption area mini strip
    const stripX = x0;
    const stripY = y0 + panel + 30;
    const stripW = panel;
    const stripH = 42;
    ctx.save();
    roundedRect(ctx, stripX, stripY, stripW, stripH, 10);
    ctx.fillStyle = dark ? 'rgba(15,23,42,0.6)' : 'rgba(255,255,255,0.65)';
    ctx.fill();
    ctx.strokeStyle = dark ? 'rgba(125,211,252,0.35)' : 'rgba(2,132,199,0.3)';
    ctx.stroke();
    ctx.beginPath();
    const rows = gridSize;
    for (let x = 0; x < rows; x += Math.max(1, Math.floor(rows / 96))) {
      const e = eta[x + Math.floor(gridSize / 2) * gridSize] ?? 0;
      const px = stripX + 6 + (x / (rows - 1)) * (stripW - 12);
      const py = stripY + stripH / 2 - (e / Math.max(0.01, maxAbs * 1.4)) * (stripH * 0.34);
      if (x === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = dark ? '#38bdf8' : '#0284c7';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.fillStyle = dark ? 'rgba(148,163,184,0.9)' : 'rgba(51,65,85,0.78)';
  ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(
    `Heightfield pool · ${gridSize}² grid · depth ${depthM.toFixed(2)} m · c = √(g·depth) = ${Math.sqrt(FLUIDS_CONFIG.heightfield.gravityMps2 * depthM).toFixed(2)} m/s · top-down`,
    x0,
    y0 - 42,
  );
  ctx.restore();
}

function drawVenturi(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: FluidRenderState,
): void {
  const { diag, theme, doc } = state;
  const v = diag?.venturi ?? null;
  const dark = theme === 'dark';
  const isNarrow = w < 980;
  const leftMargin = isNarrow ? 40 : Math.min(330, w * 0.24);
  const rightMargin = isNarrow ? 40 : Math.min(350, w * 0.25);
  const availW = Math.max(220, w - leftMargin - rightMargin);
  const availH = Math.max(220, h - 330);
  const tubeW = availW * 0.82;
  const x0 = leftMargin + (availW - tubeW) / 2;
  const centerY = 150 + availH * 0.3;
  const stations = v?.stations ?? [];
  const inletArea = doc.fluid?.venturi?.inletAreaM2 ?? 0.002;
  const throatArea = doc.fluid?.venturi?.throatAreaM2 ?? 0.001;
  const maxR = Math.sqrt(inletArea / Math.PI);
  const rScale = (Math.min(80, availH * 0.32) / Math.max(maxR, 1e-9)) * 0.42;
  const lengthM = doc.fluid?.venturi?.lengthM ?? 1.2;
  ctx.save();
  // tube contour
  ctx.beginPath();
  if (stations.length > 1) {
    const upper: [number, number][] = [];
    const lower: [number, number][] = [];
    for (const st of stations) {
      const x = x0 + (st.s / lengthM) * tubeW;
      const radiusPx = Math.sqrt(st.areaM2 / Math.PI) * rScale;
      upper.push([x, centerY - radiusPx]);
      lower.push([x, centerY + radiusPx]);
    }
    ctx.moveTo(upper[0]![0], upper[0]![1]);
    for (const p of upper) ctx.lineTo(p[0], p[1]);
    for (let i = lower.length - 1; i >= 0; i -= 1) ctx.lineTo(lower[i]![0], lower[i]![1]);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, centerY - 120, 0, centerY + 120);
    grad.addColorStop(0, dark ? 'rgba(56,189,248,0.55)' : 'rgba(14,165,233,0.45)');
    grad.addColorStop(0.5, dark ? 'rgba(2,132,199,0.35)' : 'rgba(2,132,199,0.28)');
    grad.addColorStop(1, dark ? 'rgba(56,189,248,0.5)' : 'rgba(14,165,233,0.4)');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = dark ? 'rgba(186,230,253,0.85)' : 'rgba(3,105,161,0.75)';
    ctx.lineWidth = 3;
    ctx.stroke();
    // flow particles moving with local velocity
    const t = v?.timeSec ?? 0;
    ctx.save();
    ctx.clip();
    for (let k = 0; k < 42; k += 1) {
      const frac = (((k / 42 + t * 0.11 * (v?.inletVelocityMps ?? 1)) % 1) + 1) % 1;
      const sPos = frac * lengthM;
      const idx = Math.min(
        stations.length - 1,
        Math.max(
          0,
          Math.round((sPos / lengthM) * (stations.length - 1) * (doc.fluid?.venturi ? 48 / 48 : 1)),
        ),
      );
      const st = stations[idx] ?? stations[0]!;
      const x = x0 + frac * tubeW;
      const radiusPx = Math.sqrt(st.areaM2 / Math.PI) * rScale;
      const lateral = (((k * 53) % 100) / 100 - 0.5) * 1.5 * radiusPx;
      ctx.fillStyle = dark ? 'rgba(224,242,254,0.75)' : 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(x, centerY + lateral, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // pressure taps arrows
    const tap1X = x0 + 0.15 * tubeW;
    const tap2X = x0 + 0.575 * tubeW;
    const tapR1 = Math.sqrt(inletArea / Math.PI) * rScale * 0.58;
    const tapR2 = Math.sqrt(throatArea / Math.PI) * rScale * 0.58;
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 2;
    for (const [tx, ty, label] of [
      [tap1X, centerY - tapR1, 'tap 1'],
      [tap2X, centerY - tapR2, 'tap 2'],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(tx, ty - 34);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(tx, ty - 36, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = dark ? '#e2e8f0' : '#0f172a';
      ctx.font = '700 11px ui-sans-serif, system-ui, sans-serif';
      ctx.fillText(label, tx - 14, ty - 46);
    }
    // station velocity labels
    ctx.fillStyle = dark ? 'rgba(226,232,240,0.9)' : 'rgba(15,23,42,0.85)';
    ctx.font = '700 12px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(
      `v₁ = ${(v?.inletVelocityMps ?? 1).toFixed(2)} m/s · A₁ = ${(inletArea * 1e4).toFixed(1)} cm²`,
      x0 + 6,
      centerY + 78,
    );
    ctx.fillText(
      `v₂ = ${(v?.throatVelocityMps ?? 2).toFixed(2)} m/s · A₂ = ${(throatArea * 1e4).toFixed(1)} cm²`,
      x0 + tubeW * 0.43,
      centerY + 78,
    );
  }
  ctx.restore();
  // pressure bars lower panel
  if (v) {
    const barX = x0 + tubeW * 0.08;
    const barY = centerY + 118;
    ctx.save();
    ctx.fillStyle = dark ? '#e2e8f0' : '#0f172a';
    ctx.font = '700 13px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(
      `Δp measured ${v.pressureDropPa.toFixed(0)} Pa ± ${v.pressureDropSpreadPa.toFixed(0)}  ·  Bernoulli ${v.analyticDropPa.toFixed(0)} Pa  ·  error ${(v.errorFraction * 100).toFixed(2)}%`,
      barX,
      barY - 10,
    );
    const hMax = 58;
    const drawBar = (label: string, value: number, x: number, color: string) => {
      const hh = Math.min(hMax, Math.max(4, (value / Math.max(1, v.analyticDropPa)) * hMax));
      roundedRect(ctx, x, barY + 46 - hh, 46, hh, 6);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.fillStyle = dark ? '#cbd5e1' : '#334155';
      ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
      ctx.fillText(label, x - 4, barY + 60);
      ctx.fillText(`${value.toFixed(0)} Pa`, x - 8, barY + 73);
    };
    drawBar('measured mean', v.pressureDropPa, barX + 10, '#0ea5e9');
    drawBar('Bernoulli analytic', v.analyticDropPa, barX + 84, '#8b5cf6');
    ctx.restore();
  }
  ctx.save();
  ctx.fillStyle = dark ? 'rgba(148,163,184,0.9)' : 'rgba(51,65,85,0.78)';
  ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(
    '1D quasi-steady streamline model (continuity + Bernoulli) · not SPH · not turbulence DNS/LES',
    x0,
    118,
  );
  ctx.restore();
}

function drawPipe(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: FluidRenderState,
): void {
  const { diag, doc, theme } = state;
  const p = diag?.pipe ?? null;
  const dark = theme === 'dark';
  const isNarrow = w < 980;
  const leftMargin = isNarrow ? 40 : Math.min(330, w * 0.24);
  const rightMargin = isNarrow ? 40 : Math.min(350, w * 0.25);
  const availW = Math.max(220, w - leftMargin - rightMargin);
  const tubeW = availW * 0.82;
  const x0 = leftMargin + (availW - tubeW) / 2;
  const centerY = 200 + Math.max(140, h - 520) * 0.42;
  const radiusPx = Math.min(120, Math.max(56, tubeW * 0.09));
  ctx.save();
  // pipe walls
  ctx.fillStyle = dark ? 'rgba(15,23,42,0.6)' : 'rgba(255,255,255,0.55)';
  ctx.fillRect(x0, centerY - radiusPx - 18, tubeW, radiusPx * 2 + 36);
  ctx.fillStyle = dark ? 'rgba(56,189,248,0.16)' : 'rgba(14,165,233,0.12)';
  ctx.fillRect(x0, centerY - radiusPx, tubeW, radiusPx * 2);
  ctx.strokeStyle = dark ? 'rgba(186,230,253,0.8)' : 'rgba(3,105,161,0.7)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x0, centerY - radiusPx);
  ctx.lineTo(x0 + tubeW, centerY - radiusPx);
  ctx.moveTo(x0, centerY + radiusPx);
  ctx.lineTo(x0 + tubeW, centerY + radiusPx);
  ctx.stroke();
  // velocity profile (arrows) driven by radialVelocity
  if (p) {
    const vel = p.radialVelocity;
    const n = vel.length;
    const maxU = Math.max(1e-6, p.maxVelocityMps || 1e-6);
    const arrows = 24;
    ctx.strokeStyle = dark ? 'rgba(186,230,253,0.9)' : 'rgba(2,132,199,0.85)';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 2;
    for (let a = 0; a < arrows; a += 1) {
      const frac = (a + 0.5) / arrows;
      const idx = Math.min(n - 1, Math.round((1 - frac) * (n - 1)));
      const u = (vel[idx] ?? Math.max(0, p.meanVelocityMps)) / maxU;
      for (const dir of [1, -1] as const) {
        const yy = centerY + dir * frac * radiusPx;
        const len = Math.max(2, u * (tubeW * 0.22));
        const startX = x0 + tubeW * 0.35;
        ctx.beginPath();
        ctx.moveTo(startX, yy);
        ctx.lineTo(startX + len, yy);
        ctx.stroke();
        if (len > 8) {
          ctx.beginPath();
          ctx.moveTo(startX + len, yy);
          ctx.lineTo(startX + len - 6, yy - 4);
          ctx.lineTo(startX + len - 6, yy + 4);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    // dye streak schematic: laminar parabolic vs turbulent mixed indicator
    const turbulent = p.regime !== 'laminar';
    const t = p.timeSec;
    for (let s = 0; s < 10; s += 1) {
      const baseY = centerY + ((s + 0.5) / 10 - 0.5) * radiusPx * 1.6;
      ctx.beginPath();
      const amp = turbulent ? radiusPx * 0.12 : 0;
      for (let i = 0; i <= 60; i += 1) {
        const frac = i / 60;
        const x = x0 + frac * tubeW;
        const profile = turbulent
          ? 0.9
          : Math.max(0.1, 1 - Math.pow((baseY - centerY) / radiusPx, 2));
        const phase = frac * (turbulent ? 26 : 10) + s * 1.7 - t * (turbulent ? 7 : 2.4);
        const y =
          baseY +
          Math.sin(phase) * amp * (turbulent ? 0.4 + frac * 0.8 : 0.04) +
          (turbulent ? Math.sin(phase * 1.7 + s) * amp * 0.35 : 0);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        void profile;
      }
      ctx.strokeStyle =
        s % 2 === 0
          ? dark
            ? 'rgba(244,114,182,0.8)'
            : 'rgba(219,39,119,0.75)'
          : dark
            ? 'rgba(250,204,21,0.7)'
            : 'rgba(234,88,12,0.7)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.restore();
  if (p) {
    ctx.save();
    ctx.fillStyle = dark ? '#e2e8f0' : '#0f172a';
    ctx.font = '700 13px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(
      `Q measured ${p.flowRateM3S.toExponential(3)} m³/s · Poiseuille ${p.analyticFlowRateM3S.toExponential(3)} m³/s · error ${(p.errorFraction * 100).toFixed(2)}%`,
      x0,
      centerY + radiusPx + 62,
    );
    ctx.fillStyle = dark ? '#cbd5e1' : '#334155';
    ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(
      `R = ${(p.radiusM * 1000).toFixed(1)} mm · Δp = ${p.deltaPressurePa.toFixed(0)} Pa · L = ${p.lengthM.toFixed(2)} m · μ = ${p.viscosityPaS.toExponential(2)} Pa·s · v̄ = ${p.meanVelocityMps.toFixed(3)} m/s`,
      x0,
      centerY + radiusPx + 84,
    );
    ctx.fillStyle =
      p.regime === 'laminar' ? '#22c55e' : p.regime === 'transitional' ? '#f59e0b' : '#ef4444';
    ctx.font = '800 13px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(
      `Re = ${p.reynolds.toFixed(0)} · ${p.regime} indicator`,
      x0,
      centerY + radiusPx + 108,
    );
    ctx.restore();
  }
  ctx.save();
  ctx.fillStyle = dark ? 'rgba(148,163,184,0.9)' : 'rgba(51,65,85,0.78)';
  ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(
    'Radial finite-volume laminar pipe benchmark (Poiseuille) · dye colouring is a schematic regime indicator, not DNS/LES turbulence',
    x0,
    118,
  );
  ctx.restore();
  void doc;
}

export function drawFluidScene(
  canvas: HTMLCanvasElement,
  state: FluidRenderState,
  cssWidth: number,
  cssHeight: number,
  dpr: number,
): void {
  const pxW = Math.max(1, Math.round(cssWidth * dpr));
  const pxH = Math.max(1, Math.round(cssHeight * dpr));
  if (canvas.width !== pxW || canvas.height !== pxH) {
    canvas.width = pxW;
    canvas.height = pxH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  drawBackground(ctx, cssWidth, cssHeight, state.theme);
  const mode = state.diag?.mode ?? state.doc.fluid?.mode ?? 'sph';
  if (mode === 'heightfield') drawHeightfield(ctx, cssWidth, cssHeight, state);
  else if (mode === 'venturi') drawVenturi(ctx, cssWidth, cssHeight, state);
  else if (mode === 'pipe') drawPipe(ctx, cssWidth, cssHeight, state);
  else drawSph(ctx, cssWidth, cssHeight, state);
}
