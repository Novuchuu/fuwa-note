# Fuwa Note

Keep user data local. Do not add telemetry, accounts or cloud backends. Keep sync between paired devices. Use sibling `../fuwa-core` for storage, sync and shared UI.

## Development

- Run `npm ci` in `../fuwa-core/` and then in `app/`. Private core checkouts in CI need `FUWA_CORE_TOKEN`.
- From `app/`, run `npm run dev` on port 1460 or `npm run tauri dev` for desktop. Run `npm run verify` before a PR.
- Run `npm run build:syncd` in `app/` before native checks or bundling. Run `cargo +stable test` in `app/src-tauri/`. Keep `default-run = "fuwa-note"` so Tauri launches the app.
- For Linux packaging, check the pinned core revision in `flake.lock` and run `nix flake check` from the repo root.

## Implementation

- Use shared theme tokens, component-specific classes and styled text. Check new screens at 412px.
- Preserve Android JNI entry points through R8 minification.
- Use `app/src/lib/native.ts` for the core bridge. Limit networking to core sync and verified updates. Coordinate `SYNC_FORMAT` changes across devices.
- Browser development uses localStorage. Sync is unavailable and photo bytes disappear on reload even when their keys remain.
- Retain Vite deduplication for Svelte and Tauri. Keep core dependencies in the sibling checkout. Device HMR uses port 1461.
- Keep `BackgroundSync.setEnabled`, `due` and `clearDue` static (`@JvmStatic`). Preserve R8 rules for `app.fuwa.core.BackgroundSync` and `app.fuwanote.BackgroundBridge`.
- Keep the sync helper placeholders for clean builds. A bad embedded Windows root can silently disable source updates.

## Releases

From the repo root, `python3 tools/bump-version.py X.Y.Z` delegates to sibling `../fuwa-dev`. Update the matching `CHANGELOG.md` section. Add the newest `NEWS` entry to `app/src/lib/whatsNew.ts`. Keep local signing, APK and release output out of Git.

For local releases, `make-release.bat` runs on the signing PC from clean, published main branches. Verify the minisign signature on `SHA256SUMS.txt` and reject test-signed APKs. Never log or commit signing secrets, private keys, keystores or passwords. Never generate release keys or keystores.
