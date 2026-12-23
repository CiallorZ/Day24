# 廿四时 Day24

**天气预报，不必热闹。**

廿四时是一款克制、安静的天气 App。它用大数字、柔和光影和随天气变化的动效，回答今天、逐时、多日与日出日落这四个问题。

[![Version](https://img.shields.io/badge/version-1.0.0-B4791F)](https://github.com/CiallorZ/Day24/releases/tag/v1.0.0)
[![CI](https://github.com/CiallorZ/Day24/actions/workflows/ci.yml/badge.svg)](https://github.com/CiallorZ/Day24/actions/workflows/ci.yml)
[![Expo SDK 58](https://img.shields.io/badge/Expo-SDK_58-1B1B1B)](https://expo.dev/)

[下载 Android 正式体验版](https://github.com/CiallorZ/Day24/releases/tag/v1.0.0) · [查看开发进度](docs/09-dev-plan.md) · [阅读设计规范](DESIGN.md)

产品规格 v2.0 已归档，当前实施对照见 [`docs/10-product-spec-v2.md`](docs/10-product-spec-v2.md)。

![廿四时产品界面](mockups/gallery-light.png)

## 1.0 版本

v1.0.0（build 9）是一次面向正式体验的模块级整理：首页只保留一组气温数据和一个紫外线入口，逐时移除没有真实切换作用的分段控件，预报页去掉重复的空气与生活建议，并为整周给出可执行结论。首页 hero 只讲此刻，未来带伞、添衣统一交给关注卡；紫外线按日出前、白天、日落后分别使用今日最高或明日最高，缺测时明确回退。

全站提示文案同步重写为“先理解处境，再给出具体动作”的语气。设置页补齐日出提醒入口，城市页补回设置入口，预报每行显示天气现象，逐时风向盘改为未来 12 小时最强风，不再重复首页的当前风。

- **今日天气**。首屏保留完整天气视觉，向下自然滑动查看空气趋势、污染物、生活指数和天气细节。
- **16 种天气动效**。晴、晴夜、云、雾、雨、雪、雷阵雨、大风，以及带悬浮层的霾、带风切颗粒的沙尘和分级强降水拥有各自的动态场景。
- **48 小时与多日预报**。逐时温度曲线、降水概率、风向盘和实际返回天数的温度区间。
- **彩云真实数据**。实况、六种污染物、空气趋势、五项生活指数、天文、分钟级降水与预警结构统一聚合。
- **四源融合与官方预警**。彩云、Open-Meteo、MET Norway 全球交叉校验，美国覆盖地区增加 NOAA NWS 观测与预警，CAMS 补充紫外线、美标空气和趋势；离群样本自动剔除，缺测明确显示“暂缺”。
- **开屏即取天气**。开屏过渡期间预取已选城市，授权位置使用系统缓存与粗略坐标，弱网自动回到本地快照。
- **连续交互**。关注卡片按时间与天气语境轮换，底栏支持横滑，天气图形可点击重播，iOS 26+ 使用原生 Liquid Glass。
- **日出日落**。日照时长、太阳路径、黄金时刻，以及可选的每日日出本地提醒。
- **浅色与深色**。共享同一套设计令牌，并适配系统外观。
- **减少动态效果**。尊重系统辅助功能设置，后台自动暂停天气动画。

![天气场景](mockups/device/weather/Day24-weather-gallery.png)

## 下载与体验

### Android 预览包

在 [v1.0.0 Release](https://github.com/CiallorZ/Day24/releases/tag/v1.0.0) 下载 `Day24-v1.0.0-build9-production-arm64.apk`。这是 Release 构建（Hermes 字节码，关闭 R8 压缩以与已走查候选包保持一致），仅含 arm64-v8a，使用 debug 签名，适合真机体验与产品走查。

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
cd apps/mobile && npx tsc -p tsconfig.json --noEmit
```

当前基线包含 114 项仓库测试和 10 项移动端 Jest 测试，以及设计令牌、类型、设计约束和性能预算检查。

### 接入真实天气

App 默认设置 `EXPO_PUBLIC_PROVIDER=bff`，生产构建不能使用 mock。真实数据通过 Cloudflare Worker BFF 聚合彩云、Open-Meteo、MET Norway、NOAA NWS 与 CAMS，凭据只保存在 Worker 环境。分钟级降水、空气与预警能力按实际上游覆盖展示，单源失败会标明来源状态，不会用硬编码天气补齐。

```bash
cp .env.example .env.local
# 配置 BFF 后设置以下客户端变量
EXPO_PUBLIC_PROVIDER=bff
EXPO_PUBLIC_BFF_URL=https://day24-bff.io2oul.workers.dev
```

完整配置见 [`apps/bff/README.md`](apps/bff/README.md)，来源覆盖、额度、字段和融合算法见 [`docs/18-weather-sources-fusion.md`](docs/18-weather-sources-fusion.md)。生产 BFF 必须使用 HTTPS，不要把私钥放入 `EXPO_PUBLIC_` 变量。本轮代码审查、隐私与 SDK 验证见 [`docs/11-code-review-v2.md`](docs/11-code-review-v2.md)。

## 工程质量

| 项目 | 当前结果 |
|---|---|
| Android 原生玻璃 | Android 13+ RenderNode / AGSL 局部材质已构建并在模拟器验证 |
| 天气动画 | 12 种既有天气完成复测；霾、沙尘、强降雨、强降雪最新采样约 60.04–60.07fps，480 条帧记录无 >20ms 完成耗时 |
| 今日长页面滚动 | 彩云真实数据版 8 次手势无超过 20ms 的帧完成耗时，最大 16.37ms |
| 标签切换 | 仍有转场慢帧，彩云版最大帧完成耗时 68.36ms，继续优化 |
| Android 生产走查 | x86_64 API 36 模拟器连接生产 BFF 通过 `production.yaml`，深色全屏通过 `release.yaml`；ARM 实体机待连接 |
| 响应体积 | 示例聚合响应约 2.83 KB gzip，预算 6 KB |
| 真实上游 | 北京、香港、佛山、新加坡彩云响应通过共享契约，48 小时与当前套餐 3 日数据完整 |
| 自动化检查 | 114 项仓库测试、10 项移动端 Jest 测试及 CI 门禁通过 |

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

- 生产 BFF 已部署至 `https://day24-bff.io2oul.workers.dev`，使用 KV 缓存和 Worker secrets。`1.0.0 (9)` arm64 发布包连接生产 HTTPS 域名，关闭明文流量与 localhost 测试例外。
- v1.0.0 为 Release 构建（关闭 R8 压缩，保留 Hermes 字节码），但仍使用 debug 签名；正式应用商店签名尚未配置。
- iOS 工程代码已具备，但尚未进行真机构建与验收。
- 像素级视觉回归、Maestro、Hermes JS 采样和更多设备覆盖仍在任务队列中。
- 生产发布仍需配置正式签名、商店素材、远程降雨与预警推送、Sentry / EAS Update 等账号能力。

版本记录见 [`CHANGELOG.md`](CHANGELOG.md)，后续计划见 [`docs/07-roadmap.md`](docs/07-roadmap.md)。贡献或继续开发前，请先阅读 [`AGENTS.md`](AGENTS.md)。
