# 11 · v2 体验、数据与合规复核

最后更新：2026-12-22

本轮覆盖启动、今日视觉、智能提醒、底部导航、天气融合、权限和 Expo SDK 58。真机安装与新一轮帧率测试不在本轮执行范围内。

## 1. 关键改动

| 范围 | 实现 |
|---|---|
| 温度与首屏 | 主温度由 96pt 增至 116pt，单位同步增至 42pt；今日曲线、快捷操作与关注卡片顺序下移，底部预留完整导航空间 |
| 开屏 | 原生 Splash 与同背景应用过渡衔接，最少 850ms、最长 4500ms；读取快照并预取已选城市天气，结果共享同一个 QueryClient |
| 关注卡片 | 今日气温、明日有雨、天气提醒每 6.5 秒轮换，支持点选和横滑；正式预警优先，临近降水、空气和日间紫外线参与排序 |
| 手势与动效 | 底栏横滑切换三主屏，页面淡入淡出，天气区域点击重播，减少动态效果时停用自动轮换与非必要运动 |
| Liquid Glass | iOS 26+ 使用 `expo-glass-effect` 原生 GlassView，运行时同时检查编译能力与 API 可用性；旧 iOS 使用 BlurView，Android 使用合成玻璃 |
| 数据 | 彩云、Open-Meteo、CAMS 聚合；实况融合、7 日补齐、真实紫外线、阵风、露点和美标空气补充，保留独立兜底 |
| 合规 | 粗略定位、HTTPS、禁止系统备份、移除未使用通知权限、数据来源可点击署名、Open-Meteo 改造与商业许可说明 |

## 2. Code review 结论

| 发现 | 处理 |
|---|---|
| Expo Location 与依赖库会在合并时加入精确位置、旧版存储权限 | `plugins/withPrivacy.js` 同时过滤预构建声明并使用 `tools:node=remove` 阻止最终合并重新加入；以 Release 合并 Manifest 复核 |
| 预览 HTTP 配置扩大传输面 | 默认关闭明文流量，生产 BFF 必须显式配置 HTTPS 地址，密钥仅留在 Worker |
| 通知依赖声明了未使用权限 | 移除 `expo-notifications` 与 POST_NOTIFICATIONS，后续实现通知时再按功能申请 |
| 启动定位可能覆盖用户手动城市 | 仅处理已授权模式，异步返回后再次检查选择；手动选城会关闭自动定位模式 |
| 底栏可能遮住末尾内容 | 三主屏滚动底部统一使用 `scrollBottomInset + safeArea.bottom`，原型同步验证末尾可滚到底栏上方 |
| 后台提醒轮换成多余工作 | 仅在当前路由聚焦且 App 前台时轮换，系统减少动态效果开启时停止自动轮换 |
| 原生手势回调更新 React 状态或路由 | 底栏与提醒卡片 Pan 手势显式使用 `runOnJS(true)`，避免 UI 线程直接调用 JS 业务函数 |
| 英制温差与摄氏度阈值混用 | 判断前统一换算为摄氏度，输出字段明确为 `temperatureSpreadC` |
| 0°/360° 风向不能算术平均 | 使用单位矢量加权，保持风向连续性 |
| 缺失污染物按 0 展示会误导 | 缺失项省略，彩云缺失的国标 AQI 不用美标或模型值冒充 |
| 数据源变化影响旧快照 | `sources` 与 `fusion` 均为可选契约字段，旧 bundle 和旧快照继续兼容 |

## 3. 数据源与融合算法

### 来源

- [彩云天气](https://docs.caiyunapp.com/weather-api/index.html)：本地实况、48 小时、逐日、分钟级降水、预警与国标空气数据。实况与预警优先。
- [Open-Meteo](https://open-meteo.com/en/docs)：汇聚 ECMWF、CMA、DWD、NOAA 等国家气象机构模型，补充露点、阵风、紫外线与逐日预报，并可独立生成整屏兜底。
- [Copernicus CAMS / Open-Meteo Air Quality](https://open-meteo.com/en/docs/air-quality-api)：补充逐时紫外线与美标 AQI、污染物。模型空气数据不能替代本地监测站。

### 取舍

1. 两源均可用时，温差不超过 3°C 才融合。温度与体感按彩云 75%、Open-Meteo 25% 加权，湿度、气压、云量和风速按 80%/20% 加权。
2. 温差超过 3°C 时保留彩云实况并标记 `review`，避免把异常值平均成看似合理的数字。
3. 风向用单位矢量平均。露点、阵风与 CAMS 紫外线直接补齐，逐日按日期去重并扩展到实际上游返回天数。
4. Open-Meteo 失败时返回彩云单源；彩云失败时返回 Open-Meteo 独立兜底；两者均失败时客户端读取本地快照，最后才显示错误与重试。
5. 所有输出经过 `ScreenBundle.parse`。来源、融合置信状态与源温差写入 `insights.sources` 和 `insights.fusion`，诊断页可查看。

该算法提高完整性与异常识别能力，不等同于气象准确率认证。后续需要用观测历史做分区域回测，再调整权重。

### 许可

Open-Meteo 数据按 CC BY 4.0 署名，应用内经加权、去重和单位转换，来源链接与数据共同展示。免费接口面向非商业原型，商业发布前需要订阅或确认相应商业许可。速率限制、可用性与模型更新延迟见 [服务条款](https://open-meteo.com/en/terms)。

## 4. 隐私与数据安全

- 用户主动点击“允许并定位”后才申请前台权限。开屏不会弹出权限申请，只处理此前已授权且仍选择当前位置的模式。
- 优先读取 10 分钟内的系统缓存位置，过期后才进行 Balanced 前台定位。原始坐标只存在于本次内存，保存、地理编码和上传前取整到 0.01°。
- 手动选城会关闭自动定位模式。撤回系统授权后自动定位停止，已选城市仍可使用。
- 本地仅保存粗略城市、设置与最近三份天气快照，位于应用沙箱。Android 禁止系统备份。
- 最终合并 AndroidManifest 的第三方权限仅含 `INTERNET`、`ACCESS_COARSE_LOCATION`、`VIBRATE`，并设置 `allowBackup=false`、`usesCleartextTraffic=false`。AndroidX 自动生成的应用自有签名权限不涉及用户数据。
- 彩云密钥与可选客户端密钥只存在 Worker 环境，客户端 bundle 不包含私钥。生产天气传输使用 HTTPS。

## 5. SDK 与系统覆盖

| 平台 | 支持范围 | 本轮适配 |
|---|---|---|
| Android | Android 7+ / API 24，compileSdk 37，targetSdk 36 | 合成玻璃、粗略定位、安全 Manifest、Reanimated 与 Gesture Handler |
| iOS | iOS 16.4+，Xcode 26.4+ | iOS 16.4–25 使用 BlurView，iOS 26 及以上按运行能力启用 Liquid Glass |
| 辅助功能 | 系统减少动态效果、减少透明度、前台/后台状态 | 停用天气重播与自动轮换，降低透明效果，暂停非当前页面工作 |

依据 [Expo SDK 58 平台表](https://docs.expo.dev/versions/v58.0.0/)与 [GlassEffect 文档](https://docs.expo.dev/versions/latest/sdk/glass-effect/)。Windows 环境不能执行 iOS 原生编译，iOS 已完成 Hermes 导出，Xcode 编译和系统实机仍待验证。

## 6. 验证方式

```bash
npm run ci
cd apps/mobile && npx tsc -p tsconfig.json --noEmit
npx expo-doctor@latest
npx expo export --platform android
npx expo export --platform ios
npx expo prebuild --platform android --no-install
```

- 57 项单元测试通过，覆盖主源故障接管、独立兜底、正常融合、异常温差、风向、智能提醒优先级及原有契约。
- Expo Doctor 20/20 通过；Android 与 iOS Hermes 导出通过。
- Android arm64 Release 构建成功，APK 包含 `assets/index.android.bundle`（4,325,644 字节）。最终合并 Manifest 已移除精确位置、旧版存储与通知权限，权限与安全值符合第 4 节。
- Windows 验证副本使用短 CMake 暂存目录和临时 NDK 路径修正；本机依赖补丁未写入产品仓库。
- 原型 16 种天气、提醒自动轮换、底栏横滑、天气点击和末尾留白通过 Playwright 检查，`pageErrors: []`。
- 真实佛山融合响应返回 48 小时、7 日，彩云/Open-Meteo/CAMS 均可用，源温差 2.4°C，状态为 medium。

## 7. 保留风险

- 本轮没有重新测量真机帧率，既有转场慢帧与内存问题仍需专项验证。
- Liquid Glass 的运行分支需要 iOS 26/27 真机或模拟器检查，低系统回退也需覆盖。
- 启动预取在弱网下最多等待 4.5 秒，之后先展示快照并继续后台更新，不能承诺任何网络条件下都即时获得最新值。
- 多源融合尚需历史观测回测，生产部署还需 Worker HTTPS、配额监控与商业许可确认。
