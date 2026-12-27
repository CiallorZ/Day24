# 14 · v0.2.2 玻璃材质借鉴与模拟器性能

## 2026.12.27 · 原生控件

按 [Liquid Glass UI 组件文档](https://liquidglass.onemorethink.dev/docs/ai) 和 [上游引擎与镜片参数](https://liquidglass.onemorethink.dev/r/glass-tabs.json) 适配。上游以 HTMLCanvasElement、DOM 快照和 WebGL2 为基础。移动端沿用原生 iOS GlassView、Android 原生底栏、Skia 光学层与 Reanimated。许可见应用内开源许可。

- 按钮跟随按下起点，长胶囊越界后才发生弹性位移。增长比例 8%，上限 6 pt。按压与分段滑块以 2π / ω 换算响应时间，分别采用 ω=16、ζ=0.6 和 ω=14、ζ=0.75。开关、滑块、标签与按钮组共用物理参数，主操作按钮加入按压扫光。
- 工具栏加入滚动容器，滚动时仅在系统状态栏留渐隐。通知和城市菜单各自使用一层玻璃面，系统减少动态效果时停用弹跳与自动翻页，减少透明度时使用实底。


2026-12-22。实验构建 v0.2.2 / build 4，APK SHA-256 `8B25914C08C284C6F23C74EBA0C8D9F760E91E31E77B4CFEC11648A8C01F2D56`。源码变更在工作区，基线为 v0.2.1 build 3 / 提交 `03329b4`；候选源码对应 `372ea30` / v0.2.2 build 4。

## 上游经验与适配

参考 [RustLiquidGlass](https://github.com/panda1129/RustLiquidGlass) 提交 `b67e650` 的 Apache-2.0 项目及其 [接入说明](https://github.com/panda1129/RustLiquidGlass/blob/main/APP接入.md)。上游基于 Kyant0 的 AndroidLiquidGlass 2.0.2，并提供 Apache-2.0 的折射、高光和动画思路。上游公开的骁龙 870 样例显示 Rust/GLES 组件高效，但数据对应其 NativeActivity、视图背景和样例交互，不能直接套用到本项目。

本次采用设计思路而非直接嵌入 SurfaceView / Rust AAR：底栏捕获与标签绘制、导航状态及滑块动画分离，胶囊和搜索按钮共享一次材质采样，局部区域代替全屏采样，背景只在滚动或布局变化时刷新。Day24 页面包含 RN Skia 曲线及独立原生 Surface，上游建议的软件 Bitmap 读回路径可能带来额外 CPU 拷贝与合成层成本，故不照搬。标签、图标、无障碍和手势继续由 React Native 负责，不受折射影响。

新增 `apps/mobile/modules/day24-glass`，Android 13+ 以 `RenderNode` 半分辨率记录胶囊与搜索钮附近画面，通过 `RuntimeShader` (AGSL) 完成轻微边缘位移、折射与斜面高光，链入轻度模糊和染色。相同背景节点每次绘制复用，背景变化合并至一次 `postOnAnimation`。API 31–32 使用已有 Expo BlurTarget，较早系统、低内存和减少透明度使用合成材质；iOS 原生分支保持原有实现。异常或首帧目标未就绪时使用主题回退。

## 模拟器对照

环境：Android 36 模拟器，x86_64 ARM 转译，1080×2400，4.8 GiB 内存。本地 mock 雪场景、深色主题、Release arm64 包。baseline 是 v0.2.1 build 3 / `03329b4`；candidate 是 v0.2.2 build 4。各版本先冷启动热身，分别执行两轮固定 ADB 手势，重置 gfxinfo 后采样。结果取系统计数，不代表真实设备帧率。

| 场景（两轮累计） | 原版卡顿帧/帧数 | 新版卡顿帧/帧数 | 原版 P95 | 新版 P95 |
|---|---:|---:|---:|---:|
| 静置天气（6 秒 × 2） | 277/347（79.83%） | 125/607（20.59%） | 101 ms | 65 ms |
| 点击三屏切换（6 次 × 2） | 248/361（68.70%） | 95/560（16.96%） | 99 ms | 65 ms |
| 混合慢拖快甩（4 次 × 2） | 163/315（51.75%） | 64/443（14.45%） | 99 ms | 65 ms |
| 上下滚动（4 次 × 2） | 232/292（79.45%） | 106/504（21.03%） | 99 ms | 65 ms |

静置由低帧率的原模糊变为较多帧，意味着新链路保留了更多动画呈现机会。两版样本相同，但模拟器绘制方式及采样阈值与硬件真机有差异，不能把指标换算为设备帧率提升或功耗改善。

- 末次 PSS：原版 340.44 MiB，新版 356.91 MiB，增加 16.47 MiB，仍高于项目内存预算。只测一次，不是稳定态内存中位数，后续需要观察长时间多源页面切换和资源释放。
- 视觉验收：深浅主题胶囊高光/描边、横滑选中、滚动经过背景的局部模糊、三屏末尾和空气弹层均已实际截图。图库及 prototype 同步增加局部高光。
- `npm run ci` 57/57、移动端 TypeScript、Android arm64 Release 构建通过。原始 gfxinfo、APK、截图和脚本在 `D:\Codex\day24-glass-benchmark`；汇总在 `reports/perf/2026-12-22-emulator-glass-dock.json`。

## 保留风险

- 当前只覆盖 Android 13+ 的模拟器分支，真实手机未连接。必须检查 Skia 内容、深色视觉、API 31–32 的 Expo BlurTarget、内存峰值与长时间刷新。
- AGSL 节点由滚动和布局监听刷新，纯图形动画不主动重新采样。这对性能有利，但玻璃后方如果只有动效而无滚动，会保留采样时的内容。若产品要求所有动态内容均实时折射，需要针对背景可见变化驱动更新，并重新测成本。
- RenderNode 复现硬件画面的能力取决于宿主内容。需对视频、相机或独立 Surface 另有兼容测试。
- 原型中的 CSS 高光用于说明视觉方向，与 AGSL 光照不是逐像素对照。
