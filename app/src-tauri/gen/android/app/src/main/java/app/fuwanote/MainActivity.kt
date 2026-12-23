package app.fuwanote

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.net.wifi.WifiManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.ActionMode
import android.view.Menu
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import android.webkit.JavascriptInterface
import androidx.appcompat.app.AppCompatActivity
import app.fuwa.core.AwayPicker
import app.fuwa.core.LocalNetworkPermission
import app.fuwa.core.BackgroundSync
import app.fuwa.core.padForSystemBars

class MainActivity : TauriActivity() {
  private val localNetwork = LocalNetworkPermission(this)

  // Sync: many phones drop broadcasts on the Wi-Fi unless an app asks for them. While the app is open it does,
  // so other devices can find this phone (phone-to-phone sync); let go as soon as it's in the background.
  private var wifiLock: WifiManager.MulticastLock? = null

  // "Select all" in the text menu selects the whole page, not just the line being typed in (Lines.svelte
  // selectWhole). The web view rebuilds its menu now and then, so the item is looked for again while it shows.
  private var web: WebView? = null
  private var awayPicker: AwayPicker? = null
  private var textMenu: ActionMode? = null
  private val rehook = Handler(Looper.getMainLooper())

  override fun onActionModeStarted(mode: ActionMode) {
    super.onActionModeStarted(mode)
    if (mode.type != ActionMode.TYPE_FLOATING) return
    textMenu = mode
    hookSelectAll(mode)
  }

  override fun onActionModeFinished(mode: ActionMode) {
    super.onActionModeFinished(mode)
    if (textMenu === mode) {
      textMenu = null
      rehook.removeCallbacksAndMessages(null)
    }
  }

  private fun hookSelectAll(mode: ActionMode) {
    if (textMenu !== mode) return
    val item = selectAllItem(mode.menu)
    item?.setOnMenuItemClickListener {
      val view = web ?: return@setOnMenuItemClickListener false
      // The page swaps in the whole page, selected. The menu stays open (closing it would clear the selection),
      // and follows the new selection: Cut, Copy, Paste and Share then work on the whole page.
      view.evaluateJavascript("window.fuwaSelectAll ? window.fuwaSelectAll() : false") { picked ->
        // Not in a line (the past-days panel, say): select all the usual way.
        if (picked != "true" && textMenu === mode) {
          rehook.removeCallbacksAndMessages(null)
          item.setOnMenuItemClickListener(null)
          mode.menu.performIdentifierAction(item.itemId, 0)
        }
      }
      true
    }
    rehook.postDelayed({ hookSelectAll(mode) }, 150)
  }

  private fun selectAllItem(menu: Menu): android.view.MenuItem? {
    menu.findItem(android.R.id.selectAll)?.let { return it }
    val label = getString(android.R.string.selectAll)
    for (i in 0 until menu.size()) {
      val item = menu.getItem(i)
      if (item.title?.toString().equals(label, ignoreCase = true)) return item
    }
    return null
  }

  override fun onResume() {
    super.onResume()
    try {
      val lock = wifiLock ?: (applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager)
        .createMulticastLock("fuwa-sync").also { it.setReferenceCounted(false); wifiLock = it }
      lock.acquire()
    } catch (_: Exception) {
      // No Wi-Fi here: sync just won't find anything.
    }
  }

  override fun onPause() {
    super.onPause()
    try { wifiLock?.release() } catch (_: Exception) {}
    // The page writes the widgets' summary as it goes to the background (widgets.ts): redraw them.
    try { NoteWidgets.refreshAll(this) } catch (_: Exception) {}
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    // Fuwa Note: keep the opening screen up until the page has drawn (Launch.kt).
    Launch.starting()
    // The home-screen widgets' camera button hands its photo back here (WidgetLinks.kt).
    WidgetLinks.register(this)
    super.onCreate(savedInstanceState)
    // Clear of the status bar, the gesture bar and the keyboard. The page colour stays this app's.
    padForSystemBars()
    Launch.hold(this)
    awayPicker = AwayPicker(this as AppCompatActivity)
    // Opened from the PC's pairing QR code (PairLinks.kt), or from a home-screen widget (WidgetLinks.kt).
    PairLinks.take(intent)
    WidgetLinks.take(this, intent)
    if (BackgroundSync.enabled(this)) BackgroundSync.schedule(this)
  }

  // A pairing link while the app is already open.
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    PairLinks.take(intent)
    WidgetLinks.take(this, intent)
  }

  // The page's bridges. The web view only loads the app's own pages.
  @SuppressLint("JavascriptInterface")
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    localNetwork.attach(webView)
    web = webView
    WidgetLinks.attach(webView)
    // Home-screen widgets (WidgetLinks.kt): what a tapped widget asked for, and the photo its camera took.
    webView.addJavascriptInterface(WidgetLinks.Bridge(this), "FuwaWidget")
    webView.addJavascriptInterface(PairLinks.Bridge(this), "FuwaPair")
    webView.addJavascriptInterface(Launch.Bridge(this), "FuwaLaunch")
    // "Update" from a paired PC (UpdateInstaller.kt): hands a copied update to Android's installer.
    webView.addJavascriptInterface(UpdateInstaller.Bridge(this), "FuwaUpdate")
    // Backups and exports (FileBridge.kt): the share menu, or a file in Downloads/Fuwa Note.
    webView.addJavascriptInterface(FileBridge(this), "FuwaFiles")
    // Background sync's alarm. The page reads due() on resume and clears it after a quiet sync.
    webView.addJavascriptInterface(BackgroundBridge(this), "FuwaBackground")
    awayPicker?.let { webView.addJavascriptInterface(it.js, "FuwaAway") }
  }
}

/** The page and sync_set_background call this. The alarm itself posts no notification. */
class BackgroundBridge(private val context: Context) {
  @JavascriptInterface fun due(): Boolean = BackgroundSync.due(context)

  @JavascriptInterface fun clearDue() {
    BackgroundSync.clearDue(context)
  }

  @JavascriptInterface fun setEnabled(on: Boolean) {
    BackgroundSync.setEnabled(context, on)
  }
}
