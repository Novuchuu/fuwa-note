package app.fuwanote

import android.Manifest
import android.app.Activity
import android.content.ContentUris
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.util.Size
import android.webkit.JavascriptInterface
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/*
 * The row of recent photos and videos above the keyboard (src/lib/MediaRow.svelte).
 *
 * The page asks through window.FuwaRecent:
 *   state()      "all", "some" (Android 14+ "limited access") or "none"
 *   ask()        Android's own "Allow Fuwa Note to access photos and videos?" question; answered() changes after it
 *   settings()   the app's page in Android's settings, for when the question won't show again
 *   load(n)      starts reading the newest n photos and videos with small thumbnails; returns a ticket
 *   copy(id)     starts copying one into the app's cache, `cache/pick/<name>`; returns a ticket
 *   take(ticket) the result as JSON once it's ready, "" until then
 *
 * Nothing is sent anywhere. A copied photo is re-saved as JPEG (at most 2560 px on the long side), so phones that
 * take HEIC photos still give the page something it can show; videos are copied as they are. The page then asks
 * Rust (mine_adopt) to move the copy into the app's own media folder.
 */
object RecentMedia {
  private const val ASK_CODE = 4711
  private const val LONG_SIDE = 2560
  private const val THUMB = 240

  private val results = ConcurrentHashMap<String, String>()
  private val worker = Executors.newSingleThreadExecutor()
  @Volatile private var answeredAt = 0L

  /** From MainActivity.onRequestPermissionsResult. */
  fun answered(code: Int) {
    if (code == ASK_CODE) answeredAt = System.currentTimeMillis()
  }

  private fun has(a: Activity, p: String) = a.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED

  fun state(a: Activity): String =
    if (Build.VERSION.SDK_INT >= 33) {
      when {
        has(a, Manifest.permission.READ_MEDIA_IMAGES) || has(a, Manifest.permission.READ_MEDIA_VIDEO) -> "all"
        Build.VERSION.SDK_INT >= 34 && has(a, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) -> "some"
        else -> "none"
      }
    } else if (has(a, Manifest.permission.READ_EXTERNAL_STORAGE)) "all" else "none"

  private fun wanted(): Array<String> = when {
    Build.VERSION.SDK_INT >= 34 -> arrayOf(
      Manifest.permission.READ_MEDIA_IMAGES,
      Manifest.permission.READ_MEDIA_VIDEO,
      Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED
    )
    Build.VERSION.SDK_INT >= 33 -> arrayOf(Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VIDEO)
    else -> arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
  }

  private fun ticket(): String = UUID.randomUUID().toString().replace("-", "").take(16)

  private class Item(val id: String, val uri: Uri, val added: Long, val video: Boolean, val dur: Long, val w: Int, val h: Int)

  /** The newest photos and videos, newest first, each with a small JPEG thumbnail as a data: address. */
  private fun list(a: Activity, n: Int): String {
    val found = ArrayList<Item>()
    fun scan(base: Uri, video: Boolean) {
      val cols = if (video) {
        arrayOf(MediaStore.Video.Media._ID, MediaStore.Video.Media.DATE_ADDED, MediaStore.Video.Media.DURATION, MediaStore.Video.Media.WIDTH, MediaStore.Video.Media.HEIGHT)
      } else {
        arrayOf(MediaStore.Images.Media._ID, MediaStore.Images.Media.DATE_ADDED, MediaStore.Images.Media.WIDTH, MediaStore.Images.Media.HEIGHT)
      }
      a.contentResolver.query(base, cols, null, null, MediaStore.Images.Media.DATE_ADDED + " DESC")?.use { c ->
        val iId = c.getColumnIndex(cols[0])
        val iAdded = c.getColumnIndex(cols[1])
        val iDur = if (video) c.getColumnIndex(MediaStore.Video.Media.DURATION) else -1
        val iW = c.getColumnIndex(MediaStore.Images.Media.WIDTH)
        val iH = c.getColumnIndex(MediaStore.Images.Media.HEIGHT)
        var k = 0
        while (k < n && c.moveToNext()) {
          val id = c.getLong(iId)
          found.add(
            Item(
              (if (video) "video:" else "image:") + id,
              ContentUris.withAppendedId(base, id),
              if (iAdded >= 0) c.getLong(iAdded) else 0L,
              video,
              if (iDur >= 0) c.getLong(iDur) else 0L,
              if (iW >= 0) c.getInt(iW) else 0,
              if (iH >= 0) c.getInt(iH) else 0
            )
          )
          k++
        }
      }
    }
    scan(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, false)
    scan(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, true)
    val out = JSONArray()
    for (item in found.sortedByDescending { x -> x.added }.take(n)) {
      val o = JSONObject()
      o.put("id", item.id)
      o.put("video", item.video)
      o.put("dur", item.dur)
      o.put("w", item.w)
      o.put("h", item.h)
      o.put("thumb", thumb(a, item) ?: "")
      out.put(o)
    }
    return out.toString()
  }

  @Suppress("DEPRECATION")
  private fun thumb(a: Activity, item: Item): String? = try {
    val bmp: Bitmap? = if (Build.VERSION.SDK_INT >= 29) {
      a.contentResolver.loadThumbnail(item.uri, Size(THUMB, THUMB), null)
    } else {
      val id = ContentUris.parseId(item.uri)
      if (item.video) MediaStore.Video.Thumbnails.getThumbnail(a.contentResolver, id, MediaStore.Video.Thumbnails.MINI_KIND, null)
      else MediaStore.Images.Thumbnails.getThumbnail(a.contentResolver, id, MediaStore.Images.Thumbnails.MINI_KIND, null)
    }
    bmp?.let {
      val out = ByteArrayOutputStream()
      it.compress(Bitmap.CompressFormat.JPEG, 72, out)
      "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }
  } catch (e: Exception) {
    null
  }

  /** Decode a photo no bigger than LONG_SIDE on its long side, the right way up. */
  private fun decode(a: Activity, uri: Uri): Bitmap {
    if (Build.VERSION.SDK_INT >= 28) {
      return ImageDecoder.decodeBitmap(ImageDecoder.createSource(a.contentResolver, uri)) { decoder, info, _ ->
        val s = info.size
        val big = maxOf(s.width, s.height)
        if (big > LONG_SIDE) {
          val r = LONG_SIDE.toFloat() / big
          decoder.setTargetSize(maxOf(1, (s.width * r).toInt()), maxOf(1, (s.height * r).toInt()))
        }
        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
      }
    }
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    a.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= LONG_SIDE) sample *= 2
    val opts = BitmapFactory.Options().apply { inSampleSize = sample }
    return a.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
      ?: throw IllegalStateException("unreadable")
  }

  /** Copy one into cache/pick/. Old copies the page never took are cleared on the way. */
  private fun copy(a: Activity, id: String): String {
    val (kind, num) = id.split(":").let { if (it.size == 2) it[0] to (it[1].toLongOrNull() ?: -1L) else "" to -1L }
    if (num < 0 || (kind != "image" && kind != "video")) return JSONObject().put("error", "bad id").toString()
    val dir = File(a.cacheDir, "pick").apply { mkdirs() }
    val dayAgo = System.currentTimeMillis() - 24 * 3600 * 1000L
    dir.listFiles()?.forEach { if (it.lastModified() < dayAgo) it.delete() }
    val stem = UUID.randomUUID().toString().replace("-", "").take(20)
    val o = JSONObject()
    if (kind == "image") {
      val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, num)
      val bmp = decode(a, uri)
      val f = File(dir, "$stem.jpg")
      FileOutputStream(f).use { bmp.compress(Bitmap.CompressFormat.JPEG, 88, it) }
      o.put("name", f.name).put("kind", "image/jpeg").put("w", bmp.width).put("h", bmp.height)
    } else {
      val uri = ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, num)
      val (ext, type) = when (a.contentResolver.getType(uri)) {
        "video/webm" -> "webm" to "video/webm"
        "video/quicktime" -> "mov" to "video/quicktime"
        else -> "mp4" to "video/mp4"
      }
      val f = File(dir, "$stem.$ext")
      val input = a.contentResolver.openInputStream(uri) ?: return JSONObject().put("error", "unreadable").toString()
      input.use { src -> FileOutputStream(f).use { dst -> src.copyTo(dst, 1 shl 16) } }
      if (f.length() == 0L) {
        f.delete()
        return JSONObject().put("error", "empty").toString()
      }
      o.put("name", f.name).put("kind", type)
    }
    return o.toString()
  }

  class Bridge(private val a: Activity) {
    @JavascriptInterface
    fun state(): String = RecentMedia.state(a)

    @JavascriptInterface
    fun answered(): Double = answeredAt.toDouble()

    @JavascriptInterface
    fun ask() {
      a.runOnUiThread { a.requestPermissions(wanted(), ASK_CODE) }
    }

    @JavascriptInterface
    fun settings() {
      a.runOnUiThread {
        try {
          a.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + a.packageName)))
        } catch (e: Exception) {
          /* no settings app: nothing to open */
        }
      }
    }

    @JavascriptInterface
    fun load(n: Int): String {
      val t = ticket()
      worker.execute {
        results[t] = try { RecentMedia.list(a, n.coerceIn(1, 60)) } catch (e: Exception) { "[]" }
      }
      return t
    }

    @JavascriptInterface
    fun copy(id: String): String {
      val t = ticket()
      worker.execute {
        results[t] = try { RecentMedia.copy(a, id) } catch (e: Exception) { JSONObject().put("error", "copy failed").toString() }
      }
      return t
    }

    @JavascriptInterface
    fun take(t: String): String = results.remove(t) ?: ""
  }
}
