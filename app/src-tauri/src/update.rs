//! "Update from source", for the copy installed on the PC where the project folder lives.
//!
//! The project folder's location is fixed when the app is compiled. If that folder (with its updater script)
//! is still there, Settings offers to rebuild and reinstall from it. On any other PC the folder does not
//! exist, so the option never appears. Nothing here touches the network.

use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

#[derive(serde::Serialize)]
pub struct UpdateInfo {
    /// The project folder is present, so updating from it is possible.
    pub available: bool,
    /// The source has changed since this copy was built.
    pub newer: bool,
    /// When this copy was built and when the source last changed, in seconds since 1970.
    pub built: u64,
    pub changed: u64,
}

/// The top project folder (the one holding `app` and `tools`), if it is still where it was at build time.
pub(crate) fn project_root() -> Option<PathBuf> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).parent()?.parent()?.to_path_buf();
    root.join("tools").join("updater.ps1").is_file().then_some(root)
}

fn modified(path: &Path) -> u64 {
    std::fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Newest file time under a folder, a few levels deep.
fn newest(dir: &Path, depth: u8) -> u64 {
    let Ok(entries) = std::fs::read_dir(dir) else { return 0 };
    let mut best = 0;
    for entry in entries.flatten() {
        let path = entry.path();
        let time = if path.is_dir() {
            if depth == 0 { 0 } else { newest(&path, depth - 1) }
        } else {
            modified(&path)
        };
        best = best.max(time);
    }
    best
}

pub fn info() -> UpdateInfo {
    let Some(root) = project_root() else {
        return UpdateInfo {
            available: false,
            newer: false,
            built: 0,
            changed: 0,
        };
    };
    let app = root.join("app");
    let built = std::env::current_exe().map(|p| modified(&p)).unwrap_or(0);
    let mut changed = 0;
    for dir in ["src", "static", "src-tauri/src", "src-tauri/capabilities"] {
        changed = changed.max(newest(&app.join(dir), 6));
    }
    for file in ["package.json", "src-tauri/tauri.conf.json", "src-tauri/Cargo.toml"] {
        changed = changed.max(modified(&app.join(file)));
    }
    UpdateInfo {
        available: true,
        newer: built > 0 && changed > built + 5,
        built,
        changed,
    }
}

/// Open the updater window (tools/updater.ps1). It rebuilds the app, installs it and opens it again.
pub fn start() -> bool {
    let Some(root) = project_root() else { return false };
    let script = root.join("tools").join("updater.ps1");
    let mut cmd = std::process::Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File"])
        .arg(&script);
    #[cfg(windows)]
    {
        /* CREATE_NO_WINDOW: no console flashes up; the updater draws its own window. */
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    cmd.spawn().is_ok()
}

/// The phone app this PC can hand to a paired phone ("Update", fuwa_core::p2p), the same as Fuwa Focus:
/// `apk/fuwa-note-latest.apk` in the project folder, but only when build-apk.bat noted that it is this same version.
pub fn phone_app() -> Option<PathBuf> {
    let apk = project_root()?.join("apk");
    let version = std::fs::read_to_string(apk.join("fuwa-note-latest.version")).ok()?;
    (version.trim() == env!("CARGO_PKG_VERSION")).then(|| apk.join("fuwa-note-latest.apk")).filter(|p| p.is_file())
}
