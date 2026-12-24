import { SANDBOX_CONFIG } from '../config/sandbox';
import { canonicalJson } from '../sim/canonical';
import { cloneScene } from '../sim/history';
import type { SceneDocument } from '../sim/ir';

export interface GalleryItem {
  readonly id: string;
  readonly name: string;
  readonly updatedAt: string;
  readonly hash: string;
  readonly thumbnail: string;
  readonly doc: SceneDocument;
}

const STORAGE_KEY = SANDBOX_CONFIG.gallery.storageKey;
const THUMB_CACHE = new Map<string, string>();

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i) % 0xff;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function documentHash(doc: SceneDocument): string {
  return fnv1a(canonicalJson(doc));
}

function escapeXml(value: string): string {
  return value.replace(
    /[<>&"']/g,
    (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[ch] ?? ch,
  );
}

/**
 * Deterministic 512x320 local thumbnail rendered purely from the document
 * (no offscreen GPU needed; cached by document hash).
 */
export function thumbnailForDoc(doc: SceneDocument): string {
  const hash = documentHash(doc);
  const cached = THUMB_CACHE.get(hash);
  if (cached) return cached;
  const w = SANDBOX_CONFIG.gallery.thumbnailWidth;
  const h = SANDBOX_CONFIG.gallery.thumbnailHeight;
  const xmin = -8;
  const xmax = 8;
  const ymin = 0;
  const ymax = 8;
  const sx = (x: number) => ((x - xmin) / (xmax - xmin)) * w;
  const sy = (y: number) => h - ((y - ymin) / (ymax - ymin)) * h * 0.9 - 20;
  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
    `<rect width="${w}" height="${h}" fill="${SANDBOX_CONFIG.thumbnail.background}"/>`,
    `<rect x="0" y="${h - 24}" width="${w}" height="24" fill="${SANDBOX_CONFIG.thumbnail.floorColor}"/>`,
  ];
  for (const entity of doc.entities) {
    if (entity.visible === false) continue;
    const x = sx(entity.position[0]);
    const y = sy(entity.position[1]);
    const size = Math.max(...entity.appearance.size);
    const r = Math.max(4, (size / (xmax - xmin)) * w * 0.9);
    const color = entity.appearance.color || '#94A3B8';
    if (entity.appearance.shape === 'sphere') {
      parts.push(
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${escapeXml(color)}" opacity="0.9"/>`,
      );
    } else if (entity.appearance.shape === 'cone') {
      parts.push(
        `<polygon points="${x.toFixed(1)},${(y - r).toFixed(1)} ${(x + r).toFixed(1)},${(y + r).toFixed(1)} ${(x - r).toFixed(1)},${(y + r).toFixed(1)}" fill="${escapeXml(color)}" opacity="0.9"/>`,
      );
    } else {
      parts.push(
        `<rect x="${(x - r).toFixed(1)}" y="${(y - r).toFixed(1)}" width="${(2 * r).toFixed(1)}" height="${(2 * r).toFixed(1)}" rx="3" fill="${escapeXml(color)}" opacity="0.9"/>`,
      );
    }
  }
  for (const wire of doc.wires ?? []) {
    parts.push(
      `<line x1="20" y1="${h - 40}" x2="${w - 20}" y2="${h - 40}" stroke="#38BDF8" stroke-width="1.5" stroke-dasharray="4 4" opacity="0.6"/>`,
    );
    void wire;
  }
  parts.push('</svg>');
  const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(parts.join(''))}`;
  THUMB_CACHE.set(hash, dataUrl);
  if (THUMB_CACHE.size > 120) {
    const first = THUMB_CACHE.keys().next().value;
    if (typeof first === 'string') THUMB_CACHE.delete(first);
  }
  return dataUrl;
}

function readRaw(): GalleryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { schema?: number; items?: GalleryItem[] };
    if (parsed.schema !== 1 || !Array.isArray(parsed.items)) return [];
    return parsed.items.filter((item) => item && typeof item.id === 'string' && item.doc);
  } catch {
    return [];
  }
}

function writeRaw(items: readonly GalleryItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = [...items].slice(0, SANDBOX_CONFIG.gallery.maxItems);
    let json = JSON.stringify({ schema: 1, items: trimmed });
    while (json.length > SANDBOX_CONFIG.gallery.maxBytes && trimmed.length > 1) {
      trimmed.pop();
      json = JSON.stringify({ schema: 1, items: trimmed });
    }
    window.localStorage.setItem(STORAGE_KEY, json);
  } catch {
    // Quota/private mode: gallery degrades to session memory only.
  }
}

export function listGallery(): readonly GalleryItem[] {
  return readRaw().sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

export function saveToGallery(
  doc: SceneDocument,
  name?: string,
  nowIso = new Date().toISOString(),
): GalleryItem {
  const copy = cloneScene({ ...doc, name: name ?? doc.name });
  const hash = documentHash(copy);
  const existing = readRaw();
  let idNum = existing.length + 1;
  while (existing.some((entry) => entry.id === `g-${hash}-${idNum}`)) idNum += 1;
  const item: GalleryItem = {
    id: `g-${hash}-${idNum}`,
    name: copy.name,
    updatedAt: nowIso,
    hash,
    thumbnail: thumbnailForDoc(copy),
    doc: copy,
  };
  const items = [item, ...existing].slice(0, SANDBOX_CONFIG.gallery.maxItems);
  writeRaw(items);
  return item;
}

export function updateGalleryItem(
  id: string,
  patch: Partial<Pick<GalleryItem, 'name' | 'doc'>>,
  nowIso = new Date().toISOString(),
): readonly GalleryItem[] {
  const items = readRaw().map((item) => {
    if (item.id !== id) return item;
    const doc = patch.doc ? cloneScene(patch.doc) : item.doc;
    const name = patch.name ?? item.name;
    const hash = documentHash(doc);
    return {
      ...item,
      name,
      doc: { ...doc, name },
      updatedAt: nowIso,
      hash,
      thumbnail: thumbnailForDoc(doc),
    };
  });
  writeRaw(items);
  return items;
}

export function deleteGalleryItem(id: string): readonly GalleryItem[] {
  const items = readRaw().filter((item) => item.id !== id);
  writeRaw(items);
  return items;
}

export function duplicateGalleryItem(
  id: string,
  nowIso = new Date().toISOString(),
): readonly GalleryItem[] {
  const items = readRaw();
  const target = items.find((item) => item.id === id);
  if (!target) return items;
  const copy: GalleryItem = {
    ...target,
    id: `${target.id}-copy-${items.length + 1}`,
    name: `${target.name} copy`,
    updatedAt: nowIso,
    doc: { ...cloneScene(target.doc), name: `${target.name} copy` },
  };
  const next = [copy, ...items].slice(0, SANDBOX_CONFIG.gallery.maxItems);
  writeRaw(next);
  return next;
}

export function clearGallery(): void {
  writeRaw([]);
}
