# Fuwa Note

One soft page of notes a day. Open it, write, close it. Fuwa Focus's quiet little sibling.

- The ✿ and today's date at the top, your notes under them, one plain-text line each. A new page starts at midnight.
- **Hold the ✿** to see past days (only days you wrote something on). Tap one to open it; you can edit it too.
  "back to today" brings you home.
- The **⚙** in past days opens Settings: **Sync** and **Light or dark** (follows the device unless you pick one).
- While the keyboard is up, a bar sits on it with the **camera** and Done. A photo taken on a line with words is a
  small square at the end of the line; on an empty line, it's full width. Tap a picture to see it full screen (or
  remove it).
- **Sync** works like Fuwa Focus's: pair once by scanning the PC's QR code with the phone's camera (or typing its 6
  digits), then the two sync on the same Wi-Fi while the app is open on both. No server, no account.

## Building

You need what Fuwa Focus needs: Node.js, Rust, and Android Studio (for Java, the Android SDK and the NDK).

- **Phone:** double-click `build-apk.bat`. The APK lands in `apk\fuwa-note-latest.apk`. The first build makes Fuwa
  Note's own signing key in `signing\`: **back that folder up**, because every update must be signed with the same key.
- **PC:** double-click `Install Fuwa Note.bat` to build and install it, or `Update desktop app.bat` after the code changes.
- **Trying the page in a browser:** `cd app`, `npm install`, `npm run dev`, then open http://localhost:1460
  (no sync and no recent-photos row there; photos you add last until you reload).

Before building either app after a change: `cd app` then `npm run verify` (type check, tests, build).

### Linux (Nix / NixOS)

This repo has a root `flake.nix`. You need flakes (`nix-command` + `flakes` in `nix.conf`) and access to the private **fuwa-core** input (`nix.settings.access-tokens = "github.com=<token>"`, or `git+ssh://git@github.com/Novuchuu/fuwa-core`).

```bash
nix run github:Novuchuu/fuwa-note          # after publishing the flake
# or from a clone:
nix build .#fuwa-note && ./result/bin/fuwa-note
```

In your NixOS config, add the flake, apply `inputs.fuwa-note.overlays.default` to nixpkgs, then `programs.fuwa-note.enable = true;` via `inputs.fuwa-note.nixosModules.default`. Home Manager can import `homeManagerModules.default` instead.

While fuwa-core’s Linux flake is still landing, override the input:  
`nix build --override-input fuwa-core 'git+https://github.com/Novuchuu/fuwa-core?ref=cursor/nix-linux-flake-d6fc' .#fuwa-note`.

The wrapped app sets `WEBKIT_DISABLE_DMABUF_RENDERER=1` by default (helps WebKit on many NVIDIA + Wayland setups).

## Ports and ids

Note's dev server is http://localhost:1460 so Plan can keep http://localhost:1430. Dev and Hub do not sync. When `TAURI_DEV_HOST` is set, Note's HMR port is 1461.

| App | Identifier | Dev URL | Sync TCP | Discovery |
| --- | --- | --- | --- | --- |
| Focus | `app.fuwafocus` | http://localhost:1420 | 47321 | 47322 |
| Plan | `com.novuchuu.fuwaplan` | http://localhost:1430 | 47323 | 47324 |
| Dev | `app.fuwadev` | http://localhost:1440 | none | none |
| Hub | `app.fuwahub` | http://localhost:1450 | none | none |
| Note | `app.fuwanote` | http://localhost:1460 | 47331 | 47332 |
| Cards | `app.fuwacards` | http://localhost:1470 | 47325 | 47326 |

## What is in this folder

    build-apk.bat            build and sign the Android APK into apk\
    Install Fuwa Note.bat    build and install the Windows app
    Update desktop app.bat   rebuild and reinstall after code changes
    app\                     the app: src\ (the page, Svelte), src-tauri\ (Rust, and the Android project in gen\android)
    signing\, apk\           made by build-apk.bat; never in git
