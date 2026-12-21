package io.dehub.mediabridge

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import expo.modules.kotlin.Promise
import java.io.File

/**
 * Big videos (4K exports from editing apps) shrunk to 1080p H.264 + AAC
 * before upload, on the phone's video hardware. The server then copies the
 * file in about a second instead of re-encoding it, and the upload is a
 * fraction of the size.
 */
@OptIn(UnstableApi::class)
object VideoShrink {
  private const val TAG = "RiftnVideoShrink"

  // A null size requests a video-only copy, with no resizing or codec change.
  fun start(context: Context?, input: String, shortSide: Int?, promise: Promise) {
    if (context == null) {
      promise.reject("ERR_SHRINK", "No context", null)
      return
    }
    val out = File(context.cacheDir, "shrink-${System.currentTimeMillis()}.mp4")
    // Transformer must be built and started on a thread with a Looper.
    Handler(Looper.getMainLooper()).post {
      try {
        val item = EditedMediaItem.Builder(MediaItem.fromUri(Uri.parse(input)))
          .apply {
            if (shortSide == null) setRemoveAudio(true)
            else setEffects(Effects(emptyList(), listOf(Presentation.createForShortSide(shortSide))))
          }
          .build()
        val transformer = Transformer.Builder(context)
          .apply {
            if (shortSide != null) {
              setVideoMimeType(MimeTypes.VIDEO_H264)
              setAudioMimeType(MimeTypes.AUDIO_AAC)
            }
          }
          .addListener(object : Transformer.Listener {
            override fun onCompleted(composition: Composition, exportResult: ExportResult) {
              Log.d(TAG, "done ${out.length()} bytes")
              promise.resolve(Uri.fromFile(out).toString())
            }

            override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
              Log.w(TAG, "failed: ${exportException.message}")
              out.delete()
              promise.reject("ERR_SHRINK", exportException.message ?: "Shrink failed", exportException)
            }
          })
          .build()
        transformer.start(item, out.absolutePath)
      } catch (e: Throwable) {
        out.delete()
        promise.reject("ERR_SHRINK", e.message ?: "Shrink failed", e)
      }
    }
  }
}
