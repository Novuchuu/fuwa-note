package app.fuwanote

import android.app.Activity
import android.content.Intent
import android.provider.MediaStore
import android.webkit.JavascriptInterface

/*
 * The PC's pairing QR code is a fuwanote://pair?... link. Scanning it with the phone's camera opens the app
 * here; the page asks once with window.FuwaPair.take() and shows "Pair with <PC>?" before connecting
 * (src/lib/native.ts takePairLink). The link is checked again in Rust (p2p.rs parse_link); here it only has to
 * look like one, so nothing else gets through.
 */
object PairLinks {
  private val LINK = Regex("^fuwanote://pair\\?[A-Za-z0-9=&%._~-]{1,400}$")

  @Volatile private var pending: String? = null

  fun take(intent: Intent?) {
    if (intent?.action != Intent.ACTION_VIEW) return
    val link = intent.dataString ?: return
    if (!LINK.matches(link)) return
    pending = link
    /* Handled once: a later restart of the activity must not reopen it. */
    intent.data = null
  }

  /** What the page reads. Empty when there is nothing to do. */
  class Bridge(private val activity: Activity) {
    /** "Scan a code": open the phone's own camera app. Pointed at the code, it opens the link, which comes back here. */
    @JavascriptInterface
    fun openCamera(): Boolean {
      return try {
        activity.startActivity(Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
      } catch (e: Exception) {
        false
      }
    }

    @JavascriptInterface
    fun take(): String {
      val p = pending ?: return ""
      pending = null
      return p
    }
  }
}
