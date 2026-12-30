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

/** 底栏只记录胶囊和搜索钮附近的背景，文字、图标和滑块由 React Native 绘制。 */
class GlassDockView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private var targetTag: Int? = null
  private var source: View? = null
  private var observer: ViewTreeObserver? = null
  private val scrollListener = ViewTreeObserver.OnScrollChangedListener { captureAfterSettle() }
  private val layoutListener = ViewTreeObserver.OnGlobalLayoutListener { captureAfterSettle() }
  private val captureTask = Runnable { scheduleCapture() }
  private val ownPosition = IntArray(2)
  private val targetPosition = IntArray(2)
  private var dirty = true
  private var dark = false
  private var tintColor = Color.WHITE
  private var panelWidth = 0f
  private var blurRadius = 16f
  private var mode = "dock"
  private val density = resources.displayMetrics.density
  private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
  private var renderer: DockRenderer? = null
  private var backdropRenderer: BackdropRenderer? = null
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
    if (dark == value) return
    dark = value
    scheduleCapture()
  }

  fun setBlurRadius(value: Float) {
    if (!value.isFinite() || value <= 0f || value == blurRadius) return
    blurRadius = value
    scheduleCapture()
  }

  fun setTintColor(value: String) {
    val next = try { Color.parseColor(value) } catch (failure: IllegalArgumentException) {
      Log.w("Day24Glass", "玻璃染色解析失败，使用主题底色", failure)
      if (dark) Color.DKGRAY else Color.WHITE
    }
    if (next == tintColor) return
    tintColor = next
    scheduleCapture()
  }

  fun setMode(value: String) {
    val next = if (value == "backdrop") "backdrop" else "dock"
    if (mode == next) return
    mode = next
    if (Build.VERSION.SDK_INT >= 33) renderer?.release()
    if (Build.VERSION.SDK_INT >= 31) backdropRenderer?.release()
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
    removeCallbacks(captureTask)
    dirty = true
    invalidate()
  }

  // 切页、尺寸和材质变化立即失效。连续滚动或布局期间复用已有节点，停稳后只补录一次。
  private fun captureAfterSettle() {
    if (dirty || renderFailed || !isAttachedToWindow) return
    removeCallbacks(captureTask)
    postDelayed(captureTask, 80L)
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    if (width == 0 || height == 0) return
    if (source == null && targetTag != null && isAttachedToWindow) connect()
    val target = source
    if (mode == "backdrop") {
      if (!renderFailed && Build.VERSION.SDK_INT >= 31 && canvas.isHardwareAccelerated && target?.isAttachedToWindow == true) {
        try {
          val backdrop = backdropRenderer ?: BackdropRenderer().also { backdropRenderer = it }
          if (dirty) {
            // 弹层和主页面可能分属两个窗口，统一在屏幕坐标系对齐采样。
            getLocationOnScreen(ownPosition)
            target.getLocationOnScreen(targetPosition)
            backdrop.capture(target, width, height, targetPosition[0] - ownPosition[0], targetPosition[1] - ownPosition[1], blurRadius * density)
            dirty = false
          }
          backdrop.draw(canvas)
        } catch (failure: RuntimeException) {
          renderFailed = true
          Log.w("Day24Glass", "Using composited modal scrim after backdrop blur failed", failure)
        }
      }
      return
    }
    if (panelWidth <= 0) return
    if (!renderFailed && Build.VERSION.SDK_INT >= 33 && canvas.isHardwareAccelerated && target?.isAttachedToWindow == true) {
      try {
        // 着色器也在保护范围内按需创建，弹层不会编译底栏的着色器。
        val dock = renderer ?: DockRenderer().also { renderer = it }
        if (dirty) {
          getLocationInWindow(ownPosition)
          target.getLocationInWindow(targetPosition)
          dock.capture(target, width, height, panelWidth * density, targetPosition[0] - ownPosition[0], targetPosition[1] - ownPosition[1], tintColor, dark, density, blurRadius)
          dirty = false
        }
        dock.draw(canvas)
        return
      } catch (failure: RuntimeException) {
        renderFailed = true
        Log.w("Day24Glass", "Using composited dock after hardware capture failed", failure)
      }
    }
    // 首次布局、切换采样目标和硬件异常时，保留同一套半透明轮廓。
    val panelRight = panelWidth * density
    val hasSearch = width - panelRight >= height * 0.5f
    val radius = height / 2f
    paint.style = Paint.Style.FILL
    paint.color = tintColor
    paint.alpha = if (dark) 88 else 104
    canvas.drawRoundRect(0f, 0f, panelRight, height.toFloat(), radius, radius, paint)
    if (hasSearch) canvas.drawRoundRect(width - height.toFloat(), 0f, width.toFloat(), height.toFloat(), radius, radius, paint)
    paint.style = Paint.Style.STROKE
    paint.strokeWidth = max(1f, density * 0.75f)
    paint.color = Color.WHITE
    paint.alpha = if (dark) 38 else 86
    canvas.drawRoundRect(0f, 0f, panelRight, height.toFloat(), radius, radius, paint)
    if (hasSearch) canvas.drawRoundRect(width - height.toFloat(), 0f, width.toFloat(), height.toFloat(), radius, radius, paint)
    paint.style = Paint.Style.FILL
  }
}

@RequiresApi(31)
private class BackdropRenderer {
  private val node = RenderNode("Day24GlassBackdrop")
  // 全屏遮罩只保留低频背景，四分之一边长采样，文字和玻璃轮廓仍按原分辨率绘制。
  private val scale = 0.25f
  private var effectKey: List<Any>? = null

  fun capture(source: View, width: Int, height: Int, offsetX: Int, offsetY: Int, blurPx: Float) {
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
    val key = listOf(scaledWidth, scaledHeight, blurPx)
    if (effectKey != key) {
      val blur = max(1f, blurPx * scale)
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

  fun capture(source: View, width: Int, height: Int, panel: Float, offsetX: Int, offsetY: Int, tint: Int, dark: Boolean, density: Float, blurRadius: Float) {
    // 半分辨率局部采样，保留折射需要的边缘余量。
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
    val key = listOf(width, height, panel, tint, dark, density, blurRadius)
    if (effectKey != key) {
      shader.setFloatUniform("dockSize", width * scale, height * scale)
      shader.setFloatUniform("panelWidth", panel * scale)
      shader.setFloatUniform("margin", margin)
      shader.setFloatUniform("pixelDensity", density * scale)
      shader.setFloatUniform("material", Color.red(tint) / 255f, Color.green(tint) / 255f, Color.blue(tint) / 255f, if (dark) 0.34f else 0.28f)
      val blur = max(1f, blurRadius.coerceIn(12f, 16f) * 0.5f * density * scale)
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

// 参考 RustLiquidGlass（Apache-2.0）的胶囊几何、方向高光和局部更新思路。
// 斜面沿法线压缩背景，每个像素只采样一次，文字和图标不参与折射。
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
    bool hasSearch = dockSize.x - panelWidth >= diameter * 0.5;
    float2 v = hasSearch && dot(b, b) < dot(a, a) ? b : a;
    float distance = length(v) - diameter * 0.5;
    float mask = 1.0 - smoothstep(-0.45, 0.65, distance);
    if (mask <= 0.0) return half4(0.0);
    float2 normal = v / max(length(v), 0.01);
    float inside = max(0.0, -distance / pixelDensity);
    float bevel = 1.0 - smoothstep(0.0, 12.0, inside);
    float2 offset = -normal * (bevel * bevel * 6.5 + bevel * 0.8) * pixelDensity;
    half3 color = mix(backdrop.eval(xy + offset).rgb, half3(material.rgb), half(material.a - bevel * 0.11));
    float facing = dot(normal, float2(-0.6, -0.8));
    float key = max(0.0, facing);
    float bounce = max(0.0, -facing);
    float rim = 1.0 - smoothstep(0.12, 1.4, inside);
    float shoulder = smoothstep(0.3, 1.15, inside) * (1.0 - smoothstep(1.5, 5.0, inside));
    float spec = rim * (0.10 + 0.64 * key * key + 0.42 * bounce * bounce);
    color *= half(1.0 - shoulder * (0.045 + 0.09 * bounce));
    color += (half3(1.0) - color) * half(spec + shoulder * key * 0.15);
    return half4(color * half(mask), half(mask));
  }
"""
