# 15 · 内存与性能专项及 Rust 重写评估

2026-12-22，基于 v0.2.3 build 5、现有真机报告和 Android 36 中档模拟器复测。

## 可落地改善清单

| 优先级 | 项目 | 当前证据与预期收益 | 风险与验证 |
|---|---|---|---|
| P0 | 中档设备停用曲线光点呼吸，保留静态光点与光晕 | 多个已挂载 Skia 图表持续重绘，包括折叠在首屏下方的空气趋势。已完成，静置与滚动慢帧下降 | 只减少装饰动画，天气动效和数据不变；同手势两轮对照 |
| P1 | 首屏下方天气详情按可见区域挂载 | 已使用 FlashList 拆分空气、生活建议、实况与覆盖卡片，关闭异构卡片回收池 | 导航慢帧与 P95 均有改善，长时 PSS 单独记录 |
| P1 | 标签切换的原生 Surface attach 成本专项 | 实体机报告仍有转场长帧，全部页面常驻实验增加内存，不能重复采用 | 先采集 Perfetto 与 input-to-photon，再决定是否延迟重图表挂载 |
| P1 | 高档设备后台光点动画暂停 | 已补充 AppState，与 WeatherMotion 后台策略一致 | 高档设备动画路径待对应硬件复核，中档设备保持静态 |
| P2 | 内存长时稳定态与分类预算 | 已完成 15 分钟固定切换与滚动采样，Native Heap 出现回收回落，未见持续单调增长 | 10–15 分钟 PSS 均值 407.0 MiB，最终 402.1 MiB，仍高于 260 MiB 预算 |

## 本轮已保留改动

`NowMarker` 在中档设备上不再启动无限呼吸动画，静态光点、光晕、曲线、天气场景、交互动画和高档设备表现保持原样。原生玻璃 30Hz 采样实验导致导航与混合拖动退化，已完整撤回，未进入最终改动。

同一 Android 36 模拟器、相同 Release 构建方式、相同 ADB 手势，两轮累计结果：

| 场景 | 改前 | 改后 | 差异 |
|---|---:|---:|---:|
| 静置慢帧 | 203/520，39.0% | 160/565，28.3% | 下降 10.7 个百分点 |
| 静置 P95 | 73ms | 48ms | 下降 25ms |
| 滚动慢帧 | 181/415，43.6% | 152/455，33.4% | 下降 10.2 个百分点 |
| 混合拖动慢帧 | 122/401，30.4% | 88/319，27.6% | 下降 2.8 个百分点 |
| 导航慢帧 | 175/514，34.0% | 133/364，36.5% | 上升 2.5 个百分点 |
| 导航 P95 | 79ms | 75ms | 下降 4ms |
| 末次 PSS | 409.7 MiB | 387.0 MiB | 减少 22.7 MiB |

原始汇总见 `reports/perf/2026-12-22-emulator-static-marker.json`。模拟器使用 ARM 转译，数据用于同环境对照，不代表真机帧率、HyperOS 或功耗结论。PSS 是末次样本，仍需长时稳定态复测。

## 可见区域挂载与 Surface 转场复测

今日详情已拆成稳定的 FlashList 卡片数据源，首屏以下的空气趋势 Skia Canvas 只在需要时挂载。导航慢帧占比由静态光点版本的 36.5% 降至 33.2%，P95 维持 75ms；滚动慢帧 33.4%→33.3%。混合拖动 P95 69→73ms，保留该退化项。冷启动、尚未访问详情卡片时 PSS 为 318.0 MiB，完成全部滚动与切换后的末次 PSS 为 426.5 MiB，两者对应不同页面挂载状态，不能直接视为泄漏增量。原始数据见 `reports/perf/2026-12-22-emulator-visible-cards.json`。

长时验证可通过 `python scripts/memory-soak.py --minutes 15 --serial emulator-5554 --output reports/perf/memory-soak.json` 复现。脚本每分钟执行固定三屏切换与滚动并记录 TOTAL PSS 和 Native Heap PSS。

本轮 15 分钟共 90 次标签点击与 60 次滚动。详情卡片在首轮访问后完成挂载，前五分钟内存上升，随后 Native Heap 多次回落。第 10–15 分钟 PSS 为 402.1–413.6 MiB，均值 407.0 MiB，最终 PSS 402.1 MiB、Native Heap 100.3 MiB。当前样本未显示持续单调泄漏，但仍超过项目内存预算。完整逐分钟数据见 `reports/perf/2026-12-22-emulator-memory-soak.json`。

## Rust 重写评估

### 瓶颈来源

当前证据主要指向 Skia Canvas 的持续绘制、React Native 原生视图与 Surface 生命周期、玻璃背景录制和图形内存。历史玻璃对照增加的 PSS 主要落在 Native Heap，本轮减少装饰动画后，同一脚本的慢帧与末次 PSS 同时下降。天气太阳算法、曲线数学、契约解析和数据融合均有纯函数测试，没有证据显示这些 TypeScript 计算是主要瓶颈。

因此，当前问题不是 Hermes 或 TypeScript 语言本身造成的普遍性低效，也不支持整体替换技术栈。

### 收益与代价

Rust 在自定义 GLES 渲染、密集图像计算和需要精确控制原生内存的场景可能有价值，但应用仍需保留 Android Window、View、Skia 或独立 Surface 与 RN 的桥接。把现有原生玻璃改成 Rust 不会自动消除视图合成、纹理、Surface attach 和跨层通信成本。

整体重写需要替代 Expo Router、Reanimated、Skia、React Query、定位、存储和原生玻璃，迁移风险与维护成本都很高。局部 FFI 也会增加 cargo-ndk、JNI/UniFFI、ABI 矩阵、原生调试、代码签名、包体积和 CI 缓存工作。当前 Windows CMake 构建链已经较复杂，再引入 Rust 工具链会扩大发布故障面。

### 分阶段路径

1. 先完成可见性挂载、后台动画、原生 Surface 与长时内存专项，保留每项前后基准。
2. 只有 Perfetto 证明某一独立计算或渲染热点占据主要成本时，才建立最小 Rust 模块，通过 JNI 或 UniFFI 接入，接口保持与现有 Kotlin/TypeScript 模块一致。
3. Rust 玻璃实验只能作为 `Day24Glass` 的可替换实现，使用相同 ROI、材质和基准，验证内存、帧时间、包体与构建稳定性后再决定保留。
4. 太阳算法、曲线数学和普通天气映射继续留在现有核心包与 BFF，不为了语言统一进行 FFI 化。

### 推荐结论

不建议用 Rust 重写整个 App，也不建议当前引入 Rust FFI。优先完成现有 React Native、Kotlin、Skia 和 AGSL 栈内的可见性与生命周期优化。只有独立热点经分析确认、现有技术无法达到预算，并且 Rust 原型在同一基准下显著胜出时，才推进局部替换。

## P1 产品走查后修复复测

Android SVG 原生视图缓存按测量尺寸分配 ARGB 位图，氛围层的半尺寸采样减少软渐变位图面积约 75%，保持布局与场景尺寸。玻璃 RenderNode 在更换采样目标时释放旧 display list 和 RenderEffect。新版使用同一 Android 36 ARM 转译模拟器、同一 15 分钟脚本、90 次切换与 60 次滚动。冷启动 PSS 284.8 MiB（历史 318.0 MiB），第 10–15 分钟均值 362.3 MiB（历史 407.0 MiB），末次 367.1 MiB。仍超过 260 MiB 预算；未获得真机内存结论。原始报告：`reports/perf/2026-12-22-emulator-p1-memory-soak.json`。

## 后续图表 Surface 对照实验

逐时的静态降水柱与风向盘尝试改用 SVG，以减少两张 Skia Surface；动态曲线仍使用 Skia。模拟器浅色截图确认柱形、高亮、刻度与光晕显示正常。相同 ARM 转译模拟器运行 6 个一分钟周期，PSS 第 0 分钟 284.85 MiB（基线 284.83），第 5 分钟 346.60 MiB（基线 352.30），第 6 分钟 353.13 MiB（基线 351.87）。未观察到持续、明确的收益，提前结束实验并恢复 Skia 实现。报告：`reports/perf/2026-12-22-emulator-static-charts-experiment.json`。

采样脚本新增 Other mmap、Unknown、Bitmap 分配及 View 数，修正 Native Heap 采集为第一列 PSS（历史报告的该字段取的是 Private Dirty，TOTAL PSS 对照不受影响），进程缺失时直接报错。候选第 6 分钟 Other mmap 111.6 MiB、Unknown 55.0 MiB、Native Heap PSS 81.1 MiB，尚不能将映射内存归因于某一个框架。模拟器使用 `libndk_translation.so` 执行 ARM64 APK，物理设备的 260 MiB 预算仍待验证。

### 原生 x86_64 架构对照

同一 Android 36 x86_64 模拟器成功构建并安装原生 x86_64 诊断 APK，保留 Skia 图表和液态玻璃。冷启动 PSS 149.5 MiB（历史 ARM 转译 284.8 MiB），6 分钟后 204.4 MiB（历史 ARM 转译 351.9 MiB），差值 147.4 MiB。36 次标签切换、24 次滚动，7 个样本均低于 260 MiB。ARM 转译图表实验的两类 memfd 映射合计 103.1 MiB，原生 x86_64 的同名映射为 0 MiB，支持架构转译为此前 PSS 偏高的重要因素。两次测试时间及 ARM 图表实验实现有差异，不能据此声称真机内存达标。报告 `reports/perf/2026-12-22-emulator-native-x86-memory.json`。

后续模拟器构建优先使用 `-PreactNativeArchitectures=x86_64`，实体设备继续使用 arm64-v8a。Windows 原生 x86 构建沿用 D 盘短 staging 路径及已有 Release 参数。真机 15 分钟预算留待连接后复测。
