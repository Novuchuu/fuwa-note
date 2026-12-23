<p align="center">
  <img src="app/app-icon.png" width="96" height="96" alt="Fuwa Note icon">
</p>

<h1 align="center">Fuwa Note</h1>

<p align="center">
  <strong>One soft page of notes a day.</strong><br>
  Open it, write, close it — Fuwa Focus's quiet little sibling.
</p>

<p align="center">
  <img src="docs/images/note-today.png" width="320" alt="Fuwa Note on today's page: groceries, a pinned lab reminder, and a wifi note">
</p>

<p align="center">
  <sub>Local-first · No account · Your notes stay on your devices</sub>
</p>

---

## ✿ What is this?

Fuwa Note is a **local-first** daily notebook from the [Fuwa](https://github.com/Novuchuu) suite. Everything lives on your phone and PC — no cloud backend, no telemetry, no sign-in. The only network it ever uses is **optional Wi‑Fi sync between your own devices** (and checking verified updates the same way other Fuwa apps do).

Each calendar day gets one gentle page:

- **✿ + today's date** at the top, your notes underneath — one plain-text line each. A fresh page appears at midnight.
- **Hold ✿** to browse past days (only days you actually wrote on). Tap a day to read or edit it; **back to today** brings you home.
- While you're on a past day, **⚙** opens **Settings** (sync and light / dark).
- **Swipe right** (or **Alt+←** on desktop) for **Pinned** — every pinned line across all days, without cluttering today's sheet.
- On mobile, a bar above the keyboard has **camera** and **Done**. Photos on a line with words sit as a small square at the end; on an empty line they go full width. Tap a picture to view or remove it.

<p align="center">
  <img src="docs/images/note-pins.png" width="280" alt="Pinned page with a lab deadline line">
  &nbsp;&nbsp;
  <img src="docs/images/note-dark.png" width="280" alt="The same notes in dark mode">
</p>

### Sync (your devices only)

Sync works like Fuwa Focus: **pair once** by scanning the PC's QR code with the phone camera (or typing the six digits), then the two stay in sync on the **same Wi‑Fi** while the app is open on both. No server in the middle — just your machines talking on the LAN.

---

## 📲 Install & run

### Android

1. Double-click **`build-apk.bat`** on Windows (Fuwa's usual build host).
2. Install **`apk\fuwa-note-latest.apk`** on your phone.

The first APK build creates Fuwa Note's signing key in **`signing\`**. **Back up that folder** — every update must be signed with the same key.

### Windows (desktop)

- **`Install Fuwa Note.bat`** — build and install the desktop app.
- **`Update desktop app.bat`** — rebuild and reinstall after you pull changes.

### Try the page in a browser

Good for a quick look at the UI (not a full substitute for the installed app):

```bash
cd app
npm install
npm run dev
```

Open **http://localhost:1460**. Sync and some phone-only bits are disabled there; photos you add last until you reload the page.

---

## 🛠 Building from source

You need what the other Fuwa apps need: **Node.js**, **Rust**, and **Android Studio** (Java, Android SDK, NDK) for APKs.

Clone **[fuwa-core](https://github.com/Novuchuu/fuwa-core)** next to this repo — the app imports shared UI and Rust from there.

Before shipping a change on either platform:

```bash
cd app
npm run verify
```

That runs type-check, tests, and a production build.

### Linux (Nix / NixOS)

This repo includes a root **`flake.nix`**. You need flakes enabled and access to the **fuwa-core** input (`nix.settings.access-tokens = "github.com=<token>"`, or `git+ssh://git@github.com/Novuchuu/fuwa-core`).

```bash
nix run github:Novuchuu/fuwa-note          # after the flake is published
# or from a clone:
nix build .#fuwa-note && ./result/bin/fuwa-note
```

On NixOS: add the flake, apply `inputs.fuwa-note.overlays.default` to nixpkgs, then `programs.fuwa-note.enable = true;` via `inputs.fuwa-note.nixosModules.default`. Home Manager can import `homeManagerModules.default` instead.

While fuwa-core's Linux flake is still landing, you can override the input:

```bash
nix build --override-input fuwa-core 'git+https://github.com/Novuchuu/fuwa-core?ref=cursor/nix-linux-flake-d6fc' .#fuwa-note
```

The wrapped desktop build sets `WEBKIT_DISABLE_DMABUF_RENDERER=1` by default (helps WebKit on many NVIDIA + Wayland setups).

---

## 🔌 Ports & ids

Note's dev server uses **http://localhost:1460** so Plan can keep **1430**. Dev and Hub do not sync. When `TAURI_DEV_HOST` is set, Note's HMR port is **1461**.

| App   | Identifier            | Dev URL              | Sync TCP | Discovery |
| ----- | --------------------- | -------------------- | -------- | --------- |
| Focus | `app.fuwafocus`       | http://localhost:1420 | 47321    | 47322     |
| Plan  | `com.novuchuu.fuwaplan` | http://localhost:1430 | 47323    | 47324     |
| Dev   | `app.fuwadev`         | http://localhost:1440 | none     | none      |
| Hub   | `app.fuwahub`         | http://localhost:1450 | none     | none      |
| Note  | `app.fuwanote`        | http://localhost:1460 | 47331    | 47332     |
| Cards | `app.fuwacards`       | http://localhost:1470 | 47325    | 47326     |

---

## 📁 What's in this repo

| Path | Role |
| ---- | ---- |
| `build-apk.bat` | Build and sign the Android APK into `apk\` |
| `Install Fuwa Note.bat` | Build and install the Windows app |
| `Update desktop app.bat` | Rebuild and reinstall after code changes |
| `app\` | SvelteKit UI (`src\`), Tauri shell (`src-tauri\`), generated Android project |
| `docs\images\` | README screenshots |
| `signing\`, `apk\` | Local build output — not committed |

---

<p align="center">
  Made with care in the Fuwa family · notes that stay yours ✿
</p>