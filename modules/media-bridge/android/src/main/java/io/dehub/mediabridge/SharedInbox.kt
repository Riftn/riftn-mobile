package io.dehub.mediabridge

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import java.io.File
import java.io.IOException
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import org.json.JSONArray
import org.json.JSONObject

/**
 * What other apps send to Riftn from the phone's share menu: photos, videos,
 * files, text and links, one or several, with the chat that was tapped if it
 * was one of ours (see ShareTargets).
 *
 * The other app's permission to read its files ends with the activity, so
 * everything is copied into our cache at once. A share is a folder that is
 * renamed into the inbox when complete, so JS never sees half of one.
 */
object SharedInbox {
  private const val MAX_FILES = 10
  private const val MAX_TOTAL_BYTES = 1_000_000_000L
  private const val MAX_TEXT = 5_000
  private const val META = "share.json"
  private val worker = Executors.newSingleThreadExecutor()
  private val main = Handler(Looper.getMainLooper())
  private val failed = AtomicBoolean()
  @Volatile internal var listener: (() -> Unit)? = null

  fun receive(context: Context, intent: Intent?) {
    if (intent == null || (intent.action != Intent.ACTION_SEND && intent.action != Intent.ACTION_SEND_MULTIPLE)) return
    // Reopening the app from Recents replays the intent that first started it.
    if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
    val app = context.applicationContext
    val sources = runCatching { streams(intent) }.getOrDefault(emptyList())
    val text = runCatching { intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.take(MAX_TEXT) }.getOrNull()
    val subject = runCatching { intent.getStringExtra(Intent.EXTRA_SUBJECT)?.take(MAX_TEXT) }.getOrNull()
    val target = runCatching { intent.getStringExtra(Intent.EXTRA_SHORTCUT_ID) }.getOrNull()
    val declared = intent.type
    worker.execute {
      try {
        store(app, sources, declared, text, subject, target)
      } catch (_: Exception) {
        failed.set(true)
      }
      main.post { listener?.invoke() }
    }
  }

  @Suppress("DEPRECATION")
  private fun streams(intent: Intent): List<Uri> {
    val listed = if (intent.action == Intent.ACTION_SEND_MULTIPLE) {
      intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM).orEmpty()
    } else {
      listOfNotNull(intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM))
    }
    if (listed.isNotEmpty()) return listed
    val clip = intent.clipData ?: return emptyList()
    return (0 until clip.itemCount).mapNotNull { clip.getItemAt(it).uri }
  }

  private fun root(context: Context) = File(context.cacheDir, "SharedIn")

  private fun store(context: Context, sources: List<Uri>, declared: String?, text: String?, subject: String?, target: String?) {
    val root = root(context).apply { mkdirs() }
    clearOld(File(root, "Attachments"))
    val id = "${System.currentTimeMillis()}-${UUID.randomUUID()}"
    val staging = File(root, id).apply { mkdirs() }
    try {
      val files = JSONArray()
      var total = 0L
      for (source in sources.take(MAX_FILES)) {
        // Only another app's content: never a path, and never our own files
        // handed back to us by an app that guessed their address.
        val authority = source.authority.orEmpty()
        if (source.scheme != "content" || authority.substringAfter('@').startsWith(context.packageName)) {
          throw IOException("Expected a shared content URI")
        }
        val mime = context.contentResolver.getType(source)
          ?: declared?.takeIf { !it.contains('*') } ?: "application/octet-stream"
        val name = fileName(context, source, mime)
        // Its own folder, so two files with one name both keep it.
        val file = File(File(staging, files.length().toString()).apply { mkdirs() }, name)
        val input = context.contentResolver.openInputStream(source) ?: throw IOException("File unavailable")
        var size = 0L
        input.use { stream ->
          file.outputStream().use { output ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
              val count = stream.read(buffer)
              if (count == -1) break
              size += count
              total += count
              if (total > MAX_TOTAL_BYTES) throw IOException("Share is too large")
              output.write(buffer, 0, count)
            }
          }
        }
        if (size == 0L) throw IOException("Empty file")
        files.put(JSONObject().put("path", "${files.length()}/$name").put("name", name).put("mimeType", mime).put("size", size))
      }
      if (files.length() == 0 && text.isNullOrBlank()) throw IOException("Nothing was shared")
      val meta = JSONObject().put("files", files).put("text", text).put("subject", subject).put("target", target)
      File(staging, META).writeText(meta.toString())
      val inbox = File(root, "Inbox").apply { mkdirs() }
      if (!staging.renameTo(File(inbox, id))) throw IOException("Unable to queue the share")
    } finally {
      staging.deleteRecursively()
    }
  }

  private fun fileName(context: Context, source: Uri, mime: String): String {
    val shown = runCatching {
      context.contentResolver.query(source, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
        if (it.moveToFirst()) it.getString(0) else null
      }
    }.getOrNull()
    // The name comes from another app: keep it a plain file name.
    val clean = shown.orEmpty().substringAfterLast('/').replace(Regex("[^\\p{L}\\p{M}\\p{N} ._()-]"), "_").trim(' ', '.').takeLast(100)
    val base = clean.ifEmpty { "file" }
    if (base.contains('.')) return base
    val extension = MimeTypeMap.getSingleton().getExtensionFromMimeType(mime) ?: return base
    return "$base.$extension"
  }

  private fun clearOld(folder: File) {
    val cutoff = System.currentTimeMillis() - TimeUnit.DAYS.toMillis(7)
    folder.listFiles()?.filter { it.lastModified() < cutoff }?.forEach { it.deleteRecursively() }
  }

  @Synchronized
  internal fun take(context: Context): Map<String, Any>? {
    val root = root(context)
    val pending = File(root, "Inbox").listFiles()?.minByOrNull { it.name }
      ?: return if (failed.getAndSet(false)) mapOf("id" to "", "error" to true) else null
    val folder = File(File(root, "Attachments").apply { mkdirs() }, pending.name)
    if (!pending.renameTo(folder)) {
      pending.deleteRecursively()
      return mapOf("id" to "", "error" to true)
    }
    folder.setLastModified(System.currentTimeMillis())
    return try {
      val meta = JSONObject(File(folder, META).readText())
      val listed = meta.getJSONArray("files")
      val files = (0 until listed.length()).map { listed.getJSONObject(it) }.map {
        mapOf(
          "uri" to Uri.fromFile(File(folder, it.getString("path"))).toString(),
          "name" to it.getString("name"),
          "mimeType" to it.getString("mimeType"),
          "size" to it.getLong("size").toDouble(),
        )
      }
      buildMap {
        put("id", folder.name)
        put("files", files)
        for (key in listOf("text", "subject", "target")) if (meta.has(key)) put(key, meta.getString(key))
      }
    } catch (_: Exception) {
      mapOf("id" to "", "error" to true)
    }
  }

  internal fun discard(context: Context, id: String) {
    if (!Regex("\\d+-[a-f0-9-]{36}").matches(id)) return
    val folder = File(root(context), "Attachments/$id")
    worker.execute { folder.deleteRecursively() }
  }
}
