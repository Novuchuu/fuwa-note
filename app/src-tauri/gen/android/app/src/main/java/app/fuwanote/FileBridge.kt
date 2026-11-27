package app.fuwanote

import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.webkit.JavascriptInterface
import androidx.core.content.FileProvider
import java.io.File

/**
 * Fuwa Note (from Fuwa Focus): lets the page hand a finished file to Android: a backup (.json) or the notes
 * exported as text (.md, .txt). The page calls window.FuwaFiles.send(...) or window.FuwaFiles.save(...)
 * (see src/lib/native.ts). The web view only ever shows the app's own pages, and this can do two things:
 * open the share menu with one file, or put one file in Downloads/Fuwa Note. It cannot read anything.
 */
class FileBridge(private val activity: Activity) {
  private val maxChars = 160_000_000
  private val okName = Regex("^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,85}\\.(json|md|txt)$")

  /** Exported notes are text, so other apps (notes, mail, editors) can open them; a backup is a plain file. */
  private fun mimeOf(name: String): String = when (name.substringAfterLast('.')) {
    "md" -> "text/markdown"
    "txt" -> "text/plain"
    else -> "application/octet-stream"
  }

  private fun checked(name: String, text: String): Boolean =
    okName.matches(name) && !name.contains("..") && text.isNotEmpty() && text.length <= maxChars

  /** Open Android's share menu (Drive, mail, Discord...) with the file. False if it couldn't. */
  @JavascriptInterface
  fun send(name: String, text: String): Boolean {
    if (!checked(name, text)) return false
    return try {
      val dir = File(activity.cacheDir, "share").apply { mkdirs() }
      dir.listFiles()?.forEach { it.delete() }
      val file = File(dir, name)
      file.writeText(text, Charsets.UTF_8)
      val uri = FileProvider.getUriForFile(activity, activity.packageName + ".fileprovider", file)
      val intent = Intent(Intent.ACTION_SEND).apply {
        type = mimeOf(name)
        putExtra(Intent.EXTRA_STREAM, uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      activity.runOnUiThread { activity.startActivity(Intent.createChooser(intent, null)) }
      true
    } catch (e: Exception) {
      false
    }
  }

  /** Put the file in Downloads/Fuwa Note. Needs Android 10 or newer; older phones use send() instead. */
  @JavascriptInterface
  fun save(name: String, text: String): Boolean {
    if (!checked(name, text) || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
    return try {
      val values = ContentValues().apply {
        put(MediaStore.MediaColumns.DISPLAY_NAME, name)
        put(MediaStore.MediaColumns.MIME_TYPE, mimeOf(name))
        put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Fuwa Note")
      }
      val resolver = activity.contentResolver
      val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return false
      resolver.openOutputStream(uri)?.use { it.write(text.toByteArray(Charsets.UTF_8)) } ?: return false
      true
    } catch (e: Exception) {
      false
    }
  }

  /** Whether save() can work on this phone, so the page can hide the button where it can't. */
  @JavascriptInterface
  fun canSave(): Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
}
