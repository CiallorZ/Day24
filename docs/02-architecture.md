# 02 · 工程架构

> 目标：**分层清晰到「换数据源不用改界面、换界面不用改数据」**，并且让性能问题在架构上无处藏身。
> 依赖关系只允许自上而下：`features → components → design`、`features → data → platform`。反向引用一律 code review 拒绝。

## 0. 现行实现（2026-12-24）

下文第 1–11 节保留 M0 时的设计意图。和代码冲突时，以本节为准，不要按旧草稿重写。

| 文档旧稿 | 代码现状 |
|---|---|
| `qweather` provider，按今日 / 逐时 / 七日各发一次请求 | `WeatherProvider.id` 只有 `bff` 与 `mock`。三主屏共用 `useScreen()`，一次 `GET /v1/screen` 得到 `ScreenBundle` |
| 上游是和风 | Worker 融合彩云（主上下文）、和风（配置 JWT 时作为辅锚，并在彩云缺席时接主上下文）、Open-Meteo、MET Norway、NOAA NWS 与 CAMS；35 km 内新鲜 METAR 只校正当前温度、露点与风。换算仍只在 BFF。未配置和风私钥时不发请求 |
| 城市左右滑分页，`?place=` 在 URL | 城市在独立栈页，当前城市在 Zustand。底栏三页用手势切换，不是城市分页 |
| 组件里禁止 `Date.now()` | 仍然成立。时钟只走 `src/lib/now.ts` |
| 离线快照 SQLite，最近 8 城 | `expo-sqlite/kv-store`，键 `day24.snapshots.v2`，最近 3 城 |
| 首屏主数字 116pt，天气可点击重播，快捷含分享 | 主数字 96pt / 单位 38pt。天气图形不可点，各档位都保留粒子，离开前台或打开弹层时暂停。快捷为空气、降水、日出日落。关注卡无动作时不渲染。短时降水粗于 1 分钟时，来源说明写出实际粒度 |

界面只读 `ScreenBundle`。新增天气源只改 `apps/bff`，不改 `features/`。

---

## 1. 分层与职责

```
┌─ app/            路由与屏幕装配（只做组装，不写业务）
│   ├─ (tabs)/today.tsx      →  <TodayScreen />          ← features/today
│   ├─ sun.tsx               →  <SunScreen />            ← features/sun
│   └─ _layout.tsx           →  ThemeProvider + QueryClient + ErrorBoundary + Splash
│
├─ features/       屏幕级组合：一个 screen 一个目录，含 hook + 子组件
│   ├─ today/       useToday() → TodayView 数据形状
│   ├─ hourly/      useHourly()
│   ├─ week/        useWeek()
│   ├─ sun/         useSun()（本地天文计算，无需网络）
│   └─ cities/      useCities()（本地存储 + 搜索）
│
├─ components/     设计系统的 React 实现（无业务语义）
│   ├─ Glass.tsx  Panel.tsx  Row.tsx  Figure.tsx  Stamps.tsx
│   ├─ Chart/ Curve.tsx  Bars.tsx  Arc.tsx  Dial.tsx  NowMarker.tsx
│   ├─ TabBar.tsx  Toolbar.tsx  Segmented.tsx  Sheet.tsx  QuickActions.tsx
│   └─ Atmosphere.tsx（三套氛围：quiet / scenic / warm）
│
├─ data/           数据获取与缓存（唯一知道 HTTP 的地方）
│   ├─ providers/qweather.ts | mock.ts        ← WeatherProvider 接口
│   ├─ queries/{today,hourly,week,air}.ts     ← TanStack Query
│   ├─ cache/{sqlite.ts,keys.ts}              ← 离线快照
│   └─ mappers/*.ts                            ← API → 领域模型（含单位/文案）
│
├─ design/         仅由 build-tokens.mjs 生成，只读
└─ lib/            纯函数：天气码映射、天文、格式化、时间轴
```

### 依赖倒置的具体写法

```ts
// data/providers/types.ts —— 数据源契约（BFF 与本地 mock 都实现它）
export type Place = { id: string; name: string; admin?: string; lat: number; lon: number; tz: string };

export type CurrentWeather = {
  observedAt: string;           // ISO，带时区
  condition: WeatherCode;       // 我们自己的枚举，不是上游 code
  temperature: number;          // ℃，已按用户单位换算
  feelsLike: number;
  humidity: number;             // 0..1
  wind: { speedKmh: number; scale: number; direction: number; compass: string };
  pressure: number; visibilityKm: number; uvIndex: number; dewPoint: number;
};

export interface WeatherProvider {
  readonly id: 'qweather' | 'mock';
  getScreenBundle(place: Place, opts: { hours: number; days: number }): Promise<ScreenBundle>;
}
```
`ScreenBundle` 一次给齐一屏所需（`current + hours[] + days[] + air + alerts + sun`），**界面层永远只读这一个对象**——这样换数据源、换 BFF、接彩云分钟级降水，界面零改动。

---

## 2. 状态管理：三种状态，三个家

| 状态类型 | 例子 | 存在哪 | 为什么 |
|---|---|---|---|
| 服务端状态 | 天气、空气、预警 | **TanStack Query**（内存）+ SQLite（持久） | 需要 stale/revalidate/重试/去重，自己写必错 |
| 客户端状态 | 单位、主题、当前城市、上次同步时间 | **Zustand** + `expo-sqlite/kv-store` 持久化 | 小而全局，改动频繁 |
| 组件状态 | 选中分段、sheet 开合、滚动位置 | `useState` / Reanimated shared value | 不过夜 |

**禁止**：把天气数据塞进 Zustand（会失去缓存语义）；把 UI 状态塞进 Query（会污染 cache key）。

```ts
// data/queries/today.ts
export const todayKey = (place: Place, units: Units) => ['today', place.id, units] as const;

export function useToday(place: Place) {
  const units = useUnits();
  return useQuery({
    queryKey: todayKey(place, units),
    queryFn: ({ signal }) => provider.getScreenBundle(place, { hours: 24, days: 7 }),
    staleTime: 5 * 60_000,          // 5 分钟内视为新鲜
    gcTime: 24 * 3600_000,
    placeholderData: () => readSnapshot(place, 'today', units),  // 冷启动先给上一次快照
    refetchInterval: (q) => (q.state.data ? freshness(q.state.data) : 60_000),
  });
}
```

---

## 3. 时间与「现在」：一个会自己走的时钟

天气 UI 的一切（大数字、曲线上的现在点、剩余日照、太阳高度角）都依赖「现在」。**不能**在组件里到处 `Date.now()`，否则 60 秒后界面就骗人。

```ts
// hooks/useNow.ts —— 全应用唯一的「现在」，默认 30s 一跳，页面不可见时暂停
export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    const sub = AppState.addEventListener('change', s => { if (s === 'active') setNow(new Date()); });
    return () => { clearInterval(id); sub.remove(); };
  }, [intervalMs]);
  return now;
}
```
`useNow` 只订阅一次（`_layout` 中的 Provider 广播 shared value），避免每个面板各起一个 timer。

---

## 4. 数据流全景（首次进入 → 渲染）

```
冷启动
 ├─ 1. 读 SQLite 快照 + 最近城市 → 立即渲染（0 网络，首帧 ≤ 800ms）
 ├─ 2. 读定位缓存（<10 分钟则用，不再请求定位）
 ├─ 3. 并发请求 /v1/screen/today（BFF 聚合）→ 命中则静默替换 + 数字滚动
 ├─ 4. 后台预取 /v1/screen/hourly、/v1/screen/week（用户切 Tab 时已在内存）
 └─ 5. 写入快照；若失败保留旧数据并在角落显示「数据时间」而非报错弹窗
```

**弱网/离线语义**：永远优先展示「上一次的真相 + 时间戳」，而不是骨架屏或错误页。天气 App 里，一条 40 分钟前的数据仍然有用，空白没有用。

---

## 5. 缓存三层

| 层 | 位置 | 内容 | TTL |
|---|---|---|---|
| L1 内存 | Query cache | 完整 ScreenBundle | staleTime 5 min / gc 24 h |
| L2 设备 | SQLite `snapshot` 表 | 最近 8 个城市 × 3 屏的 JSON（压缩后约 1.2 MB 上限） | 24 h 后仅作降级展示 |
| L3 边缘 | BFF（Worker KV） | 按 0.01° 网格 + 屏 类型聚合的上游响应 | 实况 5 min / 逐时 15 min / 逐日 60 min / 空气 30 min |

写缓存时同时写 `dataUpdatedAt`，UI 上「数据时间」用它渲染，**不额外存两份真相**。

---

## 6. 导航与「现在在哪个屏」

- 三个 Tab：`今日 / 逐时 / 七日`，用 `expo-router` 的 `Tabs` + 自定义 `tabBar`（见 `components/TabBar.tsx`）。
- 详情屏（`sun.tsx`、`cities.tsx`）**压栈并隐藏 TabBar**；返回用左滑手势 + 左上 44pt 玻璃圆。
- 城市左右滑切换：`Gesture.Pan()` + Reanimated 分页（不用 ScrollView 分页，避免与曲线手势抢）。
- 深层链接：`weathernative://place/1.35,103.82` 直接打开某坐标的今日屏。

**路由状态是唯一真相**：`?place=` 存于 URL 参数，切城市时 `router.setParams`，刷新/深链/小组件跳转行为一致。

---

## 7. 错误处理与降级矩阵

| 故障 | 用户看到 | 代码位置 |
|---|---|---|
| 无网络 + 有快照 | 正常界面 + 顶部一行 13pt「14:02 更新 · 离线」 | `data/cache/snapshot.ts` |
| 无网络 + 无快照 | 空态面板：「暂时连不上，检查网络后下拉重试」+ 重试按钮 | `features/today/EmptyState.tsx` |
| 上游 5xx（BFF 已重试 2 次） | 保留旧数据 + 静默、Sentry 上报 | `bff/src/index.ts` |
| 定位被拒绝 | 使用上次城市；首次则用「默认城市表」（用户可选） | `features/cities/location.ts` |
| 时区/夏令时异常 | 以 place.tz 为准渲染（永远不用设备本地时区画天气） | `lib/time.ts` |
| 数值缺失（如 uv=null） | 该行/该 stamp 整块不渲染，不留「—」 | 各组件的 `if (!value) return null` |

**专属边界**：每个 Tab 一个 `ErrorBoundary`，一个屏崩了不白屏其它屏。

---

## 8. 平台差异清单（一处一份，不散落）

| 能力 | iOS | Android | 封装位置 |
|---|---|---|---|
| 真模糊 | `expo-blur`（UIVisualEffectView） | `expo-blur`（RenderEffect / 降级） | `components/Glass.tsx` |
| 毛玻璃降级阈值 | 永远开 | `Platform.OS==='android' && apiLevel < 31` 或低端机 → 填充模式 | `lib/deviceTier.ts` |
| 触觉反馈 | `expo-haptics` light impact | `HapticFeedbackConstants` | `lib/haptics.ts` |
| 状态栏 | 透明 + 亮/暗自动 | edge-to-edge（SDK 54 起强制） | `_layout.tsx` |
| 安全区 | `react-native-safe-area-context` | 同上 | 全部屏根部 |
| 小组件 | WidgetKit（M5） | Glance（M5） | `native/` 扩展 |

---

## 9. 质量闸门（CI）

```
pnpm lint            # eslint + 自定义规则：禁止字面量颜色/圆角/字号
pnpm typecheck       # tsc --noEmit（strict）
pnpm test            # jest-expo：mappers、天文算法、格式化、hooks
pnpm tokens:check    # design/build-tokens.mjs --check（生成物是否过期）
pnpm e2e             # Maestro：3 条主路径（首屏、切城市、看日落详情）
pnpm build:preview   # EAS build --profile preview（每次 main 合并）
```

**自定义 ESLint 规则**（`tools/eslint-rules/no-raw-style.js`）：`.tsx` 中出现 `#RRGGBB`、`borderRadius: 12`（不在 token 内）、`fontSize: 15` 等字面量即报错。这一条是「设计系统不会腐化」的唯一保险。

---

## 10. 与原型的关系

`prototype/index.html` 不是玩具，它是**视觉验收基准**：

- 它的 CSS 由 `design/tokens.css` 注入，与 App 的 `tokens.ts` 同源；
- 评审新页面时，先在原型里画，定稿后再实现 RN 组件；
- 截图对比用 `design/shoot.py`（Playwright），M1 起自动化到 `design/visual-diff.py`：RN 端用 Maestro 截屏 + 与原型同名屏做 SSIM 比对，阈值 0.97。

---

## 11. 落地对照（M0 实况，2026-12-20）

文档里的分层已经在仓库里存在对应文件。**改代码前先在这一节定位自己改的是哪一层**。

```
day24/
├─ DESIGN.md                    Native 规范原文（硬约束来源）
├─ design/
│  ├─ tokens.json               令牌唯一真源 → 生成 tokens.css / tokens.ts / App 内 tokens.ts
│  └─ build-tokens.mjs          构建器（--check 用于 CI）
├─ packages/
│  ├─ contract/src/             @day24/contract：zod 契约，BFF⇄App 单一真源（本文 §1.3）
│  │   enums.ts                 12 个天气码 + 中文文案 + 单位 + AQI 标准 + 预警级别
│  │   screen.ts                ScreenQuery / ScreenBundle / ApiError
│  │   index.ts                 ROUTES、GRID(0.01°)、gridKey()
│  └─ core/src/                 @day24/core：零依赖纯函数（有单测）
│      num.ts                   clamp/lerp/extent/roundTemp
│      sun.ts                   NOAA 简化太阳位置与日出日落（含极昼/极夜）
│      path.ts                  Catmull-Rom 平滑、切分「已过/未来」、太阳弧
├─ apps/
│  ├─ bff/src/                  Cloudflare Worker（§1.2 的 §B 层）
│  │   index.ts                 路由 + CORS + 客户端 key + ApiError + single-flight + KV
│  │   qweather.ts              取数：JWT、401 重签、5xx/429 退避
│  │   mappers.ts               单位换算与天气码翻译（唯一改动点）
│  │   jwt.ts / types.ts        Ed25519 签名 / 最小 Env 声明
│  ├─ mobile/                   Expo App（§1.1 的 §A 层）
│  │   app/                     Expo Router：三个主 Tab + sun/cities/settings
│  │   src/design/              tokens(生成) · theme · typography · icons · elevation
│  │   src/components/          primitives（面板/行/大数字/分段）· chrome（工具条/标签栏/弹层）· charts（Skia）· Atmosphere
│  │   src/features/            today / hourly / week / sun / cities / settings
│  │   src/data/                provider 接口 + mock/bff 实现 · queries · store · storage
│  │   src/lib/                 format · now · deviceTier · haptics · color
│  └─ ...
├─ scripts/
│  ├─ lint-style.mjs            设计约束门禁（颜色/圆角/字号/氛围层/零外链）
│  ├─ perf-gate.mjs             性能门禁（令牌同步 / 一屏 2.0 KB gzip / 请求数 / 基准报告）
│  └─ bundle-sample.ts          用 mock provider 生成真实形态的一屏响应
├─ prototype/index.html         视觉验收基准（与 App 同源令牌）
└─ mockups/                     效果图
```

三条实现约定（违反任何一条，CI 会红）：

1. **契约只写一次**：类型定义在 `packages/contract`，BFF 与 App 都从这里 import，`main` 直指 `src/index.ts`（无需构建步骤）。
2. **换算是 BFF 的私事**：`mappers.ts` 之外不许出现 `* 1.8`、`* 3.6`、`/ 1000`。上游每个数值都自带 `unit` 字段，换算必须以它为准（否则 14 km/h 会变成 50.4）。
3. **「现在」只有一个**：`src/lib/now.ts` 的 `useNow()`。组件里出现 `Date.now()` 就算 bug —— 60 秒后界面就会骗人。
