//! The app's side of syncing over Wi-Fi (fuwa_core::p2p does the networking). The page drives it:
//!
//! On the PC, while "Pair a phone" is open or once a phone is paired, the PC listens. When a phone connects,
//! the PC's page is asked by event and answers with `sync_reply`:
//!   "fuwanote-sync-pair"   {id, name}  → "yes" / "no"         (Pair with this phone?)
//!   "fuwanote-sync-begin"  {id}        → the synced data JSON (or "" if it can't right now)
//!   "fuwanote-sync-merged" {id, data}  → "ok" once applied and saved
//!   "fuwanote-sync-done"   {id, ok, files}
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
    if cfg!(mobile) { phone_name().lock().unwrap().clone() } else { pc_name() }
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
    let n = std::env::var("COMPUTERNAME").or_else(|_| std::env::var("HOSTNAME")).unwrap_or_default();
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

/// The page's answer to a "fuwanote-sync-*" event. `kind` is "pair", "begin" or "merged".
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
        ask(&self.0, "pair", "fuwanote-sync-pair", json!({"id": id, "name": name}), Duration::from_secs(90)).as_deref() == Some("yes")
    }
    fn begin(&self, id: &str) -> Option<String> {
        ask(&self.0, "begin", "fuwanote-sync-begin", json!({"id": id}), Duration::from_secs(15)).filter(|d| !d.is_empty())
    }
    fn merged(&self, id: &str, data: String) -> bool {
        ask(&self.0, "merged", "fuwanote-sync-merged", json!({"id": id, "data": data}), Duration::from_secs(15)).as_deref() == Some("ok")
    }
    fn done(&self, id: &str, ok: bool, files: usize) {
        let _ = self.0.emit("fuwanote-sync-done", json!({"id": id, "ok": ok, "files": files}));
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

/// At start-up: listen if a device is already paired.
pub fn start(app: &AppHandle) {
    let Ok(dir) = sync_dir(app) else { return };
    if !p2p::peers(&dir).is_empty() {
        let _ = ensure_host(app);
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
    Ok(Me { id: p2p::keys(&sync_dir(&app)?)?.id(), name: my_name(), version: fuwa_core::app().version, format: fuwa_core::app().format })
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
        name: if !t.name.is_empty() { t.name } else if t.kind == "phone" { "Phone".into() } else { "PC".into() },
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
    p2p::pair(&dir, &p2p::keys(&dir)?, &t, &clean_name(&name))
}

/// Pair from the 6 digits typed in by hand (finds the PC showing a code on this network).
#[tauri::command(async)]
pub fn sync_pair_code(app: AppHandle, code: String, name: String) -> Result<p2p::Peer, String> {
    let dir = sync_dir(&app)?;
    p2p::pair_code(&dir, &p2p::keys(&dir)?, code.trim(), &clean_name(&name))
}

fn session() -> &'static Mutex<Option<p2p::Session>> {
    static S: OnceLock<Mutex<Option<p2p::Session>>> = OnceLock::new();
    S.get_or_init(Default::default)
}

/// Start a sync: the PC's data and the shared base, for the page to merge.
#[tauri::command(async)]
pub fn sync_open(app: AppHandle, id: String) -> Result<p2p::Opened, String> {
    if let Some(old) = session().lock().unwrap().take() {
        p2p::cancel(old);
    }
    let dir = sync_dir(&app)?;
    let (s, opened) = p2p::open(&dir, &p2p::keys(&dir)?, &id)?;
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
    p2p::finish(&sync_dir(&app)?, &media_dir(&app)?, s, &merged, &wanted)
}

/// Phone: "Update" from a paired PC that has a newer Fuwa Note (the same as Fuwa Focus). Copies the phone app the
/// PC offers into this app's cache, sending "fuwanote-sync-update" {got, total} as it arrives, and returns where it
/// is (the page then asks Android to install it).
#[tauri::command(async)]
pub fn sync_get_update(app: AppHandle, id: String) -> Result<String, String> {
    let dir = sync_dir(&app)?;
    let out = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("updates").join("fuwa-note.apk");
    let _ = std::fs::remove_file(&out);
    let a = app.clone();
    let last = std::sync::atomic::AtomicU64::new(0);
    p2p::get_update(&dir, &p2p::keys(&dir)?, &id, &out, |got, total| {
        use std::sync::atomic::Ordering::Relaxed;
        // About every 1%: enough for a smooth bar without flooding the page.
        if got == total || got >= last.load(Relaxed) + total / 100 {
            last.store(got, Relaxed);
            let _ = a.emit("fuwanote-sync-update", json!({"got": got, "total": total}));
        }
    })?;
    Ok(out.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn sync_cancel() {
    if let Some(s) = session().lock().unwrap().take() {
        p2p::cancel(s);
    }
}
