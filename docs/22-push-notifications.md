# 22 · 远程降雨与预警推送

> 对应基线：`1.2.0 (11)` 客户端构建包；生产 Worker 已运行多源融合与和风 5 分钟短时降水。统一推送联盟服务端通道是否已在线上启用，取决于当时部署，不以过期的 `860ed427` 口径为准。
> 范围：远程降雨开始/停止提醒、官方天气预警与升级提醒、订阅与退订、定时扫描、通知深链、设置入口与隐私说明。  
> 结论：代码与单测已覆盖 Expo 与统一推送联盟两条下发路径；**真实系统推送送达尚未验收**。当前缺少 EAS projectId、Android FCM `google-services.json`、iOS APNs、个推原生 SDK / 厂商参数，以及 Worker 的 `PUSH_ADMIN_KEY`、`EXPO_PUSH_ACCESS_TOKEN`、`UPA_*`。和风 JWT 已能参与生产融合。

---


## 小米 Mi Push（待审核配置）

Android 的小米设备可使用单独的 `mipush` 通道。通知权限由用户点按提醒开关时申请；授权后才加载官方 AAR、登记 RegID。关闭全部远程提醒时取消 SDK 注册并向 Worker 退订。日出提醒是独立的本地计划通知，未配置厂商通道时仍可开启。

- 构建环境提供官方大陆版 AAR 的本机绝对路径 `DAY24_MIPUSH_AAR`、客户端标识 `DAY24_MIPUSH_APP_ID` 和 `DAY24_MIPUSH_APP_KEY`。使用已开通服务的正式包名 `app.day24.mobile` 与对应签名。
- Worker Secrets 配置 `MIPUSH_APP_SECRET`，通知通道配置 `MIPUSH_RAIN_CHANNEL_ID` 与 `MIPUSH_ALERT_CHANNEL_ID` 使用审核通过的频道 ID。AppSecret 不进入客户端，未配置时拒绝 Mi Push 登记。
- 发送走大陆版 HTTPS v3 RegID 接口。服务端接收成功只表示提交获受理。正式验收需要 HyperOS 真机验证注册、离线收发、点击打开应用、撤回通知权限与取消订阅。
- 正式 AAR 合并后重新审计应用清单及依赖，在权限门禁通过后才发包。联盟技术接入与应用市场金标认证要分别验收。

依据 [小米大陆版 Android SDK](https://dev.mi.com/xiaomihyperos/documentation/detail?pId=1544)、[服务器 API](https://dev.mi.com/xiaomihyperos/documentation/detail?pId=1559)和[金标认证](https://dev.mi.com/xiaomihyperos/documentation/detail?pId=1481)。

## 1. 架构

```text
App（用户主动开启降雨/预警）
  │  POST /v1/push/subscribe 或 /v1/push/unsubscribe
  ▼
Cloudflare Worker BFF
  │  KV：push:sub:<sha256(token)> / push:state:<sha256(token)>
  │  Cron：*/5 * * * * → runPushSweep()
  │  复用 getScreenBundle()：0.01° 网格缓存 + 同轮请求合并
  ▼
planPushNotifications()  ← 真实 ScreenBundle（彩云 1 分钟 / 和风 5 分钟 / Open-Meteo 15 分钟、官方预警）
  │  channel=expo → Expo Push Service（批量 ≤ 100，可选 Bearer access token）
  │  channel=upa  → 个推 REST v2 /push/single/cid（统一推送联盟厂商通道）
  ▼
APNs / FCM 或华为 / 小米 / OPPO / vivo 等厂商通道 → 系统通知 → 点击深链回到 App
```

推送与天气主链路共用同一个生产 BFF 地址（`BFF_BASE_URL`）。客户端不持有 Expo、FCM、APNs、个推或天气源密钥。Android 只有已经拿到统一推送 CID 时才登记 `channel=upa`；否则仍用 Expo。两条通道不会对同一个令牌各发一次。

---

## 2. 接口与存储

| 路由 | 方法 | 鉴权 | 作用 |
|---|---|---|---|
| `/v1/push/subscribe` | `POST` | 配置 `CLIENT_KEY` 时校验 `x-day24-client` | 登记或更新设备订阅 |
| `/v1/push/unsubscribe` | `POST` | 同上 | 删除订阅与事件状态 |
| `/v1/push/run` | `POST` | 独立 `PUSH_ADMIN_KEY`（Bearer） | 手动触发一次扫描；未配置管理员密钥时返回 403 |

订阅请求由共享契约 `PushSubscribeRequest` 校验：

- `token`：Expo 形态，或统一推送联盟设备标识（16–64 位字母数字，个推 CID）。
- `channel`：可选 `expo` / `upa`。缺省时按令牌形态判断。Expo 通道必须匹配 Expo 令牌；`upa` 通道必须匹配 CID。CID 不会发给 Expo。
- `platform`：`ios` / `android`。
- `place`：`id`、`name`、可选 `admin`、经纬度、IANA 时区；服务端保存前把坐标取整到 2 位小数（约 1.1 km）。
- `preferences`：`rain`、`alerts` 两个独立开关。

统一推送的服务端密钥是 `UPA_APP_ID`、`UPA_APP_KEY`、`UPA_MASTER_SECRET`，可选 `UPA_BASE_URL`（缺省 `https://restapi.getui.com/v2/{appId}`）。鉴权为 `SHA-256(appKey + 毫秒时间戳 + masterSecret)`。未配置时该订阅本轮失败并保留，下一轮再试，不改投 Expo。个推返回目标无效时才删除订阅。厂商通道目前没有回执可对账，因此不写 Expo ticket。

设备侧还没有接入个推原生 SDK。CID 只能来自 `EXPO_PUBLIC_UPA_CID` 或应用内已写入的 `day24.push.upa.v1`。没有 CID 的 Android 手机继续走 Expo，真实厂商送达尚未验收。

存储约定：

- KV key 为 `push:sub:<sha256(token)>`，不用原始令牌作 key；为调用 Expo 或个推，KV value 中仍需保存原始令牌，并保存 `channel`。
- 订阅 TTL 180 天，事件状态 TTL 30 天；两个开关都关闭、显式退订、Expo 确认令牌失效或个推确认 CID 无效时删除两者。
- 状态保存本地日期、当日已发数、最近发送记录、降雨相位、已通知预警 ID/等级与待查询回执，仅用于去重、静默、冷却与每日节流。

---

## 3. 触发规则

### 3.1 降雨开始 / 停止（F-32）

短时降水只使用真实来源：

- 彩云综合接口返回 `minutely.precipitation_2h` 时，按 1 分钟粒度（`stepMinutes=1`、`source=caiyun`）优先使用。
- 和风 JWT 已配置且地点在中国大陆时，使用 `/v7/minutely/5m`：5 分钟累计换算为 mm/h，最多 24 点，`stepMinutes=5`、`source=qweather`。
- 前两者都没有时，由 Open-Meteo `minutely_15` 兜底：真实模型 15 分钟累计降水按 `×4` 换算为 mm/h，取严格晚于 `current.time` 的最多 9 个点（约 2 小时），标记 `stepMinutes=15`、`source=open-meteo`。
- 中国大陆区域的 Open-Meteo 15 分钟降水为全球模式数据（非雷达外推），精度低于彩云雷达分钟级外推和和风 5 分钟临近预报，定位为趋势兜底；推送文案对粗于 1 分钟的粒度加「约」字。
- 只有 `precipitation.length >= 4` 且 `length × stepMinutes >= 30` 时才研判；来源都缺测时不推断、不补 mock、不发提醒。

状态机按 `stepMinutes` 把索引换算为分钟；以下分钟阈值保持与 1 分钟粒度一致：

| 条件 | 规则 |
|---|---|
| 有效降雨阈值 | ≥ `0.2 mm/h`（与当前天气现象、短时降水描述共用 `PRECIP_THRESHOLD_MM_H`） |
| 开始提醒窗口 | 未来 15 分钟内 |
| 持续判定 | 连续达到阈值累计至少 5 分钟（15 分钟粒度下一格即 15 分钟），短暂阵雨不报 |
| 开始文案 | `开始下雨了` / `马上开始下雨` / `N 分钟后开始下雨`（15 分钟粒度加「约」），正文带地点、强度与预计持续时间 |
| 停止预提醒 | 当前在下雨，未来 15 分钟内出现连续至少 10 分钟干燥，标题「雨快停了」 |
| 实际停止 | 已提醒开始且未提醒过停止，雨后标题「雨停了」 |
| 抑制 | 开始提醒后 120 分钟内不因同一场雨重复提醒；完全放晴后至少 15 分钟再接受新的开始提醒；超过 4 小时不再补发「雨停了」 |

强度按预测峰值分为小雨 / 中雨 / 大雨 / 暴雨；1 分钟粒度持续时长按 5 分钟取整，15 分钟粒度按 15 分钟取整。所有文案统一签名「— 廿四时 · 不打扰的天气」，不使用 emoji。

### 3.2 官方预警（F-33）

- 只使用 `ScreenBundle.alerts` 中的真实官方预警，不自行生成或改写预警等级。
- 按预警 ID 去重；同一 ID 只在首次出现或等级升高时通知，降级、重复与已过期预警忽略。
- 同一轮有多个预警时按红 → 橙 → 黄 → 蓝排序；受同类冷却约束，未发送的仍有效预警会在冷却结束后再评估。
- 预警正文含发布台站、当地时间与对应等级的行动建议；红色预警标题如「暴雨红色预警」，升级标题以「预警升级：」开头。
- 预警深链为 `day24://alert/<URL 编码的 ID>`；降雨深链为 `day24://hourly`。

### 3.3 静默、冷却与预算（F-35 / F-36）

| 策略 | 当前实现 |
|---|---|
| 每日预算 | 每设备按订阅城市当地日期最多 4 条 |
| 同类冷却 | `rain_start`、`rain_stop`、`alert`、`alert_upgrade` 各自 30 分钟内不重复 |
| 静默时段 | 订阅城市当地时间 22:30–07:00 不发降雨及非红色预警 |
| 静默例外 | 仅红色预警绕过静默；每日预算与同类冷却仍按 F-36 生效 |
| 静默期状态 | 静默期内不写入降雨开始抑制，也不记录未发送的非红色预警，静默结束后若事件仍有效可再评估 |

当前设置页提供「降雨提醒」「天气预警」两个远程开关；早报（F-31）与每类阈值自定义尚未实现，F-35 仍属部分完成。

---

## 4. Expo 载荷与客户端通道

BFF 只对预警附带 `sound: "default"`；降雨默认静音。Android 载荷带 `channelId`，iOS 忽略该字段。

| 类型 | channelId | priority | ttl | sound |
|---|---|---|---|---|
| 降雨 | `day24_rain` | `default` | 开始 900s / 停止 600s | 不发送 |
| 预警 / 升级 | `day24_alerts` | `high` | 3600s | `default` |

客户端在用户主动开启推送时创建 Android 双渠道：

- `day24_rain`：DEFAULT 重要度、无声、无震动、无角标。
- `day24_alerts`：HIGH 重要度、系统默认提示音、震动与角标。

App 在前台时由 `setNotificationHandler` 展示通知，只有 `alert` / `alert_upgrade` 播放声音；本地日出通知 `sunrise` 继续静音。通知点击由白名单校验，只接受：

- `day24://sun`
- `day24://hourly`
- `day24://alert/<安全编码的 ID>`

其他 URL 一律忽略，避免伪造推送触发任意路由。

---

## 5. 投递可靠性与降级

- Expo 发送以最多 100 条为一组；单订阅一次通常只有 1–2 条。
- 临时网络 / HTTP 错误不写事件状态，下一轮扫描可重试；天气源失败时保留订阅与状态，不发送过期或推测内容。
- Expo 回执在票据至少 60 秒后查询；`DeviceNotRegistered`、`MismatchSenderId`、`InvalidPushToken` 会清理订阅与状态。
- 状态没有变化时不写 KV；同一轮扫描中相同 `screenCacheKey` 只加载一次屏幕数据。
- 损坏的 KV JSON 会被当作无效记录清理；KV 读取本身失败时保留数据并标记本轮失败，下一轮重试，不误删订阅、不重复发送。
- 屏幕缓存命中后先通过 `ScreenBundle.safeParse`，损坏缓存不会进入推送研判。

已知边界：

- `summary.sent` 统计的是 Expo 接收的票据数，不等于设备最终展示数；失败由后续回执发现。
- Cron 每 5 分钟执行，并复用 300 秒屏幕缓存；上游刚更新时，预警/降雨从出现到推送最坏可能延迟约 5–10 分钟。若产品要求 60 秒级强预警 SLA，需要改为每分钟扫描 + 推送专用短缓存或接入官方预警 webhook，而不是继续放大全量轮询。
- R-27 的 `PUSH_SCAN_LOCK` 绑定和 `v1` 迁移随源码提供，尚未部署。绑定生效后，cron 和手动 `/v1/push/run` 通过同一个具名 `PushScanLock` 竞争 240 秒租约，重叠扫描跳过。每 80 秒续租，续租与释放校验持有者。无绑定时回退 KV，仅适合本地与测试，无法保证跨实例互斥。
- 失锁后停止领取新订阅并报告错误，已开始的投递仍可能完成。KV 状态存在可见性延迟，不能保证每条通知只投递一次。
- 单轮扫描并发 4，`listKeys` 按游标翻页至结束。已用 12,000 条订阅测试，规模扩大后仍须评估内存及执行时长。
- 不提供客户端推送到达回执、打开率或按设备排查面板。
- 公开 Worker 目前只有可选 `CLIENT_KEY` 挡扫描器，未做设备级限流；生产放量前应配合 Cloudflare 限流或 Turnstile / App Attest。
- 小米 HyperOS / MIUI 的省电与自启动策略可能延迟后台 FCM 送达，需在 HyperOS 4 真机单独走查通知权限、通知渠道与后台到达。

---

## 6. 配置清单

### 6.1 Worker

部署前核对目标环境的天气源、推送凭据、KV 和 Durable Object 绑定。以下为配置示例，生产启用真实推送前须设置 `PUSH_TOKEN_ENCRYPTION_KEY`。

```bash
cd apps/bff

npx wrangler secret put PUSH_TOKEN_ENCRYPTION_KEY

# 推荐：若 Expo 项目开启 Enhanced Push Security
npx wrangler secret put EXPO_PUSH_ACCESS_TOKEN

# 推荐：用于手动触发 /v1/push/run；不配置则自动扫描仍可运行
npx wrangler secret put PUSH_ADMIN_KEY

# 本分支新增：统一推送联盟 / 个推（未配置时该通道订阅失败并保留，不会改投 Expo）
npx wrangler secret put UPA_APP_ID
npx wrangler secret put UPA_APP_KEY
npx wrangler secret put UPA_MASTER_SECRET

# 本分支新增：和风天气 JWT（配置后才发请求并参与融合）
npx wrangler secret put QWEATHER_API_HOST
npx wrangler secret put QWEATHER_DEVELOPER_ID
npx wrangler secret put QWEATHER_PROJECT_ID
npx wrangler secret put QWEATHER_KEY_ID
npx wrangler secret put QWEATHER_PRIVATE_KEY_PEM

# 仅在携带 EXPO_PUBLIC_CLIENT_KEY 的安装包已发布并覆盖目标用户后启用
npx wrangler secret put CLIENT_KEY
```

`UPA_BASE_URL` 可选，缺省 `https://restapi.getui.com/v2/{appId}`；`QWEATHER_JWT_ALG` 可选，缺省 EdDSA，P-256 项目填 ES256。

`wrangler.toml` 已配置：

```toml
[triggers]
crons = ["*/5 * * * *"]
```

可选环境变量 `EXPO_PUSH_URL`、`EXPO_PUSH_RECEIPTS_URL` 仅用于测试代理或预发地址，生产默认使用 Expo 官方端点。

部署与手动验证：

```bash
npx wrangler deploy
curl -X POST "https://day24-bff.io2oul.workers.dev/v1/push/run" \
  -H "Authorization: Bearer <PUSH_ADMIN_KEY>"
```

配置 `PUSH_ADMIN_KEY` 前该路由返回 403；不要把密钥写进仓库或 `EXPO_PUBLIC_` 变量。

### 6.2 App / Expo

1. 设置 Expo 项目 ID（公开标识，不是密钥）：`EXPO_PUBLIC_EAS_PROJECT_ID`，或 `Constants.easConfig.projectId`，或 `app.json` 的 `expo.extra.eas.projectId`。
2. Android：把 Firebase 下载的 `google-services.json` 放到 `apps/mobile/android/app/google-services.json`。该文件已在 `.gitignore`，禁止提交。Gradle 仅在文件存在时应用 `com.google.gms.google-services`。
3. iOS：通过 Expo / EAS 配置 APNs 凭据，确保 bundle identifier `app.day24.mobile` 对应同一 Firebase / Expo 项目。
4. `app.json` 的 `expo-notifications` 已开启 `enableRemoteNotifications: true`，并配置通知图标与品牌强调色 `#B4791F`。
5. Android 清单已包含 `POST_NOTIFICATIONS`、`RECEIVE_BOOT_COMPLETED`、Expo Firebase Messaging Service 与默认通知图标/颜色元数据；定位仍只保留 `ACCESS_COARSE_LOCATION`，不申请后台定位。
6. 用户主动开启任一远程开关时才申请通知权限并获取 Expo Token；启动或回到前台只同步已有授权状态，不重复弹权限。缺少项目 ID、Android FCM 配置、权限被拒或令牌失败时，设置页展示明确状态并关闭本地偏好。
7. 本分支 Android 若已有统一推送 CID（`EXPO_PUBLIC_UPA_CID` 或本地 `day24.push.upa.v1`）则登记 `channel=upa` 并走个推；否则仍走 Expo。个推原生 SDK 与厂商通道参数尚未接入，真实厂商送达待验收。

---

## 7. 验证记录（2026-12-23）

已执行并通过：

```bash
npm run ci                         # tokens / typecheck / 162 tests / lint / perf gate
cd apps/mobile
npx tsc -p tsconfig.json --noEmit
npm test -- --runInBand            # 9 suites, 38 tests
npx expo export --platform android --output-dir D:\Codex\day24-push-export-check
cd ..\bff
npx wrangler deploy --dry-run --outdir D:\Codex\day24-push-worker-check
```

Android 原生校验：

```bash
cd apps/mobile/android
.\gradlew.bat :app:processDebugMainManifest :app:processReleaseMainManifest :app:processDebugResources :app:processReleaseResources --console=plain
```

结果：

- 根工程 162 项测试通过（新增 15 分钟降水映射、融合兜底、推送步长与现象口径用例）；移动端 38 项 Jest 通过；TypeScript 通过。
- 一屏响应 17.0 KB 原始 / 3.04 KB gzip，路由 6 个（推送 3），首屏请求数 1。
- Debug / Release 合并 Manifest 均包含 `POST_NOTIFICATIONS`、`RECEIVE_BOOT_COMPLETED`、`ExpoFirebaseMessagingService`、Firebase icon/color 元数据，版本为 `1.1.0 (10)`；未引入精确定位或后台定位权限。
- Android Hermes 导出成功（bundle 5.6 MB）；Debug / Release 资源处理通过；Worker dry-run 成功（263.30 KiB / gzip 54.78 KiB）。

2026-12-23 生产部署与真实数据研判：

- Worker 已部署 `day24-bff`（Version ID `860ed427-dea7-49d4-aeb5-0562851e0f84`），`*/5 * * * *` cron 已注册；生产健康检查 200。
- 生产 `/v1/screen` 北京响应：`minutelyAvailable=true`、`stepMinutes=15`、`source=open-meteo`、9 个点、描述「未来两小时没有明显降水。」，Open-Meteo 来源 detail 为「短时降水按 15 分钟粒度兜底」；`alertsAvailable=true`。
- 生产 `/v1/screen` 新加坡响应（真实降雨中）：`minutely.description="当前有小雨，预计约 90 分钟后转停。"`，`planPushNotifications` 产出 `rain_start`「开始下雨了」，正文含地点、强度、90 分钟持续时长与签名。
- 生产 `/v1/screen` 纽约响应返回 3 条官方 NWS 预警；用白天时间调用 `planPushNotifications` 产出最高等级 `alert` 草稿（橙色 Flood Watch），深链为按编码 ID 的 `day24://alert/...`。
- `POST /v1/push/subscribe` 无效请求返回 400，证明路由已上线；`POST /v1/push/run` 因未配置 `PUSH_ADMIN_KEY` 返回 403（符合预期）。

尚未验证：

- 真实 Expo Token 获取、FCM / APNs 实际送达、锁屏/后台/被杀进程状态与系统通知渠道展示。
- 真实降雨/预警从 Expo 投递到设备并点击深链的闭环；`PUSH_ADMIN_KEY` 与 `EXPO_PUSH_ACCESS_TOKEN` 尚未配置。
- iOS 真机、HyperOS 4 / 小米推送通道行为与长时间 5 分钟扫描的稳定性。

验收顺序建议：先配置 EAS/FCM/APNs，构建含 `google-services.json` 的 Android 包并安装；再配置 `PUSH_ADMIN_KEY`（及可选的 `EXPO_PUSH_ACCESS_TOKEN`）；开启开关后确认 KV 出现对应哈希订阅，手动调用 `/v1/push/run` 检查票据与回执，最后用真实降雨/预警样本验证深链、静默与预算。

---

## 8. 验证记录（2026-12-24，v1.2.0 构建）

- `main` 已合并 `quiet-today`（PR #2），版本升级为 `1.2.0 (11)`；生产 Worker 仍部署 `1.1.0` 的 `860ed427-dea7-49d4-aeb5-0562851e0f84`。
- `npm run ci` 全绿：令牌同步、TypeScript、176 项仓库测试、0 条 lint 警告、一屏 17.0 KB 原始 / 3.30 KB gzip（预算 6 KB）、路由 6 个（推送 3）、首屏请求数 1。
- 移动端 `npx tsc -p tsconfig.json --noEmit` 与 `npm test -- --runInBand`（9 suites / 38 tests）通过。
- 已构建 `Day24-v1.2.0-build11-production-arm64.apk`（30,569,632 字节 / 29.15 MiB，SHA-256 `6B8063935E46C19FF4951B7E2CB758251DA48C1A3AB2B03214E1B91BD49E0097`）；`aapt2` 确认包名、`1.2.0 (11)`、minSdk 24 / targetSdk 36 与仅 arm64-v8a，`apksigner` 确认 v2 debug 签名，APK 内容确认包含 Hermes bundle 与生产 BFF 域名、禁用明文流量。
- 尚未执行：本版本 Worker 部署、Git tag / GitHub Release 与真机验收；真实推送仍待 EAS / FCM / APNs / UPA / 和风 JWT 凭据。
