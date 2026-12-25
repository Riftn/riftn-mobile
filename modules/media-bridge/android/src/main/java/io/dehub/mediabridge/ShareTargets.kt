package io.dehub.mediabridge

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.net.Uri
import androidx.core.app.Person
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * Your recent chats in the top row of the phone's share menu (Direct Share).
 * Android ranks them itself, by how recently and how often each was used.
 *
 * A chat's id comes back in the shared intent as EXTRA_SHORTCUT_ID, and the
 * same shortcut opens the chat from a long press on the app's icon.
 */
internal object ShareTargets {
  private const val CHAT = "io.dehub.mobile.category.SHARE_CHAT"
  private const val GROUP = "io.dehub.mobile.category.SHARE_GROUP"
  private const val ICON = 216
  private const val MAX_AVATAR_BYTES = 4_000_000
  private val worker = Executors.newSingleThreadExecutor()
  private val faces = HashMap<String, Bitmap>()

  fun publish(context: Context, targets: List<Map<String, Any?>>) = worker.execute {
    runCatching {
      val limit = ShortcutManagerCompat.getMaxShortcutCountPerActivity(context)
      val shortcuts = targets.take(minOf(limit, 8)).mapIndexedNotNull { rank, target -> shortcut(context, target, rank) }
      ShortcutManagerCompat.setDynamicShortcuts(context, shortcuts)
    }
  }

  /** You wrote in this chat: keeps it published and moves it up. */
  fun used(context: Context, target: Map<String, Any?>) = worker.execute {
    runCatching { shortcut(context, target, 0)?.let { ShortcutManagerCompat.pushDynamicShortcut(context, it) } }
  }

  /** The phone keeps its own copy of long-lived shortcuts, so those go by id too. */
  fun clear(context: Context) = worker.execute {
    faces.clear()
    runCatching {
      val known = ShortcutManagerCompat.getShortcuts(
        context, ShortcutManagerCompat.FLAG_MATCH_DYNAMIC or ShortcutManagerCompat.FLAG_MATCH_CACHED,
      ).map { it.id }
      ShortcutManagerCompat.removeAllDynamicShortcuts(context)
      if (known.isNotEmpty()) ShortcutManagerCompat.removeLongLivedShortcuts(context, known)
    }
  }

  private fun shortcut(context: Context, target: Map<String, Any?>, rank: Int): ShortcutInfoCompat? {
    val id = (target["id"] as? String)?.takeIf { it.isNotEmpty() } ?: return null
    val title = (target["title"] as? String)?.trim()?.take(40)?.takeIf { it.isNotEmpty() } ?: return null
    val url = (target["url"] as? String)?.takeIf { it.startsWith("https://") } ?: return null
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)?.component ?: return null
    val group = target["group"] == true
    val icon = IconCompat.createWithAdaptiveBitmap(face(target["avatar"] as? String, title))
    val builder = ShortcutInfoCompat.Builder(context, id)
      .setShortLabel(title)
      .setLongLabel(title)
      .setIcon(icon)
      .setRank(rank)
      .setLongLived(true)
      .setCategories(setOf(if (group) GROUP else CHAT))
      .setIntent(Intent(Intent.ACTION_VIEW, Uri.parse(url)).setComponent(launch))
    if (group) {
      builder.addCapabilityBinding("actions.intent.SEND_MESSAGE", "message.recipient.@type", listOf("Audience"))
    } else {
      builder.setPerson(Person.Builder().setName(title).setKey(id).setIcon(icon).build())
        .addCapabilityBinding("actions.intent.SEND_MESSAGE")
    }
    return builder.build()
  }

  /** The avatar in the middle of an adaptive icon, whose outer third the phone cuts off. */
  private fun face(url: String?, title: String): Bitmap {
    val key = url ?: "letter:$title"
    faces[key]?.let { return it }
    val picture = url?.takeIf { it.startsWith("https://") }?.let { runCatching { download(it) }.getOrNull() }
    val out = Bitmap.createBitmap(ICON, ICON, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(out)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    canvas.drawColor(Color.rgb(24, 24, 27))
    if (picture != null) {
      val side = minOf(picture.width, picture.height)
      val left = (picture.width - side) / 2
      val top = (picture.height - side) / 2
      val inset = ICON / 6f
      canvas.drawBitmap(picture, Rect(left, top, left + side, top + side), RectF(inset, inset, ICON - inset, ICON - inset), paint)
    } else {
      paint.color = Color.WHITE
      paint.textSize = ICON / 3f
      paint.textAlign = Paint.Align.CENTER
      val letter = String(Character.toChars(title.codePointAt(0))).uppercase()
      canvas.drawText(letter, ICON / 2f, ICON / 2f - (paint.ascent() + paint.descent()) / 2, paint)
    }
    // A picture that failed to load gets another try next time.
    if (picture != null || url == null) faces[key] = out
    return out
  }

  private fun download(url: String): Bitmap? {
    val connection = URL(url).openConnection() as HttpURLConnection
    connection.connectTimeout = 5_000
    connection.readTimeout = 5_000
    try {
      if (connection.responseCode != 200) return null
      val bytes = connection.inputStream.use { stream ->
        val buffer = java.io.ByteArrayOutputStream()
        val chunk = ByteArray(16 * 1024)
        while (true) {
          val count = stream.read(chunk)
          if (count == -1) break
          if (buffer.size() + count > MAX_AVATAR_BYTES) return null
          buffer.write(chunk, 0, count)
        }
        buffer.toByteArray()
      }
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
      var sample = 1
      while (minOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= ICON) sample *= 2
      return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
    } finally {
      connection.disconnect()
    }
  }
}
