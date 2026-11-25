package app.fuwanote

import android.annotation.SuppressLint
import android.content.Intent
import android.os.Bundle
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    // Fuwa Note: keep the opening screen up until the page has drawn (Launch.kt).
    Launch.starting()
    super.onCreate(savedInstanceState)
    Launch.hold(this)
    // Opened from the PC's pairing QR code (PairLinks.kt).
    PairLinks.take(intent)
  }

  // A pairing link while the app is already open.
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    PairLinks.take(intent)
  }

  // Android's answer to "Allow Fuwa Note to access photos and videos?" (RecentMedia.kt).
  @Deprecated("Still called; the page only needs to know the question was answered.")
  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    RecentMedia.answered(requestCode)
  }

  // The page's bridges. The web view only loads the app's own pages.
  @SuppressLint("JavascriptInterface")
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    webView.addJavascriptInterface(PairLinks.Bridge(), "FuwaPair")
    webView.addJavascriptInterface(Launch.Bridge(this), "FuwaLaunch")
    webView.addJavascriptInterface(RecentMedia.Bridge(this), "FuwaRecent")
  }
}
