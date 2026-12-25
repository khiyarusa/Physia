import { RQ_CONFIG } from '../../config/relativity-quantum';
import { radialProfile } from '../../sim/quantum/sample';
import {
  angularWavefunction,
  boxDensity,
  boxPsi,
  boxSuperpositionDensity,
  doubleSlitIntensity,
  hydrogenDensity,
  radialWavefunction,
  whichPathIntensity,
} from '../../sim/quantum/wave';
import { aberrationCosTheta, momentumEnergy } from '../../sim/relativity/sr';
import { wavelengthToRgb } from './helpers';
import type { SceneDocument } from '../../sim/ir';
import type { RqDiagnostics } from '../../sim/quantum/solver';

export interface RqRenderState {
  readonly doc: SceneDocument;
  readonly diag: RqDiagnostics | null;
  readonly theme: 'light' | 'dark';
  readonly colorBlindSafe: boolean;
  readonly reducedMotion: boolean;
  readonly screenshot: boolean;
  readonly tier: 'potato' | 'low' | 'medium' | 'high' | 'ultra';
  readonly advanced: boolean;
  readonly showCurve: boolean;
  readonly phaseColor: boolean;
  readonly viewYaw: number;
  readonly viewPitch: number;
}

type Ctx = CanvasRenderingContext2D;

function bg(ctx: Ctx, w: number, h: number, dark: boolean, quantum: boolean): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  if (quantum) {
    if (dark) {
      g.addColorStop(0, '#070b18');
      g.addColorStop(0.55, '#0d1428');
      g.addColorStop(1, '#050811');
    } else {
      g.addColorStop(0, '#f6f3ea');
      g.addColorStop(0.55, '#eef2f7');
      g.addColorStop(1, '#e3e9f2');
    }
  } else if (dark) {
    g.addColorStop(0, '#050816');
    g.addColorStop(0.55, '#0b1230');
    g.addColorStop(1, '#070b1b');
  } else {
    g.addColorStop(0, '#eef4fb');
    g.addColorStop(0.55, '#f8f5ee');
    g.addColorStop(1, '#e6eef7');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const q = Math.max(0, Math.min(r, w / 2, h / 2));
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
  opts?: { size?: number; bold?: boolean; align?: CanvasTextAlign },
): void {
  ctx.font = `${opts?.bold ? 700 : 600} ${opts?.size ?? 11}px ui-sans-serif, system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = opts?.align ?? 'left';
  ctx.fillText(value, x, y);
  ctx.textAlign = 'left';
}

function region(w: number, h: number): { x: number; y: number; w: number; h: number } {
  const narrow = w < 1020;
  const left = narrow ? 24 : Math.min(350, w * 0.27);
  const right = narrow ? 24 : Math.min(365, w * 0.28);
  const top = 158;
  const bottom = narrow ? 185 : 190;
  return {
    x: left,
    y: top,
    w: Math.max(200, w - left - right),
    h: Math.max(240, h - top - bottom),
  };
}

function panel(ctx: Ctx, box: { x: number; y: number; w: number; h: number }, dark: boolean): void {
  rr(ctx, box.x, box.y, box.w, box.h, 22);
  ctx.fillStyle = dark ? 'rgba(15,23,42,0.62)' : 'rgba(255,255,255,0.74)';
  ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.28)' : 'rgba(15,23,42,0.15)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function frac(v: number): number {
  return v - Math.floor(v);
}

function hashNoise(i: number): number {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function drawStarfield(
  ctx: Ctx,
  w: number,
  h: number,
  dark: boolean,
  beta: number,
  density = 180,
): void {
  const cx = w * 0.5;
  const cy = h * 0.46;
  const radius = Math.hypot(w, h) * 0.52;
  const b = Math.max(0, Math.min(0.999, beta));
  const gamma = 1 / Math.sqrt(Math.max(1e-9, 1 - b * b));
  for (let i = 0; i < density; i += 1) {
    const a = hashNoise(i + 1) * Math.PI * 2;
    const r = Math.sqrt(hashNoise(i + 501)) * radius;
    const cosT = Math.cos(a);
    const sinT = Math.sin(a);
    const cosP = aberrationCosTheta(cosT, b);
    const sinP = Math.sign(sinT || 1) * Math.sqrt(Math.max(0, 1 - cosP * cosP));
    const mag = 0.6 + hashNoise(i + 997) * 1.8;
    const alpha = 0.35 + hashNoise(i + 223) * 0.55;
    const sx = cx + cosP * r;
    const sy = cy + sinP * r;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = dark ? '#e2e8f0' : '#334155';
    ctx.beginPath();
    ctx.arc(sx, sy, mag * (1 + (gamma - 1) * 0.04), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawClock(
  ctx: Ctx,
  cx: number,
  cy: number,
  r: number,
  fracCycle: number,
  dark: boolean,
  accent: string,
): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = dark ? 'rgba(15,23,42,0.9)' : 'rgba(255,255,255,0.95)';
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(2, r * 0.1);
  ctx.stroke();
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
    ctx.lineTo(cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9);
    ctx.strokeStyle = dark ? 'rgba(148,163,184,0.65)' : 'rgba(71,85,105,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  const hand = fracCycle * Math.PI * 2 - Math.PI / 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(hand) * r * 0.72, cy + Math.sin(hand) * r * 0.72);
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(2, r * 0.08);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(2, r * 0.08), 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();
}

function drawShip(
  ctx: Ctx,
  x: number,
  y: number,
  len: number,
  height: number,
  color: string,
  dark: boolean,
): void {
  ctx.save();
  ctx.translate(x, y);
  rr(ctx, -len / 2, -height / 2, len, height, height * 0.42);
  ctx.fillStyle = dark ? 'rgba(56,189,248,0.18)' : 'rgba(56,189,248,0.22)';
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
  // nose
  ctx.beginPath();
  ctx.moveTo(len / 2, -height * 0.32);
  ctx.lineTo(len / 2 + height * 0.65, 0);
  ctx.lineTo(len / 2, height * 0.32);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.8;
  ctx.fill();
  ctx.globalAlpha = 1;
  // windows
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.arc(-len * 0.28 + i * len * 0.18, 0, height * 0.13, 0, Math.PI * 2);
    ctx.fillStyle = dark ? '#0f172a' : '#e0f2fe';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
}

function drawBar(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  fracValue: number,
  color: string,
  dark: boolean,
): void {
  rr(ctx, x, y, w, h, h * 0.4);
  ctx.fillStyle = dark ? 'rgba(148,163,184,0.16)' : 'rgba(148,163,184,0.22)';
  ctx.fill();
  const fw = Math.max(0, Math.min(1, fracValue)) * w;
  if (fw > 2) {
    rr(ctx, x, y, fw, h, Math.min(h * 0.4, fw / 2));
    ctx.fillStyle = color;
    ctx.fill();
  }
}

function drawRelativity(
  ctx: Ctx,
  w: number,
  h: number,
  state: RqRenderState,
  box: { x: number; y: number; w: number; h: number },
): void {
  const dark = state.theme === 'dark';
  const diag = state.diag?.rel ?? null;
  const topic = state.diag?.topic ?? 'light-clock';
  const accent = state.colorBlindSafe ? '#38bdf8' : '#38bdf8';
  const accent2 = state.colorBlindSafe ? '#fbbf24' : '#f472b6';
  const ink = dark ? '#e2e8f0' : '#0f172a';
  const muted = dark ? '#94a3b8' : '#475569';
  if (!diag) return;
  const beta = diag.beta;
  const gamma = diag.gamma;
  const cx = box.x + box.w * 0.5;

  if (topic === 'light-clock') {
    drawStarfield(ctx, w, h, dark, beta);
    panel(ctx, box, dark);
    const phase = diag.phase;
    const range = box.w * 0.3;
    const shipX = cx + Math.sin(phase * Math.PI * 2) * range * (0.25 + beta * 0.6);
    const shipY = box.y + box.h * 0.32;
    const shipLen = Math.min(190, box.w * 0.38);
    drawShip(ctx, shipX, shipY, shipLen, shipLen * 0.2, accent, dark);
    // clock towers + mirrors on ship
    const mx = shipX;
    const bottomY = box.y + box.h * 0.66;
    const topY = box.y + box.h * 0.46;
    const mirrorW = 46;
    ctx.strokeStyle = dark ? '#f8fafc' : '#0f172a';
    ctx.lineWidth = 3;
    for (const my of [bottomY, topY]) {
      ctx.beginPath();
      ctx.moveTo(mx - mirrorW / 2, my);
      ctx.lineTo(mx + mirrorW / 2, my);
      ctx.stroke();
    }
    // lab-frame diagonal path triangle
    const shift = Math.min(box.w * 0.16, beta * 120);
    ctx.beginPath();
    ctx.moveTo(mx - shift, bottomY);
    ctx.lineTo(mx + shift * 0.2, topY);
    ctx.lineTo(mx + shift * 1.4, bottomY);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    // vertical proper path
    ctx.beginPath();
    ctx.moveTo(mx, bottomY);
    ctx.lineTo(mx, topY);
    ctx.strokeStyle = muted;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([2, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    // photon moving along diagonal
    const cyc = frac(phase * (8 + gamma * 2));
    const seg = cyc < 0.5 ? cyc * 2 : 2 - cyc * 2;
    const px = cyc < 0.5 ? mx - shift + shift * 1.2 * seg : mx + shift * 0.2 + shift * 1.2 * seg;
    const py = cyc < 0.5 ? bottomY + (topY - bottomY) * seg : topY + (bottomY - topY) * seg;
    ctx.beginPath();
    ctx.arc(px, py, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#fde047';
    ctx.shadowColor = '#fde047';
    ctx.shadowBlur = 14;
    ctx.fill();
    ctx.shadowBlur = 0;
    // clocks
    const clockR = Math.min(32, box.h * 0.08);
    const by1 = box.y + box.h * 0.78;
    drawClock(ctx, box.x + box.w * 0.22, by1, clockR, frac(diag.properTimeSec / 2), dark, accent);
    drawClock(ctx, box.x + box.w * 0.62, by1, clockR, frac(diag.labTimeSec / 2), dark, accent2);
    text(
      ctx,
      `ship proper t = ${diag.properTimeSec.toFixed(2)} s`,
      box.x + box.w * 0.22,
      by1 + clockR + 15,
      ink,
      { size: 10, align: 'center', bold: true },
    );
    text(
      ctx,
      `lab frame t = ${diag.labTimeSec.toFixed(2)} s`,
      box.x + box.w * 0.62,
      by1 + clockR + 15,
      ink,
      { size: 10, align: 'center', bold: true },
    );
    text(
      ctx,
      `β = ${beta.toFixed(3)} · γ = ${gamma.toFixed(3)} · clock rate 1/γ = ${(1 / gamma).toFixed(3)}`,
      cx,
      box.y + 20,
      ink,
      {
        size: 12,
        align: 'center',
        bold: true,
      },
    );
    text(
      ctx,
      `T_lab = ${diag.labPeriodSec.toExponential(3)} s (d = ${RQ_CONFIG.relativity.lightClockDm} m)`,
      cx,
      box.y + 38,
      muted,
      {
        size: 10,
        align: 'center',
      },
    );
    return;
  }

  if (topic === 'length') {
    panel(ctx, box, dark);
    const restW = Math.min(320, box.w * 0.56);
    const labW = restW / gamma;
    const x0 = box.x + (box.w - restW) / 2;
    const yA = box.y + box.h * 0.32;
    const yB = box.y + box.h * 0.58;
    text(ctx, `Rest frame of ship: L0 = ${diag.properLengthM.toFixed(1)} m`, x0, yA - 22, ink, {
      size: 12,
      bold: true,
    });
    drawShip(ctx, x0 + restW / 2, yA, restW, restW * 0.14, accent, dark);
    const xB = box.x + (box.w - labW) / 2;
    text(ctx, `Lab frame: L = L0/γ = ${diag.labLengthM.toFixed(2)} m`, xB, yB - 22, ink, {
      size: 12,
      bold: true,
    });
    drawShip(ctx, xB + labW / 2, yB, Math.max(8, labW), restW * 0.14, accent2, dark);
    // ruler
    const ry = box.y + box.h * 0.82;
    ctx.strokeStyle = muted;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x0, ry);
    ctx.lineTo(x0 + restW, ry);
    ctx.stroke();
    for (let i = 0; i <= 10; i += 1) {
      const x = x0 + (restW * i) / 10;
      ctx.beginPath();
      ctx.moveTo(x, ry - 5);
      ctx.lineTo(x, ry + 5);
      ctx.stroke();
    }
    text(ctx, '0', x0, ry + 20, muted, { size: 9, align: 'center' });
    text(ctx, `${diag.properLengthM.toFixed(0)} m (rest ruler)`, x0 + restW, ry + 20, muted, {
      size: 9,
      align: 'right',
    });
    // transverse bar
    const tx = box.x + box.w * 0.84;
    const th = restW * 0.14;
    text(
      ctx,
      `transverse ${((100 * diag.transverseLengthM) / diag.properLengthM).toFixed(0)}%`,
      tx,
      yA - 22,
      ink,
      {
        size: 10,
        align: 'center',
      },
    );
    rr(ctx, tx - 10, yA - 4, 20, th, 6);
    ctx.fillStyle = accent;
    ctx.fill();
    rr(ctx, tx - 10, yB - 4, 20, th, 6);
    ctx.fillStyle = accent2;
    ctx.fill();
    text(
      ctx,
      `β = ${beta.toFixed(3)} · γ = ${gamma.toFixed(3)} · contraction ${(100 / gamma).toFixed(1)}% of L0`,
      cx,
      box.y + 22,
      ink,
      {
        size: 12,
        align: 'center',
        bold: true,
      },
    );
    text(
      ctx,
      'measured, frame-dependent — not squeezing or an optical illusion',
      cx,
      box.y + box.h - 14,
      muted,
      {
        size: 10,
        align: 'center',
      },
    );
    return;
  }

  if (topic === 'velocity') {
    drawStarfield(ctx, w, h, dark, beta * 0.5);
    panel(ctx, box, dark);
    const barX = box.x + 34;
    const barW = box.w - 68;
    const rows = [
      { label: `Ship β = ${beta.toFixed(3)}`, value: beta, color: accent },
      {
        label: `Probe in ship frame β' = ${diag.probeBeta.toFixed(3)}`,
        value: diag.probeBeta,
        color: accent2,
      },
      {
        label: `Lab measured u/c = ${diag.probeLabBeta.toFixed(4)}`,
        value: diag.probeLabBeta,
        color: '#22c55e',
      },
    ];
    rows.forEach((row, i) => {
      const y = box.y + box.h * (0.22 + i * 0.2);
      text(ctx, row.label, barX, y - 8, ink, { size: 12, bold: true });
      drawBar(ctx, barX, y, barW, 16, row.value, row.color, dark);
      text(
        ctx,
        row.value >= 1 ? '1.0000 c' : `${(row.value * 100).toFixed(2)}% c`,
        barX + barW,
        y + 32,
        muted,
        {
          size: 10,
          align: 'right',
        },
      );
    });
    const cLineX = barX + barW;
    ctx.strokeStyle = '#ef4444';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(cLineX, box.y + box.h * 0.14);
    ctx.lineTo(cLineX, box.y + box.h * 0.74);
    ctx.stroke();
    ctx.setLineDash([]);
    text(ctx, 'c', cLineX, box.y + box.h * 0.1, '#ef4444', {
      size: 12,
      bold: true,
      align: 'right',
    });
    drawShip(ctx, box.x + box.w * 0.3, box.y + box.h * 0.84, 120, 24, accent, dark);
    text(
      ctx,
      `u = (u' + v)/(1 + u'v/c²) = ${diag.probeLabBeta.toFixed(5)} c — always below c`,
      cx,
      box.y + box.h - 14,
      muted,
      {
        size: 11,
        align: 'center',
        bold: true,
      },
    );
    return;
  }

  if (topic === 'twin') {
    drawStarfield(ctx, w, h, dark, beta * 0.4);
    panel(ctx, box, dark);
    const phase = diag.phase;
    const earthX = box.x + box.w * 0.14;
    const starX = box.x + box.w * 0.62;
    const travelY = box.y + box.h * 0.34;
    const starLy = diag.twinStarLy;
    const rocketX =
      earthX + (starX - earthX) * (diag.twinTravelerPositionLy / Math.max(1e-9, starLy));
    // Earth
    ctx.beginPath();
    ctx.arc(earthX, travelY, 18, 0, Math.PI * 2);
    ctx.fillStyle = '#2563eb';
    ctx.fill();
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, 'Earth', earthX, travelY + 34, ink, { size: 10, align: 'center', bold: true });
    // Star
    ctx.beginPath();
    ctx.arc(starX, travelY, 14, 0, Math.PI * 2);
    ctx.fillStyle = '#fbbf24';
    ctx.fill();
    ctx.shadowColor = '#fbbf24';
    ctx.shadowBlur = 16;
    ctx.fill();
    ctx.shadowBlur = 0;
    text(ctx, `${starLy.toFixed(1)} ly star`, starX, travelY + 34, ink, {
      size: 10,
      align: 'center',
      bold: true,
    });
    // route line
    ctx.strokeStyle = dark ? 'rgba(148,163,184,0.4)' : 'rgba(71,85,105,0.35)';
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(earthX, travelY);
    ctx.lineTo(starX, travelY);
    ctx.stroke();
    ctx.setLineDash([]);
    drawShip(ctx, rocketX, travelY - 26, 54, 16, accent, dark);
    // clocks
    const clockR = 26;
    const clockY = box.y + box.h * 0.62;
    drawClock(
      ctx,
      box.x + box.w * 0.18,
      clockY,
      clockR,
      frac(diag.twinEarthYears / 10),
      dark,
      '#60a5fa',
    );
    drawClock(
      ctx,
      box.x + box.w * 0.44,
      clockY,
      clockR,
      frac(diag.twinTravelerYears / 10),
      dark,
      accent2,
    );
    text(
      ctx,
      `Earth ${diag.twinEarthYears.toFixed(2)} y`,
      box.x + box.w * 0.18,
      clockY + clockR + 16,
      ink,
      {
        size: 10,
        align: 'center',
        bold: true,
      },
    );
    text(
      ctx,
      `Traveler ${diag.twinTravelerYears.toFixed(2)} y`,
      box.x + box.w * 0.44,
      clockY + clockR + 16,
      ink,
      {
        size: 10,
        align: 'center',
        bold: true,
      },
    );
    // Minkowski inset (<= 40% of canvas area)
    const mSize = Math.min(box.w * 0.34, box.h * 0.5, 232);
    const mx = box.x + box.w - mSize - 14;
    const my = box.y + box.h - mSize - 34;
    rr(ctx, mx, my, mSize, mSize, 14);
    ctx.fillStyle = dark ? 'rgba(2,6,23,0.82)' : 'rgba(255,255,255,0.9)';
    ctx.fill();
    ctx.strokeStyle = dark ? 'rgba(148,163,184,0.3)' : 'rgba(15,23,42,0.18)';
    ctx.stroke();
    const pad = 18;
    const plotSize = mSize - pad * 2;
    const maxT = diag.twinLabTotalYears;
    const maxX = starLy;
    const px = (xLy: number) => mx + pad + (xLy / maxX) * plotSize;
    const py = (tY: number) => my + mSize - pad - (tY / maxT) * plotSize;
    // light cone
    ctx.strokeStyle = dark ? 'rgba(250,204,21,0.55)' : 'rgba(202,138,4,0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px(0), py(0));
    ctx.lineTo(px(maxX * 0.75), py(maxX * 0.75));
    ctx.moveTo(px(0), py(0));
    ctx.lineTo(px(maxX * 0.75), py(-maxX * 0.75));
    ctx.stroke();
    // axes
    ctx.strokeStyle = muted;
    ctx.beginPath();
    ctx.moveTo(px(0), py(0));
    ctx.lineTo(px(0), py(maxT));
    ctx.moveTo(px(0), py(0));
    ctx.lineTo(px(maxX), py(0));
    ctx.stroke();
    // gridlines of S' in Advanced
    if (state.advanced) {
      ctx.strokeStyle = dark ? 'rgba(148,163,184,0.18)' : 'rgba(71,85,105,0.18)';
      for (let i = 1; i <= 3; i += 1) {
        const tTick = diag.twinLabTotalYears * (i / 4);
        ctx.beginPath();
        ctx.moveTo(px(0), py(tTick));
        ctx.lineTo(px(0) + (py(tTick) - py(0)) * -beta * 0 + plotSize * 0.35, py(tTick));
        ctx.stroke();
      }
    }
    // Earth and star worldlines
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px(0), py(0));
    ctx.lineTo(px(0), py(maxT));
    ctx.stroke();
    ctx.strokeStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(px(starLy), py(0));
    ctx.lineTo(px(starLy), py(maxT));
    ctx.stroke();
    // traveler worldline
    const tTurn = maxT / 2;
    ctx.strokeStyle = accent2;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(px(0), py(0));
    ctx.lineTo(px(starLy), py(tTurn));
    ctx.lineTo(px(0), py(maxT));
    ctx.stroke();
    // current event
    const evX = diag.twinTravelerPositionLy;
    const evT = diag.twinEarthYears;
    ctx.beginPath();
    ctx.arc(px(evX), py(evT), 5, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = accent2;
    ctx.lineWidth = 2;
    ctx.stroke();
    // simultaneity line through current event to Earth at twinEarthSimultaneousY
    const simEarthT = diag.twinEarthSimultaneousY;
    const slope = evX !== 0 ? (evT - simEarthT) / Math.max(1e-9, evX) : phase <= 0.5 ? beta : -beta;
    const xEnd = Math.min(starLy, evX + 1.6);
    const tEnd = simEarthT + slope * xEnd;
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(px(0), py(simEarthT));
    ctx.lineTo(px(xEnd), py(Math.max(0, Math.min(maxT, tEnd))));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(px(0), py(simEarthT), 4, 0, Math.PI * 2);
    ctx.fillStyle = '#22d3ee';
    ctx.fill();
    text(ctx, 'ct (y)', mx + 10, my + 16, muted, { size: 9 });
    text(ctx, 'x (ly)', mx + mSize - 36, my + mSize - 10, muted, { size: 9 });
    text(ctx, `Earth at turn: ${simEarthT.toFixed(1)} y`, mx + 10, my + 46, '#22d3ee', {
      size: 9,
    });
    // labels
    text(
      ctx,
      `Lab ${diag.twinLabTotalYears.toFixed(1)} y · Traveler ${(diag.twinLabTotalYears / gamma).toFixed(1)} y at 1/γ`,
      box.x + box.w * 0.45,
      box.y + 22,
      ink,
      {
        size: 12,
        bold: true,
        align: 'center',
      },
    );
    text(
      ctx,
      `Invariant s² = ${diag.intervalLab.toExponential(2)} m² (same in both frames)`,
      cx,
      box.y + 40,
      muted,
      {
        size: 10,
        align: 'center',
      },
    );
    return;
  }

  if (topic === 'doppler') {
    drawStarfield(ctx, w, h, dark, beta);
    panel(ctx, box, dark);
    const factor = diag.dopplerFactor;
    const tintNm = Math.max(380, Math.min(750, 550 / factor));
    const tint = wavelengthToRgb(tintNm);
    const sx = box.x + box.w * 0.25;
    const sy = box.y + box.h * 0.28;
    ctx.beginPath();
    ctx.arc(sx, sy, 26, 0, Math.PI * 2);
    ctx.fillStyle = tint;
    ctx.shadowColor = tint;
    ctx.shadowBlur = 30;
    ctx.fill();
    ctx.shadowBlur = 0;
    text(
      ctx,
      `factor = ${factor.toFixed(3)}× (${factor > 1 ? 'approaching / blue' : 'receding / red'})`,
      box.x + box.w * 0.45,
      sy - 6,
      ink,
      {
        size: 13,
        bold: true,
        align: 'center',
      },
    );
    text(ctx, `λ' = λ / factor · star tint is schematic`, box.x + box.w * 0.45, sy + 16, muted, {
      size: 10,
      align: 'center',
    });
    // spectrum strip
    const stripX = box.x + 28;
    const stripW = box.w - 56;
    const stripY = box.y + box.h * 0.58;
    const stripH = 46;
    for (let i = 0; i < stripW; i += 2) {
      const nm = 380 + (750 - 380) * (i / stripW);
      ctx.fillStyle = wavelengthToRgb(nm);
      ctx.fillRect(stripX + i, stripY, 2, stripH);
    }
    ctx.strokeStyle = dark ? 'rgba(226,232,240,0.35)' : 'rgba(15,23,42,0.25)';
    ctx.strokeRect(stripX, stripY, stripW, stripH);
    const mapNm = (nm: number) =>
      stripX + ((Math.max(380, Math.min(750, nm)) - 380) / (750 - 380)) * stripW;
    // rest lines (gray dashed)
    const balmer = RQ_CONFIG.relativity.spectrumLineNms;
    balmer.forEach((restNm, i) => {
      const xRest = mapNm(restNm);
      ctx.strokeStyle = dark ? 'rgba(226,232,240,0.45)' : 'rgba(15,23,42,0.4)';
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(xRest, stripY - 8);
      ctx.lineTo(xRest, stripY + stripH + 8);
      ctx.stroke();
      ctx.setLineDash([]);
      const shifted = restNm / factor;
      const inRange = shifted >= 380 && shifted <= 750;
      const xShift = mapNm(shifted);
      ctx.strokeStyle = i === 0 ? '#fde047' : '#f8fafc';
      ctx.lineWidth = i === 0 ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(xShift, stripY - 10);
      ctx.lineTo(xShift, stripY + stripH + 10);
      ctx.stroke();
      ctx.lineWidth = 1;
      text(ctx, `${restNm.toFixed(0)}`, xRest, stripY + stripH + 22, muted, {
        size: 8,
        align: 'center',
      });
      if (inRange) {
        text(ctx, `${shifted.toFixed(1)} nm`, xShift, stripY - 16, ink, {
          size: 9,
          align: 'center',
          bold: true,
        });
      } else {
        const right = shifted > 750;
        const ex = right ? stripX + stripW : stripX;
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.moveTo(ex, stripY - 16);
        ctx.lineTo(ex + (right ? -8 : 8), stripY - 22);
        ctx.lineTo(ex + (right ? -8 : 8), stripY - 10);
        ctx.closePath();
        ctx.fill();
        text(ctx, `${shifted.toFixed(0)} nm (off-strip)`, ex, stripY - 28, '#fde047', {
          size: 9,
          align: right ? 'right' : 'left',
          bold: true,
        });
      }
    });
    text(
      ctx,
      `Selected line λrest = ${diag.restLineNm.toFixed(1)} nm → λ' = ${diag.shiftedLineNm.toFixed(1)} nm`,
      stripX,
      stripY - 42,
      ink,
      {
        size: 11,
        bold: true,
      },
    );
    return;
  }

  // energy
  panel(ctx, box, dark);
  const plot = {
    x: box.x + 46,
    y: box.y + 36,
    w: box.w - 92,
    h: box.h * 0.5,
  };
  ctx.strokeStyle = muted;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(plot.x, plot.y);
  ctx.lineTo(plot.x, plot.y + plot.h);
  ctx.lineTo(plot.x + plot.w, plot.y + plot.h);
  ctx.stroke();
  const mass = RQ_CONFIG.constants.mElectron;
  const restEv = (mass * RQ_CONFIG.constants.c * RQ_CONFIG.constants.c) / RQ_CONFIG.constants.e;
  const keEv = (b: number) => momentumEnergy(mass, b).kineticEnergyJ / RQ_CONFIG.constants.e;
  const logMax = Math.log10(5e7);
  const logMin = Math.log10(restEv * 0.01);
  const mapX = (b: number) => plot.x + b * plot.w;
  const mapY = (e: number) =>
    plot.y + plot.h - ((Math.log10(Math.max(1e-3, e)) - logMin) / (logMax - logMin)) * plot.h;
  ctx.beginPath();
  for (let i = 0; i <= 200; i += 1) {
    const b = 0.999999 * Math.pow(i / 200, 0.5);
    const e = keEv(b);
    const x = mapX(b);
    const y = mapY(e);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  const curKe = diag.kineticEnergyJ / RQ_CONFIG.constants.e;
  const curX = mapX(beta);
  const curY = mapY(curKe);
  ctx.strokeStyle = accent2;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(curX, plot.y);
  ctx.lineTo(curX, plot.y + plot.h);
  ctx.moveTo(plot.x, curY);
  ctx.lineTo(curX, curY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(curX, curY, 6, 0, Math.PI * 2);
  ctx.fillStyle = accent2;
  ctx.fill();
  // axis labels
  for (let i = 0; i <= 4; i += 1) {
    const b = i / 4;
    text(ctx, b.toFixed(2), mapX(b), plot.y + plot.h + 16, muted, { size: 9, align: 'center' });
  }
  text(ctx, 'β = v/c', plot.x + plot.w, plot.y + plot.h + 32, muted, {
    size: 10,
    align: 'right',
  });
  text(ctx, 'KE (eV, log)', plot.x, plot.y - 12, muted, { size: 10 });
  const gridKe = [1, 1e3, 1e6];
  gridKe.forEach((e) => {
    const y = mapY(e);
    ctx.strokeStyle = dark ? 'rgba(148,163,184,0.15)' : 'rgba(71,85,105,0.12)';
    ctx.beginPath();
    ctx.moveTo(plot.x, y);
    ctx.lineTo(plot.x + plot.w, y);
    ctx.stroke();
    text(
      ctx,
      e >= 1e6 ? `${e / 1e6}M` : e >= 1e3 ? `${e / 1e3}k` : `${e}`,
      plot.x - 6,
      y + 3,
      muted,
      {
        size: 8,
        align: 'right',
      },
    );
  });
  text(
    ctx,
    `β = ${beta.toFixed(4)} · γ = ${gamma.toFixed(2)} · KE = ${(curKe / 1e6).toFixed(3)} MeV`,
    box.x + box.w / 2,
    box.y + 18,
    ink,
    {
      size: 12,
      align: 'center',
      bold: true,
    },
  );
  // mass-energy card
  const cardY = box.y + box.h - 64;
  rr(ctx, box.x + 20, cardY, box.w - 40, 48, 12);
  ctx.fillStyle = dark ? 'rgba(2,6,23,0.5)' : 'rgba(241,245,249,0.8)';
  ctx.fill();
  text(
    ctx,
    `1.0 g ↔ E = mc² = ${diag.massEnergyJ.toExponential(2)} J ≈ ${(diag.tntKg / 1e6).toFixed(1)} kt TNT (energy bookkeeping)`,
    box.x + box.w / 2,
    cardY + 20,
    ink,
    { size: 10, align: 'center', bold: true },
  );
  text(
    ctx,
    'c is a limit for massive objects: KE = (γ−1)mc² → ∞ as β → 1',
    box.x + box.w / 2,
    cardY + 37,
    muted,
    {
      size: 9,
      align: 'center',
    },
  );
}

function drawQuantum(
  ctx: Ctx,
  state: RqRenderState,
  box: { x: number; y: number; w: number; h: number },
): void {
  const dark = state.theme === 'dark';
  const diag = state.diag;
  if (!diag) return;
  const topic = diag.topic;
  const ink = dark ? '#e2e8f0' : '#0f172a';
  const muted = dark ? '#94a3b8' : '#475569';
  const accent = state.colorBlindSafe ? '#fbbf24' : '#22d3ee';
  const accent2 = state.colorBlindSafe ? '#60a5fa' : '#f472b6';

  if (topic === 'slit' && diag.slit) {
    const s = diag.slit;
    panel(ctx, box, dark);
    const benchY = box.y + box.h * 0.24;
    const benchH = box.h * 0.42;
    const emitterX = box.x + box.w * 0.08;
    const barrierX = box.x + box.w * 0.2;
    const screenX = box.x + box.w * 0.7;
    // emitter
    ctx.beginPath();
    ctx.arc(emitterX, benchY + benchH / 2, 12, 0, Math.PI * 2);
    ctx.fillStyle = accent;
    ctx.fill();
    text(ctx, 'emitter', emitterX, benchY + benchH / 2 + 26, muted, { size: 9, align: 'center' });
    // barrier with two slits
    const slitHalf = 18;
    const slitGap = 46;
    const cy = benchY + benchH / 2;
    ctx.strokeStyle = dark ? '#e2e8f0' : '#0f172a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(barrierX, benchY);
    ctx.lineTo(barrierX, cy - slitGap - slitHalf / 2);
    ctx.moveTo(barrierX, cy - slitGap + slitHalf / 2);
    ctx.lineTo(barrierX, cy + slitGap - slitHalf / 2);
    ctx.moveTo(barrierX, cy + slitGap + slitHalf / 2);
    ctx.lineTo(barrierX, benchY + benchH);
    ctx.stroke();
    text(ctx, 'double slit', barrierX, benchY + benchH + 16, muted, { size: 9, align: 'center' });
    // beam hint
    ctx.strokeStyle = dark ? 'rgba(34,211,238,0.25)' : 'rgba(14,116,144,0.25)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(emitterX + 12, cy);
    ctx.lineTo(barrierX - 4, cy);
    ctx.stroke();
    ctx.setLineDash([]);
    // screen
    const screenTop = benchY;
    const screenBottom = benchY + benchH;
    ctx.strokeStyle = dark ? '#cbd5e1' : '#1e293b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(screenX, screenTop);
    ctx.lineTo(screenX, screenBottom);
    ctx.stroke();
    text(ctx, 'detection screen', screenX + 6, benchY + benchH + 16, muted, { size: 9 });
    // probability curve ghost overlay
    const profileX = screenX + 56;
    const profileW = Math.max(40, box.x + box.w - profileX - 16);
    if (state.showCurve) {
      const lambdaM = s.lambdaNm * 1e-9;
      const dM = s.dMm * 1e-3;
      const aM = s.slitWidthUm * 1e-6;
      ctx.beginPath();
      ctx.moveTo(profileX, screenTop);
      for (let i = 0; i <= 120; i += 1) {
        const f = i / 120;
        const yM = -s.yMaxM + 2 * s.yMaxM * f;
        const inten =
          s.visibility <= 0.001
            ? whichPathIntensity(yM, lambdaM, dM, s.Lm, aM)
            : doubleSlitIntensity(yM, lambdaM, dM, s.Lm, aM, s.visibility);
        ctx.lineTo(profileX + inten * profileW, screenTop + f * (screenBottom - screenTop));
      }
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      text(ctx, 'I(y) computed', profileX, screenTop - 8, muted, { size: 9 });
    } else {
      text(ctx, 'probability curve', profileX, screenTop - 8, muted, { size: 9 });
    }
    // dots on screen (pooled cap by tier)
    const cap =
      state.tier === 'potato'
        ? 6000
        : state.tier === 'low'
          ? 10000
          : RQ_CONFIG.quantum.doubleSlit.maxDots;
    const total = s.dots.length;
    const start = Math.max(0, total - cap);
    const span = screenX + 38 - (screenX - 24);
    ctx.save();
    const prevOp = ctx.globalCompositeOperation;
    ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
    for (let i = start; i < total; i += 1) {
      const yM = s.dots[i]!;
      const yy = cy + (yM / Math.max(1e-9, s.yMaxM)) * ((screenBottom - screenTop) / 2);
      if (yy < screenTop || yy > screenBottom) continue;
      const xx = screenX - 22 + hashNoise(i * 3.1 + 0.7) * span;
      ctx.fillStyle = state.colorBlindSafe ? '#facc15' : '#67e8f9';
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(xx, yy, RQ_CONFIG.quantum.render.dotRadiusPx, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = prevOp;
    ctx.restore();
    // histogram bars at bottom
    const hist = s.histogramCounts;
    const histX = box.x + 24;
    const histY = box.y + box.h - 116;
    const histW = box.w - 48;
    const histH = 62;
    let maxC = 1;
    for (let i = 0; i < hist.length; i += 1) if (hist[i]! > maxC) maxC = hist[i]!;
    for (let i = 0; i < hist.length; i += 1) {
      const bh = (hist[i]! / maxC) * histH;
      ctx.fillStyle = state.colorBlindSafe ? 'rgba(96,165,250,0.65)' : 'rgba(34,211,238,0.55)';
      ctx.fillRect(
        histX + (i / hist.length) * histW,
        histY + histH - bh,
        Math.max(1, histW / hist.length - 1),
        bh,
      );
    }
    text(ctx, 'hit histogram', histX, histY - 6, muted, { size: 9 });
    text(
      ctx,
      `hits ${s.totalHits} · visibility ${s.measuredVisibility.toFixed(2)} · Δy ${(s.fringeSpacingM * 1000).toFixed(2)} mm · λ ${s.lambdaNm} nm`,
      box.x + box.w / 2,
      box.y + 20,
      ink,
      { size: 12, align: 'center', bold: true },
    );
    text(
      ctx,
      state.diag?.slit?.detector
        ? 'which-path detector ON: no interference term'
        : 'detector OFF: interference fringes',
      box.x + box.w / 2,
      box.y + 38,
      muted,
      {
        size: 10,
        align: 'center',
      },
    );
    if (!s.validFringeRegime) {
      text(
        ctx,
        'd ≤ 2λ: no resolved fringe — envelope only',
        box.x + box.w / 2,
        box.y + 56,
        '#fbbf24',
        {
          size: 11,
          align: 'center',
          bold: true,
        },
      );
    }
    return;
  }

  if (topic === 'box' && diag.box) {
    const b = diag.box;
    panel(ctx, box, dark);
    const wellX = box.x + 40;
    const wellY = box.y + 46;
    const wellW = box.w * 0.58;
    const wellH = box.h * 0.58;
    const L = b.lengthNm * 1e-9;
    // walls
    ctx.strokeStyle = dark ? '#e2e8f0' : '#0f172a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(wellX, wellY);
    ctx.lineTo(wellX, wellY + wellH);
    ctx.moveTo(wellX + wellW, wellY);
    ctx.lineTo(wellX + wellW, wellY + wellH);
    ctx.stroke();
    ctx.lineWidth = 1;
    // baseline
    const midY = wellY + wellH * 0.55;
    ctx.strokeStyle = muted;
    ctx.beginPath();
    ctx.moveTo(wellX, midY);
    ctx.lineTo(wellX + wellW, midY);
    ctx.stroke();
    if (b.superpose) {
      ctx.beginPath();
      ctx.moveTo(wellX, wellY + wellH);
      for (let i = 0; i <= 160; i += 1) {
        const f = i / 160;
        const d = boxSuperpositionDensity(f * L, L, b.phaseRad) * L;
        const y = wellY + wellH - Math.min(1, d) * wellH * 0.85;
        ctx.lineTo(wellX + f * wellW, y);
      }
      ctx.lineTo(wellX + wellW, wellY + wellH);
      ctx.closePath();
      ctx.fillStyle = 'rgba(244,114,182,0.28)';
      ctx.fill();
      ctx.strokeStyle = accent2;
      ctx.lineWidth = 2;
      ctx.stroke();
      text(
        ctx,
        `|ψ1 + e^{iφ}ψ2|²/√2 — sloshing, T = ${(b.beatPeriodSec * 1e15).toFixed(2)} fs slowed ×${b.timeSlowFactor.toExponential(0)}`,
        wellX,
        wellY + wellH + 20,
        ink,
        {
          size: 10,
        },
      );
    } else {
      ctx.beginPath();
      for (let i = 0; i <= 160; i += 1) {
        const f = i / 160;
        const psi = boxPsi(b.n, f * L, L);
        const y = midY - psi * (L * 0.35) * wellH * 0.42;
        if (i === 0) ctx.moveTo(wellX + f * wellW, y);
        else ctx.lineTo(wellX + f * wellW, y);
      }
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(wellX, wellY + wellH);
      for (let i = 0; i <= 160; i += 1) {
        const f = i / 160;
        const d = boxDensity(b.n, f * L, L) * L;
        ctx.lineTo(wellX + f * wellW, wellY + wellH - Math.min(1, d) * wellH * 0.8);
      }
      ctx.lineTo(wellX + wellW, wellY + wellH);
      ctx.closePath();
      ctx.fillStyle = 'rgba(34,211,238,0.22)';
      ctx.fill();
      text(ctx, `ψ${b.n} (curve) and |ψ${b.n}|² (fill)`, wellX, wellY + wellH + 20, ink, {
        size: 10,
      });
    }
    // nodes
    b.nodesM.forEach((nx, i) => {
      const x = wellX + (nx / L) * wellW;
      ctx.strokeStyle = '#fbbf24';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x, wellY);
      ctx.lineTo(x, wellY + wellH);
      ctx.stroke();
      ctx.setLineDash([]);
      text(ctx, `node ${i + 1}`, x, wellY - 8, '#fbbf24', { size: 9, align: 'center' });
    });
    // energy ladder
    const ladX = box.x + box.w * 0.74;
    const ladTop = box.y + 50;
    const ladH = box.h * 0.6;
    const eMax = Math.max(...b.energiesEv);
    text(ctx, 'E_n levels (eV)', ladX, ladTop - 14, ink, { size: 10, bold: true });
    for (let n = 1; n <= b.energiesEv.length; n += 1) {
      const e = b.energiesEv[n - 1] ?? 0;
      const y = ladTop + ladH - (e / eMax) * (ladH - 24);
      ctx.strokeStyle =
        n === b.n ? '#f472b6' : dark ? 'rgba(148,163,184,0.5)' : 'rgba(71,85,105,0.45)';
      ctx.lineWidth = n === b.n ? 2.5 : 1.2;
      ctx.beginPath();
      ctx.moveTo(ladX, y);
      ctx.lineTo(ladX + 86, y);
      ctx.stroke();
      text(ctx, `n=${n} ${e.toFixed(2)}`, ladX + 90, y + 3, n === b.n ? '#f472b6' : muted, {
        size: 9,
        bold: n === b.n,
      });
    }
    text(
      ctx,
      `L = ${b.lengthNm.toFixed(2)} nm · E1 = ${b.energiesEv[0]!.toFixed(3)} eV · photon 2→1 ${b.photon21Ev.toFixed(3)} eV (${b.photon21Nm.toFixed(0)} nm)`,
      box.x + box.w / 2,
      box.y + 20,
      ink,
      {
        size: 11,
        align: 'center',
        bold: true,
      },
    );
    return;
  }

  if (topic === 'tunneling' && diag.tunneling) {
    const t = diag.tunneling;
    panel(ctx, box, dark);
    const plotX = box.x + 36;
    const plotY = box.y + 70;
    const plotW = box.w - 72;
    const plotH = box.h * 0.44;
    const baseline = plotY + plotH * 0.82;
    // barrier rectangle
    const bw = Math.max(8, Math.min(plotW * 0.28, (t.widthNm / 2) * plotW * 0.28 + 8));
    const bx = plotX + plotW * 0.42;
    const barrierH = plotH * 0.72;
    ctx.fillStyle = dark ? 'rgba(244,114,182,0.18)' : 'rgba(219,39,119,0.14)';
    ctx.fillRect(bx, baseline - barrierH, bw, barrierH);
    ctx.strokeStyle = accent2;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, baseline - barrierH, bw, barrierH);
    text(ctx, `V0 = ${t.barrierEv.toFixed(2)} eV`, bx + bw / 2, baseline - barrierH - 8, accent2, {
      size: 10,
      align: 'center',
      bold: true,
    });
    // energy line
    const eFrac = Math.max(0.05, Math.min(0.95, t.energyEv / Math.max(0.1, t.barrierEv)));
    const eY = baseline - eFrac * barrierH;
    ctx.strokeStyle = accent;
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(plotX, eY);
    ctx.lineTo(plotX + plotW, eY);
    ctx.stroke();
    ctx.setLineDash([]);
    text(ctx, `E = ${t.energyEv.toFixed(2)} eV`, plotX, eY - 6, accent, { size: 10, bold: true });
    // wave sketch
    const amp = plotH * 0.16;
    const k = 0.16;
    const showBelow = t.energyEv < t.barrierEv;
    ctx.beginPath();
    for (let x = plotX; x <= plotX + plotW; x += 2) {
      let y: number;
      if (x < bx) {
        y = eY - Math.sin((x - plotX) * k) * amp;
      } else if (x <= bx + bw) {
        const u = (x - bx) / bw;
        const decay = showBelow ? Math.exp(-Math.max(0.2, t.kappaPerM * t.widthNm * 1e-9) * u) : 1;
        y = eY - Math.sin((x - plotX) * k) * amp * decay;
      } else {
        const transAmp = Math.sqrt(Math.max(0.0001, t.transmissionExact));
        y = eY - Math.sin((x - plotX) * k) * amp * Math.max(0.05, transAmp) * 2;
      }
      if (x === plotX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    text(ctx, `κ = ${(t.kappaPerM / 1e9).toFixed(3)}×10⁹ m⁻¹`, box.x + box.w / 2, box.y + 20, ink, {
      size: 12,
      align: 'center',
      bold: true,
    });
    text(
      ctx,
      `T approx = ${t.transmissionApprox.toExponential(2)} · T exact = ${t.transmissionExact.toExponential(2)}`,
      box.x + box.w / 2,
      box.y + 40,
      muted,
      {
        size: 11,
        align: 'center',
      },
    );
    // STM
    const stepRatio = Math.exp(-2 * t.kappaPerM * 0.1e-9);
    const cardY = box.y + box.h - 78;
    rr(ctx, box.x + 22, cardY, box.w - 44, 56, 12);
    ctx.fillStyle = dark ? 'rgba(2,6,23,0.55)' : 'rgba(241,245,249,0.8)';
    ctx.fill();
    text(
      ctx,
      `STM tip −0.1 nm: current ×${stepRatio.toFixed(2)} (T ∝ current)`,
      box.x + box.w / 2,
      cardY + 22,
      ink,
      {
        size: 11,
        align: 'center',
        bold: true,
      },
    );
    text(
      ctx,
      'barrier width a = ' + t.widthNm.toFixed(2) + ' nm · exponential sensitivity',
      box.x + box.w / 2,
      cardY + 40,
      muted,
      {
        size: 10,
        align: 'center',
      },
    );
    text(
      ctx,
      'wave sketch is schematic; T value is computed',
      box.x + box.w / 2,
      box.y + box.h - 8,
      muted,
      {
        size: 9,
        align: 'center',
      },
    );
    return;
  }

  if (topic === 'orbital' && diag.orbital) {
    const o = diag.orbital;
    panel(ctx, box, dark);
    const cloud = o.cloud;
    const drawW = box.w * 0.58;
    const cx = box.x + drawW * 0.5;
    const cy = box.y + box.h * 0.52;
    const zoomR = Math.max(5, 2.3 * o.n * o.n + 2.5);
    const scale = (Math.min(drawW, box.h) * 0.42) / zoomR;
    const cyaw = Math.cos(state.viewYaw);
    const syaw = Math.sin(state.viewYaw);
    const cp = Math.cos(state.viewPitch);
    const sp = Math.sin(state.viewPitch);
    if (cloud) {
      const cap =
        state.tier === 'potato'
          ? 8000
          : state.tier === 'low'
            ? 16000
            : state.tier === 'medium'
              ? 30000
              : 30000;
      const nPts = Math.min(cloud.count, cap);
      const stride = Math.max(1, Math.floor(cloud.count / nPts));
      const prevOp = ctx.globalCompositeOperation;
      if (dark) ctx.globalCompositeOperation = 'lighter';
      const palette = [
        '#22d3ee',
        '#38bdf8',
        '#818cf8',
        '#c084fc',
        '#f472b6',
        '#fb923c',
        '#facc15',
        '#4ade80',
      ];
      for (let i = 0; i < cloud.count; i += stride) {
        const x = cloud.xyzA0[i * 3]!;
        const y = cloud.xyzA0[i * 3 + 1]!;
        const z = cloud.xyzA0[i * 3 + 2]!;
        const x1 = x * cyaw - y * syaw;
        const y1 = x * syaw + y * cyaw;
        const sx = cx + x1 * scale;
        const sy = cy - (z * cp - y1 * sp) * scale;
        let color: string;
        if (state.phaseColor) {
          const r = Math.sqrt(x * x + y * y + z * z) || 1;
          const theta = Math.acos(Math.max(-1, Math.min(1, z / r)));
          let phase: number;
          if (o.m !== 0) {
            phase = o.m * Math.atan2(y, x);
          } else {
            const psi =
              radialWavefunction(o.n, o.l, r * RQ_CONFIG.constants.a0) *
              angularWavefunction(o.l, o.m, theta, Math.atan2(y, x));
            phase = psi >= 0 ? 0 : Math.PI;
          }
          const idx =
            Math.floor(((((phase / (Math.PI * 2)) % 1) + 1) % 1) * palette.length) % palette.length;
          color = palette[idx]!;
        } else if (state.colorBlindSafe) {
          const rr2 = Math.min(1, Math.sqrt(x * x + z * z) / zoomR);
          color = rr2 < 0.45 ? '#b45309' : '#2563eb';
        } else if (dark) {
          color = o.l === 0 ? '#38bdf8' : o.l === 1 ? '#a78bfa' : '#f472b6';
        } else {
          color = o.l === 0 ? '#0369a1' : o.l === 1 ? '#6d28d9' : '#be185d';
        }
        ctx.fillStyle = color;
        ctx.globalAlpha = dark ? 0.34 : 0.5;
        ctx.beginPath();
        ctx.arc(sx, sy, 1.35, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = prevOp;
    }
    // nucleus marker (oversized schematic)
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#fde047';
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, 'nucleus drawn oversized (not to scale)', box.x + 16, box.y + box.h - 34, muted, {
      size: 9,
    });
    text(
      ctx,
      `${o.label} · |ψ|² cloud · ${o.cloud?.count ?? 0} sampled points${state.phaseColor ? ' · phase color (phase, not charge/temperature)' : ''}`,
      box.x + box.w / 2,
      box.y + 20,
      ink,
      {
        size: 11,
        align: 'center',
        bold: true,
      },
    );
    // radial P(r) graph
    const gx = box.x + drawW + 20;
    const gy = box.y + 52;
    const gw = box.x + box.w - gx - 18;
    const gh = box.h * 0.22;
    const prof = radialProfile(o.n, o.l);
    let pMax = 1e-30;
    for (let i = 0; i < prof.p.length; i += 1) if (prof.p[i]! > pMax) pMax = prof.p[i]!;
    const rMaxShown = RQ_CONFIG.quantum.hydrogen.radialMaxA0;
    ctx.strokeStyle = muted;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx, gy + gh);
    ctx.lineTo(gx + gw, gy + gh);
    ctx.stroke();
    // sampled radial histogram
    if (cloud) {
      for (let i = 0; i < cloud.radialCounts.length; i += 1) {
        const c = cloud.radialCounts[i]!;
        if (c <= 0) continue;
        const r0 = cloud.radialEdgesA0[i]!;
        const r1 = cloud.radialEdgesA0[i + 1]!;
        if (r0 > rMaxShown) continue;
        const x0 = gx + (r0 / rMaxShown) * gw;
        const x1 = gx + (Math.min(rMaxShown, r1) / rMaxShown) * gw;
        const bh = Math.min(1, c / Math.max(1, cloud.count / 8)) * gh * 0.7;
        ctx.fillStyle = dark ? 'rgba(148,163,184,0.35)' : 'rgba(100,116,139,0.28)';
        ctx.fillRect(x0, gy + gh - bh, Math.max(1, x1 - x0 - 1), bh);
      }
    }
    // analytic P(r)
    ctx.beginPath();
    for (let i = 0; i < prof.p.length; i += 1) {
      const r = prof.rA0[i]!;
      if (r > rMaxShown) break;
      const x = gx + (r / rMaxShown) * gw;
      const y = gy + gh - (prof.p[i]! / pMax) * gh * 0.86;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();
    // peak and mean markers
    const peakX = gx + (prof.peakRA0 / rMaxShown) * gw;
    ctx.strokeStyle = '#fbbf24';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(peakX, gy);
    ctx.lineTo(peakX, gy + gh);
    ctx.stroke();
    ctx.setLineDash([]);
    const meanX = gx + (prof.meanRA0 / rMaxShown) * gw;
    ctx.strokeStyle = '#f472b6';
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(meanX, gy);
    ctx.lineTo(meanX, gy + gh);
    ctx.stroke();
    ctx.setLineDash([]);
    text(
      ctx,
      `P(r) = r²|R|²  peak ${prof.peakRA0.toFixed(2)} a0 · mean ${prof.meanRA0.toFixed(2)} a0`,
      gx,
      gy - 8,
      ink,
      {
        size: 9,
        bold: true,
      },
    );
    text(
      ctx,
      `sampled mean ${o.meanRA0.toFixed(2)} a0 · inside a0 ${(o.fractionInsideA0 * 100).toFixed(1)}%`,
      gx,
      gy + gh + 14,
      muted,
      {
        size: 9,
      },
    );
    // slice heatmap (computed analytic |psi|^2)
    if (state.tier !== 'potato') {
      const shX = gx;
      const shY = gy + gh + 44;
      const shSize = Math.min(gw, box.y + box.h - shY - 30);
      if (shSize > 40) {
        const grid = 32;
        const xyPlane = o.l === 2 && Math.abs(o.m) === 2;
        let dMax = 1e-30;
        const dens = new Float32Array(grid * grid);
        for (let iz = 0; iz < grid; iz += 1) {
          for (let ix = 0; ix < grid; ix += 1) {
            const ux = (((ix + 0.5) / grid) * 2 - 1) * zoomR;
            const uz = (((iz + 0.5) / grid) * 2 - 1) * zoomR;
            let d: number;
            if (xyPlane) {
              const r = Math.hypot(ux, uz);
              const phi = Math.atan2(uz, ux);
              d = hydrogenDensity(o.n, o.l, o.m, r * RQ_CONFIG.constants.a0, Math.PI / 2, phi);
            } else {
              const r = Math.hypot(ux, uz);
              const theta = r > 1e-9 ? Math.acos(Math.max(-1, Math.min(1, uz / r))) : 0;
              d = hydrogenDensity(o.n, o.l, o.m, r * RQ_CONFIG.constants.a0, theta, 0);
            }
            dens[iz * grid + ix] = d;
            if (d > dMax) dMax = d;
          }
        }
        const cell = shSize / grid;
        for (let iz = 0; iz < grid; iz += 1) {
          for (let ix = 0; ix < grid; ix += 1) {
            const v = Math.min(1, Math.pow(dens[iz * grid + ix]! / dMax, 0.35));
            const rC = Math.round(30 + 225 * v);
            const gC = Math.round(41 + 120 * Math.sin(v * Math.PI));
            const bC = Math.round(59 + 196 * (1 - v));
            ctx.fillStyle = `rgb(${rC},${gC},${bC})`;
            ctx.fillRect(shX + ix * cell, shY + (grid - 1 - iz) * cell, cell + 0.5, cell + 0.5);
          }
        }
        ctx.strokeStyle = dark ? 'rgba(148,163,184,0.4)' : 'rgba(15,23,42,0.3)';
        ctx.strokeRect(shX, shY, shSize, shSize);
        text(
          ctx,
          `slice |ψ|² (${xyPlane ? 'x–y' : 'x–z'} plane, computed) · density ∝ |ψ|²`,
          shX,
          shY - 6,
          muted,
          {
            size: 9,
          },
        );
      }
    }
    return;
  }

  if (topic === 'balmer' && diag.balmer) {
    const b = diag.balmer;
    panel(ctx, box, dark);
    // level ladder
    const lx = box.x + 40;
    const lw = box.w * 0.4;
    const topY = box.y + 48;
    const botY = box.y + box.h - 46;
    const eMin = -13.606;
    const mapE = (e: number) => topY + ((0 - e) / (0 - eMin)) * (botY - topY);
    text(ctx, 'H energy levels (eV)', lx, box.y + 28, ink, { size: 11, bold: true });
    for (let n = 1; n <= 6; n += 1) {
      const e = -13.6057 / (n * n);
      const y = mapE(e);
      ctx.strokeStyle =
        n === b.nUpper || n === b.nLower
          ? '#f472b6'
          : dark
            ? 'rgba(148,163,184,0.5)'
            : 'rgba(71,85,105,0.45)';
      ctx.lineWidth = n === b.nUpper || n === b.nLower ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(lx, y);
      ctx.lineTo(lx + lw, y);
      ctx.stroke();
      text(ctx, `n=${n}  ${e.toFixed(2)} eV`, lx + lw + 6, y + 3, muted, { size: 9 });
    }
    const yU = mapE(-13.6057 / (b.nUpper * b.nUpper));
    const yL = mapE(-13.6057 / Math.max(1, b.nLower) ** 2);
    const ax = lx + lw * 0.55;
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ax, yU);
    ctx.lineTo(ax, yL);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ax, yL);
    ctx.lineTo(ax - 5, yL - 9);
    ctx.lineTo(ax + 5, yL - 9);
    ctx.closePath();
    ctx.fillStyle = '#fde047';
    ctx.fill();
    // spectrum strip
    const sx = box.x + box.w * 0.54;
    const sw = box.x + box.w - sx - 22;
    const sy = box.y + box.h * 0.26;
    const sh = 54;
    for (let i = 0; i < sw; i += 2) {
      const nm = 380 + (750 - 380) * (i / sw);
      ctx.fillStyle = wavelengthToRgb(nm);
      ctx.fillRect(sx + i, sy, 2, sh);
    }
    ctx.strokeStyle = dark ? 'rgba(226,232,240,0.35)' : 'rgba(15,23,42,0.25)';
    ctx.strokeRect(sx, sy, sw, sh);
    const mapNm = (nm: number) =>
      sx + ((Math.max(380, Math.min(750, nm)) - 380) / (750 - 380)) * sw;
    const lineNames = ['Hα', 'Hβ', 'Hγ', 'Hδ'];
    b.lines.forEach((line, i) => {
      const inRange = line.wavelengthNm >= 380 && line.wavelengthNm <= 750;
      const x = mapNm(line.wavelengthNm);
      ctx.strokeStyle =
        line.nUpper === b.nUpper && line.nLower === b.nLower ? '#fde047' : '#f8fafc';
      ctx.lineWidth = line.nUpper === b.nUpper && line.nLower === b.nLower ? 3 : 1.8;
      ctx.beginPath();
      ctx.moveTo(x, sy - 8);
      ctx.lineTo(x, sy + sh + 8);
      ctx.stroke();
      ctx.lineWidth = 1;
      text(ctx, lineNames[i] ?? `${line.nUpper}→2`, x, sy - 12, ink, {
        size: 9,
        align: 'center',
        bold: true,
      });
      if (inRange) {
        text(ctx, `${line.wavelengthNm.toFixed(1)} nm`, x, sy + sh + 20, muted, {
          size: 8,
          align: 'center',
        });
      }
    });
    const selectedInRange = b.selectedNm >= 380 && b.selectedNm <= 750;
    if (!selectedInRange) {
      const right = b.selectedNm > 750;
      const ex = right ? sx + sw : sx;
      text(ctx, `${b.selectedNm.toFixed(0)} nm (off-strip)`, ex, sy + sh + 40, '#fde047', {
        size: 9,
        align: right ? 'right' : 'left',
        bold: true,
      });
    }
    text(
      ctx,
      `selected ${b.nUpper}→${b.nLower}: λ = ${b.selectedNm.toFixed(1)} nm · E = ${b.selectedEnergyEv.toFixed(3)} eV`,
      box.x + box.w / 2,
      box.y + 18,
      ink,
      {
        size: 12,
        align: 'center',
        bold: true,
      },
    );
    text(
      ctx,
      'line positions computed; glow is schematic',
      box.x + box.w / 2,
      box.y + box.h - 12,
      muted,
      {
        size: 9,
        align: 'center',
      },
    );
    return;
  }

  if (topic === 'photoelectric' && diag.photo) {
    const p = diag.photo;
    panel(ctx, box, dark);
    const lampX = box.x + box.w * 0.2;
    const plateX = box.x + box.w * 0.6;
    const midY = box.y + box.h * 0.46;
    const photonNm = Math.max(380, Math.min(750, p.lambdaNm));
    const lampColor = p.lambdaNm < 380 ? '#8b5cf6' : wavelengthToRgb(photonNm);
    // lamp
    ctx.beginPath();
    ctx.arc(lampX, midY, 22, 0, Math.PI * 2);
    ctx.fillStyle = lampColor;
    ctx.shadowColor = lampColor;
    ctx.shadowBlur = 24;
    ctx.fill();
    ctx.shadowBlur = 0;
    text(ctx, `λ = ${p.lambdaNm.toFixed(0)} nm`, lampX, midY + 40, ink, {
      size: 10,
      align: 'center',
      bold: true,
    });
    text(ctx, `intensity ${(p.intensity * 100).toFixed(0)}%`, lampX, midY + 54, muted, {
      size: 9,
      align: 'center',
    });
    // beam
    ctx.strokeStyle = lampColor;
    ctx.globalAlpha = 0.4 + p.intensity * 0.4;
    ctx.lineWidth = 3;
    for (let i = 0; i < 5; i += 1) {
      const yy = midY - 18 + i * 9;
      ctx.beginPath();
      ctx.moveTo(lampX + 24, yy);
      ctx.lineTo(plateX - 8, yy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // plate
    rr(ctx, plateX, midY - 42, 18, 84, 4);
    ctx.fillStyle = dark ? '#94a3b8' : '#475569';
    ctx.fill();
    text(
      ctx,
      `${p.metal} metal (φ = ${p.workFunctionEv.toFixed(2)} eV)`,
      plateX + 9,
      midY + 58,
      ink,
      {
        size: 9,
        align: 'center',
      },
    );
    // collector
    const colX = box.x + box.w * 0.86;
    rr(ctx, colX, midY - 42, 14, 84, 4);
    ctx.fillStyle = dark ? '#475569' : '#94a3b8';
    ctx.fill();
    text(ctx, 'collector', colX + 7, midY + 58, muted, { size: 9, align: 'center' });
    if (p.emitting) {
      const n = Math.max(3, Math.round(p.intensity * 10));
      const t = p.countRate > 0 ? (p.emitting ? (state.diag?.timeSec ?? 0) : 0) : 0;
      for (let i = 0; i < n; i += 1) {
        const u = frac(t * (0.8 + i * 0.09) + i * 0.37);
        const ex = plateX + 20 + (colX - plateX - 26) * u;
        const ey = midY - 24 + (i % 5) * 12 - Math.sin(u * Math.PI) * 16;
        ctx.beginPath();
        ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = '#fde047';
        ctx.fill();
      }
    } else {
      text(ctx, 'no emission below threshold', box.x + box.w * 0.72, midY - 62, '#f87171', {
        size: 11,
        align: 'center',
        bold: true,
      });
    }
    text(
      ctx,
      `hf = ${p.photonEnergyEv.toFixed(2)} eV · φ = ${p.workFunctionEv.toFixed(2)} eV`,
      box.x + box.w / 2,
      box.y + 22,
      ink,
      {
        size: 12,
        align: 'center',
        bold: true,
      },
    );
    text(
      ctx,
      `K_max = ${p.emitting ? `${p.kMaxEv.toFixed(2)} eV` : 'none'} · V_s = ${p.emitting ? `${p.stoppingV.toFixed(2)} V` : '—'} · threshold ${p.thresholdWavelengthNm.toFixed(0)} nm`,
      box.x + box.w / 2,
      box.y + box.h - 16,
      muted,
      {
        size: 11,
        align: 'center',
      },
    );
    return;
  }

  if (topic === 'uncertainty' && diag.uncertainty) {
    const u = diag.uncertainty;
    panel(ctx, box, dark);
    // position Gaussian
    const px = box.x + 36;
    const pw = box.w - 72;
    const py = box.y + 48;
    const ph = box.h * 0.3;
    ctx.strokeStyle = muted;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px, py + ph);
    ctx.lineTo(px + pw, py + ph);
    ctx.stroke();
    const gauss = (v: number) => Math.exp(-(v * v) / 2);
    ctx.beginPath();
    for (let i = 0; i <= 120; i += 1) {
      const xN = (i / 120) * 6 - 3;
      const y = py + ph - gauss(xN) * ph * 0.92;
      if (i === 0) ctx.moveTo(px, y);
      else ctx.lineTo(px + (i / 120) * pw, y);
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    // Δx bracket
    const sigmaPx = pw / 6;
    const cxg = px + pw / 2;
    ctx.strokeStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(cxg - sigmaPx, py + ph + 10);
    ctx.lineTo(cxg + sigmaPx, py + ph + 10);
    ctx.moveTo(cxg - sigmaPx, py + ph + 5);
    ctx.lineTo(cxg - sigmaPx, py + ph + 15);
    ctx.moveTo(cxg + sigmaPx, py + ph + 5);
    ctx.lineTo(cxg + sigmaPx, py + ph + 15);
    ctx.stroke();
    text(ctx, `position ψ(x): Δx = ${(u.deltaXM * 1e12).toFixed(1)} pm`, px, py - 8, ink, {
      size: 10,
      bold: true,
    });
    // momentum histogram
    const hx = px;
    const hw = pw;
    const hy = box.y + box.h * 0.56;
    const hh = box.h * 0.26;
    let maxC = 1;
    for (let i = 0; i < u.momentumCounts.length; i += 1)
      if (u.momentumCounts[i]! > maxC) maxC = u.momentumCounts[i]!;
    ctx.strokeStyle = muted;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx, hy + hh);
    ctx.lineTo(hx + hw, hy + hh);
    ctx.stroke();
    const bins = u.momentumCounts.length;
    const cMin = u.momentumCenters[0] ?? 0;
    const cMax = u.momentumCenters[bins - 1] ?? 1;
    for (let i = 0; i < bins; i += 1) {
      const bh = (u.momentumCounts[i]! / maxC) * hh * 0.94;
      const bw = hw / bins;
      ctx.fillStyle = state.colorBlindSafe ? 'rgba(250,204,21,0.65)' : 'rgba(129,140,248,0.65)';
      ctx.fillRect(hx + i * bw + 1, hy + hh - bh, Math.max(1, bw - 2), bh);
    }
    // analytic gaussian overlay
    ctx.beginPath();
    for (let i = 0; i <= 100; i += 1) {
      const c = cMin + (cMax - cMin) * (i / 100);
      const z = c / Math.max(1e-40, u.deltaPM);
      const dens = Math.exp(-(z * z) / 2);
      const y = hy + hh - dens * hh * 0.9;
      if (i === 0) ctx.moveTo(hx + (i / 100) * hw, y);
      else ctx.lineTo(hx + (i / 100) * hw, y);
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    text(
      ctx,
      `momentum sampled: Δp = ${u.deltaPM.toExponential(2)} kg·m/s (analytic), measured ${u.sigmaMeasuredPM.toExponential(2)}`,
      hx,
      hy - 8,
      ink,
      {
        size: 10,
        bold: true,
      },
    );
    // product meter
    const ratio = u.productJ / Math.max(1e-45, u.minProductJ);
    const my = box.y + box.h - 46;
    text(
      ctx,
      `Δx·Δp = ${u.productJ.toExponential(3)} J·s · ħ/2 = ${u.minProductJ.toExponential(3)} J·s`,
      box.x + box.w / 2,
      my - 8,
      ink,
      {
        size: 11,
        align: 'center',
        bold: true,
      },
    );
    drawBar(
      ctx,
      box.x + 60,
      my + 4,
      box.w - 120,
      10,
      Math.min(1, ratio / 2),
      u.aboveMinimum ? '#22c55e' : '#ef4444',
      dark,
    );
    text(ctx, `product / (ħ/2) = ${ratio.toFixed(3)} ≥ 1`, box.x + box.w / 2, my + 28, muted, {
      size: 10,
      align: 'center',
    });
    return;
  }
}

export function drawRqScene(
  canvas: HTMLCanvasElement,
  state: RqRenderState,
  cssWidth: number,
  cssHeight: number,
  dpr: number,
): void {
  canvas.width = Math.max(1, Math.round(cssWidth * dpr));
  canvas.height = Math.max(1, Math.round(cssHeight * dpr));
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = cssWidth;
  const h = cssHeight;
  const dark = state.theme === 'dark';
  const mode = state.diag?.mode ?? (state.doc.quantum ? 'quantum' : 'relativity');
  bg(ctx, w, h, dark, mode === 'quantum');
  const box = region(w, h);
  if (mode === 'quantum') drawQuantum(ctx, state, box);
  else drawRelativity(ctx, w, h, state, box);
}
