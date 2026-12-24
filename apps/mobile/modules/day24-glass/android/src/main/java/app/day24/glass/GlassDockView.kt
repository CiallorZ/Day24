package app.day24.glass

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.os.Build
import android.util.Log
import android.view.View
import android.view.ViewTreeObserver
import androidx.annotation.RequiresApi
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView
import kotlin.math.ceil
import kotlin.math.max

/** The dock is the only region recorded; user-facing labels stay in React Native. */
class GlassDockView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private var targetTag: Int? = null
  private var source: View? = null
  private var observer: ViewTreeObserver? = null
  private val scrollListener = ViewTreeObserver.OnScrollChangedListener { scheduleCapture() }
  private val layoutListener = ViewTreeObserver.OnGlobalLayoutListener { scheduleCapture() }
  private val captureTask = Runnable { capturePosted = false; dirty = true; invalidate() }
  private var capturePosted = false
  private var dirty = true
  private var dark = false
  private var tintColor = Color.WHITE
  private var panelWidth = 0f
  private var mode = "dock"
  private val density = resources.displayMetrics.density
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
  private val renderer = if (Build.VERSION.SDK_INT >= 33) DockRenderer() else null
  private val backdropRenderer = if (Build.VERSION.SDK_INT >= 31) BackdropRenderer() else null
  private var renderFailed = false

  init {
    setWillNotDraw(false)
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
  }

  fun setTargetTag(tag: Int?) {
    if (targetTag == tag) return
    targetTag = tag
    if (Build.VERSION.SDK_INT >= 33) renderer?.release()
    if (Build.VERSION.SDK_INT >= 31) backdropRenderer?.release()
    if (isAttachedToWindow) connect()
    scheduleCapture()
  }

  fun setPanelWidth(value: Float) {
    if (panelWidth == value) return
    panelWidth = value
    scheduleCapture()
  }

  fun setDark(value: Boolean) {
    dark = value
    scheduleCapture()
  }

  fun setTintColor(value: String) {
    tintColor = try { Color.parseColor(value) } catch (_: IllegalArgumentException) { if (dark) Color.DKGRAY else Color.WHITE }
    scheduleCapture()
  }

  fun setMode(value: String) {
    val next = if (value == "backdrop") "backdrop" else "dock"
    if (mode == next) return
    mode = next
    dirty = true
    scheduleCapture()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    connect()
    scheduleCapture()
  }

  override fun onDetachedFromWindow() {
    disconnect()
    removeCallbacks(captureTask)
    capturePosted = false
    if (Build.VERSION.SDK_INT >= 33) renderer?.release()
    if (Build.VERSION.SDK_INT >= 31) backdropRenderer?.release()
    dirty = true
    super.onDetachedFromWindow()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    scheduleCapture()
  }

  private fun connect() {
    disconnect()
    source = targetTag?.let { tag -> appContext.findView<View>(tag) }
    observer = source?.viewTreeObserver?.takeIf { it.isAlive }
    observer?.addOnScrollChangedListener(scrollListener)
    observer?.addOnGlobalLayoutListener(layoutListener)
    dirty = true
  }

  private fun disconnect() {
    observer?.takeIf { it.isAlive }?.let {
      it.removeOnScrollChangedListener(scrollListener)
      it.removeOnGlobalLayoutListener(layoutListener)
    }
    observer = null
    source = null
  }

  private fun scheduleCapture() {
    if (capturePosted) return
    capturePosted = true
    postOnAnimation(captureTask)
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    if (width == 0 || height == 0) return
    if (source == null && targetTag != null && isAttachedToWindow) connect()
    val target = source
    if (mode == "backdrop") {
      if (!renderFailed && Build.VERSION.SDK_INT >= 31 && canvas.isHardwareAccelerated && target?.isAttachedToWindow == true && backdropRenderer != null) {
        try {
          if (dirty) {
            val ownPosition = IntArray(2)
            val targetPosition = IntArray(2)
            getLocationInWindow(ownPosition)
            target.getLocationInWindow(targetPosition)
            backdropRenderer.capture(target, width, height, targetPosition[0] - ownPosition[0], targetPosition[1] - ownPosition[1], density)
            dirty = false
          }
          backdropRenderer.draw(canvas)
        } catch (failure: RuntimeException) {
          renderFailed = true
          Log.w("Day24Glass", "Using composited modal scrim after backdrop blur failed", failure)
        }
      }
      return
    }
    if (panelWidth <= 0) return
    if (!renderFailed && Build.VERSION.SDK_INT >= 33 && canvas.isHardwareAccelerated && target?.isAttachedToWindow == true && renderer != null) {
      try {
        if (dirty) {
          val dockPosition = IntArray(2)
          val targetPosition = IntArray(2)
          getLocationInWindow(dockPosition)
          target.getLocationInWindow(targetPosition)
          renderer.capture(target, width, height, panelWidth * density, targetPosition[0] - dockPosition[0], targetPosition[1] - dockPosition[1], tintColor, dark, density)
          dirty = false
        }
        renderer.draw(canvas)
        return
      } catch (failure: RuntimeException) {
        renderFailed = true
        Log.w("Day24Glass", "Using composited dock after hardware capture failed", failure)
      }
    }
    // Translucent composited fallback: first layout, target handover and
    // unsupported capture paths must never regress into an opaque dark block.
    val panelRight = panelWidth * density
    val radius = height / 2f
    paint.style = Paint.Style.FILL
    paint.color = tintColor
    paint.alpha = if (dark) 88 else 104
    canvas.drawRoundRect(0f, 0f, panelRight, height.toFloat(), radius, radius, paint)
    canvas.drawRoundRect(width - height.toFloat(), 0f, width.toFloat(), height.toFloat(), radius, radius, paint)
    paint.style = Paint.Style.STROKE
    paint.strokeWidth = max(1f, density * 0.75f)
    paint.color = Color.WHITE
    paint.alpha = if (dark) 38 else 86
    canvas.drawRoundRect(0f, 0f, panelRight, height.toFloat(), radius, radius, paint)
    canvas.drawRoundRect(width - height.toFloat(), 0f, width.toFloat(), height.toFloat(), radius, radius, paint)
    paint.style = Paint.Style.FILL
  }
}

@RequiresApi(31)
private class BackdropRenderer {
  private val node = RenderNode("Day24GlassBackdrop")
  private val scale = 0.25f
  private var effectKey: List<Any>? = null

  fun capture(source: View, width: Int, height: Int, offsetX: Int, offsetY: Int, density: Float) {
    val scaledWidth = max(1, ceil(width * scale).toInt())
    val scaledHeight = max(1, ceil(height * scale).toInt())
    node.setPosition(0, 0, scaledWidth, scaledHeight)
    val recording = node.beginRecording(scaledWidth, scaledHeight)
    try {
      recording.scale(scale, scale)
      recording.translate(offsetX.toFloat(), offsetY.toFloat())
      source.draw(recording)
    } finally {
      node.endRecording()
    }
    val key = listOf(scaledWidth, scaledHeight, density)
    if (effectKey != key) {
      val blur = max(1f, 24f * density * scale)
      node.setRenderEffect(RenderEffect.createBlurEffect(blur, blur, Shader.TileMode.CLAMP))
      effectKey = key
    }
  }

  fun draw(canvas: Canvas) {
    val saved = canvas.save()
    canvas.scale(1f / scale, 1f / scale)
    canvas.drawRenderNode(node)
    canvas.restoreToCount(saved)
  }

  fun release() {
    node.discardDisplayList()
    node.setRenderEffect(null)
    effectKey = null
  }
}

@RequiresApi(33)
private class DockRenderer {
  private val node = RenderNode("Day24GlassROI")
  private val shader = RuntimeShader(GLASS_SHADER)
  private val scale = 0.5f
  private var margin = 0f
  private var effectKey: List<Any>? = null

  fun capture(source: View, width: Int, height: Int, panel: Float, offsetX: Int, offsetY: Int, tint: Int, dark: Boolean, density: Float) {
    // Half-resolution sampling with a narrow overscan band for refraction.
    margin = ceil(12f * density * scale)
    val w = ceil(width * scale + 2f * margin).toInt()
    val h = ceil(height * scale + 2f * margin).toInt()
    node.setPosition(0, 0, w, h)
    val recording = node.beginRecording(w, h)
    try {
      recording.drawColor(tint)
      recording.clipRect(0, 0, w, h)
      recording.translate(margin, margin)
      recording.scale(scale, scale)
      recording.translate(offsetX.toFloat(), offsetY.toFloat())
      source.draw(recording)
    } finally {
      node.endRecording()
    }
    val key = listOf(width, height, panel, tint, dark, density)
    if (effectKey != key) {
      shader.setFloatUniform("dockSize", width * scale, height * scale)
      shader.setFloatUniform("panelWidth", panel * scale)
      shader.setFloatUniform("margin", margin)
      shader.setFloatUniform("pixelDensity", density * scale)
      shader.setFloatUniform("material", Color.red(tint) / 255f, Color.green(tint) / 255f, Color.blue(tint) / 255f, if (dark) 0.46f else 0.44f)
      val blur = max(1f, 3.5f * density * scale)
      node.setRenderEffect(RenderEffect.createChainEffect(
        RenderEffect.createRuntimeShaderEffect(shader, "backdrop"),
        RenderEffect.createBlurEffect(blur, blur, Shader.TileMode.CLAMP)
      ))
      effectKey = key
    }
  }

  fun draw(canvas: Canvas) {
    val saved = canvas.save()
    canvas.scale(1f / scale, 1f / scale)
    canvas.translate(-margin, -margin)
    canvas.drawRenderNode(node)
    canvas.restoreToCount(saved)
  }

  fun release() {
    node.discardDisplayList()
    node.setRenderEffect(null)
    effectKey = null
  }
}

// Original AGSL implementation inspired by RustLiquidGlass's local capsule
// geometry, directional rim and dirty-region pipeline (Apache-2.0 upstream).
// Background is sampled once per pixel; no icon or label is distorted.
private const val GLASS_SHADER = """
  uniform shader backdrop;
  uniform float2 dockSize;
  uniform float panelWidth;
  uniform float margin;
  uniform float pixelDensity;
  uniform float4 material;

  float2 capsuleVector(float2 p, float2 size) {
    float radius = size.y * 0.5;
    float segment = max(0.0, size.x * 0.5 - radius);
    return p - float2(clamp(p.x, -segment, segment), 0.0);
  }

  half4 main(float2 xy) {
    float2 p = xy - float2(margin);
    float diameter = dockSize.y;
    float2 a = capsuleVector(p - float2(panelWidth * 0.5, diameter * 0.5), float2(panelWidth, diameter));
    float2 b = p - float2(dockSize.x - diameter * 0.5, diameter * 0.5);
    float2 v = length(a) < length(b) ? a : b;
    float distance = length(v) - diameter * 0.5;
    float mask = 1.0 - smoothstep(-0.45, 0.65, distance);
    if (mask <= 0.0) return half4(0.0);
    float2 normal = v / max(length(v), 0.01);
    float inside = max(0.0, -distance / pixelDensity);
    float bevel = 1.0 - smoothstep(0.0, 8.0, inside);
    float2 refract = -normal * (bevel * bevel) * 5.0 * pixelDensity;
    half3 color = mix(backdrop.eval(xy + refract).rgb, half3(material.rgb), half(material.a));
    float facing = max(0.0, dot(normal, normalize(float2(-0.6, -0.8))));
    float rim = 1.0 - smoothstep(0.15, 1.2, inside);
    float shoulder = smoothstep(0.3, 1.15, inside) * (1.0 - smoothstep(1.5, 4.5, inside));
    color += (half3(1.0) - color) * half(rim * (0.12 + 0.42 * facing) + shoulder * facing * 0.17);
    color *= half(1.0 - shoulder * max(normal.y, 0.0) * 0.09);
    return half4(color * half(mask), half(mask));
  }
"""
