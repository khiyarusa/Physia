import { A11Y_CONFIG } from '../config/a11y';

/** Wraps arbitrary user/scene text in Unicode first-strong isolate (FSI…PDI). */
export function isolate(text: string): string {
  return `${A11Y_CONFIG.bidi.isolateStart}${text}${A11Y_CONFIG.bidi.isolateEnd}`;
}

/** Wraps text in HTML <bdi> for reports/documents. */
export function bdiHtml(escaped: string): string {
  return `<bdi>${escaped}</bdi>`;
}

export function hasUnpairedIsolate(text: string): boolean {
  let depth = 0;
  for (const ch of text) {
    if (ch === A11Y_CONFIG.bidi.isolateStart) depth += 1;
    else if (ch === A11Y_CONFIG.bidi.isolateEnd) {
      depth -= 1;
      if (depth < 0) return true;
    }
  }
  return depth !== 0;
}
