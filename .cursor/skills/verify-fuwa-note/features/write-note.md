# Write a note

Today's page is one field per line. Typing in the empty field saves that line. After a reload, the same words are still in the field and in the saved notes.

## Sub-features

- `write-line` puts words on today's empty line.
- `write-persist` shows those words again after a reload.
- `write-stored` keeps the words in the isolated profile's `fuwa-note` value.

## How to get to it (user POV)

- Open Fuwa Note. A fresh install does not show What's new. Today's date is under the flower, and the empty line is the `Note` field.

## Driving it with control-note

Preconditions:

- `control-note.mjs doctor` is ok and the page is `http://localhost:1460/`.
- The isolated data dir is the one doctor printed, not the daily data dir.
- No line contains `Ferry at 9`.

- **Focus the line.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser click --role textbox --name "Note" --exact`.
- **Type.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser fill --role textbox --name "Note" --value "Ferry at 9" --exact`.
- **See it.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser wait --text "Ferry at 9"`. After the words land, a second empty `Note` field appears, so a role query for `Note` is no longer one match.
- **Capture the typing.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser screenshot --path .cursor/skills/verify-fuwa-note/evidence/write-note/before-reload.png` and `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser snapshot --aria --path .cursor/skills/verify-fuwa-note/evidence/write-note/before-reload.aria.txt`.
- **Read the saved notes.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser storage --key fuwa-note --contains "Ferry at 9" --path .cursor/skills/verify-fuwa-note/evidence/write-note/storage-before.json`. The JSON has one live line whose `x` is `Ferry at 9`. Do not reload before this succeeds.
- **Reload.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser reload`.
- **Still on the page.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser wait --text "Ferry at 9"`.
- **Still stored.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser storage --key fuwa-note --contains "Ferry at 9" --path .cursor/skills/verify-fuwa-note/evidence/write-note/storage-after.json`. The line's `x` matches the file from before the reload.
- **Proof.** Run `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser screenshot --path .cursor/skills/verify-fuwa-note/evidence/write-note/after-reload.png` and `.cursor/skills/verify-fuwa-note/bin/control-note.mjs browser snapshot --aria --path .cursor/skills/verify-fuwa-note/evidence/write-note/after-reload.aria.txt`. Both name the document `Fuwa Note`. `control-note.mjs doctor` still reports `dailyUntouched: true`.

## Gotchas

- A fresh profile does not show What's new. If `Skip` is visible, the profile is not empty and this journey's preconditions have failed.
- The save is batched, about 300ms (`SAVE_WAIT` in `store.svelte.ts`). `storage` waits for the words. A reload issued before that wait loses the line.
- There is always one empty `Note` field under the last line. After a reload of a single line, one field holds `Ferry at 9` and another is empty. `wait --text` is the check that the words are visible. A role query for `Note` matches both fields.
- The stored text is the line's `x`. A line break typed in the field becomes a new line, so this journey uses one line.
