# Fuwa Note — agent guide

## What this repo is

Fuwa is Novu's local-first, anime-styled productivity suite (Rust + SvelteKit + Tauri 2, Windows + Android). **Fuwa Note** is one app in that suite: one soft page of notes a day, with photos, pins, backup, and Wi-Fi sync between the owner's devices. Everything is fully local; the only network use is optional P2P sync and verified release downloads on the same Wi-Fi or from GitHub Releases—never telemetry, cloud backends, or accounts. Do not add network use beyond what fuwa-core already provides.

## Architecture map

Sibling checkouts (not submodules) must sit next to this repo:

| Path | Role |
| --- | --- |
| `../fuwa-core/` | Shared Rust crate (`rust/`), Svelte (`src/` via `@fuwa/core`), and Android Java (`android/`). State, photos (`mine/`), sync, backup, theming, release verification. |
| `../fuwa-dev/` | Windows `.bat` / PowerShell release and build wrappers this repo calls by path. |

**This repo**

| Path | Role |
| --- | --- |
| `app/src/` | SvelteKit UI: `routes/+page.svelte`, `lib/` (store, sync, media, settings components), `tests/` and `uitests/`. |
| `app/src-tauri/` | Tauri shell: `src/lib.rs` (thin `#[tauri::command]`s), `src/sync.rs`, `src/bin/fuwa-syncd.rs`, `Cargo.toml`, `tauri.conf.json`, `release.pub` (minisign **public** key only). |
| `app/src-tauri/gen/android/` | Generated Android project; `build.gradle.kts` adds fuwa-core's `android/` sources. Note-only Kotlin: widgets (`NoteWidgets.kt`), `BackgroundBridge.kt`. |
| `app/scripts/` | `prepare-syncd.mjs` / `stage-syncd.mjs` — placeholder and real `binaries/fuwa-syncd-<triple>` for Tauri `externalBin`. |
| `tools/` | Thin wrappers → `../fuwa-dev/tools/shared/` (`bump-version.py`, `builder.ps1`, `updater.ps1`, `release-notes.ps1`). |
| Root `*.bat` | `build-apk.bat`, `build-all.bat`, `make-release.bat`, `Install Fuwa Note.bat`, `Update desktop app.bat` → fuwa-dev. |
| `signing/`, `apk/`, `release/` | Local build output; never commit. |
| `.github/workflows/ci.yml` | Linux CI (needs `FUWA_CORE_TOKEN` secret). |
| `.cursor/skills/verify-fuwa-note/` | Optional browser harness at http://localhost:1460. |

**Wiring:** `svelte.config.js` aliases `@fuwa/core` → `../../fuwa-core/src`. `Cargo.toml` path-dep `../../../fuwa-core/rust`. Identifier `app.fuwanote`; dev http://localhost:1460; sync TCP 47331 / discovery 47332. `SYNC_FORMAT = 2` lives in `app/src-tauri/src/lib.rs` (not in fuwa-core). `default-run = "fuwa-note"` because `fuwa-syncd` is a second binary.

**Note-specific logic (start here for features):**

- `app/src/lib/store.svelte.ts` — daily pages, lines, pins; persisted state shape.
- `app/src/lib/sync.ts` / `syncRun.svelte.ts` — wire format; `native.ts` → Tauri commands.
- `app/src-tauri/src/sync.rs` — listener startup, background sync switch, pairing commands.
- `app/src/lib/whatsNew.ts` + `WhatsNew.svelte` — post-update card (separate from `CHANGELOG.md`).

User-facing product copy lives in `README.md`; this file is for implementers.

## Commands

Prerequisites: Node.js 22, Rust stable (edition 2024 needs rustc ≥ 1.85), Android Studio stack for APK builds. Clone `fuwa-core` beside this repo; CI and `.cursor/environment.json` expect `../fuwa-core`.

From `app/` (primary):

| Command | What it does |
| --- | --- |
| `npm ci` | Install JS deps (run `npm ci --prefix ../fuwa-core` too when shared Svelte changes). |
| `npm run dev` | Vite dev server at http://localhost:1460 (no Tauri sync/photos persistence like the installed app). |
| `npm run check` | `svelte-check` with `--fail-on-warnings` (warnings fail). |
| `npm test` | Vitest unit + UI tests. |
| `npm run verify` | `check` → `test` → `vite build`. **Run before PRs.** |
| `npm run build:syncd` | Build and stage `fuwa-syncd` sidecar into `src-tauri/binaries/`. |
| `npm run desktop` | `build:syncd` then `tauri build`. |
| `npm run tauri build -- --ci --no-bundle` | Compile desktop without installer (CI). |

Rust (from `app/src-tauri/`): `cargo test` (includes release-key tests in `lib.rs`).

When you change fuwa-core (sibling repo): from `../fuwa-core/`, `npm run verify` runs check, tests, and `background-sync-jni.mjs`.

**CI** (`.github/workflows/ci.yml` on PR and `main`): checkout fuwa-core with `FUWA_CORE_TOKEN`, `npm ci` in both trees, `npm run verify`, `npm run build:syncd`, `cargo test`, `npm run tauri build -- --ci --no-bundle`. CI does not build APK or sign releases.

## Nix / Linux

Root `flake.nix` builds a Linux desktop package (NixOS and other distros with flakes). It pins [fuwa-core](https://github.com/Novuchuu/fuwa-core) as an input and lays it beside this repo the same way as a developer checkout (`../fuwa-core`), so Cargo path deps and `@fuwa/core` aliases keep working. The sync sidecar comes from `fuwa-core.packages.<system>.fuwa-syncd`, not from a second local `cargo build`.

| Flake output | Attribute | Purpose |
| --- | --- | --- |
| Package | `packages.x86_64-linux.fuwa-note` (`default`) | Wrapped Tauri binary, `.desktop` entry, icon, `fuwa-syncd` beside `fuwa-note` |
| App | `apps.x86_64-linux.default` | `nix run` |
| Dev shell | `devShells.x86_64-linux.default` | Node 22, Rust, `fuwa-core` Tauri Linux deps, `fuwa-syncd` on `PATH` |
| Overlay | `overlays.default` | Adds `pkgs.fuwa-note` |
| NixOS / HM | `nixosModules.default`, `homeManagerModules.default` | `programs.fuwa-note.enable` (optional `autostart`, `openFirewall` for TCP 47331 / UDP 47332) |

Quick check:

```bash
nix flake check
nix build .#fuwa-note
nix run --impure .#   # or ./result/bin/fuwa-note under xvfb on a headless machine
```

**Private fuwa-core:** until the core flake is on `main`, lock against the PR branch with  
`nix flake lock --override-input fuwa-core 'git+https://github.com/Novuchuu/fuwa-core?ref=cursor/nix-linux-flake-d6fc'`.  
For fresh resolves, set `nix.settings.access-tokens = "github.com=<token>"` (or use `git+ssh://git@github.com/Novuchuu/fuwa-core`).

**Wrapper env (NVIDIA / Wayland):** `WEBKIT_DISABLE_DMABUF_RENDERER=1` (blank-window workaround; export `0` to re-enable), `__NV_DISABLE_EXPLICIT_SYNC=1`, plus standard `wrapGAppsHook3` / Tauri GStreamer paths. No in-app Tauri self-updater; Nix owns upgrades.

**Windows (Novu's PC, with fuwa-dev):** `build-apk.bat` → signed APK in `apk\`; `build-all.bat` → installer + APK under `release\<version>\`; `Install Fuwa Note.bat` / `Update desktop app.bat` for local desktop install.

## Release

On Novu's PC only (fuwa-dev + signing keys on disk, not in git):

1. Bump version: `python tools/bump-version.py X.Y.Z` (delegates to fuwa-dev). Touches `app/package.json`, `app/package-lock.json`, `app/src-tauri/tauri.conf.json`, `app/src-tauri/Cargo.toml`.
2. Top of `CHANGELOG.md` — user-facing notes for the version.
3. `app/src/lib/whatsNew.ts` — newest `NEWS` entry (title + one sentence per item); shown once per device after update.
4. `build-all.bat` → artifacts in `release\<version>\` including `SHA256SUMS.txt` and `SHA256SUMS.txt.minisig` (minisign-signed).
5. `make-release.bat` — publish (GitHub Release, etc.) via fuwa-dev.
6. Git tag `vX.Y.Z` on the release commit.

Never commit or print private minisign keys, Android keystores (`signing/`), or keystores passwords. Never create a new APK keystore—`build-apk.bat` creates one locally on first use; backups of `signing/` are the owner's responsibility. `app/src-tauri/release.pub` is the public key baked into the app for update verification.

## Conventions

**Commits and PRs:** Imperative, scoped subject (`fix(android): …`, `docs(note): …`, `chore(note): …`). PR titles match; descriptions explain user-visible behavior. Small, focused diffs.

**UI (new screens):** Use theme tokens and classes in `app/src/app.css` (`--bg`, `--ink`, `--ink-soft`, `--accent`, `--sheet`, `--card`, etc.; shared `.btn`, `.lnk`, `.ask`, `.sr`). `@import "@fuwa/core/look/tokens.css"` and `base.css` first. One component → unique class names; no palette additions. Style all text. Check layout at 412px width.

**Code:** Svelte 5 runes in app code; native bridge via `app/src/lib/native.ts` → fuwa-core. Page saves through fuwa-core state (`state.json`); browser dev uses `localStorage` key `fuwa-note`.

**Guards (do not weaken):**

- fuwa-core `scripts/background-sync-jni.mjs` (run in fuwa-core `npm run verify`): `BackgroundSync.setEnabled`, `due`, `clearDue` must stay `@JvmStatic` or Android JNI dies with `NoSuchMethodError`.
- `app/src-tauri/gen/android/app/proguard-rules.pro`: keep rules for `app.fuwa.core.BackgroundSync` and `app.fuwanote.BackgroundBridge` (R8 release builds).
- `Cargo.toml` `default-run = "fuwa-note"` — required when bundling alongside `fuwa-syncd`.
- `prepare-syncd.mjs` placeholders — Tauri's build script requires `binaries/fuwa-syncd-<triple>` to exist before compile.

**Gotchas:**

- Two Fuwa binaries: stage syncd before `tauri build`; CI runs `build:syncd` before `cargo test` / desktop build.
- Android `fuwa_core::update::set_root_from_manifest` can fail softly if the baked-in Windows path is wrong—app still opens; source updates stay off.
- Dev server: no sync (`canSync()` false), photos lose bytes on reload (keys persist)—see `.cursor/skills/verify-fuwa-note/`.
- Private `fuwa-core`: forked agents need `FUWA_CORE_TOKEN` or a local clone at `../fuwa-core`.
- Sync format changes require bumping `SYNC_FORMAT` in `lib.rs` and coordinated releases; older apps pause until updated.
- `vite.config.js` dedupes `svelte` and `@tauri-apps/*` so fuwa-core shares this app's copies—do not add a separate fuwa-core `node_modules` install inside `app/`.
- HMR on device builds: when `TAURI_DEV_HOST` is set, Vite HMR uses port 1461 (see `README.md` ports table).

**Tests:** `app/src/tests/` (Vitest + jsdom); `app/src/uitests/` (separate Vitest config). Failing `svelte-check` warnings count as failures.

When install steps, CI, directory layout, or release flow change, update this file in the same PR.