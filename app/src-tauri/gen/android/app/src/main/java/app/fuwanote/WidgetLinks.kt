package app.fuwanote

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.inputmethod.InputMethodManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import java.io.ByteArrayOutputStream
import java.io.File

/*
 * What a tapped home-screen widget asks the app to do (NoteWidgets.kt). Each widget tap opens MainActivity
 * with an action "app.fuwanote.WIDGET.<ask>"; the page picks the ask up once through window.FuwaWidget.take()
 * (src/lib/native.ts takeWidgetAsk) and is nudged to look straight away.
 *
 * The camera button can't open the page's own camera (a web page may only open it from a tap inside it), so
 * the photo is taken here, with the phone's camera app, into the app's private cache. The page then fetches it
 * once with photo() and keeps it like any other photo. No camera permission is needed for this: the camera app
 * takes the picture and hands back only that one file.
 */
object WidgetLinks {
  private const val PREFIX = "app.fuwanote.WIDGET."
  private val ASKS = setOf("today", "pins", "write", "camera")

  @Volatile private var pending: String? = null
  private var camera: ActivityResultLauncher<Uri>? = null
  private var web: WebView? = null

  fun action(ask: String) = PREFIX + ask

  /** Called from MainActivity.onCreate, before the activity starts (when Android wants these registered). */
  fun register(activity: ComponentActivity) {
    camera = activity.registerForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
      if (ok && shot(activity).isFile) tell("photo") else shot(activity).delete()
    }
  }

  fun attach(view: WebView) {
    web = view
  }

  /** An intent from a widget tap (or anything else, which is ignored). */
  fun take(activity: ComponentActivity, intent: Intent?) {
    val a = intent?.action ?: return
    if (!a.startsWith(PREFIX)) return
    val ask = a.removePrefix(PREFIX)
    if (ask !in ASKS) return
    /* Handled once: a later restart of the activity must not repeat it. */
    intent.action = Intent.ACTION_MAIN
    if (ask == "camera") {
      try {
        val file = shot(activity).apply { parentFile?.mkdirs(); delete() }
        val uri = FileProvider.getUriForFile(activity, activity.packageName + ".fileprovider", file)
        camera?.launch(uri) ?: tell("write")
      } catch (e: Exception) {
        /* No camera app: start a line instead, so the tap still does something useful. */
        tell("write")
      }
    } else tell(ask)
  }

  private fun shot(ctx: Context) = File(ctx.cacheDir, "widget/photo.jpg")

  private fun tell(ask: String) {
    pending = ask
    web?.post { web?.evaluateJavascript("window.fuwaWidgetAsk && window.fuwaWidgetAsk()", null) }
  }

  /** The page's side: window.FuwaWidget. */
  class Bridge(private val activity: ComponentActivity) {
    @JavascriptInterface
    fun take(): String {
      val p = pending ?: return ""
      pending = null
      return p
    }

    /** The photo the camera button took, as base64 JPEG (upright, at most 2560 px), once. "" when there's none. */
    @JavascriptInterface
    fun photo(): String {
      val f = WidgetLinks.shot(activity)
      if (!f.isFile) return ""
      return try {
        val bmp = upright(f) ?: return ""
        val out = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.JPEG, 90, out)
        bmp.recycle()
        Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
      } catch (e: Throwable) {
        ""
      } finally {
        f.delete()
      }
    }

    /** Raise the keyboard for the line the page just focused (Android won't for a focus that wasn't a tap). */
    @JavascriptInterface
    fun keyboard() {
      Handler(Looper.getMainLooper()).postDelayed({
        val v = web ?: return@postDelayed
        v.requestFocus()
        (activity.getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager)?.showSoftInput(v, InputMethodManager.SHOW_IMPLICIT)
      }, 150)
    }

    /** The page has written a new summary (save_widget): redraw the widgets. */
    @JavascriptInterface
    fun refresh() {
      try { NoteWidgets.refreshAll(activity) } catch (_: Exception) {}
    }
  }

  /** Read a camera photo shrunk to at most 2560 px on its long side and turned the way it was held. */
  private fun upright(f: File): Bitmap? {
    val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(f.path, size)
    var sample = 1
    while (maxOf(size.outWidth, size.outHeight) / (sample * 2) >= 2560) sample *= 2
    var bmp = BitmapFactory.decodeFile(f.path, BitmapFactory.Options().apply { inSampleSize = sample }) ?: return null
    val long = maxOf(bmp.width, bmp.height)
    if (long > 2560) {
      val k = 2560f / long
      bmp = Bitmap.createScaledBitmap(bmp, (bmp.width * k).toInt(), (bmp.height * k).toInt(), true)
    }
    val turn = when (ExifInterface(f.path).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
      ExifInterface.ORIENTATION_ROTATE_90 -> 90f
      ExifInterface.ORIENTATION_ROTATE_180 -> 180f
      ExifInterface.ORIENTATION_ROTATE_270 -> 270f
      else -> 0f
    }
    if (turn == 0f) return bmp
    return Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, Matrix().apply { postRotate(turn) }, true)
  }
}
