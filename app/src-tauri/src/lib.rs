//! Fuwa Note's native side. Small on purpose: saving the notes file (state.rs), keeping photos and videos
//! (mine.rs), and syncing with a paired device over Wi-Fi (p2p.rs, sync.rs). The rest is the page (src/).
//! state.rs, mine.rs, p2p.rs and sync.rs come from Fuwa Focus.

use tauri::Manager;

mod mine;
mod p2p;
mod state;
mod sync;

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

/// A name RecentMedia.kt gives a file it copied into `cache/pick/`: letters, digits, `-` and `_`, then a
/// known ending. Anything else is refused, so the page can never point this at another file.
fn pick_name_ok(name: &str) -> bool {
    let Some((stem, ext)) = name.rsplit_once('.') else { return false };
    !stem.is_empty()
        && stem.len() <= 64
        && stem.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
        && ["jpg", "png", "webp", "gif", "mp4", "webm", "mov"].contains(&ext)
}

/// Phone: keep a photo or video picked from the row of recent ones. RecentMedia.kt has already copied it
/// into the app's cache as `pick/<name>`; it is moved into the store under `key`.
#[tauri::command(async)]
fn mine_adopt(app: tauri::AppHandle, key: String, kind: String, name: String) -> Result<Option<u64>, String> {
    if !pick_name_ok(&name) {
        return Err("not a picked file".into());
    }
    let src = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("pick").join(&name);
    let dir = mine_dir(&app)?;
    let parent = dir.parent().unwrap_or(&dir).to_path_buf();
    mine::adopt(&dir, &key, &kind, &src, state::free_space(&parent))?;
    Ok(state::free_space(&parent))
}

/// Delete a stored file for good.
#[tauri::command(async)]
fn mine_del(app: tauri::AppHandle, key: String) -> Result<(), String> {
    mine::del(&mine_dir(&app)?, &key)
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
        // On the PC, listen for a paired phone (only once one is paired; see sync.rs).
        .setup(|app| {
            #[cfg(desktop)]
            sync::start(app.handle());
            #[cfg(mobile)]
            let _ = app;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            sync::sync_reply,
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
            mine_list,
            mine_get,
            mine_put,
            mine_adopt,
            mine_del,
            load_state,
            save_state,
            storage_room
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::pick_name_ok;

    #[test]
    fn pick_names() {
        for ok in ["a1b2c3.jpg", "pick-17_x.mp4", "v.mov"] {
            assert!(pick_name_ok(ok), "{ok}");
        }
        for bad in ["", ".jpg", "../a.jpg", "a/b.jpg", "a.exe", "a.jpg.exe", "a b.jpg", "a\\b.mp4"] {
            assert!(!pick_name_ok(bad), "{bad}");
        }
    }
}
