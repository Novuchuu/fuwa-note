package app.fuwanote

import android.app.Activity
import android.os.Build
import android.os.SystemClock
import android.view.View
import android.view.ViewTreeObserver
import android.webkit.JavascriptInterface

/**
 * Opening the app: Android shows its opening screen (the app's icon) until the app draws its first picture.
 * The web view would otherwise draw an empty page first, a blink of plain background before the timer appears.
 * So the window holds its first drawing until the page says its first picture is ready (appDrawn in native.ts),
 * and opening goes straight from the icon to the timer. It never waits longer than MAX_WAIT_MS, in case the page
 * can't say so (an error, or an older page).
 */
object Launch {
  private const val MAX_WAIT_MS = 2500L
  @Volatile private var drawn = false

  /** Called before the web view is made, so a page from an earlier window can't count as this one's. */
  fun starting() {
    drawn = false
  }

  fun hold(activity: Activity) {
    // Android 12 and later have the opening screen; on older phones the window's background colour shows instead.
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
    val since = SystemClock.uptimeMillis()
    val content = activity.findViewById<View>(android.R.id.content)
    content.viewTreeObserver.addOnPreDrawListener(object : ViewTreeObserver.OnPreDrawListener {
      override fun onPreDraw(): Boolean {
        // Returning false skips this frame; Android asks again on the next one.
        if (!drawn && SystemClock.uptimeMillis() - since < MAX_WAIT_MS) return false
        content.viewTreeObserver.removeOnPreDrawListener(this)
        return true
      }
    })
  }

  class Bridge(private val activity: Activity) {
    @JavascriptInterface
    fun drawn() {
      drawn = true
      activity.runOnUiThread { activity.findViewById<View>(android.R.id.content)?.invalidate() }
    }
  }
}
