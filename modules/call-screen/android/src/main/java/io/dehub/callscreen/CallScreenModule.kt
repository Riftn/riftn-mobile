package io.dehub.callscreen

import android.app.KeyguardManager
import android.app.NotificationManager
import android.content.Context
import android.media.AudioManager
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.lang.ref.WeakReference

class CallScreenModule : Module() {
  private val ring = ForegroundRing()
  private val earScreen = EarScreenOff()

  override fun definition() = ModuleDefinition {
    Name("RiftnCallScreen")
    Events("onCallAction")

    Constant("supported") { true }

    Function("isKeyguardLocked") {
      appContext.reactContext?.getSystemService(KeyguardManager::class.java)?.isKeyguardLocked ?: true
    }

    // The app plays picked ringtones itself, so it asks how loud the phone may be.
    Function("ringerMode") {
      val context = appContext.reactContext
      val audio = context?.getSystemService(AudioManager::class.java)
      val filter = context?.getSystemService(NotificationManager::class.java)?.currentInterruptionFilter
      when {
        audio == null -> "normal"
        audio.ringerMode == AudioManager.RINGER_MODE_SILENT -> "silent"
        filter != null && filter != NotificationManager.INTERRUPTION_FILTER_ALL &&
          filter != NotificationManager.INTERRUPTION_FILTER_UNKNOWN -> "silent"
        audio.ringerMode == AudioManager.RINGER_MODE_VIBRATE ||
          audio.getStreamVolume(AudioManager.STREAM_RING) == 0 -> "vibrate"
        else -> "normal"
      }
    }

    AsyncFunction("setSystemRingtone") { id: String, _: Boolean, ringing: Boolean ->
      if (ringing) {
        appContext.reactContext?.applicationContext?.let { ring.start(it, id) }
      } else {
        ring.stop(id)
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("setEarScreenOff") { on: Boolean ->
      appContext.reactContext?.applicationContext?.let { earScreen.set(it, on) }
    }.runOnQueue(Queues.MAIN)

    OnDestroy {
      ring.stop()
      earScreen.release()
    }

    AsyncFunction("getVoipToken") { null as String? }

    AsyncFunction("completeDecline") { workId: String, success: Boolean ->
      DeclineCallWorker.acknowledge(workId, success)
    }

    AsyncFunction("takePendingActions") {
      val context = appContext.reactContext?.applicationContext ?: return@AsyncFunction emptyList<Map<String, String>>()
      CallNotifier.takePending(context)
    }

    /** The call ended or was answered in the app: stop ringing, stop showing over the lock screen. */
    AsyncFunction("endCall") { sessionId: String ->
      appContext.reactContext?.applicationContext?.let { CallNotifier.cancel(it, sessionId) }
      CallActivityListener.releaseLock()
    }

    AsyncFunction("requestUnlock") {
      CallActivityListener.requestUnlock()
    }

    OnStartObserving { listening = WeakReference(this@CallScreenModule) }
    OnStopObserving { if (listening?.get() === this@CallScreenModule) listening = null }
  }

  companion object {
    @Volatile private var listening: WeakReference<CallScreenModule>? = null

    /** Hands a call action to JS now if it is listening, otherwise keeps it until JS asks. */
    fun deliver(context: Context, action: String, sessionId: String, type: String?) {
      val module = listening?.get()
      if (module != null) {
        try {
          module.sendEvent(
            "onCallAction",
            mapOf("action" to action, "sessionId" to sessionId, "callType" to (type ?: "audio")),
          )
          return
        } catch (_: Throwable) {
          // Fall through and keep it for later.
        }
      }
      if (action != "decline") CallNotifier.remember(context, action, sessionId, type)
    }
  }
}
