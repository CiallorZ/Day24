# 09 · 开发计划与当前进度（交接给 CodeX）

> **这份文件是唯一需要不断更新的计划表。** 每完成一个任务就改 §1 的状态与 §3 的复选框，并在当日条目写清「改了什么、怎么验证的」。
> 视觉争议看 [`../DESIGN.md`](../DESIGN.md)；架构看 [`02-architecture.md`](02-architecture.md)；里程碑口径看 [`07-roadmap.md`](07-roadmap.md)。
> 给 AI 代理的操作约定在 [`../AGENTS.md`](../AGENTS.md)。

最后更新：2026-12-28 · 26.1228.3（261228003）首页卡片与天气动效测试版

上轮工程记录：2026-12-25 · 接手人：蕾姆 · rem/iterate-v1.3 第一轮整改（走查报告 P1/P2 代码项）

产品规格 v2.0 实施进度见 [`10-product-spec-v2.md`](10-product-spec-v2.md)。客户端发布提交为 `2a84548`，源码缓存键为 `screen:v14`。[GitHub 2026.12.27](https://github.com/CiallorZ/Day24/releases/tag/v2026.12.27) 已发布。生产 Worker `https://day24-bff.io2oul.workers.dev` 已运行多源融合、和风中国大陆 5 分钟短时降水与海平面气压订正：2026-12-24 只读复核拉萨气压约 1016 hPa、北京短时为和风 5 分钟粒度；2026-12-27 只读复核佛山、纽约、深圳市、sg 搜索均返回 200 与 `Cache-Control: public, max-age=300`。彩云签名认证已有实现和测试，待凭据联调。Android 上传签名已通过本地与 CI 构建验证，商店渠道仍待验收。Wave 3 及本轮 BFF 搜索源码尚未部署生产 Worker。

多源实时进展：彩云、和风（配置 JWT 时作为辅锚）、Open-Meteo、MET Norway、NOAA NWS 与 CAMS 已接入融合链路，35 km 内新鲜 METAR 只校正当前温度、露点与风；字段级缺测、稳健融合、来源状态和降级说明见 [`18-weather-sources-fusion.md`](18-weather-sources-fusion.md)。生产 App 默认真实 BFF，Mock 仅限开发预览。

远程推送进展（v1.1.0）：合约、BFF 订阅/退订/5 分钟 cron、分钟级降雨状态机、官方预警去重与升级、Expo 投递/回执清理、设置页开关和通知深链已完成；彩云套餐缺少分钟降水时由和风 5 分钟或 Open-Meteo `minutely_15` 兜底。真实系统送达仍待 EAS projectId、FCM/APNs、`EXPO_PUSH_ACCESS_TOKEN` / `PUSH_ADMIN_KEY` / `UPA_*`，详见 [`22-push-notifications.md`](22-push-notifications.md)。生产 `CLIENT_KEY` 尚未配置。

本轮已完成 [HyperOS 大屏与多窗口](24-hyperos-large-screen.md) 源码适配、天气分层、玻璃交互和 [推送扫描锁](22-push-notifications.md) 的本地验证。真机与生产环境验收仍为 🚧，具体事项见 §3。

---

## 1. 进度快照

**2026-12-28 · 26.1228.3 本地测试版**

- 版本按两位年份、月日、当日构建序号排列。内部构建号使用 YYMMDD 加三位补零序号。发布日期独立记录，以正式发布时为准。新增版本一致性测试覆盖根包、移动端、Expo、iOS 与 Gradle。
- 第一次构建完成六组卡片和天气场景。原温度下方分页移到逐时图下，优先短时降水。首页取生效等级最高的预警，全部预警仍可从铃铛查看。街道名为粗略坐标反查提示，不进收藏、持久化状态或天气请求。雷达圆环为定位示意，降水曲线使用定位点时间序列。
- 第二次构建修复雷达越过分页边界、时钟未对齐系统跳分、深色云层裁切。第三次构建统一首页与日照详情的秒数取整、地点日历和跨夏令时倒计时。新加坡接口在实测 AQI 14 后返回连续 47 个零值，遇到整段零值或缺小时只显示实况，并提示趋势暂缺。融合层禁止跨 AQI 标尺拼接趋势。修正风级从 1 起算的偏差。
- 14 日按地点日历融合，单独请求、独立缓存。佛山公开源实测 2026-12-28 至 2027-01-10，当次请求和缓存命中均为 14 天。商业源使用测试响应。线上旧接口对 14 日请求返回 400，同城已有 7 日数据时页面提示范围，禁止补造缺日。
- 通过仓库 CI 287 项、移动端 Jest 34 套 217 项及设计和性能门禁。Edge 原型验证 13 种尺寸、16 种天气、预警详情、横滑、键盘和减弱动效，重出 4 张首页图。Android 16 模拟器覆盖安装，APK 为 x86_64、v2 调试证书，SHA-256 为 7d1fb8e026abb659b90c7d736ac678735a4dc4d70f660124604ed454c4029776。未改动线上服务或 GitHub 已发布产物。
- 模拟器走查期间出现 3 次模拟器进程退出，含日照页返回后继续滑动场景。改用本次启动参数 swangle、关闭 Vulkan 后，多轮往返和快速滚动、纽约预警与新加坡切换均完成，Day24 进程保持同一 PID，崩溃缓冲区为空。退出根因未确定。测试结束恢复新加坡和跟随系统外观，关闭本次启动的无界面模拟器。

✅ 2026.12.27 · 原来固定在滚动区外的工具栏和接近不透明的遮罩遮挡了内容。现将工具栏放进列表头，遮罩仅保护系统图标，弹层按铃铛实际位置展开。气温、短时降水和三小时出行建议共用横向分页，附近有降水时先看雨情。通知只显示有效预警，生活建议九格保留读屏分类，数据说明集中展示来源。仓库 273 项与移动端 199 项通过。城市移除增加玻璃滑动确认。新加坡、纽约的定位英文名按时区、行政区和距离匹配中文收藏，模拟器保留了原有三个城市。

Android 16 x86_64 模拟器走查了纽约、新加坡，验证左右滑动和点按切页、下滚工具栏退场、预警原文和空状态、短时降水首选、生活九格、逐时和七日、日出日落、天气分析、城市搜索和移除、设置与数据说明。重新安装后确认应用版本和两处品牌图标，城市列表及外观恢复原值。Windows 使用 `-Pday24.cmakeStagingDir=D:/AI/build/Day24-cxx` 避开 Ninja 260 字符限制。

🚧 模拟器使用 SwiftShader 软件渲染。三次切页期间 gfxinfo 记录 135 帧，其中 60 帧卡顿，P95 为 57 ms。天气动画运行时不操作的 3 秒样本同样有 57/123 帧卡顿，P95 为 61 ms。设计门禁与响应预算通过，尚需 arm64 硬件复测帧耗时。Windows 模拟器包与 Linux arm64 包的 Hermes 字节码哈希不同，已分别核对嵌入配置、关键页面文案、生产 BFF 主机和签名，设备交互仅在模拟器包上验证。

✅ 1.2.6（17）· 同网格确定性取数，按距离、时效和海拔筛选附近站点，每个字段只选一条站点报告。缓存前缀更新为 `screen:v14`。已授权定位时，App 从后台回来先检查位置再刷新天气。仓库 273 项、移动端 190 项测试通过。纽约、北京、拉萨、新加坡已用本地 Worker 接真实公共天气源验证，生产 Worker 尚未部署本轮源码。

✅ 1.2.5（16）· 同步 Android 原生与 Expo 版本，开屏按系统明暗配色并等待外观偏好加载，冷启动和回前台使用最新数据。预警提示分页、原文详情、生活九格、关于页分组与来源图标已接入。仓库 267 项、移动端 188 项测试通过。 Android 16 x86_64 模拟器已验证浅深色冷启动、香港预警自动翻页与原文、新加坡短时降水及空状态、九格建议和关于页。两个 APK 均通过签名验证，内置 JS 包一致。arm64 设备与 iOS 尚未复测。

定位评估：Android 仅申请粗略位置，坐标取两位小数后再反查。区县可作为下一步优先展示，街道级需另行验证地址精度、授权与同城收藏归并，不将天气网格宣称为街道观测。

✅ 1.2.4（15）· 今日、逐时和一周共用右上角通知中心。点击铃铛显示按级别与时间排序的预警，点提示查看详情。首页保留日常天气提示，移除独立预警卡。统一底栏玻璃绘制与选中态，调整卡片高光和模块间距。

✅ 逐时降水改为逐小时绘制，统一摘要和柱图数据，补充手机与平板交互检查。

✅ [界面走查](25-ui-review.md)已覆盖主要操作路径。逐时取样、缺测、搜索重试、通知文案与卡片排版已更新。多日温度区间、降水缺测和系统动效监听已调整。根 CI 267 项、移动端 31 套 186 项通过，9 张原型图已重出。

✅ 2026-12-27 完成定位同城坐标、旧快照别名复用、英文 NWS 预警建议、搜索响应校验与 BFF 搜索归一/过滤/归并，并构建 `1.2.3 (14)` arm64 Release APK。真机走查停在无线调试配对授权，后续仍需安装复核。

✅ 今日气温支持当地时间刻度、滑动读数与无障碍逐时调整。根目录 CI 通过，移动端 Jest 88 项通过。浅色、深色、平板、横屏原型已验证首尾读数、释放复位和刻度间距。

| # | 模块 | 状态 | 证据 |
|---|---|---|---|
| 1 | 设计规范（`DESIGN.md`，与线上原文逐字节一致） | ✅ | `curl` diff 通过 |
| 2 | 设计令牌（451 变量，三层 ref/sys/comp） | ✅ | `npm run tokens:check` → up to date |
| 3 | 效果图（手机 5 张、平板与横屏 4 张、画廊 2 张） | ✅ | `python3 design/shoot.py`、`design/gallery.py` 可复现 |
| 4 | 可交互原型（零外链、三 Tab、弹层、亮暗） | ✅ | `prototype/index.html`；Playwright 交互验收通过，`console errors: []` |
| 5 | 开发文档 01–08 | ✅ | `docs/` |
| 6 | 契约 `@day24/contract` | ✅ | `npm run typecheck` + 15 个契约单测 |
| 7 | 核心算法 `@day24/core` | ✅ | 25 个单测：日出日落对天文台 ±6 min、极昼/极夜、曲线切分 |
| 8 | BFF `apps/bff`（聚合 / 缓存 / 降级 / 换算 / 推送） | ✅ 彩云/和风/Open-Meteo/MET/NWS 与 CAMS 已接入；源码缓存键 `screen:v13`。推送加密与 Durable Object 扫描锁尚未部署 | 生产拉萨海平面气压、和风 5 分钟短时降水已核对；`CLIENT_KEY`、`PUSH_TOKEN_ENCRYPTION_KEY` 与推送凭据仍待配置 |
| 9 | App `apps/mobile`（9 路由 / 6 屏 / 11 组件 / 数据与通知层） | 🚧 玻璃指尖高光、滑条读屏调节、天气分层与大屏布局已接入；`1.2.4 (15)` 已在 Android 16 x86_64 模拟器安装走查，arm64 已打包待真机复验；远程推送凭据、iOS/iPad 与发布签名仍待补齐 | `D:\Codex\Day24-1.2.4-x86_64.apk`、`D:\Codex\Day24-1.2.4-arm64.apk`，`reports/perf/2026-12-21-2509FPN0BC.json` |
| 10 | 门禁：令牌 / 类型 / 单测 / 设计约束 / 性能 | ✅ | 2026-12-27 `npm run ci` 全绿（267 项仓库测试），移动端 31 套 186 项 Jest；一屏 2.87 KB gzip，纽约 9 预警夹具 5.21 KB gzip |
| 11 | App 图标与启动图 | ✅ 占位版 | `python3 design/make-app-icons.py` 可复现，建议发布前由设计替换 |
| 12 | E2E 冒烟（Maestro） | 🚧 Android Maestro 已通过，iOS 真机待运行 | 首次启动、三主屏、降水切换、日出日落、城市、深色；`apps/mobile/e2e/smoke.yaml` |
| 13 | Sentry / EAS Update / 商店素材 | ⏳ | 需账号，见 P6 |
| 14 | GitHub 项目页 | ✅ | [README](../README.md) 与 [配图](../mockups/readme/)；适配浅色、深色、窄屏和减少动态效果 |

`npm run ci` 的当前输出（可直接比对）：

```
✓ tokens up to date
# tests 267  # pass 267  # fail 0
✓ 设计门禁通过（0 条警告）
✓ 一屏响应：17.0 KB 原始 / 2.87 KB gzip（预算 6 KB）
✓ 路由 8 个（推送 3），首屏请求数 = 1
✓ 最坏多预警响应：28.5 KB 原始 / 5.21 KB gzip（预算 6 KB）
✓ 性能门禁通过
```

---

## 2. 已验证 / 未验证

**2026-12-27 · 全面走查、数据可靠性与 1.2.3 构建**

- ✅ 定位命中同城收藏时改用最新定位坐标，当前 `place` 保留收藏稳定 ID 与文案，原收藏记录坐标不变；BFF 查询、`screenKey` 与推送订阅同步使用最新坐标。手动切城与普通搜索添加仍采用收藏自己的坐标。
- ✅ 城市身份迁移（旧海口 `hk → haikou`、香港兼容）或 25 km 同城归并后，离线快照经 `ScreenBundle`、单位、AQI、小时/日窗口、坐标与时区校验后可复用；写入新快照时清理旧别名并保留最多 3 个不同城市。
- ✅ 英文 NWS 预警补齐洪水、山洪、沿海洪水、大风、高温、冬季风暴、暴雪、寒潮、雷暴、沙尘、烟雾、大雾、火险与龙卷风分类，新增 `fire` / `tornado` 专项建议；纽约 9 条真实预警夹具全部不再落入通用指导。
- ✅ BFF 搜索统一简繁、大小写、空白与“市”后缀，支持拼音及英文别名、常用中文城市名转英文索引、城市类型过滤与 25 km 同城归并；本地精确命中不请求远端，远端失败回退本地。客户端严格校验 `places`，HTTP 200 的 `{}` 按非法响应处理。
- ✅ 界面与状态收口：固定顶部工具条与滚动避让、通知中心预警行、六时逐时行、预警详情 404 终态、移除当前城市清定位授权、极昼/极夜清理旧日出提醒调度；设置、搜索、法律、404、单位与 12/24 小时制文案继续统一。
- ✅ 验证：`npm run ci` 全绿（267 项仓库测试、tokens/typecheck/lint 0 警告/性能门禁），移动端 Jest 31 套 183 项、TypeScript、`git diff --check` 通过；生产 BFF 只读实测佛山、纽约、深圳市、sg 均返回 200 与 `Cache-Control: public, max-age=300`。
- ✅ 构建 `Day24-v1.2.3-build14-arm64-latest.apk`（50,559,578 字节 / 48.22 MiB，SHA-256 `0C1FA0F8FD71AB4D1DB6D836D023D94D0FDA4D35A4801A198916B8A02230C256`）：`app.day24.mobile`、`1.2.3 (14)`、arm64、minSdk 24 / targetSdk 36 / compileSdk 37、v2 debug 签名（证书 SHA-256 `2b13663ee66d17a56ed4ef2036eb0c5c642cc1efb0f8ea29b18e8a7c75fffbec`）；内置 JS 包 4,860,552 字节（SHA-256 `4bec7bd101e3cec2def9dbdbb770f971ac82fbbec7a34bf8573068c01d6f149b`），已校验包含本轮新增预警建议与搜索逻辑。
- 🚧 局域网设备可达，开放端口经 `adb pair` 确认为无线调试配对端口；当前缺少手机端显示的 6 位配对码，最新 APK 尚未安装，未完成真机页面、TalkBack、深色/大字号/横屏/大屏走查，也未执行 Maestro、最新包 SSIM/帧耗/内存或 HyperOS L1 验收。APK 为 debug 测试签名，不用于商店发布；iOS/iPad 未构建测试。

**2026-12-26 · 走查整改与交互打磨**

- ✅ R-27 在同一具名 Durable Object 中串行处理租约，验证并发竞争、过期接管、旧持有者误释放、续租成功与失败。空扫描也会报告续租失败。
- ✅ 天气场景加入云层视差、远近雨雪、强降水速度差异和两组晴夜星光。玻璃高光由 Skia 直接读取共享值，滑条补齐边界保护和读屏增减操作。洞察卡首次展示保持完整不透明度，修复原型快捷按钮组的矩形底板。
- ✅ `npm run ci`、移动端类型检查和 Jest 通过。因 Python 环境缺少 Playwright，本轮用本机 Edge 无头模式按截图脚本尺寸重出并查看今日亮暗、平板和横屏图。未运行 Maestro 或设备复测。

**v1.2.0 版本升级与 APK 构建（2026-12-24，Release 已发布）**

- 应用版本统一为 `1.2.0 (11)`，覆盖根包、移动端、`app.json`、iOS `buildNumber` 与 Android `versionCode` / `versionName`。
- 构建 `Day24-v1.2.0-build11-production-arm64.apk`（30,569,632 字节 / 29.15 MiB，SHA-256 `6B8063935E46C19FF4951B7E2CB758251DA48C1A3AB2B03214E1B91BD49E0097`）：仅含 arm64-v8a，minSdk 24 / targetSdk 36，该次 Release 构建关闭了 R8 压缩（当前仓库 `apps/mobile/android/gradle.properties` 已是 `android.enableMinifyInReleaseBuilds=true`），默认连接生产 HTTPS BFF 且禁用明文流量；构建使用 debug 签名，不用于应用商店上架。
- 验证：当时 `npm run ci` 全绿（176 项仓库测试、38 项移动端 Jest）；`aapt2` 确认包名与版本号，`apksigner` 确认 v2 debug 签名。其后 PR #3 把缓存键升至 `screen:v10` 并合入 `main`（`ac0b523`）。
- 边界：GitHub `v1.2.0` tag 与 Release 已发布。生产 Worker 已运行多源 + 和风 5 分钟 + 海平面气压构建。真实推送送达仍待凭据；本轮 Wave 1 未再做真机验收。

**v1.1.0 远程降雨与预警推送（2026-12-24，已发布）**

- 共享契约新增 Expo Push Token 校验、订阅/退订请求、双通知渠道与节流常量；BFF 新增 `/v1/push/subscribe`、`/v1/push/unsubscribe`、`/v1/push/run` 与每 5 分钟 `scheduled()` 扫描，复用 `getScreenBundle` 的 0.01° 网格缓存和同轮请求合并。
- 降雨按真实短时降水判断：彩云分钟级优先；彩云套餐未返回时由 Open-Meteo `minutely_15` 兜底（15 分钟累计量换算为 mm/h、最多 9 点约 2 小时、`stepMinutes=15`）。阈值 0.2 mm/h（与当前天气现象、短时描述共用 `PRECIP_THRESHOLD_MM_H`）、持续 5 分钟、未来 15 分钟窗口；雨快停需连续 10 分钟干燥。状态机按步长换算分钟与文案，15 分钟粒度用「约 N 分钟后」；支持开始/停止去重、120 分钟开始抑制、雨后 15 分钟抑制与 4 小时补报上限；缺测不猜测、不用 mock 替代。
- 预警按 ID 去重、升级合并、过期忽略；按红橙黄蓝排序，红色预警绕过 22:30–07:00 静默；每日最多 4 条、同类型 30 分钟冷却，全部规则有单测。
- BFF 使用 SHA-256 后的令牌作 KV key，坐标取整到 2 位小数，订阅 180 天、状态 30 天；Expo 票据/回执清理失效令牌，临时失败保留状态重试，KV 读取故障保留订阅且不重复发送（新增回归用例）。
- App 设置页新增「消息推送」：降雨提醒、天气预警两个主动开关，仅开启时申请通知权限；Android 创建 `day24_rain` / `day24_alerts` 双渠道并配置品牌色与白底通知图标；iOS/Android 深链白名单接入 `/sun`、`/hourly` 与 `/alert/[id]`。
- 隐私政策补充远程推送数据用途、经 Expo/Apple/Google 的传输链路，以及去重/静默/每日节流所需事件状态；启动、回前台与城市切换都会同步订阅，撤回权限或缺少配置时自动关闭本地偏好并清理服务端订阅。
- 验证：根工程 162 项测试、移动端 38 项 Jest、移动端 TypeScript、Design/Release Manifest 合并、Android Hermes 导出与 Worker dry-run 通过；生产 Worker 已部署（`860ed427-dea7-49d4-aeb5-0562851e0f84`，cron 已注册）；北京线上返回 15 分钟短时降水兜底，新加坡真实降雨 bundle 产出 `rain_start` 草稿，纽约 3 条 NWS 预警产出最高等级 `alert` 草稿。
- 未验证：EAS projectId、Android `google-services.json`、iOS APNs 凭据与 `EXPO_PUSH_ACCESS_TOKEN` / `PUSH_ADMIN_KEY` 尚未配置；真机远程送达、系统渠道展示、点击深链与静默时段待凭据到位后验收。详见 [`22-push-notifications.md`](22-push-notifications.md)。

**v1.0.0 模块去重、文案与正式发布（2026-12-23）**

- 逐模块消除入口与数据展示重复：今日页移除重复气温轮播、空提醒卡、空气弹层与提醒弹层；紫外线只保留气温面板入口与专用弹层；逐时页移除无实际切换作用的分段控件，风向盘改为未来 12 小时最强风；预报页移除分段控件、重复空气入口、生活建议和统计瓦片，增加天气现象、≥30% 降水副标签与“这一周”聚合结论；日出页移除重复展开入口；设置补齐日出提醒入口并修复 12 小时制行重叠；城市页补回设置入口。
- 全站提示与温馨提醒改写成“先理解处境，再给出具体动作”，覆盖定位、搜索、收藏上限、离线、预警、日出提醒、通勤物品、生活建议与空数据状态；生活建议改用上游短指数加温度化说明，修复“较冷”误判为“冷”的分档问题。
- 底栏在保留原生玻璃、高光和选中滑块的基础上，增加底部渐隐衬底，滑动长内容时不再形成实心黑块或遮挡；预报页最高温列宽修复“降水 100%”截断。
- 生产 Worker 重新部署，`alertsAvailable` 改为按上游能力判断，当前无预警不再误报“不支持预警”。x86_64 模拟器在真实生产 BFF 下通过 `e2e/production.yaml` 与 `e2e/release.yaml` 两套 Maestro 流程；原型亮暗主题控制台 0 error，效果图已重出。
- 走查与整改明细见 [`21-v1.0.0-module-review.md`](21-v1.0.0-module-review.md)。
- 发布 `Day24-v1.0.0-build9-production-arm64.apk`：`1.0.0 (9)`、仅 arm64-v8a、30,296,832 字节（28.89 MiB）、SHA-256 `47074C97463CB34853FC142693C9AEF60C8DD18CF40329ACF073BFFD0CCA5C00`，Release 变体（Hermes 字节码，关闭 R8 压缩）、debug 签名、连接生产 HTTPS BFF；ARM 实体机当前离线，真机帧率、内存与 HyperOS 4 权限复测仍待设备恢复，iOS 真机与远程降雨/预警推送仍属后续事项。

**v0.2.5 走查、冒烟与发布（2026-12-23）**

- 完成首页、通勤建议、紫外线、轮播索引和版本配置走查，问题与处理见 `docs/20-v0.2.5-review-release.md`。
- x86_64 候选包在 Android 模拟器运行真实生产数据核心 Maestro 冒烟，通过首页、空气详情、三主屏、紫外线弹层、日出提醒、城市切换和深色设置；本地示例预警段未计入生产包验证。
- arm64 `0.2.5 (8)` Release 优化包构建成功，debug 签名，30,293,356 字节；实体机仍未连接，真机性能与内存结论不变。

**通勤建议、紫外线入口与视觉层级（2026-12-23）**

- 首页关注轮播新增通勤卡片，在城市当地时间 07–10 点、16–20 点按未来 6 小时降水、晚间降温、紫外线和湿度生成带伞、外套、防晒、保湿建议。标题只列物品，原因放副行；降水缺测或无需准备时不生成，预警和空气污染优先级不变。
- 首页快捷区第三项由“日出日落”改为“紫外线”，弹层按世界卫生组织五档给出防晒建议并列出今日、明日最高值；日落后改用明日最高值。日出日落页和提醒入口保留在弹层内，Maestro 冒烟路径同步。
- 首页气温面板底部由日出、最高温、日落三列改为紫外线、最高温两列，紫外线可点按打开防晒弹层；印章组件支持两列布局、强调色和点按。
- 首页温度下方由两行长文案改为两行短句：第一行按降水、温差、数据源要点、体感差异取一条，第二行只留体感和风向风速，日落时间移出首页。
- 面板标题、分组标签、当前行、统计标签、印章数值与弹层标题字重由 600 降为 500，当前温度、预警和主按钮保持原字重。令牌、原型与 7 张效果图已同步。
- `npm run ci` 105 项、移动端 TypeScript、移动端 Jest 10 项通过；原型四张轮播卡片、紫外线弹层开关与日出日落跳转通过，无脚本错误。新界面尚未在真机走查。

**多源真实数据与融合（2026-12-23）**

- 新增 MET Norway 与 NOAA NWS 适配器，保留彩云主上下文和 Open-Meteo 独立兜底；NWS 覆盖美国本土、阿拉斯加、夏威夷与波多黎各，非覆盖地区不请求。
- 当前天气、逐时和逐日按真实样本加权，三个及以上来源使用加权中位数和 MAD 剔除异常值，双源严重分歧保留高可信源。输出样本数、剔除数和一致性。
- 共享契约允许气压、能见度、UV、降水概率等缺测，界面显示“暂缺”，不再把缺测写成 0。NWS 映射云层和过去一小时降水，MET 6 小时降水正确换算小时强度。
- 生产 Worker 不再因无彩云凭据走旧和风路径，App 生产构建禁止 Mock。部分失败展示来源状态，全部失败只使用此前真实快照。
- 北京与纽约真实联调通过共享契约；北京三源温度样本、纽约四源及 NWS 预警已验证。公共源按 HTTP 缓存头复用响应并支持条件请求。
- 完整 Worker 响应均为 48 小时、7 日，北京/纽约 gzip 3624/4796 字节，第二次请求命中缓存。无彩云凭据的北京真实请求使用 Open-Meteo + MET，CAMS 返回美标空气与趋势。实测记录见 `reports/weather/2026-12-23-multi-source.json`。
- `npm run ci` 97 项与移动端 TypeScript 通过，Android 生产 Hermes 导出成功；原型与亮暗效果图已同步。明日降水轮播标签已按概率和缺测状态区分，避免 0% 仍显示“明日有雨”。
- 实体机最终包回归修复纽约缺测空气误显示 0、北京七日负温换行，缓存升级为 `screen:v6:multi-source`。真实快照离线恢复与三主屏帧时间已复测，详见 [`19-v0.2.3-multisource-device-regression.md`](19-v0.2.3-multisource-device-regression.md)。
- 最终 x86_64 包的真实数据核心 Maestro 冒烟通过，覆盖启动、空气详情、三主屏、日出提醒、城市与深色设置。原 `smoke.yaml` 末尾 Mock 示例预警段不适用于生产真实数据包，真机双屏驱动仍需用 ADB 走查。
- Cloudflare Worker `day24-bff` 已部署至 `https://day24-bff.io2oul.workers.dev`，正式 KV 与彩云 secrets 已配置。生产北京复测三天气源和 CAMS 可用、缓存命中，纽约返回 3 条 NWS 预警，新加坡搜索通过。`0.2.3 (6)` arm64 候选包已内置生产 HTTPS 地址，移除 localhost HTTP 例外，最终包检查无本地测试地址。
- `0.2.3 (6)` x86_64 同源构建在模拟器安装运行，经本机代理访问生产 Worker 后更新香港天气并显示真实来源降级状态；直连时模拟器网络出现 HTTPS 重置，未计为直连验收通过。ARM64 实体机当前离线，生产域名真机安装待设备恢复。
- 迭代发布：未发布改动归入 `0.2.4 (7)`，arm64 生产连接包随 v0.2.4 Release 分发；build 6 为该包的前身候选，功能一致仅版本号不同。
- 转场慢帧与内存专项（2026-12-23）：三主屏转场与 Dock 滑块统一为 250ms 减速曲线 + 28pt 位移（令牌 `tabSceneShift`/`tabSceneShiftX`），低档保留转场，原型同步。模拟器 skiagl 软件 GPU 噪声过大（约半数帧卡 4950ms 桶），六轮对照无法分辨动画参数差异；同环境末次 PSS 205–210MiB 低于预算。真机帧率与 15 分钟内存复测待 ARM 设备恢复，见 docs/06 §17。

**v0.2.3 数据、布局与定位整改（2026-12-22）**

- 中档设备曲线光点改为静态，减少所有已挂载 Skia 图表的持续重绘。同环境两轮对照静置慢帧 39.0%→28.3%、滚动慢帧 43.6%→33.4%、末次 PSS 409.7→387.0 MiB；导航慢帧占比 34.0%→36.5%，P95 79→75ms。原生玻璃降频实验退化已撤回。详见 [`15-memory-performance-review.md`](15-memory-performance-review.md)。
- 今日下方详情改为 FlashList 按可见区域挂载，空气、生活建议、实况与覆盖信息使用稳定卡片类型；异构卡片回收池关闭以释放离屏原生视图。高档设备光点动画补充 AppState 后台暂停。新增 2 项卡片数据测试，CI 共 60 项。
- 可见卡片版两轮导航慢帧由静态光点版 36.5%→33.2%，P95 75ms。15 分钟固定工作负载完成 90 次标签点击与 60 次滚动，第 10–15 分钟 PSS 均值 407.0 MiB、最终 402.1 MiB，Native Heap 有回收回落，未见持续单调增长，但仍高于预算。
- 统一位置授权判断和定位实现，授权页与启动流程共享系统服务检查及错误文案。上一版 GMS Balanced 请求在已授权后仍弹高精度设置；本版 Android 改用 Framework 低功耗定位、12 秒超时和最近位置兜底，反向地理编码 3 秒超时。5 项定位 Jest 测试通过。
- 今日天气细节从 6 项扩为 10 项，新增露点、阵风、紫外线和降水强度；辅助源缺项不再覆盖主源有效值。真实香港响应验证彩云、Open-Meteo、CAMS 均为 used，48 小时、7 日、6 项污染物与 5 项生活指数完整，源温差 0.3°C。
- 主温度至气温面板间距由上一版的紧凑间距改为紧凑 30pt、常规 46pt，摘要改为次级文字；底栏使用暖色选中底、描边与连续标签动画，并启用 Android 选择触觉。
- `npm run ci` 60 项、移动端 TypeScript、定位 Jest 5 项通过；亮暗原型效果图已重出。
- Android 16 模拟器实测 `0.2.3 build 5`：系统粗略定位为 granted，注入网络测试位置后进入今日屏并显示“当前位置”及真实 13°C 天气，无高精度弹窗。本地 BFF 返回 48 小时、7 日和三个来源；三标签切换、长页面与 10 项天气细节已截图核对。证据为 `mockups/device/v023-today.png`、`v023-details.png`、`v023-hourly-selected.png`。真实设备仍待复测。

**已验证（可信任）**

- 令牌流水线：改 `tokens.json` → 重新生成 → 原型注入，一步到位；`--check` 能拦住手改生成物。
- 太阳算法（`packages/core/src/sun.ts`）：新加坡 2026-12-20 日出 06:58 / 日落 19:03（±6 min）、北极圈 6 月极昼 / 12 月极夜、正午高度角与方位角。
- 曲线数学（`packages/core/src/path.ts`）：等距 x、平线居中、`now` 点按真实比例落位、越界索引被夹住。
- 契约（`ScreenBundle`）：未知天气码、湿度 >1、`pop > 1`、超过 48 条逐时、非法 units 全部被拒。
- 单位换算（`apps/bff/src/mappers.ts`）：metric 直通、imperial → ℉/mph/mi、按上游 `unit` 字段换算。
- 设计约束门禁：颜色 / 圆角 / 字号字面量、每屏氛围层、原型零外链。

**初始交接时的未验证项（Android 首轮验证现已完成）**

- App 能否在真机启动，以及原生编译、安装与首屏渲染。
- 真实上游联调与预警、空气质量、天文字段核对。
- 视觉与效果图的像素级一致。Android 真机截图已取得，SSIM 0.97 出口仍未达到。

**本次已验证（2026-12-20）**

- Node `v26.13.1` 满足 SDK 58 的版本要求，`pnpm` `9.12.0` 已安装。
- `pnpm install` 与 `cd apps/mobile && npx expo install --fix` 完成，根目录生成 `pnpm-lock.yaml`，冻结安装通过。
- 移动端 `pnpm exec tsc -p tsconfig.json --noEmit` 通过。
- `npx expo-doctor@latest` 通过 20/20 项检查。
- `npx expo export --platform android` 成功生成 Android Hermes bundle，Metro 可解析 workspace 中的 TypeScript 源码。
- `npm run ci` 通过，40 个单测通过，设计门禁与性能门禁通过。
- Android SDK 与无线真机已确认在线，`adb` 设备为 `10.0.0.75:40351`，型号 `2509FPN0BC`。
- 已实际执行 `npx expo run:android --device 10.0.0.75:40351`。Gradle、Expo modules、Skia Java 编译与 Android 资源处理已启动，最终卡在 Windows CMake 启动 `prefab_command.bat`，APK 尚未生成。

**本次迭代（2026-12-21）**

- ✅ P0-1：冻结依赖安装成功；用 `pnpm install --frozen-lockfile --config.node-linker=hoisted` 在 D 盘短路径副本消除 prefab 长路径问题。交付目录当前无 `.git`，无法提交 lockfile。
- ✅ P0-2：SDK 37.0 / Build Tools 37.0.0、JDK 17、CMake 对象文件路径上限与可配置 staging directory 修正后，成功构建 arm64 独立 APK。Android 36 模拟器与 Android 17 实体机均已安装运行。
- 🚧 P0-3/4：ADB UI 自动化冒烟全部通过，保存今日/逐时/七日/日出日落亮暗八屏以及空气、城市、设置截图到 `mockups/device/emulator-*.png`。实体机天气截图与帧时间已归档，Maestro 尚未安装运行。
- 🚧 P0-5：模拟器 `am start -W` 冷启动 Activity 耗时一次为 1926 ms；首帧与 P50/P95 待测。
- 🚧 P1：完成氛围渐隐、Android 玻璃阴影、排版色阶、分段控件、曲线虚线与七日区间条、今日/逐时/七日/天文布局的原型对齐；重新生成 7 张原型效果图。新增 `design/visual-diff.py` 与差图，实际动态示例数据和 Android 截图 SSIM 约 0.57–0.66，尚未达到 0.97 出口；Storybook 待完成。
- 修正太阳正午算法、示例天气文案、同日温度曲线、风向文字及中文星期；兼容原有 bundle 的可选 `todayHours` 字段。41 个单测与移动端 tsc 通过，性能门禁在 Windows 下真实执行。
- 安装包 `D:/Codex/day24-delivery/Day24-Android-preview.apk` 为 29,933,580 字节，使用本地 mock、调试签名、release bundle、关闭 minify、启用 legacy native packaging。模拟器预览画廊 `D:/Codex/day24-delivery/Day24-preview.png`。
- Windows 构建复现（在短路径并采用 hoisted 依赖的 `apps/mobile/android` 下）：`gradlew.bat :app:assembleRelease -PreactNativeArchitectures=arm64-v8a -Pday24.cmakeStagingDir=D:/Codex/d24cxx -Pandroid.enableMinifyInReleaseBuilds=false -Pexpo.useLegacyPackaging=true`。
- AGP 9 + Expo SDK 58 的 Windows 构建还需对 hoisted 依赖中的 `expo-constants/scripts/get-app-config-android.gradle` 与 `expo-modules-core/android/build.gradle` 应用兼容补丁（`project.extensions.getByName('android')`、显式 NDK 目录），并使用不含中文、尽量短的盘符根目录（如 `D:/Codex/d24v11`），否则 CMake/Ninja 对象路径会超过 260 字符。v1.1.0 发布包即按此方式构建。

**天气动效打磨（2026-12-21）**

**彩云与新增天气复测（2026-12-22）**

**v0.2.2 原生玻璃性能实验（2026-12-22）**

- 🚧 新增本地 Expo Android 模块 `day24-glass`，Android 13+ 采用 RenderNode / AGSL 局部背景与胶囊高光，API 31–32 与低内存降级沿用原链路。固定两轮模拟器对比：横滑卡顿 51.75→14.45%，P95 99→65ms，PSS 340.44→356.91MiB。详见 docs/14。

**v0.2.1 底栏材质与遮挡整改（2026-12-22）**

- ✅ 已修正三主屏导航浮层、路由宿主主题、Android RenderNode 采样、高光与低内存回退。Android 36 模拟器 2.4 GiB 与 4.8 GiB 两档运行最终包，亮暗、三屏横滑、长页面末尾及键盘截图核对。57 项 CI 及移动端类型检查通过。
- 🚧 ARM 转译模拟器转场仍有慢帧，实体机无线 ADB 断开；最终原生手感及 iOS 分支需在设备上复测。

**v0.2.0 真机复测（2026-12-22）**

- 🚧 Android 17（API 37）实体设备已覆盖安装 `v0.2.0` build 2，三屏横滑与点按、滚动通过。强降雪 60.07fps（保留时间线窗口），最慢横滑帧 55.95ms，PSS 308293KB。首屏提醒遮挡、底栏背景、单位格式和内存待整改。详见 [`12-v0.2.0-device-review.md`](12-v0.2.0-device-review.md)。

**体验、融合与合规复核（2026-12-22）**

- ✅ 主温度增至 116pt，开屏共享 QueryClient 预取，关注卡片按语境轮换，底栏横滑与天气点击重播已接入，iOS 26+ 原生 Liquid Glass 带完整降级。
- ✅ 彩云 + Open-Meteo + CAMS 融合已联通，佛山真实响应返回 48 小时与 7 日，源温差 2.4°C；独立兜底、异常温差和矢量风向有专项测试。
- ✅ 粗略定位、HTTPS、禁止系统备份与权限合并移除规则经 Release 最终 Manifest 核对。Expo Doctor 20/20、双平台 Hermes 导出、Android arm64 Release 构建、57 项测试和原型交互通过，APK 已确认包含 JS bundle。详见 `docs/11-code-review-v2.md`。

- ✅ 今日长页面使用彩云真实数据完成实体机复测。当前天气约 120.18fps，8 次滚动无超过 20ms 的完成耗时，最大 16.37ms。9 次标签切换仍有慢帧，最大 68.36ms；PSS 487244KB，导航与内存继续保留为专项。
- ✅ 霾、沙尘、强降雨、强降雪分别采样 15 秒，实显约 60.04–60.07fps，合计 480 条有效帧记录均无超过 20ms 的完成耗时，系统 Vsync 与 deadline miss 为 0。强降雨无雷光，强降雪粒径和密度已核对，霾与沙尘采用不同动态图层。见 `docs/06-performance.md §14–15`。
- ✅ 原型 16 种天气、四屏画廊与脚本错误检查通过，`pageErrors: []`；效果图、画廊和四种新增天气真机截图已重出。

- 🚧 导航与信息布局专项：底部导航和顶部安全区独立占位，天气图形移入 hero 专属区域；紧凑天气、字号、宽屏及长文案已适配。取消切换时整屏入场和数字重播，缓存曲线路径，收敛光晕及渐变开销。实体机 9 次切换慢帧记录 18→12 条，最大完成耗时 90.56→60.05ms；滚动无 >20ms 帧。全部页面常驻实验增加内存，未采用。PSS 约 372MB 仍超预算，内存专项待完成。详见 `docs/06-performance.md §13`。

- 🚧 第二轮实体机复测：12 种天气各 15 秒，晴夜首次实显 56.31fps（8 次 >20ms 间隔），浅深色各自复测均恢复 60.16fps；其余天气 59.10–60.15fps，其中五种各有一次 >20ms 间隔。逐时 8 次滚动 695 条有效帧时间线无 >20ms 完成耗时（最大 13.68ms）；9 次标签切换共 18 条 >34ms 完成耗时（最大 90.56ms），仍需优化。见 `docs/06-performance.md §12` 与 `reports/perf/2026-12-21-2509FPN0BC-weather-retest.json`。

- 🚧 第二轮：分级降水密度、雨滴倾角与尺寸、雪花粒径、云层厚度、雾带与风线幅度、晴天柔光和低频局部雷光；系统减少动态时取消雷光并静止标签指示器。城市名胶囊缩略，避免挤压工具栏。原型亮暗 24 个场景及减少动态效果通过，效果图已重出。45 项 CI 测试及移动端 tsc 通过，arm64 APK 安装至模拟器与 2509FPN0BC 实体机。实体机雷阵雨初次帧统计 5490 帧、0 系统判定卡顿、P95 10ms；定时复采因设备进入休眠得到空样本，不用于结论。其余天气及标签转场仍需复测。

- ✅ 今天屏按 WeatherCode 渲染 12 种动态天气场景，分辨晴夜、云、雾、不同降水和风。卡片分块入场与曲线标记呼吸已接入 UI 线程动效，逐时/七日背景光感随天气变化。
- ✅ 模拟器逐个选择 12 种天气并截屏，检查亮色全套和雨、晴夜、雷阵雨、雪的暗色版本。8 种代表场景进行了多帧差异验证，系统减少动态效果开启时天气区域的连续两帧差异为 0 像素。
- ✅ 原型增加天气预览控件，12 种场景与减少动态效果的 Playwright 检查通过，重新生成效果图。新增天气粒子与 mock 场景契约测试，CI 共 43 例通过，移动端 tsc 通过，gzip 样本约 2.64 KB。
- 交付 `D:/Codex/day24-weather-delivery/Day24-weather-preview.apk` 和实际模拟器截图拼图、GIF 多帧动效。收尾版本修正暗色主按钮、分段控件对比度和太阳路径光点裁切，再次安装并实测。截图归档 `mockups/device/weather/`。
- ✅ 实体机 `2509FPN0BC` 已安装运行。四种代表天气各连续采样 15 秒，稳定动画约 60fps；8 次逐时滚动无超过 20ms 的帧间隔。9 次标签切换有 12 个超过 20ms 的帧间隔，最大 66.56ms，转场仍需打磨。测试边界见 `docs/06-performance.md §11` 和 `reports/perf/2026-12-21-2509FPN0BC.json`。SSIM 0.97 出口、Hermes JS 采样和 Storybook 尚待完成。

---

## 3. 任务队列（从上往下做，别跳）

- [x] 26.1228.3 首页、预报入口、天气动效、六项图表和按日期迭代编号，详见 §1。
- [ ] 生产部署后验证 14 日预报，另行在真机验证定位附近文案、帧率和签名安装。

- [x] [手机端签名构建](https://github.com/CiallorZ/Day24/actions/runs/52124354045) 通过。APK 57,053,465 字节，固定 Day24 Upload 证书，Android 7.0+，arm64-v8a。README 两条下载链接回读均为 HTTP 200，文件逐一比对 SHA-256 一致。
- [x] 切换至日期版本，核对顶部随滚动收起、预警原文、生活九格、数据来源入口和横滑切页。
- [x] 完成附近站点距离与时效筛选、海拔保护、缓存和前台定位回归测试，数据说明可展示实际用于温度计算的站点距离与观测时间。
- [ ] 生产环境部署后复测彩云、和风参与的四地融合，并与多日地面观测回放比较误差。

- [x] 2026-12-27 · 完成 1.2.5 信息优先级、通知交互、来源与生活建议版式，重出 9 张效果图，验证重复进入刷新与缺测降水。
- [ ] 复核 1.2.5 不同厂商原生启动窗口和手选外观与系统相反的情况。

- [x] 2026-12-27 · 1.2.4 在 Android 16 x86_64 模拟器覆盖安装，走查新加坡空状态、纽约两条预警分别进入详情和返回、底栏点击与拖动、浅深色和 135% 字号。同步交互原型及 9 张效果图。
- [ ] 补验高性能 Android 原生玻璃路径、iOS 液态玻璃、真机性能与读屏。

- [x] 修复降水峰值遗漏、动态比例夸大与缺测时段显示问题。

- [x] 梳理 UI 功能、文案和排版，修复非整点降水图缺失。
- [ ] 按界面走查清单执行设备验收，记录机型、字号、操作路径与结果。

- [x] 首页气温曲线按小时查温，更新四套效果图。
- [ ] 真机检查拖动与纵向滚动切换、读屏调整、大字号及 12 小时制。

> 估时单位 pd（1 人日）。每个任务都有 **验收** 与 **验证命令**，两条都过才算完成。

### 走查整改跟踪（2026-12-26）

- [x] R-26 确认 Wrangler 的生产与预览 KV 使用独立 ID。
- [x] R-27 完成扫描锁、绑定与迁移配置以及本地回归测试。
- [ ] R-27 部署后验证云端锁竞争、续租与过期接管。
- [ ] R-02 先发布携带 `EXPO_PUBLIC_CLIENT_KEY` 的安装包并确认覆盖率，再启用 Worker 的强制校验。
- [ ] R-12 真机 15 分钟 PSS 浸泡与动画帧时间复测。
- [ ] R-25 配齐推送凭据和 `PUSH_TOKEN_ENCRYPTION_KEY`，验证端到端送达。
- [ ] R-29 验证彩云签名认证的真实上游响应。
- [ ] R-30 完成商店渠道签名、上传与升级验收。

### P0 · 让 App 真的跑起来（1 pd）— 阻塞项

| 任务 | 要点 | 验收 |
|---|---|---|
| **P0-1** 装依赖 | `pnpm i`；提交生成的 `pnpm-lock.yaml`，并把 CI 改回 `--frozen-lockfile`；`cd apps/mobile && npx expo install --fix` | `pnpm install --frozen-lockfile`、Expo Doctor 通过；lockfile 已生成 |
| **P0-2** 修首次运行错误 | 自绘 TabBar 使用 SDK 58 的 `navigateToTab` 与 route key；修正移动端旧令牌引用、RN 0.88 类型与 TypeScript 6 配置；Metro 回退解析 workspace 中的 `.js` 源引用 | 移动端 `tsc` 绿；Android bundle 导出成功；待真机安装确认 |
| **P0-3** 冒烟 | 起真机后 `maestro test e2e`（流程已在仓库里，选择器走的都是无障碍标签） | 5 张截图落在 `e2e/screens/`，无断言失败 |
| **P0-4** 真机截图存档 | 三屏 × 亮暗各一张放进 `mockups/device/`，命名 `device-<screen>-<theme>.png` | 有图可查；README 里补一行说明 |
| **P0-5** 记录启动耗时 | 在 `_layout.tsx` 与今日屏 `onLayout` 打点，输出到 console | 拿到冷启动 P50/P95 两个数，写进本文件 §5 |

### P1 · 视觉对齐（M1 出口，3–5 pd）

| 任务 | 要点 | 验收 |
|---|---|---|
| **P1-1** 视觉回归脚本 | 写 `design/visual-diff.py`：真机截图 vs `mockups/shot-*.png`，同尺寸后算 SSIM | 单屏 SSIM ≥ 0.97，输出差值热图到 `mockups/diff/` |
| **P1-2** 氛围层校准 | 只调 `src/components/Atmosphere.tsx` 与 `theme.tsx` 的 `useAtmosphere()` 五个参数 | SSIM 提升到阈值；暗色下不出现亮带 |
| **P1-3** 大数字基线 | `Figure` 的数字/单位同基线、字距、两对数字间距（13%） | 与效果图并排看不出差异 |
| **P1-4** 面板玻璃 | `Panel` 的 `glass`/`glassClear`/`rim` 三值与效果图对齐；暗色阴影为 0 | 亮暗两套都过 SSIM |
| **P1-5** Storybook | 11 个原语各一页；令牌页展示 ref/sys/comp | `npx expo start` 能打开 story |

### P2 · 数据层（M2，2–3 pd）

| 任务 | 要点 | 验收 |
|---|---|---|
| **P2-1** 拆 `bundle.ts` | 把 `buildBundle` 从 `apps/bff/src/index.ts` 挪出；为「逐时/逐日挂了仍返回实况」写降级测试（mock `fetch`） | `npm run test` 新增 ≥3 个用例 |
| **P2-2** 端点核对（T-0.6） | 控制台 API Explorer 核对预警、空气质量、天文端点；改 `apps/bff/src/qweather.ts` 的 `PATHS` 与 `mappers.ts` | 三个端点各 curl 通一次，响应过 `ScreenBundle.parse` |
| **P2-3** 契约黄金样本 | 存 3 份真实上游响应到 `apps/bff/src/__fixtures__/`，断言 mapper 输出与 golden 一致 | 单测覆盖 12 个天气码全部路径 |
| **P2-4** 离线与陈旧标记 | `src/data/queries.ts`：快照命中时在 UI 上标注「数据时间」；超过 3 小时给一行提示，不允许静默 | 飞行模式冷启动：今日屏有内容 + 标注时间 |
| **P2-5** 定位与城市上限 | `expo-location` 授权流程；最多 12 城；移除当前城市的兜底 | 拒绝授权后仍可用手选城市 |

### P3 · 三主屏数据驱动（M3，2–3 pd）

| 任务 | 要点 | 验收 |
|---|---|---|
| **P3-1** 曲线 scrub | 长按拖动查看逐点数值（`Gesture.Pan` + shared value，绝不 setState 逐帧） | 单帧 JS ≤ 8ms（DevTools 采样） |
| **P3-2** 七日温度区间条 | 在行内画区间条（用 `radius.progress`，不新增圆角档） | 与 `mockups/shot-week-light.png` 一致 |
| **P3-3** 空态 / 错误态 | 统一 `features/*/Empty.tsx`：无空气站、无预警、上游 502、超时 | 四个分支都能手动触发并有截图 |
| **P3-4** 无障碍 | VoiceOver/TalkBack 走一遍：大数字念「三十度，体感三十四度」；图表提供文字摘要 | `docs/03 §8` 检查表全勾 |

### P4 · 扩展（M4，3 pd）

- **P4-1** 预警详情页（`app/alert/[id].tsx`）：级别、生效/失效时间、全文、来源。
- **P4-2** 空气弹层补全：6 项污染物 + 建议文案（已有 `aqiAdvice`）。
- **P4-3** 通知：日出提醒（本地调度已完成）、降雨提醒与预警推送（1.1.0 远程链路与单测完成，真实系统送达待外部推送凭据与 Worker 部署）。
- **P4-4** 深链 `day24://`：`/sun`、`/cities`、`/alert/:id` 可从通知与分享卡片进入。

### P5 · 打磨（M5，3 pd）

- 入场动效按 `docs/06` 的分块 40ms delay；`reduceMotion` 时只留 opacity。
- 把 `reports/perf/*.json` 接进 `npm run perf:gate`（门禁已支持，缺数据）。
- 真机基准：Redmi Note 12 / Pixel 7a / iPhone SE 3 / iPhone 16，四台各填一行 `docs/06` 预算表。
- 小组件（iOS WidgetKit / Android Glance）与雷达图：`docs/04` 有规格，按优先级取。

### P6 · 发布（M6，3 pd）

- [x] 2026-12-26 · GitHub README 改版。用产品原型和示例预报介绍逐时、多日、日出日落，标明体验包限制。经 GitHub Markdown 接口渲染后，浏览器 22 组布局检查通过，v1.2.0 APK 的 SHA-256 与发布页一致。更换下载版本时同步更新 APK、校验链接、版本号和安装条件。

- `eas build --profile preview` → TestFlight / 内测分发；`eas submit` 走生产。
- Sentry 三类 issue（stall > 200ms / frozen frame / slow start）+ 首屏 p95 看板。
- OTA：`preview` / `production` 双 channel 已在 `eas.json` 配好，验证一次热更可下发。
- 商店素材：用 `mockups/gallery-*.png` + `apps/mobile/assets/icon.png`（正式版请设计重出图标）。

---

## 4. 关键路径

```
P0-1 → P0-2 → P0-3 → P1-1 → P1-2/P1-3/P1-4 → P1-5
                                  │
             P2-2（要密钥）───────┴→ P2-1 → P2-3 → P2-4 → P3-* → P4-* → P5-* → P6
```

- **P0-2 是全仓库唯一真正的未知**：三处 SDK 58 API 细节。其余都在本机跑绿过。
- P2-2 需要和风密钥，可以与 P1 并行（它在服务端，不依赖 App 跑起来）。

---

## 5. 真机实测清单（P0/P5 各做一次）

**机型**（`docs/06 §1`）：Redmi Note 12（4GB，决定模糊降级）/ Pixel 7a / iPhone SE 3 / iPhone 16（120Hz）。

| 观测项 | 手段 | 目标 | 本次实测 |
|---|---|---|---|
| 冷启动 → 首帧（有缓存） | `expo-splash-screen` 打点 → `onLayout` | ≤ 500ms | ⏳ |
| 冷启动 → 可交互 | 首屏 query 渲染完成 | ≤ 1.2s | ⏳ |
| 滚动帧率 | Sentry RN 帧率 | ≥ 55fps | ✅ Android 原生帧时间：8 次逐时滚动无 >20ms 间隔 |
| 单帧 JS | DevTools / Hermes 采样 | ≤ 4ms | ⏳ |
| Tab 切换 → 内容可见 | 打点 | ≤ 120ms | 🚧 最大帧间隔 66.56ms；内容可见打点待补 |
| 内存稳定态 | Xcode / AS | ≤ 180MB | ⏳ |
| 包体（APK arm64 / ipa） | EAS 报表 | ≤ 32MB / ≤ 45MB | ⏳ |

顺手要看的四件事（纸面检查，1 分钟）：暗色下有没有亮带、低端机上工具条模糊是否可关、`now` 点是否落在曲线的真实位置、退化到 4 小时陈旧数据时有没有提示。

---

## 6. 风险登记

| 风险 | 触发信号 | 缓解 |
|---|---|---|
| 首次编译失败（版本漂移） | `expo install --fix` 后仍报 peer 冲突 | 以 `npx expo-doctor` 输出为准逐个修；不要手工降 SDK |
| Skia 2.14 API 与代码写法不一致 | `t=LinearGradient` props 报错 | 只用 `@shopify/react-native-skia` 2.14 文档；必要时退回 `react-native-svg` 画弧（弧只有一条路径） |
| 和风 v1 字段与预期不符 | `ScreenBundle.parse` 抛 ZodError | 用 `apps/bff/src/mappers.ts` 兜住（唯一改动点）；加 golden fixture 防回归 |
| 低端安卓掉帧 | 滚动 < 50fps | `deviceTier()` 关模糊；图表降到单层渐变；`FlashList` 替换普通列表 |
| 115 天等待：v7 停服（2027-08-01） | 和风公告 | 早已全量走 v1，无 v7 依赖 |
| 令牌被手改 | `tokens:check` 变红 | 生成物文件头已写「Do not edit」，CI 拦截 |

---

## 7. 本次交付包内容

```
day24-v0.1.0/
├─ AGENTS.md                ★ 给 CodeX 的工作手册（先读）
├─ README.md  HANDOFF.md  DELIVERY.md
├─ DESIGN.md                Native 规范原文
├─ docs/01…09              开发文档 + 本计划
├─ design/                 tokens.json（真源）· build-tokens.mjs · shoot.py · gallery.py · make-app-icons.py · 生成物
├─ prototype/index.html    可交互原型（零外链）
├─ mockups/                7 张效果图
├─ packages/contract, packages/core
├─ apps/bff, apps/mobile
├─ scripts/                lint-style.mjs · perf-gate.mjs · bundle-sample.ts
├─ .github/workflows/ci.yml
└─ 工程配置：package.json · pnpm-workspace.yaml · tsconfig*.json · .editorconfig · .env.example · .gitignore
```

**不含**：`node_modules/`、`.fonts/`（17MB 中文字体，截图用，见 §8）、`pnpm-lock.yaml`（由 P0-1 生成并提交）。

---

## 8. 环境备忘

- 截图/图标脚本需要 `playwright`（`python3 -m playwright install chromium`，**不要加 `--with-deps`**，非 root 会失败）。
- 中文截图需要系统字体：`mkdir -p ~/.fonts && cp NotoSansSC.ttf ~/.fonts/ && fc-cache -f`。
- 沙箱里的 Node 20 跑不了 Expo SDK 58；本机 `npm run ci` 用的是 `tsx`（已在 devDependencies）。

- 2026-12-22 P1 产品走查整改：✅ 设置、城市、日出日落、法律及诊断页滚动视口纳入顶部安全区；✅ 底栏滑块同向拖动并按最近标签吸附，Android 双向实测及原型点击/拖动通过；🚧 氛围层 Android 半尺寸位图和玻璃目标切换释放，15 分钟 PSS 均值 362.3 MiB（原 407.0 MiB），260 MiB 预算未达成。60 项 CI、5 项移动端测试及移动端类型检查通过。

- 2026-12-22 后续：✅ 修复旧默认香港与海口的城市 ID 冲突，兼容已保存城市及旧离线快照；Android 覆盖安装后确认香港、海口同时收藏并重启恢复香港天气。新增 2 项回归测试；🚧 静态图表替换试验的内存收益不稳定，恢复 Skia，扩充内存分类采样。

- ✅ 原生 x86_64 模拟器 Release 构建和 6 分钟内存对照完成，末次 PSS 204.4 MiB（历史 ARM 转译 351.9 MiB）；模拟器 260 MiB 短时负载通过，物理 ARM 真机长时预算继续待测。
- 2026-12-22 走查整改：✅ 底栏未选中状态保持完整可读性并补充读屏选中提示；三主屏城市名使用已保存选择；接入 Open-Meteo 全球城市搜索并保留本地降级，空白搜索返回空数组。当前源码的 x86_64 与 ARM64 Release 构建均通过，最终 x86_64 包 Maestro Android 全流程通过，iOS Hermes 导出通过；67 项仓库测试、5 项移动端测试和移动端类型检查通过。清单见 `docs/16-v0.2.3-review-remediation.md`。
- 2026-12-22 产品详情走查：✅ 修复日落后次日日出语境、日均降水单位、多预警可达性、预警加载/失败状态及空气弹层小屏滚动；提醒按钮改为明确禁用态。72 项仓库测试、5 项移动端测试、完整 Maestro 与日落后/失效 ID/小屏大字号专项通过，双架构候选包构建成功。⛔ 通知能力、生产 Worker、正式签名和实体机验收未满足，本轮未提交、未推送、未发布。清单见 `docs/17-v0.2.3-detail-review.md`。
- 2026-12-22 日出提醒补齐：✅ 本地通知未来 14 次调度、主动权限申请、拒绝兜底、关闭、持久化、前台与城市切换重排、通知深链和隐私说明完成。75 项仓库测试、10 项移动端测试、完整 Maestro、系统拒绝授权、14→0 闹钟、应用与模拟器系统重启、城市切换通过；短时探针确认通知展示及点击 `/sun`。🚧 iOS 与 ARM64 实体机通知和系统重启恢复待设备验证，本轮源码提交并推送，候选包不发布。
- 2026-12-23 Dock 动效整改：✅ 按规范恢复 250ms `withSpring`，从动画当前位置接续拖动，加入速度吸附、连续图标/文字反馈与同向主屏转场；搜索按压、减少动态效果和原型手势同步完成。80 项仓库测试、移动端类型检查、完整 Maestro、ADB 双向拖动/回弹/轻扫、搜索和深色状态通过，原型 Playwright 无控制台错误。模拟器同脚本单轮慢帧 67.4%→63.1%，绝对慢帧仍高，需实体机复测，不能据此宣称帧率达标。
- 2026-12-23 v1.1.0 远程推送：✅ 契约、BFF 订阅/退订/5 分钟 cron、降雨状态机、预警去重升级、静默与预算、Expo 票据/回执、KV 读取故障容错、设置页双开关与通知深链完成；✅ 彩云套餐缺少分钟降水，改为 Open-Meteo `minutely_15` 真实 15 分钟粒度兜底并部署 Worker（`860ed427-dea7-49d4-aeb5-0562851e0f84`）；162 项仓库测试、38 项移动端测试、TypeScript、Debug/Release Manifest 合并、Android Hermes 导出与线上真实 bundle 研判通过。🚧 真实系统推送未验收：缺 EAS projectId、Android `google-services.json`、iOS APNs 与 Worker `PUSH_ADMIN_KEY` / `EXPO_PUSH_ACCESS_TOKEN`；早报（F-31）与每类阈值设置未实现。清单见 `docs/22-push-notifications.md`。
- 2026-12-23 走查修正：✅ 今日最高以日预报为口径，逐时只剩尾部时段时显示「今日最高 31°」，不再把夜间时段误标为最高；✅ 生活建议移除彩云原始分值并修正「较不适宜 / 较易发 / 不易发」语义反转；✅ 12 小时制统一中文时段（早上 / 中午 / 下午 / 晚上 / 凌晨），修复 Android 英文 AM/PM；✅ 来源署名与城市副标题修正断词和时区占位，全局文本去掉 Android `balanced` 导致的词内换行，城市搜索补「正在查找」等待态；✅ 模拟器（Android 16 / 1080×2400）浅深色、12 小时制、底栏点击 / 横滑 / 按压、三主屏底部避让与日出页实拍复核。162 项仓库测试、移动端类型检查、9 套 38 项 Jest 通过；已随 v1.1.0 提交。
- 2026-12-24 当前现象口径统一：✅ 新增 `weather-semantics.ts`，把有效降水阈值统一为 `0.2 mm/h`，彩云 / Open-Meteo / MET / NWS 映射与融合层、短时描述、降雨推送共用同一阈值与现象升级规则；修复雨夹雪 / 雷雨落成 `none`、短时「当前有…」误用两小时峰值的问题；生产抽查发现「实况小雨 + 短时序列首点为 0」的反向不一致，已用实况强度回填短时第 0 点并统一重写描述；162 项仓库测试、移动端类型检查与 9 套 38 项 Jest 通过；已部署 Worker（`76b3aeec-3b2c-47aa-8f4b-91234f8db2de`）并完成北京 / 上海 / 雅加达 / 西雅图 / 波哥大 / 悉尼生产响应核对。
- 2026-12-24 日级预报口径统一：✅ `reconcileDayForecast` 收口日级 `condition / pop`：单源「小雨 + 0%」视为概率缺测并采用其他来源有效概率；融合后高降水概率或达到阈值的降水强度会按来源权重升级主源干现象；最终不再输出「小雨 0%」。162 项仓库测试通过；已部署 Worker（`860ed427-dea7-49d4-aeb5-0562851e0f84`），生产复核伦敦 12-26（小雨 0%→56%）、纽约 12-25（少云 87%→雪 87%），北京 / 上海 / 广州 / 新加坡未复现降水现象配 0%。
- 2026-12-24 v1.1.0 代码审查与发布：✅ 复核 `v1.0.0..2f94aee` 全部 116 个文件的 BFF、客户端、Android 原生与推送链路，未发现阻塞启动/构建/天气主流程的缺陷；✅ `npm run ci` 162 项测试、移动端 9 套 38 项 Jest、移动端 TypeScript 通过；✅ 生成 `1.1.0 (10)` arm64 体验 APK 并创建正式 GitHub Release。评审记录见 [`23-v1.1.0-code-review.md`](23-v1.1.0-code-review.md)。
- 2026-12-24 quiet-today 对齐与 v1.1.0 发布记录合并：✅ 合并 `main`（`82cf570`）并解决 `CHANGELOG.md` 冲突，保留已发布 1.1.0 记录、本分支改动单列「未发布」；✅ 重新生成令牌生成物并同步 README、架构、数据层、性能、推送与 BFF 文档中的过期版本 / Worker / 融合主次 / 测试数字；✅ `npm run ci` 全绿（176 项仓库测试、0 条 lint 警告、令牌与类型检查通过、一屏 17.0 KB 原始 / 3.30 KB gzip），移动端 TypeScript 与 9 套 38 项 Jest 通过。🚧 未部署生产 Worker、未打包 APK；真实推送与真机验收仍待后续。
- 2026-12-24 v1.2.0 版本升级与 APK 构建：✅ 版本统一为 `1.2.0 (11)`；✅ `npm run ci` 全绿（176 项仓库测试、0 条 lint 警告），移动端 TypeScript 与 9 套 38 项 Jest 通过；✅ 构建 `Day24-v1.2.0-build11-production-arm64.apk`（30,569,632 字节，SHA-256 `6B8063935E46C19FF4951B7E2CB758251DA48C1A3AB2B03214E1B91BD49E0097`），`aapt2` / `apksigner` / APK 内容校验通过。✅ GitHub tag `v1.2.0` 与 Release 已发布。
- 2026-12-24 补回生产已跑、main 缺失的观测与气压口径：✅ 已合并 PR #3（`ac0b523`）。霾/雾能见度上限、日最高与日现象对齐、HJ 633 补齐首要污染物、海平面气压订正与 `screen:v10` 已进入 `main`。生产拉萨气压与和风 5 分钟短时降水此前已在线上运行。
- 2026-12-24 Wave 1 审计整改：✅ R-01 刷新限流、恒时密钥比较、和风/Expo/UPA 8s 超时；✅ R-03 雾/霾与微量降水口径统一；✅ R-05 纽约 9 预警夹具纳入 6 KB gzip 门禁，详情走 `/v1/alert`；✅ R-08 国标 AQI≤50 清除首要污染物；✅ R-09/R-10 缺测 UV/云量与彩云生活指数不再冒充 UVI；✅ R-18 详情标注「海平面气压」。缓存键升至 `screen:v11`。`npm run ci` 210 项通过。🚧 未合并、未部署生产 Worker；`CLIENT_KEY` 与推送凭据仍待配置；Wave 2/3 未做。
- 2026-12-24 Wave 2 审计整改：✅ 已合并 PR #5（`8417954`）。R-06 定位时区改走坐标 IANA；R-07 国标缺失时标明「暂用美标」；R-11 METAR `10+` / 分数英里 / CAVOK；R-13 KV + Cache API + 过期先返回旧包再后台刷新，缓存键 `screen:v12`；R-16 可删任意收藏城并上移下移；R-17 日现象使用完整民用日逐时；R-19/R-20 减少动态、字体缩放上限、跨 Tab 预警铃与 44pt 轮播点；R-21/R-22/R-28 短时标题、日降水总量、阵风不低于风速。R-12 做了离屏 Skia 卸载与详情曲线懒挂载，**真机 15 分钟 PSS 复测仍待做**。HJ 633 估算国标仍待产品拍板。
- 2026-12-24 Wave 3 代码整改：✅ R-14 订阅键保持 SHA-256，可选 AES-256-GCM 静态加密与订阅鉴权；✅ R-15 KV 全量翻页、租约锁、8 秒超时与死信计数；✅ R-23 SO₂ 24 小时 IAQI 延伸到 500，并标明当前管道只有 1 小时读数；✅ R-24 AQI≥100 的安静空气建议与地点时区周末通勤措辞；✅ R-31 冒烟脚本去掉空气卡过期的「好」；✅ R-32 东亚/北欧权重框缘 1.5° 线性过渡。🚧 未合并、未部署生产 Worker。效果图未重出。R-02 / R-12 真机浸泡 / R-25 / R-26 / R-27 / R-29 / R-30 仍待外部条件。
- 2026-12-25 Liquid Glass 界面重做：✅ `regular` / `clear` 材质、Skia 高光与内发光、按压放大、标签栏透镜、分段控件、开关与弹层已接到全部主屏；v1.2.1 的启动口号、通知中心、轮播提示、天气分析分享与数据源署名保持不变。🚧 真机与效果图重出仍待后续。
- 2026-12-25 Liquid Glass 真机问题修复：✅ 标签栏 / 分段 / 开关 / 滑条 / 弹层拖动改为 worklet 安全调用，`lgSpring` 与夹取函数补 `'worklet'`，JS 回调一律 `runOnJS`，零宽与 NaN 有守卫；✅ 玻璃改为超薄面纱 + 对角镜面边缘，去掉乳白叠层；✅ `lgAccent` 等交互色改回 Day24 金棕主题。🚧 真机滑动与效果图重出仍待后续。
- 2026-12-26 P0 审计整改（已提交并推送 `main`：`508f681`；CI 证书指纹解析修复：`3b298fd`）：✅ **P0-3 降水/温度单位契约**：契约明确 `mmPerHour` / `precipMm` 固定为毫米（mm/h 或 mm），BFF 和风/彩云/Open-Meteo/MET/NWS mapper 与 `weather-fusion`/`weather-semantics` 去掉 `/25.4` 与 `*25.4` 双重换算（NWS inch 上游统一转 mm），缓存前缀 `screen:v13`、客户端快照 key `day24.snapshots.v3`；客户端新增 `formatPrecipRate`/`formatPrecipAmount`（inch 2 位小数），`noticeTicker` / `weatherAnalysis` / `insights` 温度阈值与温差阈值统一先换算摄氏再比较；✅ **P0-1 固定上传签名**：`build.gradle` 支持 `DAY24_UPLOAD_*` 环境变量启用 `signingConfigs.upload`（缺省回退 debug 并 `logger.warn`），`android-apk.yml` 支持 `RELEASE_KEYSTORE_*` Secrets、输出 `signer_sha256` 并在 debug 回退时发 `::warning::`；本地已生成仓库外 keystore；`:app:assembleRelease` 真实构建出 `CN=Day24 Upload` 签名 APK（SHA-256 `802a45…9f3c`），`:app:signingReport` 验证设环境变量时 release→upload、未设时回退 debug，并对两份不同未签名包体独立 `apksigner` 签名确认证书 SHA-256 完全一致（第二次完整 `assembleRelease` 重编原生库时命中第三方 reanimated 在 Windows 260 字符路径限制，与签名配置无关）。✅ **P0-2 客户端与部署准备**：BFF base URL 去尾斜杠 + `EXPO_PUBLIC_BFF_FALLBACK_URL` 主备自动切换（网络错误/超时/5xx 切换，4xx/主动 abort 不切）；错误页文案改为「网络连不上天气服务，请检查网络连接或稍后重试」；`wrangler.toml` 写入自有域名 `[[routes]]` 注释模板。验证：`npm run ci` 全绿（249 项 node 测试）、移动端 Jest 19 套 72 项通过（`apps/mobile/package.json` 补 `modulePaths` 兼容 pnpm 隐藏提升）。🚧 外部依赖未完成：GitHub Secrets 已写入，Android CI 上传签名与证书指纹解析已验证、生产 Worker 未部署新代码、自有域名未绑定且大陆三网直连未验证。
- 2026-12-26 HyperOS 大屏与多窗口源码整改：✅ 解除方向锁定并启用可调整窗口；按当前窗口、字体缩放和 Safe Area 计算布局；主 Tabs 增加 Navigation Rail，今日/逐时/预报/设置接入双栏，独立路由不再错误预留 Rail；保留三主屏挂载并暂停离屏动效；按钮、列表、分段、开关与导航补 hover/focus/pressed；弹层补系统返回、Escape、无障碍 Escape 和背景关闭。✅ 修复 Expo Manifest 插件外层包装问题，实际 prebuild 生成合法 `manifest` 且方向/多窗口配置正确；prebuild 覆盖的既有签名、资源与构建设置已备份后恢复。✅ 原型同步响应式规则，重出 5 张手机图和 4 张平板/横屏图，新增 4 图已人工查看。验证：`npm run ci` 249 项、移动端 21 套 83 项 Jest、移动端 TypeScript、`git diff --check` 全绿。🚧 未构建或安装新 APK，未执行 Maestro；旋转、折叠、分屏、浮窗、键盘/鼠标、系统手势、状态连续性、常驻内存及 iOS 设备验收均待做，不能据此宣称 HyperOS L1 全量合规。条款与边界见 [`24-hyperos-large-screen.md`](24-hyperos-large-screen.md)。本轮未提交、未推送、未部署。
- 2026-12-26 界面与状态走查：✅ 预警详情补齐 404 终态、正文加载、正文缺失、失败重试与旧请求取消，并按数据地点时区显示发布与失效时间。✅ 数据说明页统一城市更新时间、设备查询时间与 12/24 小时制。✅ 日出提醒按钮改用读屏开关语义，极昼与极夜分别说明无法安排提醒，并补齐开启与关闭文案。✅ 设置页关于区区分信息、书册、文件与分层图标。✅ 原型按样本时钟联动状态栏、紫外线、通勤、逐时当前点与日出三阶段，提醒栏移出滚动区，320 像素快捷入口改两列，短横屏底栏渐隐 96 像素，底栏胶囊按实际宽度定位并支持拖动。验证：`npm run ci` 258 项测试全部通过，lint 0 条警告，性能门禁通过；移动端 Jest 25 套 99 项与 TypeScript 通过；原型审计覆盖 320、393、1280 与 852×393，25 张审计截图无控制台错误和横向溢出，9 张正式效果图已重出。🚧 `adb devices` 为空，未执行真机、模拟器与 Maestro，不宣称 HyperOS L1 验收完成。⚠️ 发布构建仍缺随包提供的完整第三方许可证清单，正式商业发布前必须补齐并完成法务确认。
- 2026-12-27 全面走查与 1.2.3 构建：✅ 修复定位同城收藏坐标覆盖、城市迁移后旧快照复用、英文 NWS 预警通用回退、搜索响应 `{}` 误判、预警详情 404 回退旧摘要、移除当前城市保留定位授权、极昼/极夜旧日出提醒清理。✅ 补齐 BFF 搜索简繁/拼音/英文别名、城市过滤、25 km 同城归并、本地精确命中短路与客户端 Zod 校验；新增 `queries.test.ts`、`catalog.test.ts` 与预警建议夹具测试。✅ `npm run ci` 267 项测试、lint 0 警告、性能门禁通过（一屏 2.87 KB gzip、纽约 9 预警 5.21 KB gzip）；移动端 31 套 183 项 Jest、TypeScript 与 `git diff --check` 通过；生产 BFF 四城市只读搜索实测 200 且缓存 300 秒。✅ 构建 `Day24-v1.2.3-build14-arm64-latest.apk`（50,559,578 字节，SHA-256 `0C1FA0F8FD71AB4D1DB6D836D023D94D0FDA4D35A4801A198916B8A02230C256`），包名/版本/ABI/min-max SDK/v2 debug 签名及最新 JS 包校验通过。🚧 局域网设备的无线调试处于配对端口阶段，缺少手机端 6 位配对码，最新包未安装，真机走查、Maestro、HyperOS L1、远程推送凭据、iOS/iPad 与第三方许可证清单均未完成；M5 出口保持开放。
