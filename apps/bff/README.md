# apps/bff · Day24 聚合层（Cloudflare Worker）

默认请求 `GET /v1/screen?lat&lon&tz&hours&days&units&aqiScale&name`。Worker 持有天气源凭据，聚合数据、换算单位、校验共享契约，并按 0.01° 网格缓存。新鲜窗口 300 秒；过期后若仍在 900 秒陈旧窗口内，先返回旧包，再用 `waitUntil` 后台刷新。同 colo 另用 Cache API 加速，不新增 KV 或 Durable Object 绑定。若以后需要跨 isolate 严格单飞，再单独加 Durable Object。

七日请求可传 `x-day24-progressive: 1`。Worker 并行直连彩云与和风，首家有效后最多再等 80 ms 合并另一家。收到 `x-day24-stage: initial` 时先展示，客户端随即用普通请求静默续取完整包。首包不缓存，完整包在后台继续融合并写入网格缓存。同一实例中进行中的融合会被复用。新鲜缓存、默认请求和十四日请求都可直接返回 `full`。天气源密钥仅存放在 Worker。

2026-12-30 生产版本 `8847d600-5186-4fa6-ade2-10dc6ac13ec5`。广州公开坐标经开发机代理验证首包、续取、缓存与十四日请求，均返回 HTTP 200。耗时见[开发计划](../../docs/09-dev-plan.md)。

## 当前数据源

主源为彩云天气 v2.6；配置了和风 JWT 时，和风作为辅锚参与融合并在彩云缺席时接主上下文。Open-Meteo、MET Norway 提供全球补充与独立兜底，NOAA NWS 在美国覆盖地区补充官方观测和预警，CAMS 补充紫外线、美标空气和趋势；35 km 内新鲜 METAR 只校正当前温度、露点与风。短时降水按彩云 1 分钟、和风中国大陆 5 分钟、Open-Meteo 15 分钟的顺序取第一条真实数据。和风私钥与统一推送密钥都只放在 Worker，未配置时不发对应请求。Android 统一推送走个推 REST v2，把通知转给厂商通道；没有 CID 的设备仍走现有可用通道。经用户授权和小米审核配置后，小米设备可使用独立的 Mi Push 通道，由服务端按 RegID 投递。

来源覆盖、额度、字段、许可和算法详见 [`docs/18-weather-sources-fusion.md`](../../docs/18-weather-sources-fusion.md)。

| 数据 | 当前映射 |
|---|---|
| 实况 | 温度、体感、湿度、气压、能见度、云量、风、降水强度 |
| 预报 | 48 小时逐时、最长 14 日逐日预报。不同来源覆盖天数不同，按当地日期合并 |
| 空气 | 彩云国标/美标 AQI；CAMS 美标 AQI 兜底、48 小时趋势、PM2.5、PM10、O₃、NO₂、SO₂、CO |
| 生活指数 | 紫外线、舒适度、穿衣、洗车、感冒风险 |
| 天文 | 日出、日落，并结合本地算法计算正午、黄金时刻和日照长度 |
| 增强能力 | 短时降水优先彩云分钟级，其次为和风 5 分钟和 Open-Meteo 15 分钟；预警按实际上游能力映射 |

城市搜索合并本地目录与远端地理编码结果，按地名和距离去重。

## 本地运行

在 `apps/bff/.dev.vars` 填写服务端凭据。该文件已被 Git 忽略。

```bash
CAIYUN_APP_KEY=<AppKey 或兼容 Token>
CAIYUN_APP_SECRET=<AppSecret>
CAIYUN_AUTH_MODE=token
```

当前账号使用兼容 Token 路径认证已取得真实数据。AppKey/AppSecret 的 HMAC-SHA256 实现按官方样例测试通过，但账号侧签名请求仍返回 `Invalid app key`，因此不能视为已完成生产签名认证。账号支持签名认证后，移除 `CAIYUN_AUTH_MODE=token` 即可走签名路径。

```bash
npx wrangler dev
curl localhost:8787/healthz
curl "localhost:8787/v1/screen?lat=39.9042&lon=116.4074&tz=Asia/Shanghai&hours=48&days=7&units=metric&aqiScale=cn&name=北京"
```

生产环境使用 `wrangler secret put CAIYUN_APP_KEY`、`CAIYUN_APP_SECRET` 和可选的 `CLIENT_KEY`，不要把凭据写入 `wrangler.toml` 或 `EXPO_PUBLIC_` 变量。

## 远程降雨与预警推送

BFF 同时承担推送订阅与扫描，客户端不持有任何推送密钥：

| 路由 | 作用 |
|---|---|
| `POST /v1/push/subscribe` | 登记 Expo Token、当前城市、时区与降雨/预警偏好 |
| `POST /v1/push/unsubscribe` | 删除订阅与事件状态 |
| `POST /v1/push/run` | 手动扫描一次，需 `Authorization: Bearer <PUSH_ADMIN_KEY>` |

- `wrangler.toml` 已配置 `*/5 * * * *` cron，`scheduled()` 调用 `runPushSweep()`。
- 订阅与状态以 `push:sub:<sha256(token)>`、`push:state:<sha256(token)>` 存入 KV，键名不含原始 Expo/UPA 令牌；订阅 180 天、状态 30 天，关闭两个偏好或回执确认令牌失效时清理。
- 配置 `PUSH_TOKEN_ENCRYPTION_KEY` 后，订阅值里的令牌以 AES-256-GCM 写成 `enc:v1:<iv>:<ciphertext>`。密钥可以是 32 字节标准 Base64，或任意字符串（服务端取其 SHA-256 作为 32 字节密钥）。解密失败或密文被篡改时丢弃该订阅，不回退明文。未配置该密钥时本地/测试仍可写入明文令牌；**生产开启真实推送前必须配置**。
- 订阅/退订在 `PUSH_AUTH_REQUIRED=1`，或已配置 `CLIENT_KEY` / `PUSH_SIGNING_SECRET` 时，要求请求头 `x-day24-client` 与密钥恒时匹配。本地与单测未配置这些项时保持开放，避免打断现有客户端。`CLIENT_KEY` 未配置时普通 `/v1/screen` 仍保持开放。
- 定时扫描按 KV `list` 游标完整翻页，不再在约 1 万条处截断。扫描前用 KV 租约锁避免同 colo 重叠执行；KV 是最终一致的，若以后需要全球严格单飞，再单独接入 Durable Object，当前不添加未开通的 DO 绑定。Expo / 统一推送 / 天气取数均带超时，单次失败记入摘要后继续。扫描结束返回 `scanned` / `sent` / `skipped` / `failed` / `deadLetterCount`，永久失效令牌计入死信并清理，日志不写原始令牌。
- 扫描复用 `getScreenBundle()` 的 0.01° 网格缓存与同轮请求合并；天气全部失败时保留订阅、不写状态、不发推测内容。
- 规则：按 `stepMinutes` 换算真实短时降水，降雨持续 5 分钟且在未来 15 分钟内提前提醒，雨停需连续 10 分钟干燥；15 分钟粒度文案带「约」；预警按 ID 去重、升级合并、过期忽略；每日最多 4 条、同类冷却 30 分钟、22:30–07:00 静默，仅红色预警绕过静默。
- Expo 发送支持最多 100 条批量、临时错误重试、票据回执查询及 `DeviceNotRegistered` / `MismatchSenderId` / `InvalidPushToken` 清理。

服务端 secrets：

```bash
npx wrangler secret put EXPO_PUSH_ACCESS_TOKEN   # 可选；Expo 开启 Enhanced Push Security 时配置
npx wrangler secret put PUSH_ADMIN_KEY           # 可选；允许手动触发 /v1/push/run
npx wrangler secret put PUSH_TOKEN_ENCRYPTION_KEY  # 生产开启真实推送前必须配置
npx wrangler secret put PUSH_SIGNING_SECRET        # 可选；订阅接口专用密钥
npx wrangler secret put UPA_APP_ID               # 统一推送联盟 / 个推
npx wrangler secret put UPA_APP_KEY
npx wrangler secret put UPA_MASTER_SECRET
```

`UPA_BASE_URL` 可选，缺省 `https://restapi.getui.com/v2/{appId}`。和风 JWT 凭据见 `wrangler.toml` 与 [`docs/18-weather-sources-fusion.md`](../../docs/18-weather-sources-fusion.md)。`EXPO_PUSH_URL`、`EXPO_PUSH_RECEIPTS_URL` 仅用于测试代理。完整载荷、降级、配置与验收步骤见 [`docs/22-push-notifications.md`](../../docs/22-push-notifications.md)。

## 已部署环境

生产地址为 `https://day24-bff.io2oul.workers.dev`。2026-12-28 已部署 `335ca35`，使用正式 KV 和 `screen:v14:multi-source:` 缓存。预报最长 14 日，按地点日期融合。实况风级使用融合后的风速和单位计算。降水固定为毫米，英制换算由客户端负责。定位时区走 `GET /v1/place/tz?lat&lon`。

### 自定义域名与大陆可达性（P0-2）

实测 `day24-bff.io2oul.workers.dev` 在中国大陆普通宽带/蜂窝直连下存在 SNI/TLS 重置（非 DNS 问题，绕过 DNS 指定 CF IP 直连同样被 reset），走代理 200；`/healthz` 才是健康检查路径。要彻底改善大陆直连：

1. 把一个已托管在 Cloudflare（NS 接入）的自有域名写入 `apps/bff/wrangler.toml` 的 `[[routes]]`（注释里有模板，含 `custom_domain = true` 与 `zone_name`），执行 `npx wrangler deploy`；保持 `workers_dev = true` 作为备用域。
2. 大陆 IDC/备案与线路可达性需自行合规评估：Cloudflare 未备案自有域在大陆的解析仍可能指向境外节点，需在大陆电信/移动/联通关代理实测 `/healthz`（验收目标：冷启首屏 5s 内 200）。若达不到，需国内备案域名 + 境内加速/网关方案。
3. App 侧已支持双地址故障转移：构建时设 `EXPO_PUBLIC_BFF_URL=https://api.<你的域名>`（首选）和 `EXPO_PUBLIC_BFF_FALLBACK_URL=https://day24-bff.io2oul.workers.dev`（备用），客户端自动去尾斜杠；网络错误、超时或 5xx 时自动尝试备用域（4xx 或用户主动取消不切换）。

2026-12-24 只读复核：健康检查 200；拉萨气压约 1016 hPa（海平面订正）；北京短时降水为和风 5 分钟粒度；纽约 9 条 NWS 预警时整包约 35 KB 原始 / 6.6 KB gzip，超过 6 KB 预算。Wave 1 在一屏响应里截断过长预警正文，全文改由 `GET /v1/alert` 按需读取。

`CLIENT_KEY` 目前仍是可选：未配置时普通 `/v1/screen` 保持开放，避免已安装且未内置密钥的 `v1.2.0` APK 被 401。匿名 `x-day24-refresh: 1` 按 IP + 0.01° 网格限流（每分钟 3 次），超额后忽略 bypass、改走缓存。完整强制 `CLIENT_KEY` 的上线顺序：先发布带 `EXPO_PUBLIC_CLIENT_KEY` 的安装包，再执行 `wrangler secret put CLIENT_KEY`，然后部署 Worker。在那之前不要单独打开生产 `CLIENT_KEY`。

`PUSH_ADMIN_KEY`、`EXPO_PUSH_ACCESS_TOKEN`、`UPA_*`、`PUSH_TOKEN_ENCRYPTION_KEY` 仍待配置；真实系统推送送达尚未验收。和风 JWT 已能在生产参与融合与 5 分钟短时降水。扫描翻页与互斥锁已部署。推送加密仍需配置密钥。

App 禁止明文 HTTP。生产默认连接 `https://day24-bff.io2oul.workers.dev`，也可用 `EXPO_PUBLIC_BFF_URL` 覆盖（支持 `EXPO_PUBLIC_BFF_FALLBACK_URL` 备用域）。局域网 HTTP 仅限临时测试构建，在仓库外的构建副本单独开启，不把该网络配置带回主工程。

城市搜索优先使用本地目录并统一简繁、大小写、空白与“市”后缀；支持常见拼音简称和英文别名，查询精确命中本地城市时直接返回，不再等待远端。未精确命中时查询 Open-Meteo Geocoding（GeoNames），常用中文城市名会映射为英文索引词；远端结果只保留城市类型 `PPL*`，地名与行政区统一输出简体中文，并按 25 km 半径合并同城重复记录，最终返回最多 10 条含稳定 ID、坐标和 IANA 时区的结果。远端失败时回退本地结果，未知城市返回空数组而不抛错。`/v1/place/search` 返回 `Cache-Control: public, max-age=300`。公共接口用于非商业预览，商业发布前需改用 Open-Meteo 商业地理编码端点并配置凭据。

2026-12-27 只读实测：佛山、纽约、深圳市、sg 四个查询均返回 HTTP 200，响应头 `Cache-Control: public, max-age=300`；生产健康检查路径为 `/healthz`。2026-12-28 部署后复测健康检查与佛山搜索均为 HTTP 200。

## 工程结构

```text
index.ts             路由、缓存、并发合并、错误出口
caiyun.ts            彩云签名、取数与上游类型
caiyun-bundle.ts     彩云整屏聚合
caiyun-mappers.ts    天气码、单位、预警与生活指数映射
met-norway.ts        MET Norway 全球预报适配
nws.ts               NOAA NWS 美国观测、预报与预警适配
weather-estimator.ts 加权中位数、MAD 离群剔除与稳健估计
weather-fusion.ts    多源对齐、融合、状态与降级
public-api.ts        公共源 UA、超时与 HTTP 缓存
source-catalog.ts    来源署名与可信度权重
catalog.ts           本地城市目录与搜索
qweather.ts          和风 JWT 取数与重试
mappers.ts           共享单位换算与备用源映射
push.ts              推送订阅、Expo 批量投递、回执与定时扫描
push-events.ts       降雨/预警事件研判、静默、冷却与每日预算
screen-cache.ts      屏幕缓存校验、5 分钟缓存与并发合并
```

`ScreenBundle.parse` 在 Worker 出口和客户端入口各执行一次。风向会归一化到 `0…359`，降水概率统一为 `0…1`，日降水的 `avg` 保留为平均降水强度，不作为累计降水量展示。

## 缓存与降级

- `screen:*` 缓存 300 秒，响应头 `x-cache: hit|miss|refresh|stale` 可用于检查命中。强制刷新受 IP+网格限流保护。
- 同一网格的并发请求由 `inflight` 合并，避免重复消耗上游配额。
- 彩云分钟级降水缺失时由 Open-Meteo `minutely_15` 兜底（最多 9 点、15 分钟步长），两条来源都缺失才标记 `minutelyAvailable=false`；覆盖信息通过 `insights.coverage` 传给 UI。
- 四个天气源独立降级，NWS 非覆盖地区不请求；全部失败才返回错误，客户端使用此前的真实快照兜底。
- 公共源按 `max-age`/`Expires` 缓存并支持 `If-Modified-Since`，避免重复消耗配额。

## 多源融合

- 三个及以上样本使用加权中位数与 MAD 剔除离群值，双源严重分歧保留高可信源。接受样本按可靠性权重平均。
- 风向用单位矢量平均，MET/NWS 补充官方预报与观测，CAMS 补充紫外线、美标空气与趋势。预警按 ID 合并，正文保持原样。
- 缺测字段保持缺测，不填 0；MET 确定性降水不参与概率平均，6 小时降水先换算小时强度。
- `insights.sources` 记录 used/fallback/unavailable、覆盖与失败原因，`insights.fusion` 记录样本数、剔除数、一致性和摄氏温差。

完整算法与许可边界见 [`docs/18-weather-sources-fusion.md`](../../docs/18-weather-sources-fusion.md)。Open-Meteo 免费接口仅用于非商业原型，商业使用需要相应许可，来源链接必须随数据展示。
