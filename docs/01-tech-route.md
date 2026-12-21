# 01 · 技术路线与技术选型

> 目标一句话：**用一套代码在 iOS / Android 上做出「像系统自带」的天气 App——玻璃、大字号、卡片呼吸感全部到位，同时在 1200 元安卓机上滚动不掉帧。**
> 本文只回答「为什么是这套栈」以及「版本锁定到什么」。架构细节见 `02-architecture.md`，性能预算见 `06-performance.md`。

---

## 1. 约束与取舍

本项目的视觉规则（`DESIGN.md`）本身就是一组硬性技术约束，选型必须优先满足它们：

| 视觉要求 | 对应的技术能力 | 排除掉的方案 |
|---|---|---|
| 每屏 15–40 个「磨砂玻璃」面板，`backdrop-filter: blur(24)` 等效 | 需要高质量背景模糊 + 可控的降级路径 | 纯 WebView / PWA：模糊在安卓中低端机上直接掉到 20fps |
| 96pt 中等字重数字、PingFang/SF 系统字，字距 -2.4% | 原生文本排版与字体回退 | Canvas 自绘字体（无系统字体回退、无 Dynamic Type） |
| 温度曲线 + 降水柱 + 太阳弧 + 风向盘，全部带「现在的点」发光呼吸 | GPU 2D 绘制 + UI 线程动画 | 纯 View/SVG 方案：曲线与渐变的合成开销随节点数线性上升 |
| 手势（城市左右滑、下拉刷新）、滚动与动画必须 120fps | 手势/动画跑在 UI 线程 | 任何依赖 JS 帧循环的方案 |
| 暗色/亮色两套外观、动态字体、无障碍 | 系统级外观 API、语义化组件 | 自绘 UI 框架（Flutter 也能做，但见下文） |

---

## 2. 三个候选，一张表定输赢

| 维度 | **React Native (Expo)** ✅ | SwiftUI 原生 | Flutter |
|---|---|---|---|
| 一套代码覆盖双端 | ✅ | ❌ 只有 iOS（安卓要重写） | ✅ |
| 复用「Native」风格的 iOS 质感 | 高（原生视图 + 系统字体 + 真模糊） | 最高 | 中（Impeller 自绘，玻璃需手工实现） |
| 曲线/图表的 GPU 能力 | Skia（保底 60fps，UI 线程） | Swift Charts / Canvas | CustomPainter（同样强） |
| 首屏冷启动 | 中（Hermes 字节码 + 预热） | 最快 | 中 |
| 系统能力（小组件、灵动岛、通知、手表） | 需原生扩展（生态成熟） | 原生 | 需插件 |
| 团队上手与迭代速度 | 最快（TS + 热更新） | 慢（需 iOS 专精） | 中（Dart 生态小） |
| OTA 修 UI 细节 | ✅ EAS Update | ❌ 只能发版 | 部分 |
| 2026 生态活跃度 | 最高 | 高 | 高 |

**结论：Expo (React Native) + Reanimated 4 + Skia。** 理由不是「跨端省事」，而是：
1. 这套设计 90% 的难度在**玻璃与字号的精确复刻**，RN 用的是真原生视图与系统字体，样张能 1:1 还原，而 Flutter 的系统字体、CupertinoBlur 在安卓上会走形；
2. 图表是第二个难点，Skia 把整条曲线画在一张 canvas 上，只有一个 native surface，滚动时不参与布局；
3. 天气 App 的 UI 调整会持续到发布后（信息层级、图标、文案），EAS Update 的 OTA 能把「改一版间距」从 3 天缩短到 3 小时。

> 唯一的代价是「首屏冷启动」与「玻璃性能」——这两点在第 5 节和 `06-performance.md` 里有专门的解法，而不是靠祈祷。

---

## 3. 版本矩阵（锁定，2026-12 现状）

| 层 | 选择 | 版本 | 说明 |
|---|---|---|---|
| 运行时框架 | **Expo SDK** | **58**（`expo@~58.1`） | 稳定线；RN 0.88、React 19.3、Hermes V1、仅新架构 |
| RN | react-native | 0.88 | 严格 TypeScript API 为默认，深层导入是类型错误 |
| 语言 | TypeScript | 5.9+ | `strict: true`，禁止 `any` 进主干 |
| 动画 | react-native-reanimated | 4.7.x | 仅新架构；CSS 动画 API 优先，`useAnimatedStyle` 备选 |
| worklet 运行时 | react-native-worklets | 0.13.x | 必须与 Reanimated 小版本配对，用 `npx expo install` 保证 |
| 图形 | @shopify/react-native-skia | 2.14.x（SDK 58 锁定） | Skia 3 已发布但换包名 + WebGPU 后端 + 安卓 API 26 起，**暂不跟进** |
| 手势 | react-native-gesture-handler | 3.3.x | 城市横滑、下拉刷新 |
| 路由 | expo-router | ~6.x（SDK 58） | 文件路由 + loaders；**不使用 native tabs**，因为设计需要自绘胶囊标签栏 |
| 列表 | @shopify/flash-list | v2 | 城市列表、预警列表；回收池 + 新架构 |
| 缓存/存储 | expo-sqlite | SDK 58 内置 | 结构化缓存 + 离线快照；设置项用 `expo-sqlite/kv-store` |
| 服务端状态 | @tanstack/react-query | v5 | 缓存、重试、stale-while-revalidate |
| 客户端状态 | zustand | v5 | 单位、主题、当前城市、权限态 |
| 模糊 | expo-blur + 自绘「预模糊」策略 | SDK 58 | 只在 3 处浮空 chrome 上开真模糊，面板用合成技巧（见 06） |
| 通知 | expo-notifications | SDK 58 | 本地降水提醒、日落提醒 |
| 崩溃/性能 | @sentry/react-native | 最新 | 帧率、启动、ANR 上报 |
| 测试 | jest-expo + RNTL + Maestro | — | 单测 / 组件 / E2E |
| 构建 | EAS Build + EAS Update | — | 两个 channel：`preview` / `production` |

**升级策略**：SDK 59（RN 0.89）已于 2026-12-16 进入 beta，预计 2027 年 1 月稳定；本项目在 M5 之后单独立项升级，**不在功能开发期跳版本**。SDK 58 的严格类型 API 已经生效，越晚迁移成本越高，所以 M0 就按严格模式写。

参考：[Expo SDK 版本表](https://expo.dev/sdk)、[SDK 58 发布说明](https://expo.dev/changelog/sdk-58)、[SDK 59 beta](https://expo.dev/changelog/sdk-59-beta)、[Skia 性能指南](https://allreactnative.com/react-native-skia/)。

---

## 4. 四层技术栈图

```
┌────────────────────────────────────────────────────────────┐
│ L4 产品层   今日 / 逐时 / 七日 / 日出日落 / 城市 / 设置        │  纯展示，零业务逻辑
├────────────────────────────────────────────────────────────┤
│ L3 设计系统  tokens.ts → Glass / Panel / Row / Figure / …    │  唯一的视觉真源
├────────────────────────────────────────────────────────────┤
│ L2 数据层    WeatherProvider(可切换) → Query → SQLite 缓存    │  离线优先、SWR
├────────────────────────────────────────────────────────────┤
│ L1 平台层    Expo Modules · Reanimated/Worklets · Skia        │  线程与 GPU
└────────────────────────────────────────────────────────────┘
             ▲ BFF（Cloudflare Worker）持有和风 JWT 私钥
             ▲ 和风天气 v1（weather / airquality / warning）
```

**关键架构决定：客户端永不持有数据源密钥。**
和风天气 2026 年起逐步停用公共域名、改用「每账号独立 API Host」，并且从 2027-02-01 起对 API KEY 的每日请求量逐步限制，新版 SDK 只支持 JWT。JWT 私钥一旦打进 App 就等于公开。因此接入层是：

```
App ──HTTPS──> BFF(Worker: 鉴权/聚合/缓存/限流) ──JWT ES256──> *.qweatherapi.com
```

BFF 同时承担：把 `current + hourly(24) + daily(7) + air + warning` 合并成一个 `/v1/screen/today` 响应（**1 次请求代替 5 次**，弱网下这是最大的体感收益），并按坐标网格做 10 分钟边缘缓存。

---

## 5. 两个「必须现在解决」的技术风险

### 风险 A：玻璃面板的性能陷阱
`backdrop-filter` 在 iOS 上是合成器加速的，很便宜；在安卓上（尤其 API 26–30 的中低端机）每帧要重新采样屏幕内容，**15 个面板叠一屏就是灾难**。

**解法（三段式降级，由 `Glass` 组件统一裁决）：**

| 场景 | iOS | 高端安卓 | 中低端安卓 |
|---|---|---|---|
| 浮空 chrome（工具条胶囊、圆形按钮、标签栏、弹层） | `expo-blur` 真模糊（blur 20–30） | 真模糊（blur 12） | 半透明填充 + 白色顶边（无模糊） |
| 内容面板（图表卡、列表卡、瓦片） | **不实时模糊**：填充 `rgba(255,255,255,.72)` + 0.5pt 白边 + 唯一阴影 | 同 iOS | 同 iOS |
| 氛围层（顶部雾/暖光） | 一次性渐变（Skia 或静态图），永不重绘 | 同 | 同 |

为什么内容面板可以「假模糊」？因为面板背后永远是**我们自己画的、平滑的渐变**，模糊一个平滑渐变 ≈ 原样。这一条把面板成本从「每帧采样」降到「一次绘制」，是整个方案能成立的核心。详见 `06-performance.md`。

### 风险 B：曲线与数字的 JS 抖动
温度曲线有 24–240 个点，若用 React state 驱动每帧重算 path，中端机会掉到 40fps。

**解法：**
- 曲线 = **一张 Skia Canvas / 一个面板**，路径用 `usePathValue` 在 UI 线程原地修改，不重建对象；
- 数值滚动（400ms count-up）= Reanimated `withTiming` 驱动 `useDerivedValue`，不进 React；
- 列表（城市、预警）用 FlashList v2，切片回收；
- **入场动画只作用于容器 opacity/translateY**，绝不逐元素做阴影/模糊动画。

---

## 6. ADR 摘要（决策记录，后续每期回看）

| # | 决定 | 替代方案 | 理由 |
|---|---|---|---|
| ADR-01 | Expo SDK 58 而非裸 RN | bare RN 0.88 | 原生模块配置成本高，OTA 与构建流水线开箱可用 |
| ADR-02 | 自绘标签栏，不用 `expo-router/native-tabs` | native tabs | 设计要「玻璃胶囊 + 内侧 well 药丸 + 分离圆形按钮」，系统 tabs 无法定制 |
| ADR-03 | Skia 2.14（SDK 锁定） | Skia 3 + WebGPU | Skia 3 要求安卓 API 26+ 且换包名，与「支持 API 24 设备」冲突；等 SDK 60 再评 |
| ADR-04 | 内容面板不实时模糊 | 全量 `expo-blur` | 见风险 A，安卓帧时间下降 60%+ |
| ADR-05 | 数据源走 BFF，客户端零密钥 | 客户端直连 | 密钥安全 + 请求聚合（5→1）+ 边缘缓存 |
| ADR-06 | 天文数据（日出/黄金时刻/蓝调）本地计算 | 调 API | 确定性、离线可用、0 请求；误差 < 30s |
| ADR-07 | TanStack Query 做服务端状态，不塞进 Zustand | 单一全局 store | 缓存/重试/失效语义现成，避免手写 |
| ADR-08 | 图表用 Skia，不用 victory-native/recharts | 图表库 | 设计规范要求自定义「现在点 + 呼吸光晕 + 虚线未来」，库改不动 |
| ADR-09 | 单位/语言用 ICU + 显式格式化函数 | 三方 i18n 库 | 文案量小，`Intl` 足够，减小包体 |
| ADR-10 | 单仓 monorepo（app + bff + design） | 多仓 | token 与组件同仓演进，BFF 与客户端契约同步发版 |

---

## 7. 目录结构（M0 落地即为此形态）

```
day24/
├─ apps/
│  ├─ mobile/                     # Expo App
│  │  ├─ app/                     # expo-router 文件路由
│  │  │  ├─ _layout.tsx           # 主题、Query、字体、错误边界
│  │  │  ├─ (tabs)/
│  │  │  │  ├─ _layout.tsx        # 自绘胶囊 TabBar
│  │  │  │  ├─ today.tsx
│  │  │  │  ├─ hourly.tsx
│  │  │  │  └─ week.tsx
│  │  │  ├─ sun.tsx               # 日出日落（详情，无 TabBar）
│  │  │  └─ cities.tsx            # 城市管理
│  │  ├─ src/
│  │  │  ├─ design/               # ← design/tokens.ts 同步进来的唯一真源
│  │  │  ├─ components/           # Glass/Panel/Row/Figure/Chart/TabBar…
│  │  │  ├─ features/             # today / hourly / week / sun / cities
│  │  │  ├─ data/                 # providers, queries, cache, mappers
│  │  │  ├─ hooks/                # useTheme, useUnits, useNow(时钟)
│  │  │  └─ lib/                  # 格式化、天文算法、天气码映射
│  │  └─ e2e/                     # Maestro flows
│  └─ bff/                        # Cloudflare Worker
│     ├─ src/index.ts             # 路由聚合
│     └─ src/qweather.ts          # JWT 签名 + 上游缓存
├─ packages/
│  └─ contract/                   # zod schema：BFF ⇄ App 的单一契约
├─ design/                        # ← 本仓库现有：tokens.json / tokens.css / tokens.ts
├─ prototype/                     # ← 本仓库现有：可交互 HTML 原型（视觉验收基准）
├─ mockups/                       # ← 本仓库现有：效果图
└─ docs/                          # ← 本仓库现有：开发文档
```

> `design/tokens.json` 是唯一真源，`node design/build-tokens.mjs` 生成 `tokens.css`（原型用）与 `tokens.ts`（App 用）。App 侧 **禁止** 出现字面量颜色/圆角/字号，CI 用 ESLint 规则拦截。

---

## 8. 验收：技术路线什么时候算「选对了」

M1 结束时必须同时跑通下列 4 条，否则回到本文件重新评估：

1. **原型对齐**：三张主屏与 `mockups/` 像素级对比，主要元素位置误差 ≤ 2pt，颜色 CIEDE2000 色差 ≤ 2。
2. **安卓中端机**（Redmi Note 12 级别）滚动 60fps，`Sentry` 采集的 p95 帧时间 ≤ 16.7ms。
3. **冷启动**（有缓存）首帧 ≤ 800ms，可交互 ≤ 1.5s。
4. **零密钥**：`grep` 全量产物中不存在 API Key / JWT 私钥；流量抓包确认所有请求都指向自有 BFF。
