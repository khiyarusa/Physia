import { useCallback, useEffect, useState } from 'react';

export const LAB_PANELS_SCHEMA_VERSION = 1;
export const LAB_PANELS_STORAGE_KEY = 'physia:lab-panels:v1';
const UPDATE_EVENT = 'physia:lab-panel-update';
const MAX_PANEL_KEY_LENGTH = 80;

type PanelMap = Record<string, boolean>;

export interface ParsedPanels {
  readonly panels: PanelMap;
  readonly corrupt: boolean;
}

function panelKey(lab: string, panel: string): string {
  return `${lab}:${panel}`;
}

export function parseLabPanelsJson(raw: string | null): ParsedPanels {
  if (raw === null || raw.trim().length === 0) return { panels: {}, corrupt: false };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { panels: {}, corrupt: true };
  }
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    (parsed as { schema?: unknown }).schema !== LAB_PANELS_SCHEMA_VERSION
  ) {
    return { panels: {}, corrupt: true };
  }
  const map = (parsed as { panels?: unknown }).panels;
  if (typeof map !== 'object' || map === null || Array.isArray(map)) {
    return { panels: {}, corrupt: true };
  }
  const panels: PanelMap = {};
  for (const [key, value] of Object.entries(map)) {
    if (typeof value === 'boolean' && key.length <= MAX_PANEL_KEY_LENGTH && key.includes(':')) {
      panels[key] = value;
    }
  }
  return { panels, corrupt: false };
}

function readPanels(): PanelMap {
  try {
    if (typeof localStorage === 'undefined') return {};
    return parseLabPanelsJson(localStorage.getItem(LAB_PANELS_STORAGE_KEY)).panels;
  } catch {
    return {};
  }
}

function writePanels(panels: PanelMap): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      LAB_PANELS_STORAGE_KEY,
      JSON.stringify({ schema: LAB_PANELS_SCHEMA_VERSION, panels }),
    );
  } catch {
    // storage unavailable — panel state stays in-memory
  }
}

/** Remembers per-lab floating panel state (collapsed edge tabs by default). */
export function useLabPanelState(
  lab: string,
  panel: string,
  defaultOpen = false,
): readonly [boolean, (next: boolean) => void] {
  const key = panelKey(lab, panel);
  const [open, setOpen] = useState<boolean>(() => readPanels()[key] ?? defaultOpen);

  useEffect(() => {
    setOpen(readPanels()[key] ?? defaultOpen);
    const onUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ key: string; open: boolean }>).detail;
      if (detail && detail.key === key) setOpen(detail.open);
    };
    window.addEventListener(UPDATE_EVENT, onUpdate);
    return () => window.removeEventListener(UPDATE_EVENT, onUpdate);
  }, [key, defaultOpen]);

  const update = useCallback(
    (next: boolean) => {
      setOpen(next);
      const panels = readPanels();
      panels[key] = next;
      writePanels(panels);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(UPDATE_EVENT, { detail: { key, open: next } }));
      }
    },
    [key],
  );

  return [open, update] as const;
}
