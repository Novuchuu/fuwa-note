//! Fuwa Note's native side. Saving, photos and Wi-Fi sync are the shared `fuwa-core` crate (next to this app).
//! This file keeps the commands the page calls, including the home-screen widget summary.

use tauri::Manager;

mod files;
mod sync;

/// The shape of the synced notes (src/lib/sync.ts). Bumped when lines keep a version vector (`_fuwa`).
/// An older app does not send `compat`, so it pauses until it updates. Two copies of this app still sync.
pub const SYNC_FORMAT: u64 = 2;

/// The saved notes, read once at start. None on a first start.
#[tauri::command(async)]
fn load_state(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fuwa_core::state::read(&dir)
}

/// Save the notes. Runs off the main thread. A save is never left half-written.
/// Returns the space left on the device afterwards (bytes; None if unknown).
#[tauri::command(async)]
fn save_state(app: tauri::AppHandle, data: String) -> Result<Option<u64>, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fuwa_core::state::write(&dir, &data)?;
    Ok(fuwa_core::state::free_space(&dir))
}

/// Space left on the device where the notes live (bytes; None if unknown).
#[tauri::command(async)]
fn storage_room(app: tauri::AppHandle) -> Option<u64> {
    let dir = app.path().app_data_dir().ok()?;
    fuwa_core::state::free_space(&dir)
}

/// Whether this copy can update itself from the project folder on this PC, and whether there is anything new.
#[tauri::command]
fn update_info() -> fuwa_core::update::UpdateInfo {
    fuwa_core::update::info()
}

/// Open the updater window (tools/updater.ps1) and close the app so it can be replaced.
#[tauri::command]
fn update_start(app: tauri::AppHandle) -> bool {
    let started = fuwa_core::update::start();
    if started {
        app.exit(0);
    }
    started
}

/// The home-screen widgets (Android, NoteWidgets.kt) can't read the notes file, so the page hands them a small
/// summary here (src/lib/widgets.ts), inside the app's private data folder. Nothing else reads it.
#[tauri::command(async)]
fn save_widget(app: tauri::AppHandle, data: String) -> Result<(), String> {
    if data.len() > 48 * 1024 {
        return Err("widget data too large".into());
    }
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    // Written next to the old one and then swapped in, so a widget never reads half a file.
    let tmp = dir.join("widget.json.tmp");
    std::fs::write(&tmp, data).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, dir.join("widget.json")).map_err(|e| e.to_string())
}

/// Where photos and videos are kept: `mine/` in the app's private data folder.
fn mine_dir(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join(fuwa_core::mine::FOLDER))
}

/// Every stored photo and video: media key, type and size.
#[tauri::command(async)]
fn mine_list(app: tauri::AppHandle) -> Result<Vec<fuwa_core::mine::Entry>, String> {
    fuwa_core::mine::list(&mine_dir(&app)?)
}

/// One stored file's bytes, sent as raw bytes (not a JSON list of numbers).
#[tauri::command(async)]
fn mine_get(app: tauri::AppHandle, key: String) -> Result<tauri::ipc::Response, String> {
    fuwa_core::mine::get(&mine_dir(&app)?, &key).map(tauri::ipc::Response::new)
}

/// Store a file. The page sends the raw bytes as the body, with the media key and type in the
/// `x-key` and `x-kind` headers. Returns the space left on the device afterwards (None if unknown).
#[tauri::command]
async fn mine_put(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> Result<Option<u64>, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected the file's bytes".into());
    };
    let header = |name: &str| request.headers().get(name).and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    let (key, kind, bytes) = (header("x-key"), header("x-kind"), bytes.clone());
    let dir = mine_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || -> Result<Option<u64>, String> {
        let parent = dir.parent().unwrap_or(&dir).to_path_buf();
        fuwa_core::mine::put(&dir, &key, &kind, &bytes, fuwa_core::state::free_space(&parent))?;
        Ok(fuwa_core::state::free_space(&parent))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Delete a stored file for good.
#[tauri::command(async)]
fn mine_del(app: tauri::AppHandle, key: String) -> Result<(), String> {
    fuwa_core::mine::del(&mine_dir(&app)?, &key)
}

/// PC: save a file the person asked for (a backup or an export) into their Downloads folder, and return where
/// it went. See files.rs. Phones save through the Android bridge (FileBridge.kt) instead.
#[tauri::command(async)]
fn save_file(app: tauri::AppHandle, name: String, data: String) -> Result<String, String> {
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    files::save(&dir, &name, &data).map(|p| p.to_string_lossy().into_owned())
}

/// Show the file save_file last wrote, selected in File Explorer.
#[tauri::command]
fn show_saved() -> bool {
    files::show_last()
}

/* ---------- local MCP (desktop, off until Settings turns it on, 127.0.0.1 only) ---------- */

#[tauri::command]
fn mcp_status() -> fuwa_core::mcp::Status {
    fuwa_core::mcp::status()
}
#[tauri::command]
fn mcp_set(patch: fuwa_core::mcp::Patch) -> Result<fuwa_core::mcp::Status, String> {
    fuwa_core::mcp::apply(patch)
}
#[tauri::command]
fn mcp_disable() -> fuwa_core::mcp::Status {
    fuwa_core::mcp::disable()
}
#[tauri::command]
fn mcp_log() -> Vec<fuwa_core::mcp::LogEntry> {
    fuwa_core::mcp::log()
}

/* ---------- a Windows installer from a paired phone, or from GitHub Releases ---------- */
/* The release public key is not set. Install paths refuse until one exists. No key is created here. */

#[tauri::command(async)]
fn update_fetch_release(app: tauri::AppHandle, version: String) -> Result<String, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("sync");
    let path = fuwa_core::release::fetch(&dir, fuwa_core::release::FetchMode::Install { version })?;
    Ok(path.to_string_lossy().into_owned())
}
#[tauri::command(async)]
fn update_cache_release(app: tauri::AppHandle) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("sync");
    fuwa_core::release::fetch(&dir, fuwa_core::release::FetchMode::CacheThisVersion)?;
    Ok(())
}
#[tauri::command]
fn update_launch(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("sync");
    fuwa_core::release::launch(&dir, std::path::Path::new(&path))
}

fn app_info() -> fuwa_core::AppInfo {
    fuwa_core::AppInfo {
        scheme: "fuwanote",
        slug: "fuwa-note",
        version: env!("CARGO_PKG_VERSION"),
        format: SYNC_FORMAT,
        tcp_port: 47331,
        discovery_port: 47332,
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn sync_identity_is_unchanged() {
        let info = super::app_info();
        assert_eq!(
            (info.scheme, info.slug, info.format, info.tcp_port, info.discovery_port),
            ("fuwanote", "fuwa-note", 2, 47331, 47332)
        );
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    fuwa_core::configure(app_info());
    // The project folder is only on the PC that has the source. A phone's copy was built on Windows, so the
    // baked-in path uses `\`, which is not a folder separator here. Expecting a parent used to abort before
    // the window opened. The reason is printed and updating from source stays off.
    if let Err(e) = fuwa_core::update::set_root_from_manifest(env!("CARGO_MANIFEST_DIR")) {
        eprintln!("Fuwa Note: {e}");
    }
    let builder = tauri::Builder::default();
    // On the PC a second start brings the open window forward instead of opening a second copy (two copies
    // would overwrite each other's notes). Registered first, as the plugin asks.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
        }
    }));
    builder
        // Listen for paired devices (only once one is paired; see sync.rs). Phones too, for phone-to-phone sync.
        .setup(|app| {
            // Desktop only. The server stays off until Settings turns it on, and it binds to 127.0.0.1.
            #[cfg(desktop)]
            fuwa_core::mcp::start();
            sync::start(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            sync::sync_reply,
            sync::sync_set_name,
            sync::sync_offer,
            sync::sync_offer_cancel,
            sync::sync_me,
            sync::sync_peers,
            sync::sync_forget,
            sync::sync_read_link,
            sync::sync_pair_link,
            sync::sync_pair_code,
            sync::sync_open,
            sync::sync_send,
            sync::sync_finish,
            sync::sync_cancel,
            sync::sync_get_update,
            sync::sync_revoke,
            sync::sync_background,
            sync::sync_set_background,
            sync::sync_remember_direct,
            sync::sync_pair_at,
            sync::sync_away,
            sync::sync_set_away,
            sync::sync_away_collect,
            sync::sync_away_publish,
            sync::sync_after_pair,
            sync::sync_take_wake,
            sync::sync_get_pc_update,
            mcp_status,
            mcp_set,
            mcp_disable,
            mcp_log,
            update_fetch_release,
            update_cache_release,
            update_launch,
            mine_list,
            mine_get,
            mine_put,
            mine_del,
            load_state,
            save_state,
            storage_room,
            update_info,
            update_start,
            save_file,
            show_saved,
            save_widget
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
