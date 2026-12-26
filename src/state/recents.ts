import { APP_ROUTES, type AppRoute } from '../config/app';
import { LAB_IDS, type LabId } from '../config/disclosure';

export const RECENTS_SCHEMA_VERSION = 1;
export const RECENTS_STORAGE_KEY = 'physia:recents:v1';
export const RECENTS_CAP = 5;

export interface RecentEntry {
  readonly route: AppRoute;
  readonly lab?: LabId;
  readonly at: number;
}

export interface ParsedRecents {
  readonly entries: readonly RecentEntry[];
  readonly corrupt: boolean;
}

const ROUTES: readonly string[] = APP_ROUTES;
const LABS: readonly string[] = LAB_IDS;

function isLab(value: unknown): value is LabId {
  return typeof value === 'string' && LABS.includes(value);
}

function signature(entry: RecentEntry): string {
  return `${entry.route}:${entry.lab ?? ''}`;
}

export function parseRecentsJson(raw: string | null): ParsedRecents {
  if (raw === null || raw.trim().length === 0) {
    return { entries: [], corrupt: false };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { entries: [], corrupt: true };
  }
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    (parsed as { schema?: unknown }).schema !== RECENTS_SCHEMA_VERSION
  ) {
    return { entries: [], corrupt: true };
  }
  const list = (parsed as { entries?: unknown }).entries;
  if (!Array.isArray(list)) return { entries: [], corrupt: true };
  const entries: RecentEntry[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    if (typeof item !== 'object' || item === null) continue;
    const record = item as Record<string, unknown>;
    const route = record.route;
    if (typeof route !== 'string' || !ROUTES.includes(route)) continue;
    const lab = isLab(record.lab) ? record.lab : undefined;
    const at = typeof record.at === 'number' && Number.isFinite(record.at) ? record.at : 0;
    const entry: RecentEntry = lab
      ? { route: route as AppRoute, lab, at }
      : { route: route as AppRoute, at };
    const key = signature(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push(entry);
    if (entries.length >= RECENTS_CAP) break;
  }
  return { entries, corrupt: false };
}

export function pushRecent(
  entries: readonly RecentEntry[],
  entry: RecentEntry,
): readonly RecentEntry[] {
  const key = signature(entry);
  return [entry, ...entries.filter((item) => signature(item) !== key)].slice(0, RECENTS_CAP);
}

export function loadRecents(): readonly RecentEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    return parseRecentsJson(localStorage.getItem(RECENTS_STORAGE_KEY)).entries;
  } catch {
    return [];
  }
}

export function saveRecents(entries: readonly RecentEntry[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      RECENTS_STORAGE_KEY,
      JSON.stringify({ schema: RECENTS_SCHEMA_VERSION, entries }),
    );
  } catch {
    // storage unavailable — recents stay in-memory for the session
  }
}

export function recordRecent(
  entry: Omit<RecentEntry, 'at'>,
  now = Date.now(),
): readonly RecentEntry[] {
  const entries = pushRecent(loadRecents(), { ...entry, at: now });
  saveRecents(entries);
  return entries;
}

export function recentHref(entry: RecentEntry): string {
  if (entry.route === 'home') return '#/';
  if (entry.route === 'build') return '#/build';
  if (entry.route === 'learn') return '#/learn';
  const params = new URLSearchParams();
  if (entry.lab && entry.lab !== 'mechanics' && entry.lab !== 'sandbox') {
    params.set('lab', entry.lab);
  }
  const query = params.toString();
  return `${query ? `?${query}` : ''}#/play`;
}

export function recentLabelKey(entry: RecentEntry): string {
  if (entry.route === 'learn') return 'nav.learn';
  if (entry.route === 'build') return 'lab.sandbox';
  const lab = entry.lab ?? 'mechanics';
  return `lab.${lab === 'sandbox' ? 'sandbox' : lab}`;
}
