package io.dehub.callscreen

import android.app.NotificationManager
import android.content.Context
import android.media.AudioManager
import android.media.Ringtone
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Vibrator
import android.provider.Settings

/** Ring on the call stream without changing the user's mode, volume or channel. */
@Suppress("DEPRECATION")
internal class ForegroundRing {
  private var session: String? = null
  private var tone: Ringtone? = null
  private var motor: Vibrator? = null
  private val handler = Handler(Looper.getMainLooper())
  private val timeout = Runnable { stop() }

  fun start(context: Context, id: String) {
    if (session == id) return
    stop()
    val audio = context.getSystemService(AudioManager::class.java) ?: return
    val notifications = context.getSystemService(NotificationManager::class.java) ?: return
    val mode = audio.ringerMode
    if (mode == AudioManager.RINGER_MODE_SILENT) return
    if (notifications.currentInterruptionFilter != NotificationManager.INTERRUPTION_FILTER_ALL) return
    val channel = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      notifications.getNotificationChannel(CallNotifier.CHANNEL)
    } else null
    if (channel != null && channel.importance < NotificationManager.IMPORTANCE_DEFAULT) return

    session = id
    handler.postDelayed(timeout, 45_000)
    if (channel == null || channel.shouldVibrate()) {
      runCatching {
        val vibrator = context.getSystemService(Vibrator::class.java) ?: return@runCatching
        val pattern = channel?.vibrationPattern ?: CallNotifier.ringPattern
        vibrator.vibrate(pattern, 0, CallNotifier.ringAttributes)
        motor = vibrator
      }
    }
    if (mode != AudioManager.RINGER_MODE_NORMAL || audio.getStreamVolume(AudioManager.STREAM_RING) == 0) return
    // A channel with no sound explicitly requests silence.
    val uri = if (channel == null) Settings.System.DEFAULT_RINGTONE_URI else channel.sound ?: return
    if (RingtoneManager.isDefault(uri) &&
      RingtoneManager.getActualDefaultRingtoneUri(context, RingtoneManager.getDefaultType(uri)) == null) return
    val ring = RingtoneManager.getRingtone(context, uri) ?: return
    tone = ring
    ring.audioAttributes = CallNotifier.ringAttributes
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) ring.isLooping = true
    ring.play()
  }

  fun stop(id: String? = null) {
    if (id != null && session != id) return
    handler.removeCallbacks(timeout)
    runCatching { tone?.stop() }
    runCatching { motor?.cancel() }
    tone = null
    motor = null
    session = null
  }
}
