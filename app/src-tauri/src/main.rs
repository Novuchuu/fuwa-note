// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // The logon task `fuwa-syncd` runs this only after background sync is turned on.
    // It leaves a wake file and exits. It does not open a window, a socket, or a notification.
    if std::env::args().any(|a| a == "--fuwa-background") {
        if let Some(root) = fuwa_core::shared_folder() {
            let _ = fuwa_core::share::leave_wake(&root);
        }
        return;
    }
    fuwa_note_lib::run()
}
