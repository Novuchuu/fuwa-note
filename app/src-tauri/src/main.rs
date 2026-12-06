// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // The startup entry runs this when fuwa-syncd.exe is not beside the app.
    // Same quiet pass as the helper: no window, and nothing if background sync is off.
    if std::env::args().any(|arg| arg == "--fuwa-background") {
        std::process::exit(fuwa_note_lib::background_sync());
    }
    fuwa_note_lib::run()
}
