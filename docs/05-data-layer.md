# 05 · 数据层：彩云天气 + BFF

> 当前实现以**彩云天气 v2.6 综合天气接口**为主源，Open-Meteo、MET Norway、NOAA NWS 与 CAMS 参与真实融合和降级，客户端仍只请求一次 BFF。短时降水优先彩云分钟级；当前套餐未返回时由 Open-Meteo `minutely_15` 提供 15 分钟粒度兜底，两条来源都缺测才标记未覆盖，不用模拟数据补齐。预警按套餐和地区返回决定。完整多源说明见 [`18-weather-sources-fusion.md`](18-weather-sources-fusion.md)。和风天气 v1 保留为备用源，以下原有设计说明用于理解备用源与契约演进。
> ⚠️ 本章很多团队会踩的坑：**网上 90% 的教程还在教 v7 接口，而 v7 正在停服。** 新项目必须直接上 v1。

---

## 1. 为什么不是 v7

| 事实 | 日期 | 影响 |
|---|---|---|
| 空气质量 Web API v7（`/v7/air/now`、`/v7/air/5d`）关停 | **2026-06-01** | 已不可用 |
| 天气预警 Web API v7 关停 | 2026-10-01 | 已不可用 |
| 天气预报 Web API v7（`/v7/weather/now`、`/{days}`、`/{hours}`）停服 | **2027-08-01** | 现在写就是给未来埋雷 |
| 公共域名（`api.qweather.com` 等）逐步停用 | 2026 起 | 每个账号一个**独立 API Host** |
| API KEY 每日请求量逐步限制；新版 SDK 仅支持 JWT | 2027-02-01 起 | 认证必须走 **JWT（ES256）** |

来源：[v7 天气预报停服公告](https://blog.qweather.com/announce/weather-forecast-webapi-v7-discontinue)、[全新天气 API v1 发布](https://blog.qweather.com/post/new-weather-api-v1/)、[官方文档](https://dev.qweather.com/docs/api/)。

**v1 带来的产品红利**：1 公里物理分辨率、未来 **240 小时**逐小时、未来 **30 天**逐日 —— 意味着「七日」不需要降级、逐时可以做到 48h 而不额外付费复杂度。

---

## 2. 用到的接口（已核对官方文档）

| 用途 | 方法 | 路径 | 关键参数 |
|---|---|---|---|
| 实况 | GET | `/weather/v1/current/{latitude}/{longitude}` | `localTime=true`、`lang=zh` |
| 逐小时 | GET | `/weather/v1/hourly/{latitude}/{longitude}` | `hours=1..240`（默认 24） |
| 逐日 | GET | `/weather/v1/daily/{latitude}/{longitude}` | `days=1..30` |
| 空气质量 | GET | `/airquality/v1/current/{latitude}/{longitude}` | `lang=zh` |
| 预警 | GET | `/warning/v1/current/{latitude}/{longitude}` | 以控制台 API Explorer 为准（M0 核对任务 T-0.6） |
| 分钟级降水（可选） | GET | `/minutely/v1/5m/{latitude}/{longitude}` | 权限依套餐 |
| 城市搜索 | GET | `/geo/v2/city/lookup` | `location=` 关键词或坐标 |

**认证**：`Authorization: Bearer <JWT>`（ES256，`sub` 为项目 ID，有效期建议 15 分钟，BFF 内缓存复用）。
**域名**：`https://<你的专属 API Host>`（不要使用旧的公共域名）。

### 实况响应字段（节选，实测结构）
```json
{
  "validTime": "2024-05-31T03:15Z",
  "condition": { "text": "少云", "code": "102" },
  "temperature": { "value": 31.71, "unit": "°C" },
  "feelsLike":   { "value": 33.64, "unit": "°C" },
  "humidity": 0.69,
  "wind": { "direction": { "degree": 226, "compass": "sw" },
            "speed": { "value": 4.74, "unit": "m/s" }, "scale": 3 },
  "windGust": { "value": 7.07, "unit": "m/s" },
  "precipitation": { "amount": {"value":0,"unit":"mm"},
                     "intensity": {"value":0,"unit":"mm/h"}, "type": "none" },
  "pressure": { "value": 1001.5, "unit": "hPa" },
  "visibility": { "value": 29020, "unit": "m" },
  "dewPoint": { "value": 25.36, "unit": "°C" },
  "cloudCover": 0.05,
  "uvIndex": 3
}
```
注意三个「单位陷阱」：**湿度是 0–1 小数**（UI 要 ×100）、**能见度是米**（UI 要 km）、**风速是 m/s**（要按单位设置换算）；逐小时的 `precipitation.probability` 也是 0–1。

---

## 3. BFF：为什么必须有，以及它长什么样

三个理由，任一条都足以独立成立：

1. **密钥安全**：JWT 私钥不能进客户端。
2. **请求聚合**：一屏需要 5 个接口 → 1 个请求。弱网首屏从 5×RTT 降到 1×RTT（东南亚 4G 上这是 1.8s 对 400ms 的差距）。
3. **边缘缓存与限流**：按 `(lat,lon)` 网格聚合缓存，免费额度扛得住日活几万。

```ts
// packages/contract/src/screen.ts —— 客户端与 BFF 的唯一契约（zod）
export const ScreenQuery = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  tz: z.string(),                       // 例如 Asia/Singapore
  hours: z.number().int().min(1).max(48).default(24),
  days: z.number().int().min(1).max(10).default(7),
  units: z.enum(['metric', 'imperial']).default('metric'),
  aqiScale: z.enum(['cn', 'us']).default('cn'),
});

export const ScreenBundle = z.object({
  place: z.object({ name: z.string(), tz: z.string() }),
  current: CurrentWeather,              // 已换算成请求单位
  hours: z.array(HourPoint),
  days: z.array(DayPoint),
  air: AirQuality.nullable(),
  alerts: z.array(Alert),
  sun: SunTimes,                        // 服务器算好，客户端也有一份本地算法可验算
  updatedAt: z.string(),
  attribution: z.object({ text: z.string(), url: z.string() }),
});
```

```ts
// apps/bff/src/index.ts（Cloudflare Worker 骨架）
export default {
  async fetch(req: Request, env: Env) {
    const q = ScreenQuery.parse(Object.fromEntries(new URL(req.url).searchParams));
    const key = gridKey(q);                                  // 0.01° 网格
    const cached = await env.KV.get(key, 'json');
    if (cached) return json(cached, { 'x-cache': 'hit' });

    const token = await getJwt(env);                         // 15 min 复用
    const [cur, hourly, daily, air, alerts] = await Promise.all([
      qw(`/weather/v1/current/${q.lat}/${q.lon}?localTime=true&lang=zh`, token),
      qw(`/weather/v1/hourly/${q.lat}/${q.lon}?hours=${q.hours}&localTime=true&lang=zh`, token),
      qw(`/weather/v1/daily/${q.lat}/${q.lon}?days=${q.days}&lang=zh`, token),
      qw(`/airquality/v1/current/${q.lat}/${q.lon}?lang=zh`, token).catch(() => null),
      qw(`/warning/v1/current/${q.lat}/${q.lon}?lang=zh`, token).catch(() => []),
    ]);

    const body = ScreenBundle.parse(bundle(cur, hourly, daily, air, alerts, q));
    await env.KV.put(key, JSON.stringify(body), { expirationTtl: ttlFor('current') });
    return json(body, { 'x-cache': 'miss', 'cache-control': 'public, max-age=300' });
  },
};
```

**失败语义**：air / alerts 用 `catch(() => null)` 独立降级——不能因为空气质量挂了就整屏失败。上游 5xx 重试 2 次（指数退避 200ms / 600ms），仍失败返回 `502`，客户端用快照兜底。

---

## 4. 缓存与刷新节奏

| 数据 | 上游更新频率（官方说明） | BFF 缓存 | 客户端 staleTime |
|---|---|---|---|
| 实况 | 分钟级滚动（10–40 分钟） | 5 min | 5 min |
| 逐小时 | 近时效 5–15 min，其余约 1 h | 15 min | 15 min |
| 逐日 | 每日 2–4 次 | 60 min | 60 min |
| 空气质量 | 约 1 h | 30 min | 30 min |
| 预警 | 5 min 级 | 2 min | 2 min（前台每 60s 轮询一次） |
| 分钟级降水（若启用） | 约 5 min 滚动 | 2 min | 2 min |

**刷新触发器**
1. 冷启动；2. 进入前台且距上次刷新 > staleTime；3. 下拉刷新（强制 `invalidate`）；4. 切城市（若已有缓存则立即展示 + 后台刷新）；5. 预警：前台 60s 轻量轮询（只请求 `/warning`）。

**省流量**：`Cache-Control` + `ETag`；BFF 对同一网格的并发请求做 single-flight 合并。

---

## 5. 上游 → 领域模型的映射（唯一做转换的地方）

```ts
// data/mappers/current.ts
const COMPASS_ZH: Record<string, string> = { n:'北', ne:'东北', e:'东', se:'东南',
  s:'南', sw:'西南', w:'西', nw:'西北', /* 16 方位略 */ };

export function toCurrent(dto: CurrentDto, units: Units): CurrentWeather {
  return {
    observedAt: dto.validTime,
    condition: toWeatherCode(dto.condition.code),      // '102' → 'partlyCloudy'
    temperature: convertTemp(dto.temperature.value, units),
    feelsLike: convertTemp(dto.feelsLike.value, units),
    humidity: dto.humidity,                            // 0..1，UI 层 ×100
    wind: {
      speedKmh: msToKmh(dto.wind.speed.value),
      scale: dto.wind.scale,
      direction: dto.wind.direction.degree,
      compass: COMPASS_ZH[dto.wind.direction.compass] ?? '—',
    },
    pressure: dto.pressure.value,
    visibilityKm: dto.visibility.value / 1000,
    uvIndex: dto.uvIndex,
    dewPoint: convertTemp(dto.dewPoint.value, units),
  };
}
```

**天气码映射**是设计系统的一部分：上游 `code` → 我们的 `WeatherCode`（12 个）→ 线稿图标。**不直接使用上游图标**（风格会立刻跑偏）。映射表落在 `lib/weatherCode.ts`，含 100+ 码，M2 完成并单测覆盖每个码都有图标。

| WeatherCode | 中文 | 图标 | 用于 |
|---|---|---|---|
| `clear` | 晴 | sun | 日间 |
| `clearNight` | 晴 | moon | 夜间（19:04 后自动） |
| `partlyCloudy` | 少云 | cloud-sun | — |
| `cloudy` | 多云/阴 | cloud | — |
| `rain` | 小/中雨 | rain | — |
| `thunder` | 雷阵雨 | thunder | — |
| `snow` / `sleet` / `fog` / `haze` / `wind` / `dust` / `unknown` | … | … | — |

---

## 6. 天文数据：本地算，不请求

日出/日落/正午/黄金时刻/蓝调时刻/太阳高度角**全部本地计算**（NOAA 太阳位置算法，约 1.5 KB 代码）：

```ts
// lib/sun.ts
export function sunTimes(date: Date, lat: number, lon: number, tz: string): SunTimes {
  // 返回 { sunrise, solarNoon, sunset, goldenHourStart, blueHourStart,
  //        dayLength, altitudeAt(now), azimuthAt(now) }
}
```
- 精度：±60 秒（远超产品需要）；极端纬度（|lat| > 66.5°）返回极昼/极夜标记，UI 用「今天没有日落」文案。
- 好处：**离线可用**、**0 请求**、时区/夏令时由 `tz` 决定（不用设备时区画天气）。
- 单测：对 2026 年 12 个城市 × 12 个节气与权威值比对，误差阈值 120s。

---

## 7. 隐私与合规

| 项 | 做法 |
|---|---|
| 定位 | 仅前台、`whenInUse`；坐标**取整到 0.01°** 再请求（约 1 km，精度够用且降低可识别性） |
| 存储 | 坐标只存本地（SQLite），不上报服务端日志明文；BFF 日志记录网格 key，不记录精确坐标 |
| 归因 | 和风要求「数据归因信息或声明必须与当前数据共同显示」→ 今日屏底部 13pt 灰字「数据 和风天气」+ 关于页链接；分享卡片上同样带 |
| 权限文案 | 定位、通知各有独立说明页（首次申请前一句话解释） |
| 追踪 | 不接广告 SDK；Sentry 关闭 PII（`sendDefaultPii: false`），IP 由 Worker 侧丢弃 |
| 账号 | 无账号体系，无云端同步（v1 范围）；数据删除 = 卸载 |

---

## 8. 数据层 DoD

1. 手机开飞行模式冷启动：三屏均可显示上次数据 + 「离线」标记；
2. 抓包确认：一次前台可见的刷新只打 **1 个**自有域名请求（预警轮询另算）；
3. 上游任一子接口 5xx 时，其余数据照常展示（用故障注入测）；
4. 密钥扫描通过：`eas build` 产物中不存在 `Bearer`、私钥、`api.qweather` 字样；
5. 归因文案在今日屏与分享图上都可见。
# 多源融合补充（2026-12-22）

彩云继续承担本地实况、预警和国标空气数据，Open-Meteo 提供多模型补充与独立兜底，CAMS 提供紫外线和美标空气能力。融合阈值、矢量风向、来源署名、许可与降级顺序见 [`11-code-review-v2.md`](11-code-review-v2.md)。
