# apps/bff · Day24 聚合层（Cloudflare Worker）

客户端只发**一个**请求：`GET /v1/screen?lat&lon&tz&hours&days&units&aqiScale&name`。
BFF 在边缘把这五路数据合成一个 `ScreenBundle`，顺手做单位换算与天气码翻译，并按 0.01° 网格缓存。

## 为什么需要它（而不是 App 直连和风）

| 问题 | 直连 | 经 BFF |
|---|---|---|
| 私钥 | 必须塞进 App 包体，反编译即泄露 | 只在 Worker secret 里 |
| 体积 | 5 个上游响应 ≈ 60–120 KB | 合成后 2.0 KB gzip |
| 请求数 | 5 次（弱网下最慢的那次决定体验） | 1 次 |
| 配额 | 每个用户各打一次 | 同格子的人共享一次（边缘缓存 + single-flight） |
| 换源 | 改 App，等审核 | 改 Worker，立刻生效 |

## 分层（改哪一层只看一件事）

```
index.ts     路由 / CORS / 客户端 key / ApiError 出口 / waitUntil 写缓存
bundle.ts   ← 编排（并发取数、部分失败降级、KV 缓存 TTL）  TODO: 目前逻辑内联在 index.ts
mappers.ts   唯一做单位换算与天气码翻译的地方
qweather.ts  取数：JWT 签名、401 重签、5xx/429 退避
jwt.ts       Ed25519/ES256 签名，进程内缓存 15 分钟
types.ts     最小 Env / KVNamespace 声明（不引 @cloudflare/workers-types）
```

## 本地跑

```bash
cp ../../.env.example .env      # 填 PROJECT_ID / KEY_ID / PRIVATE_KEY_PEM
npx wrangler dev                # http://0.0.0.0:8787
curl localhost:8787/healthz
curl "localhost:8787/v1/screen?lat=1.3521&lon=103.8198&tz=Asia/Singapore&name=Singapore"
```

密钥只走 `wrangler secret put`，不要写进 `wrangler.toml`：

```bash
npx wrangler secret put QWEATHER_PROJECT_ID
npx wrangler secret put QWEATHER_KEY_ID
npx wrangler secret put QWEATHER_PRIVATE_KEY_PEM
npx wrangler secret put CLIENT_KEY      # 可选：挡扫描器的轻量 header 校验
```

## 缓存策略

- `screen:*` TTL 300s。实况决定整屏新鲜度，逐时/逐日更不敏感，没必要分开。
- 响应头 `x-cache: hit|miss` 便于观测命中率；`cache-control: public, max-age=60` 让 CDN 再兜一层。
- 同一网格的并发请求用进程内 `inflight` Map 合并（弱网批量刷新时省配额）。

## 待办（M1）

- [ ] 把 `buildBundle` 从 `index.ts` 挪到 `bundle.ts`，单独测「逐时挂了仍返回实况」的降级路径
- [ ] 预警 / 空气质量端点字段以控制台 API Explorer 为准核对（docs/07 T-0.6）
- [ ] 每组请求的配额计数写回 KV，做日限额告警
