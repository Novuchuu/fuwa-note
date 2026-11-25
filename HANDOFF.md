# Fuwa Note: where things stand (25 November 2026)

Written so that anyone picking this up, you or an assistant, can carry on without the earlier chats.
The designs are on the "One-page notes app – 6 designs" canvas (rows P1, M4/M5c/R1 and S1–S4 are what was built).

## State

| Piece | State |
| --- | --- |
| Page (SvelteKit 5 + TypeScript) | Built. Type check clean, 19 page tests and the production build pass. Typing, Enter/Backspace, paste, reload, past days, editing a past day, photos small/big, a video with its still picture, the full-screen viewer, removing, light/dark and the back gesture were all tried in Chrome at phone size. |
| Native (Rust, Tauri 2) | Compiles (Linux desktop check). 19 Rust tests pass, including pairing and a full sync with photos between two devices on this machine. |
| Android | The project (`app/src-tauri/gen/android`) is Fuwa Focus's, renamed to `app.fuwanote` and stripped down. **Not built yet**: run `build-apk.bat`. `RecentMedia.kt` (the photo row) is new and has never been compiled, so a Kotlin slip is the most likely first error. |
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
- **Photos and videos** (`MediaBar.svelte`, `media.svelte.ts`, `RecentMedia.kt`, `mine.rs`):
  - The rule: added to a line with words → small square at its end; added to an empty line → full width (`big`).
  - Phone row: `RecentMedia.kt` asks Android for photo access, lists the newest 30 with thumbnails, and copies a picked
    one into the app's cache (photos re-saved as JPEG ≤ 2560 px, so HEIC works). Rust `mine_adopt` moves it into
    `mine/`. Videos get a still picture (first frame) made in the page.
  - "All photos" and the camera use the normal file picker; photos are re-saved as WebP ≤ 2560 px.
  - Files no line uses are deleted when the app opens (`clearUnused`).
- **Sync** (`sync.ts`, `syncRun.svelte.ts`, `p2p.rs`, `sync.rs`): Fuwa Focus's pairing and transport. Combining is
  per line: the newest `ed` wins, a deletion wins a tie. The phone syncs on open, on coming back, every 3 minutes,
  and 20 s after a change; the PC answers. Anything typed during a sync is kept (the result is combined again with the
  notes as they are when it lands). Light/dark is never synced.

## Try next

1. `build-apk.bat`, install on the phone, and go through: type, Enter, Backspace, hold the ✿, a past day, the photo
   row (allow access), a video, full screen, dark mode.
2. `build-desktop.bat`, pair the phone with the PC, write on one, check the other.
3. If Android 14+ "limited access" is chosen, check that "Choose more" lets you add photos to the selection.
4. A home-screen widget or quick "new note" shortcut could come later; the app is deliberately tiny until then.

## Rules the code follows (same as Fuwa Focus)

- Saved data and anything from another device is untrusted: it goes through `sanitize()`.
- No network except sync with a paired device on the same Wi-Fi. No `{@html}` except the pairing QR code, which
  comes from the app itself and is checked before it's shown.
- Anything that needs the native shell goes through `native.ts` and does nothing in a plain browser.
- Run `npm run verify` in `app/` before building either app.
