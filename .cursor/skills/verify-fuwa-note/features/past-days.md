# Past days

Holding the flower opens past days, and the gear on that sheet opens Settings.

## Sub-features

- `hold-flower` opens the past-days sheet.
- `open-settings` opens Settings from that sheet.

## How to get to it (user POV)

- Hold `Hold for past days` until the ring finishes (about 0.6s). The sheet is named `Past days`.
- Choose `Settings`. The sheet is then named `Settings`.
- `Back to past days` returns to the days. `Close` leaves the sheet.

## Driving it with control-note

Preconditions:

- `control-note.mjs doctor` is ok.
- The past-days sheet is not already open.

This harness has `click` and `press`. It has no press-and-hold. A click on `Hold for past days` does not open the sheet. Until the harness can hold a pointer for 0.6s, this journey fails at the first step. Do not open Settings another way and call this feature passed.

## Gotchas

- The hold time is `HOLD_MS` in `Flower.svelte` (600ms). A short click does nothing.
- A day with no notes does not appear in the list. An empty profile can show the sheet with no days.
- Settings on the dev page says "Sync works in the app on your phone and PC." Pairing controls are not shown. See [Sync](./sync.md).
