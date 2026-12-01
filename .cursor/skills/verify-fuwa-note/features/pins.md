# Pinned

A pinned line shows on the Pinned page as well as on its day. The Pinned page has no button of its own. You open it by swiping right, or with Alt+Left on the PC.

## Sub-features

- `pin-line` pins the line being edited.
- `pin-page` opens the Pinned page and shows that line.

## How to get to it (user POV)

- Focus a line that has words. Choose `Pin this line`, or press Ctrl+P.
- Press Alt+Left. The Pinned page lists the line. Choosing the line goes back to its day.

## Driving it with control-note

Preconditions:

- `control-note.mjs doctor` is ok.
- A line contains words. The `Note` field is focused so `Pin this line` is visible.

- **Pin.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser click --role button --name "Pin this line" --exact`.
- **Open Pinned.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser press --key Alt+ArrowLeft`.
- **See the line.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser wait --text` with the line's words.
- **Stored.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser storage --key fuwa-note --contains "pin" --path .cursor/skills/verify-fuwa-note/evidence/pins/storage.json`. The line has `"pin": true`.

This journey has not been driven in the run that added the skill. Do not mark it passed from the write-note journey.

## Gotchas

- `Pin this line` is disabled until the line has words or a photo (`canPin` in `MediaBar.svelte`).
- Alt+Left is ignored while the past-days sheet or the viewer is open (`openPins` in `+page.svelte`).
- A swipe is the touch path. This harness has no swipe command. Alt+Left is the PC path.
