# Add a photo

While a line is being edited on the PC, `Add a photo` opens the file picker and puts the picture on that line. A line that already has words gets a small photo. The dev page shows the pixels immediately. After reload, the line still names the photo. The pixels themselves are not in `localStorage`.

## Sub-features

- `photo-add` puts the fixture picture on the line that has words.
- `photo-shown` shows a `Photo` button whose image has a non-zero width before reload.
- `photo-stored` keeps that photo's media key on the line after reload.

## How to get to it (user POV)

- Focus a line that has words. The bar shows `Add a photo`, `Pin this line`, and `Done`.
- Choose `Add a photo` and pick a picture.

## Driving it with control-note

Preconditions:

- `control-note.mjs doctor` is ok.
- A line already contains `Ferry at 9` (see [Write a note](./write-note.md)). The `Note` field for that line is focused, so `Add a photo` is on screen. On the PC the bar shows whenever a line is being edited (`MediaBar.svelte`, `keyboard || !phone`).

- **Pick the fixture.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser file --role button --name "Add a photo" --exact --value .cursor/skills/verify-fuwa-note/fixtures/note.png`.
- **See the photo.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser wait --role button --name "Photo" --exact` and `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser pixels`. `naturalWidth` is greater than 0.
- **Capture it.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser screenshot --path .cursor/skills/verify-fuwa-note/evidence/photo/before-reload.png --role button --name "Photo" --exact` and `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser storage --key fuwa-note --contains "Ferry at 9" --path .cursor/skills/verify-fuwa-note/evidence/photo/storage-before.json`. The line's `media` has one key starting with `nte:` and kind `image/webp`. `--exact` is required. Without it, `Photo` also matches `Add a photo`.
- **Reload.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser reload`.
- **The note and the key remain.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser wait --text "Ferry at 9"` and `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser storage --key fuwa-note --contains "nte:" --path .cursor/skills/verify-fuwa-note/evidence/photo/storage-after.json`. The media key matches the file from before the reload.
- **Pixels after reload.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser pixels` and `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser screenshot --path .cursor/skills/verify-fuwa-note/evidence/photo/after-reload.png`. Record `naturalWidth`. On this dev page it is 0. That is the session file store, not a missing line.

## Gotchas

- `Add a photo` is absent until a line is focused. Click the `Note` field that holds the words first. A role query for `Photo` without `--exact` also matches `Add a photo`.
- The fixture must stay inside `.cursor/skills/verify-fuwa-note/`. The command refuses any other path.
- The page re-encodes the picture as WebP. The stored kind is `image/webp`, not `image/png`.
- A photo on an empty line is full width and the caret moves to a new line. This journey uses a line that already has words, so the photo stays small and the words stay put.
- In the browser, `media.svelte.ts` keeps the bytes in a `Map` for the session. Reload clears that map. The installed app reads the same key back from `mine/`. This harness does not launch the installed app, so it cannot show the pixels after reload. Do not treat a blank photo after reload as a failed text save.
- `control-note.mjs doctor` must still report `dailyUntouched: true`.
