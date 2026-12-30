package app.day24.location

import android.Manifest
import android.annotation.SuppressLint
import android.location.Location
import android.location.LocationManager
import android.os.CancellationSignal
import android.os.SystemClock
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.core.content.PermissionChecker
import androidx.core.location.LocationManagerCompat
import com.facebook.react.common.LifecycleState
import com.facebook.react.bridge.ReactContext
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

class Day24LocationModule : Module() {
  private val context get() = checkNotNull(appContext.reactContext as? ReactContext)
  private val pending = ConcurrentHashMap<Int, CompletableDeferred<Location?>>()
  private val sources = listOf(LocationManager.FUSED_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER)

  private fun hasAccess() = PermissionChecker.checkSelfPermission(
    context, Manifest.permission.ACCESS_COARSE_LOCATION
  ) == PermissionChecker.PERMISSION_GRANTED

  private fun manager(): LocationManager {
    check(context.lifecycleState == LifecycleState.RESUMED) { "定位仅限应用前台" }
    check(hasAccess()) { "系统未允许访问位置" }
    val manager = checkNotNull(context.getSystemService(LocationManager::class.java))
    check(LocationManagerCompat.isLocationEnabled(manager)) { "系统定位已关闭" }
    return manager
  }

  private fun Location.snapshot() = mapOf(
    "latitude" to latitude,
    "longitude" to longitude,
    "accuracy" to if (hasAccuracy()) accuracy.toDouble() else null,
    "ageMs" to (SystemClock.elapsedRealtimeNanos() - elapsedRealtimeNanos) / 1_000_000.0
  )

  // 只读可用源的近期缓存。旧系统可能对单个源另有限制，不能据此判定整个应用未授权。
  @SuppressLint("MissingPermission")
  private fun readSources(): Map<String, Any?> {
    val manager = manager()
    val enabled = mutableListOf<String>()
    var newest: Location? = null
    for (source in sources + LocationManager.PASSIVE_PROVIDER) {
      try {
        if (!LocationManagerCompat.hasProvider(manager, source) || !manager.isProviderEnabled(source)) continue
        // 部分系统禁止读取上次位置，但仍允许前台单次定位。两种能力独立判断。
        if (source != LocationManager.PASSIVE_PROVIDER) enabled.add(source)
        val cached = manager.getLastKnownLocation(source)
        if (cached != null && cached.elapsedRealtimeNanos > (newest?.elapsedRealtimeNanos ?: 0)) newest = cached
      } catch (error: SecurityException) {
        if (!hasAccess()) throw error
        Log.w("Day24Location", "系统限制了定位源 $source", error)
      } catch (error: IllegalArgumentException) {
        Log.w("Day24Location", "定位源已不可用 $source", error)
      }
    }
    return mapOf("providers" to enabled, "cached" to newest?.snapshot())
  }

  @SuppressLint("MissingPermission")
  private suspend fun current(source: String, timeoutMs: Int, id: Int) = withContext(Dispatchers.Main.immediate) {
    require(source in sources)
    val manager = manager()
    val signal = CancellationSignal()
    val result = CompletableDeferred<Location?>()
    pending[id] = result
    try {
      LocationManagerCompat.getCurrentLocation(manager, source, signal, ContextCompat.getMainExecutor(context)) {
        result.complete(it)
      }
      withTimeoutOrNull(timeoutMs.toLong()) { result.await()?.snapshot() }
    } finally {
      pending.remove(id, result)
      signal.cancel()
    }
  }

  override fun definition() = ModuleDefinition {
    Name("Day24Location")
    Function("hasAccess") { hasAccess() }
    Function("hasPreciseAccess") {
      PermissionChecker.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PermissionChecker.PERMISSION_GRANTED
    }
    AsyncFunction("readSources") { readSources() }
    AsyncFunction("current") Coroutine { source: String, timeoutMs: Int, id: Int -> current(source, timeoutMs, id) }
    Function("cancel") { id: Int -> pending[id]?.complete(null) ?: false }
    OnActivityEntersBackground {
      pending.values.toList().forEach { it.complete(null) }
    }
  }
}
