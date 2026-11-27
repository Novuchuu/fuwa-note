package app.fuwanote

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.os.Bundle
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.text.TextUtils
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/*
 * Fuwa Note's home-screen widgets. The page writes a small summary to widget.json (src/lib/widgets.ts, saved by
 * save_widget in src-tauri/src/lib.rs); these only read it, plus the photos it names in mine/, and draw each
 * widget as one picture. Nothing here talks to the network, and a tap only opens the app (WidgetLinks.kt).
 *
 * - Today's page (2×2 to 4×4): today's lines with the pin mark and photos. Large sizes show a big photo big.
 * - Pinned (2×2 and up): the pinned lines, newest day first, with the day under each.
 * - Quick write (1×1 to 4×1): ✿ Write, and a camera button when there's room.
 *
 * The fonts are the app's own (Shippori Mincho for the notes, Zen Maru Gothic for small labels), Latin only,
 * in assets/fonts (SIL Open Font License, copied next to them).
 */
internal object NoteWidgets {
  val PROVIDERS: List<Class<out AppWidgetProvider>> = listOf(TodayWidget::class.java, PinsWidget::class.java, WriteWidget::class.java)

  /** The app's colours (app.css), light and dark. */
  class Look(val bg: Int, val ink: Int, val soft: Int, val faint: Int, val accent: Int, val accentSoft: Int, val mark: Int, val tile: Int)
  private val LIGHT = Look(0xFFFBFBFD.toInt(), 0xFF2C2B36.toInt(), 0xFF6B6A78.toInt(), 0xFF9A98A6.toInt(), 0xFF4C7D67.toInt(), 0xFFDCEBE3.toInt(), 0xFF6B5A9C.toInt(), 0xFFE9EAEE.toInt())
  private val DARK = Look(0xFF201E28.toInt(), 0xFFE8E4DC.toInt(), 0xFFA39FB4.toInt(), 0xFF77738A.toInt(), 0xFF8FBFA5.toInt(), 0xFF2B3B33.toInt(), 0xFFC0B1F0.toInt(), 0xFF2A2834.toInt())

  /** Light or dark, as picked in the app ('auto' follows the phone). */
  fun look(ctx: Context, s: JSONObject?): Look {
    val night = (ctx.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    return when (s?.optString("look")) {
      "dark" -> DARK
      "light" -> LIGHT
      else -> if (night) DARK else LIGHT
    }
  }

  /* ---------- reading ---------- */

  /** The folder the summary was found in (the app's data folder). */
  private fun dirOf(ctx: Context): File? =
    listOf(ctx.dataDir, ctx.filesDir).filter { File(it, "widget.json").isFile }.maxByOrNull { File(it, "widget.json").lastModified() }

  /** The summary, or null before the app has written one. */
  fun read(ctx: Context): JSONObject? {
    val f = File(dirOf(ctx) ?: return null, "widget.json")
    if (f.length() !in 1..(64 * 1024)) return null
    return try { JSONObject(f.readText(Charsets.UTF_8)).takeIf { it.optInt("v") == 1 } } catch (e: Exception) { null }
  }

  /** Today on this phone, "2026-11-27" (the summary may be from yesterday if the app hasn't opened since). */
  fun today(): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())

  private fun parseDay(day: String): Date? = try { SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { isLenient = false }.parse(day) } catch (e: Exception) { null }

  /** "Friday, 27 November" or, when narrow, "Fri 27 Nov". */
  fun dayHead(day: String, long: Boolean): String {
    val d = parseDay(day) ?: return ""
    return SimpleDateFormat(if (long) "EEEE, d MMMM" else "EEE d MMM", Locale.UK).format(d)
  }

  /** "Today", "Yesterday" or "Tue 24 Nov" (with the year when it isn't this year). */
  fun dayLabel(day: String): String {
    val d = parseDay(day) ?: return ""
    val t = today()
    if (day == t) return "Today"
    val y = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, -1) }
    if (day == SimpleDateFormat("yyyy-MM-dd", Locale.US).format(y.time)) return "Yesterday"
    return SimpleDateFormat(if (day.take(4) == t.take(4)) "EEE d MMM" else "EEE d MMM yyyy", Locale.UK).format(d)
  }

  private val NAME = Regex("^[0-9a-f]{2,200}$")

  /** A photo the summary names (its stored name in mine/, see mine.rs), shrunk to about `want` pixels. */
  fun photo(ctx: Context, name: String, want: Int): Bitmap? {
    if (!NAME.matches(name)) return null
    val dir = File(dirOf(ctx) ?: return null, "mine")
    val f = listOf("webp", "jpg", "png", "gif").map { File(dir, "$name.$it") }.firstOrNull { it.isFile } ?: return null
    return try {
      val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeFile(f.path, size)
      var sample = 1
      while (minOf(size.outWidth, size.outHeight) / (sample * 2) >= want) sample *= 2
      BitmapFactory.decodeFile(f.path, BitmapFactory.Options().apply { inSampleSize = sample })
    } catch (e: Throwable) {
      null
    }
  }

  /* ---------- redrawing and opening ---------- */

  /** Redraw every placed widget (after the page writes a new summary). */
  fun refreshAll(ctx: Context) {
    val mgr = AppWidgetManager.getInstance(ctx)
    for (cls in PROVIDERS) {
      val ids = mgr.getAppWidgetIds(ComponentName(ctx, cls))
      if (ids.isEmpty()) continue
      ctx.sendBroadcast(Intent(ctx, cls).apply {
        action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
        putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
      })
    }
  }

  /** Opens the app with an ask for the page (WidgetLinks.kt). */
  fun open(ctx: Context, ask: String, code: Int): PendingIntent {
    val i = Intent(ctx, MainActivity::class.java).apply {
      action = WidgetLinks.action(ask)
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
    }
    return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  /* ---------- drawing ---------- */

  /** The widget's size in dp and the pixels per dp to draw at (capped, to keep the picture small). */
  fun sizeOf(ctx: Context, opts: Bundle?, wDp: Int, hDp: Int): Triple<Int, Int, Float> {
    val w = opts?.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)?.takeIf { it > 0 } ?: wDp
    val h = opts?.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT)?.takeIf { it > 0 } ?: hDp
    return Triple(w.coerceIn(40, 600), h.coerceIn(40, 600), ctx.resources.displayMetrics.density.coerceAtMost(2.5f))
  }

  private val faces = HashMap<String, Typeface>()
  private fun face(ctx: Context, file: String, fallback: Typeface): Typeface =
    faces.getOrPut(file) { try { Typeface.createFromAsset(ctx.assets, "fonts/$file") } catch (e: Exception) { fallback } }

  fun serif(ctx: Context, d: Float, sp: Float, col: Int, medium: Boolean = false) = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
    typeface = face(ctx, if (medium) "shippori-mincho-500.ttf" else "shippori-mincho-400.ttf", Typeface.SERIF)
    textSize = sp * d
    color = col
  }

  fun round(ctx: Context, d: Float, sp: Float, col: Int) = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
    typeface = face(ctx, "zen-maru-gothic-400.ttf", Typeface.SANS_SERIF)
    textSize = sp * d
    color = col
  }

  fun card(wPx: Int, hPx: Int, d: Float, look: Look): Pair<Bitmap, Canvas> {
    val b = Bitmap.createBitmap(wPx, hPx, Bitmap.Config.ARGB_8888)
    val c = Canvas(b)
    c.drawRoundRect(RectF(0f, 0f, wPx.toFloat(), hPx.toFloat()), 22 * d, 22 * d, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = look.bg })
    return b to c
  }

  /** The ✿: five petals around a hole, like the one at the top of the page. */
  fun flower(c: Canvas, cx: Float, cy: Float, r: Float, col: Int, hole: Int) {
    val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = col }
    for (i in 0 until 5) {
      val a = Math.toRadians(-90.0 + i * 72.0)
      c.drawCircle(cx + Math.cos(a).toFloat() * r * 0.52f, cy + Math.sin(a).toFloat() * r * 0.52f, r * 0.42f, p)
    }
    c.drawCircle(cx, cy, r * 0.26f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = hole })
  }

  /** The pin, as on the keyboard bar, `h` tall with its top at (x, y). */
  fun pin(c: Canvas, x: Float, y: Float, h: Float, col: Int) {
    val k = h / 14f
    val p = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = col; style = Paint.Style.STROKE; strokeWidth = 1.6f * k; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND
    }
    val path = Path().apply {
      moveTo(x + 2 * k, y + 1 * k); lineTo(x + 8 * k, y + 1 * k)
      moveTo(x + 3 * k, y + 1 * k); lineTo(x + 3 * k, y + 5 * k); lineTo(x + 1 * k, y + 8 * k); lineTo(x + 9 * k, y + 8 * k)
      lineTo(x + 7 * k, y + 5 * k); lineTo(x + 7 * k, y + 1 * k)
      moveTo(x + 5 * k, y + 8 * k); lineTo(x + 5 * k, y + 13 * k)
    }
    c.drawPath(path, p)
  }

  /** A photo filling `r` (cropped to fit), with round corners. A soft tile when the photo can't be read. */
  fun pic(c: Canvas, bmp: Bitmap?, r: RectF, radius: Float, look: Look) {
    val p = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    if (bmp == null) {
      p.color = look.tile
      c.drawRoundRect(r, radius, radius, p)
      return
    }
    val k = maxOf(r.width() / bmp.width, r.height() / bmp.height)
    val m = Matrix().apply {
      setScale(k, k)
      postTranslate(r.left + (r.width() - bmp.width * k) / 2, r.top + (r.height() - bmp.height * k) / 2)
    }
    p.shader = BitmapShader(bmp, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply { setLocalMatrix(m) }
    c.drawRoundRect(r, radius, radius, p)
  }

  /** Text in up to `lines` lines, cut with "…". Returns its height. */
  fun words(c: Canvas, s: String, p: TextPaint, x: Float, y: Float, width: Float, lines: Int): Float {
    val w = width.toInt().coerceAtLeast(1)
    val lh = lineH(p)
    val fm = p.fontMetrics
    /* Where the first line's baseline goes so its letters sit in the middle of a lh-tall line. */
    val base = lh / 2 - (fm.ascent + fm.descent) / 2
    if (lines <= 1) {
      val t = TextUtils.ellipsize(s, p, width, TextUtils.TruncateAt.END).toString()
      c.drawText(t, x, y + base, p)
      return lh
    }
    val layout = StaticLayout.Builder.obtain(s, 0, s.length, p, w)
      .setAlignment(Layout.Alignment.ALIGN_NORMAL)
      .setIncludePad(false)
      .setLineSpacing(lh - p.fontSpacing, 1f)
      .setMaxLines(lines)
      .setEllipsize(TextUtils.TruncateAt.END)
      .build()
    c.save()
    c.translate(x, y + base - layout.getLineBaseline(0))
    layout.draw(c)
    c.restore()
    return layout.lineCount * lh
  }

  /** How tall a line of text is: the notes' fonts have tall built-in line gaps, so this is set here instead. */
  fun lineH(p: TextPaint) = p.textSize * 1.4f

  /**
   * A list of lines (Today's page, or Pinned with `days` under each), from `top` down to the bottom. Returns how
   * many were drawn. `room` is the widget's height in dp: the 4×4 size shows big photos big.
   */
  fun list(ctx: Context, c: Canvas, items: JSONArray, top: Float, wDp: Int, hDp: Int, d: Float, look: Look, days: Boolean, moreAfter: Int): Int {
    val pad = 16 * d
    val inner = wDp * d - 2 * pad
    val bottom = hDp * d - 12 * d
    val narrow = wDp < 250
    val text = serif(ctx, d, 16.5f, look.ink)
    val label = round(ctx, d, 11.5f, look.soft)
    val more = round(ctx, d, 12.5f, look.faint)
    val moreH = lineH(more) + 2 * d
    val thumb = 34 * d
    var y = top
    var drawn = 0
    for (i in 0 until items.length()) {
      val n = items.optJSONObject(i) ?: continue
      val x = n.optString("x")
      val img = n.optString("img")
      val bigPic = img.isNotEmpty() && n.optBoolean("big") && x.isEmpty() && hDp >= 300 && !days
      val textH = if (x.isEmpty()) 0f else lineH(text) * (if (narrow) 2 else 1)
      val rowH = when {
        bigPic -> 150 * d + 10 * d
        else -> maxOf(textH, if (img.isNotEmpty()) thumb else 0f, lineH(text)) + (if (days) lineH(label) else 0f) + 6 * d
      }
      val left = items.length() - i + moreAfter - 1
      if (y + rowH > bottom - (if (left > 0) moreH else 0f)) break
      if (bigPic) {
        pic(c, photo(ctx, img, (inner).toInt()), RectF(pad, y + 4 * d, pad + inner, y + 4 * d + 150 * d), 14 * d, look)
      } else {
        var tx = pad
        var tw = inner
        if (img.isNotEmpty()) {
          /* A photo-only line shows its photo where the words would be; otherwise at the end of the line. */
          val r = if (x.isEmpty()) RectF(pad, y + 2 * d, pad + thumb, y + 2 * d + thumb) else RectF(pad + inner - thumb, y + 2 * d, pad + inner, y + 2 * d + thumb)
          pic(c, photo(ctx, img, thumb.toInt()), r, 8 * d, look)
          if (x.isEmpty()) tx += thumb + 8 * d
          tw -= thumb + 8 * d
        }
        if (n.optBoolean("p") && !days) {
          pin(c, pad + tw - 10 * d, y + 6 * d, 13 * d, look.mark)
          tw -= 18 * d
        }
        var th = 0f
        if (x.isNotEmpty()) th = words(c, x, text, tx, y + 2 * d, tw, if (narrow) 2 else 1)
        if (days) {
          val ly = y + 2 * d + maxOf(th, if (x.isEmpty()) thumb else 0f)
          c.drawText(dayLabel(n.optString("day")), pad, ly - label.fontMetrics.ascent, label)
        }
      }
      y += rowH
      drawn++
    }
    val left = items.length() - drawn + moreAfter
    if (left > 0) c.drawText("+$left more", pad, y + 2 * d - more.fontMetrics.ascent, more)
    return drawn
  }

  /** A quiet one-liner ("Nothing yet", "Open Fuwa Note once"). */
  fun quiet(ctx: Context, c: Canvas, s: String, top: Float, d: Float, look: Look) {
    val p = serif(ctx, d, 16.5f, look.faint)
    words(c, s, p, 16 * d, top + 2 * d, 10000f, 1)
  }

  fun show(ctx: Context, mgr: AppWidgetManager, id: Int, bmp: Bitmap, said: String, click: PendingIntent) {
    val rv = RemoteViews(ctx.packageName, R.layout.w_canvas)
    rv.setImageViewBitmap(R.id.w_img, bmp)
    rv.setContentDescription(R.id.w_img, said)
    rv.setOnClickPendingIntent(R.id.w_img, click)
    mgr.updateAppWidget(id, rv)
  }
}

/** Today's page: the ✿, the date, and today's lines. */
class TodayWidget : AppWidgetProvider() {
  override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
    for (id in ids) draw(ctx, mgr, id)
  }

  override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, opts: Bundle) = draw(ctx, mgr, id)

  private fun draw(ctx: Context, mgr: AppWidgetManager, id: Int) {
    val s = NoteWidgets.read(ctx)
    val (w, h, d) = NoteWidgets.sizeOf(ctx, mgr.getAppWidgetOptions(id), 250, 110)
    val today = NoteWidgets.today()
    val bmp = picture(ctx, s, NoteWidgets.look(ctx, s), w, h, d, today)
    NoteWidgets.show(ctx, mgr, id, bmp, "Fuwa Note, " + NoteWidgets.dayHead(today, true), NoteWidgets.open(ctx, "today", 1))
  }

  companion object {
    /** The widget's picture, `w`×`h` dp at `d` pixels per dp. */
    internal fun picture(ctx: Context, s: JSONObject?, look: NoteWidgets.Look, w: Int, h: Int, d: Float, today: String): Bitmap {
      val (bmp, c) = NoteWidgets.card((w * d).toInt(), (h * d).toInt(), d, look)
      val pad = 16 * d
      /* The summary is from an earlier day when the app hasn't been opened since midnight: today is still empty. */
      val fresh = s != null && s.optString("day") == today
      val head = NoteWidgets.serif(ctx, d, 14.5f, look.soft)
      val headY = pad
      NoteWidgets.flower(c, pad + 7 * d, headY + 9 * d, 8 * d, look.accent, look.bg)
      val ht = NoteWidgets.dayHead(today, w >= 250)
      c.drawText(TextUtils.ellipsize(ht, head, w * d - pad * 2 - 22 * d, TextUtils.TruncateAt.END).toString(), pad + 22 * d, headY + 9 * d - (head.fontMetrics.ascent + head.fontMetrics.descent) / 2, head)
      val top = headY + 30 * d
      val lines = if (fresh) s!!.optJSONArray("today") ?: JSONArray() else JSONArray()
      when {
        s == null -> NoteWidgets.quiet(ctx, c, "Open Fuwa Note once", top, d, look)
        lines.length() == 0 -> NoteWidgets.quiet(ctx, c, "Nothing yet", top, d, look)
        else -> NoteWidgets.list(ctx, c, lines, top, w, h, d, look, false, s!!.optInt("todayMore", 0))
      }
      return bmp
    }
  }
}

/** Pinned: the pinned lines from any day, with the day under each. */
class PinsWidget : AppWidgetProvider() {
  override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
    for (id in ids) draw(ctx, mgr, id)
  }

  override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, opts: Bundle) = draw(ctx, mgr, id)

  private fun draw(ctx: Context, mgr: AppWidgetManager, id: Int) {
    val s = NoteWidgets.read(ctx)
    val (w, h, d) = NoteWidgets.sizeOf(ctx, mgr.getAppWidgetOptions(id), 110, 110)
    NoteWidgets.show(ctx, mgr, id, picture(ctx, s, NoteWidgets.look(ctx, s), w, h, d), "Fuwa Note, pinned", NoteWidgets.open(ctx, "pins", 2))
  }

  companion object {
    internal fun picture(ctx: Context, s: JSONObject?, look: NoteWidgets.Look, w: Int, h: Int, d: Float): Bitmap {
      val (bmp, c) = NoteWidgets.card((w * d).toInt(), (h * d).toInt(), d, look)
      val pad = 16 * d
      NoteWidgets.pin(c, pad, pad + 2 * d, 15 * d, look.mark)
      val head = NoteWidgets.serif(ctx, d, 14.5f, look.soft)
      c.drawText("Pinned", pad + 18 * d, pad + 9 * d - (head.fontMetrics.ascent + head.fontMetrics.descent) / 2, head)
      val top = pad + 28 * d
      val pins = s?.optJSONArray("pins") ?: JSONArray()
      when {
        s == null -> NoteWidgets.quiet(ctx, c, "Open Fuwa Note once", top, d, look)
        pins.length() == 0 -> NoteWidgets.quiet(ctx, c, "Nothing pinned", top, d, look)
        else -> NoteWidgets.list(ctx, c, pins, top, w, h, d, look, true, s!!.optInt("pinsMore", 0))
      }
      return bmp
    }
  }
}

/** Quick write: "✿ Write" opens today on a new line with the keyboard up; the camera button takes a photo for today. */
class WriteWidget : AppWidgetProvider() {
  override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
    for (id in ids) draw(ctx, mgr, id)
  }

  override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, opts: Bundle) = draw(ctx, mgr, id)

  private fun draw(ctx: Context, mgr: AppWidgetManager, id: Int) {
    val (w, h, d) = NoteWidgets.sizeOf(ctx, mgr.getAppWidgetOptions(id), 250, 60)
    val wb = picture(ctx, NoteWidgets.look(ctx, NoteWidgets.read(ctx)), w, h, d)
    val one = w < 110
    val camW = if (one) 0 else (64 * d).toInt()
    val writeW = wb.width - camW
    val hPx = wb.height

    val left = Bitmap.createBitmap(wb, 0, 0, writeW.coerceAtLeast(1), hPx)
    val rv = RemoteViews(ctx.packageName, R.layout.w_write)
    rv.setImageViewBitmap(R.id.w_write, left)
    rv.setContentDescription(R.id.w_write, "Write in Fuwa Note")
    rv.setOnClickPendingIntent(R.id.w_write, NoteWidgets.open(ctx, "write", 3))
    if (one) {
      rv.setViewVisibility(R.id.w_camera, View.GONE)
    } else {
      rv.setViewVisibility(R.id.w_camera, View.VISIBLE)
      rv.setImageViewBitmap(R.id.w_camera, Bitmap.createBitmap(wb, writeW, 0, camW, hPx))
      rv.setContentDescription(R.id.w_camera, "Take a photo for today")
      rv.setOnClickPendingIntent(R.id.w_camera, NoteWidgets.open(ctx, "camera", 4))
    }
    mgr.updateAppWidget(id, rv)
  }

  companion object {
    /** The whole bar as one picture; draw() cuts it in two (Write | camera). */
    internal fun picture(ctx: Context, look: NoteWidgets.Look, w: Int, h: Int, d: Float): Bitmap {
      val wPx = (w * d).toInt()
      val hPx = (h * d).toInt()
      val one = w < 110
      /* As wide as the camera part in w_write.xml. */
      val camW = if (one) 0 else (64 * d).toInt()
      val writeW = wPx - camW
      val (wb, wc) = NoteWidgets.card(wPx, hPx, d, look)
      if (one) {
        NoteWidgets.flower(wc, wPx / 2f, hPx / 2f, minOf(wPx, hPx) * 0.2f, look.accent, look.bg)
      } else {
        // Paint the whole card, then split it: the left part is Write, the right part the camera.
        val cy = hPx / 2f
        NoteWidgets.flower(wc, 22 * d, cy, 10 * d, look.accent, look.bg)
        val t = NoteWidgets.serif(ctx, d, 17f, look.soft)
        wc.drawText("Write", 40 * d, cy - (t.fontMetrics.ascent + t.fontMetrics.descent) / 2, t)
        val r = minOf(camW / 2f - 8 * d, cy - 8 * d, 24 * d)
        val cx = writeW + camW / 2f - 4 * d
        wc.drawCircle(cx, cy, r, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = look.accentSoft })
        camera(wc, cx, cy, r * 0.46f, look.accent, d)
      }
      return wb
    }

    /** The camera outline from the keyboard bar, about 2s across. */
    fun camera(c: Canvas, cx: Float, cy: Float, s: Float, col: Int, d: Float) {
      val p = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = col; style = Paint.Style.STROKE; strokeWidth = 1.8f * d; strokeJoin = Paint.Join.ROUND
      }
      val k = s / 8f
      val body = Path().apply {
        moveTo(cx - 8 * k, cy - 4 * k); lineTo(cx - 5 * k, cy - 4 * k); lineTo(cx - 3 * k, cy - 7 * k); lineTo(cx + 3 * k, cy - 7 * k)
        lineTo(cx + 5 * k, cy - 4 * k); lineTo(cx + 8 * k, cy - 4 * k); lineTo(cx + 8 * k, cy + 7 * k); lineTo(cx - 8 * k, cy + 7 * k); close()
      }
      c.drawPath(body, p)
      c.drawCircle(cx, cy + 1 * k, 3.5f * k, p)
    }
  }
}
