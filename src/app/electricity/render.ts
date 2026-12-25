import { ELECTRICITY_CONFIG } from '../../config/electricity';
import { resistorColorBands } from '../../sim/electricity/components';
import { fieldSampleAt } from '../../sim/electricity/fields';
import {
  circuitTransform,
  componentTerminalWorld,
  diodeColorHex,
  type FieldSceneData,
} from './helpers';
import type { ElectricityDiagnostics } from '../../sim/electricity/solver';
import type { CircuitComponentIR, SceneDocument, Vec3 } from '../../sim/ir';

export interface ElectricityRenderState {
  readonly doc: SceneDocument;
  readonly diag: ElectricityDiagnostics | null;
  readonly theme: 'light' | 'dark';
  readonly selectedId: string | null;
  readonly wireFrom: string | null;
  readonly pointerWorld: [number, number] | null;
  readonly fieldScene: FieldSceneData | null;
  readonly probe: { readonly xM: number; readonly yM: number };
  readonly showVectors: boolean;
  readonly colorBlindSafe: boolean;
  readonly reducedMotion: boolean;
  readonly screenshot: boolean;
  readonly timeSec: number;
}

type Ctx = CanvasRenderingContext2D;

const AMBER = '#f59e0b';
const CYAN = '#22d3ee';
const VIOLET = '#8b5cf6';
const ROSE = '#f43f5e';
const EMERALD = '#10b981';

function bg(ctx: Ctx, w: number, h: number, dark: boolean): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  if (dark) {
    g.addColorStop(0, '#0b1020');
    g.addColorStop(0.55, '#121531');
    g.addColorStop(1, '#080a17');
  } else {
    g.addColorStop(0, '#f8fafc');
    g.addColorStop(0.55, '#eef2ff');
    g.addColorStop(1, '#e0f2fe');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const glow = ctx.createRadialGradient(
    w * 0.5,
    h * 0.45,
    8,
    w * 0.5,
    h * 0.45,
    Math.max(w, h) * 0.62,
  );
  if (dark) {
    glow.addColorStop(0, 'rgba(99,102,241,0.20)');
    glow.addColorStop(1, 'rgba(99,102,241,0)');
  } else {
    glow.addColorStop(0, 'rgba(255,255,255,0.75)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
  }
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
}

function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const q = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + q, y);
  ctx.lineTo(x + w - q, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + q);
  ctx.lineTo(x + w, y + h - q);
  ctx.quadraticCurveTo(x + w, y + h, x + w - q, y + h);
  ctx.lineTo(x + q, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - q);
  ctx.lineTo(x, y + q);
  ctx.quadraticCurveTo(x, y, x + q, y);
  ctx.closePath();
}

function text(
  ctx: Ctx,
  value: string,
  x: number,
  y: number,
  color: string,
  options?: { readonly align?: CanvasTextAlign; readonly size?: number; readonly bold?: boolean },
): void {
  ctx.font = `${options?.bold ? 700 : 600} ${options?.size ?? 11}px ui-sans-serif, system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = options?.align ?? 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

function fmtNum(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e5 || a < 1e-3)) return v.toExponential(1);
  return v.toFixed(digits);
}

function fmtCurrent(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1) return `${v.toFixed(2)} A`;
  if (a >= 1e-3) return `${(v * 1e3).toFixed(1)} mA`;
  if (a >= 1e-6) return `${(v * 1e6).toFixed(1)} µA`;
  return `${v.toExponential(1)} A`;
}

function fmtResistance(v: number): string {
  if (!Number.isFinite(v)) return '—';
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)} MΩ`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)} kΩ`;
  return `${v.toFixed(1)} Ω`;
}

function wireEndpoints(
  comps: readonly CircuitComponentIR[],
  from: string,
  to: string,
): [[number, number], [number, number]] | null {
  const [fc, ft] = from.split(':');
  const [tc, tt] = to.split(':');
  const fComp = comps.find((c) => c.id === fc);
  const tComp = comps.find((c) => c.id === tc);
  if (!fComp || !tComp || !ft || !tt) return null;
  return [componentTerminalWorld(fComp, ft), componentTerminalWorld(tComp, tt)];
}

function drawCircuit(ctx: Ctx, w: number, h: number, state: ElectricityRenderState): void {
  const dark = state.theme === 'dark';
  const circuit = state.doc.electricity?.circuit;
  const comps = circuit?.components ?? [];
  const wires = circuit?.wires ?? [];
  const diag = state.diag?.circuit ?? null;
  const tr = circuitTransform(w, h);
  const ink = dark ? '#e2e8f0' : '#0f172a';
  const muted = dark ? '#94a3b8' : '#475569';
  const board = dark ? 'rgba(148,163,184,0.10)' : 'rgba(15,23,42,0.07)';

  // Board panel and grid
  ctx.save();
  const [bx0, by0] = tr.worldToScreen(-0.3, 2.05);
  const [bx1, by1] = tr.worldToScreen(4.35, 0.05);
  rr(ctx, bx0 - 10, by0 - 10, bx1 - bx0 + 20, by1 - by0 + 20, 22);
  ctx.fillStyle = dark ? 'rgba(15,23,42,0.55)' : 'rgba(255,255,255,0.72)';
  ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.22)' : 'rgba(15,23,42,0.12)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = board;
  for (let gx = 0; gx <= 4.5; gx += 0.5) {
    const [sx] = tr.worldToScreen(gx, 0);
    ctx.beginPath();
    ctx.moveTo(sx, by0);
    ctx.lineTo(sx, by1);
    ctx.stroke();
  }
  for (let gy = 0; gy <= 2; gy += 0.5) {
    const [, sy] = tr.worldToScreen(0, gy);
    ctx.beginPath();
    ctx.moveTo(bx0, sy);
    ctx.lineTo(bx1, sy);
    ctx.stroke();
  }

  // Wires with current flow particles
  for (const wire of wires) {
    const pts = wireEndpoints(comps, wire.from, wire.to);
    if (!pts) continue;
    const [p0w, p1w] = pts;
    const [x0, y0] = tr.worldToScreen(p0w[0], p0w[1]);
    const [x1, y1] = tr.worldToScreen(p1w[0], p1w[1]);
    const midX = (x0 + x1) / 2;
    const sag = Math.min(70, Math.hypot(x1 - x0, y1 - y0) * ELECTRICITY_CONFIG.render.wireSag);
    const cpx = midX;
    const cpy = (y0 + y1) / 2 + sag;
    const compId = wire.from.split(':')[0] ?? '';
    const reading = diag?.readings[compId];
    const current = Math.abs(reading?.currentA ?? 0);
    const glow = Math.min(1, Math.log10(1 + current / 1e-4) / 3.2);
    ctx.lineCap = 'round';
    ctx.strokeStyle = dark ? 'rgba(15,23,42,0.9)' : 'rgba(100,116,139,0.35)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cpx, cpy, x1, y1);
    ctx.stroke();
    ctx.strokeStyle =
      current > 1e-5 ? `rgba(245,158,11,${0.55 + glow * 0.45})` : dark ? '#64748b' : '#94a3b8';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cpx, cpy, x1, y1);
    ctx.stroke();
    if (current > 1e-6 && !state.reducedMotion) {
      const count = ELECTRICITY_CONFIG.render.flowParticleCount;
      const speed = Math.min(2.4, 0.25 + Math.log10(1 + current / 1e-4) * 0.55);
      const dir = (reading?.currentA ?? 0) < 0 ? -1 : 1;
      for (let i = 0; i < count; i += 1) {
        const phase = (((state.timeSec * speed * dir + i / count) % 1) + 1) % 1;
        const t = phase;
        const u = 1 - t;
        const px = u * u * x0 + 2 * u * t * cpx + t * t * x1;
        const py = u * u * y0 + 2 * u * t * cpy + t * t * y1;
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Pending wire preview
  if (state.wireFrom) {
    const [cid, term] = state.wireFrom.split(':');
    const comp = comps.find((c) => c.id === cid);
    if (comp && term) {
      const [wx, wy] = tr.worldToScreen(
        componentTerminalWorld(comp, term)[0],
        componentTerminalWorld(comp, term)[1],
      );
      const target = state.pointerWorld
        ? tr.worldToScreen(state.pointerWorld[0], state.pointerWorld[1])
        : null;
      if (target) {
        ctx.setLineDash([7, 6]);
        ctx.strokeStyle = CYAN;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(target[0], target[1]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  // Components
  for (const comp of comps) {
    const [sx, sy] = tr.worldToScreen(comp.position[0], comp.position[1]);
    const reading = diag?.readings[comp.id];
    const selected = state.selectedId === comp.id;
    const bw = (ELECTRICITY_CONFIG.render.terminalHitRadiusPx * 2.6 * tr.scale) / 28;
    const halfW = Math.max(34, Math.min(58, 0.36 * tr.scale));
    const halfH = Math.max(20, Math.min(34, 0.22 * tr.scale));
    void bw;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-(comp.rotationY ?? 0));
    // Body
    rr(ctx, -halfW, -halfH, halfW * 2, halfH * 2, 12);
    const bodyGrad = ctx.createLinearGradient(0, -halfH, 0, halfH);
    if (dark) {
      bodyGrad.addColorStop(0, '#334155');
      bodyGrad.addColorStop(1, '#1e293b');
    } else {
      bodyGrad.addColorStop(0, '#ffffff');
      bodyGrad.addColorStop(1, '#e2e8f0');
    }
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.lineWidth = selected ? 2.6 : 1.4;
    ctx.strokeStyle = selected ? CYAN : dark ? 'rgba(148,163,184,0.45)' : 'rgba(15,23,42,0.22)';
    ctx.stroke();

    const kind = comp.kind;
    if (kind === 'battery' || kind === 'acSource') {
      // split body with + / -
      ctx.fillStyle = kind === 'battery' ? AMBER : VIOLET;
      rr(ctx, -halfW, -halfH, halfW * 0.45, halfH * 2, 10);
      ctx.fill();
      text(ctx, kind === 'battery' ? '+' : '~', -halfW * 0.78, 0, '#0b1020', {
        size: 18,
        bold: true,
      });
      text(ctx, kind === 'battery' ? '−' : '~', halfW * 0.78, 0, dark ? '#e2e8f0' : '#0f172a', {
        size: 18,
        bold: true,
      });
      const label =
        kind === 'battery'
          ? `${fmtNum(comp.params.voltage ?? 9, 1)} V`
          : `${fmtNum(comp.params.amplitude ?? 10, 1)} V · ${fmtNum(comp.params.frequency ?? 50, 0)} Hz`;
      text(ctx, label, 0, 0, dark ? '#f8fafc' : '#0f172a', { size: 10.5, bold: true });
    } else if (kind === 'resistor') {
      const bands = resistorColorBands(comp.params.resistance ?? 100);
      for (let i = 0; i < 4; i += 1) {
        const bx = -halfW * 0.5 + i * halfW * 0.34;
        ctx.fillStyle = bands.colors[i] ?? '#111827';
        ctx.fillRect(bx, -halfH + 3, halfW * 0.16, halfH * 2 - 6);
      }
      text(ctx, fmtResistance(comp.params.resistance ?? 100), 0, halfH + 12, muted, { size: 10 });
    } else if (kind === 'capacitor') {
      ctx.strokeStyle = dark ? '#e2e8f0' : '#0f172a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-8, -halfH + 5);
      ctx.lineTo(-8, halfH - 5);
      ctx.moveTo(8, -halfH + 5);
      ctx.lineTo(8, halfH - 5);
      ctx.stroke();
      text(ctx, `${fmtNum((comp.params.capacitance ?? 1e-4) * 1e6, 1)} µF`, 0, halfH + 12, muted, {
        size: 10,
      });
    } else if (kind === 'inductor') {
      ctx.strokeStyle = dark ? '#fbbf24' : '#b45309';
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 4; i += 1) {
        ctx.beginPath();
        ctx.arc(-halfW * 0.45 + i * halfW * 0.3, 0, halfH * 0.42, Math.PI, 0);
        ctx.stroke();
      }
      text(ctx, `${fmtNum((comp.params.inductance ?? 0.01) * 1000, 1)} mH`, 0, halfH + 12, muted, {
        size: 10,
      });
    } else if (kind === 'switch') {
      const closed = (comp.params.closed ?? 0) > 0.5;
      ctx.strokeStyle = closed ? EMERALD : ROSE;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-halfW * 0.55, 0);
      ctx.lineTo(closed ? halfW * 0.55 : halfW * 0.3, closed ? 0 : -halfH * 0.65);
      ctx.stroke();
      ctx.fillStyle = closed ? EMERALD : ROSE;
      ctx.beginPath();
      ctx.arc(-halfW * 0.55, 0, 4, 0, Math.PI * 2);
      ctx.arc(halfW * 0.55, 0, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'led') {
      const lit = reading?.lit === true;
      const color = diodeColorHex(comp.params.color);
      if (lit) {
        const g = ctx.createRadialGradient(0, 0, 4, 0, 0, halfW * 2.4);
        g.addColorStop(0, color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, halfW * 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = lit ? color : dark ? '#475569' : '#cbd5e1';
      ctx.beginPath();
      ctx.arc(0, 0, halfH * 0.72, 0, Math.PI * 2);
      ctx.fill();
      text(ctx, lit ? 'ON' : 'LED', 0, 0, lit ? '#0b1020' : dark ? '#e2e8f0' : '#0f172a', {
        size: 9,
        bold: true,
      });
    } else if (kind === 'lamp') {
      const b = Math.min(1, Math.max(0, reading?.brightness ?? 0));
      if (b > 0.02) {
        const g = ctx.createRadialGradient(0, 0, 3, 0, 0, halfW * 2.2);
        g.addColorStop(0, `rgba(253,224,71,${0.25 + b * 0.6})`);
        g.addColorStop(1, 'rgba(253,224,71,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, halfW * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = `rgba(253,224,71,${0.15 + b * 0.85})`;
      ctx.beginPath();
      ctx.arc(0, 0, halfH * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = dark ? '#fbbf24' : '#b45309';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-6, 4);
      ctx.lineTo(-2, -4);
      ctx.lineTo(2, 4);
      ctx.lineTo(6, -4);
      ctx.stroke();
    } else if (kind === 'fuse') {
      const blown = reading?.fuseBlown === true;
      ctx.fillStyle = blown ? ROSE : dark ? '#475569' : '#94a3b8';
      rr(ctx, -halfW * 0.72, -6, halfW * 1.44, 12, 6);
      ctx.fill();
      if (blown) {
        ctx.strokeStyle = '#fecdd3';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-halfW * 0.5, -5);
        ctx.lineTo(halfW * 0.5, 5);
        ctx.moveTo(halfW * 0.5, -5);
        ctx.lineTo(-halfW * 0.5, 5);
        ctx.stroke();
      }
    } else if (kind === 'motor' || kind === 'generator') {
      ctx.strokeStyle = dark ? '#93c5fd' : '#2563eb';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, halfH * 0.68, 0, Math.PI * 2);
      ctx.stroke();
      const ang = reading?.angleRad ?? 0;
      ctx.save();
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(-halfH * 0.55, 0);
      ctx.lineTo(halfH * 0.55, 0);
      ctx.stroke();
      ctx.restore();
      text(ctx, kind === 'motor' ? 'M' : 'G', 0, -halfH - 9, ink, { size: 10, bold: true });
    } else if (kind === 'ground') {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.moveTo(-14 + i * 4, -8 + i * 7);
        ctx.lineTo(14 - i * 4, -8 + i * 7);
        ctx.stroke();
      }
    } else if (kind === 'voltmeter' || kind === 'ammeter') {
      ctx.fillStyle = dark ? '#0f172a' : '#f8fafc';
      ctx.beginPath();
      ctx.arc(0, 0, halfH * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = kind === 'voltmeter' ? EMERALD : AMBER;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      text(ctx, kind === 'voltmeter' ? 'V' : 'A', 0, 0, ink, { size: 15, bold: true });
    }

    // Current label on body, selected readout
    if (reading && kind !== 'ground' && kind !== 'switch') {
      const val = selected
        ? `${fmtCurrent(reading.currentA)} · ${fmtNum(reading.voltageV, 2)} V`
        : fmtCurrent(reading.currentA);
      text(ctx, val, 0, -halfH - 12, selected ? CYAN : muted, { size: 9.5, bold: selected });
    }
    ctx.restore();

    // Terminals (unrotated world positions)
    for (const term of Object.keys(terminalOffsetsFor(comp.kind))) {
      const [tx, ty] = tr.worldToScreen(
        componentTerminalWorld(comp, term)[0],
        componentTerminalWorld(comp, term)[1],
      );
      const active = state.wireFrom === `${comp.id}:${term}`;
      ctx.beginPath();
      ctx.arc(tx, ty, active ? 8 : 5, 0, Math.PI * 2);
      ctx.fillStyle = active ? CYAN : dark ? '#cbd5e1' : '#334155';
      ctx.fill();
      ctx.strokeStyle = active ? '#ffffff' : dark ? '#0f172a' : '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function terminalOffsetsFor(kind: string): Record<string, [number, number]> {
  if (kind === 'ground') return { gnd: [0, 0.16] };
  if (kind === 'battery' || kind === 'acSource') return { neg: [-0.52, 0], pos: [0.52, 0] };
  return { a: [-0.52, 0], b: [0.52, 0] };
}

function fieldBox(w: number, h: number): { x: number; y: number; size: number } {
  const narrow = w < 1020;
  const left = narrow ? 24 : Math.min(345, w * 0.26);
  const right = narrow ? 24 : Math.min(365, w * 0.28);
  const top = 150;
  const bottom = narrow ? 190 : 190;
  const availW = Math.max(180, w - left - right);
  const availH = Math.max(180, h - top - bottom);
  const size = Math.min(availW, availH);
  return { x: left + (availW - size) / 2, y: top + (availH - size) / 2, size };
}

function drawFields(ctx: Ctx, w: number, h: number, state: ElectricityRenderState): void {
  const dark = state.theme === 'dark';
  const fields = state.doc.electricity?.fields;
  const sources = fields?.sources ?? [];
  const scene = state.fieldScene;
  const extent = scene?.extentM ?? 0.16;
  const box = fieldBox(w, h);
  const proj = fieldScreenProjection(w, h, extent);
  const toScreen = proj.toScreen;
  const cx = box.x + box.size / 2;

  rr(ctx, box.x - 10, box.y - 10, box.size + 20, box.size + 20, 22);
  ctx.fillStyle = dark ? 'rgba(15,23,42,0.62)' : 'rgba(255,255,255,0.72)';
  ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.25)' : 'rgba(15,23,42,0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Subtle grid
  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.10)' : 'rgba(15,23,42,0.07)';
  const gridN = 8;
  for (let i = 0; i <= gridN; i += 1) {
    const t = box.x + (box.size * i) / gridN;
    ctx.beginPath();
    ctx.moveTo(t, box.y);
    ctx.lineTo(t, box.y + box.size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(box.x, t);
    ctx.lineTo(box.x + box.size, t);
    ctx.stroke();
  }

  // Equipotential contours
  if (scene) {
    ctx.lineWidth = 1.4;
    for (const seg of scene.contourSegments) {
      const [x1, y1] = toScreen(seg.x1, seg.y1);
      const [x2, y2] = toScreen(seg.x2, seg.y2);
      const hue = 200 + ((Math.abs(seg.level) * 37) % 120);
      ctx.strokeStyle = dark ? `hsla(${hue}, 70%, 68%, 0.55)` : `hsla(${hue}, 65%, 42%, 0.55)`;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  }

  // Field lines with arrowheads
  if (scene) {
    for (const line of scene.lines) {
      if (line.points.length < 2) continue;
      ctx.strokeStyle = dark ? 'rgba(56,189,248,0.72)' : 'rgba(2,132,199,0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      line.points.forEach((p, i) => {
        const [sx, sy] = toScreen(p[0], p[1]);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
      const mid = line.points[Math.floor(line.points.length * 0.5)];
      const next =
        line.points[Math.min(line.points.length - 1, Math.floor(line.points.length * 0.5) + 1)];
      if (mid && next) {
        const [ax, ay] = toScreen(mid[0], mid[1]);
        const [bx, by] = toScreen(next[0], next[1]);
        const ang = Math.atan2(by - ay, bx - ax);
        const s = 5.5;
        ctx.fillStyle = dark ? 'rgba(125,211,252,0.9)' : 'rgba(3,105,161,0.85)';
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx - s * Math.cos(ang - 0.4), by - s * Math.sin(ang - 0.4));
        ctx.lineTo(bx - s * Math.cos(ang + 0.4), by - s * Math.sin(ang + 0.4));
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // Field vectors grid
  if (state.showVectors && sources.length > 0) {
    const n = ELECTRICITY_CONFIG.fields.fieldVectorCount;
    const step = (extent * 2) / (n <= 1 ? 1 : n - 1);
    const samples: {
      readonly x: number;
      readonly y: number;
      readonly ex: number;
      readonly ey: number;
      readonly mag: number;
    }[] = [];
    let maxMag = 0;
    for (let j = 0; j < n; j += 1) {
      for (let i = 0; i < n; i += 1) {
        const x = -extent + i * step;
        const y = -extent + j * step;
        const s = fieldSampleAt(sources, x, y, 0);
        const mag = Math.hypot(s.ex, s.ey);
        if (Number.isFinite(mag)) {
          samples.push({ x, y, ex: s.ex, ey: s.ey, mag });
          if (mag > maxMag) maxMag = mag;
        }
      }
    }
    const maxLen = (box.size / n) * 0.75;
    for (const s of samples) {
      if (s.mag < maxMag * 1e-4) continue;
      const len = Math.min(maxLen, maxLen * Math.sqrt(s.mag / Math.max(1e-30, maxMag)));
      const [sx, sy] = toScreen(s.x, s.y);
      const dx = (s.ex / s.mag) * len;
      const dy = -(s.ey / s.mag) * len;
      ctx.strokeStyle = dark ? 'rgba(196,181,253,0.8)' : 'rgba(124,58,237,0.7)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(sx - dx / 2, sy - dy / 2);
      ctx.lineTo(sx + dx / 2, sy + dy / 2);
      ctx.stroke();
    }
  }

  // Sources
  for (const src of sources) {
    if (src.kind === 'pointCharge') {
      const [sx, sy] = toScreen(src.position[0], src.position[1]);
      const q = src.params.q ?? ELECTRICITY_CONFIG.fields.defaultChargeC;
      const pos = q >= 0;
      const color = pos ? ROSE : '#3b82f6';
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(sx, sy, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      text(ctx, pos ? '+' : '−', sx, sy - 1, '#ffffff', { size: 20, bold: true });
      text(ctx, `${fmtNum(q * 1e6, 1)} µC`, sx, sy + 24, dark ? '#e2e8f0' : '#0f172a', {
        size: 10,
      });
    } else if (src.kind === 'dipole') {
      const q = src.params.q ?? ELECTRICITY_CONFIG.fields.defaultChargeC;
      const sep = src.params.separationM ?? ELECTRICITY_CONFIG.fields.defaultPairSeparationM;
      const pairs: [number, number, boolean][] = [
        [sep / 2, 1, true],
        [-sep / 2, -1, false],
      ];
      for (const [dx, , pos] of pairs) {
        const [sx, sy] = toScreen(src.position[0] + dx, src.position[1]);
        ctx.fillStyle = pos ? ROSE : '#3b82f6';
        ctx.beginPath();
        ctx.arc(sx, sy, 12, 0, Math.PI * 2);
        ctx.fill();
        text(ctx, pos ? '+' : '−', sx, sy - 1, '#ffffff', { size: 18, bold: true });
      }
      void q;
    } else if (src.kind === 'plates') {
      const gapDisplay = src.params.plateHeightM ?? ELECTRICITY_CONFIG.fields.defaultPlateHeightM;
      const voltage = src.params.voltageV ?? ELECTRICITY_CONFIG.fields.defaultPlateVoltageV;
      const halfH = Math.max(0.008, gapDisplay * 2.2);
      const halfW = Math.max(
        0.012,
        (src.params.areaM2 ?? ELECTRICITY_CONFIG.fields.defaultPlateAreaM2) ** 0.5 * 2,
      );
      const [px0, py0] = toScreen(-halfW, halfH);
      const [px1, py1] = toScreen(halfW, -halfH);
      ctx.fillStyle = ROSE;
      rr(ctx, px0, py0 - 4, px1 - px0, 8, 4);
      ctx.fill();
      ctx.fillStyle = '#3b82f6';
      rr(ctx, px0, py1 - 4, px1 - px0, 8, 4);
      ctx.fill();
      text(ctx, '+', px0 - 12, py0, ROSE, { size: 16, bold: true });
      text(ctx, '−', px0 - 12, py1, '#3b82f6', { size: 16, bold: true });
      const [vx, vy] = toScreen(0, halfH * 0.55);
      ctx.strokeStyle = dark ? '#e2e8f0' : '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(vx, vy);
      ctx.lineTo(vx, vy + (py1 - py0) * 0.45);
      ctx.stroke();
      text(ctx, `${fmtNum(voltage, 0)} V`, vx + 8, (py0 + py1) / 2, dark ? '#f1f5f9' : '#0f172a', {
        size: 10,
      });
    } else {
      const [sx, sy] = toScreen(src.position[0], src.position[1]);
      ctx.fillStyle = src.kind === 'barMagnet' ? VIOLET : CYAN;
      rr(ctx, sx - 16, sy - 10, 32, 20, 8);
      ctx.fill();
      text(ctx, src.kind, sx, sy + 22, dark ? '#e2e8f0' : '#0f172a', { size: 9 });
    }
  }

  // Probe marker
  const probe = state.probe;
  const [prx, pry] = toScreen(probe.xM, probe.yM);
  const sample = fieldSampleAt(sources, probe.xM, probe.yM, 0);
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(prx, pry, 9, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(prx - 14, pry);
  ctx.lineTo(prx + 14, pry);
  ctx.moveTo(prx, pry - 14);
  ctx.lineTo(prx, pry + 14);
  ctx.stroke();
  const mag = Math.hypot(sample.ex, sample.ey);
  if (mag > 1e-12) {
    const len = 46;
    const ex = prx + (sample.ex / mag) * len;
    const ey = pry - (sample.ey / mag) * len;
    ctx.strokeStyle = EMERALD;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(prx, pry);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    const ang = Math.atan2(ey - pry, ex - prx);
    ctx.fillStyle = EMERALD;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - 8 * Math.cos(ang - 0.4), ey - 8 * Math.sin(ang - 0.4));
    ctx.lineTo(ex - 8 * Math.cos(ang + 0.4), ey - 8 * Math.sin(ang + 0.4));
    ctx.closePath();
    ctx.fill();
  }
  text(
    ctx,
    `probe (${fmtNum(probe.xM, 3)}, ${fmtNum(probe.yM, 3)}) m · |E| ${mag.toExponential(2)} V/m`,
    cx,
    box.y + box.size + 14,
    dark ? '#cbd5e1' : '#334155',
    { size: 10.5 },
  );
}

function drawMagnet(ctx: Ctx, w: number, h: number, state: ElectricityRenderState): void {
  const dark = state.theme === 'dark';
  const magnet = state.diag?.magnet ?? null;
  const lorentz = magnet?.lorentz ?? null;
  const box = fieldBox(w, h);
  const cx = box.x + box.size / 2;
  const cy = box.y + box.size / 2;
  rr(ctx, box.x - 10, box.y - 10, box.size + 20, box.size + 20, 22);
  ctx.fillStyle = dark ? 'rgba(15,23,42,0.62)' : 'rgba(255,255,255,0.72)';
  ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.25)' : 'rgba(15,23,42,0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();

  if (!lorentz) {
    text(ctx, '—', cx, cy, dark ? '#94a3b8' : '#475569', { size: 18 });
    return;
  }
  const pts: Vec3[] = [...lorentz.trail, lorentz.position];
  const bx0 = Math.min(...pts.map((p) => p[0]));
  const bx1 = Math.max(...pts.map((p) => p[0]));
  const by0 = Math.min(...pts.map((p) => p[1]));
  const by1 = Math.max(...pts.map((p) => p[1]));
  const spanX = Math.max(1e-12, bx1 - bx0);
  const spanY = Math.max(1e-12, by1 - by0);
  const span = Math.max(spanX, spanY, lorentz.radiusAnalyticM * 2, 1e-12);
  const scale = (box.size * 0.72) / span;
  const midX = (bx0 + bx1) / 2;
  const midY = (by0 + by1) / 2;
  const toScreen = (x: number, y: number): [number, number] => [
    cx + (x - midX) * scale,
    cy - (y - midY) * scale,
  ];

  // B field dots/crosses
  const bz = lorentz.fields.magnetic[2] ?? 0;
  const bMag = Math.hypot(...lorentz.fields.magnetic);
  const nMark = 6;
  for (let j = 0; j < nMark; j += 1) {
    for (let i = 0; i < nMark; i += 1) {
      const px = box.x + ((i + 0.5) * box.size) / nMark;
      const py = box.y + ((j + 0.5) * box.size) / nMark;
      ctx.strokeStyle = bz >= 0 ? 'rgba(96,165,250,0.45)' : 'rgba(244,114,182,0.45)';
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(px, py, 3.5, 0, Math.PI * 2);
      if (bz >= 0) {
        ctx.fill();
      } else {
        ctx.moveTo(px - 4, py - 4);
        ctx.lineTo(px + 4, py + 4);
        ctx.moveTo(px + 4, py - 4);
        ctx.lineTo(px - 4, py + 4);
        ctx.stroke();
      }
    }
  }

  // E field arrows (selector)
  if (Math.abs(lorentz.fields.electric[1] ?? 0) > 1e-9) {
    const ey = lorentz.fields.electric[1] ?? 0;
    ctx.strokeStyle = dark ? 'rgba(251,191,36,0.6)' : 'rgba(217,119,6,0.55)';
    ctx.lineWidth = 1.6;
    for (let i = 1; i < 5; i += 1) {
      const px = box.x + (box.size * i) / 5;
      const yTop = box.y + 24;
      const yBot = box.y + box.size - 24;
      const dir = ey >= 0 ? 1 : -1;
      const y0 = dir > 0 ? yBot : yTop;
      const y1 = dir > 0 ? yTop : yBot;
      ctx.beginPath();
      ctx.moveTo(px, y0);
      ctx.lineTo(px, y1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px, y1);
      ctx.lineTo(px - 4, y1 + dir * 8);
      ctx.lineTo(px + 4, y1 + dir * 8);
      ctx.closePath();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fill();
    }
  }

  // Trail
  if (pts.length > 1) {
    ctx.strokeStyle = dark ? 'rgba(34,211,238,0.85)' : 'rgba(8,145,178,0.85)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    pts.forEach((p, i) => {
      const [sx, sy] = toScreen(p[0], p[1]);
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.stroke();
  }
  const [px, py] = toScreen(lorentz.position[0], lorentz.position[1]);
  const isElectron = lorentz.chargeC < 0;
  ctx.fillStyle = isElectron ? '#60a5fa' : ROSE;
  ctx.beginPath();
  ctx.arc(px, py, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, isElectron ? '−' : '+', px, py - 0.5, '#ffffff', { size: 13, bold: true });

  // Velocity arrow
  const v = lorentz.velocity;
  const vMag = Math.hypot(...v);
  if (vMag > 0) {
    const len = 40;
    const ux = (v[0] / vMag) * len;
    const uy = -(v[1] / vMag) * len;
    ctx.strokeStyle = EMERALD;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + ux, py + uy);
    ctx.stroke();
  }

  text(
    ctx,
    `|B| = ${bMag.toExponential(2)} T · time warp ×${lorentz.timeWarpFactor.toExponential(1)}`,
    cx,
    box.y + box.size + 14,
    dark ? '#cbd5e1' : '#334155',
    { size: 10.5 },
  );
}

function drawHall(ctx: Ctx, w: number, h: number, state: ElectricityRenderState): void {
  const dark = state.theme === 'dark';
  const hall = state.diag?.magnet?.hall;
  const box = fieldBox(w, h);
  const cx = box.x + box.size / 2;
  const cy = box.y + box.size / 2;
  rr(ctx, box.x - 10, box.y - 10, box.size + 20, box.size + 20, 22);
  ctx.fillStyle = dark ? 'rgba(15,23,42,0.62)' : 'rgba(255,255,255,0.72)';
  ctx.fill();
  if (!hall) {
    text(
      ctx,
      'Hall sketch — add hall params to a magnet document',
      cx,
      cy,
      dark ? '#94a3b8' : '#475569',
    );
    return;
  }
  const slabW = box.size * 0.72;
  const slabH = slabW * 0.32;
  const x0 = cx - slabW / 2;
  const y0 = cy - slabH / 2;
  ctx.fillStyle = dark ? 'rgba(51,65,85,0.85)' : 'rgba(203,213,225,0.85)';
  rr(ctx, x0, y0, slabW, slabH, 12);
  ctx.fill();
  ctx.strokeStyle = dark ? '#94a3b8' : '#475569';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Current arrow along slab
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x0 + 14, cy);
  ctx.lineTo(x0 + slabW - 14, cy);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x0 + slabW - 14, cy);
  ctx.lineTo(x0 + slabW - 26, cy - 7);
  ctx.lineTo(x0 + slabW - 26, cy + 7);
  ctx.closePath();
  ctx.fillStyle = AMBER;
  ctx.fill();
  text(
    ctx,
    `I = ${fmtNum(hall.currentA, 2)} A`,
    x0 + slabW / 2,
    y0 - 14,
    dark ? '#fbbf24' : '#b45309',
    { size: 11, bold: true },
  );
  // Pile-up shading
  const sign = hall.carrierSign === 'positive' ? 1 : -1;
  const topCharge = sign > 0 ? '+' : '−';
  const bottomCharge = sign > 0 ? '−' : '+';
  text(ctx, topCharge, x0 + slabW * 0.3, y0 + 12, topCharge === '+' ? ROSE : '#3b82f6', {
    size: 15,
    bold: true,
  });
  text(ctx, topCharge, x0 + slabW * 0.6, y0 + 12, topCharge === '+' ? ROSE : '#3b82f6', {
    size: 15,
    bold: true,
  });
  text(
    ctx,
    bottomCharge,
    x0 + slabW * 0.3,
    y0 + slabH - 12,
    bottomCharge === '+' ? ROSE : '#3b82f6',
    { size: 15, bold: true },
  );
  text(
    ctx,
    bottomCharge,
    x0 + slabW * 0.6,
    y0 + slabH - 12,
    bottomCharge === '+' ? ROSE : '#3b82f6',
    { size: 15, bold: true },
  );
  text(
    ctx,
    `V_H = ${fmtNum(hall.voltageV * 1e6, 2)} µV`,
    cx,
    y0 + slabH + 26,
    dark ? '#e2e8f0' : '#0f172a',
    { size: 12, bold: true },
  );
  text(
    ctx,
    `B = ${fmtNum(hall.magneticFieldT, 2)} T`,
    cx,
    y0 + slabH + 46,
    dark ? '#94a3b8' : '#475569',
    { size: 10.5 },
  );
}

function drawInduction(ctx: Ctx, w: number, h: number, state: ElectricityRenderState): void {
  const dark = state.theme === 'dark';
  const ind = state.diag?.induction ?? null;
  const box = fieldBox(w, h);
  const cx = box.x + box.size / 2;
  const cy = box.y + box.size / 2;
  rr(ctx, box.x - 10, box.y - 10, box.size + 20, box.size + 20, 22);
  ctx.fillStyle = dark ? 'rgba(15,23,42,0.62)' : 'rgba(255,255,255,0.72)';
  ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.25)' : 'rgba(15,23,42,0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();
  if (!ind) return;
  if (ind.kind === 'coil' && ind.coil) {
    const coilX = cx + box.size * 0.12;
    // Coil loops
    const loops = 7;
    for (let i = 0; i < loops; i += 1) {
      const r = 26 + i * 3.5;
      ctx.strokeStyle = dark ? '#fbbf24' : '#b45309';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(coilX, cy, r * 0.45, r, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    text(ctx, `N = ${ind.coilParams?.turns ?? 0}`, coilX, cy - 84, dark ? '#fbbf24' : '#b45309', {
      size: 11,
      bold: true,
    });
    // Magnet position
    const halfSpan = box.size * 0.3;
    const posNorm = Math.max(-1, Math.min(1, ind.coil.positionM / 0.35));
    const magnetX = coilX - halfSpan - 40 + posNorm * (halfSpan * 0.9);
    ctx.save();
    ctx.translate(magnetX, cy);
    ctx.fillStyle = ROSE;
    rr(ctx, -30, -13, 30, 26, 6);
    ctx.fill();
    ctx.fillStyle = '#3b82f6';
    rr(ctx, 0, -13, 30, 26, 6);
    ctx.fill();
    text(ctx, 'N', -15, 0, '#ffffff', { size: 12, bold: true });
    text(ctx, 'S', 15, 0, '#ffffff', { size: 12, bold: true });
    ctx.restore();
    // Motion arrow
    ctx.strokeStyle = EMERALD;
    ctx.lineWidth = 2.4;
    const dir = (ind.coilParams?.speedMps ?? 0) >= 0 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(magnetX + dir * 42, cy);
    ctx.lineTo(magnetX + dir * 78, cy);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(magnetX + dir * 78, cy);
    ctx.lineTo(magnetX + dir * 68, cy - 7);
    ctx.lineTo(magnetX + dir * 68, cy + 7);
    ctx.closePath();
    ctx.fillStyle = EMERALD;
    ctx.fill();
    // Force arrow (Lenz)
    if (Math.abs(ind.coil.forceN) > 1e-6) {
      const fDir = ind.coil.forceN < 0 ? 1 : -1;
      ctx.strokeStyle = VIOLET;
      ctx.beginPath();
      ctx.moveTo(coilX + fDir * 46, cy);
      ctx.lineTo(coilX + fDir * 92, cy);
      ctx.stroke();
      text(ctx, 'F', coilX + fDir * 100, cy, VIOLET, { size: 12, bold: true });
    }
    text(
      ctx,
      `EMF = ${fmtNum(ind.coil.emfV, 3)} V · I = ${fmtCurrent(ind.coil.currentA)}${ind.coilParams?.circuitOpen ? ' · open' : ''}`,
      cx,
      box.y + box.size + 14,
      dark ? '#cbd5e1' : '#334155',
      { size: 10.5 },
    );
  } else if (ind.kind === 'transformer' && ind.transformer) {
    const t = ind.transformer;
    const coreX = cx - 34;
    ctx.fillStyle = dark ? 'rgba(100,116,139,0.5)' : 'rgba(148,163,184,0.5)';
    rr(ctx, coreX, cy - 78, 68, 156, 12);
    ctx.fill();
    ctx.strokeStyle = dark ? '#94a3b8' : '#475569';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Primary and secondary coils
    for (const side of [-1, 1]) {
      const coilX = cx + side * 120;
      for (let i = 0; i < 6; i += 1) {
        ctx.strokeStyle = side < 0 ? AMBER : CYAN;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(coilX, cy - 60 + i * 24, 22, 9, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      text(
        ctx,
        side < 0
          ? `${ind.transformerInput?.primaryTurns ?? 0} turns`
          : `${ind.transformerInput?.secondaryTurns ?? 0} turns`,
        coilX,
        cy - 92,
        side < 0 ? AMBER : CYAN,
        { size: 11, bold: true },
      );
    }
    const dc = ind.transformerInput?.sourceType === 'dc';
    text(
      ctx,
      dc
        ? 'DC — no secondary EMF'
        : `V_s = ${fmtNum(t.secondaryRmsV, 2)} V · η = ${fmtNum(t.efficiency * 100, 1)}%`,
      cx,
      box.y + box.size + 14,
      dark ? '#cbd5e1' : '#334155',
      { size: 10.5 },
    );
  }
}

function drawMachine(ctx: Ctx, w: number, h: number, state: ElectricityRenderState): void {
  const dark = state.theme === 'dark';
  const machine = state.diag?.machine ?? null;
  const box = fieldBox(w, h);
  const cx = box.x + box.size / 2;
  const cy = box.y + box.size / 2;
  rr(ctx, box.x - 10, box.y - 10, box.size + 20, box.size + 20, 22);
  ctx.fillStyle = dark ? 'rgba(15,23,42,0.62)' : 'rgba(255,255,255,0.72)';
  ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.25)' : 'rgba(15,23,42,0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();
  if (!machine) return;
  const s = machine.state;
  const R = Math.min(120, box.size * 0.27);
  // Stator
  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.65)' : 'rgba(71,85,105,0.65)';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();
  // Magnet poles N/S
  const poleN = cx - R * 0.72;
  const poleS = cx + R * 0.72;
  ctx.fillStyle = ROSE;
  rr(ctx, poleN - 18, cy - 42, 36, 84, 8);
  ctx.fill();
  ctx.fillStyle = '#3b82f6';
  rr(ctx, poleS - 18, cy - 42, 36, 84, 8);
  ctx.fill();
  text(ctx, 'N', poleN, cy, '#ffffff', { size: 14, bold: true });
  text(ctx, 'S', poleS, cy, '#ffffff', { size: 14, bold: true });
  // Rotor spinning visually
  const spin =
    state.screenshot || state.reducedMotion
      ? s.angle
      : s.angle + state.timeSec * Math.abs(s.omega) * ELECTRICITY_CONFIG.machine.speedWarp;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(spin);
  ctx.strokeStyle = dark ? '#38bdf8' : '#0284c7';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-R * 0.62, 0);
  ctx.lineTo(R * 0.62, 0);
  ctx.stroke();
  ctx.fillStyle = dark ? '#7dd3fc' : '#0369a1';
  ctx.beginPath();
  ctx.arc(-R * 0.62, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(R * 0.62, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Commutator
  ctx.fillStyle = dark ? '#fbbf24' : '#b45309';
  ctx.beginPath();
  ctx.arc(cx, cy, 13, 0, Math.PI * 2);
  ctx.fill();
  text(
    ctx,
    `${machine.kind === 'motor' ? 'Motor' : 'Generator'} · ω = ${fmtNum(s.omega, 1)} rad/s · I = ${fmtCurrent(s.currentA)}`,
    cx,
    box.y + box.size + 14,
    dark ? '#cbd5e1' : '#334155',
    { size: 10.5 },
  );
}

export function fieldScreenProjection(
  w: number,
  h: number,
  extent: number,
): {
  readonly box: { readonly x: number; readonly y: number; readonly size: number };
  readonly toScreen: (x: number, y: number) => [number, number];
  readonly toWorld: (sx: number, sy: number) => [number, number];
} {
  const box = fieldBox(w, h);
  const cx = box.x + box.size / 2;
  const cy = box.y + box.size / 2;
  const scale = (box.size * 0.46) / Math.max(1e-6, extent);
  return {
    box,
    toScreen: (x, y) => [cx + x * scale, cy - y * scale],
    toWorld: (sx, sy) => [(sx - cx) / scale, (cy - sy) / scale],
  };
}

export function drawElectricityScene(
  canvas: HTMLCanvasElement,
  state: ElectricityRenderState,
  w: number,
  h: number,
  dpr: number,
): void {
  const pw = Math.max(1, Math.round(w * dpr));
  const ph = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  bg(ctx, w, h, state.theme === 'dark');
  const mode = state.doc.electricity?.mode ?? 'circuit';
  if (mode === 'circuit') drawCircuit(ctx, w, h, state);
  else if (mode === 'fields') drawFields(ctx, w, h, state);
  else if (mode === 'magnet') {
    if (state.doc.electricity?.magnet?.hall) drawHall(ctx, w, h, state);
    else drawMagnet(ctx, w, h, state);
  } else if (mode === 'induction') drawInduction(ctx, w, h, state);
  else drawMachine(ctx, w, h, state);
}
