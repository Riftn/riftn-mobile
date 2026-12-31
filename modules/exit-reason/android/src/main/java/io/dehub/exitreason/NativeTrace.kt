package io.dehub.exitreason

import com.google.protobuf.CodedInputStream
import java.io.InputStream

// Android debuggerd/proto/tombstone.proto. Read only the faulting thread's
// relative program counters and library names. Never upload registers or memory.
internal object NativeTrace {
  private fun CodedInputStream.fields(consume: (Int) -> Unit) {
    while (true) {
      val tag = readTag()
      if (tag == 0) break
      consume(tag)
    }
  }

  fun read(stream: InputStream): String? {
    val input = CodedInputStream.newInstance(stream)
    input.setSizeLimit(2 * 1024 * 1024)
    var tid = -1
    var signal = ""
    val threads = mutableMapOf<Int, ByteArray>()
    while (true) {
      when (val tag = input.readTag()) {
        0 -> break
        48 -> tid = input.readUInt32()
        82 -> {
          val info = CodedInputStream.newInstance(input.readByteArray())
          info.fields { if (it == 18) signal = info.readString().take(24) else info.skipField(it) }
        }
        130 -> {
          val entry = CodedInputStream.newInstance(input.readByteArray())
          var key = -1
          var value: ByteArray? = null
          entry.fields {
            when (it) {
              8 -> key = entry.readUInt32()
              18 -> value = entry.readByteArray()
              else -> entry.skipField(it)
            }
          }
          if (key > 0 && (tid < 0 || key == tid)) value?.let { threads[key] = it }
        }
        else -> input.skipField(tag)
      }
      if (threads.containsKey(tid) && signal.isNotEmpty()) break
    }
    val thread = CodedInputStream.newInstance(threads[tid] ?: return null)
    val lines = mutableListOf(signal.filter { it in 'A'..'Z' })
    thread.fields { tag ->
      if (tag == 34 && lines.size <= 16) {
        val frame = CodedInputStream.newInstance(thread.readByteArray())
        var pc = 0L
        var library = "unknown"
        frame.fields {
          when (it) {
            8 -> pc = frame.readUInt64()
            50 -> library = frame.readString().substringAfterLast('/').take(64)
              .takeIf { name -> name.matches(Regex("[a-zA-Z0-9_.+-]+[.](so|apk|oat|dex)")) } ?: "unknown"
            else -> frame.skipField(it)
          }
        }
        lines.add("$library+0x${pc.toString(16)}")
      } else thread.skipField(tag)
    }
    return lines.joinToString("\n").trim().ifEmpty { null }
  }
}
