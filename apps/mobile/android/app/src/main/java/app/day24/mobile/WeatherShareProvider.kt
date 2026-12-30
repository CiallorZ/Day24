package app.day24.mobile

import android.content.ClipData
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Intent
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.provider.OpenableColumns
import android.util.Base64
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import java.io.FileNotFoundException
import java.util.UUID

class WeatherShareProvider : ContentProvider() {
  private data class Image(val id: String, val bytes: ByteArray, val until: Long)

  companion object {
    @Volatile private var image: Image? = null
    private const val filename = "Day24-weather.png"

    fun stage(authority: String, bytes: ByteArray): Uri {
      val item = Image(UUID.randomUUID().toString(), bytes, SystemClock.elapsedRealtime() + 120_000)
      image = item
      val id = item.id
      android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
        if (image?.id == id) image = null
      }, 120_000)
      return Uri.Builder().scheme("content").authority(authority).appendPath(item.id).appendPath(filename).build()
    }
  }

  override fun onCreate() = true

  private fun resolve(uri: Uri): Image? {
    val item = image ?: return null
    return item.takeIf { uri.pathSegments == listOf(it.id, filename) && SystemClock.elapsedRealtime() < it.until }
  }

  override fun getType(uri: Uri) = if (resolve(uri) != null) "image/png" else null

  override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
    val item = resolve(uri) ?: throw FileNotFoundException("天气卡片已失效")
    if (mode != "r") throw FileNotFoundException("天气卡片仅可读取")
    // 通过匿名管道向用户选中的分享目标提供数据，不创建图片文件。
    return openPipeHelper(uri, "image/png", null, item.bytes) { output, _, _, _, data ->
      ParcelFileDescriptor.AutoCloseOutputStream(output).use { it.write(data) }
    }
  }

  override fun query(uri: Uri, projection: Array<out String>?, selection: String?,
    selectionArgs: Array<out String>?, sortOrder: String?): Cursor {
    val columns = projection?.map { it }?.toTypedArray() ?: arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
    val cursor = MatrixCursor(columns)
    resolve(uri)?.let { item ->
      cursor.addRow(columns.map { when (it) {
        OpenableColumns.DISPLAY_NAME -> filename
        OpenableColumns.SIZE -> item.bytes.size
        else -> null
      } })
    }
    return cursor
  }

  override fun insert(uri: Uri, values: ContentValues?): Uri? = null
  override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?) = 0
  override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?) = 0
}

class WeatherShareModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "Day24WeatherShare"

  @ReactMethod
  fun shareImage(encoded: String, promise: Promise) {
    val activity = context.currentActivity
    if (activity == null) {
      promise.reject("NO_ACTIVITY", "分享需要应用处于前台")
      return
    }
    try {
      require(encoded.length <= 8_000_000) { "天气卡片图片过大" }
      val bytes = Base64.decode(encoded, Base64.NO_WRAP)
      require(bytes.size >= 8 && bytes.take(8) == listOf(-119, 80, 78, 71, 13, 10, 26, 10).map { it.toByte() }) { "图片格式无效" }
      val uri = WeatherShareProvider.stage(context.packageName + ".weather-share", bytes)
      val intent = Intent(Intent.ACTION_SEND).apply {
        type = "image/png"
        putExtra(Intent.EXTRA_STREAM, uri)
        clipData = ClipData.newRawUri("廿四时天气", uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }
      activity.runOnUiThread {
        try {
          activity.startActivity(Intent.createChooser(intent, "分享天气卡片"))
          promise.resolve(null)
        } catch (error: Exception) {
          promise.reject("SHARE_FAILED", error)
        }
      }
    } catch (error: IllegalArgumentException) {
      promise.reject("INVALID_PNG", error)
    }
  }
}

class WeatherSharePackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(WeatherShareModule(context), MiPushModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
