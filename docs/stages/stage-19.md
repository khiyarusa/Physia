# Stage 19 — Release 1.0 (installers, signing, updater, launch evidence)

> Base docs: `docs/23-ci-release.md`, `docs/24-security-privacy.md`,
> `docs/22-testing-qa.md`, `docs/07-performance.md`; normative companion
> `docs/deep/10-release-security-content.md`.
> `AGENTS.md` rules apply: High thinking, small steps, this stage only;
> done = pushed commit + green CI + `PROGRESS.md` evidence. Heavy builds
> run on GitHub Actions, never required on the user's weak server.
> Signing secrets are owner items: documented and requested, never
> faked, never committed, never worked around silently.

## 1. Goal

Ship Physia 1.0.0 as a real, installable, updatable product on Windows,
macOS, and Linux (plus the web build), with honest release notes in
Persian and English, verifiable checksums, a safe signed-manifest
auto-update path, and launch evidence a skeptic can audit: clean-machine
installs, first-run beginner success on the shipped binaries, and every
gate from stages 16–18 green on the exact tagged commit. If signing
credentials are unavailable, 1.0 ships unsigned only with the warning
documented honestly in-app, in README, and in release notes — never
pretending to be signed.

## 2. Scope

- Release workflow on GitHub Actions: Tauri bundles — Windows NSIS +
  MSI, macOS DMG (universal or per-arch, decided in §5.2), Linux
  AppImage + deb (+ rpm only if the pipeline already supports it
  cleanly) — plus web build artifact.
- Versioning: single source of truth for version, tag `v1.0.0`,
  changelog/release notes fa/en, README screenshots from shipped build.
- Code signing + notarization where credentials exist; documented
  owner-item path where they do not (§5.4).
- Auto-update: signed update manifests, staged rollout switch,
  rollback/kill-switch design, in-app update UX fa/en (§5.5).
- Checksums (SHA-256) + provenance: artifact list, build commit,
  workflow run, dependency lockfile snapshot, SBOM if tooling allows.
- Clean-machine QA: fresh Windows/macOS/Linux installs, upgrade from
  last pre-release, uninstall cleanliness, offline first run.
- Final gates re-run on the release candidate: stages 16 (a11y/i18n),
  17 (defects/fuzz/migration), 18 (content manifest) evidence refreshed.

## 3. Non-goals

- No new features/content in the release stage; a feature discovered
  missing is a 1.1 item unless it is a release-blocking defect (§5.1).
- No store submissions (Microsoft Store/Mac App Store/Flathub) in 1.0
  unless the owner explicitly adds them; direct download + GitHub
  Releases is the channel. Packaging must not preclude stores later.
- No accounts, telemetry, crash auto-upload, or analytics added for
  launch; privacy posture from `docs/24-security-privacy.md` ships as-is.
- No silent auto-update: user consent + visible progress + defer option.
- No support promises beyond documented channels (creator corner).

## 4. Prerequisites (verify, do not assume)

- [ ] Stages 00–18 pushed, CI green, `PROGRESS.md` evidence complete;
      stage 17 zero open Critical/Major, stage 18 manifest final.
- [ ] Release branch/tag policy agreed: `v1.0.0` tags the exact commit
      whose artifacts ship; no post-tag code changes without `v1.0.1`.
- [ ] Owner items inventoried (§5.4): Windows signing cert, Apple
      Developer ID + notarization credentials, updater signing keypair,
      GitHub release permissions — present or explicitly deferred.
- [ ] README (en) + README.fa.md structure ready for final screenshots,
      install instructions, system requirements, checksum verification.
- [ ] Rollback plan written before publishing (§5.8), not after an
      incident.

## 5. Detailed tasks

### 5.1 Release-candidate discipline

- [ ] Freeze: from RC1, only release-blocking fixes (Critical/Major per
      stage 17 scale, install/update/security/content-manifest breaks).
      Each fix = regression test + new RC + gates re-run.
- [ ] Version bumped in one place, propagated by script to Tauri config,
      package metadata, About screen, updater manifest; CI fails on
      version disagreement anywhere.
- [ ] Changelog generated from commits + hand-written fa/en summary:
      features by lab, honest limits, known issues, upgrade notes,
      system requirements, checksum + verification instructions.
- [ ] Known-issues list is real: deferred Minors from stage 17 and any
      unsigned-build warnings stated plainly, fa/en.

### 5.2 Build pipeline (GitHub Actions)

- [ ] Matrix builds in parallel (Windows/macOS/Linux), pinned toolchain
      + lockfiles, caching that cannot poison artifacts (cache key =
      lockfile hash); build logs retained per retention policy.
- [ ] Deterministic inputs: same tag → same bundled content manifest,
      same version strings; build embeds commit SHA + build date in
      About/details for bug reports.
- [ ] Web build produced from the same commit, smoke-tested headlessly
      (loads, first lab interactive, fa/en switch, no console errors).
- [ ] Failed/partial release job publishes nothing: artifacts upload to
      a draft release, promoted only when the full matrix + checksums
      + notes are present (`docs/23-ci-release.md`).
- [ ] Artifact naming: `Physia-1.0.0-<os>-<arch>.<ext>`, predictable,
      documented in notes; no spaces/RTL marks in filenames.
- [ ] Size gates: installer + installed size within config caps from
      stage 18; unexpected growth >10% vs RC baseline explained.

### 5.3 Installers per platform

- [ ] Windows: NSIS (per-user, no admin required by default) + MSI
      (per-machine option); Start-menu/desktop shortcuts optional and
      honest; WebView2 runtime handling: detect, explain, bootstrap
      only with consent; install on clean Windows 10 + 11 VMs tested.
- [ ] macOS: DMG with drag-to-Applications, universal binary preferred
      (else separate Intel/Apple-Silicon DMGs labeled clearly);
      Gatekeeper/notarization state documented; first-launch quarantine
      behavior tested on a clean account.
- [ ] Linux: AppImage (executable bit instructions fa/en) + deb with
      correct dependencies; tested on Ubuntu LTS clean VM; Wayland +
      X11 smoke; no root required for AppImage path.
- [ ] All: installer language follows OS with fa/en available where the
      installer tech allows; uninstall removes app files, offers (never
      forces) removal of user scenes/settings, leaves nothing running.
- [ ] Upgrade path: install RC/previous → upgrade to 1.0.0 → scenes,
      progress, settings, accessibility choices intact (migration
      fixtures from stage 17 applied to real installs).
- [ ] Offline: installed app fully usable with network disabled from
      first launch; update check fails silently/kindly offline.

### 5.4 Signing & notarization (owner items, never faked)

- [ ] Inventory recorded in `PROGRESS.md` (present/absent, never values):
      Windows Authenticode cert, Apple Developer ID + notarization,
      Tauri updater keypair, GitHub token scope for releases.
- [ ] Secrets only in GitHub Actions secrets / owner vault; never in
      repo, logs, artifacts, or chat; workflow masks them; fork PRs
      never receive signing secrets.
- [ ] If signed: verify signatures in CI (`signtool verify`, `codesign
      --verify`, notarization staple check) and record results.
- [ ] If unsigned (owner deferral): README + release notes + download
      page state it plainly fa/en, explain SmartScreen/Gatekeeper
      prompts step-by-step with screenshots, give checksum verification
      as the trust path. The app never claims to be signed.
- [ ] Updater keypair: private key owner-held; public key pinned in app;
      key-rotation/recovery procedure documented before first release
      (a lost updater key must not brick updates silently — see §5.5).

### 5.5 Auto-update design & UX

- [ ] Signed manifests (Tauri updater or equivalent): version, notes
      fa/en, per-platform URL + signature; app verifies signature
      before download completes/installs; tampered manifest rejected
      with a kind message (tested with a forged manifest fixture).
- [ ] UX: check on launch (configurable, off-switch in settings),
      non-blocking banner, notes readable fa/en, download progress,
      install on restart with consent, defer/snooze, failure leaves the
      working version untouched and explains retry/manual download.
- [ ] Downgrade protection: never auto-install older/equal version;
      manual downgrade keeps user data via migration rules or warns.
- [ ] Rollout safety: staged percentage or manual promote switch in the
      manifest pipeline; kill-switch = publish manifest pointing to
      current version; procedure rehearsed on a pre-release channel.
- [ ] Update preserves scenes/progress/settings; post-update first run
      shows "what's new" fa/en once, dismissible, keyboard/SR accessible.

### 5.6 Security & privacy final pass

- [ ] Tauri capability allowlist minimal + reviewed line-by-line; CSP
      strict; no remote code; external links → browser with confirmation.
- [ ] Dependency audit: known-vulnerability scan on lockfiles; Critical/
      High findings fixed or explicitly risk-accepted by owner in writing.
- [ ] Import/open-file paths re-fuzzed on RC (stage 17 corpus) against
      the shipped binary configuration.
- [ ] Privacy verification: network monitor on clean install — zero
      outbound connections except user-initiated update check/links;
      result recorded as evidence, matching About/README claims.
- [ ] No secrets, tokens, or personal paths in artifacts, logs, source
      maps shipped, or release notes; artifact contents listed + checked.

### 5.7 Documentation & launch materials

- [ ] README.md + README.fa.md: hero screenshot (real shipped build),
      per-lab screenshots, feature list with manifest-true counts,
      install steps per OS, requirements (weak-PC honest minimum),
      checksum verification, unsigned warning if applicable, creator
      corner (Amin, Telegram @mozrd, Rubika @angosht0), license.
- [ ] Release notes fa/en on GitHub Release: summary, labs/content
      counts from manifest, requirements, known issues, upgrade notes.
- [ ] In-app About matches release: version, commit, licenses, privacy,
      creator corner (stage 18 §5.7 re-verified on RC).
- [ ] Screenshot freshness: every launch image captured from the RC
      build in deterministic mode; stale images are a release blocker.

### 5.8 Rollback & incident readiness

- [ ] If 1.0.0 is broken: unpublish/draft the release, point updater
      manifest back, publish a plain-language fa/en notice, ship
      1.0.1 from a fix branch — steps written with exact commands/owners.
- [ ] Previous-version installers remain downloadable; user data
      downgrade behavior documented (what migrates back, what warns).
- [ ] Bug-report path tested end-to-end: in-app details copy → issue
      template fa/en → triage labels; no auto-upload anywhere.

## 6. Performance & quality gates on the release candidate

- [ ] Cold start <3s to interactive lab on weak-laptop profile, each OS
      build; first guided experiment completable ≤5 min (stage 18 S1).
- [ ] Frame budgets: 60fps Medium integrated GPU, 30fps Potato floor,
      <150 draw calls Medium, on benchmark scenes, shipped build config.
- [ ] Stage 16 gates green on RC: i18n parity, axe 0 critical/serious,
      RTL matrix, keyboard/SR scenarios.
- [ ] Stage 17 gates green on RC: analytic suite, determinism,
      migration matrix, corruption corpus, fuzz budgets.
- [ ] Stage 18 gates green on RC: content manifest counts, parity,
      solvability, screenshots per item.
- [ ] Installer sizes + installed sizes recorded vs caps; web bundle
      size + first-load budget recorded.

## 7. Test matrices

### 7.1 Clean-machine install matrix (evidence per cell)

| OS | Install | First run offline | Upgrade→1.0.0 | Uninstall | Update check |
|---|---|---|---|---|---|
| Windows 10 clean VM | NSIS + MSI | fa + en | data intact | clean, data choice honored | signed manifest ok |
| Windows 11 clean VM | NSIS + MSI | fa + en | data intact | clean | forged manifest rejected |
| macOS clean account | DMG | fa + en | data intact | app removed, data choice | ok / Gatekeeper state noted |
| Ubuntu LTS clean VM | AppImage + deb | fa + en | data intact | clean | ok |
| Web build | load + first lab | n/a (cached/offline if PWA) | n/a | n/a | n/a |

Each cell: tester, date, build SHA, result, screenshot/log link in
`PROGRESS.md`. A cell that cannot be run (no macOS hardware) is marked
unrun with the reason — never silently assumed passed; owner decides
whether that blocks 1.0 or ships as a documented known limitation.

### 7.2 Release artifact checklist

- [ ] Windows NSIS + MSI, macOS DMG(s), Linux AppImage + deb, web build
- [ ] `SHA256SUMS` covering every artifact; verification instructions fa/en
- [ ] Signed updater manifests per platform (+ signature verification log)
- [ ] Release notes fa/en, known issues, requirements, upgrade notes
- [ ] Source tag `v1.0.0` on the exact build commit; lockfiles at tag
- [ ] SBOM / dependency inventory if generated; license bundle in app

## 8. Beginner usability scenarios (on shipped binaries)

- S1 Download → install (follow only README fa, then en) → first guided
  experiment finished ≤5 min after install, on the weakest test machine.
- S2 Unsigned-build path (if applicable): SmartScreen/Gatekeeper prompt
  understood from the documented steps; checksum verified by a beginner
  following the instructions literally.
- S3 Update: 1.0.0 → test 1.0.1 manifest on pre-release channel: banner
  understood fa/en, defer works, install preserves scenes/progress.
- S4 Offline: airplane mode from install to mission completion; update
  check failure is kind and non-blocking.
- S5 Uninstall/reinstall: scenes survive when user chooses keep-data;
  fresh start when user chooses remove-data; no orphan processes/files.

## 9. Numeric acceptance criteria

- Artifacts: 100% of §7.2 present on the GitHub Release; checksums
  verify for 100% of downloads (scripted re-download + hash in CI).
- Gates: stages 16/17/18 blocking gates 100% green on the tagged commit.
- Defects: 0 open Critical/Major; known issues list == deferred Minors.
- Install matrix: every runnable cell passed; unrun cells explicitly
  listed with owner decision recorded.
- Performance: §6 budgets met on shipped builds, numbers in evidence.
- Privacy: 0 unexpected outbound connections in clean-install monitor.
- Version truth: tag, About, installer metadata, manifest, README all
  read 1.0.0 (script-verified); content counts == stage 18 manifest.
- Signing: either verified signatures recorded, or unsigned state
  documented in README + notes + download guidance fa/en. No third state.

## 10. Security & privacy notes for this stage

- Signing/updater secrets: owner-held, CI-secret-injected, masked,
  rotated on suspicion; compromise procedure in deep doc 10.
- Release pipeline least-privilege: token scopes minimal, draft-first
  publishing, protected tag, required reviews for workflow changes.
- Checksums + signed manifests are the user's verification path;
  instructions must work for a beginner, fa and en (§8 S2).
- No telemetry/crash upload ships in 1.0; any future addition needs its
  own opt-in design and doc update before code.

## 11. Risks & mitigations

| Risk | Mitigation |
|---|---|
| No signing certs at launch | Honest unsigned path §5.4; checksums; owner decision recorded |
| Updater key lost/compromised | Rotation/recovery doc before release; manual-download fallback always works |
| macOS notarization delays/fails | Start notarization at RC1, not release day; DMG state documented |
| WebView2 missing on old Windows | Detect + consented bootstrap + kind explanation, VM-tested |
| Partial matrix publishes broken release | Draft-first, promote only when complete (§5.2) |
| RC fix regresses a11y/content | Full 16/17/18 gates re-run per RC (§6) |
| Launch screenshots overpromise | Captured from RC deterministic mode only (§5.7) |

## 12. Done + evidence (definition of shipped)

- [ ] Tag `v1.0.0` pushed on the exact artifact commit; GitHub Release
      published with §7.2 artifacts, checksums, fa/en notes.
- [ ] Install matrix §7.1 evidence attached; unrun cells + owner
      decisions stated plainly.
- [ ] Signing state recorded (verified signatures, or honest unsigned
      documentation) — never ambiguous.
- [ ] Updater rehearsed end-to-end on pre-release channel (§8 S3).
- [ ] README/README.fa.md final with RC screenshots + manifest counts.
- [ ] `PROGRESS.md`: RC history, gate results, artifact hashes, CI/
      release links, known issues. Agent claim alone is never evidence.
- [ ] Post-release watch: issue triage cadence + 1.0.1 criteria noted;
      rollback steps (§5.8) confirmed reachable by the owner.

## 13. Appendix — release-day runbook (ordered, no improvisation)

1. Confirm freeze: RC final, gates §6 green, defect log Critical/Major 0.
2. Bump version via script; verify tag/About/installer/manifest/README
   all read 1.0.0; commit, tag `v1.0.0`, push tag.
3. Watch Actions matrix; any failure → fix forward with new RC/tag
   policy (§5.1), never hand-upload a locally built artifact.
4. Draft release auto-created; verify §7.2 checklist artifact-by-artifact,
   download each, verify `SHA256SUMS`, smoke-install one per OS.
5. Verify signing state (§5.3) and updater manifests; run forged-
   manifest rejection against the published manifest endpoint copy.
6. Paste fa/en release notes; confirm known issues = deferred Minors;
   confirm README screenshots/counts are RC-true.
7. Publish release; re-download from the public page; re-verify hashes;
   install from the public artifact on one clean VM per available OS.
8. Announce via owner channels (creator corner links); record links,
   hashes, CI runs, matrix results in `PROGRESS.md`.
9. Open the post-release watch (§12): triage cadence, 1.0.1 criteria,
   rollback steps confirmed reachable.

## 14. Appendix — checksum verification text (beginner shape, fa/en)

Each OS gets ≤5 steps using built-in tools only, e.g. Windows:
open PowerShell in the download folder → `Get-FileHash .\Physia-…exe`
→ compare with the line in `SHA256SUMS` → match = safe to install,
mismatch = delete, re-download, tell us via creator corner.
macOS `shasum -a 256`, Linux `sha256sum -c SHA256SUMS` equivalents,
written fa+en, tested literally by a beginner (§8 S2).

## 15. Appendix — owner decision log (fill before publishing)

| Decision | Options | Chosen | Date/owner |
|---|---|---|---|
| Windows signing | cert / unsigned-documented | | |
| macOS signing+notarization | Developer ID / unsigned-documented | | |
| macOS arch | universal / per-arch DMGs | | |
| Linux formats | AppImage+deb (+rpm?) | | |
| Update rollout | immediate / staged % | | |
| Unrun matrix cells | block 1.0 / known limitation | | |

## 16. Appendix — system requirements (publish only measured values)

State per OS: minimum OS version tested, RAM, disk, GPU/WebGL2
requirement with the no-WebGL2 fallback explained, WebView2 note
(Windows), architecture. Every number measured on the weak-laptop
profile or a clean VM — never copied from a framework's marketing page.
If a requirement is untested (e.g. oldest macOS), say "untested below
X" rather than claiming support.
