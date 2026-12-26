import { DATA_CONFIG } from '../config/data';
import { bdiHtml } from '../i18n/bidi';
import {
  columnName,
  decimateMinMax,
  fitEquationText,
  fitVerdict,
  formatTickValue,
  niceTicks,
  type FitResult,
} from './analysis';
import type { SeriesData } from './recorder';

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildGraphSvg(
  seriesList: readonly SeriesData[],
  options: {
    readonly width?: number;
    readonly height?: number;
    readonly colorBlind?: boolean;
  } = {},
): string {
  const w = options.width ?? DATA_CONFIG.graph.defaultWidthPx;
  const h = options.height ?? DATA_CONFIG.graph.defaultHeightPx;
  const padL = 58;
  const padR = 16;
  const padT = 16;
  const padB = 36;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const allT: number[] = [];
  const allV: number[] = [];
  for (const s of seriesList) {
    const d = decimateMinMax(s.t, s.v, plotW);
    for (let i = 0; i < d.t.length; i += 1) {
      allT.push(d.t[i]!);
      allV.push(d.v[i]!);
    }
  }
  if (allT.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" role="img"><rect width="100%" height="100%" fill="white"/><text x="${w / 2}" y="${h / 2}" text-anchor="middle" fill="#475569">No data</text></svg>`;
  }
  const xMin = Math.min(...allT);
  const xMax = Math.max(...allT);
  const yMinRaw = Math.min(...allV);
  const yMaxRaw = Math.max(...allV);
  const ySpan = Math.max(1e-12, yMaxRaw - yMinRaw);
  const yMin = yMinRaw - ySpan * 0.05;
  const yMax = yMaxRaw + ySpan * 0.05;
  const xOf = (t: number) => padL + ((t - xMin) / Math.max(1e-12, xMax - xMin)) * plotW;
  const yOf = (v: number) => padT + plotH - ((v - yMin) / Math.max(1e-12, yMax - yMin)) * plotH;
  const xTicks = niceTicks(xMin, xMax);
  const yTicks = niceTicks(yMin, yMax);
  const unit0 = seriesList[0]?.unit ?? '';
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Measurement graph">`,
  );
  parts.push(`<rect width="${w}" height="${h}" fill="#ffffff"/>`);
  for (const t of xTicks) {
    const x = xOf(t);
    parts.push(
      `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + plotH}" stroke="#e2e8f0" stroke-width="1"/>`,
    );
    parts.push(
      `<text x="${x.toFixed(1)}" y="${h - 12}" font-size="10" text-anchor="middle" fill="#475569">${esc(t.toPrecision(4))}</text>`,
    );
  }
  for (const v of yTicks) {
    const y = yOf(v);
    parts.push(
      `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${padL + plotW}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-width="1"/>`,
    );
    parts.push(
      `<text x="${padL - 6}" y="${(y + 3).toFixed(1)}" font-size="10" text-anchor="end" fill="#475569">${esc(formatTickValue(v, unit0))}</text>`,
    );
  }
  seriesList.forEach((s, idx) => {
    const palette = options.colorBlind
      ? DATA_CONFIG.graph.colorBlindPalette
      : DATA_CONFIG.graph.palette;
    const color = palette[idx % palette.length]!;
    const dash = DATA_CONFIG.graph.dashPatterns[idx % DATA_CONFIG.graph.dashPatterns.length]!;
    const d = decimateMinMax(s.t, s.v, plotW);
    if (d.t.length === 0) return;
    let path = '';
    let penDown = false;
    for (let i = 0; i < d.t.length; i += 1) {
      const x = xOf(d.t[i]!);
      const y = yOf(d.v[i]!);
      path += `${penDown ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)} `;
      penDown = true;
    }
    parts.push(
      `<path d="${path.trim()}" fill="none" stroke="${color}" stroke-width="1.8" ${dash.length ? `stroke-dasharray="${dash.join(' ')}"` : ''}/>`,
    );
  });
  parts.push(
    `<line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT + plotH}" stroke="#0f172a" stroke-width="1.2"/>`,
  );
  parts.push(
    `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#0f172a" stroke-width="1.2"/>`,
  );
  parts.push('</svg>');
  return parts.join('');
}

export interface ReportInput {
  readonly title: string;
  readonly author: string;
  readonly dateIso: string;
  readonly locale: 'fa' | 'en';
  readonly sceneName: string;
  readonly sceneHash: string;
  readonly series: readonly SeriesData[];
  readonly fits: readonly { readonly seriesId: string; readonly fit: FitResult }[];
  readonly methodNote: string;
  readonly question?: string;
  readonly sceneSummary?: string;
  readonly modelLimitsNote?: string;
  readonly conclusion: string;
  readonly appVersion: string;
  readonly colorBlind?: boolean;
}

export function buildReportHtml(input: ReportInput): string {
  const fa = input.locale === 'fa';
  const dir = fa ? 'rtl' : 'ltr';
  const t = {
    title: fa ? 'گزارش اندازه‌گیری' : 'Measurement report',
    author: fa ? 'نویسنده' : 'Author',
    date: fa ? 'تاریخ' : 'Date',
    scene: fa ? 'صحنه' : 'Scene',
    hash: fa ? 'هش' : 'Hash',
    graph: fa ? 'نمودار' : 'Graph',
    table: fa ? 'جدول داده' : 'Data table',
    method: fa ? 'روش' : 'Method and sampling',
    fits: fa ? 'برازش‌ها' : 'Fits',
    limits: fa ? 'محدودیت مدل' : 'Model limits',
    conclusion: fa ? 'نتیجه‌گیری' : 'Conclusion',
    creator: fa ? 'سازنده' : 'Created by',
    fullCsv: fa ? 'دادهٔ کامل در فایل CSV صادرشده است.' : 'Full data is in the exported CSV file.',
    truncated: fa
      ? 'برای خوانایی فقط بخشی از سطرها و ۱۶ سری نخست نمایش داده شده است.'
      : 'Only preview rows and the first 16 series are shown for readability.',
    noFit: fa ? 'برازشی انجام نشده است.' : 'No fit was run.',
    timestamp: fa ? 'زمان شبیه‌سازی (ثانیه)' : 'Simulation time (s)',
    verdict: {
      veryGood: fa ? 'خیلی خوب جور است' : 'fits very well',
      roughly: fa ? 'تقریباً جور است' : 'fits roughly',
      poorly: fa ? 'ضعیف جور است — مدل دیگری را امتحان کن' : 'fits poorly — try another model',
    },
  };
  const shownSeries = input.series.slice(0, DATA_CONFIG.report.maxTableSeries);
  const truncated = input.series.length > shownSeries.length;
  const graphSvg = buildGraphSvg(shownSeries, {
    width: 680,
    height: 300,
    ...(input.colorBlind ? { colorBlind: true } : {}),
  });
  const tableRows: number[] = [];
  const first = shownSeries[0];
  if (first) {
    const n = first.t.length;
    const preview = DATA_CONFIG.report.maxRowsPreview;
    for (let i = 0; i < Math.min(preview, n); i += 1) tableRows.push(i);
    if (n > preview) {
      for (let i = Math.max(preview, n - preview); i < n; i += 1) tableRows.push(i);
    }
  }
  const fitsHtml =
    input.fits.length === 0
      ? `<p>${esc(t.noFit)}</p>`
      : input.fits
          .map(({ seriesId, fit }) => {
            if (!fit.ok)
              return `<p class="muted">${esc(seriesId)}: ${esc(fit.warnings.join(', '))}</p>`;
            const verdict = fitVerdict(fit.r2);
            const params = fit.params
              .map((p, i) => {
                const se = fit.paramStdErr[i];
                return `${p.toPrecision(5)}${se !== undefined && Number.isFinite(se) ? ` ± ${se.toPrecision(3)}` : ''}`;
              })
              .join(', ');
            const freq =
              fit.model === 'sine' && fit.params[2] !== undefined
                ? ` · f = ${(fit.params[2]! / (2 * Math.PI)).toPrecision(4)} Hz`
                : '';
            return `<div class="fit"><strong>${esc(seriesId)}</strong> — ${esc(fit.model)}: <code dir="ltr">${esc(fitEquationText(fit))}</code> · R² = ${fit.r2.toFixed(5)} · RMSE = ${fit.rmse.toPrecision(4)} · n = ${fit.n}${freq} · ${esc(t.verdict[verdict])}<br/><span class="muted">params: ${esc(params)}</span></div>`;
          })
          .join('');
  const html: string[] = [];
  html.push(
    `<!doctype html><html lang="${fa ? 'fa' : 'en'}" dir="${dir}"><head><meta charset="utf-8"/>`,
  );
  html.push(`<title>${esc(input.title)}</title>`);
  html.push(
    `<style>body{font-family:system-ui,Vazirmatn,Inter,sans-serif;margin:24px;color:#0f172a;line-height:${fa ? 1.9 : 1.5};}h1{margin:0 0 4px;font-size:22px}.meta{color:#475569;font-size:12px;margin-bottom:12px}.grid{display:grid;grid-template-columns:1fr;gap:12px}.card{border:1px solid #cbd5e1;border-radius:10px;padding:12px;break-inside:avoid}table{border-collapse:collapse;width:100%;font-size:11px}th,td{border-bottom:1px solid #e2e8f0;padding:3px 6px;text-align:start;font-variant-numeric:tabular-nums}.muted{color:#64748b;font-size:11px}.fit{margin-bottom:6px;font-size:12px}code{direction:ltr;unicode-bidi:embed}.footer{border-top:1px solid #cbd5e1;margin-top:16px;padding-top:8px;font-size:11px;color:#475569}@media print{body{margin:10mm}.no-print{display:none}}</style>`,
  );
  html.push('</head><body>');
  html.push(`<h1>${bdiHtml(esc(input.title || t.title))}</h1>`);
  html.push(
    `<div class="meta">${esc(t.author)}: ${bdiHtml(esc(input.author || '—'))} · ${esc(t.date)}: ${bdiHtml(esc(input.dateIso))} · ${esc(t.scene)}: ${bdiHtml(esc(input.sceneName))} · ${esc(t.hash)}: <code dir="ltr">${esc(input.sceneHash.slice(0, 16))}</code></div>`,
  );
  html.push('<div class="grid">');
  html.push(`<section class="card"><h2>${esc(t.graph)}</h2>${graphSvg}</section>`);
  html.push(`<section class="card"><h2>${esc(t.table)}</h2>`);
  if (shownSeries.length > 0) {
    html.push('<table><thead><tr>');
    html.push(`<th>${esc(t.timestamp)}</th>`);
    for (const s of shownSeries) html.push(`<th><code>${esc(columnName(s))}</code></th>`);
    html.push('</tr></thead><tbody>');
    for (const row of tableRows) {
      html.push('<tr>');
      html.push(`<td>${(shownSeries[0]!.t[row] ?? Number.NaN).toFixed(4)}</td>`);
      for (const s of shownSeries) {
        const v = s.v[row];
        html.push(`<td>${v !== undefined && Number.isFinite(v) ? v.toPrecision(5) : ''}</td>`);
      }
      html.push('</tr>');
    }
    html.push('</tbody></table>');
    html.push(
      `<p class="muted">${esc(DATA_CONFIG.docs.sampleRatesNote)} ${esc(t.fullCsv)}${truncated ? ` ${esc(t.truncated)}` : ''}</p>`,
    );
  } else {
    html.push(`<p class="muted">${esc(t.noFit)}</p>`);
  }
  html.push('</section>');
  html.push(`<section class="card"><h2>${esc(t.fits)}</h2>${fitsHtml}</section>`);
  html.push(
    `<section class="card"><h2>${esc(t.method)}</h2><p>${esc(input.methodNote)}</p></section>`,
  );
  html.push(
    `<section class="card"><h2>${esc(t.limits)}</h2><p>${esc(input.modelLimitsNote ?? DATA_CONFIG.docs.modelLimitsNote)}</p></section>`,
  );
  html.push(
    `<section class="card"><h2>${esc(t.conclusion)}</h2><p>${esc(input.conclusion)}</p></section>`,
  );
  html.push('</div>');
  html.push(
    `<footer class="footer">${esc(t.creator)}: Amin · Telegram: @mozrd · Rubika: @angosht0 · Physia ${esc(input.appVersion)}</footer>`,
  );
  html.push('</body></html>');
  return html.join('');
}
