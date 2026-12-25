import { THERMO_CONFIG } from '../../config/thermo';
import { radiationSpectrumTone } from '../../sim/thermo/heat';
import type { SceneDocument } from '../../sim/ir';
import type { ThermoDiagnostics } from '../../sim/thermo/solver';

export interface ThermoRenderState {
  readonly doc: SceneDocument;
  readonly diag: ThermoDiagnostics | null;
  readonly theme: 'light' | 'dark';
  readonly colorBlindSafe: boolean;
  readonly reducedMotion: boolean;
  readonly screenshot: boolean;
}

type Ctx = CanvasRenderingContext2D;

function bg(ctx: Ctx, w: number, h: number, dark: boolean): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  if (dark) {
    g.addColorStop(0, '#0b1020');
    g.addColorStop(0.6, '#111827');
    g.addColorStop(1, '#070b16');
  } else {
    g.addColorStop(0, '#fbf7ef');
    g.addColorStop(0.6, '#f5efe2');
    g.addColorStop(1, '#e8eef7');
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
  ctx.fillStyle = dark ? 'rgba(15,23,42,0.62)' : 'rgba(255,255,255,0.72)';
  ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.28)' : 'rgba(15,23,42,0.15)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function speedColor(t: number, colorBlind: boolean): string {
  const v = Math.max(0, Math.min(1, t));
  if (colorBlind) {
    const r = Math.round(40 + 210 * v);
    const g = Math.round(90 + 120 * Math.sin(v * Math.PI));
    const b = Math.round(200 - 150 * v);
    return `rgb(${r},${g},${b})`;
  }
  return `rgb(${Math.round(56 + 200 * v)},${Math.round(190 - 120 * v)},${Math.round(248 - 215 * v)})`;
}

function drawGas(ctx: Ctx, w: number, h: number, state: ThermoRenderState): void {
  const dark = state.theme === 'dark';
  const d = state.diag?.gas;
  const box = region(w, h);
  panel(ctx, box, dark);
  if (!d) {
    text(ctx, 'No gas state', box.x + box.w / 2, box.y + box.h / 2, dark ? '#94a3b8' : '#475569', {
      align: 'center',
    });
    return;
  }
  const plot = { x: box.x + 20, y: box.y + 26, w: box.w - 110, h: box.h - 96 };
  const frac = Math.max(
    0.08,
    (d.boxX - THERMO_CONFIG.gas.minPistonX) /
      (THERMO_CONFIG.gas.maxPistonX - THERMO_CONFIG.gas.minPistonX),
  );
  const gasW = Math.max(70, plot.w * frac);
  rr(ctx, plot.x - 2, plot.y, plot.w + 4, plot.h, 14);
  ctx.fillStyle = dark ? 'rgba(2,6,23,0.55)' : 'rgba(241,245,249,0.92)';
  ctx.fill();
  ctx.fillStyle = dark ? 'rgba(251,191,36,0.16)' : 'rgba(245,158,11,0.14)';
  ctx.fillRect(plot.x, plot.y, gasW, plot.h);
  // piston
  const px = plot.x + gasW;
  ctx.fillStyle = dark ? '#fbbf24' : '#d97706';
  rr(ctx, px, plot.y - 6, 12, plot.h + 12, 4);
  ctx.fill();
  const s = d.particleSamples;
  const n = Math.floor(s.length / 3);
  const vMax = Math.max(1, d.vRms * 2.1);
  const sx = gasW / Math.max(1e-6, d.boxX);
  const sy2 = plot.h / Math.max(1e-6, d.boxY);
  ctx.save();
  ctx.beginPath();
  ctx.rect(plot.x, plot.y, gasW, plot.h);
  ctx.clip();
  for (let i = 0; i < n; i += 1) {
    const X = plot.x + s[i * 3]! * sx;
    const Y = plot.y + plot.h - s[i * 3 + 1]! * sy2;
    ctx.beginPath();
    ctx.arc(X, Y, 1.9, 0, Math.PI * 2);
    ctx.fillStyle = speedColor(s[i * 3 + 2]! / vMax, state.colorBlindSafe);
    ctx.globalAlpha = 0.88;
    ctx.fill();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
  text(
    ctx,
    `piston x = ${d.boxX.toFixed(3)} m · V = ${(d.volumeM3 * 1000).toFixed(2)} L · T = ${d.temperatureK.toFixed(1)} K`,
    plot.x,
    box.y + 16,
    dark ? '#e2e8f0' : '#0f172a',
    { size: 11, bold: true },
  );
  // gauge
  const gx = box.x + box.w - 62;
  const gy = box.y + 76;
  const gr = 40;
  ctx.beginPath();
  ctx.arc(gx, gy, gr, Math.PI, 0);
  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.4)' : 'rgba(71,85,105,0.32)';
  ctx.lineWidth = 7;
  ctx.stroke();
  const pRatio = Math.max(0, Math.min(1, d.pressureMeasuredPa / 400000));
  const ang = Math.PI + pRatio * Math.PI;
  ctx.beginPath();
  ctx.moveTo(gx, gy);
  ctx.lineTo(gx + Math.cos(ang) * (gr - 6), gy + Math.sin(ang) * (gr - 6));
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(gx, gy, 4, 0, Math.PI * 2);
  ctx.fillStyle = dark ? '#e2e8f0' : '#0f172a';
  ctx.fill();
  text(
    ctx,
    `P ${(d.pressureMeasuredPa / 1000).toFixed(1)} kPa`,
    gx,
    gy + 22,
    dark ? '#e2e8f0' : '#0f172a',
    { size: 10, align: 'center' },
  );
  text(
    ctx,
    `ideal ${(d.pressureIdealPa / 1000).toFixed(1)}`,
    gx,
    gy + 36,
    dark ? '#94a3b8' : '#475569',
    { size: 9, align: 'center' },
  );
  // histogram inset
  const hw = Math.min(250, Math.max(170, box.w * 0.3));
  const hh = 88;
  const hx = box.x + box.w - hw - 16;
  const hy = box.y + box.h - hh - 34;
  rr(ctx, hx, hy, hw, hh, 12);
  ctx.fillStyle = dark ? 'rgba(2,6,23,0.76)' : 'rgba(255,255,255,0.88)';
  ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.25)' : 'rgba(15,23,42,0.12)';
  ctx.stroke();
  const hist = d.histogram;
  const bins = hist.centers.length;
  let maxY = 1e-12;
  for (let i = 0; i < bins; i += 1) maxY = Math.max(maxY, hist.pdf[i] ?? 0, hist.analytic[i] ?? 0);
  const baseY = hy + hh - 12;
  const plotH = hh - 24;
  for (let i = 0; i < bins; i += 1) {
    const bx = hx + 8 + ((hw - 16) * i) / bins;
    const bw = Math.max(1, (hw - 16) / bins - 1);
    const bh = ((hist.pdf[i] ?? 0) / maxY) * plotH;
    ctx.fillStyle = state.colorBlindSafe ? '#38bdf8' : '#f59e0b';
    ctx.globalAlpha = 0.55;
    ctx.fillRect(bx, baseY - bh, bw, bh);
  }
  ctx.globalAlpha = 1;
  ctx.beginPath();
  for (let i = 0; i < bins; i += 1) {
    const X = hx + 8 + ((hw - 16) * (i + 0.5)) / bins;
    const Y = baseY - ((hist.analytic[i] ?? 0) / maxY) * plotH;
    if (i === 0) ctx.moveTo(X, Y);
    else ctx.lineTo(X, Y);
  }
  ctx.strokeStyle = dark ? '#22d3ee' : '#0891b2';
  ctx.lineWidth = 2;
  ctx.stroke();
  const peakX = hx + 8 + ((hw - 16) * d.vMp) / Math.max(1e-6, hist.vMax);
  ctx.strokeStyle = '#ec4899';
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(peakX, baseY - plotH);
  ctx.lineTo(peakX, baseY);
  ctx.stroke();
  ctx.setLineDash([]);
  text(
    ctx,
    `MB pdf ${d.species} · agree ${(d.agreement * 100).toFixed(0)}%`,
    hx + 8,
    hy + 14,
    dark ? '#cbd5e1' : '#334155',
    { size: 9 },
  );
  text(
    ctx,
    `v_rms ${d.vRms.toFixed(0)} m/s · N = ${d.particleCount} · ${d.collisions ? 'collisions on' : 'no particle collisions'}`,
    plot.x,
    box.y + box.h - 26,
    dark ? '#cbd5e1' : '#334155',
    { size: 10 },
  );
  text(
    ctx,
    `Schematic 3D slice · each dot ≈ ${d.moleculesPerDot.toExponential(1)} molecules · time warp ×${THERMO_CONFIG.gas.timeWarp} shown`,
    plot.x,
    box.y + box.h - 10,
    dark ? '#94a3b8' : '#64748b',
    { size: 9 },
  );
}

function drawCycles(ctx: Ctx, w: number, h: number, state: ThermoRenderState): void {
  const dark = state.theme === 'dark';
  const c = state.diag?.cycle;
  const box = region(w, h);
  panel(ctx, box, dark);
  if (!c) {
    text(
      ctx,
      'No cycle state',
      box.x + box.w / 2,
      box.y + box.h / 2,
      dark ? '#94a3b8' : '#475569',
      { align: 'center' },
    );
    return;
  }
  const plot = { x: box.x + 62, y: box.y + 42, w: box.w - 250, h: box.h - 108 };
  let vMin = Infinity;
  let vMax = -Infinity;
  let pMin = Infinity;
  let pMax = -Infinity;
  for (const s of c.samples) {
    vMin = Math.min(vMin, s.vM3);
    vMax = Math.max(vMax, s.vM3);
    pMin = Math.min(pMin, s.pPa);
    pMax = Math.max(pMax, s.pPa);
  }
  const vPad = Math.max(1e-5, (vMax - vMin) * 0.12);
  const pPad = Math.max(100, (pMax - pMin) * 0.12);
  const vLo = Math.max(0, vMin - vPad);
  const vHi = vMax + vPad;
  const pLo = Math.max(0, pMin - pPad);
  const pHi = pMax + pPad;
  const X = (v: number): number => plot.x + ((v - vLo) / Math.max(1e-9, vHi - vLo)) * plot.w;
  const Y = (p: number): number =>
    plot.y + plot.h - ((p - pLo) / Math.max(1e-9, pHi - pLo)) * plot.h;
  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.18)' : 'rgba(15,23,42,0.1)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i += 1) {
    const gy = plot.y + (plot.h * i) / 4;
    ctx.beginPath();
    ctx.moveTo(plot.x, gy);
    ctx.lineTo(plot.x + plot.w, gy);
    ctx.stroke();
    const gx = plot.x + (plot.w * i) / 4;
    ctx.beginPath();
    ctx.moveTo(gx, plot.y);
    ctx.lineTo(gx, plot.y + plot.h);
    ctx.stroke();
  }
  ctx.strokeStyle = dark ? '#e2e8f0' : '#0f172a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(plot.x, plot.y);
  ctx.lineTo(plot.x, plot.y + plot.h);
  ctx.lineTo(plot.x + plot.w, plot.y + plot.h);
  ctx.stroke();
  text(ctx, 'P (kPa)', plot.x, plot.y - 14, dark ? '#cbd5e1' : '#334155', { size: 11, bold: true });
  text(ctx, 'V (L)', plot.x + plot.w - 20, plot.y + plot.h + 24, dark ? '#cbd5e1' : '#334155', {
    size: 11,
    bold: true,
  });
  text(
    ctx,
    `${(pLo / 1000).toFixed(0)}`,
    plot.x - 8,
    plot.y + plot.h,
    dark ? '#94a3b8' : '#475569',
    { size: 9, align: 'right' },
  );
  text(ctx, `${(pHi / 1000).toFixed(0)}`, plot.x - 8, plot.y + 10, dark ? '#94a3b8' : '#475569', {
    size: 9,
    align: 'right',
  });
  text(
    ctx,
    `${(vLo * 1000).toFixed(1)}`,
    plot.x,
    plot.y + plot.h + 12,
    dark ? '#94a3b8' : '#475569',
    { size: 9, align: 'center' },
  );
  text(
    ctx,
    `${(vHi * 1000).toFixed(1)}`,
    plot.x + plot.w,
    plot.y + plot.h + 12,
    dark ? '#94a3b8' : '#475569',
    { size: 9, align: 'center' },
  );
  // cycle path shaded
  ctx.beginPath();
  c.samples.forEach((s, i) => {
    const px = X(s.vM3);
    const py = Y(s.pPa);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.fillStyle = dark ? 'rgba(251,191,36,0.12)' : 'rgba(245,158,11,0.15)';
  ctx.fill();
  const legColors = ['#f59e0b', '#22d3ee', '#fb7185', '#34d399'];
  c.legs.forEach((_leg, li) => {
    const pts = c.samples.filter((s) => s.legIndex === li);
    if (pts.length < 2) return;
    ctx.beginPath();
    pts.forEach((s, i) => {
      const px = X(s.vM3);
      const py = Y(s.pPa);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = legColors[li % legColors.length]!;
    ctx.lineWidth = 2.8;
    ctx.stroke();
  });
  // moving marker interpolated by phase
  let idx = 0;
  for (let i = 0; i + 1 < c.samples.length; i += 1) {
    if ((c.samples[i]!.phase ?? 0) <= c.phase && (c.samples[i + 1]!.phase ?? 1) >= c.phase) {
      idx = i;
      break;
    }
  }
  const a = c.samples[idx]!;
  const bSample = c.samples[Math.min(c.samples.length - 1, idx + 1)]!;
  const span = Math.max(1e-9, (bSample.phase ?? 0) - (a.phase ?? 0));
  const f = Math.max(0, Math.min(1, (c.phase - (a.phase ?? 0)) / span));
  const mv = a.vM3 + (bSample.vM3 - a.vM3) * f;
  const mp = a.pPa + (bSample.pPa - a.pPa) * f;
  ctx.beginPath();
  ctx.arc(X(mv), Y(mp), 7, 0, Math.PI * 2);
  ctx.fillStyle = '#f43f5e';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();
  // cylinder schematic on right
  const cx = plot.x + plot.w + 34;
  const cy = plot.y + 16;
  const cw = Math.min(170, box.x + box.w - cx - 20);
  const chh = plot.h - 30;
  if (cw > 70) {
    rr(ctx, cx, cy, cw, chh, 12);
    ctx.fillStyle = dark ? 'rgba(2,6,23,0.55)' : 'rgba(241,245,249,0.9)';
    ctx.fill();
    ctx.strokeStyle = dark ? 'rgba(148,163,184,0.35)' : 'rgba(15,23,42,0.18)';
    ctx.stroke();
    const vFrac = (mv - vLo) / Math.max(1e-9, vHi - vLo);
    const pistonX = cx + 14 + vFrac * (cw - 40);
    ctx.fillStyle = dark ? 'rgba(251,191,36,0.2)' : 'rgba(245,158,11,0.18)';
    ctx.fillRect(cx + 6, cy + 8, pistonX - cx - 6, chh - 16);
    ctx.fillStyle = '#f59e0b';
    rr(ctx, pistonX, cy + 4, 10, chh - 8, 3);
    ctx.fill();
    const hot = dark ? '#ef4444' : '#dc2626';
    const cold = dark ? '#38bdf8' : '#0284c7';
    ctx.fillStyle = hot;
    rr(ctx, cx + 4, cy - 10, cw - 8, 8, 3);
    ctx.fill();
    ctx.fillStyle = cold;
    rr(ctx, cx + 4, cy + chh + 2, cw - 8, 8, 3);
    ctx.fill();
    text(
      ctx,
      `${c.params.kind.toUpperCase()} · η ${(c.efficiency * 100).toFixed(1)}%`,
      box.x + 16,
      box.y + 18,
      dark ? '#e2e8f0' : '#0f172a',
      { size: 12, bold: true },
    );
    text(
      ctx,
      `W_net ${c.workByNetJ.toFixed(1)} J · Q_in ${c.heatInJ.toFixed(0)} J`,
      box.x + 16,
      box.y + box.h - 26,
      dark ? '#cbd5e1' : '#334155',
      { size: 10 },
    );
    text(
      ctx,
      `Carnot bound ${(c.carnotEfficiency * 100).toFixed(1)}% · PV area err ${(c.pvAreaError * 100).toFixed(3)}% · second law ${c.secondLawOk ? 'ok' : 'VIOLATED'}`,
      box.x + 16,
      box.y + box.h - 10,
      dark ? '#94a3b8' : '#64748b',
      { size: 9.5 },
    );
  }
}

function drawConduction(ctx: Ctx, w: number, h: number, state: ThermoRenderState): void {
  const dark = state.theme === 'dark';
  const c = state.diag?.conduction;
  const box = region(w, h);
  panel(ctx, box, dark);
  if (!c) return;
  const rodX = box.x + 44;
  const rodY = box.y + box.h * 0.35;
  const rodW = box.w - 88;
  const rodH = 72;
  // reservoirs
  ctx.fillStyle = '#ef4444';
  rr(ctx, rodX - 34, rodY - 16, 30, rodH + 32, 8);
  ctx.fill();
  ctx.fillStyle = '#38bdf8';
  rr(ctx, rodX + rodW + 4, rodY - 16, 30, rodH + 32, 8);
  ctx.fill();
  text(
    ctx,
    `hot ${(c.hotK - 273.15).toFixed(0)}°C`,
    rodX - 20,
    rodY - 24,
    dark ? '#fca5a5' : '#b91c1c',
    { size: 10, align: 'center' },
  );
  text(
    ctx,
    `cold ${(c.coldK - 273.15).toFixed(0)}°C`,
    rodX + rodW + 20,
    rodY - 24,
    dark ? '#7dd3fc' : '#0369a1',
    { size: 10, align: 'center' },
  );
  const n = c.profile.length;
  const tMin = c.coldK - 1;
  const tMax = c.hotK + 1;
  for (let i = 0; i < n - 1; i += 1) {
    const tAvg = (c.profile[i]! + c.profile[i + 1]!) / 2;
    const u = Math.max(0, Math.min(1, (tAvg - tMin) / Math.max(1e-6, tMax - tMin)));
    const r = Math.round(214 + (255 - 214) * u);
    const g = Math.round(235 - 80 * u);
    const b = Math.round(255 - 160 * u);
    const x0 = rodX + (rodW * i) / (n - 1);
    const x1 = rodX + (rodW * (i + 1)) / (n - 1);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(x0, rodY, x1 - x0 + 1, rodH);
  }
  ctx.strokeStyle = dark ? 'rgba(226,232,240,0.5)' : 'rgba(15,23,42,0.4)';
  ctx.lineWidth = 2;
  ctx.strokeRect(rodX, rodY, rodW, rodH);
  // heat flux arrows
  for (let k = 0; k < 5; k += 1) {
    const y = rodY + 12 + k * 12;
    ctx.strokeStyle = 'rgba(245,158,11,0.75)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(rodX + 18, y);
    ctx.lineTo(rodX + 70, y);
    ctx.lineTo(rodX + 62, y - 4);
    ctx.moveTo(rodX + 70, y);
    ctx.lineTo(rodX + 62, y + 4);
    ctx.stroke();
  }
  const mid = c.profile[Math.floor(n / 2)] ?? 0;
  text(
    ctx,
    `1D conduction rod · ${c.material} · k = ${c.conductivity} W/(m·K) · α = ${c.diffusivity.toExponential(2)} m²/s`,
    box.x + 16,
    box.y + 22,
    dark ? '#e2e8f0' : '#0f172a',
    { size: 11.5, bold: true },
  );
  text(
    ctx,
    `Q/t = kAΔT/L = ${c.heatRateW.toFixed(4)} W · ${c.nodes} nodes · substeps ${c.substepsLast}`,
    box.x + 16,
    rodY + rodH + 44,
    dark ? '#cbd5e1' : '#334155',
    { size: 11 },
  );
  text(
    ctx,
    `center T = ${(mid - 273.15).toFixed(1)}°C · linear-steady error ${c.steadyLinearErrorK.toFixed(3)} K`,
    box.x + 16,
    rodY + rodH + 62,
    dark ? '#cbd5e1' : '#334155',
    { size: 10 },
  );
  text(
    ctx,
    `FTCS heat equation, dt ≤ 0.45·dx²/α enforced by substepping · energy in ${(c.energyInJ / 1000).toFixed(2)} kJ`,
    box.x + 16,
    box.y + box.h - 16,
    dark ? '#94a3b8' : '#64748b',
    { size: 9.5 },
  );
}

function planckCurve(lambdaM: number, tempK: number): number {
  const h = 6.62607015e-34;
  const cLight = 299792458;
  const kB = 1.380649e-23;
  const x = (h * cLight) / (lambdaM * kB * Math.max(1, tempK));
  if (x > 700) return 0;
  return (2 * h * cLight * cLight) / Math.pow(lambdaM, 5) / Math.expm1(x);
}

function drawRadiation(ctx: Ctx, w: number, h: number, state: ThermoRenderState): void {
  const dark = state.theme === 'dark';
  const r = state.diag?.radiation;
  const box = region(w, h);
  panel(ctx, box, dark);
  if (!r) return;
  const tone = radiationSpectrumTone(r.tempK);
  const cx = box.x + box.w * 0.34;
  const cy = box.y + box.h * 0.44;
  const size = Math.min(170, box.h * 0.42);
  ctx.save();
  ctx.shadowColor = `rgba(${tone[0]},${tone[1]},${tone[2]},0.65)`;
  ctx.shadowBlur = 40;
  rr(ctx, cx - size / 2, cy - size / 2, size, size, 18);
  ctx.fillStyle = `rgb(${tone[0]},${tone[1]},${tone[2]})`;
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = dark ? 'rgba(226,232,240,0.4)' : 'rgba(15,23,42,0.25)';
  ctx.stroke();
  text(ctx, `P = ${r.powerW.toFixed(2)} W`, cx, cy + size / 2 + 28, dark ? '#e2e8f0' : '#0f172a', {
    size: 14,
    bold: true,
    align: 'center',
  });
  text(
    ctx,
    `ε=${r.emissivity.toFixed(2)} · A=${r.areaM2.toFixed(2)} m² · T=${r.tempK.toFixed(0)} K`,
    cx,
    cy + size / 2 + 46,
    dark ? '#cbd5e1' : '#334155',
    { size: 10, align: 'center' },
  );
  text(
    ctx,
    'False colour: infrared mapped to visible',
    cx,
    cy + size / 2 + 62,
    dark ? '#94a3b8' : '#64748b',
    { size: 9, align: 'center' },
  );
  // spectrum plot
  const px = box.x + box.w * 0.58;
  const py = box.y + 46;
  const pw = box.w * 0.36;
  const ph = box.h * 0.48;
  ctx.strokeStyle = dark ? '#e2e8f0' : '#0f172a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(px, py + ph);
  ctx.lineTo(px + pw, py + ph);
  ctx.stroke();
  const lMin = 0.2e-6;
  const lMax = 40e-6;
  const lambdaPeak = r.wienPeakM;
  let maxVal = 1e-30;
  const samples = 160;
  for (let i = 0; i <= samples; i += 1) {
    const lam = lMin + ((lMax - lMin) * i) / samples;
    maxVal = Math.max(maxVal, planckCurve(lam, r.tempK));
  }
  ctx.beginPath();
  for (let i = 0; i <= samples; i += 1) {
    const lam = lMin + ((lMax - lMin) * i) / samples;
    const val = planckCurve(lam, r.tempK) / maxVal;
    const X = px + (pw * i) / samples;
    const Y = py + ph - val * (ph - 8);
    if (i === 0) ctx.moveTo(X, Y);
    else ctx.lineTo(X, Y);
  }
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  const peakX = px + pw * ((lambdaPeak - lMin) / (lMax - lMin));
  ctx.strokeStyle = '#ec4899';
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(peakX, py);
  ctx.lineTo(peakX, py + ph);
  ctx.stroke();
  ctx.setLineDash([]);
  text(ctx, 'Planck spectrum shape (Wien peak dashed)', px, py - 14, dark ? '#cbd5e1' : '#334155', {
    size: 10,
    bold: true,
  });
  text(
    ctx,
    `λ_max = ${r.wienPeakNm.toFixed(0)} nm = ${(r.wienPeakNm / 1000).toFixed(2)} µm`,
    px,
    py + ph + 22,
    dark ? '#e2e8f0' : '#0f172a',
    { size: 11, bold: true },
  );
  text(
    ctx,
    `P = εσA(T⁴ − T_env⁴) · mode ${r.mode}${r.mode === 'cooling' ? ` · k=${r.coolingK}` : ''}`,
    px,
    py + ph + 40,
    dark ? '#94a3b8' : '#64748b',
    { size: 9.5 },
  );
  text(
    ctx,
    `Stefan–Boltzmann exact analytic · Wien λ=b/T · spectrum illustrative`,
    box.x + 16,
    box.y + box.h - 14,
    dark ? '#94a3b8' : '#64748b',
    { size: 9.5 },
  );
}

function drawPhase(ctx: Ctx, w: number, h: number, state: ThermoRenderState): void {
  const dark = state.theme === 'dark';
  const p = state.diag?.phase;
  const box = region(w, h);
  panel(ctx, box, dark);
  if (!p) return;
  const plot = { x: box.x + 58, y: box.y + 44, w: box.w - 90, h: box.h - 132 };
  const total = Math.max(1, p.totalEnergyJ);
  const minC = THERMO_CONFIG.phase.startTempC;
  const maxC = THERMO_CONFIG.phase.endTempC;
  const X = (q: number): number => plot.x + (q / total) * plot.w;
  const Y = (c: number): number => plot.y + plot.h - ((c - minC) / (maxC - minC)) * plot.h;
  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.18)' : 'rgba(15,23,42,0.1)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i += 1) {
    const gy = plot.y + (plot.h * i) / 4;
    ctx.beginPath();
    ctx.moveTo(plot.x, gy);
    ctx.lineTo(plot.x + plot.w, gy);
    ctx.stroke();
  }
  ctx.strokeStyle = dark ? '#e2e8f0' : '#0f172a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(plot.x, plot.y);
  ctx.lineTo(plot.x, plot.y + plot.h);
  ctx.lineTo(plot.x + plot.w, plot.y + plot.h);
  ctx.stroke();
  text(ctx, 'T (°C)', plot.x - 6, plot.y - 12, dark ? '#cbd5e1' : '#334155', {
    size: 10.5,
    bold: true,
    align: 'right',
  });
  text(
    ctx,
    'cumulative energy Q (MJ)',
    plot.x + plot.w / 2,
    plot.y + plot.h + 30,
    dark ? '#cbd5e1' : '#334155',
    { size: 10.5, bold: true, align: 'center' },
  );
  let qStart = 0;
  const colors = ['#93c5fd', '#38bdf8', '#60a5fa', '#fb7185', '#f97316'];
  const pts: [number, number][] = [[0, minC]];
  p.segments.forEach((seg, i) => {
    const qEnd = qStart + seg.energyJ;
    ctx.fillStyle = colors[i % colors.length]!;
    ctx.globalAlpha = 0.22;
    ctx.fillRect(X(qStart), Y(seg.startC), X(qEnd) - X(qStart), Y(seg.endC) - Y(seg.startC) || 2);
    ctx.globalAlpha = 1;
    if (seg.plateau) {
      pts.push([qEnd, seg.endC]);
    } else {
      pts.push([qEnd, seg.endC]);
    }
    qStart = qEnd;
  });
  ctx.beginPath();
  pts.forEach(([q, c], i) => {
    const px = X(q);
    const py = Y(c);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 3;
  ctx.stroke();
  const mx = X(p.energyJ);
  const my = Y(p.tempC);
  ctx.beginPath();
  ctx.arc(mx, my, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#f43f5e';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(
    ctx,
    `T = ${p.tempC.toFixed(1)}°C · Q = ${(p.energyJ / 1000).toFixed(1)} kJ / ${(p.totalEnergyJ / 1000).toFixed(0)} kJ`,
    box.x + 16,
    box.y + 20,
    dark ? '#e2e8f0' : '#0f172a',
    { size: 12, bold: true },
  );
  text(
    ctx,
    p.plateau
      ? 'LATENT PLATEAU: temperature pinned while energy climbs'
      : `sensible heating · segment ${p.segmentId}`,
    box.x + 16,
    box.y + 38,
    dark ? '#fbbf24' : '#b45309',
    { size: 10, bold: true },
  );
  // phase schematic dots along bottom
  const rowY = box.y + box.h - 52;
  const phaseIdx =
    p.tempC < 0 ? 0 : p.tempC < 100 ? (p.meltFraction >= 1 ? 1 : 2) : p.boilFraction >= 1 ? 3 : 4;
  const dots = 46;
  for (let i = 0; i < dots; i += 1) {
    const h1 = Math.sin(i * 7.31 + 1.7) * 43758.5453;
    const fx = h1 - Math.floor(h1);
    const h2 = Math.sin(i * 3.17 + 5.2) * 24634.6345;
    const fy = h2 - Math.floor(h2);
    const bx = box.x + 40 + fx * (box.w - 80);
    let by = rowY - 14;
    if (phaseIdx === 0) by = rowY - 18 - Math.round(fy * 2) * 8;
    else if (phaseIdx === 1) by = rowY - 14;
    else if (phaseIdx === 2) by = rowY - 10 + Math.sin(p.energyJ * 0.0001 + i) * 4;
    else by = rowY - 20 - fy * 26;
    ctx.beginPath();
    ctx.arc(bx, by, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = phaseIdx <= 1 ? '#93c5fd' : phaseIdx <= 2 ? '#38bdf8' : '#f97316';
    ctx.fill();
  }
  text(
    ctx,
    'Particle structure is a labelled schematic (lattice / liquid / gas); temperature-energy bookkeeping is computed.',
    box.x + 16,
    box.y + box.h - 8,
    dark ? '#94a3b8' : '#64748b',
    { size: 9 },
  );
}

export function drawThermoScene(
  canvas: HTMLCanvasElement,
  state: ThermoRenderState,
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
  const mode = state.doc.thermo?.mode ?? 'gas';
  if (mode === 'gas') drawGas(ctx, w, h, state);
  else if (mode === 'cycles') drawCycles(ctx, w, h, state);
  else if (mode === 'conduction') drawConduction(ctx, w, h, state);
  else if (mode === 'radiation') drawRadiation(ctx, w, h, state);
  else drawPhase(ctx, w, h, state);
}
