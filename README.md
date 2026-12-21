# 廿四时 Day24

**天气预报，不必热闹。**

廿四时是一款克制、安静的天气 App。它用大数字、柔和光影和随天气变化的动效，回答今天、逐时、七日与日出日落这四个问题。

[![Version](https://img.shields.io/badge/version-0.1.0-B4791F)](https://github.com/CiallorZ/Day24/releases/tag/v0.1.0)
[![CI](https://github.com/CiallorZ/Day24/actions/workflows/ci.yml/badge.svg)](https://github.com/CiallorZ/Day24/actions/workflows/ci.yml)
[![Expo SDK 58](https://img.shields.io/badge/Expo-SDK_58-1B1B1B)](https://expo.dev/)

[下载 Android 预览版](https://github.com/CiallorZ/Day24/releases/tag/v0.1.0) · [查看开发进度](docs/09-dev-plan.md) · [阅读设计规范](DESIGN.md)

![廿四时产品界面](mockups/gallery-light.png)

## 0.1 版本

当前版本已经完成 Android 实体机安装和天气动效实测，默认使用本地示例数据，无需 API 密钥即可体验完整界面。

- **今日天气**。当前温度、体感、湿度、风、降水提示和空气质量集中在一屏。
- **12 种天气动效**。晴、晴夜、云、雾、雨、雪、雷阵雨和大风拥有各自的动态场景。
- **逐时与七日**。24 小时温度曲线、降水概率、风向盘和七日温度区间。
- **日出日落**。日照时长、太阳路径和黄金时刻。
- **浅色与深色**。共享同一套设计令牌，并适配系统外观。
- **减少动态效果**。尊重系统辅助功能设置，后台自动暂停天气动画。

![12 种天气场景](mockups/device/weather/Day24-weather-gallery.png)

## 下载与体验

### Android 预览包

在 [v0.1.0 Release](https://github.com/CiallorZ/Day24/releases/tag/v0.1.0) 下载 `Day24-v0.1.0-android-preview.apk`。

预览包适用于 arm64 Android 设备，使用本地示例数据与调试签名。它用于产品体验和开发验收，不是应用商店生产包。进入「今日 → 天气提醒 → 天气动效预览」可以切换 12 种天气。

### 可交互原型

直接用浏览器打开 [`prototype/index.html`](prototype/index.html)。原型无外部依赖，支持三个主标签、城市和空气弹层、亮暗外观与天气预览。

## 本地开发

### 环境

- Node.js 22.13 或更高版本
- pnpm 9
- Android Studio 或 Xcode 16+

Skia 与 Reanimated 需要 dev build，不能使用 Expo Go。

```bash
corepack enable
pnpm install --frozen-lockfile

# 默认使用本地 mock 数据
cd apps/mobile
npx expo run:android
# 或 npx expo run:ios
```

### 全量校验

```bash
npm run ci
cd apps/mobile && npx tsc -p tsconfig.json --noEmit
```

当前基线包含 43 项单元测试，以及设计令牌、类型、设计约束和性能预算检查。

### 接入真实天气

App 默认设置 `EXPO_PUBLIC_PROVIDER=mock`。真实数据通过 Cloudflare Worker BFF 聚合和风天气 v1 接口，私钥只保存在 Worker 环境。

```bash
cp .env.example .env.local
# 配置 BFF 后设置以下客户端变量
EXPO_PUBLIC_PROVIDER=bff
EXPO_PUBLIC_BFF_URL=http://<内网IP>:8787
```

完整配置见 [`apps/bff/README.md`](apps/bff/README.md) 和 [`docs/05-data-layer.md`](docs/05-data-layer.md)。不要把私钥放入 `EXPO_PUBLIC_` 变量。

## 工程质量

| 项目 | 当前结果 |
|---|---|
| Android 实体机 | 已在 `2509FPN0BC`、Android 17 安装运行 |
| 天气动画 | 晴、雨、雪、雷阵雨各采样 15 秒，约 60fps，无持续掉帧 |
| 逐时滚动 | 8 次手势无超过 20ms 的帧间隔 |
| 标签切换 | 有少量转场慢帧，最大帧间隔 66.56ms，仍在优化 |
| 响应体积 | 示例聚合响应约 2.65 KB gzip，预算 6 KB |
| 自动化检查 | 43 项测试及 CI 门禁通过 |

测量口径和限制见 [`docs/06-performance.md`](docs/06-performance.md)，原始摘要见 [`reports/perf/2026-12-21-2509FPN0BC.json`](reports/perf/2026-12-21-2509FPN0BC.json)。当前数据不替代 Hermes JS 采样，也不代表低端 Android 或 iOS 的表现。

## 工程结构

```text
apps/mobile/          Expo App、路由、组件与数据层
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

- Android 预览版可安装体验，真实上游联调与生产签名尚未完成。
- iOS 工程代码已具备，但尚未进行真机构建与验收。
- 像素级视觉回归、Maestro、Hermes JS 采样和更多设备覆盖仍在任务队列中。
- 生产发布需要配置通知、隐私清单、商店素材与正式签名。

版本记录见 [`CHANGELOG.md`](CHANGELOG.md)，后续计划见 [`docs/07-roadmap.md`](docs/07-roadmap.md)。贡献或继续开发前，请先阅读 [`AGENTS.md`](AGENTS.md)。
