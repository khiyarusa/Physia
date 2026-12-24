import { WAVES_CONFIG, type WaveColorMode } from '../../config/waves';
import { wavelengthToRgb } from '../../sim/waves/optics';
import { colorMapCss, mapForWaveMode, sampleEtaAt } from './helpers';
import type { SceneDocument } from '../../sim/ir';
import type { WaveDiagnostics } from '../../sim/waves/solver';

export interface WaveRenderState {
  readonly diag: WaveDiagnostics | null;
  readonly doc: SceneDocument;
  readonly theme: 'light' | 'dark';
  readonly colorMode: WaveColorMode;
  readonly colorBlindSafe: boolean;
  readonly showProtractor: boolean;
  readonly probeX: number;
  readonly strobeFrozen: boolean;
  readonly screenshot: boolean;
  readonly reducedMotion: boolean;
}

function bg(ctx: CanvasRenderingContext2D, w: number, h: number, dark: boolean): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  if (dark) {
    g.addColorStop(0, '#0c0a1f');
    g.addColorStop(0.55, '#12102b');
    g.addColorStop(1, '#080716');
  } else {
    g.addColorStop(0, '#f5f3ff');
    g.addColorStop(0.55, '#ebe9ff');
    g.addColorStop(1, '#e0e7ff');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const glow = ctx.createRadialGradient(
    w * 0.5,
    h * 0.45,
    10,
    w * 0.5,
    h * 0.45,
    Math.max(w, h) * 0.6,
  );
  if (dark) {
    glow.addColorStop(0, 'rgba(219,39,119,0.16)');
    glow.addColorStop(1, 'rgba(219,39,119,0)');
  } else {
    glow.addColorStop(0, 'rgba(255,255,255,0.7)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
  }
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
}

function region(
  w: number,
  h: number,
  aspect: number,
): { x: number; y: number; w: number; h: number } {
  const narrow = w < 980;
  const left = narrow ? 40 : Math.min(330, w * 0.24);
  const right = narrow ? 40 : Math.min(350, w * 0.25);
  const top = 176;
  const bottom = narrow ? 176 : 224;
  const availW = Math.max(180, w - left - right);
  const availH = Math.max(180, h - top - bottom);
  const rw = Math.min(availW, availH * aspect);
  const rh = rw / aspect;
  return { x: left + (availW - rw) / 2, y: top + (availH - rh) / 2, w: rw, h: rh };
}

function rr(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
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

function label(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  dark: boolean,
  strong = false,
): void {
  ctx.font = `${strong ? 700 : 600} 11px ui-sans-serif, system-ui, sans-serif`;
  ctx.fillStyle = dark ? '#e2e8f0' : '#0f172a';
  ctx.fillText(text, x, y);
}

function drawTank(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: WaveRenderState,
): void {
  const { diag, doc, theme } = state;
  const dark = theme === 'dark';
  const tank = diag?.tank ?? null;
  const cfg = doc.wave?.tank;
  const sizeM = tank?.sizeM ?? cfg?.sizeM ?? 4;
  const n = tank?.gridSize ?? cfg?.gridSize ?? 192;
  const box = region(w, h, 1);
  ctx.save();
  rr(ctx, box.x - 16, box.y - 16, box.w + 32, box.h + 32, 24);
  ctx.fillStyle = dark ? 'rgba(15,23,42,0.68)' : 'rgba(255,255,255,0.68)';
  ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(244,114,182,0.55)' : 'rgba(219,39,119,0.4)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
  if (!tank) return;
  const off = document.createElement('canvas');
  off.width = n;
  off.height = n;
  const octx = off.getContext('2d');
  if (octx) {
    const img = octx.createImageData(n, n);
    const eta = tank.eta;
    const maxAbs = Math.max(1e-5, tank.maxAbsEta);
    const stops = mapForWaveMode(state.colorMode, state.colorBlindSafe);
    const mapHeight = (v: number): [number, number, number] => {
      const t = Math.max(0, Math.min(1, 0.5 + 0.5 * (v / maxAbs)));
      if (state.colorMode === 'height') {
        // diverging blue-white-warm map for surface height, labelled model height
        if (t < 0.5) {
          const f = t * 2;
          return [20 + 220 * f, 80 + 140 * f, 160 + 80 * f];
        }
        const f = (t - 0.5) * 2;
        return [240, 220 - 80 * f, 180 - 120 * f];
      }
      const [r, g, b] = (() => {
        const s =
          stops[Math.min(stops.length - 1, Math.max(0, Math.floor(t * (stops.length - 1))))]!;
        const s2 = stops[Math.min(stops.length - 1, Math.floor(t * (stops.length - 1)) + 1)] ?? s;
        const frac = t * (stops.length - 1) - Math.floor(t * (stops.length - 1));
        return [
          s.rgb[0] + (s2.rgb[0] - s.rgb[0]) * frac,
          s.rgb[1] + (s2.rgb[1] - s.rgb[1]) * frac,
          s.rgb[2] + (s2.rgb[2] - s.rgb[2]) * frac,
        ];
      })();
      return [Math.round(r), Math.round(g), Math.round(b)];
    };
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        const idx = y * n + x;
        const k = (y * n + x) * 4;
        if (tank.mask[idx]) {
          img.data[k] = dark ? 100 : 51;
          img.data[k + 1] = dark ? 116 : 65;
          img.data[k + 2] = dark ? 139 : 85;
          img.data[k + 3] = 255;
          continue;
        }
        const v = eta[idx] ?? 0;
        let value = v;
        if (state.colorMode === 'energy') value = v * v * 8;
        else if (state.colorMode === 'phase') value = Math.sin(v * 30);
        const [r, g, b] = mapHeight(value);
        img.data[k] = r;
        img.data[k + 1] = g;
        img.data[k + 2] = b;
        img.data[k + 3] = 255;
      }
    }
    octx.putImageData(img, 0, 0);
    ctx.save();
    rr(ctx, box.x, box.y, box.w, box.h, 12);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, box.x, box.y, box.w, box.h);
    ctx.restore();
  }
  const sx = (x: number): number => box.x + (x / sizeM) * box.w;
  const sy = (y: number): number => box.y + (y / sizeM) * box.h;
  // probe line
  const probeX = state.probeX;
  ctx.save();
  ctx.strokeStyle = 'rgba(34,197,94,0.85)';
  ctx.setLineDash([7, 5]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sx(probeX), box.y + 4);
  ctx.lineTo(sx(probeX), box.y + box.h - 4);
  ctx.stroke();
  ctx.setLineDash([]);
  label(
    ctx,
    `probe x=${probeX.toFixed(2)} m`,
    Math.min(box.x + box.w - 110, sx(probeX) + 6),
    box.y + 18,
    dark,
    true,
  );
  ctx.restore();
  // sources
  for (const src of cfg?.sources ?? []) {
    const cx = sx(src.xM);
    const cy = sy(src.yM);
    const enabled = src.enabled !== false;
    const phase = 0;
    const pulse =
      state.reducedMotion || state.strobeFrozen
        ? 0
        : Math.sin(2 * Math.PI * src.frequencyHz * (tank.timeSec + phase)) * 4;
    ctx.save();
    ctx.fillStyle = enabled ? (src.kind === 'line' ? '#f97316' : '#f43f5e') : '#94a3b8';
    if (src.kind === 'line' && (src.lengthM ?? 0) > 0) {
      const ang = ((src.angleDeg ?? 90) * Math.PI) / 180;
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(
        sx(src.xM - (Math.cos(ang) * (src.lengthM ?? 0)) / 2),
        sy(src.yM - (Math.sin(ang) * (src.lengthM ?? 0)) / 2),
      );
      ctx.lineTo(
        sx(src.xM + (Math.cos(ang) * (src.lengthM ?? 0)) / 2),
        sy(src.yM + (Math.sin(ang) * (src.lengthM ?? 0)) / 2),
      );
      ctx.stroke();
    } else {
      const r = 9 + pulse * 0.4;
      const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, r * 2.2);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.35, ctx.fillStyle);
      grad.addColorStop(1, 'rgba(244,63,94,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    if ((cfg?.sources ?? []).length <= 4) {
      ctx.fillStyle = dark ? 'rgba(2,6,23,0.78)' : 'rgba(255,255,255,0.85)';
      rr(ctx, cx - 30, cy - 30, 96, 16, 8);
      ctx.fill();
      label(ctx, `${src.id} · ${src.frequencyHz.toFixed(1)} Hz`, cx - 26, cy - 18, dark);
    }
  }
  // barrier line if any
  if (cfg?.barrier) {
    const bx = sx(cfg.barrier.xM);
    ctx.save();
    ctx.strokeStyle = dark ? '#cbd5e1' : '#334155';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(bx, box.y + 6);
    ctx.lineTo(bx, box.y + box.h - 6);
    ctx.stroke();
    const span = (cfg.barrier.slitCount - 1) * cfg.barrier.slitSpacingM + cfg.barrier.slitWidthM;
    const center = sizeM / 2;
    for (let k = 0; k < cfg.barrier.slitCount; k += 1) {
      const yc = center - span / 2 + cfg.barrier.slitWidthM / 2 + k * cfg.barrier.slitSpacingM;
      ctx.clearRect(
        bx - 4,
        sy(yc - cfg.barrier.slitWidthM / 2),
        8,
        (cfg.barrier.slitWidthM / sizeM) * box.h,
      );
      ctx.fillStyle = dark ? '#12102b' : '#ebe9ff';
      ctx.fillRect(
        bx - 4,
        sy(yc - cfg.barrier.slitWidthM / 2),
        8,
        (cfg.barrier.slitWidthM / sizeM) * box.h,
      );
    }
    ctx.restore();
  }
  ctx.save();
  label(
    ctx,
    `Scalar ripple tank · ${n}² grid · c=${tank.waveSpeedMps.toFixed(2)} m/s (scaled model) · ${tank.cellsPerWavelength > 0 ? tank.cellsPerWavelength.toFixed(1) : '—'} cells/λ`,
    box.x,
    box.y - 24,
    dark,
  );
  ctx.restore();
}

function drawString(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: WaveRenderState,
): void {
  const { diag, theme, doc } = state;
  const dark = theme === 'dark';
  const str = diag?.string ?? null;
  const box = region(w, h, 1.7);
  ctx.save();
  rr(ctx, box.x - 16, box.y - 16, box.w + 32, box.h + 32, 24);
  ctx.fillStyle = dark ? 'rgba(15,23,42,0.68)' : 'rgba(255,255,255,0.68)';
  ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(244,114,182,0.55)' : 'rgba(219,39,119,0.4)';
  ctx.lineWidth = 3;
  ctx.stroke();
  const yMid = box.y + box.h * 0.5;
  label(
    ctx,
    `Vibrating string · ${str?.endMode ?? doc.wave?.string?.endMode ?? 'fixed-fixed'} · ${str?.cells ?? 256} cells`,
    box.x,
    box.y - 24,
    dark,
  );
  if (str) {
    const n = str.cells;
    const yArr = str.displacement;
    const amp = Math.max(1e-4, str.maxAbsDisplacement);
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < n; i += 1) {
      const frac = i / (n - 1);
      const x = box.x + 20 + frac * (box.w - 40);
      const y = yMid - ((yArr[i] ?? 0) / Math.max(amp, 0.25)) * box.h * 0.34;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = dark ? '#fbcfe8' : '#be185d';
    ctx.lineWidth = 10;
    ctx.globalAlpha = 0.28;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = dark ? '#fdf2f8' : '#db2777';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
    // endpoints
    for (const side of [0, 1]) {
      const x = box.x + 20 + side * (box.w - 40);
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(x, yMid, 7, 0, Math.PI * 2);
      ctx.fill();
      if (str.endMode === 'fixed-free' && side === 1) {
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, yMid, 12, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // node markers from mode shape
    const harmonic = str.harmonic;
    ctx.strokeStyle = dark ? 'rgba(148,163,184,0.55)' : 'rgba(71,85,105,0.4)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    const nodes = str.endMode === 'fixed-free' ? harmonic * 2 : harmonic + 1;
    for (let k = 1; k < nodes; k += 1) {
      const x = box.x + 20 + (k / nodes) * (box.w - 40);
      ctx.beginPath();
      ctx.moveTo(x, box.y + 20);
      ctx.lineTo(x, box.y + box.h - 20);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    label(
      ctx,
      `f₁ = ${str.fixedFrequencyHz.toFixed(1)} Hz · f₂ = ${str.secondHarmonicHz.toFixed(1)} Hz · measured ${str.measuredFrequencyHz ? str.measuredFrequencyHz.toFixed(1) + ' Hz' : '…'}`,
      box.x,
      box.y + box.h + 32,
      dark,
      true,
    );
  }
  ctx.restore();
}

function drawMembrane(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: WaveRenderState,
): void {
  const { diag, theme } = state;
  const dark = theme === 'dark';
  const mem = diag?.membrane ?? null;
  const box = region(w, h, 1);
  ctx.save();
  rr(ctx, box.x - 16, box.y - 16, box.w + 32, box.h + 32, 24);
  ctx.fillStyle = dark ? 'rgba(15,23,42,0.68)' : 'rgba(255,255,255,0.68)';
  ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(168,85,247,0.55)' : 'rgba(126,34,206,0.4)';
  ctx.lineWidth = 3;
  ctx.stroke();
  if (mem) {
    const n = 48;
    const cells = box.w / n;
    for (let z = 0; z < n; z += 1) {
      for (let x = 0; x < n; x += 1) {
        const v = mem.nodes[z * n + x] ?? 0;
        const t = Math.abs(v);
        ctx.fillStyle =
          v >= 0
            ? `rgba(${Math.round(56 + 120 * t)},${Math.round(189 - 60 * t)},${Math.round(248 - 40 * t)},${0.25 + 0.7 * t})`
            : `rgba(${Math.round(244 + 10 * t)},${Math.round(114 - 80 * t)},${Math.round(182 - 60 * t)},${0.25 + 0.7 * t})`;
        ctx.fillRect(box.x + x * cells, box.y + z * cells, cells + 0.7, cells + 0.7);
      }
    }
    label(
      ctx,
      `Membrane mode (${mem.modeM}, ${mem.modeN}) · f = ${mem.frequencyHz.toFixed(1)} Hz · Chladni-style eigenmode pattern`,
      box.x,
      box.y - 24,
      dark,
    );
    label(
      ctx,
      `f_mn = (c/2)√((m/a)²+(n/b)²) · nodal lines shown as light lines`,
      box.x,
      box.y + box.h + 32,
      dark,
      true,
    );
  }
  ctx.restore();
}

function drawOptics(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: WaveRenderState,
): void {
  const { diag, theme } = state;
  const dark = theme === 'dark';
  const optics = diag?.optics ?? null;
  const box = region(w, h, 1.55);
  ctx.save();
  rr(ctx, box.x - 16, box.y - 16, box.w + 32, box.h + 32, 24);
  ctx.fillStyle = dark ? 'rgba(15,23,42,0.68)' : 'rgba(255,255,255,0.68)';
  ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(244,114,182,0.55)' : 'rgba(219,39,119,0.4)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
  if (!optics) return;
  // world mapping: x in [minX, maxX], y in [-ySpan/2, +ySpan/2] centered
  const xs = optics.components.map((c) => c.xM);
  const minX = Math.min(-0.02, ...xs) - 0.05;
  const maxX = Math.max(0.55, ...xs) + 0.14;
  const ySpan = Math.max(
    0.45,
    Math.max(0.3, ...optics.components.map((c) => Math.abs(c.yM) + 0.15)) * 2,
  );
  const scale = Math.min(box.w / (maxX - minX), box.h / ySpan);
  const cx0 = box.x + (box.w - (maxX - minX) * scale) / 2;
  const cy0 = box.y + box.h / 2;
  const sx = (x: number): number => cx0 + (x - minX) * scale;
  const sy = (y: number): number => cy0 - y * scale;
  // bench rail
  ctx.save();
  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.35)' : 'rgba(71,85,105,0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(box.x + 10, cy0);
  ctx.lineTo(box.x + box.w - 10, cy0);
  ctx.stroke();
  // grid ticks
  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.22)' : 'rgba(71,85,105,0.14)';
  ctx.lineWidth = 1;
  for (let gx = Math.ceil(minX * 10) / 10; gx <= maxX; gx += 0.1) {
    ctx.beginPath();
    ctx.moveTo(sx(gx), box.y + 12);
    ctx.lineTo(sx(gx), box.y + box.h - 12);
    ctx.stroke();
  }
  ctx.restore();
  // components
  for (const comp of optics.components) {
    if (comp.id === 'object') continue;
    const x = sx(comp.xM);
    const y = sy(comp.yM);
    const enabled = comp.enabled !== false;
    ctx.save();
    ctx.globalAlpha = enabled ? 1 : 0.35;
    if (comp.kind === 'lens') {
      const f = comp.focalM ?? 0.1;
      const hh = Math.max(40, (comp.heightM ?? 0.08) * scale);
      const bulge = f > 0 ? 14 : -8;
      ctx.beginPath();
      ctx.moveTo(x, y - hh / 2);
      ctx.quadraticCurveTo(x + bulge, y, x, y + hh / 2);
      ctx.quadraticCurveTo(x - bulge, y, x, y - hh / 2);
      ctx.closePath();
      ctx.fillStyle = dark ? 'rgba(125,211,252,0.35)' : 'rgba(56,189,248,0.35)';
      ctx.fill();
      ctx.strokeStyle = dark ? '#bae6fd' : '#0369a1';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      label(
        ctx,
        `${comp.id} f=${f >= 0 ? '' : '−'}${Math.abs(f).toFixed(2)} m`,
        x - 34,
        y - hh / 2 - 12,
        dark,
      );
    } else if (comp.kind === 'mirror') {
      const ang = ((comp.angleDeg ?? 45) * Math.PI) / 180;
      const half = ((comp.heightM ?? 0.2) / 2) * scale;
      ctx.strokeStyle = dark ? '#e2e8f0' : '#334155';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x - Math.cos(ang) * half, y + Math.sin(ang) * half);
      ctx.lineTo(x + Math.cos(ang) * half, y - Math.sin(ang) * half);
      ctx.stroke();
      ctx.strokeStyle = dark ? 'rgba(148,163,184,0.8)' : 'rgba(100,116,139,0.7)';
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(
        x - Math.cos(ang) * half + Math.sin(ang) * 5,
        y + Math.sin(ang) * half + Math.cos(ang) * 5,
      );
      ctx.lineTo(
        x + Math.cos(ang) * half + Math.sin(ang) * 5,
        y - Math.sin(ang) * half + Math.cos(ang) * 5,
      );
      ctx.stroke();
      ctx.setLineDash([]);
      label(ctx, comp.id, x + 8, y - 12, dark);
    } else if (comp.kind === 'prism') {
      const hh = (comp.heightM ?? 0.12) * scale;
      const apex = ((comp.apexDeg ?? 60) * Math.PI) / 180;
      const halfBase = hh * Math.tan(apex / 2);
      const ang = ((comp.angleDeg ?? 0) * Math.PI) / 180;
      const verts: [number, number][] = [
        [0, -hh / 2],
        [-halfBase, hh / 2],
        [halfBase, hh / 2],
      ];
      ctx.beginPath();
      verts.forEach(([lx, ly], i) => {
        const wx = x + lx * Math.cos(ang) - ly * Math.sin(ang);
        const wy = y + lx * Math.sin(ang) + ly * Math.cos(ang);
        if (i === 0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      });
      ctx.closePath();
      ctx.fillStyle = dark ? 'rgba(165,243,252,0.25)' : 'rgba(14,165,233,0.18)';
      ctx.fill();
      ctx.strokeStyle = dark ? '#a5f3fc' : '#0e7490';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      label(
        ctx,
        `${comp.id} · ${comp.material ?? 'crown'} · apex ${comp.apexDeg ?? 60}°`,
        x - 48,
        y + hh / 2 + 18,
        dark,
      );
    } else if (comp.kind === 'slab') {
      const ww = (comp.widthM ?? 0.2) * scale;
      const hh = (comp.heightM ?? 0.1) * scale;
      ctx.fillStyle = dark ? 'rgba(165,243,252,0.22)' : 'rgba(14,165,233,0.16)';
      ctx.strokeStyle = dark ? '#a5f3fc' : '#0e7490';
      ctx.lineWidth = 2.5;
      rr(ctx, x - ww / 2, y - hh / 2, ww, hh, 8);
      ctx.fill();
      ctx.stroke();
      label(ctx, `${comp.id} · ${comp.material ?? 'crown'}`, x - ww / 2, y + hh / 2 + 18, dark);
    } else if (comp.kind === 'screen') {
      const hh = (comp.heightM ?? 0.16) * scale;
      ctx.fillStyle = dark ? '#e2e8f0' : '#f8fafc';
      ctx.strokeStyle = dark ? '#94a3b8' : '#475569';
      ctx.lineWidth = 2;
      rr(ctx, x - 4, y - hh / 2, 8, hh, 4);
      ctx.fill();
      ctx.stroke();
      const bins = optics.screenIrradiance.length;
      const maxI = Math.max(1e-9, ...optics.screenIrradiance);
      for (let b = 0; b < bins; b += 1) {
        const inten = optics.screenIrradiance[b] ?? 0;
        if (inten <= 0) continue;
        const fy = b / Math.max(1, bins - 1);
        ctx.fillStyle = dark
          ? `rgba(56,189,248,${0.25 + 0.75 * (inten / maxI)})`
          : `rgba(219,39,119,${0.25 + 0.75 * (inten / maxI)})`;
        ctx.fillRect(x - 3, y - hh / 2 + fy * hh - 2, 6, 4);
      }
      label(ctx, `${comp.id} screen`, x - 24, y + hh / 2 + 18, dark);
    } else if (comp.kind === 'shutter') {
      const hh = (comp.heightM ?? 0.2) * scale;
      ctx.fillStyle = enabled
        ? dark
          ? 'rgba(34,197,94,0.35)'
          : 'rgba(34,197,94,0.3)'
        : dark
          ? 'rgba(239,68,68,0.45)'
          : 'rgba(239,68,68,0.35)';
      ctx.strokeStyle = enabled ? '#22c55e' : '#ef4444';
      ctx.lineWidth = 2.5;
      rr(ctx, x - 5, y - hh / 2, 10, hh, 4);
      ctx.fill();
      ctx.stroke();
      label(ctx, `${comp.id} ${enabled ? 'open' : 'closed'}`, x - 28, y - hh / 2 - 12, dark);
    } else if (comp.kind === 'aperture') {
      const hh = (comp.heightM ?? 0.2) * scale;
      ctx.strokeStyle = dark ? '#cbd5e1' : '#334155';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, y - hh / 2);
      ctx.lineTo(x, y - 10);
      ctx.moveTo(x, y + 10);
      ctx.lineTo(x, y + hh / 2);
      ctx.stroke();
    } else if (comp.kind === 'laser' || comp.kind === 'source') {
      const ww = comp.kind === 'laser' ? 30 : 18;
      ctx.fillStyle = comp.kind === 'laser' ? '#ef4444' : '#fbbf24';
      rr(ctx, x - ww / 2, y - 9, ww, 18, 6);
      ctx.fill();
      const ang = ((comp.angleDeg ?? 0) * Math.PI) / 180;
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(ang) * ww * 0.5, y - Math.sin(ang) * ww * 0.5);
      ctx.lineTo(x + Math.cos(ang) * (ww * 0.5 + 12), y - Math.sin(ang) * (ww * 0.5 + 12));
      ctx.stroke();
      label(ctx, comp.id, x - 16, y - 16, dark);
    }
    ctx.restore();
  }
  // rays (additive glow)
  ctx.save();
  ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
  for (const seg of optics.segments) {
    const [r, g, b] = wavelengthToRgb(seg.wavelengthNm);
    ctx.strokeStyle = `rgba(${r},${g},${b},${Math.min(1, 0.25 + 0.55 * seg.intensity)})`;
    ctx.lineWidth = dark ? 5 : 2.4;
    ctx.globalAlpha = dark ? 0.32 : 0.22;
    ctx.beginPath();
    ctx.moveTo(sx(seg.x1), sy(seg.y1));
    ctx.lineTo(sx(seg.x2), sy(seg.y2));
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = dark ? 1.8 : 1.7;
    ctx.beginPath();
    ctx.moveTo(sx(seg.x1), sy(seg.y1));
    ctx.lineTo(sx(seg.x2), sy(seg.y2));
    ctx.stroke();
  }
  ctx.restore();
  // hits
  for (const hit of optics.hits) {
    const [r, g, b] = wavelengthToRgb(hit.wavelengthNm);
    ctx.fillStyle = `rgba(${r},${g},${b},0.9)`;
    ctx.beginPath();
    ctx.arc(sx(hit.x), sy(hit.y), 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // focal markers for lens
  for (const comp of optics.components) {
    if (comp.kind !== 'lens') continue;
    const f = comp.focalM ?? 0.1;
    if (Math.abs(f) > 0.025) {
      for (const dir of [-1, 1]) {
        const fx = sx(comp.xM + dir * Math.abs(f));
        const fy = sy(comp.yM);
        ctx.strokeStyle = 'rgba(250,204,21,0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(fx - 5, fy);
        ctx.lineTo(fx + 5, fy);
        ctx.moveTo(fx, fy - 5);
        ctx.lineTo(fx, fy + 5);
        ctx.stroke();
      }
    }
  }
  if (state.showProtractor) {
    ctx.save();
    ctx.strokeStyle = 'rgba(168,85,247,0.65)';
    ctx.lineWidth = 1.5;
    const ox = box.x + box.w * 0.16;
    const oy = box.y + box.h - 26;
    for (let deg = 0; deg <= 180; deg += 10) {
      const a = (deg * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(ox + Math.cos(a) * 46, oy - Math.sin(a) * 46);
      ctx.lineTo(
        ox + Math.cos(a) * (deg % 30 === 0 ? 56 : 51),
        oy - Math.sin(a) * (deg % 30 === 0 ? 56 : 51),
      );
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(ox, oy, 46, Math.PI, 0);
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  label(
    ctx,
    'Geometric rays: Snell · reflection · TIR · Cauchy dispersion · no aperture diffraction (wave tank owns it)',
    box.x,
    box.y - 24,
    dark,
  );
  if (optics.prunedCount > 0)
    label(ctx, `pruned rays: ${optics.prunedCount}`, box.x, box.y + box.h + 30, dark, true);
  ctx.restore();
}

function drawSound(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: WaveRenderState,
): void {
  const { diag, theme, doc, reducedMotion } = state;
  const dark = theme === 'dark';
  const snd = diag?.sound ?? null;
  const box = region(w, h, 1.7);
  ctx.save();
  rr(ctx, box.x - 16, box.y - 16, box.w + 32, box.h + 32, 24);
  ctx.fillStyle = dark ? 'rgba(15,23,42,0.68)' : 'rgba(255,255,255,0.68)';
  ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(244,114,182,0.55)' : 'rgba(219,39,119,0.4)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
  if (!snd) return;
  const topH = box.h * 0.45;
  // waveform
  const wx = box.x + 18;
  const wy = box.y + 26;
  const ww = box.w - 36;
  const wh = topH - 40;
  ctx.save();
  ctx.fillStyle = dark ? 'rgba(15,23,42,0.55)' : 'rgba(255,255,255,0.65)';
  rr(ctx, wx - 8, wy - 8, ww + 16, wh + 30, 12);
  ctx.fill();
  ctx.strokeStyle = dark ? 'rgba(244,114,182,0.35)' : 'rgba(219,39,119,0.25)';
  ctx.stroke();
  ctx.beginPath();
  const n = snd.waveformSamples.length;
  for (let i = 0; i < n; i += 1) {
    const x = wx + (i / (n - 1)) * ww;
    const y = wy + wh / 2 - (snd.waveformSamples[i] ?? 0) * wh * 0.42;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = dark ? '#f9a8d4' : '#be185d';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  label(
    ctx,
    `Waveform (${snd.waveform}) · ${snd.frequencyHz.toFixed(1)} Hz · observed ${snd.observedHz.toFixed(1)} Hz · v=${snd.soundSpeedMps.toFixed(1)} m/s`,
    wx,
    wy - 12,
    dark,
    true,
  );
  ctx.restore();
  if (snd.mode === 'doppler' || doc.wave?.sound?.mode === 'doppler') {
    // pass-by animation
    const dy = box.y + topH + 34;
    const dh = box.h - topH - 60;
    ctx.save();
    ctx.fillStyle = dark ? 'rgba(15,23,42,0.45)' : 'rgba(255,255,255,0.55)';
    rr(ctx, box.x + 10, dy, box.w - 20, dh, 12);
    ctx.fill();
    ctx.strokeStyle = dark ? 'rgba(148,163,184,0.4)' : 'rgba(71,85,105,0.25)';
    ctx.stroke();
    const ox = box.x + 18 + snd.observerX * (box.w - 36);
    const sxPos = box.x + 18 + snd.sourceX * (box.w - 36);
    ctx.strokeStyle = dark ? 'rgba(148,163,184,0.45)' : 'rgba(71,85,105,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(box.x + 18, dy + dh * 0.62);
    ctx.lineTo(box.x + box.w - 18, dy + dh * 0.62);
    ctx.stroke();
    for (const wf of snd.wavefronts) {
      const r = Math.max(4, wf.radius * (box.w - 36));
      ctx.strokeStyle = 'rgba(56,189,248,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(box.x + 18 + wf.x * (box.w - 36), dy + dh * 0.62, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    const pulse = reducedMotion ? 0 : Math.sin(snd.timeSec * 10) * 3;
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(sxPos, dy + dh * 0.62 - pulse, 12, 0, Math.PI * 2);
    ctx.fill();
    label(ctx, 'source', sxPos - 18, dy + dh * 0.62 - 22, dark);
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(ox, dy + dh * 0.62, 9, 0, Math.PI * 2);
    ctx.fill();
    label(ctx, 'observer', ox - 20, dy + dh * 0.62 - 18, dark);
    if (snd.shock)
      label(
        ctx,
        'Mach cone (source faster than sound) — audio capped',
        box.x + 24,
        dy + 24,
        dark,
        true,
      );
    ctx.restore();
  } else {
    // spectrum
    const sp = snd.spectrum;
    const sx0 = box.x + 18;
    const sy0 = box.y + topH + 26;
    const sw = box.w - 36;
    const sh = box.h - topH - 66;
    ctx.save();
    ctx.fillStyle = dark ? 'rgba(15,23,42,0.45)' : 'rgba(255,255,255,0.55)';
    rr(ctx, sx0 - 8, sy0 - 8, sw + 16, sh + 28, 12);
    ctx.fill();
    ctx.strokeStyle = dark ? 'rgba(148,163,184,0.4)' : 'rgba(71,85,105,0.25)';
    ctx.stroke();
    const maxS = Math.max(1e-9, ...sp);
    for (let b = 0; b < sp.length; b += 1) {
      const val = (sp[b] ?? 0) / maxS;
      const bh = Math.max(1, val * sh);
      ctx.fillStyle = dark ? '#38bdf8' : '#0284c7';
      ctx.fillRect(sx0 + (b / sp.length) * sw, sy0 + sh - bh, Math.max(2, sw / sp.length - 2), bh);
    }
    label(
      ctx,
      `Spectrum (32 bins) · beat ${snd.beatHz.toFixed(1)} Hz · tube resonance ${snd.resonanceLengthM.toFixed(4)} m (gain ${snd.resonanceGain.toFixed(2)})`,
      sx0,
      sy0 - 12,
      dark,
      true,
    );
    ctx.restore();
  }
  ctx.save();
  label(
    ctx,
    'Sound is a shifted oscillator/formula model after user gesture — no room acoustics, no autoplay (gain guard ≤ 0.15)',
    box.x,
    box.y - 24,
    dark,
  );
  ctx.restore();
}

export function drawWaveScene(
  canvas: HTMLCanvasElement,
  state: WaveRenderState,
  cssW: number,
  cssH: number,
  dpr: number,
): void {
  const pw = Math.max(1, Math.round(cssW * dpr));
  const ph = Math.max(1, Math.round(cssH * dpr));
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const dark = state.theme === 'dark';
  bg(ctx, cssW, cssH, dark);
  const mode = state.diag?.mode ?? state.doc.wave?.mode ?? 'ripple';
  if (mode === 'string') drawString(ctx, cssW, cssH, state);
  else if (mode === 'membrane') drawMembrane(ctx, cssW, cssH, state);
  else if (mode === 'optics') drawOptics(ctx, cssW, cssH, state);
  else if (mode === 'sound') drawSound(ctx, cssW, cssH, state);
  else drawTank(ctx, cssW, cssH, state);
  void state.screenshot;
  void WAVES_CONFIG;
}

export function waveRegion(
  w: number,
  h: number,
  aspect: number,
): { x: number; y: number; w: number; h: number } {
  return region(w, h, aspect);
}

export function opticsWorldMapping(
  w: number,
  h: number,
  comps: readonly { xM: number; yM: number }[],
): {
  sx: (x: number) => number;
  sy: (y: number) => number;
  invX: (px: number) => number;
  box: { x: number; y: number; w: number; h: number; ww: number };
} {
  const box = region(w, h, 1.55);
  const xs = comps.map((c) => c.xM);
  const minX = Math.min(-0.02, ...xs) - 0.05;
  const maxX = Math.max(0.55, ...xs) + 0.14;
  const ySpan = Math.max(0.45, Math.max(0.3, ...comps.map((c) => Math.abs(c.yM) + 0.15)) * 2);
  const scale = Math.min(box.w / (maxX - minX), box.h / ySpan);
  const cx0 = box.x + (box.w - (maxX - minX) * scale) / 2;
  const cy0 = box.y + box.h / 2;
  return {
    sx: (x) => cx0 + (x - minX) * scale,
    sy: (y) => cy0 - y * scale,
    invX: (px) => minX + (px - cx0) / scale,
    box: { x: box.x, y: box.y, w: box.w, h: box.h, ww: maxX - minX },
  };
}

export function sampleSurface(diag: WaveDiagnostics | null, x: number, y: number): number {
  const tank = diag?.tank;
  if (!tank) return 0;
  return sampleEtaAt(tank.eta, tank.gridSize, tank.sizeM, x, y);
}

export function waveLegendColor(mode: WaveColorMode, colorBlind: boolean, t: number): string {
  return colorMapCss(mapForWaveMode(mode, colorBlind), Math.max(0, Math.min(1, t)));
}
