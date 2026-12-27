# Auto-update design (2.0 status: not enabled)

## Status in 2.0.0

Auto-update is **not shipped in 2.0.0** (nor 1.0.0). In 2.0.0 About → “Check releases” opens the official GitHub Releases page for manual download. The Tauri updater plugin is not wired,
no updater signing keypair exists in the repository or CI, and no update manifest
endpoint is published. Users update by downloading a new installer from GitHub
Releases and verifying `SHA256SUMS`. This is honest and explicit in README,
release notes and `PROGRESS.md` — the app never pretends to check for updates.

Reason: updater private keys are owner-held secrets (stage 19 §5.4). Publishing an
unsigned or self-signed update channel would weaken the trust path; manual
download with checksums is the 1.0 path until the owner provisions keys.

## Target design when the owner enables it (1.1+)

- Signed JSON manifest per channel (stable/beta): `version`, `publishedAt`,
  `notes: { fa, en }`, `rolloutPercent`, `platforms: [{ target, url, signature,
  sha256 }]`, `minimumVersion`, `killSwitch`.
- Signature: minisign/Ed25519 over the canonical manifest bytes; public key pinned
  in the app binary; private key in owner vault / GitHub Actions secret, never in
  repo or logs. Tampered/forged manifest (bad signature, version mismatch) is
  rejected with a kind message and leaves the running version untouched.
- Version policy: never auto-install older/equal versions; manual downgrade warns
  about newer scene schemas (migration rules preserve/backup).
- UX: check on launch configurable and off-switch in Settings; non-blocking
  banner; bilingual notes; download progress; install on next restart with
  explicit consent; defer/snooze; failure explains retry/manual download and keeps
  working version. Post-update first run shows "what's new" once, dismissible,
  keyboard/screen-reader accessible.
- Rollout: staged percentage or manual promote; kill-switch = publish manifest
  pointing at current version or empty platform list; procedure rehearsed on a
  pre-release channel before production use.
- Key rotation/recovery: publish signed key-rotation manifest using old key,
  pin new key in next release; if old key is lost, fall back to manual download
  and ship a new build with the new pinned key (lost key must not brick silent
  updates; app falls back to "manual update required" message).
- Preservation: scenes/progress/settings survive update; pre-update backup uses
  existing autosave rotation; migration runs through the same v0→v3 chain tested
  in stage 17.

## Owner checklist before enabling

1. Generate updater keypair offline; store private key in owner vault + masked CI
   secret; commit only the public key.
2. Host signed manifest on HTTPS with rollout switch; test forged/tampered
   manifest rejection in CI with fixture.
3. Wire Tauri updater plugin behind capability allowlist and Settings opt-out.
4. Rehearse 1.0.0 → 1.0.1 banner/defer/install/preserve-data flow on Windows,
   macOS and Linux clean VMs; record results in `PROGRESS.md`.
5. Publish rollback/kill-switch drill results.
