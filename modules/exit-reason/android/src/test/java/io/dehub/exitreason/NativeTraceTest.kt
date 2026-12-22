package io.dehub.exitreason

import com.google.protobuf.CodedOutputStream
import java.io.ByteArrayOutputStream
import org.junit.Assert.assertEquals
import org.junit.Test

class NativeTraceTest {
  private fun message(write: CodedOutputStream.() -> Unit): ByteArray {
    val bytes = ByteArrayOutputStream()
    val output = CodedOutputStream.newInstance(bytes)
    write.invoke(output)
    output.flush()
    return bytes.toByteArray()
  }

  private fun thread(tid: Int, file: String) = message {
    writeUInt32(1, tid)
    writeByteArray(2, message {
      writeString(2, "private thread name")
      writeByteArray(4, message {
        writeUInt64(1, 1234L)
        writeString(6, file)
      })
    })
  }

  @Test fun extractsOnlyTheFaultingThread() {
    val dump = message {
      writeUInt32(6, 42)
      writeByteArray(10, message { writeString(2, "SIGSEGV") })
      writeByteArray(16, thread(12, "libunrelated.so"))
      writeByteArray(16, thread(42, "/private/app/libplayer.so"))
    }
    assertEquals("SIGSEGV\nlibplayer.so+0x4d2", NativeTrace.read(dump.inputStream()))
  }
}
