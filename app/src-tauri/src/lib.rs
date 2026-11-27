//! Fuwa Note's native side. Small on purpose: saving the notes file (state.rs), keeping photos and videos
//! (mine.rs), saving a backup or an export to Downloads (files.rs), and syncing with a paired device over Wi-Fi (p2p.rs, sync.rs). The rest is the page (src/).
//! state.rs, mine.rs, p2p.rs and sync.rs come from Fuwa Focus.

use tauri::Manager;

mod files;
mod mine;
mod p2p;
mod state;
mod sync;
mod update;

/// The saved notes, read once at start. None on a first start. See state.rs.
#[tauri::command(async)]
fn load_state(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    state::read(&dir)
}

/// Save the notes. Runs off the main thread; state.rs makes sure a save is never half-written.
/// Returns the space left on the device afterwards (bytes; None if unknown).
#[tauri::command(async)]
fn save_state(app: tauri::AppHandle, data: String) -> Result<Option<u64>, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    state::write(&dir, &data)?;
    Ok(state::free_space(&dir))
}

/// Space left on the device where the notes live (bytes; None if unknown).
#[tauri::command(async)]
fn storage_room(app: tauri::AppHandle) -> Option<u64> {
    let dir = app.path().app_data_dir().ok()?;
    state::free_space(&dir)
}

/// Whether this copy can update itself from the project folder on this PC, and whether there is anything new.
/// See update.rs (the same as Fuwa Focus's Settings → Updates).
#[tauri::command]
fn update_info() -> update::UpdateInfo {
    update::info()
}

/// Open the updater window (tools/updater.ps1) and close the app so it can be replaced.
#[tauri::command]
fn update_start(app: tauri::AppHandle) -> bool {
    let started = update::start();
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

/// Where photos and videos are kept: `mine/` in the app's private data folder. See mine.rs.
fn mine_dir(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join(mine::FOLDER))
}

/// Every stored photo and video: media key, type and size.
#[tauri::command(async)]
fn mine_list(app: tauri::AppHandle) -> Result<Vec<mine::Entry>, String> {
    mine::list(&mine_dir(&app)?)
}

/// One stored file's bytes, sent as raw bytes (not a JSON list of numbers).
#[tauri::command(async)]
fn mine_get(app: tauri::AppHandle, key: String) -> Result<tauri::ipc::Response, String> {
    mine::get(&mine_dir(&app)?, &key).map(tauri::ipc::Response::new)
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
        mine::put(&dir, &key, &kind, &bytes, state::free_space(&parent))?;
        Ok(state::free_space(&parent))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Delete a stored file for good.
#[tauri::command(async)]
fn mine_del(app: tauri::AppHandle, key: String) -> Result<(), String> {
    mine::del(&mine_dir(&app)?, &key)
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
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
