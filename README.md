# 廿四时 Day24

**天气预报，不必热闹。**

廿四时是一款克制、安静的天气 App。它用大数字、柔和光影和随天气变化的动效，回答今天、逐时、多日与日出日落这四个问题。

[![Version](https://img.shields.io/badge/version-1.2.0-B4791F)](CHANGELOG.md)
[![Release](https://img.shields.io/badge/release-v1.1.0-B4791F)](https://github.com/CiallorZ/Day24/releases/tag/v1.1.0)
[![CI](https://github.com/CiallorZ/Day24/actions/workflows/ci.yml/badge.svg)](https://github.com/CiallorZ/Day24/actions/workflows/ci.yml)
[![Expo SDK 58](https://img.shields.io/badge/Expo-SDK_58-1B1B1B)](https://expo.dev/)

[下载 Android 体验版 v1.1.0](https://github.com/CiallorZ/Day24/releases/tag/v1.1.0) · [1.2.0 更新记录](CHANGELOG.md) · [远程推送开发进展](docs/22-push-notifications.md) · [查看开发进度](docs/09-dev-plan.md) · [阅读设计规范](DESIGN.md)

产品规格 v2.0 已归档，当前实施对照见 [`docs/10-product-spec-v2.md`](docs/10-product-spec-v2.md)。

![廿四时产品界面](mockups/gallery-light.png)

## 1.2 版本

`1.2.0 (11)` 已完成版本升级、自检、APK 打包，并已发布 GitHub tag 与 Release。本版本重点是首屏减法、彩云主锚 + 和风辅锚融合、METAR 当前观测校正、缓存刷新策略与统一推送联盟服务端通道。

- **首屏与动效**。主温度回到 96pt / 单位 38pt；天气图形不再点击重播；没有带伞、添衣或显著温差等动作时不渲染关注卡；天气图形在全部画质档位保留粒子与雷光，离开前台、打开弹层或系统要求减少动态效果时暂停。
- **多源融合**。彩云作为主锚，和风配置 JWT 后作为辅锚并提供中国大陆 5 分钟短时降水；12 小时后 Open-Meteo 逐步获得与局地源相当的权重；35 km 内新鲜 METAR 只校正当前温度、露点和风；彩云本站气压订正到海平面后参与融合。`main` 缓存键为 `screen:v11`；Wave 2 分支升至 `screen:v12`，并加上过期先返回旧包再后台刷新。
- **刷新与缓存**。下拉刷新绕过 5 分钟整屏缓存，整屏缓存按语言隔离；未配置来源静默，今日温度区间与曲线一致，逐时缺测保留空点。
- **统一推送联盟**。服务端新增个推 REST v2 鉴权与 `/push/single/cid` 下发路径，客户端仅在已有设备 CID 时选用 UPA，否则继续使用 Expo；个推原生 SDK、厂商参数与真实送达尚未接入。
- **构建与验证**。`1.2.0` 发布时 `npm run ci` 为 176 项仓库测试；当前 Wave 2 分支为 219 项仓库测试、47 项移动端 Jest。1.2.0 arm64 Release 体验包已完成版本、签名、ABI 与生产 BFF 校验。

## 1.1 版本

`1.1.0 (10)` 已发布，重点是远程降雨与天气预警推送、当前天气现象口径统一与液态玻璃细节打磨。Android 体验包见 [v1.1.0 Release](https://github.com/CiallorZ/Day24/releases/tag/v1.1.0)。

- **远程降雨提醒**。BFF 每 5 分钟读取真实短时降水：优先彩云分钟级，当前套餐未返回时由 Open-Meteo `minutely_15` 提供 15 分钟粒度兜底（换算为 mm/h，文案用「约 N 分钟后」）；未来 15 分钟内持续至少 5 分钟降雨时提前提醒，连续 10 分钟干燥时提醒雨快停 / 已停，短暂阵雨和短暂放晴不误报。
- **官方预警推送**。按预警 ID 去重、等级升级合并、过期忽略；红色预警绕过 22:30–07:00 静默，其余预警与降雨遵守静默、每日最多 4 条、同类 30 分钟冷却。
- **设置与深链**。设置页新增「消息推送」中的降雨提醒与天气预警开关，仅主动开启时申请权限；点击通知可直达 `/hourly`、`/alert/[id]` 或 `/sun`，URL 经白名单校验。
- **隐私与容错**。服务端以 SHA-256 哈希作订阅键、坐标取整到约 1 公里；Expo 回执自动清理失效令牌，天气源失败保留订阅不推送推测内容，KV 读取故障不误删订阅。
- **验证与边界**。162 项仓库测试、38 项移动端 Jest、TypeScript、Debug/Release Manifest 合并、Android Hermes 导出与 Worker dry-run 通过；生产 Worker 已部署（`860ed427-dea7-49d4-aeb5-0562851e0f84`）并注册 5 分钟 cron，北京返回 15 分钟短时降水兜底，新加坡真实降雨与纽约 3 条 NWS 预警均通过线上 bundle 研判。真实系统推送送达尚待配置 EAS projectId、Android `google-services.json`、iOS APNs 凭据与 Worker `PUSH_ADMIN_KEY` / `EXPO_PUSH_ACCESS_TOKEN`，详见 [`docs/22-push-notifications.md`](docs/22-push-notifications.md)。

## 1.0 版本

v1.0.0（build 9）是一次面向正式体验的模块级整理：首页只保留一组气温数据和一个紫外线入口，逐时移除没有真实切换作用的分段控件，预报页去掉重复的空气与生活建议，并为整周给出可执行结论。首页 hero 只讲此刻，未来带伞、添衣统一交给关注卡；紫外线按日出前、白天、日落后分别使用今日最高或明日最高，缺测时明确回退。

全站提示文案同步重写为“先理解处境，再给出具体动作”的语气。设置页补齐日出提醒入口，城市页补回设置入口，预报每行显示天气现象，逐时风向盘改为未来 12 小时最强风，不再重复首页的当前风。

- **今日天气**。首屏保留完整天气视觉，向下自然滑动查看空气趋势、污染物、生活指数和天气细节。
- **16 种天气动效**。晴、晴夜、云、雾、雨、雪、雷阵雨、大风，以及带悬浮层的霾、带风切颗粒的沙尘和分级强降水拥有各自的动态场景。
- **48 小时与多日预报**。逐时温度曲线、降水概率、风向盘和实际返回天数的温度区间。
- **彩云真实数据**。实况、六种污染物、空气趋势、五项生活指数、天文、分钟级降水与预警结构统一聚合。
- **四源融合与官方预警**。彩云、Open-Meteo、MET Norway 全球交叉校验，美国覆盖地区增加 NOAA NWS 观测与预警，CAMS 补充紫外线、美标空气和趋势；离群样本自动剔除，缺测明确显示“暂缺”。
- **开屏即取天气**。开屏过渡期间预取已选城市，授权位置使用系统缓存与粗略坐标，弱网自动回到本地快照。
- **连续交互**。关注卡片只在有可执行动作时出现，底栏支持横滑，天气图形只作气氛、不可点击重播，iOS 26+ 使用原生 Liquid Glass。
- **日出日落**。日照时长、太阳路径、黄金时刻，以及可选的每日日出本地提醒。
- **浅色与深色**。共享同一套设计令牌，并适配系统外观。
- **减少动态效果**。尊重系统辅助功能设置，后台自动暂停天气动画。

![天气场景](mockups/device/weather/Day24-weather-gallery.png)

## 下载与体验

### Android 预览包

`1.2.0 (11)` 体验包 `Day24-v1.2.0-build11-production-arm64.apk`（30,569,632 字节 / 29.15 MiB，SHA-256 `6B8063935E46C19FF4951B7E2CB758251DA48C1A3AB2B03214E1B91BD49E0097`）已构建并完成校验：仅含 arm64-v8a，minSdk 24 / targetSdk 36，该次 Release 构建关闭了 R8 压缩，使用 debug 签名，默认连接生产 HTTPS BFF 且禁用明文流量。GitHub tag `v1.2.0` 与 Release 已发布。当前仓库 `gradle.properties` 已打开 `android.enableMinifyInReleaseBuilds=true`。

最近已发布版本为 [v1.1.0 Release](https://github.com/CiallorZ/Day24/releases/tag/v1.1.0)，可下载 `Day24-v1.1.0-build10-production-arm64.apk`（30,565,428 字节 / 29.15 MiB，SHA-256 `C13E0BD690E4B94FF0AC959E63FFDAE62B8B9C7AE44D931E5BB546AB566A2A8C`）。

该包适用于 arm64 Android 设备，默认连接生产 BFF `https://day24-bff.io2oul.workers.dev` 获取彩云、Open-Meteo、MET Norway、NOAA NWS 与 CAMS 的真实融合天气，断网时回退最近真实快照。它用于产品体验和开发验收，不是应用商店生产包。历史本地示例包见 [v0.2.2 Release](https://github.com/CiallorZ/Day24/releases/tag/v0.2.2)。

### 可交互原型

直接用浏览器打开 [`prototype/index.html`](prototype/index.html)。原型无外部依赖，内置彩云真实响应样本，支持长页面滑动、三个主标签、城市和空气弹层、亮暗外观与天气预览。

## 本地开发

### 环境

- Node.js 22.13 或更高版本
- pnpm 9
- Android Studio 或 Xcode 16+

Skia 与 Reanimated 需要 dev build，不能使用 Expo Go。

```bash
corepack enable
pnpm install --frozen-lockfile

cd apps/mobile
# 开发环境显式使用本地 mock 预览天气动效
EXPO_PUBLIC_PROVIDER=mock npx expo run:android
# 生产或真实数据构建请先配置下方 BFF 地址
npx expo run:android
# 或 npx expo run:ios
```

### 全量校验

```bash
npm run ci
cd apps/mobile
npx tsc -p tsconfig.json --noEmit
npm test -- --runInBand
```

当前基线包含 219 项仓库测试和 47 项移动端 Jest 测试，以及设计令牌、类型、设计约束和性能预算检查。

### 接入真实天气

App 默认设置 `EXPO_PUBLIC_PROVIDER=bff`，生产构建不能使用 mock。真实数据通过 Cloudflare Worker BFF 聚合彩云、和风（配置 JWT 时）、Open-Meteo、MET Norway、NOAA NWS 与 CAMS，凭据只保存在 Worker 环境。短时降水按彩云 1 分钟、和风中国大陆 5 分钟、Open-Meteo 15 分钟的顺序取第一条真实数据；空气与预警能力按实际上游覆盖展示，单源失败会标明来源状态，不会用硬编码天气补齐。

```bash
cp .env.example .env.local
# 配置 BFF 后设置以下客户端变量
EXPO_PUBLIC_PROVIDER=bff
EXPO_PUBLIC_BFF_URL=https://day24-bff.io2oul.workers.dev
```

完整配置见 [`apps/bff/README.md`](apps/bff/README.md)，来源覆盖、额度、字段和融合算法见 [`docs/18-weather-sources-fusion.md`](docs/18-weather-sources-fusion.md)，远程推送配置与验收步骤见 [`docs/22-push-notifications.md`](docs/22-push-notifications.md)。生产 BFF 必须使用 HTTPS，不要把私钥放入 `EXPO_PUBLIC_` 变量。本轮代码审查、隐私与 SDK 验证见 [`docs/11-code-review-v2.md`](docs/11-code-review-v2.md)。

## 工程质量

| 项目 | 当前结果 |
|---|---|
| Android 原生玻璃 | Android 13+ RenderNode / AGSL 局部材质已构建并在模拟器验证 |
| 天气动画 | 12 种既有天气完成复测；霾、沙尘、强降雨、强降雪最新采样约 60.04–60.07fps，480 条帧记录无 >20ms 完成耗时 |
| 今日长页面滚动 | 彩云真实数据版 8 次手势无超过 20ms 的帧完成耗时，最大 16.37ms |
| 标签切换 | 仍有转场慢帧，彩云版最大帧完成耗时 68.36ms，继续优化 |
| Android 生产走查 | x86_64 API 36 模拟器连接生产 BFF 通过 `production.yaml`，深色全屏通过 `release.yaml`；ARM 实体机待连接 |
| 响应体积 | 示例聚合响应 17.0 KB 原始 / 3.35 KB gzip；纽约 9 预警夹具压缩后 5.21 KB gzip，预算 6 KB |
| 真实上游 | 北京、香港、佛山、新加坡彩云响应通过共享契约，48 小时与当前套餐 3 日数据完整 |
| 远程推送 | 契约、BFF 订阅/退订/5 分钟 cron、按步长换算的降雨与预警状态机、设置页双开关、Android 通知渠道与深链完成；Open-Meteo 15 分钟短时降水兜底已上线；本分支增加和风 5 分钟降水与统一推送联盟服务端通道；真实系统送达待外部 EAS/FCM/APNs 与 UPA 凭据 |
| 自动化检查 | 219 项仓库测试、47 项移动端 Jest 测试及 CI 门禁通过；Debug/Release Manifest 合并、Android Hermes 导出与 Worker dry-run 通过 |

测量口径和限制见 [`docs/06-performance.md`](docs/06-performance.md)，原始摘要见 [`reports/perf/2026-12-22-2509FPN0BC-caiyun.json`](reports/perf/2026-12-22-2509FPN0BC-caiyun.json) 与 [`reports/perf/2026-12-22-2509FPN0BC-weather-v2.json`](reports/perf/2026-12-22-2509FPN0BC-weather-v2.json)。彩云版实测 PSS 487244KB，内存尚未达标。当前数据不替代 Hermes JS 采样，也不代表低端 Android 或 iOS 的表现。

## 工程结构

```text
apps/mobile/          Expo App、路由、组件、数据层及 Android 局部原生模块
apps/bff/             Cloudflare Worker 天气聚合层
packages/contract/    BFF 与 App 共享的 Zod 契约
packages/core/        太阳算法、曲线与天气粒子纯函数
design/               设计令牌唯一真源与生成脚本
prototype/            零依赖可交互原型
mockups/              产品效果图与运行截图
docs/                 架构、设计、数据、性能、进度与发布文档
scripts/              设计约束和性能门禁
```

## 发布状态与边界

- 生产 BFF 已部署至 `https://day24-bff.io2oul.workers.dev`，使用 KV 缓存和 Worker secrets。线上已运行多源融合、和风 5 分钟短时降水与海平面气压；推送路由与 5 分钟 cron 已生效。`CLIENT_KEY`、`PUSH_ADMIN_KEY` / `EXPO_PUSH_ACCESS_TOKEN` 与 EAS / FCM / APNs 仍待配置，真实推送送达尚未验收。
- 当前 `main` 为 `ac0b523`，已合并 PR #2 与 PR #3，版本 `1.2.0 (11)`，GitHub tag 与 Release 已发布。Wave 1 整改尚未合并或部署。
- `1.2.0 (11)` 与 `1.1.0 (10)` arm64 体验包均连接生产 HTTPS 域名，关闭明文流量与 localhost 测试例外。
- 已发布的 v1.1.0 与 v1.2.0 体验包在构建时关闭了 R8 压缩，仍使用 debug 签名；当前仓库 Gradle 已打开 release minify。正式应用商店签名尚未配置。
- iOS 工程代码已具备，但尚未进行真机构建与验收。
- 像素级视觉回归、Maestro、Hermes JS 采样和更多设备覆盖仍在任务队列中。
- 1.1.0 远程推送代码、单测与 Worker 部署已完成，线上真实 bundle 已验证降雨与预警研判；1.2.0 在代码层新增统一推送联盟服务端通道，但生产 Worker 尚未部署该部分。真实送达、点击深链与系统渠道展示仍需配置 EAS projectId、Android `google-services.json`、iOS APNs 凭据与 Worker 推送 secrets 后验收。代码审查记录见 [`docs/23-v1.1.0-code-review.md`](docs/23-v1.1.0-code-review.md)。
- 生产发布仍需配置正式签名、商店素材、Sentry / EAS Update 等账号能力。

版本记录见 [`CHANGELOG.md`](CHANGELOG.md)，后续计划见 [`docs/07-roadmap.md`](docs/07-roadmap.md)。贡献或继续开发前，请先阅读 [`AGENTS.md`](AGENTS.md)。
