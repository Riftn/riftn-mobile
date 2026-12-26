package io.dehub.callscreen

import android.content.Context
import android.os.PowerManager

/** Turns the screen off while the phone is held to the ear, and back on when it is taken away. */
internal class EarScreenOff {
  private var lock: PowerManager.WakeLock? = null

  @Synchronized
  fun set(context: Context, on: Boolean) {
    if (!on) {
      release()
      return
    }
    if (lock?.isHeld == true) return
    val power = context.getSystemService(PowerManager::class.java) ?: return
    if (!power.isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)) return
    lock = power.newWakeLock(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK, "riftn:call-ear").apply {
      setReferenceCounted(false)
      acquire(MAX_CALL_MS)
    }
  }

  @Synchronized
  fun release() {
    // Still at the ear when the call ends: the screen waits until the phone is taken away.
    lock?.takeIf { it.isHeld }?.release(PowerManager.RELEASE_FLAG_WAIT_FOR_NO_PROXIMITY)
    lock = null
  }

  private companion object {
    /** A lock that is somehow never released still ends by itself. */
    const val MAX_CALL_MS = 4L * 60 * 60 * 1000
  }
}
