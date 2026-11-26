package app.fuwanote

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.webkit.JavascriptInterface
import androidx.core.content.FileProvider
import java.io.File

/*
 * "Update" from a paired PC (the same as Fuwa Focus): the app copies the phone app from the paired PC into its cache
 * (src-tauri/src/sync.rs sync_get_update), then this hands it to Android's own installer. Android asks the
 * person, and only installs it over this app when it's signed with the same key, so a wrong file can't.
 * Only a file in this app's cache/updates folder is ever handed over.
 */
object UpdateInstaller {
  class Bridge(private val activity: Activity) {
    /** "ok": Android is asking. "allow": "Install unknown apps" must be allowed first (its page was opened). */
    @JavascriptInterface
    fun install(path: String): String {
      val updates = File(activity.cacheDir, "updates").canonicalFile
      val f = try { File(path).canonicalFile } catch (e: Exception) { return "bad" }
      if (f.parentFile != updates || !f.name.endsWith(".apk") || !f.isFile) return "bad"
      if (Build.VERSION.SDK_INT >= 26 && !activity.packageManager.canRequestPackageInstalls()) {
        activity.runOnUiThread {
          try {
            activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.packageName)))
          } catch (e: Exception) { /* no such page on this phone */ }
        }
        return "allow"
      }
      val uri = FileProvider.getUriForFile(activity, activity.packageName + ".fileprovider", f)
      val i = Intent(Intent.ACTION_VIEW)
        .setDataAndType(uri, "application/vnd.android.package-archive")
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
      activity.runOnUiThread {
        try { activity.startActivity(i) } catch (e: Exception) { /* no installer */ }
      }
      return "ok"
    }
  }
}
