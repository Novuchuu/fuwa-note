# Fuwa Note: where things stand (25 November 2026)

Written so that anyone picking this up, you or an assistant, can carry on without the earlier chats.
The designs are on the "One-page notes app – 6 designs" canvas (rows P1, M4/M5c/R1 and S1–S4 are what was built).

## State

| Piece | State |
| --- | --- |
| Page (SvelteKit 5 + TypeScript) | Built. Type check clean, 19 page tests and the production build pass. Typing, Enter/Backspace, paste, reload, past days, editing a past day, photos small/big, a video with its still picture, the full-screen viewer, removing, light/dark and the back gesture were all tried in Chrome at phone size. |
| Native (Rust, Tauri 2) | Compiles (Linux desktop check). 19 Rust tests pass, including pairing and a full sync with photos between two devices on this machine. |
| Android | The project (`app/src-tauri/gen/android`) is Fuwa Focus's, renamed to `app.fuwanote` and stripped down. Builds and signs with `build-apk.bat` (first built 25 Nov 2026; the key is in `signing\`, not in git). |
| Windows app | Not built yet: `build-desktop.bat`. |
| Sync between real devices | Not tried yet. Same code as Fuwa Focus, with its own link scheme (`fuwanote://`) and ports (TCP 47331, UDP 47332), so both apps can be paired at once. |

## How it works

- **Notes** (`app/src/lib/store.svelte.ts`, `types.ts`): one flat list of lines, each with its day ("2026-11-25"), an
  order number `o`, plain text `x`, photos/videos `m`, and `ed` (last change). A deleted line stays as a `gone` marker
  so the deletion syncs. Saved as `state.json` in the app's data folder (`state.rs`, from Fuwa Focus: never
  half-written). Everything read from disk or another device goes through `sanitize()` / `cleanLines()`.
- **Editing** (`Lines.svelte`): each line is a textarea. Enter splits at the caret, Backspace at the start joins the
  line above, pasted line breaks become lines. After the last line there's always an empty "ghost" line that already
  has its future id, so typing into it never moves the keyboard. Empty lines are tidied away when the caret leaves.
- **Past days** (`Flower.svelte`, `Menu.svelte`): holding the ✿ for 0.6 s fills a ring, then the panel slides up.
- **Photos** (`MediaBar.svelte`, `media.svelte.ts`, `mine.rs`):
  - The bar only shows while the keyboard is up (the page is clearly shorter than its tallest at that width);
    putting the keyboard away also takes the caret out of the line. It has the camera and Done.
  - The rule: taken on a line with words → small square at its end; on an empty line → full width (`big`).
  - Photos are re-saved as WebP ≤ 2560 px. Videos (only from sync for now) get a still picture (first frame).
  - Files no line uses are deleted when the app opens (`clearUnused`).
  - The earlier row of recent photos (and its photo permission) was removed on 25 Nov 2026 at the user's request.
- **Sync** (`sync.ts`, `syncRun.svelte.ts`, `p2p.rs`, `sync.rs`): Fuwa Focus's pairing and transport. Combining is
  per line: the newest `ed` wins, a deletion wins a tie. The phone syncs on open, on coming back, every 3 minutes,
  and 20 s after a change; the PC answers. Anything typed during a sync is kept (the result is combined again with the
  notes as they are when it lands). Light/dark is never synced.

## Changed on 26 November 2026

- **Select all → whole page** (`Lines.svelte` selectWhole): lines are separate textareas, so on Select all the page
  is shown as one contenteditable block (a DOM copy of the lines, filled in by hand so the keyboard can't trip up
  Svelte), fully selected. copy/cut/paste/beforeinput are handled there; `selectionchange` collapsing goes back to the
  lines with the caret at the tapped spot. Ctrl+A in a line triggers it. On Android, `MainActivity.kt` finds the web
  view's "Select all" menu item (re-hooked every 150 ms while the menu shows, since Chromium rebuilds it) and calls
  `window.fuwaSelectAll()` instead; outside a line it falls back to the normal Select all. **Not tried on a phone
  yet**: check that the Cut/Copy/Paste menu stays up after Select all.
- **UI tests**: `src/uitests/*.uitest.ts` mount components in jsdom with Svelte's browser build
  (`vitest.ui.config.js`); `npm test` runs them after the unit tests.
- **Sync on phones** (same change as Fuwa Focus 26 Nov): `sync::start` runs on phones too; `p2p.rs` hello/paired
  messages carry `port` and `kind`; `Peer.kind`; a peer with port 0 is found by broadcast; `sync_set_name`
  (the phone's model) names a listening phone. Settings.svelte: phones get **Show a code** (same offer view as the
  PC, minus the explaining); a link from a phone carries `&t=phone`. The page answers as host on phones too, refusing (`begin` → '')
  while it's mid-sync itself. Rust test `two_phones_pair_and_either_can_start_a_sync`.

## Changed on 27 November 2026

- **Pins** (`Line.pin`, `setPin`, `pinnedLines` in store; `Pins.svelte`; `swipe.ts`): the pin button on the keyboard
  bar (MediaBar), Ctrl+P in a line, or swiping a line left (touch; `slide*` in Lines.svelte). The Pinned page has no button or dots on purpose: swipe right on the day page
  (touch), a sideways touchpad swipe or Alt+← on the PC (0.3.0 had these the other way round). Onboarding should mention it. A device on an older version
  drops `pin` when it rewrites a line, so update every device.
- **Backup / Export as text** (`backup.ts`, `Backup.svelte`, two cards in Settings that open on tap). Files go out
  through Fuwa Focus's file bridge: `FileBridge.kt` (share menu, or Downloads/Fuwa Note on Android 10+) and
  `files.rs` / `save_file` (PC Downloads). Restoring only adds (see backup.ts). Not tried on a phone yet.
- **Select all on the PC**: Ctrl+A with no line focused, and the right-click menu's Select all (detected as a line
  becoming fully selected right after the context menu opened; PC only).

## Home-screen widgets (27 November 2026, not released yet)

Three Android widgets, built like Fuwa Plan's: the page writes a small summary and the widgets draw it as a picture.
Mockups: project file `note-widgets/options.png` (the person picked all three).

- **Summary** (`src/lib/widgets.ts` → `save_widget` in lib.rs → `widget.json` in the app's data folder): today's
  lines and the pinned lines (text, pin, the first photo's stored name in `mine/`, big, day), plus light/dark. Written
  1.5 s after changes stop, when the app goes to the background, when it opens and at midnight. A sync saves with
  `saveNow` (no change hook), so after a sync the widgets update when the app goes to the background.
- **Drawing** (`NoteWidgets.kt`): `TodayWidget`, `PinsWidget`, `WriteWidget`, each a `picture()` drawn on a Canvas
  with the app's fonts (Latin-only TTFs in `assets/fonts`, made from the @fontsource files, SIL OFL). Photos are read
  straight from `mine/` and shrunk. If the summary is from an earlier day, Today's page shows the new date, empty.
  Quick write is one picture cut in two ImageViews (`w_write.xml`) so Write and the camera are separate taps.
- **Taps** (`WidgetLinks.kt`): each opens MainActivity with `app.fuwanote.WIDGET.<today|pins|write|camera>`; the
  page takes it once (`takeWidgetAsk`, `fromWidget` in +page.svelte). A web page can't open the camera without a
  tap inside it, so the camera button runs the phone's camera app from Kotlin (`TakePicture` into the cache, no
  camera permission), and the page gets the photo once as an upright JPEG ≤ 2560 px (`widgetPhoto`) and puts it on
  a new line, big. "Write" focuses the last line and asks Android for the keyboard (`showKeyboard`).
- The drawing was checked by rendering it off-phone with Robolectric's real Android graphics; not tried on a
  phone yet. Add a "What's new" entry for the widgets at release time.

## Building, updating on this PC, releases (all the same as Fuwa Focus)

- **`Install Fuwa Note.bat`** / **`Update desktop app.bat`** / ⚙ → Updates (PC only, when the project folder is
  there: `src-tauri/src/update.rs`): `tools/updater.ps1`, a small window that builds the Windows installer, installs it
  over the old copy and reopens the app. Log: `tools/last-update-log.txt`. Console version: `tools/install-plain.bat`.
- **`build-all.bat`** (double-click: the build window `tools/builder.ps1`, which also makes the "Build Fuwa Note" and
  "Update Fuwa Note on this PC" shortcuts): Windows installer + signed APK into `release\<version>\` with SHA256SUMS.txt.
  `tools/bump-version.py <version>` sets the version everywhere.

Double-click **`make-release.bat`**: it gets `main` from GitHub, builds both with `build-all.bat`, writes the notes from this version's CHANGELOG section (`tools/release-notes.ps1`) and, after asking,
publishes `v<version>` with `fuwa-note-<version>.apk` and `SHA256SUMS.txt`. Bump the version first (app/package.json,
package-lock.json, src-tauri/tauri.conf.json, Cargo.toml) and add a `## <version> (date)` section to CHANGELOG.md.

## Try next

1. Install the APK on the phone and go through: type, Enter, Backspace, hold the ✿, a past day, the camera,
   full screen, dark mode.
2. `build-desktop.bat`, pair the phone with the PC, write on one, check the other.
4. A home-screen widget or quick "new note" shortcut could come later; the app is deliberately tiny until then.

## Rules the code follows (same as Fuwa Focus)

- Saved data and anything from another device is untrusted: it goes through `sanitize()`.
- No network except sync with a paired device on the same Wi-Fi. No `{@html}` except the pairing QR code, which
  comes from the app itself and is checked before it's shown.
- Anything that needs the native shell goes through `native.ts` and does nothing in a plain browser.
- Run `npm run verify` in `app/` before building either app.
