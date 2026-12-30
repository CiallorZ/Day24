package app.day24.mobile

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class MiPushModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private val handler = Handler(Looper.getMainLooper())
  override fun getName() = "Day24MiPush"

  private fun supported() = Build.MANUFACTURER.equals("xiaomi", ignoreCase = true) &&
    context.packageName == "app.day24.mobile" && BuildConfig.MIPUSH_APP_ID.isNotEmpty() && BuildConfig.MIPUSH_APP_KEY.isNotEmpty()

  @ReactMethod
  fun available(promise: Promise) {
    promise.resolve(supported())
  }

  @ReactMethod
  fun register(promise: Promise) {
    handler.post {
      if (!supported() || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
        promise.reject("MIPUSH_UNAVAILABLE", "小米推送未配置或通知权限未授权")
        return@post
      }
      try {
        // AAR 未配置时仍可编译，且不会加载、初始化或调用小米 SDK。
        val client = Class.forName("com.xiaomi.mipush.sdk.MiPushClient")
        val getRegId = client.getMethod("getRegId", Context::class.java)
        val existing = getRegId.invoke(null, context) as? String
        if (!existing.isNullOrBlank()) {
          promise.resolve(existing)
          return@post
        }
        client.getMethod("registerPush", Context::class.java, String::class.java, String::class.java)
          .invoke(null, context, BuildConfig.MIPUSH_APP_ID, BuildConfig.MIPUSH_APP_KEY)
        val deadline = SystemClock.elapsedRealtime() + 12_000
        val check = object : Runnable {
          override fun run() {
            try {
              val id = getRegId.invoke(null, context) as? String
              when {
                !id.isNullOrBlank() -> promise.resolve(id)
                SystemClock.elapsedRealtime() >= deadline -> promise.reject("MIPUSH_TIMEOUT", "小米推送登记超时")
                else -> handler.postDelayed(this, 400)
              }
            } catch (error: ReflectiveOperationException) {
              promise.reject("MIPUSH_REGISTRATION", error)
            }
          }
        }
        handler.post(check)
      } catch (error: ReflectiveOperationException) {
        promise.reject("MIPUSH_REGISTRATION", error)
      }
    }
  }

  @ReactMethod
  fun unregister(promise: Promise) {
    handler.post {
      try {
        if (supported()) Class.forName("com.xiaomi.mipush.sdk.MiPushClient")
          .getMethod("unregisterPush", Context::class.java).invoke(null, context)
        promise.resolve(null)
      } catch (error: ReflectiveOperationException) {
        promise.reject("MIPUSH_UNREGISTER", error)
      }
    }
  }
}
