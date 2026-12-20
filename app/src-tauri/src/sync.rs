//! The app's side of syncing over Wi-Fi (fuwa_core::p2p does the networking). The page drives it:
//!
//! On the PC, while "Pair a phone" is open or once a phone is paired, the PC listens. When a phone connects,
//! the PC's page is asked by event and answers with `sync_reply`:
//!   "fuwa-sync-pair"   {id, name}  → "yes" / "no"         (Pair with this phone?)
//!   "fuwa-sync-begin"  {id}        → the synced data JSON (or "" if it can't right now)
//!   "fuwa-sync-merged" {id, data}  → "ok" once applied and saved
//!   "fuwa-sync-done"   {id, ok, files}
//!
//! On the phone: `sync_pair_link` / `sync_pair_code`, then for each sync `sync_open` (gets the PC's data and
//! the shared base), the page merges (sync.ts), `sync_send` sends the result, the page saves it, and
//! `sync_finish` marks it as shared and swaps pictures and sounds.

use fuwa_core::p2p;
use serde_json::json;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::mpsc;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

fn sync_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("sync"))
}

fn media_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join(fuwa_core::mine::FOLDER))
}

/// A phone's name, from the page (the phone's model), shown to the device it pairs or syncs with.
fn phone_name() -> &'static Mutex<String> {
    static N: OnceLock<Mutex<String>> = OnceLock::new();
    N.get_or_init(|| Mutex::new("Phone".into()))
}

/// This device's name as the others see it: the computer's name on a PC, the phone's model on a phone.
fn my_name() -> String {
    if cfg!(mobile) {
        phone_name().lock().unwrap().clone()
    } else {
        pc_name()
    }
}

/// Phone: the page says what this phone is called (its model), for the devices it pairs with.
#[tauri::command]
pub fn sync_set_name(name: String) {
    let n: String = name.chars().filter(|c| !c.is_control()).take(40).collect();
    if n.trim().is_empty() || !cfg!(mobile) {
        return;
    }
    *phone_name().lock().unwrap() = n.clone();
    if let Some(st) = host().lock().unwrap().as_ref() {
        st.set_name(&n);
    }
}

/// This computer's name, shown on the phone ("Pair with Desk-PC?").
fn pc_name() -> String {
    let n = std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_default();
    let n: String = n.chars().filter(|c| !c.is_control()).take(40).collect();
    if n.trim().is_empty() { "PC".into() } else { n }
}

/* ---------- waiting for the page's answer ---------- */

fn waiters() -> &'static Mutex<HashMap<&'static str, mpsc::Sender<String>>> {
    static W: OnceLock<Mutex<HashMap<&'static str, mpsc::Sender<String>>>> = OnceLock::new();
    W.get_or_init(Default::default)
}

/// Tell the page something and wait for its answer (None on timeout).
fn ask(app: &AppHandle, kind: &'static str, event: &str, payload: serde_json::Value, wait: Duration) -> Option<String> {
    let (tx, rx) = mpsc::channel();
    waiters().lock().unwrap().insert(kind, tx);
    let _ = app.emit(event, payload);
    let got = rx.recv_timeout(wait).ok();
    waiters().lock().unwrap().remove(kind);
    got
}

/// The page's answer to a "fuwa-sync-*" event. `kind` is "pair", "begin" or "merged".
#[tauri::command]
pub fn sync_reply(kind: String, value: String) {
    if let Some(tx) = waiters().lock().unwrap().remove(kind.as_str()) {
        let _ = tx.send(value);
    }
}

struct PageHost(AppHandle);

impl p2p::Host for PageHost {
    fn pair_request(&self, id: &str, name: &str) -> bool {
        #[cfg(desktop)]
        if let Some(w) = self.0.get_webview_window("main") {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
        }
        ask(
            &self.0,
            "pair",
            "fuwa-sync-pair",
            json!({"id": id, "name": name}),
            Duration::from_secs(90),
        )
        .as_deref()
            == Some("yes")
    }
    fn begin(&self, id: &str) -> Option<String> {
        ask(&self.0, "begin", "fuwa-sync-begin", json!({"id": id}), Duration::from_secs(15)).filter(|d| !d.is_empty())
    }
    fn merged(&self, id: &str, data: String) -> bool {
        ask(
            &self.0,
            "merged",
            "fuwa-sync-merged",
            json!({"id": id, "data": data}),
            Duration::from_secs(15),
        )
        .as_deref()
            == Some("ok")
    }
    fn done(&self, id: &str, ok: bool, files: usize) {
        let _ = self.0.emit("fuwa-sync-done", json!({"id": id, "ok": ok, "files": files}));
    }
    fn phone_app(&self) -> Option<PathBuf> {
        fuwa_core::update::phone_app()
    }
}

/* ---------- the PC listening ---------- */

fn host() -> &'static Mutex<Option<Arc<p2p::HostState>>> {
    static H: OnceLock<Mutex<Option<Arc<p2p::HostState>>>> = OnceLock::new();
    H.get_or_init(Default::default)
}

/// Start listening, if not already. Done when pairing starts, and at start-up once a device is paired, so the
/// network port is only opened by people who use sync. Phones listen too (while the app runs), so two phones
/// can pair and sync with each other.
fn ensure_host(app: &AppHandle) -> Result<Arc<p2p::HostState>, String> {
    let mut h = host().lock().unwrap();
    if let Some(st) = h.as_ref() {
        return Ok(st.clone());
    }
    let dir = sync_dir(app)?;
    let keys = p2p::keys(&dir)?;
    let id = keys.id();
    let st = p2p::host_state(dir, media_dir(app)?, my_name());
    let port = p2p::listen(st.clone(), Arc::new(PageHost(app.clone())), keys, fuwa_core::app().tcp_port)?;
    let _ = p2p::answer_discovery(st.clone(), id, port);
    *h = Some(st.clone());
    Ok(st)
}

/// Use the key already on this computer when this app has none, and share the trusted list.
/// An existing `identity.key` is kept, so devices already paired with this app still match.
fn adopt(app: &AppHandle) {
    let Ok(dir) = sync_dir(app) else { return };
    let Some(root) = fuwa_core::shared_folder() else { return };
    let _ = fuwa_core::share::adopt_keys(&dir, &root);
    let _ = fuwa_core::share::share_peers(&dir, &root);
    let Ok(data) = app.path().app_data_dir() else { return };
    let _ = fuwa_core::share::pull_bundle(&root, &data);
    if let Ok(bytes) = std::fs::read(data.join("state.json")) {
        let _ = fuwa_core::share::register_bundle(&root, "fuwa-note", "Fuwa Note", &bytes);
    }
}

/// At start-up: share keys, then listen if a device is already paired. No socket until then.
pub fn start(app: &AppHandle) {
    adopt(app);
    if let Some(root) = fuwa_core::shared_folder() {
        let _ = fuwa_core::share::ensure_background_default(&root);
        #[cfg(target_os = "android")]
        if fuwa_core::share::background_enabled(&root) {
            android_background(app, true);
        }
        apply_startup();
    }
    let Ok(dir) = sync_dir(app) else { return };
    if !p2p::peers(&dir).is_empty() {
        let _ = ensure_host(app);
    }
}

/// After a pairing: copy trusted devices both ways, and register this app's notes for a new phone.
#[tauri::command]
pub fn sync_after_pair(app: AppHandle) {
    adopt(&app);
    if let Some(root) = fuwa_core::shared_folder() {
        let _ = fuwa_core::share::ensure_background_default(&root);
        #[cfg(target_os = "android")]
        if fuwa_core::share::background_enabled(&root) {
            android_background(&app, true);
        }
        apply_startup();
    }
}

/// "Pair a phone": the QR code, the code and how long it lasts.
#[tauri::command(async)]
pub fn sync_offer(app: AppHandle) -> Result<p2p::PairOffer, String> {
    let st = ensure_host(&app)?;
    st.offer(&p2p::keys(&sync_dir(&app)?)?)
}

#[tauri::command]
pub fn sync_offer_cancel() {
    if let Some(st) = host().lock().unwrap().as_ref() {
        st.cancel_offer();
    }
}

/* ---------- both ---------- */

#[derive(serde::Serialize)]
pub struct Me {
    id: String,
    name: String,
    /// This app's version and the shape of its synced data (lib.rs SYNC_FORMAT).
    version: &'static str,
    format: u64,
}

#[tauri::command(async)]
pub fn sync_me(app: AppHandle) -> Result<Me, String> {
    Ok(Me {
        id: p2p::keys(&sync_dir(&app)?)?.id(),
        name: my_name(),
        version: fuwa_core::app().version,
        format: fuwa_core::app().format,
    })
}

#[tauri::command(async)]
pub fn sync_peers(app: AppHandle) -> Result<Vec<p2p::Peer>, String> {
    Ok(p2p::peers(&sync_dir(&app)?))
}

/// Unpair. The other device can no longer connect with its saved key.
#[tauri::command(async)]
pub fn sync_forget(app: AppHandle, id: String) -> Result<(), String> {
    p2p::forget(&sync_dir(&app)?, &id)
}

/* ---------- the phone ---------- */

#[derive(serde::Serialize)]
pub struct LinkInfo {
    name: String,
    host: String,
    /// "phone" when another phone showed the code, "" for a PC.
    kind: String,
}

/// What a scanned link says, to show "Pair with <PC>?" before connecting. None if it isn't a pairing link.
#[tauri::command]
pub fn sync_read_link(link: String) -> Option<LinkInfo> {
    p2p::parse_link(&link).map(|t| LinkInfo {
        name: if !t.name.is_empty() {
            t.name
        } else if t.kind == "phone" {
            "Phone".into()
        } else {
            "PC".into()
        },
        host: t.host,
        kind: t.kind,
    })
}

fn clean_name(name: &str) -> String {
    let n: String = name.chars().filter(|c| !c.is_control()).take(40).collect();
    if n.trim().is_empty() { "Phone".into() } else { n }
}

/// Pair from a scanned QR link. Waits while the PC's person answers.
#[tauri::command(async)]
pub fn sync_pair_link(app: AppHandle, link: String, name: String) -> Result<p2p::Peer, String> {
    let t = p2p::parse_link(&link).ok_or("That isn't a Fuwa Note pairing code.")?;
    let dir = sync_dir(&app)?;
    let peer = p2p::pair(&dir, &p2p::keys(&dir)?, &t, &clean_name(&name))?;
    adopt(&app);
    Ok(peer)
}

/// Pair from the 6 digits typed in by hand (finds the PC showing a code on this network).
#[tauri::command(async)]
pub fn sync_pair_code(app: AppHandle, code: String, name: String) -> Result<p2p::Peer, String> {
    let dir = sync_dir(&app)?;
    let peer = p2p::pair_code(&dir, &p2p::keys(&dir)?, code.trim(), &clean_name(&name))?;
    adopt(&app);
    Ok(peer)
}

fn session() -> &'static Mutex<Option<p2p::Session>> {
    static S: OnceLock<Mutex<Option<p2p::Session>>> = OnceLock::new();
    S.get_or_init(Default::default)
}

/// Start a sync: the PC's data and the shared base, for the page to merge.
#[tauri::command(async)]
pub fn sync_open(
    app: AppHandle,
    id: String,
    allow_tailnet: Option<bool>,
) -> Result<p2p::Opened, String> {
    if let Some(old) = session().lock().unwrap().take() {
        p2p::cancel(old);
    }
    let dir = sync_dir(&app)?;
    let keys = p2p::keys(&dir)?;
    let (s, opened) = if allow_tailnet == Some(true) {
        p2p::open_with_tailnet(&dir, &keys, &id)?
    } else {
        p2p::open(&dir, &keys, &id)?
    };
    *session().lock().unwrap() = Some(s);
    Ok(opened)
}

/// Send the merged data. When this succeeds the PC has it; the page then applies and saves it here.
#[tauri::command(async)]
pub fn sync_send(merged: String) -> Result<(), String> {
    let mut g = session().lock().unwrap();
    let s = g.as_mut().ok_or("The sync was interrupted. Try again.")?;
    let r = p2p::send_merged(s, &merged);
    if r.is_err() {
        *g = None;
    }
    r
}

/// Once the page has saved the merged data: remember it as shared, and swap pictures and sounds.
/// `wanted`: every media key it uses. Returns how many files moved.
#[tauri::command(async)]
pub fn sync_finish(app: AppHandle, merged: String, wanted: Vec<String>) -> Result<usize, String> {
    let s = session().lock().unwrap().take().ok_or("The sync was interrupted. Try again.")?;
    let keys = media_keys(&merged, &wanted);
    p2p::finish(&sync_dir(&app)?, &media_dir(&app)?, s, &merged, &keys)
}

/// Media keys named in the merged notes, plus any the page listed. Tombstones are skipped.
fn media_keys(merged: &str, wanted: &[String]) -> Vec<String> {
    let mut keys: Vec<String> = wanted.iter().filter(|k| k.starts_with("nte:")).cloned().collect();
    let Ok(v) = serde_json::from_str::<serde_json::Value>(merged) else {
        return keys;
    };
    let Some(lines) = v.get("lines").and_then(|x| x.as_array()) else {
        return keys;
    };
    for line in lines {
        if line.get("gone").and_then(|g| g.as_bool()) == Some(true) {
            continue;
        }
        let Some(ms) = line.get("m").and_then(|m| m.as_array()) else {
            continue;
        };
        for m in ms {
            for field in ["key", "poster"] {
                if let Some(k) = m.get(field).and_then(|x| x.as_str()) {
                    if k.starts_with("nte:") && !keys.iter().any(|e| e == k) {
                        keys.push(k.to_string());
                    }
                }
            }
        }
    }
    keys
}

/// Phone: "Update" from a paired PC that has a newer Fuwa Note (the same as Fuwa Focus). Copies the phone app the
/// PC offers into this app's cache, sending "fuwa-sync-update" {got, total} as it arrives, and returns where it
/// is (the page then asks Android to install it).
#[tauri::command(async)]
pub fn sync_get_update(app: AppHandle, id: String) -> Result<String, String> {
    let dir = sync_dir(&app)?;
    let out = app
        .path()
        .app_cache_dir()
        .map_err(|e| e.to_string())?
        .join("updates")
        .join("fuwa-note.apk");
    let _ = std::fs::remove_file(&out);
    let a = app.clone();
    let last = std::sync::atomic::AtomicU64::new(0);
    p2p::get_update(&dir, &p2p::keys(&dir)?, &id, &out, |got, total| {
        use std::sync::atomic::Ordering::Relaxed;
        // About every 1%: enough for a smooth bar without flooding the page.
        if got == total || got >= last.load(Relaxed) + total / 100 {
            last.store(got, Relaxed);
            let _ = a.emit("fuwa-sync-update", json!({"got": got, "total": total}));
        }
    })?;
    Ok(out.to_string_lossy().into_owned())
}

/// PC: copy a checked installer a paired phone saved. Core checks SHA256SUMS.txt and its .minisig.
#[tauri::command(async)]
pub fn sync_get_pc_update(app: AppHandle, id: String) -> Result<String, String> {
    let dir = sync_dir(&app)?;
    let a = app.clone();
    let path = p2p::get_setup(&dir, &p2p::keys(&dir)?, &id, |got, total| {
        let _ = a.emit("fuwa-sync-pc-update", json!({"got": got, "total": total}));
    })?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn sync_cancel() {
    if let Some(s) = session().lock().unwrap().take() {
        p2p::cancel(s);
    }
}

/// Forget a lost device so a later introduction cannot put it back. Pairing it with a code clears that.
#[tauri::command(async)]
pub fn sync_revoke(app: AppHandle, id: String) -> Result<(), String> {
    p2p::revoke(&sync_dir(&app)?, &id)
}

/// Whether background sync is on. Defaults on when this computer has paired devices unless opted out.
#[tauri::command]
pub fn sync_background() -> bool {
    fuwa_core::shared_folder().is_some_and(|root| fuwa_core::share::background_enabled(&root))
}

/// Turn background sync on or off. Nothing is scheduled while it is off, and no notification is posted.
#[tauri::command]
pub fn sync_set_background(app: AppHandle, on: bool) -> Result<(), String> {
    let root = fuwa_core::shared_folder().ok_or("No home folder for sync settings.")?;
    fuwa_core::share::set_background(&root, on)?;
    apply_startup();
    #[cfg(target_os = "android")]
    android_background(&app, on);
    let _ = app;
    Ok(())
}

/// Register `fuwa-syncd` beside this exe, or `"<app>" --fuwa-background` when that file is missing.
/// Removes the entry when background sync is off. Off Windows this does not start a process.
pub fn apply_startup() {
    let Some(root) = fuwa_core::shared_folder() else { return };
    let Ok(exe) = std::env::current_exe() else { return };
    let _ = fuwa_core::syncd::apply_windows_startup(&root, &exe, fuwa_core::app().slug);
}

/// Notes the background helper wrote, so the Sync page can show them. Nothing from the notes themselves.
#[tauri::command]
pub fn sync_history(app: AppHandle) -> Vec<fuwa_core::syncd::Note> {
    app.path()
        .app_data_dir()
        .ok()
        .map(|dir| fuwa_core::syncd::read_history(&dir.join("sync")))
        .unwrap_or_default()
}

/// Android: the page's bridge calls BackgroundSync.setEnabled. No notification.
#[cfg(target_os = "android")]
fn android_background(app: &AppHandle, on: bool) {
    if let Some(w) = app.get_webview_window("main") {
        let flag = if on { "true" } else { "false" };
        let _ = w.eval(format!("window.FuwaBackground&&window.FuwaBackground.setEnabled({flag})"));
    }
}

#[tauri::command]
pub fn sync_tailnet_address(app: AppHandle, id: String) -> Result<Option<String>, String> {
    Ok(p2p::tailnet_address(&sync_dir(&app)?, &id))
}

#[tauri::command]
pub fn sync_set_tailnet_address(
    app: AppHandle,
    id: String,
    address: Option<String>,
) -> Result<(), String> {
    p2p::set_tailnet_address(&sync_dir(&app)?, &id, address.as_deref())
}

/// Remember a hotspot or USB address. A public address is refused and is not stored.
#[tauri::command]
pub fn sync_remember_direct(app: AppHandle, host: String) -> Result<String, String> {
    fuwa_core::near::remember_direct(&sync_dir(&app)?, &host)
}

/// Pair at an address the person typed, with the 6-digit code.
#[tauri::command(async)]
pub fn sync_pair_at(app: AppHandle, host: String, code: String, name: String) -> Result<p2p::Peer, String> {
    let dir = sync_dir(&app)?;
    let peer = p2p::pair_at(&dir, &p2p::keys(&dir)?, &host, code.trim(), &clean_name(&name))?;
    adopt(&app);
    Ok(peer)
}

#[derive(serde::Serialize)]
pub struct AwayInfo {
    on: bool,
    path: String,
}

/// The away-from-home folder. Off until a folder on this device is chosen.
#[tauri::command]
pub fn sync_away(app: AppHandle) -> Result<AwayInfo, String> {
    let dir = sync_dir(&app)?;
    let path = fuwa_core::away::folder_label(&dir);
    Ok(AwayInfo {
        on: fuwa_core::away::enabled(&dir),
        path,
    })
}

/// `path` null turns the folder off. Nothing is uploaded.
#[tauri::command]
pub fn sync_set_away(app: AppHandle, path: Option<String>) -> Result<(), String> {
    fuwa_core::away::set_folder(&sync_dir(&app)?, path.as_deref())
}

#[derive(serde::Serialize)]
pub struct AwayPart {
    id: String,
    data: String,
}

/// Documents other paired devices left in the folder. Empty when the switch is off.
#[tauri::command]
pub fn sync_away_collect(app: AppHandle) -> Result<Vec<AwayPart>, String> {
    let dir = sync_dir(&app)?;
    let id = p2p::keys(&dir)?.id();
    let parts = fuwa_core::away::collect(&dir, &id)?;
    Ok(parts
        .into_iter()
        .filter_map(|(id, bytes)| String::from_utf8(bytes).ok().map(|data| AwayPart { id, data }))
        .collect())
}

/// Leave this device's document in the folder, as ciphertext. Pictures stay on the direct link.
#[tauri::command]
pub fn sync_away_publish(app: AppHandle, data: String) -> Result<(), String> {
    let dir = sync_dir(&app)?;
    let id = p2p::keys(&dir)?.id();
    fuwa_core::away::publish_mine(&dir, &id, data.as_bytes())
}

#[tauri::command]
pub fn sync_away_foreign(app: AppHandle) -> Result<usize, String> {
    let dir = sync_dir(&app)?;
    let id = p2p::keys(&dir)?.id();
    Ok(fuwa_core::away::foreign_locked_count(&dir, &id))
}

#[tauri::command]
pub fn sync_pick_away_folder(_app: AppHandle) -> Result<Option<String>, String> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = _app;
        Err("Pick the folder from the Sync page.".into())
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        Ok(rfd::FileDialog::new()
            .set_title("Away folder")
            .pick_folder()
            .map(|p| p.to_string_lossy().into_owned()))
    }
}

#[derive(serde::Serialize)]
pub struct AwayKeyExport {
    text: String,
    qr: String,
}

#[tauri::command]
pub fn sync_away_key_export(app: AppHandle, passphrase: String) -> Result<AwayKeyExport, String> {
    let dir = sync_dir(&app)?;
    let text = fuwa_core::away::export_key_code(&dir, &passphrase)?;
    let qr = fuwa_core::away::key_export_qr(&text)?;
    Ok(AwayKeyExport { text, qr })
}

#[tauri::command]
pub fn sync_away_key_import(app: AppHandle, passphrase: String, text: String) -> Result<(), String> {
    fuwa_core::away::import_key_code(&sync_dir(&app)?, &passphrase, &text)
}

#[tauri::command]
pub fn sync_away_snapshots(app: AppHandle, keep: usize) -> Result<(), String> {
    fuwa_core::away::set_snapshot_keep(&sync_dir(&app)?, keep)
}
