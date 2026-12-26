# 24 · HyperOS 大屏、折叠屏与多窗口适配记录

> 依据：小米 HyperOS《大屏应用 UX 体验标准》（文档更新于 2025-07-31）。
> 原文：https://dev.mi.com/xiaomihyperos/documentation/detail?pId=2040
>
> 本文记录 2026-12-26 的源码整改和实际验证边界，不代表已经通过 HyperOS L1 全量认证或真机验收。

## 1. 范围

本轮覆盖天气 App 适用的方向、窗口连续性、响应式布局、导航、输入与弹层行为。视频、车机、手写绘图、厂商账号等无关能力不加入产品。

实现遵循四条现有约束：设计值继续来自 tokens；每屏保留 `Atmosphere`；内容面板不增加实时模糊；天气单位换算仍只在 BFF mapper 中执行。

## 2. 条款 → 实现 → 验证

| 适配项 | 实现位置与行为 | 当前验证 |
|---|---|---|
| 两个横屏方向、竖屏、折叠与窗口尺寸变化 | `apps/mobile/app.json` 使用 `orientation: "default"`；`plugins/withPrivacy.js` 删除 MainActivity 的方向锁定，设置 `resizeableActivity=true`，补齐 `density`、`fontScale`、`layoutDirection` 等 `configChanges`，生成 `supports-screens` | Expo Android prebuild 已实际执行；生成的 XML 根元素为 `manifest`，方向锁定已移除。实体设备两个横屏方向、折叠/展开未测 |
| 当前窗口而非物理屏幕 | `src/design/adaptive.tsx` 订阅 `useWindowDimensions()` 和 Safe Area；`src/lib/adaptiveLayout.ts` 统一计算可用宽高、窗口级别、阅读宽度与列数 | 布局纯函数与独立路由回归测试通过；分屏拖动、浮窗缩放未测 |
| 大屏导航 | `app/(tabs)/_layout.tsx` 与 `NavigationRail.tsx`：主 Tabs 可用宽度 ≥700 且高度 ≥480 时使用 88dp Rail，否则回到底部 Dock；只有真正渲染 Rail 的路由预留宽度 | 移动端 Jest 覆盖 Rail 阈值及独立页面不多扣 88dp；平板原型三屏截图已人工查看。真实键盘导航未测 |
| 今日、逐时、预报、设置双栏 | `AdaptiveColumns.tsx` 与各 Screen：内容宽度 ≥760 且字体缩放 ≤1.35 时双栏，否则单栏；内容最大 1080dp，阅读内容最大 640dp | 平板与横屏原型已重出；大字体、非对称 Safe Area 与真实 FlashList 回收未测 |
| 旋转、切屏与 Tab 状态连续 | 主 Tabs `detachInactiveScreens={false}`、`activityEnabled={false}`，保留页面和滚动容器；城市搜索不随窗口变化清空 query/results/pending | 代码路径与类型检查通过；异步任务、滚动位置、搜索文本和弹层的设备端连续性未测 |
| 离屏性能 | 天气动效、图表、轮播和 NoticeTicker 使用路由焦点暂停非必要工作 | 静态实现与现有测试通过；三 Tab 常驻后的真机 PSS、长时滚动和帧率未测 |
| 鼠标、键盘与按压反馈 | Rail、Tab、按钮、列表行、分段控件、开关、快捷入口及玻璃控件补 hover/focus/pressed；焦点边框预留空间，避免布局跳动 | TypeScript/Jest 通过，原型提供 `:hover` / `:focus-visible`；Android 鼠标悬停、滚轮、右键和键盘焦点顺序未测 |
| 弹层关闭与安全区 | Sheet、城市 Dock 支持系统返回、Escape、无障碍 Escape 与背景关闭；弹层和普通组件限宽 560dp；独立路由接入 Safe Area/阅读限宽 | 实现与原型 Escape 代码已检查；系统返回、TalkBack Escape、输入法和边缘手势未做设备端验收 |
| 既有显示与无障碍能力 | 保留自动亮暗、系统字体、减少动态、TalkBack 标签；大字体时双栏自动回退 | 既有测试通过；TalkBack、大字体与减少动态的大屏组合场景未测 |

## 3. 原型与效果图

`prototype/index.html` 已同步 Rail、双栏、小窗回退、Sheet 限宽、焦点样式和 Escape 关闭。URL 支持 `width` / `height`，不再把设备预览固定为手机尺寸；气温、降水和太阳曲线 SVG 设置明确高度，避免宽屏异常放大。

`design/shoot.py` 新增平板今日/逐时/预报和手机横屏任务。本机 Edge 已成功渲染 5 张原有手机图及 4 张新增图；新增平板三图和横屏图已人工查看。它们属于 Web 原型效果，不是 App 真机截图。

## 4. 本轮已执行验证

- `npm run ci`：通过；267 项仓库测试，tokens、类型、设计约束和性能门禁全绿。
- `cd apps/mobile && pnpm exec tsc -p tsconfig.json --noEmit`：通过。
- `npm --prefix apps/mobile test -- --runInBand`：31 套、183 项通过，包含 Expo `modResults` 外层包装、天气数据可靠性与大屏布局回归测试。
- Expo Android prebuild 已通过并检查实际 Manifest；插件曾把内层 Manifest 错赋给外层结果并生成 `<root>`，该问题已修复并保留回归测试。
- 构建 `Day24-v1.2.3-build14-arm64-latest.apk`（50,559,578 字节，SHA-256 `0C1FA0F8FD71AB4D1DB6D836D023D94D0FDA4D35A4801A198916B8A02230C256`），arm64、`1.2.3 (14)`、minSdk 24 / targetSdk 36，v2 debug 签名；构建时保留 `android.builtInKotlin=false`、`android.newDsl=false` 与独立 CMake staging 目录。

## 5. 尚未完成的设备验收

1. Android 实体设备或模拟器：两个横屏方向、折叠/展开、分屏拖动、浮窗与窗口最小尺寸。
2. 旋转和窗口变化时：各页滚动位置、城市搜索、React Query 请求、弹层与焦点连续性。
3. 键盘 Tab/方向键、Escape、鼠标 hover/滚轮/右键、系统返回、TalkBack Escape、输入法与边缘手势。
4. 大字体、非对称 Safe Area、亮暗主题、减少动态与 TalkBack 的组合场景。
5. 三 Tab 常驻后的内存、离屏 CPU/GPU、FlashList 双列滚动连续性，以及 15 分钟浸泡。
6. iPad/iPhone 方向与多任务验收；本轮已构建 1.2.3 (14) arm64 Release APK，但局域网设备的无线调试停在配对端口阶段，缺少手机端 6 位配对码，尚未覆盖安装，也未执行 Maestro。

以上项目未完成前，T-5.7 保持 🚧，不得标记为“HyperOS 真机适配完成”或“L1 全量合规”。
