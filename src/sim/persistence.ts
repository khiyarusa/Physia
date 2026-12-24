import { SIM_CONFIG } from '../config/sim';
import { canonicalJson } from './canonical';
import { migrateAndReport } from './migrations';
import { validateSceneDocument } from './validation';
import type { SceneDocument, ValidationIssue } from './ir';

export interface ImportResult {
  readonly ok: boolean;
  readonly doc: SceneDocument | null;
  readonly errors: readonly ValidationIssue[];
  readonly warnings: readonly ValidationIssue[];
  readonly migrated: boolean;
  readonly newerVersion: boolean;
  readonly inertEntityIds: readonly string[];
}

export function exportSceneJson(doc: SceneDocument): string {
  return canonicalJson(doc);
}

export function exportAutosaveJson(doc: SceneDocument): string {
  return canonicalJson(doc, { compact: true });
}

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function importSceneJson(text: string): ImportResult {
  if (byteLength(text) > SIM_CONFIG.importGuards.maxBytes) {
    return {
      ok: false,
      doc: null,
      errors: [{ path: '', code: 'too-large', messageKey: 'sim.error.fileTooLarge' }],
      warnings: [],
      migrated: false,
      newerVersion: false,
      inertEntityIds: [],
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return {
      ok: false,
      doc: null,
      errors: [{ path: '', code: 'corrupt-json', messageKey: 'sim.error.corruptFile' }],
      warnings: [],
      migrated: false,
      newerVersion: false,
      inertEntityIds: [],
    };
  }
  const migration = migrateAndReport(parsed);
  let candidate = migration.doc;
  const warnings: ValidationIssue[] = [];
  if (
    typeof candidate === 'object' &&
    candidate !== null &&
    'schemaVersion' in candidate &&
    typeof (candidate as { schemaVersion?: unknown }).schemaVersion === 'number' &&
    ((candidate as { schemaVersion: number }).schemaVersion ?? 0) > 2
  ) {
    warnings.push({
      path: 'schemaVersion',
      code: 'newer-version',
      messageKey: 'sim.warning.newerVersion',
    });
    candidate = { ...(candidate as Record<string, unknown>), schemaVersion: 2 };
  }
  if (
    typeof candidate === 'object' &&
    candidate !== null &&
    Array.isArray((candidate as { entities?: unknown }).entities) &&
    ((candidate as { entities: unknown[] }).entities.length ?? 0) >
      SIM_CONFIG.importGuards.maxEntities
  ) {
    return {
      ok: false,
      doc: null,
      errors: [
        { path: 'entities', code: 'too-many-entities', messageKey: 'sim.error.tooManyEntities' },
      ],
      warnings,
      migrated: migration.migrated,
      newerVersion: migration.newerVersion,
      inertEntityIds: [],
    };
  }
  const validation = validateSceneDocument(candidate);
  if (!validation.valid || !validation.doc) {
    return {
      ok: false,
      doc: null,
      errors: validation.errors,
      warnings: [...warnings, ...validation.warnings],
      migrated: migration.migrated,
      newerVersion: migration.newerVersion,
      inertEntityIds: validation.inertEntityIds,
    };
  }
  return {
    ok: true,
    doc: validation.doc,
    errors: [],
    warnings: [...warnings, ...validation.warnings],
    migrated: migration.migrated,
    newerVersion: migration.newerVersion,
    inertEntityIds: validation.inertEntityIds,
  };
}

export interface AutosaveAdapter {
  read(key: string): string | null;
  write(key: string, value: string): void;
  remove(key: string): void;
}

const AUTOSAVE_KEYS = ['autosave.1', 'autosave.2', 'autosave.3'] as const;

export interface AutosaveLoadResult {
  readonly doc: SceneDocument;
  readonly recoveredFrom: string;
  readonly warnings: readonly ValidationIssue[];
}

export class AutosaveStore {
  constructor(private readonly adapter: AutosaveAdapter) {}

  save(doc: SceneDocument): void {
    const payload = exportAutosaveJson(doc);
    const current1 = this.adapter.read(AUTOSAVE_KEYS[0]);
    const current2 = this.adapter.read(AUTOSAVE_KEYS[1]);
    if (current1 !== null) {
      this.adapter.write(AUTOSAVE_KEYS[1], current1);
    }
    if (current2 !== null) {
      this.adapter.write(AUTOSAVE_KEYS[2], current2);
    }
    this.adapter.write(AUTOSAVE_KEYS[0], payload);
  }

  load(): AutosaveLoadResult | null {
    for (const key of AUTOSAVE_KEYS) {
      const raw = this.adapter.read(key);
      if (raw === null) {
        continue;
      }
      const imported = importSceneJson(raw);
      if (imported.ok && imported.doc) {
        return { doc: imported.doc, recoveredFrom: key, warnings: imported.warnings };
      }
    }
    return null;
  }

  clear(): void {
    for (const key of AUTOSAVE_KEYS) {
      this.adapter.remove(key);
    }
  }
}
