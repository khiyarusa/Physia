import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CREATOR_HANDLES } from '../../src/config/app';
import { GLOSSARY } from '../../src/content/glossary';
import { en } from '../../src/i18n/en';
import { fa } from '../../src/i18n/fa';

describe('stage 28 accessibility, ledger and copy guardrails', () => {
  it('bug ledger has zero open Critical/Major and honest stage-28 audit', () => {
    const ledger = fs.readFileSync(path.resolve('docs/qa/v2-bug-ledger.md'), 'utf8');
    const lines = ledger
      .split('\n')
      .filter((line) => /^\| V2-20-\d{3} \| (Critical|Major) \|/.test(line));
    expect(lines.length).toBeGreaterThanOrEqual(5);
    for (const line of lines) {
      expect(line, line).not.toMatch(/\| Open\b/i);
    }
    expect(ledger).toContain('open Critical **0**');
    expect(ledger).toContain('open Major **0**');
  });

  it('creator corner credits Amin, @mozrd and @angosht0 in config and en/fa copy', () => {
    expect(CREATOR_HANDLES.telegram).toBe('@mozrd');
    expect(CREATOR_HANDLES.rubika).toBe('@angosht0');
    expect(en['creator.name']).toBe('Amin');
    expect(fa['creator.name']).toMatch(/[\u0600-\u06FF]/);
    for (const dict of [en, fa] as const) {
      expect(dict['creator.telegram'].length).toBeGreaterThan(2);
      expect(dict['creator.rubika'].length).toBeGreaterThan(2);
    }
  });

  it('glossary has complete bilingual entries and fa/en keys keep parity', () => {
    expect(GLOSSARY.length).toBeGreaterThanOrEqual(22);
    for (const entry of GLOSSARY) {
      expect(entry.termEn.length).toBeGreaterThan(1);
      expect(entry.termFa).toMatch(/[\u0600-\u06FF]/);
      expect(entry.descEn.length).toBeGreaterThan(10);
      expect(entry.descFa.length).toBeGreaterThan(10);
      expect(entry.descEn).not.toBe(entry.descFa);
    }
    expect(Object.keys(en).sort()).toEqual(Object.keys(fa).sort());
  });

  it('ships the honest accessibility checklist with automated vs owner-manual split', () => {
    const checklist = fs.readFileSync(
      path.resolve('docs/qa/stage-28-accessibility-checklist.md'),
      'utf8',
    );
    expect(checklist).toContain('Automated');
    expect(checklist).toContain('Owner / manual');
    expect(checklist).toContain('NVDA');
    expect(checklist).toContain('VoiceOver');
  });
});
