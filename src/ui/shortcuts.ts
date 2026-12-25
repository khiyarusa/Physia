import { COMMAND_PALETTE_SHORTCUT } from '../config/app';
import type { TranslationKey } from '../i18n/en';

export interface ShortcutDef {
  readonly id: string;
  readonly keys: readonly string[];
  readonly ctrl?: boolean;
  readonly meta?: boolean;
  readonly shift?: boolean;
  readonly alt?: boolean;
  readonly labelKey: TranslationKey;
  readonly group: 'general' | 'playback' | 'tools' | 'view';
  readonly scope: 'global' | 'lab';
}

/** Single source for palette, help dialog, tooltips and tests. */
export const SHORTCUTS: readonly ShortcutDef[] = [
  {
    id: 'palette',
    keys: [COMMAND_PALETTE_SHORTCUT],
    ctrl: true,
    meta: true,
    labelKey: 'shortcut.palette',
    group: 'general',
    scope: 'global',
  },
  {
    id: 'help',
    keys: ['?', 'F1'],
    labelKey: 'shortcut.help',
    group: 'general',
    scope: 'global',
  },
  {
    id: 'mode',
    keys: ['m'],
    labelKey: 'shortcut.mode',
    group: 'general',
    scope: 'global',
  },
  {
    id: 'playPause',
    keys: [' '],
    labelKey: 'shortcut.playPause',
    group: 'playback',
    scope: 'lab',
  },
  { id: 'step', keys: ['.'], labelKey: 'shortcut.step', group: 'playback', scope: 'lab' },
  { id: 'rewind', keys: ['['], labelKey: 'shortcut.rewind', group: 'playback', scope: 'lab' },
  { id: 'faster', keys: [']'], labelKey: 'shortcut.faster', group: 'playback', scope: 'lab' },
  { id: 'reset', keys: ['r'], labelKey: 'shortcut.reset', group: 'playback', scope: 'lab' },
  {
    id: 'undo',
    keys: ['z'],
    ctrl: true,
    meta: true,
    labelKey: 'shortcut.undo',
    group: 'tools',
    scope: 'lab',
  },
  {
    id: 'redo',
    keys: ['y'],
    ctrl: true,
    meta: true,
    labelKey: 'shortcut.redo',
    group: 'tools',
    scope: 'lab',
  },
  { id: 'flag', keys: ['f'], labelKey: 'shortcut.flag', group: 'tools', scope: 'lab' },
  { id: 'data', keys: ['g'], labelKey: 'shortcut.data', group: 'view', scope: 'lab' },
  {
    id: 'escape',
    keys: ['Escape'],
    labelKey: 'shortcut.escape',
    group: 'general',
    scope: 'global',
  },
];

export function shortcutById(id: string): ShortcutDef | null {
  return SHORTCUTS.find((entry) => entry.id === id) ?? null;
}

export function formatShortcut(entry: ShortcutDef, platform: 'mac' | 'other' = 'other'): string {
  const parts: string[] = [];
  if (entry.ctrl || entry.meta) {
    parts.push(platform === 'mac' ? '⌘' : 'Ctrl');
  }
  if (entry.shift) parts.push(platform === 'mac' ? '⇧' : 'Shift');
  if (entry.alt) parts.push(platform === 'mac' ? '⌥' : 'Alt');
  for (const key of entry.keys) {
    parts.push(key === ' ' ? 'Space' : key.length === 1 ? key.toUpperCase() : key);
  }
  return platform === 'mac' && entry.meta && entry.ctrl ? parts.join('') : parts.join('+');
}

export function shortcutForId(id: string): string {
  const entry = shortcutById(id);
  return entry ? formatShortcut(entry) : '';
}

export function detectPlatform(): 'mac' | 'other' {
  if (typeof navigator === 'undefined') return 'other';
  const platform = (navigator as Navigator & { userAgentData?: { platform?: string } })
    .userAgentData?.platform;
  const text = `${platform ?? ''} ${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`;
  return /mac|iphone|ipad/i.test(text) ? 'mac' : 'other';
}
