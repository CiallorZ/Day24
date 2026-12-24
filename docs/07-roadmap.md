# 07 · 里程碑与任务拆解（按此逐期推进）

> 用法：**从上往下做，不并行跨越里程碑的出口条件**。每个里程碑都有「出口」（Exit）——出口没达成，不进入下一期。
> 工作量按「1 名熟悉 RN 的工程师 + 0.5 名设计」估算，单位人日（pd）。
> 功能编号 F-xx 见 [`04-screens.md`](04-screens.md#1-功能基线清单f-01--f-30)。

---

## 总览

| 期 | 主题 | 出口（一句话） | 估时 | 累计 |
|---|---|---|---|---|
| **M0** | 立项与骨架 | 空壳 App 能在双真机跑起来，token 流水线与 CI 就位 | 5 pd | 5 |
| **M1** | 设计系统 | 3 个屏只用设计系统组件拼出「静态真图」，与 mockup SSIM ≥ 0.97 | 12 pd | 17 |
| **M2** | 数据层 | 真数据打通 + 离线可用 + 1 请求聚合 | 10 pd | 27 |
| **M3** | 三主屏 | 今日/逐时/多日 + 日出日落详情全部数据驱动 | 14 pd | 41 |
| **M4** | 扩展与通知 | 城市、预警、空气弹层、通知、深链 | 12 pd | 53 |
| **M5** | 打磨 | 动效、无障碍、性能闸门全绿、小组件 | 12 pd | 65 |
| **M6** | 发布 | 双端上架 + 观测 + 回滚预案 | 8 pd | 73 |

**建议节奏**：M0–M2 连续冲刺（约 5 周），M3 之后每期结束做一次外部评审（拿真机给非项目成员看 3 分钟，不问问题，只观察）。

---

## M0 · 立项与骨架（5 pd）

**目标**：把「不可协商的地基」一次做对——token 流水线、CI 门禁、目录结构、BFF 空壳、版本锁定。

| ID | 任务 | 交付物 | pd |
|---|---|---|---|
| T-0.1 | monorepo 初始化（pnpm workspace：`apps/mobile`、`apps/bff`、`packages/contract`） | 可 `pnpm i` 通过 | 0.5 |
| T-0.2 | `create-expo-app --template default@sdk-58` + 严格 TS + eslint/prettier | `pnpm typecheck` 绿 | 0.5 |
| T-0.3 | 把 `design/tokens.json` 纳入应用：`tokens.ts` 通过路径别名 `@/design/tokens` 引用 | App 内可 import | 0.5 |
| T-0.4 | 自定义 ESLint 规则 `no-raw-style`（禁止字面量色值/圆角/字号） | 故意违规的 PR 被 CI 拦下 | 1 |
| T-0.5 | CI：lint / typecheck / test / `tokens:check` / EAS preview build | GitHub Actions 全绿 | 1 |
| T-0.6 | **核对预警与分钟级降水的 v1 路径**（控制台 API Explorer），写入 `packages/contract` | 一份可执行的接口清单 | 0.5 |
| T-0.7 | BFF 空壳：`/healthz` + JWT 签名 + 一个代理端点 | `curl` 通 | 1 |
| T-0.8 | Sentry / EAS Update（`preview`、`production` 双 channel）| 一次 OTA 可下发 | 1 |

**出口**：双真机（iOS + Android）装得上 preview 包；改一个 token 值 → 重新构建 → App 颜色变化；CI 拦得住硬编码颜色。

### M0 现状（2026-12-20）

| ID | 状态 | 落在哪里 / 还差什么 |
|---|---|---|
| T-0.1 | ✅ | `pnpm-workspace.yaml`、根 `package.json`、`tsconfig.base.json`、`pnpm-lock.yaml`；`packages/contract`、`packages/core`、`apps/bff`、`apps/mobile` 四个包已就位，冻结安装通过 |
| T-0.2 | ⚠️ 工程验证完成，未在真机验证 | `apps/mobile`：`app.json`（廿四时 / slug day24 / `app.day24.mobile`）、babel（worklets 插件）、metro（monorepo）、eas.json、strict tsconfig。Node 26.13.1 下 `expo install --fix`、Expo Doctor、移动端 tsc 与 Android bundle 均通过，仍需在有 Android Studio 或 Xcode 的机器上安装真机 |
| T-0.3 | ✅ | `build-tokens.mjs` 现在同时产出 `design/tokens.ts` 与 `apps/mobile/src/design/tokens.ts`，`--check` 覆盖两份 |
| T-0.4 | ✅（换了形态） | 不用 ESLint 自定义规则，改为零依赖脚本 `scripts/lint-style.mjs`：颜色/圆角(禁 12–16)/字号字面量、每屏必须有 `<Atmosphere>`、原型零外链。`npm run lint` |
| T-0.5 | ✅ | `.github/workflows/ci.yml`：`tokens:check → typecheck → test → lint → perf:gate`，push 触发 EAS preview |
| T-0.6 | ⏳ 仍待人工 | 和风预警 / 分钟级降水文档是 JS 渲染，`curl` 抓不到。需在控制台 API Explorer 核对后改 `apps/bff/src/qweather.ts` 的 `PATHS` 与 `mappers.ts` |
| T-0.7 | ✅ | BFF 已超预期：`/healthz`、`/v1/screen`（聚合 5 路 + KV 缓存 + single-flight + 部分失败降级）、`/v1/place/search`；`jwt.ts` 支持 Ed25519/ES256 |
| T-0.8 | ⏳ | `eas.json` 已备好 preview/production channel；Sentry 与 OTA 需账号，未接 |

**当前可验证的绿灯**（在 Node 20 沙箱里就能跑）：

```bash
npm run tokens:check   # 令牌与生成物同步（含 apps/mobile 那份）
npm run typecheck      # packages/core · packages/contract · apps/bff 全绿
npm run test           # 32 + 8 = 40 个单测通过（太阳算法/路径数学/契约/映射）
npm run lint           # 设计约束门禁
npm run perf:gate      # 一屏 2.00 KB gzip（预算 6 KB）、首屏请求数 1
```

**M0 进度（2026-12-21）**：Android 独立 APK 已成功构建并在 Android 36 模拟器完成 UI 冒烟，实体设备安装授权、iOS 安装和 T-0.6 接口核对仍待完成。M0 出口未达成。

---

## M1 · 设计系统（12 pd）

**目标**：把 `DESIGN.md` 变成代码。这一期**不接真实数据**，用 `mock/` 数据完全照着 mockup 拼。

| ID | 任务 | 说明 | pd |
|---|---|---|---|
| T-1.1 | `useTheme()` + `Appearance` 监听 | light/dark 无闪烁切换 | 1 |
| T-1.2 | `Atmosphere`（quiet/scenic/warm） | Skia `Picture` 一次性绘制；山脊预模糊 | 1.5 |
| T-1.3 | `Glass` / `Panel`（4 变体） | 三档设备降级 | 1.5 |
| T-1.4 | `Figure` / `Text` 排版系统 | 12 个 type role；tabular 数字 | 1 |
| T-1.5 | `Row`（单行/双行/当前/过去）+ 分隔线 | 分隔线左缩进 60 | 1 |
| T-1.6 | `Toolbar`（胶囊 + 圆）、`TabBar`（药丸滑动 + 分离圆） | 药丸 250ms 弹簧 | 1.5 |
| T-1.7 | `Stamps` / `QuickActions` / 统计瓦片 / 单行面板 | — | 1 |
| T-1.8 | `Segmented` / `Sheet` / 主按钮 | — | 1 |
| T-1.9 | `Chart/*`：`Curve`、`Bars`、`Arc`、`Dial`、`NowMarker` | Skia 单 canvas | 2 |
| T-1.10 | Storybook（React Native）+ 令牌页 | 每个组件有独立 story | 0.5 |
| T-1.11 | 视觉回归脚本 `design/visual-diff.py` | 与 mockup 同名屏 SSIM | 1 |

**出口**：Storybook 里每个组件都与 `DESIGN.md` 的规格表逐条对齐；用组件拼出的 3 个屏与 `mockups/shot-*.png` 的 SSIM ≥ 0.97；暗色同样达标。

**M1 进度（2026-12-21）**：🚧 已完成 Android 四屏亮暗模式的首轮视觉对齐，截图见 `mockups/device/`；T-1.11 已实现 `design/visual-diff.py` 并输出热图。动态数据与原型的 SSIM 尚未达到 0.97，Storybook 待完成。

今日天气动效迭代：12 种有效天气状态具备与现象对应的场景、光感和动画；当前点呼吸与面板分块入场已接入 UI 线程动画，mock 设置可直接预览各天气状态。实体设备性能测量仍待完成。

---

## M2 · 数据层（10 pd）

**多源融合进度（2026-12-23）**：生产链路已接入彩云、Open-Meteo、MET Norway、NOAA NWS 与 CAMS，实现加权中位数、MAD 离群剔除、字段级缺测、来源状态与公共 HTTP 缓存。北京与纽约真实请求通过共享契约，算法和许可边界见 [`18-weather-sources-fusion.md`](18-weather-sources-fusion.md)。

**彩云联调进度（2026-12-22）**：综合接口已接入 BFF，真实北京与香港响应通过共享契约，覆盖 48 小时、3 日、实况空气、六种污染物和五项生活指数。分钟级降水与预警在当前套餐未返回，UI 明确显示覆盖边界。Token 路径认证实测成功，AppKey/AppSecret 签名仍被上游拒绝，彩云签名认证待完成。

**Worker 部署（2026-12-23）**：`day24-bff` 已部署至 `https://day24-bff.io2oul.workers.dev`，正式 KV 与服务端 secrets 已配置。生产健康检查、北京缓存命中、纽约 NWS 预警和新加坡搜索通过；客户端默认生产地址已接入，生产域名 APK 与正式商店签名仍待打包验收。

**目标**：真数据、真聚合、真离线。

| ID | 任务 | 说明 | pd |
|---|---|---|---|
| T-2.1 | 落地 `ScreenBundle` 契约（zod）与 provider 接口 | 客户端与 BFF 共用 | 0.5 |
| T-2.2 | BFF：JWT（ES256，15min 复用）+ 5 接口并发聚合 + KV 缓存 + single-flight | 首屏 1 请求 | 2 |
| T-2.3 | BFF 降级：air/warning 独立 catch；上游重试与 502 语义 | 故障注入通过 | 0.5 |
| T-2.4 | `WeatherProvider` 实现：`qweather` + `mock`，可环境切换 | `EXPO_PUBLIC_PROVIDER` | 1 |
| T-2.5 | mappers + `weatherCode` 映射（100+ 上游码 → 12 码 → 图标） | 每个码有单测 | 1.5 |
| T-2.6 | TanStack Query 接线 + staleTime 策略 + 预取 | 切 Tab 0 等待 | 1 |
| T-2.7 | SQLite 快照（按 v2.0 规格最近 3 城市）+ 冷启动读快照 | 飞行模式可用 | 1.5 |
| T-2.8 | 定位（`expo-location`，whenInUse，坐标取整 0.01°）+ 权限回退 | 拒绝权限也不崩 | 1 |
| T-2.9 | 单位/时间制（`useUnits`）+ 全局格式化函数 | ℃/℉、km/h/mph、12/24h | 1 |
| T-2.10 | 天文算法 `lib/sun.ts` + 对照测试 | 误差 ≤ 120s | 1 |

**出口**：飞行模式冷启动三屏有数据 + 「离线」标记；抓包 1 请求；单测覆盖映射与天文；F-01/F-04/F-05/F-08/F-09/F-13/F-15/F-19/F-20/F-22/F-23 全部可验收。

---

## M3 · 三主屏 + 详情（14 pd）

| ID | 任务 | 说明 | pd |
|---|---|---|---|
| T-3.1 | 今日屏装配（hero 块 + 图表卡 + 快捷 + 详情） | 首屏视觉完整，后续信息自然滑动且不被导航遮挡 | 2 |
| T-3.2 | 逐时屏（曲线 / 柱 / 风向盘 + 分段切换） | 共用 `Curve` | 2 |
| T-3.3 | 七日屏（温度带 + 统计瓦片 + 空气单行） | 区间归一化正确 | 2 |
| T-3.4 | 日出日落详情（hero + 弧 + 印章 + sticky 主按钮） | 弧线与当前高度角一致 | 2 |
| T-3.5 | 空气质量弹层（64pt 大数字 + 6 行污染物） | 单位正确 | 1 |
| T-3.6 | 「现在」的时钟广播 + 现在点位置 | 30s 一跳，不整屏重渲染 | 1 |
| T-3.7 | 数字滚动动画 + 面板入场动画 | UI 线程 | 1 |
| T-3.8 | 四种状态（有数据/无数据/离线/权限拒绝） | 每屏都实现 | 1.5 |
| T-3.9 | 三屏与 mockup 的视觉回归 | SSIM ≥ 0.97 | 1.5 |

**出口**：三屏 + 详情全部由真数据驱动；F-06/F-07/F-10/F-11/F-12/F-14 验收；视觉回归通过。

---

## M4 · 扩展与通知（12 pd）

| ID | 任务 | pd |
|---|---|---|
| T-4.1 | 城市管理（列表、增删、拖拽排序、搜索胶囊） | 2 |
| T-4.2 | 城市左右滑切换（`Gesture.Pan` + 分页吸附） | 2 |
| T-4.3 | 预警弹层（等级用文字+图标表达，不引入色块） | 1.5 |
| T-4.4 | 逐时降水提醒卡片（今日屏单行面板的动态文案） | 1 |
| T-4.5 | 本地通知（降水开始 / 日落前 10 分钟 / 预警）+ 设置弹层 | 2 |
| T-4.6 | 深链 `weathernative://place/{lat},{lon}` + 冷启动路由 | 1 |
| T-4.7 | 设置屏（单位、时间制、外观、数据源与归因、关于、隐私） | 1.5 |
| T-4.8 | E2E（Maestro）：首屏、切城市、看日落详情、开空气弹层 | 1 |

**出口**：F-02/F-03/F-16/F-17/F-24/F-28 验收；E2E 4 条流程绿。

---

## M5 · 打磨（12 pd）

产品规格 v2.0 已采用分期实施，当前优先闭环 V1.0。实际功能状态见 [`10-product-spec-v2.md`](10-product-spec-v2.md)，M5 的新增触达能力按后续版本执行。

| ID | 任务 | pd |
|---|---|---|
| T-5.1 | 性能专项：四台真机 profile，逐条过 `06` 的坑表 | 3 |
| T-5.2 | 无障碍：VoiceOver/TalkBack 全链路 + Dynamic Type 验证 | 2 |
| T-5.3 | 动效打磨（120Hz 校验、reduce motion、触觉反馈） | 1.5 |
| T-5.4 | 小组件（iOS WidgetKit 小/中/大 + Android Glance），共用 token 色 | 3 |
| T-5.5 | 分享卡片（Skia 生成 9:16 PNG，含归因） | 1 |
| T-5.6 | 生活指数（8 项，可关闭） | 1 |
| T-5.7 | 平板/大字号布局 | 0.5 |

**出口**：`06` 的性能 DoD 全绿；F-18/F-21/F-25/F-27/F-30 验收；真机盲测中 5/5 人能说出「这是什么天气、现在多少度」。

**导航与布局专项**：T-5.3/T-5.7 完成三主屏安全区、天气图形避让、窄屏与大字号适配。标签慢帧峰值降至 60.05ms，滚动最大 13.01ms。T-5.1 仍 🚧，PSS 约 372MB 超过 260MB 上限，内存与多设备验收待完成。见 `06-performance.md §13`。

**第二轮实体机复测**：T-5.3 12 种天气和 9 次标签切换、8 次逐时滚动已复测。晴夜首次短时掉帧，浅深色复测稳定 60.16fps；滚动最大完成耗时 13.68ms，标签切换峰值 90.56ms，T-5.1/T-5.3 仍处于 🚧，见 `06-performance.md §12`。

**第二轮天气动效打磨**：T-5.3 已更新 12 种天气场景及减少动态效果，Android 实体机雷阵雨初次统计 5490 帧、0 系统判定卡顿、P95 10ms；定时复采时设备休眠，其他天气与标签转场仍需复测。

**2026-12-21 进展**：T-5.3 已在 Android 实体机完成四种天气动画与 120Hz 交互复核，稳定天气动画和逐时滚动无连续掉帧。T-5.1 已归档首台设备的帧时间基线，标签转场少量慢帧、其余设备与 Hermes JS 采样仍待完成。

---

## M6 · 发布（8 pd）

| ID | 任务 | pd |
|---|---|---|
| T-6.1 | 商店素材（截图按 mockup 重出、文案、隐私清单） | 2 |
| T-6.2 | 合规：数据归因、隐私政策、定位/通知说明、Apple 隐私营养标签 | 1.5 |
| T-6.3 | 灰度：TestFlight 内测 + Play 内部轨道 → 10% → 100% | 1.5 |
| T-6.4 | 观测看板（启动、fps、崩溃率、接口成功率、缓存命中率） | 1 |
| T-6.5 | 回滚预案（EAS Update 回滚 + BFF 版本回退） | 1 |
| T-6.6 | 发布后 72h 值守与热修 | 1 |

**出口**：双端上线；崩溃率 < 0.3%；首屏成功率 > 99%；回滚演练成功一次。

---

## 依赖关系（不能颠倒的 5 条）

1. `tokens.json` → 一切 UI（M0 未完成不得进 M1）
2. `ScreenBundle` 契约 → 所有屏幕（M2.1 先于 M3）
3. `Curve` 组件 → 逐时/七日/今日（M1.9 先于 M3.2）
4. 设备分级 `deviceTier` → 所有玻璃（M1.3 内实现，避免 M5 返工）
5. 性能基线脚本 → M3 之前建立（否则不知道「变慢了」）

---

## 风险登记（按「概率 × 影响」排序）

| # | 风险 | 概率 | 影响 | 缓解 |
|---|---|---|---|---|
| R1 | 玻璃在低端安卓上不达标 | 中 | 高 | 已内置三档降级；M1 就在低端机验证；最坏情况全端合成玻璃 |
| R2 | 和风配额/计费超预期 | 中 | 中 | BFF 边缘缓存 + 网格聚合 + 客户端 5min stale；监控每城市日请求数 |
| R3 | v7→v1 字段差异导致文案/图标错位 | 中 | 中 | M0 即核对；`weatherCode` 单测覆盖全码；映射表可热更（远端配置） |
| R4 | 视觉回归变成「为了过 SSIM 而妥协」 | 低 | 中 | SSIM 只做阻断，最终以人眼 + 真机为准；每期留 10% 时间做「无指标打磨」 |
| R5 | SDK 59 升级打断节奏 | 中 | 低 | 明确排在 M6 之后；M0 就按严格 TS 写，减少迁移面 |
| R6 | 天气源在部分地区精度不足（境外/海洋） | 中 | 中 | provider 可切换（彩云/WeatherKit）；UI 已有「数据来源」位 |
| R7 | 小组件与 App 视觉不一致 | 低 | 中 | 小组件复用同一份 token 生成 Swift/Kotlin 常量（M5.4 内置生成脚本） |

---

## 每周节奏（建议固化）

| 天 | 事项 |
|---|---|
| 周一 | 30 分钟：对着 `04-screens.md` 的 DoD 逐条打勾，更新进度 |
| 周三 | 视觉评审：真机 + 原型并排，只允许「与规范不符」的评论 |
| 周五 | 性能闸门跑一次（`scripts/perf-gate.mjs`），回归即当周修复 |

**完成判定**只有一种：**在真机上、用真数据、按 DoD 逐条过**。截图好看不算完成。


**M5 进度（2026-12-22）**：🚧 v0.2.0 Android 真机横滑、点击及滚动复测通过，转场慢帧、内存预算、导航遮挡与单位排版待整改。详见 [真机复测报告](12-v0.2.0-device-review.md)。

**M5 进度（v0.2.1）**：🚧 Android 双内存档模拟器视觉复测完成，底栏黑块和首屏关注遮挡修复；真实设备刷新率与导航帧率待复测。

**M5 进度（v0.2.3 P1）**：🚧 Android 模拟器顶部安全区和底栏双向拖动复测通过；15 分钟 PSS 均值 362.3 MiB，内存预算与真实设备复测仍待完成。

**M4/M5 后续进度**：✅ 香港、海口收藏兼容修复及覆盖安装复测；🚧 图表 Surface 试验已撤回，继续诊断 ARM 转译环境的映射内存。

**M4/M5 通勤建议与视觉层级（v0.2.5）**：✅ 首页轮播按通勤时段给出带伞、外套、防晒、保湿建议；✅ 快捷区新增紫外线弹层与防晒建议，日出日落入口保留；✅ 次要文字字重下调，当前温度与预警保持主层级；🚧 真机走查待进行。

**M5 原生架构诊断**：🚧 x86_64 模拟器 6 分钟 PSS 204.4 MiB，确认此前 ARM 转译环境存在显著额外开销，真机长时指标待复测。

**M5 走查整改**：✅ 底栏对比度、城市名回退、全球城市搜索与 Maestro Android 冒烟完成；分钟级降水及预警详情回归证据已补齐。🚧 ARM64 真机长时内存、iOS 真机、生产 Worker 与正式签名仍受设备或配置条件限制。

**M5 产品详情走查**：✅ 日落后语境、降水单位、多预警、异常状态和小屏弹层整改完成，候选包与专项测试通过。⛔ 日出提醒实际能力、生产配置和实体机验收未满足，本轮保留工作区改动，未发布。

**M5 日出提醒补齐**：✅ 每日日出本地通知、权限、持久化、城市重排和点击深链已通过 Android 模拟器走查，系统闹钟开启 14 个、关闭 0 个，系统重启后剩余 13 个异步恢复。🚧 降雨与预警远程推送、iOS 和实体机复测仍待后续验证。

**M5 Dock 动效整改**：✅ 拖动接续、速度吸附、弹簧落位、连续选中反馈、主屏同向转场及减少动态效果通过模拟器与原型走查。🚧 模拟器慢帧绝对值仍高，实体机触感和帧率需继续复测。

**M4/M5 v1.0.0 模块去重与正式发布（2026-12-23）**：✅ 今日、逐时、预报、日出、设置与城市逐模块去重，信息只保留一个主入口；✅ 全站提示与温馨提醒统一为共情 + 具体动作，生活建议与通勤物品更准确；✅ 底栏增加渐隐衬底，玻璃材质在亮暗主题与长内容上保持可读；✅ 预报降水副标签与“这一周”结论上线；✅ 生产 Worker 重新部署，x86_64 模拟器真实生产与深色 Maestro 全流程通过；✅ `1.0.0 (9)` arm64 Release 优化包与 GitHub Release 发布。🚧 ARM 实体机长时帧率、内存与 HyperOS 4 权限回归待设备恢复，远程降雨/预警推送与 iOS 真机仍属后续事项。

**M4 v1.1.0 远程降雨与预警推送（2026-12-24，已发布）**：✅ 完成订阅/退订、5 分钟 cron、按步长换算的降雨开始/停止状态机、官方预警去重与升级合并、22:30–07:00 静默、每日 4 条与同类 30 分钟节流、Expo 票据/回执清理与深链白名单；✅ 彩云套餐缺少分钟降水时改用 Open-Meteo `minutely_15` 真实 15 分钟粒度兜底（换算 mm/h、文案带「约」），生产 Worker 已部署并注册 cron，北京/新加坡/纽约线上 bundle 完成降雨与预警研判；✅ 设置页新增降雨/预警开关与缺失配置提示，Android 补齐通知权限、Firebase 插件、双通知渠道、通知图标与品牌色；✅ 162 项仓库测试、38 项移动端 Jest、TypeScript、Debug/Release Manifest 合并、Android Hermes 导出与 Worker dry-run 通过。✅ `1.1.0 (10)` arm64 Experience APK 与 GitHub Release 已发布。🚧 真实推送送达尚未验收，缺 EAS projectId、Android `google-services.json`、iOS APNs 凭据与 Worker `PUSH_ADMIN_KEY` / `EXPO_PUSH_ACCESS_TOKEN`；早报与自定义阈值仍属后续。详见 [`22-push-notifications.md`](22-push-notifications.md)。

**M4/M5 v1.2.0（2026-12-24，已打包待发布）**：✅ 合入 `quiet-today`（PR #2）并升级版本为 `1.2.0 (11)`；✅ 首页回到 96pt / 38pt、去掉天气点击重播与分享、无动作隐藏关注卡；✅ 和风 JWT 辅锚与 5 分钟降水、35 km METAR 当前观测校正、融合按预报时效调权、按语言隔离缓存与下拉刷新绕过缓存；✅ 统一推送联盟服务端通道（个推原生 SDK、厂商参数与真实送达仍缺）；✅ `npm run ci` 176 项测试、0 条 lint 警告、一屏 17.0 KB 原始 / 3.30 KB gzip，移动端 9 套 38 项 Jest 与 TypeScript 通过；✅ 构建 `Day24-v1.2.0-build11-production-arm64.apk`（30,569,632 字节，SHA-256 `6B8063935E46C19FF4951B7E2CB758251DA48C1A3AB2B03214E1B91BD49E0097`）并完成版本、签名与 ABI 校验。🚧 生产 Worker 仍为 v1.1.0，未创建 Git tag / GitHub Release；真实推送、真机性能与 iOS 验收仍待后续。
