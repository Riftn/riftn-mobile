package io.dehub.mediabridge

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.database.ContentObserver
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.PowerManager
import android.os.Looper
import android.provider.Settings
import android.util.Log
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Hand-off point between MainActivity's key dispatch and JS. The activity
 * calls [emit] for every volume key press; the module forwards it.
 */
object VolumeKeyEvents {
  @Volatile internal var listener: ((String) -> Unit)? = null

  fun emit(direction: String) {
    try { listener?.invoke(direction) } catch (_: Throwable) {}
  }
}

/**
 * Small native capabilities that arrived together in one store build:
 * hardware volume key presses (for "volume up unmutes the video") and the
 * flag that tells JS this binary can share its screen while live (the
 * mediaProjection service is switched on in MainApplication).
 *
 * Volume up is caught two ways, because neither sees every press:
 * - the activity's key dispatch (MainActivity), which also sees a press at
 *   full volume but misses presses while a dialog window (a sheet or a
 *   modal player) has focus;
 * - the media volume going up, which is seen whatever window has focus.
 * Both are wired as soon as the module loads; a press seen twice just
 * unmutes twice.
 */
class MediaBridgeModule : Module() {
  private var observer: ContentObserver? = null
  private var lastVolume = -1
  private var lastEmit = 0L

  private fun emitUp(source: String) {
    val now = android.os.SystemClock.uptimeMillis()
    if (now - lastEmit < 150) return
    lastEmit = now
    Log.d(TAG, "volume up ($source)")
    // The volume observer can also fire when audio moves to another output.
    val hardwareKey = source == "key" && appContext.currentActivity?.hasWindowFocus() == true
    try { sendEvent("onVolumeKey", mapOf("direction" to "up", "hardwareKey" to hardwareKey)) } catch (_: Throwable) {}
  }

  private fun startWatching() {
    VolumeKeyEvents.listener = { direction ->
      if (direction == "up") emitUp("key")
      else try { sendEvent("onVolumeKey", mapOf("direction" to direction)) } catch (_: Throwable) {}
    }
    if (observer != null) return
    val context = appContext.reactContext?.applicationContext ?: return
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
    lastVolume = audio.getStreamVolume(AudioManager.STREAM_MUSIC)
    val watcher = object : ContentObserver(Handler(Looper.getMainLooper())) {
      override fun onChange(selfChange: Boolean) {
        val volume = audio.getStreamVolume(AudioManager.STREAM_MUSIC)
        if (volume > lastVolume) emitUp("volume")
        lastVolume = volume
      }
    }
    context.contentResolver.registerContentObserver(Settings.System.CONTENT_URI, true, watcher)
    observer = watcher
    Log.d(TAG, "watching volume")
  }

  private fun stopWatching() {
    VolumeKeyEvents.listener = null
    val watcher = observer ?: return
    observer = null
    try { appContext.reactContext?.applicationContext?.contentResolver?.unregisterContentObserver(watcher) } catch (_: Throwable) {}
  }

  override fun definition() = ModuleDefinition {
    Name("RiftnMediaBridge")
    Events("onVolumeKey", "onShared")

    // React Native's own share screen only takes text on Android. This one takes
    // a PNG, as a content:// address the receiving app is allowed to read.
    Function("sharePicture") { uri: String ->
      val activity = appContext.currentActivity
      if (activity == null) {
        false
      } else {
        val picture = Uri.parse(uri)
        val send = Intent(Intent.ACTION_SEND).apply {
          type = "image/png"
          putExtra(Intent.EXTRA_STREAM, picture)
          clipData = ClipData.newRawUri(null, picture)
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        activity.startActivity(Intent.createChooser(send, null))
        true
      }
    }

    // The phone's share menu: what came in, and which chats it may offer.
    Function("takeShared") { appContext.reactContext?.let { SharedInbox.take(it) } }
    Function("discardShared") { id: String -> appContext.reactContext?.let { SharedInbox.discard(it, id) } }
    Function("publishShareTargets") { targets: List<Map<String, Any?>> ->
      appContext.reactContext?.applicationContext?.let { ShareTargets.publish(it, targets) }
    }
    Function("shareTargetUsed") { target: Map<String, Any?> ->
      appContext.reactContext?.applicationContext?.let { ShareTargets.used(it, target) }
    }
    Function("clearShareTargets") { appContext.reactContext?.applicationContext?.let { ShareTargets.clear(it) } }

    Constant("liveScreenShare") { true }

    // Sharing the whole screen into a call. True from the first build that
    // carries the call SDK's screen capture library (android/gradle.properties).
    Constant("callScreenShare") { true }

    // The phone is hot enough that Android is already slowing it down.
    Function("isThermallyConstrained") {
      val power = appContext.reactContext?.getSystemService(Context.POWER_SERVICE) as? PowerManager
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && power != null
        && power.currentThermalStatus >= PowerManager.THERMAL_STATUS_SEVERE
    }

    // Android shows its own consent dialog from getDisplayMedia; nothing to open here.
    AsyncFunction("showBroadcastPicker") { false }

    // The app's memory in MB (Java heap in use plus native heap), read when a
    // Short gets stuck.
    Function("memoryFootprintMB") {
      val runtime = Runtime.getRuntime()
      val java = runtime.totalMemory() - runtime.freeMemory()
      val native = android.os.Debug.getNativeHeapAllocatedSize()
      Math.round((java + native) / 1_048_576.0).toDouble()
    }

    // Shrink a picked video to H.264 with its short side at `shortSide` px,
    // on the phone's video hardware (Media3 Transformer). Resolves the new
    // file's URI. Callers fall back to the original on any failure.
    AsyncFunction("shrinkVideo") { input: String, shortSide: Int, promise: Promise ->
      VideoShrink.start(appContext.reactContext?.applicationContext, input, shortSide, promise)
    }

    AsyncFunction("muteCameraVideo") { input: String, promise: Promise ->
      VideoShrink.start(appContext.reactContext?.applicationContext, input, null, promise)
    }

    OnCreate {
      SharedInbox.listener = { sendEvent("onShared", emptyMap<String, Any>()) }
      startWatching()
    }
    OnStartObserving { startWatching() }
    OnDestroy {
      SharedInbox.listener = null
      stopWatching()
    }
  }

  companion object {
    private const val TAG = "RiftnMediaBridge"
  }
}
