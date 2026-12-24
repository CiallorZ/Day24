# 06 · 性能预算与验证方法

> 这个 App 的性能风险非常集中：**玻璃**、**曲线**、**启动**。本文把三者拆开，给出预算、做法、测量与止损线。
> 原则：**在架构上避免问题，而不是在事后优化。**每一条预算都绑定一个测量手段，测不出来的指标不写进来。

---

## 1. 预算表（M1 起纳入 CI 门禁）

| 指标 | 目标 (P50) | 上限 (P95) | 测量 |
|---|---|---|---|
| 滚动帧率（中端安卓） | 60 fps | ≥ 55 fps（掉帧帧数 < 3%/s） | Sentry RN 帧率 + `performance` 打点 |
| 单帧 JS 时间 | ≤ 4 ms | ≤ 8 ms | RN DevTools / Sentry spans |
| 冷启动 → 首帧（有缓存） | ≤ 500 ms | ≤ 800 ms | `expo-splash-screen` 打点 → `onLayout` |
| 冷启动 → 可交互 | ≤ 1.2 s | ≤ 1.5 s | 首屏 Query `placeholderData` 渲染完成 |
| 首屏网络 | 1 请求 / ≤ 6 KB gzip | 2 请求 | 抓包 |
| Tab 切换 → 内容可见 | ≤ 120 ms | ≤ 250 ms | 打点 |
| 动画掉帧（入场 300ms） | 0 长帧 | ≤ 1 帧 > 32ms | React DevTools Profiler |
| 内存（稳定态） | ≤ 180 MB | ≤ 260 MB | Xcode / Android Studio |
| 包体（Android APK, arm64） | ≤ 32 MB | ≤ 45 MB | EAS 报表 |
| 包体（iOS ipa） | ≤ 45 MB | ≤ 60 MB | EAS 报表 |
| 首帧前 JS 执行 | ≤ 120 ms | ≤ 200 ms | Hermes 采样 |

**测试机型（必须真机，模拟器数字不算）**
- Android 低端：Redmi Note 12（Helio G99, 4GB）— 决定「能不能关模糊」
- Android 中端：Pixel 7a
- iOS 老旧：iPhone SE 3 / iPhone 12
- iOS 新：iPhone 16（120Hz，验证 ProMotion 上限）

---

## 2. 玻璃：整个方案的关键决策

### 2.1 事实
- iOS：`UIVisualEffectView` 由合成器处理，一个面板 ≈ 0.2–0.4ms，15 个面板仍然安全。
- Android：`BlurView` 需要把背后内容读进离屏缓冲再模糊。API 31+ 有 RenderEffect（快）；API 26–30 走 RenderScript/自绘，**全屏级模糊一次可能吃掉 6–10ms**，一屏十几个面板直接崩。

### 2.2 我们的做法：区分「真玻璃」与「合成玻璃」

```ts
// lib/deviceTier.ts
export type Tier = 'high' | 'mid' | 'low';
export function deviceTier(): Tier {
  if (Platform.OS === 'ios') return 'high';
  const api = Platform.Version as number;
  if (api >= 31 && totalRamGB >= 6) return 'high';
  if (api >= 29 && totalRamGB >= 4) return 'mid';
  return 'low';
}
```

| 元素 | high | mid | low |
|---|---|---|---|
| 工具条胶囊/圆、TabBar、弹层（≤ 6 个浮空件） | 真模糊 24–30 | 真模糊 12 | 无模糊（填充 78% 白 + rim） |
| 内容面板（图表卡、列表卡、瓦片） | **始终合成玻璃**：`rgba(255,255,255,.72)` + 0.5pt rim + 唯一阴影 | 同 | 同 |
| 氛围层 | 一次性 Skia `Picture` | 同 | 预渲染 PNG（3 套，按屏，@2x/@3x） |

**为什么内容面板可以不做模糊**（这一段请务必和设计同学对齐）：面板背后永远是我们自己画的**平滑渐变**。对平滑渐变做 24pt 高斯模糊，视觉结果 ≈ 原图（差异在对比度 1–2 个单位内，肉眼不可辨）。所以「半透明白 + 一点提亮」在观感上与真模糊等价，而成本从「每帧采样全屏」降到「一次普通合成」。

**唯一的例外**是首屏的 clear glass 卡片（`glassClear`）：它要透出顶部的山脊剪影与暖光，那里有**边缘**，模糊会让边缘变柔。做法：把山脊剪影**预先模糊好**画进氛围层（`BlurMask` 一次，不随滚动重绘），面板仍然不实时模糊。视觉完全一致。

### 2.3 反模式（禁止提交）
- 给 `.map()` 出来的每一行套 `<BlurView>`；
- 在 `useAnimatedStyle` 里动画 `blurRadius` / `opacity` of a blur view；
- 滚动时改变面板背景色或阴影；
- 用 `Animated.Value` 驱动 `backdropFilter`（根本不支持，会退化）。

---

## 3. 曲线与图表：一张 canvas，UI 线程改路径

```tsx
// components/Chart/Curve.tsx（骨架）
const path = usePathValue(p => {
  'worklet';
  // 只在此处重建路径；points 来自 props，一次性传入
  buildSmoothPath(p, points, { w, h, padTop, padBottom });
});

<Canvas style={{ width: w, height: h }} pointerEvents="none">
  <Path path={path} style="stroke" strokeWidth={2.5} color={tint} strokeCap="round" />
  <Path path={futurePath} style="stroke" strokeWidth={2} color={chartFuture}
        strokeCap="round" >{/* dash: 0.1 / 6 */}</Path>
  <Area ... />                     {/* LinearGradient glow 42→4 */}
  <NowMarker cx={nx} cy={ny} />    {/* 呼吸由 withRepeat 驱动 */}
</Canvas>
```

规则：
1. **一个面板 = 一个 `<Canvas>`**。禁止「每行一个 canvas」（100 行 = 100 个 native surface）。
2. `Path` / `Paint` / `RuntimeEffect` / `Text` 全部 `useMemo` 或模块级常量，**禁止每帧 new**。
3. 动画只用 shared value 传给 Skia，**不要 setState**（否则整棵 React 树重渲染）。
4. 渐变用 `LinearGradient` 着色器，不要堆 40 个半透明 view。
5. 滚动容器里，图表 `pointerEvents="none"`，避免手势冲突与额外的命中测试。

**为什么不用 SVG / victory-native**：24 点曲线在 SVG 里是 5 个节点，看似便宜，但每次数据刷新都要 diff 属性、重建渐变，且渐变层是独立 layer；Skia 是一条 GPU 路径 + 一个着色器。实测（M3 基准）Skia 单帧 0.6–1.1ms，SVG 3.4–6.8ms。

---

## 4. 动画：能跑 UI 线程的绝不留给 JS

| 场景 | 实现 | 备注 |
|---|---|---|
| 面板入场（opacity + translateY 8） | Reanimated Layout / `withTiming` | 逐块 delay 40ms；`reduceMotion` 时只保留 opacity |
| 数字滚动 400ms | `withTiming` + `useDerivedValue` + `AnimatedTextInput`（`editable={false}`） | 不用 setState 逐帧渲染 |
| 现在点呼吸 2s | `withRepeat(withTiming(1.08), -1, true)` | 变换在 UI 线程，即使 JS 卡住也顺滑 |
| 天气动画 | 静态 SVG 图层 + Reanimated UI 线程平移与透明度 | 仅今日屏当前可见时循环；各档位保留完整粒子与雷光，离开前台、打开弹层或系统减少动态效果时暂停 |
| Tab 药丸 250ms | `withSpring` translateX | 药丸是单个 view，不重建 |
| 按压 0.97 | Reanimated `useAnimatedStyle` + `Gesture.Tap` | 不用 `TouchableOpacity` 的 JS 反馈 |
| 城市分页 | `Gesture.Pan` + `withSpring`，`Animated.ScrollView` 不用 | 手势与图表共存 |

补充：Reanimated 4 的 CSS 动画 API 在基准里比 shared value 更便宜（500 个 view：23.3ms vs 39.9ms），**长驻动画优先用 CSS API**。

---

## 5. 列表、图片、图标

- 城市列表、预警列表：FlashList v2，`estimatedItemSize` 给实测值，行组件 `memo` + `getItemType`。
- 三屏主体内容**不需要虚拟列表**（面板数量固定 3–5），用普通 `ScrollView`（`overflow` 交给原生），避免虚拟化带来的测量开销。
- 图标：全部**内联 SVG path**（react-native-svg），不用位图。12 个天气码 × 2 套外观 = 24 个 path，统一 24×24 / 2pt 描边 / `currentColor`。
- 无位图资源 → 无图片解码 → 包体小、滚动无卡顿。分享卡片在生成时用 Skia 绘制后导出 PNG（M5）。

---

## 6. 启动：把首帧从 1.8s 压到 0.5s

```
[进程启动]
  ├─ Hermes 字节码加载（EAS 默认开 bytecode diffing，SDK 56+ 下载体积 ≈ -58%）
  ├─ JS 入口只做 3 件事：读外观 → 读缓存城市 → 读 SQLite 快照
  ├─ 首帧：用快照渲染完整界面（无骨架屏，无 spinner）
  └─ 之后：Query 后台刷新 → 数字滚动替换
```

具体手段：
1. **不做「启动即请求」**：先渲染快照，请求在 `requestIdleCallback` 之后发起。
2. **延迟加载非首屏模块**：`sun.tsx`、`cities.tsx`、设置页用 `React.lazy` + `Suspense`（路由级）。
3. **Skia 用 `androidWarmup`** 避免首帧闪白。
4. **字体**：用系统字体，零下载、零 FOIT。这一条直接把「大数字」的首帧优势吃满。
5. **Splash**：`expo-splash-screen` 手动 `hideAsync`，在首帧 `onLayout` 之后，避免白屏跳变。
6. **Dev 构建 ≠ 生产**：所有帧率判断必须在 release 构建上做（debug 下 Reanimated 的开销可高 2.4 倍）。

---

## 7. 网络性能

- 一屏一请求（BFF 聚合）：弱网首屏 5×RTT → 1×RTT。
- 响应体 ≤ 6 KB gzip：只回传 UI 需要的字段（`ScreenBundle`），**不回传上游原始 JSON**。
- 预取：进入今日屏后 idle 时预取逐时/七日（用户切 Tab 时 0 等待）。
- 请求超时 6s，重试 2 次（仅幂等 GET），失败静默用旧数据。
- 首屏不发定位请求：定位缓存 10 分钟，冷启动直接用缓存坐标。

---

## 8. 性能回归测试（每个 PR）

```bash
# 1. 帧率基准：3 屏 × 20s 滚动 + 3 次 Tab 切换
maestro test e2e/perf-scroll.yaml
# 2. 启动基准（release 构建，5 次取中位数）
eas build --profile production-sim --platform android && ./scripts/startup-bench.sh
# 3. 报告写入 docs/perf/YYYY-MM-DD.json，与基线比 >8% 回归即 fail
node scripts/perf-gate.mjs
```

Sentry 里配置三个 issue 类型：`stall > 200ms`、`frozen frame`、`slow start`。发布后 24h 观察 p95。

---

## 9. 已知坑（提前记下来，省两次返工）

| 坑 | 现象 | 对策 |
|---|---|---|
| Android 上 `BlurView` 在 `ScrollView` 内 | 滚动时重采样，掉到 30fps | 面板不用模糊（§2.2）；浮空件在滚动容器**之外** |
| `backdrop-filter` 与 `overflow:hidden` + 圆角 | 安卓出现矩形残影 | 用 `expo-blur` 时父层加 `renderToHardwareTextureAndroid`，或降级为填充 |
| Skia Canvas 放在 `ScrollView` 内 | 滚动时整块重绘 | Canvas 只画静态数据；now 点用 Reanimated 变换，不触发重绘 |
| 大数字用 `fontVariant: ['tabular-nums']` | 数字视觉过宽、不精致 | 36pt 以上用比例数字 |
| `withRepeat` 未清理 | 后台持续耗电 | `useEffect` 清理 + AppState 暂停 |
| 计时器驱动「现在」 | 60s 一跳导致整屏重渲染 | `useNow` 只更新 shared value，组件按需订阅 mv |
| 动态字体放大 | 面板高度爆掉、大数字溢出 | 大数字/轴/标签固定；行与标题允许换行 |
| 120Hz 设备 | 动画在 120Hz 下节奏不对 | 时长用真实时间（ms），不用帧数 |

---

## 10. 性能 DoD

- [ ] 四台真机（§1）三屏滚动 p95 ≥ 55fps
- [ ] 冷启动（有缓存）p95 ≤ 800ms，无 spinner
- [ ] 首屏 1 请求，payload ≤ 6 KB
- [ ] 无 `BlurView` 出现在滚动容器内的面板上（代码搜索 + profile 双重确认）
- [ ] 单 Canvas per 图表；无每帧对象分配（Profiler 中 `Path` 分配数恒定）
- [ ] 包体达标；无位图资源
- [ ] 性能基线文件随版本归档，回归 > 8% 阻断合并

---

## 11. 2026-12-21 实体机帧时间复核

设备为 `2509FPN0BC`、Android 17、1200 × 2608，运行 release JS bundle 与本地 mock。数据来自 Android `gfxinfo` 的帧时间线。交互测试在操作结束后读取样本，避免高频轮询放大转场掉帧。完整结果见 `reports/perf/2026-12-21-2509FPN0BC.json`。

| 场景 | 样本 | 结果 |
|---|---|---|
| 晴 / 雨 / 雪 / 雷阵雨 | 每种连续 15 秒 | 动画按约 60fps 目标运行，无连续性掉帧；雨与雷阵雨没有超过 20ms 的帧间隔 |
| 逐时上下滚动 | 8 次手势 | 超过 20ms 的帧间隔为 0，最大 16.65ms |
| 今日 / 逐时 / 七日切换 | 9 次切换 | 12 个帧间隔超过 20ms，最大 66.56ms，存在轻微转场卡顿 |

预加载三个标签页并保持原生视图挂载的实验没有消除转场慢帧，且增加常驻视图与显存，因此未保留。此轮数据不代表 Hermes 单帧 JS 耗时，也不代表低端 Android 或 iOS 的表现。


## 12. 2026-12-21 第二轮天气与导航帧时间复测

在同一实体机 `2509FPN0BC`（Android 17，1200 × 2608）安装 `day24-weather-refined.apk`。本地模拟数据、release JS bundle。每种天气先等待入场结束，重置 `gfxinfo` 并采样 15 秒。使用最近约 120 条有效 `DisplayPresentTime` 记录计算实际显示 FPS，过滤早于重置时间的帧记录。Android 累计渲染帧计数不直接换算为显示 FPS。结果见 [`2026-12-21-2509FPN0BC-weather-retest.json`](../reports/perf/2026-12-21-2509FPN0BC-weather-retest.json)。

| 天气 | 实显 FPS | >20ms 显示间隔数 | 最大显示间隔 | 渲染耗时 P95 |
|---|---:|---:|---:|---:|
| 晴（深色） | 60.15 | 0 | 16.63ms | 9ms |
| 晴夜（深色，首次） | 56.31 | 8 | 33.26ms | 24ms |
| 少云 | 59.10 | 1 | 49.91ms | 11ms |
| 多云 | 59.11 | 1 | 49.89ms | 11ms |
| 阴 | 59.63 | 1 | 33.26ms | 11ms |
| 雾 | 59.61 | 1 | 33.27ms | 11ms |
| 小雨 | 60.13 | 0 | 16.64ms | 12ms |
| 雨 | 60.12 | 0 | 16.64ms | 12ms |
| 雷阵雨 | 60.12 | 0 | 16.64ms | 12ms |
| 雪 | 60.14 | 0 | 16.64ms | 12ms |
| 雨夹雪 | 60.12 | 0 | 16.64ms | 12ms |
| 大风 | 59.62 | 1 | 33.27ms | 12ms |
| 晴夜复测（浅色） | 60.16 | 0 | 16.63ms | 11ms |
| 晴夜复测（深色） | 60.16 | 0 | 16.63ms | 9ms |

首次晴夜慢帧未在浅色和深色各一次的独立复测中复现，仍保留原始结果。少云、多云、阴、雾和大风各出现一个超过 20ms 的显示间隔。

| 交互 | 有效帧时间线样本 | 完成耗时 >20ms | 最大完成耗时 |
|---|---:|---:|---:|
| 三主屏 9 次切换 | 1031 | 18 | 90.56ms |
| 逐时 8 次上下滚动 | 695 | 0 | 13.68ms |

稳定天气动画及正常滚动表现良好，标签切换仍存在短时慢帧，每次切换的有效时间线均有两条完成耗时超过 34ms 的记录，最大出现在七日返回今日。交互记录中的显示间隔可能包含静止等待区间，因此以从 IntendedVsync 至 FrameCompleted 的耗时评估转场。原生系统 `Janky frames` 全部报告 0，不能据此忽略实显波动或完成耗时峰值。本轮仍未完成 Hermes JS 采样、四台设备测试或 iOS 性能验证。


## 13. 三主屏切换与信息布局专项优化

在同一实体机 `2509FPN0BC` 上复测。导航保留原生页面挂载管理，取消整屏入场与数字滚动，天气图形及曲线呼吸在页面稳定后启动。Android 浮空导航采用合成玻璃，避免切换时重新附加实时模糊表面。曲线路径缓存并留出光晕绘制边界，七日温度条只保留当日一个渐变。

9 次标签切换共 558 条有效帧时间线，其中 12 条完成耗时超过 34ms，最大 60.05ms。此前分别为 18 条和 90.56ms。8 次滚动共 559 条帧记录，无超过 20ms 的完成耗时，最大 13.01ms。系统 deadline 判定的 `Janky frames` 均为 0，该口径与完成耗时统计分开记录。12 条长帧记录约占有效样本的 2.15%，但每次转场仍可能出现可见停顿。原生视图同步仍是转场耗时主要来源，尚未做 Hermes JS 或输入到显示全链路采样。

全部页面常驻实验的 PSS 约 393MB，超过预算，未采用。最终导航方案 PSS 约 372MB，仍超过 `06 §1` 的 260MB 上限，不能宣称内存验收通过。内存专项继续保留在任务队列。原始数据见 [`2026-12-21-2509FPN0BC-navigation-refinement.json`](../reports/perf/2026-12-21-2509FPN0BC-navigation-refinement.json)。

### 布局与遮挡检查

- 顶部安全区与底部导航分别占位，正文滚动区域不再穿过状态栏或导航。
- 天气图形改为 hero 右侧的等比例区域，预警和天气结论拥有独立空间。雷阵雨与短屏使用紧凑布局。
- 大数字固定字形比例，普通正文支持系统字号；信息卡高度随文字扩展，快捷操作在窄屏或大字号下改为两列。
- 宽屏正文限宽居中，七日数值列按字号留宽，曲线光晕不再被面板裁切。
- 原型 24 个亮暗天气组合和 6 次导航检查通过。模拟器检查了 343×610dp、1.3 倍字号及宽屏布局，实体机检查雷阵雨和雪景。系统 TalkBack 与 iOS 布局仍待验收。

## 14. 彩云真实数据与长页面复测

2026-12-22 在同一实体机运行彩云 BFF 版本，使用佛山真实数据。当前天气动画连续采样约 120.18fps，稳态最大帧完成耗时 11.84ms。今日长页面完成 8 次上下滚动，每次 120 条有效帧记录均无超过 20ms 的完成耗时，最大 16.37ms。

9 次三主屏切换仍有慢帧，每次均出现两条超过 20ms 的完成耗时记录，最大 68.36ms。系统 `Number Missed Vsync` 与 `Number Frame deadline missed` 均为 0，但这不能替代转场帧完成耗时结论。该轮结束 PSS 为 487244KB，仍明显高于 260MB 上限。原始记录见 [`2026-12-22-2509FPN0BC-caiyun.json`](../reports/perf/2026-12-22-2509FPN0BC-caiyun.json)。

## 15. 新增天气场景复测

霾、沙尘、强降雨和强降雪使用本地场景测试包，在同一实体机分别连续采样 15 秒。霾采用细水平悬浮层，沙尘采用暖色颗粒与风切轨迹。强降雨不含雷光，强降雪增加粒子数量与粒径。

| 天气 | 有效帧记录 | 实显 FPS | 完成耗时 >20ms | 最大完成耗时 | 系统错过 Vsync / deadline |
|---|---:|---:|---:|---:|---:|
| 霾 | 120 | 60.04 | 0 | 19.20ms | 0 / 0 |
| 沙尘 | 120 | 60.07 | 0 | 14.97ms | 0 / 0 |
| 强降雨 | 120 | 60.07 | 0 | 18.67ms | 0 / 0 |
| 强降雪 | 120 | 60.07 | 0 | 17.45ms | 0 / 0 |

四种场景的显示间隔均未超过 20ms，测试结束均确认 App 保持前台。原始记录见 [`2026-12-22-2509FPN0BC-weather-v2.json`](../reports/perf/2026-12-22-2509FPN0BC-weather-v2.json)，截图见 `mockups/device/weather/`。本轮数据仍不代表 Hermes JS 耗时、低端 Android 或 iOS 表现，标签切换与内存问题继续保留。

## 16. 多源真实数据最终包复测

2026-12-23 在同一实体机安装 `0.2.3 (5)` arm64 Release 优化构建，通过本地真实多源 BFF 获取北京天气。稳定霾动画约 60.11fps，120 条有效帧无超过 20ms 的显示间隔，最大完成耗时 18.32ms。LTPO 在静置与交互阶段采用不同显示节奏，不能把静置 60fps 与交互 120fps 直接作回归比较。

今日长页面 8 次滚动共 960 条有效帧记录，完成耗时与显示间隔均未超过 20ms，最大完成耗时 18.38ms，上一轮为 16.37ms。三主屏 9 次切换共 647 条有效记录，22 条超过 20ms、4 条超过 34ms，最大 68.05ms。上一轮为 18 条超过 20ms、10 条超过 34ms、最大 68.36ms。长帧数量有所减少，但转场峰值基本不变，仍需优化。

测试结束 PSS 296952KB（290.0MiB），上一轮为 487244KB（475.8MiB）。两轮应用状态与系统环境不同，该差值不能全部归因于本轮代码；本轮仍超过 260MiB 预算。原始数据见 [`2026-12-23-2509FPN0BC-multisource.json`](../reports/perf/2026-12-23-2509FPN0BC-multisource.json)。

## 17. 转场慢帧与内存预算专项（2026-12-23）

### 改动

三主屏场景转场从 expo-router 内置 `shift` 预设（150ms `Easing.inOut(ease)`、50pt 位移）改为与 Dock 滑块同节奏的自定义转场：250ms 减速曲线（`Easing.out(cubic)`）、28pt 同向位移，时长与距离进入 `motion.duration.tabSceneShift` / `motion.tabSceneShiftX` 令牌；低档设备不再一刀切关闭转场，仅减少动态效果时关闭。原型 `setTab` 同步加入相同参数的场景淡入位移，效果图已重出。

### 模拟器对照（Android 36 x86_64，skiagl 软件 GPU）

同一模拟器、同一生产数据链路（经本机代理）、同一 ADB 手势脚本 `scripts/perf-tabs.py`：9 次三主屏切换 + 8 次今日长页面滚动，逐场景重置 `gfxinfo`。每个版本跑两轮。

| 版本 | 标签中位完成 | 标签 P95 | 标签 >100ms 帧 | 滚动 P95 | 末次 PSS |
|---|---:|---:|---:|---:|---:|
| v0.2.4 基线（150ms inOut）两轮 | 69.7 / 69.7ms | 154 / 153ms | 40 / 32 | 91 / 97ms | 209.7 / 205.7MiB |
| 250ms out 转场两轮 | 73.9 / 81.0ms | 166 / 174ms | 55 / 53 | 104 / 96ms | 207.1 / 205.7MiB |
| 250ms out + 低档同转场两轮 | 80.2 / 83.8ms | 193 / 202ms | 62 / 54 | 103 / 105ms | 208.6 / 205.3MiB |

模拟器所有版本的 GPU 直方图都堆在 4950ms 桶（`Pipeline=Skia (OpenGL)`、`ro.hardware.egl=emulation`），约一半帧被软件 GPU 卡住，转场帧完成耗时中位数约 70ms。该环境下动画参数差异被 GPU 噪声淹没，两轮基线之间 P95 波动即达 40ms 量级，不能据此判定转场改动优劣，也不能据此宣称真机退化或改善。改动的直接依据是节奏一致性（场景与 Dock 同为 250ms 减速曲线）与设计令牌收敛；帧率结论必须由 ARM 真机复测给出。

### 内存

同环境六个样本末次 PSS 205.3–209.7MiB，全部低于 260MiB 预算，与 §15 原生 x86_64 结论一致。本轮改动不涉及视图挂载数量与位图尺寸，真机 290MiB 的差距仍指向 ARM 真机的 Skia/Vulkan 图形内存与 Atmosphere 位图，需设备恢复后按 §15 的 15 分钟脚本复测。原始数据：`reports/perf/baseline*-summary.json`、`shift250*-summary.json` 与 `2026-12-23-emulator-tab-transition-analysis.json`。

### 动效范围（2026-12-24）

真机最近一次多源测量仍为 290.0MiB，高于 260MiB 预算，且没有新的 ARM 长时样本。产品选择是先保留完整天气图形：各档位都挂载降水粒子、扬尘和雷光，只在离开前台、打开弹层或系统开启「减少动态效果」时停止。这不是内存验收通过，260MiB 预算仍要等 ARM 真机按 §15 的 15 分钟脚本复测。
