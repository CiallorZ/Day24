# 08 · 质量、发布与运维

---

## 1. 测试金字塔（本项目的实际配比）

```
        ▲  Maestro E2E          4 条流程（首屏/切城市/日落详情/开弹层）
       ╱ ╲ 视觉回归（SSIM）      4 屏 × 2 外观
      ╱   ╲ 组件测试 RNTL       设计系统 12 个组件（快照 + 交互 + a11y）
     ╱─────╲ 单元测试 Jest     mappers、weatherCode、sun.ts、格式化、hooks
    ╱───────╲ 静态检查          tsc strict + eslint（含 no-raw-style）
```

**写测试的优先级**（时间不够时从上往下砍）：
1. `lib/sun.ts`（天文，算错就是产品事故）
2. `weatherCode` 映射（算错就是文案与图标错）
3. 单位换算与格式化（℉/mph/12h 混错很常见）
4. 设计系统组件的 props 契约
5. 业务屏幕（用 E2E 覆盖，不写组件级细枝末节）

### 关键单测清单

| 模块 | 用例 |
|---|---|
| `lib/sun.ts` | 12 城市 × 12 节气；极昼极夜；跨时区；夏令时切换日 |
| `weatherCode` | 上游每一个 code 都有映射与图标（缺一个就 fail） |
| `mappers` | 湿度 0–1 → 百分比；能见度 m → km；风速 m/s → km/h/mph；null 字段被剔除 |
| `useNow` | 后台暂停、回前台立即刷新 |
| `format` | 温度四舍五入策略（永远不用 -.5 的银行家舍入）；`9h 23m` 的拼装 |
| `cache` | 快照损坏时降级为空态而不是崩溃 |

---

## 2. 手工测试矩阵（每个里程碑出口跑一次）

| 维度 | 取值 |
|---|---|
| 设备 | iPhone SE3（375pt）· iPhone 16（402pt）· Pixel 7a · Redmi Note 12（低端） |
| 系统 | iOS 17 / 26 · Android 12 / 14 / 15 |
| 外观 | 亮 / 暗 / 跟随系统 + 运行时切换 |
| 语言/区域 | zh-Hans / en（M6）；时区 SG / CN / US-PT |
| 单位 | ℃+km/h+24h / ℉+mph+12h |
| 网络 | Wi-Fi / 4G / 弱网（3G profile）/ 飞行模式 |
| 权限 | 定位允许/拒绝/仅本次 · 通知允许/拒绝 |
| 时间 | 日出前 / 正午 / 日落后 / 跨零点 / 跨时区飞行 |
| 边界数据 | 同名城市、无空气数据、无预警、连阴雨 7 天全雨、极寒 -40°、热浪 45° |

**必测的「尴尬时刻」**
- 19:03 打开 App，19:04 日落：大数字从「1m」跳到「已日落」，不能出现 `-1m`。
- 用户在城市 A 的 24:00 前滑动到城市 B（不同时区）：「现在」的刻度必须按 B 的时区重算。
- 系统时间被手动改到未来/过去：曲线与现在点不能错位到屏幕外。

---

## 3. 发布流水线

```
feature/* ──PR──> main
   │                 ├─ CI：lint / typecheck / test / tokens:check
   │                 ├─ EAS build --profile preview → 内部测试（TestFlight/内部轨道）
   │                 └─ 合并后自动 EAS Update（channel: preview）
   │
   └── 打 tag v1.0.0 ──> EAS build --profile production
                            ├─ TestFlight 内测 3 天
                            ├─ Play 内部轨道 → 10% → 50% → 100%
                            └─ App Store 审核 → 分阶段发布（7 天）
```

| 环境 | 数据源 | BFF | 用途 |
|---|---|---|---|
| local | `mock` provider | 本地 wrangler | 开发，不烧配额 |
| preview | qweather（测试项目） | preview worker | 内部测试 |
| production | qweather（正式项目） | production worker | 线上 |

**EAS Update 使用纪律**：只用于 JS/资源级修复（文案、间距、逻辑）；涉及原生模块或权限的必须发版。每次 OTA 记录 `runtimeVersion`，禁止跨运行时下发。

**版本号**：`MAJOR.MINOR.PATCH`；`runtimeVersion` 用 `appVersion` 策略，配 `app.json` 的 `updates.runtimeVersion`。

---

## 4. 观测（上线即需要）

| 指标 | 工具 | 告警阈值 |
|---|---|---|
| 崩溃率 | Sentry | > 0.3% / 版本 / 24h |
| ANR（安卓） | Sentry | > 0.5% |
| 冷启动 p95 | Sentry spans | > 1.5s |
| 首屏请求成功率 | BFF 日志 | < 98% 持续 10 min |
| BFF p95 延迟 | Worker Analytics | > 800ms |
| 上游 5xx 率 | BFF | > 2% |
| 缓存命中率 | BFF | < 70%（说明网格太散/参数抖动） |
| 帧率 p95 | Sentry | < 55fps |
| 每城市日均请求数 | BFF 自定义 | 超预算 80% 预警 |

**自定义事件**（只埋这些，不做全量点击埋点）：
`app_cold_start`、`screen_view`（today/hourly/week/sun）、`city_switch`、`offline_fallback`、`provider_error`、`permission_denied`。

---

## 5. 上线前的合规清单

| 项 | 要求 | 位置 |
|---|---|---|
| 数据归因 | 和风要求归因信息与数据共同显示 | 今日屏底部 13pt 灰字 + 关于页 + 分享卡片 |
| 隐私政策 | 采集项（定位/设备/崩溃）、用途、保留期、联系方式 | 设置 › 隐私 + 商店页 |
| 定位权限文案 | 说明「用于显示当前位置天气」，仅在首次进入时申请 | `Info.plist` / `AndroidManifest` + 前置说明屏 |
| 通知权限 | 延后到用户首次开启提醒时申请 | 提醒设置弹层 |
| Apple 隐私营养标签 | 位置（不用于追踪）、诊断 | App Store Connect |
| Play 数据安全表 | 同上 | Play Console |
| 无第三方追踪 SDK | 广告/归因 SDK 一律不接 | 依赖审计 |
| 内容合规 | 无用户生成内容、无账号、无支付 | — |
| 图标与字体许可 | 系统字体（无需授权）、自绘 SVG 图标（自有） | `assets/icons` |

---

## 6. 事故响应（Playbook）

| 场景 | 第一步 | 第二步 |
|---|---|---|
| 崩溃率突增 | EAS Update 回滚到上一版（5 分钟内） | 定位是 JS 还是原生：看 `runtimeVersion` |
| 上游不可用 | BFF 切备用 provider（彩云/WeatherKit）开关 | 客户端显示旧数据 + 已过期标记 |
| 配额打爆 | BFF 提高缓存 TTL 到 30min + 客户端 staleTime 提到 15min | 临时关闭预警 60s 轮询 |
| 数据明显错误（如温度 999） | BFF 加字段范围校验（-80..60℃），越界丢弃该字段 | 客户端缺字段即整行隐藏（已有） |
| 视觉在某机型崩坏 | 该机型降级到「合成玻璃」全量模式（远端开关） | 记录机型 → 修复 → 灰度验证 |

**远端开关**（BFF 下发，5 分钟生效）：`glassMode`、`provider`、`alertPoll`、`enableWidgets`。

---

## 7. 发布后 30 天的验收指标

| 指标 | 目标 |
|---|---|
| D1 留存 | ≥ 30%（工具类 App 基准 25–35%） |
| 首屏成功率 | ≥ 99% |
| 崩溃率 | ≤ 0.3% |
| 从打开到看到温度 | ≤ 1.5s（P95，含冷启动） |
| 用户投诉里「卡」相关 | 0 |
| 「数据不准」反馈 | ≤ 3 条/千用户（超出说明 BFF 缓存 TTL 需要下调） |

---

## 8. 本仓库交付物的验收（当前阶段）

| 交付物 | 路径 | 验收方式 |
|---|---|---|
| 设计规范原文 | `DESIGN.md` | 与线上原文一致（逐字节） |
| 设计令牌（唯一真源） | `design/tokens.json` | `node design/build-tokens.mjs --check` 通过 |
| 生成的令牌 | `design/tokens.css` / `design/tokens.ts` | 与 json 同步 |
| 可交互原型 | `prototype/index.html` | 三 Tab 可切、弹层可开、外观可切、单文件零依赖 |
| 效果图 | `mockups/*.png` | 与原型一致（由 `design/shoot.py` 生成） |
| 开发文档 | `docs/01…08` | 每期开工前对照更新 |
