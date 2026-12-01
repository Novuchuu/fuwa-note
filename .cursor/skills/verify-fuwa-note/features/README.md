# Fuwa Note verification map

This directory is the maintained source for verifying what a person can do in Fuwa Note. Read the index before driving the app, then use the matching feature file as the recipe.

## Baseline preconditions

- Launch Note with `control-note.mjs launch` so the page is `http://localhost:1460/` and the profile is a new directory under `$TMPDIR/fuwa-note-verify/data`.
- The daily data dir (`app.fuwanote`) must be unchanged. `control-note.mjs doctor` reports `dailyUntouched: true`.
- A fresh profile does not show What's new. The page marks this version as seen before drawing the sheet, and launch waits until `fuwa-note` contains `"news":"0.3.2"`. Today's page then has one empty `Note` field and no photo.
- Never drive an instance that was not started by this verification run. Port 1460 is exclusive. If it is taken, launch fails and leaves that process alone.

## Driving conventions

- Start every recipe from the baseline state unless its preconditions say otherwise.
- Prefer ARIA roles and accessible names. The commands are `control-note.mjs browser …` as written in each feature.
- Treat every command as literal. Keep quoted names and flags unchanged.
- Paths are relative to the fuwa-note repo root.
- The helper is `.cursor/skills/verify-fuwa-note/bin/control-note.mjs`.
- Do not remove proof artifacts during cleanup.

## Proof and skip reporting

- Capture the user action and the resulting state, not only the final screen.
- UI proof includes an aria snapshot (with `document-title: Fuwa Note`) and a screenshot.
- A saved line is also proved by the `fuwa-note` storage JSON in the isolated profile, read again after reload.
- Record the feature id with the artifacts.
- Report an unreachable path with the command that failed and the unmet precondition.
- Do not report a skipped entry point as verified through a different path.

## Feature entry contract

Each feature file starts with an H1 and one paragraph. It then uses exactly four H2 sections in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with control-note`, `Gotchas`.

## Features

- [Write a note](./write-note.md) types today's line and shows the same words after reload.
- [Add a photo](./photo.md) puts a picture on the line. The dev page keeps the pixels for the session. The media key is what reload keeps.
- [Pinned](./pins.md) opens the pinned lines.
- [Past days](./past-days.md) opens earlier days and Settings.
- [Sync](./sync.md) pairs another Fuwa Note on the same Wi-Fi. The dev page cannot do this. Localhost pairing is a fuwa-core test. No phone is attached.
