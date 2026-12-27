import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_VERSION } from '../../src/config/app';

const read = (file: string) => fs.readFileSync(path.resolve(file), 'utf8');

describe('stage 19/29 release truth and materials', () => {
  it('keeps one 2.0.0 version across app config, package, Tauri, Cargo and changelog', () => {
    expect(APP_VERSION).toBe('2.0.0');
    expect(JSON.parse(read('package.json')).version).toBe('2.0.0');
    expect(JSON.parse(read('src-tauri/tauri.conf.json')).version).toBe('2.0.0');
    expect(read('src-tauri/Cargo.toml')).toMatch(/^version = "2\.0\.0"$/m);
    expect(read('src-tauri/Cargo.lock')).toMatch(/name = "physia"\nversion = "2\.0\.0"/);
    expect(read('crates/physia-core/Cargo.toml')).toMatch(/^version = "2\.0\.0"$/m);
    expect(read('CHANGELOG.md')).toMatch(/^## 2\.0\.0 /m);
    expect(read('README.md')).toContain('2.0.0');
    expect(read('README.fa.md')).toContain('۲٫۰٫۰');
  });

  it('ships bilingual 2.0.0 release notes, runbook and release workflow gates', () => {
    const notes = read('docs/release-notes/2.0.0.md');
    const changelog = read('CHANGELOG.md');
    for (const text of [notes, changelog]) {
      expect(text).toContain('Amin');
      expect(text).toContain('@mozrd');
      expect(text).toContain('@angosht0');
      expect(text).toMatch(/unsigned|بدون امضا/i);
      expect(text).toContain('SHA256SUMS');
      expect(text).toMatch(/2\.0\.0|۲٫۰٫۰/);
      expect(text).toContain('82');
    }
    expect(notes).toContain('Physia-2.0.0-windows-x64.msi');
    expect(notes).toMatch(/Known issues|مشکلات شناخته/);
    expect(notes).toMatch(/auto-update|به‌روزرسانی خودکار/i);
    const runbook = read('docs/release/2.0.0-runbook.md');
    expect(runbook).toContain('SHA256SUMS');
    expect(runbook).toMatch(/unrun/i);
    expect(runbook).toContain('Rollback');
    const workflow = read('.github/workflows/release.yml');
    expect(workflow).toContain('macos-15');
    expect(workflow).toContain('macos-arm64.dmg');
  });

  it('ships bilingual release notes with unsigned warning, honest gaps and creator corner', () => {
    const notes = read('docs/release-notes/1.0.0.md');
    const changelog = read('CHANGELOG.md');
    for (const text of [notes, changelog]) {
      expect(text).toContain('Amin');
      expect(text).toContain('@mozrd');
      expect(text).toContain('@angosht0');
      expect(text).toMatch(/unsigned|بدون امضا/i);
      expect(text).toContain('SHA256SUMS');
      expect(text).toMatch(/1\.0\.0|۱٫۰٫۰/);
    }
    // v1.0.0 release notes are a historical snapshot; later stages grew the live manifest.
    expect(notes).toContain('85');
    expect(notes).toContain('27');
    expect(notes).toMatch(/Known issues|مشکلات شناخته/);
    expect(notes).toContain('@mozrd');
    expect(notes).toContain('@angosht0');
    expect(notes).toMatch(/auto-update|به‌روزرسانی خودکار/i);
    expect(notes).toMatch(/MSI/);
    expect(notes).toContain('Physia-1.0.0-windows-x64.msi');
  });

  it('documents release runbook, updater limits, third-party licenses and release workflow gates', () => {
    const workflow = read('.github/workflows/release.yml');
    expect(workflow).toContain('tags:');
    expect(workflow).toContain("'v*'");
    expect(workflow).toContain('pnpm check:version');
    expect(workflow).toContain('pnpm check:content');
    expect(workflow).toContain('sha256sum');
    expect(workflow).toContain('SHA256SUMS');
    expect(workflow).toContain('--draft');
    expect(workflow).toContain('nsis,msi');
    expect(workflow).toContain('windows-x64.msi');
    expect(workflow).toMatch(/attempt/);
    expect(read('scripts/check-version.mjs')).toMatch(/\\r\\n/);
    expect(workflow).toContain('contents: write');
    expect(workflow).not.toMatch(/SIGNING_(KEY|PASSWORD)\s*[:=]\s*\S/);

    const runbook = read('docs/release/1.0.0-runbook.md');
    expect(runbook).toContain('unsigned documented');
    expect(runbook).toContain('Rollback');
    expect(runbook).toMatch(/unrun/i);
    expect(runbook).toContain('Get-FileHash');
    expect(runbook).toContain('sha256sum -c SHA256SUMS');

    const updater = read('docs/release/updater.md');
    expect(updater).toMatch(/not shipped in 2\.0\.0/i);
    expect(updater).toMatch(/manual download/i);
    expect(updater).toMatch(/signature/i);
    expect(updater).toMatch(/kill-switch|killSwitch/i);

    const notices = read('THIRD_PARTY_NOTICES.md');
    for (const component of [
      'React',
      'Three.js',
      'Rapier',
      'Vazirmatn',
      'Inter',
      'SIL Open Font License',
    ]) {
      expect(notices).toContain(component);
    }
    expect(read('docs/qa/defects.md')).toContain('Open Critical: **0**');
  });
});
