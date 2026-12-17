# Changelog

## Unreleased

## [0.4.7] - 2026-12-17

- Fixed the local network address used for six-digit discovery and QR pairing on Linux and Android. If discovery fails, enter the six digits and the local address shown alongside them.
- Android 17 asks for local network access when you start pairing or sync. Allow it on your trusted Wi-Fi network.

## [0.4.6] - 2026-12-16

- **Away folder on Android with Google Drive.** The folder is written in a way Google Drive accepts, and if it still can't be written, the Sync status now shows the real reason instead of "unknown error". If it says the folder permission was lost, pick the folder again (fuwa-core#65).

## [0.4.5] - 2026-12-16

- **Fixed: on Android, a problem with the away folder could close the app shortly after opening when the away folder was on.** Now the app stays open, and the away folder just reports that it could not be used (fuwa-core#63).

## 0.4.4 (16 December 2026)

- **The away folder now actually syncs.** It writes after every save, after syncing on your Wi-Fi, every few minutes, and as soon as you pick the folder. Everything is encrypted before it leaves your device.
- **One Fuwa folder for every app.** Pick your Drive "Fuwa" folder once, and each app uses its own subfolder (focus, plan, note, cards).
- **Choose folder on PC.** There is a "Choose folder" button on the computer now.
- **Same key code on both devices.** Export the code on one device and import it on the other, with the same passphrase.

## 0.4.3 (15 December 2026)

- **Away folder, optional and off by default.** Pick a folder, for example one in Google Drive, and your devices can sync through it when they are not on the same Wi‑Fi. Everything is encrypted on your device before it is written to the folder, so the folder only ever holds encrypted files. To add a new device, export the key code on a device that already uses the folder and enter it on the new one (core 0.12.1, fuwa-core#58).

## 0.4.2 (15 December 2026)

- **Fuwa Hub.** Fuwa Hub on your PC can add lines to today's page and show a summary through a local command inbox (fuwa-core 0.12.1). Nothing leaves your devices, and you can turn it off in Settings.
- **Android (sideload APK only, no Play Store).** Permissions reviewed for sideloading: notifications are asked for on Android 13+, and background sync declares network-state access.
- Background sync is on by default when you already have paired devices.
- Sync format is **3**. Merging always goes through fuwa-core version vectors (format 2's wall-time-only path is gone). Existing lines are stamped on load without losing data. A device still on format 2 pauses until it updates; two updated copies sync, and format 2 ↔ 3 still works when both sides send `compat` (fuwa-core 0.8+).
- First-run onboarding: **Start fresh**, **Restore a backup**, or **Sync from my other device** before the note page opens. Sync pairs on your Wi‑Fi (the same flow as Settings) and only offers other **Fuwa Note** devices. Nothing is written to disk until you finish, so an empty page is not duplicated on sync.

## 0.4.1 (6 December 2026)

The first release since 0.3.3. It includes the sync work and the status-bar fix below, plus checked updates and a background helper that syncs on its own.

- **Quiet sync.** Paired devices sync by themselves when they can see each other. There is no sync notification. Nothing is uploaded.
- **Several devices.** A line keeps a version vector. A clock set to the wrong year cannot hide an edit it never saw, and a delete stays deleted. Notes saved by an older Fuwa Note still merge. An older app that has not been updated pauses until it updates, then both sync again.
- **Sync page.** Undo a large sync, a short history that stays on this device, removing a lost device, a hotspot or USB address, and an away-from-home folder (off until you choose one).
- **Background sync.** Off until you turn it on. On Android, an inexact alarm about every 30 minutes, only on Wi-Fi. On Windows, Fuwa Note registers `fuwa-syncd` beside the app. It syncs once with paired devices on this network, or with the encrypted folder when that is on and nothing nearby answers, then it exits. While the switch is off it does not read your notes and does not open a connection. There is no notification.
- **Checked updates.** An installer from a paired phone, or one you download, is kept only when `SHA256SUMS.txt` matches the file and that checksum file is signed by Fuwa Note's release key. A signature from any other key is refused. The installer is not opened until you ask.
- **Clear of the status bar** (Android). The page sits below the status bar and above the gesture bar.
- **Experimental MCP** on the desktop, off until Settings turns it on. It listens only on 127.0.0.1.
- Sync format is 2.

## 0.4.0 (6 December 2026)

- **Quiet sync.** Paired devices sync by themselves when they can see each other. There is no sync notification.
- **Several devices.** A line keeps a version vector. A clock set to the wrong year cannot hide an edit it never saw, and a delete stays deleted. Notes saved by an older Fuwa Note still merge. An older app that has not been updated pauses until it updates, then both sync again.
- **Sync page.** Undo a large sync, a short history that stays on this device, background sync (off until you turn it on), removing a lost device, a hotspot or USB address, and an away-from-home folder (off until you choose one). Nothing is uploaded.
- **Background.** On Android, an inexact alarm about every 30 minutes, only on Wi-Fi, and only after the switch is on. No notification. On Windows, a logon task named `fuwa-syncd` is registered only after that switch is on. It leaves a wake mark and does not open a connection.
- **Phone to PC.** A paired phone can offer this PC an update, and this PC can fetch a release. The install is refused until a release public key exists. No key is created or committed.
- **Experimental MCP** on the desktop, off until Settings turns it on. It listens only on 127.0.0.1.
- Sync format is 2.

## 0.3.4 (6 December 2026)

- **Clear of the status bar** (Android). The page sits below the status bar and above the gesture bar, so the flower, the date and the lines are not tucked under them.

## 0.3.3 (2 December 2026)

- Fixed: the app opens again on Android. 0.3.2 closed itself the moment it was launched.

## 0.3.2 (1 December 2026)

- **Home-screen widgets** (Android). Three to pick from: **Today's page** (today's lines with their pins and
  photos; the biggest size shows big photos big), **Pinned** (your pinned lines with their days) and **Quick write**
  (✿ Write opens a new line with the keyboard up; the camera button takes a photo straight onto today's page).
  They follow the app's light/dark choice.
- **Unpin from the Pinned page.** Swipe a pin left to unpin it, the same swipe that pins a line. Swiping left on
  the empty part of the page still goes back.
- **Select all on the Pinned page** (Ctrl+A or the right-click menu) now takes just the pins, not the day page
  under it.
- **Saving and syncing** now use the same shared code as the other Fuwa apps. The sync format is still 1, so a
  paired Note on 0.3.1 can keep syncing at the address it already has.
- **Updating this PC** and building a release now follow the same steps as the other Fuwa apps.

## 0.3.1 (27 November 2026)

- **Swipes swapped.** Swipe a line to the left to pin or unpin it. Swipe right on a page for the Pinned page, and
  left to come back. On the PC: Alt+← opens the Pinned page, Alt+→ comes back.

## 0.3.0 (27 November 2026)

- **Pinned lines.** The pin on the keyboard bar (or Ctrl+P on the PC) pins the line you're typing in, and so does swiping a
  line to the right (again to unpin); it gets a small pin at its end. Swipe left on a page (Alt+→ or a sideways touchpad swipe on the PC) for the Pinned page:
  every pinned line with its day. Tap one to open its day. Swipe right, or go back, to return.
- **Backup.** Settings → Backup makes one file with every note, photo and video, to send or save. Restore a
  backup… adds its notes back: anything missing (or deleted since) returns, and nothing here is wiped.
- **Export as text.** Settings → Export as text gives every day's words as Markdown or plain text.
- **Select all on the PC.** Ctrl+A after clicking beside the page, and Select all in the right-click menu, now
  select the whole page too.
- **Updates between devices, like Fuwa Focus**: when a paired device has a newer Fuwa Note, a line at the top of
  the page says so, with **Update** and **Later** (an older one elsewhere: **OK**). A phone gets the update straight
  from a paired PC that has it, over Wi-Fi; the PC with the project folder rebuilds itself. Settings shows which
  device has which version.
- **Scan a code** on a phone opens the camera to scan another device's pairing code.

## 0.2.0 (26 November 2026)

- **Select all selects the whole page.** Ctrl+A, or "Select all" in the phone's text menu, now selects every line
  of the day, not just the one being typed in. Copy and Share give all the words, one line each; typing, pasting,
  Cut or Delete replace the whole page. Holding a word still selects inside its own line, as before. Tapping
  anywhere goes back to normal with the caret where you tapped.
- **Phone-to-phone sync.** On a phone, Settings → Pair a device now has **Show a code**: a QR code and 6 digits for
  another phone to scan or type. Phones answer sync while the app is open, so every device syncs with whichever
  others are on the Wi-Fi, and notes travel across all of them like a mesh. Paired devices show a phone or a
  computer for what they are.
- **Windows app**, built and installed with **Install Fuwa Note.bat** (a small window shows the steps). On the PC
  where the project folder is, ⚙ → Updates rebuilds and reinstalls it when the code changes, like Fuwa Focus.
- **Build Fuwa Note** (build-all.bat): the Windows installer and the signed APK in `release\<version>\`, with
  SHA256SUMS.txt; make-release.bat publishes both.
- **What's new**: after an update, a little card shows what changed, once per device (like Fuwa Focus).
- Less explaining text when pairing.

## 0.1.0 (25 November 2026)

The first Fuwa Note.

- One page a day: the ✿, the date, and plain-text lines. A new page starts at midnight.
- Hold the ✿ for past days (only days with notes); open and edit any of them, "back to today" to return.
- Settings (⚙ in past days): Sync, and Light or dark (follows the device by default).
- Photos from the camera button on the keyboard bar (the bar only shows while the keyboard is up). Small at the
  end of a line with words, full width on an empty line. Full-screen view, with Remove.
- Sync with a paired PC on the same Wi-Fi, the same way as Fuwa Focus (QR code or 6 digits; no server).
