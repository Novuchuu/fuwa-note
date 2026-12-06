# Sync

Two Fuwa Note apps on the same Wi-Fi pair with a code and then exchange notes. In the installed app the Sync page shows `Show a code`. Sync format is 2. An older Note that does not send `compat` pauses until it updates. Two copies of this version sync, including when one side still has lines saved without a version vector.

## Sub-features

- `pair-code` shows a pairing code on the PC.
- `localhost-pair` pairs two copies on this machine and exchanges one payload when the format matches.
- `format-refuse` pairs, then exchanges nothing when the formats differ.

## How to get to it (user POV)

- Hold the flower, choose `Settings`, and under Sync choose `Pair a phone` (PC) or `Pair a device` (phone).
- The other device scans the code or types the six digits.

## Driving it with control-note

Preconditions:

- The installed app is running, so `canSync()` is true. The dev page at `http://localhost:1460/` is not that app.

On the dev page the journey stops in Settings. The note under Sync is "Sync works in the app on your phone and PC." There is no `Pair a phone` button. Do not report the page as paired.

The socket behavior lives in fuwa-core and is what `control-note.mjs verify` runs:

```
cargo +stable test --manifest-path ../../../fuwa-core/rust/Cargo.toml same_format_pairs_on_localhost_and_a_different_format_exchanges_nothing
```

From `app/src-tauri` the manifest path is `../../../fuwa-core/rust/Cargo.toml`. The test pairs on 127.0.0.1, exchanges a payload when the format matches, and exchanges nothing when the format is one higher. A second test, `versions_are_noted_and_a_different_format_is_refused`, also refuses a different format.

## Gotchas

- No phone is attached to this machine. Phone-to-PC pairing, the camera scan, and a reload of notes on a real device are not run. Record that gap. Do not substitute the dev page.
- Note's format is 2 (`SYNC_FORMAT` in `app/src-tauri/src/lib.rs`). The ports stay 47331 and 47332. The pairing scheme stays `fuwanote`. Changing the ports or the scheme is a failed migration, not a verification tweak.
- The fuwa-core test process sets its own `AppInfo` for the child device. It proves the shared sync code. It does not launch the Fuwa Note window.
