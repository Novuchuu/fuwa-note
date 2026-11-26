# Changelog

## 0.2.0 (26 November 2026)

- **Select all selects the whole page.** Ctrl+A, or "Select all" in the phone's text menu, now selects every line
  of the day, not just the one being typed in. Copy and Share give all the words, one line each; typing, pasting,
  Cut or Delete replace the whole page. Holding a word still selects inside its own line, as before. Tapping
  anywhere goes back to normal with the caret where you tapped.
- **Phone-to-phone sync.** On a phone, Settings → Pair a device now has **Show a code**: a QR code and 6 digits for
  another phone to scan or type. Phones answer sync while the app is open, so every device syncs with whichever
  others are on the Wi-Fi, and notes travel across all of them like a mesh. Paired devices show a phone or a
  computer for what they are.
- **Updates between devices, like Fuwa Focus**: when a paired device has a newer Fuwa Note, a line at the top of
  the page says so, with **Update** and **Later** (an older one elsewhere: **OK**). A phone gets the update straight
  from a paired PC that has it, over Wi-Fi; the PC with the project folder rebuilds itself. Settings shows which
  device has which version.
- **Scan a code** on a phone opens the camera to scan another device's pairing code.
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
