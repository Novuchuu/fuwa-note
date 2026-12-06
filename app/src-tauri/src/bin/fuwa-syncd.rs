//! Quiet background sync. No window. Exits when the pass finishes.
#![cfg_attr(windows, windows_subsystem = "windows")]

const INFO: fuwa_core::AppInfo = fuwa_core::AppInfo {
    scheme: "fuwanote",
    slug: "fuwa-note",
    version: env!("CARGO_PKG_VERSION"),
    format: 2, // SYNC_FORMAT from this app's lib.rs
    tcp_port: 47331,
    discovery_port: 47332,
};

/// The page's list key (`sync.ts`). Lines are the only synced list.
const LISTS: &[&str] = &["lines"];

fn data_dir() -> Option<std::path::PathBuf> {
    fuwa_core::syncd::app_data_dir("app.fuwanote")
}

fn main() {
    fuwa_core::configure(INFO);
    std::process::exit(fuwa_core::syncd::run(fuwa_core::syncd::SyncdConfig {
        app_id: INFO.slug,
        data_dir_resolver: data_dir,
        lists: LISTS,
    }));
}
