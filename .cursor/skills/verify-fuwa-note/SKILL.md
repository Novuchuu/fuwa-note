---
name: verify-fuwa-note
description: "Drive Fuwa Note in the browser at http://localhost:1460 on an isolated profile, and wrap npm run verify, the sibling fuwa-core cargo test, and cargo check of the Tauri crate. Use when a Note change needs a live check that a note or a photo is still there after reload, or when those existing checks must be run without inventing another test runner."
---

# Verify Fuwa Note

Fuwa Note is one page of notes (SvelteKit, Tauri shell). Verification drives the dev page the way a person does. It does not open Fuwa Plan or Fuwa Focus, and it does not add a test runner. Checks that already exist are wrapped. The feature map is `features/README.md`.

The dev page keeps notes in `localStorage` under the key `fuwa-note` (`app/src/lib/store.svelte.ts`). The installed app keeps the same notes in a private data folder, one file `state.json`, and photos in `mine/`. That folder is the daily data dir. A verification run never uses it.

- Linux: `$XDG_DATA_HOME/app.fuwanote` or `~/.local/share/app.fuwanote`
- macOS: `~/Library/Application Support/app.fuwanote`
- Windows: `%APPDATA%\app.fuwanote`

In a plain browser, photo bytes live only for that page session (`app/src/lib/media.svelte.ts`). The note text and the photo's media key are what reload keeps. The pixels come back after reload only inside the installed app, which this dev page is not. Say so when a photo's `naturalWidth` is 0 after reload.

Two Notes cannot share port 1460 (`app/vite.config.js` sets `strictPort: true`, and `app/src-tauri/tauri.conf.json` `devUrl` is `http://localhost:1460`). If something else is listening, launch fails and names that process. It does not kill it, and it does not switch ports. The committed dev URL stays 1460.

`fuwa-core` must be the sibling checkout the app already aliases. From `app/`, `@fuwa/core` is `../../fuwa-core/src`, and the crate is `app/src-tauri` path `../../../fuwa-core/rust`. Clone `https://github.com/Novuchuu/fuwa-core` (main, crate 0.4.0) next to this repo when that directory is missing. Do not point the alias at another app.

## Launch

From any working directory:

```
.cursor/skills/verify-fuwa-note/bin/control-note.mjs launch
```

The first time in a checkout, install the harness. Playwright drives the Chrome already on the machine when it can, and otherwise its own Chromium. Session video also needs Playwright's ffmpeg:

```
npm install --prefix .cursor/skills/verify-fuwa-note
npx --prefix .cursor/skills/verify-fuwa-note playwright install chromium ffmpeg
```

`app/` needs its own install (`npm ci` in `app/`) or the dev server cannot start. The sibling `fuwa-core` also needs `npm ci` when a check loads shared Svelte files.

Launch refuses when port 1460 is taken or when an engine from this skill is already running. It creates an empty directory at `$TMPDIR/fuwa-note-verify/data` (never the daily data dir), starts `npm run dev` in `app/` with `TAURI_DEV_HOST` unset, and opens Chrome on `http://localhost:1460/`. The dev server listens on `127.0.0.1:1460`. Chrome maps `localhost` to that address. The address bar is still `http://localhost:1460/`.

Ready is not the port opening. Ready means the page title is `Fuwa Note`, the `Note` field is visible, What's new is not showing, and the isolated profile's `fuwa-note` storage contains `"news":"0.4.1"`. An empty profile writes that itself, before the sheet is drawn (`+page.svelte` marks a fresh install as already seen). That write is the empty-dir seed.

Vite's own line `Local: http://127.0.0.1:1460/` is the server log. The launch command returns only after the page is usable. The engine log is `$TMPDIR/fuwa-note-verify/engine.log`.

Launch prints JSON: `url`, `dataDir`, `dailyDataDir`, `version`, `revision`, `pid`, `ready`.

## Doctor

```
.cursor/skills/verify-fuwa-note/bin/control-note.mjs doctor
```

Read-only. Run it before driving, and again after anything surprising. It fails, and does not kill anyone, when:

- no run was launched, or the engine pid is not this skill's process
- port 1460 is free, or the listener is not a process this run started
- the isolated data dir is missing or overlaps the daily data dir
- the daily data dir's files changed since launch
- `app/package.json` version changed since launch
- the open page is not titled `Fuwa Note`, or is not `http://localhost:1460`

There is no account. `auth` is `none`. Exit 0 means this instance is worth driving.

## Drive

The harness is one Chrome window left open by launch, on the isolated profile. Later commands talk to that window. They do not open a second profile and they do not call the network except the page load from this dev server.

```
.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser click --role textbox --name "Note"
.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser fill --role textbox --name "Note" --value "Ferry at 9"
.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser file --role button --name "Add a photo" --value .cursor/skills/verify-fuwa-note/fixtures/note.png
.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser wait --role button --name "Photo"
.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser pixels
.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser reload
.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser storage --key fuwa-note --contains "Ferry at 9" --path .cursor/skills/verify-fuwa-note/evidence/write-note/storage.json
```

`click`, `fill`, `file`, `wait --role`, and `name` require exactly one match. A substring is enough unless `--exact` is set. `wait --text` waits until that text is visible, including the words in a `Note` field (those live in the field's value, not as a separate text node). `file` clicks the named control, accepts the file chooser, and sets `--value`. The file must live inside this skill directory. `pixels` reports how many `Photo` buttons are on the page and each image's `naturalWidth` (0 when the image is not there). `reload` waits until the `Note` field is back. Prefer these roles and names over coordinates.

Recipes for each feature are in `features/`. Drive one feature at a time on this single instance. A path that is not in the map is not verified by driving a different one.

## Evidence

Write proof under `.cursor/skills/verify-fuwa-note/evidence/`. Paths passed to the harness are relative to the repo root and must stay inside that directory.

```
.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser screenshot --path .cursor/skills/verify-fuwa-note/evidence/write-note/before-reload.png
.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser snapshot --aria --path .cursor/skills/verify-fuwa-note/evidence/write-note/before-reload.aria.txt
.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser storage --key fuwa-note --contains "Ferry at 9" --path .cursor/skills/verify-fuwa-note/evidence/write-note/storage-before.json
```

Proof standards:

- Use the page a person uses. Do not call store helpers, and do not post to a test-only route.
- Capture the action and the state after it, then reload and capture the state again. The last screen alone is not the proof.
- The side effect for note text is the `fuwa-note` value in the isolated profile. `storage` waits until that value contains `--contains` (the write is batched, about 300ms). Reloading before that waits drops the line.
- A photo's pixels on this dev page are session memory. After reload, prove the media key is still in `fuwa-note`, and record `pixels`. A `naturalWidth` of 0 after reload is the browser file store, not a failed save of the note.
- An aria snapshot starts with `document-title:` and `url:`. The document title must be `Fuwa Note`.
- `doctor` must still report `dailyUntouched: true` after the drive. A run that changes the daily data dir is a failure even if the screenshot looks right.
- Cleanup saves `evidence/session.webm` for the session. Commands also append `evidence/commands.log`.

## Cleanup

```
.cursor/skills/verify-fuwa-note/bin/control-note.mjs cleanup
```

Cleanup stops the engine and the `npm run dev` process group this run started, and deletes the isolated profile. It identifies those processes by the pid it recorded and by a command line that contains `control-note` and `--engine`. It does not kill by process name, and it does not kill a port 1460 listener it does not own.

Cleanup leaves `.cursor/skills/verify-fuwa-note/evidence/` in place, including screenshots, aria snapshots, storage JSON, `commands.log`, and `session.webm`. After cleanup, check that those files are still there. A cleanup that deletes them has failed.

Run cleanup after a failed launch too, so a broken attempt does not keep the port.

## Helpers

The only helper is the executable `bin/control-note.mjs`. Invoke it as

```
.cursor/skills/verify-fuwa-note/bin/control-note.mjs <command>
```

`control-note.mjs --help` lists every command. Output is JSON.

`verify` wraps the existing checks and prints wall-clock seconds. It is not a new runner.

```
.cursor/skills/verify-fuwa-note/bin/control-note.mjs verify
```

That runs, in order:

1. A read of the tree: `state.rs`, `mine.rs`, and `p2p.rs` are gone, `SYNC_FORMAT` is 2, the pairing scheme is `fuwanote`, the sync ports are 47331 and 47332, the identifier is `app.fuwanote`, the committed dev URL is still `http://localhost:1460`, and the HMR port is 1461.
2. `npm run verify` in `app/` (`svelte-check`, `vitest run`, `vite build`)
3. `cargo +stable test` in the sibling `fuwa-core/rust` (this is the localhost pairing run, including a format that does not match)
4. `npm run build:syncd` in `app/` (Tauri will not compile until `src-tauri/binaries/fuwa-syncd-<triple>` exists), then `cargo +stable check` in `app/src-tauri`

Edition 2024 needs rustc 1.85 or newer (`rustup toolchain install stable`). If stable is older or missing, `verify` stops. It does not substitute another harness. Run `verify` with the dev server stopped so the production build is not racing the dev server. `baselines.md` records measured runs of `npm run verify`.

The dev server does not sync. `canSync()` is false outside the installed app, and Settings says "Sync works in the app on your phone and PC." A verification run does not open a socket from the page. The socket proof is the fuwa-core test `p2p::tests::same_format_pairs_on_localhost_and_a_different_format_exchanges_nothing`. There is no phone on this machine. That real-device path stays unrun.

## When the app changes

Run `/maintain-verification-skill` so the map stays honest. That pass edits this skill, not product code.
