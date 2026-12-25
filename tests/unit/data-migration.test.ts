import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { migrateAndReport, migrateSceneDocument } from '../../src/sim/migrations';
import { importSceneJson, exportSceneJson } from '../../src/sim/persistence';
import { validateSceneDocument } from '../../src/sim/validation';
import type { SceneDocument } from '../../src/sim/ir';

describe('stage 12 v2 → v3 migration fixture and data fields', () => {
  it('migrates the v2 fixture file to v3 idempotently, preserving legacy probes and adding data defaults', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.resolve('tests/fixtures/scene-v2-legacy-probe.physia.json'), 'utf8'),
    ) as SceneDocument;
    expect(raw.schemaVersion).toBe(2);
    expect(validateSceneDocument(raw).valid).toBe(true);
    const migrated = migrateSceneDocument(raw) as SceneDocument;
    expect(migrated.schemaVersion).toBe(3);
    expect(migrated.dataGraph).toEqual({ dock: 'floating', collapsed: false, xMode: 'time' });
    expect(migrated.dataRecordings).toEqual([]);
    expect(migrated.probes).toHaveLength(1);
    expect(migrated.probes[0]?.id).toBe('legacy-1');
    expect(validateSceneDocument(migrated).valid).toBe(true);
    expect(migrateSceneDocument(migrated)).toEqual(migrated);
    expect(migrateAndReport(raw).migrated).toBe(true);
    expect(migrateAndReport(migrated).migrated).toBe(false);
  });

  it('accepts data-bus probes, graph layout and embedded recording refs in v3 and round-trips canonical JSON', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.resolve('tests/fixtures/scene-v2-legacy-probe.physia.json'), 'utf8'),
    ) as SceneDocument;
    const v3 = migrateSceneDocument(raw) as SceneDocument;
    const withData: SceneDocument = {
      ...v3,
      probes: [
        {
          id: 'probe-y',
          entityId: 'legacy-ball',
          quantities: ['body.y'],
          targetId: 'legacy-ball',
          quantity: 'body.y',
          label: 'Height',
          colorToken: '#38bdf8',
          uncertainty: 0.01,
        },
      ],
      dataGraph: {
        dock: 'side',
        collapsed: false,
        xMode: 'xy',
        xSeriesId: 'probe-x',
        ySeriesId: 'probe-y',
        logY: true,
      },
      dataRecordings: [
        {
          id: 'rec-1',
          sessionId: 'session-1',
          sceneHash: 'abc123',
          samplePeriodSec: 1 / 60,
          seriesCount: 1,
          checksum: 'ff00',
          embedded: {
            series: [
              {
                probeId: 'probe-y',
                label: 'Height',
                quantity: 'body.y',
                targetId: 'legacy-ball',
                unit: 'm',
                dimension: [1, 0, 0, 0, 0],
                t: [0, 0.016667],
                v: [1, 0.9986],
              },
            ],
          },
        },
      ],
    };
    const validation = validateSceneDocument(withData);
    expect(validation.valid).toBe(true);
    const json = exportSceneJson(withData);
    const imported = importSceneJson(json);
    expect(imported.ok).toBe(true);
    expect(imported.doc?.schemaVersion).toBe(3);
    expect(imported.doc?.probes[0]?.quantity).toBe('body.y');
    expect(imported.doc?.dataGraph?.dock).toBe('side');
    expect(imported.doc?.dataRecordings?.[0]?.embedded?.series[0]?.v).toEqual([1, 0.9986]);
    expect(exportSceneJson(imported.doc!)).toBe(json);
  });
});
