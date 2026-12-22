# apps/bff · Day24 聚合层（Cloudflare Worker）

客户端只请求一次 `GET /v1/screen?lat&lon&tz&hours&days&units&aqiScale&name`。Worker 持有天气源凭据，聚合数据、换算单位、校验共享契约，并按 0.01° 网格缓存五分钟。

## 当前数据源

主源为彩云天气 v2.6 综合天气接口，Open-Meteo 提供多模型补充与独立兜底，CAMS 补充紫外线和美标空气能力。和风天气 v1 代码保留为备用源。

| 数据 | 当前映射 |
|---|---|
| 实况 | 温度、体感、湿度、气压、能见度、云量、风、降水强度 |
| 预报 | 48 小时逐时与套餐允许的逐日数据，当前账号实测返回 3 日 |
| 空气 | 国标/美标 AQI、48 小时趋势、PM2.5、PM10、O₃、NO₂、SO₂、CO |
| 生活指数 | 紫外线、舒适度、穿衣、洗车、感冒风险 |
| 天文 | 日出、日落，并结合本地算法计算正午、黄金时刻和日照长度 |
| 增强能力 | 分钟级降水与预警按套餐实际返回映射，未返回时明确标注覆盖状态 |

城市搜索使用本地城市目录，避免额外消耗天气 API 配额。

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

App 禁止明文 HTTP。真机和模拟器应连接 `EXPO_PUBLIC_BFF_URL=https://<Worker 域名>`。局域网 HTTP 仅限临时测试构建，在仓库外的构建副本单独开启，不把该网络配置带回主工程。

城市搜索使用本地目录优先，随后查询 Open-Meteo Geocoding（GeoNames），远端失败时回退本地目录。返回结果包含稳定 ID、坐标和 IANA 时区。公共接口用于非商业预览，商业发布前需改用 Open-Meteo 商业地理编码端点并配置凭据。

## 工程结构

```text
index.ts             路由、缓存、并发合并、错误出口
caiyun.ts            彩云签名、取数与上游类型
caiyun-bundle.ts     彩云整屏聚合
caiyun-mappers.ts    天气码、单位、预警与生活指数映射
catalog.ts           本地城市目录与搜索
qweather.ts          备用源取数与重试
mappers.ts           备用源单位换算
```

`ScreenBundle.parse` 在 Worker 出口和客户端入口各执行一次。风向会归一化到 `0…359`，降水概率统一为 `0…1`，日降水的 `avg` 保留为平均降水强度，不作为累计降水量展示。

## 缓存与降级

- `screen:*` 缓存 300 秒，响应头 `x-cache: hit|miss` 可用于检查命中。
- 同一网格的并发请求由 `inflight` 合并，避免重复消耗上游配额。
- 彩云分钟级降水或预警缺失不会阻塞整屏，覆盖信息通过 `insights.coverage` 传给 UI。
- 备用和风源的实况失败会返回上游错误，空气和预警可独立降级，客户端使用本地快照兜底。

## 多源融合

- 两源温差 ≤3°C 时才加权，温度与体感按彩云 75%、Open-Meteo 25%，其他实况按 80%/20%。温差过大保留彩云并标记 `review`。
- 风向用单位矢量平均，Open-Meteo 补充露点、阵风与逐日，CAMS 补充紫外线和美标空气数据。
- Open-Meteo 失败返回彩云单源，彩云失败使用 Open-Meteo 独立兜底，两者均失败由客户端快照接续。
- `insights.sources` 记录来源，`insights.fusion` 记录置信状态与摄氏度源温差，旧客户端可忽略这些可选字段。

完整算法与许可边界见 [`docs/11-code-review-v2.md`](../../docs/11-code-review-v2.md)。Open-Meteo 免费接口仅用于非商业原型，商业使用需要相应许可，来源链接必须随数据展示。
