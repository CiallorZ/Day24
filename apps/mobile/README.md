# apps/mobile · 廿四时 / Day24

Expo SDK 58（RN 0.88 / React 19.3 / 新架构）+ TypeScript strict + Expo Router。
所有视觉来自 `src/design/tokens.ts`（由 `design/tokens.json` 生成，勿手改）。

## 跑起来

```bash
# 仓库根
pnpm i                     # 或 npm i（monorepo 用的是 workspaces）
cd apps/mobile
npx expo install --fix     # 把依赖版本对齐到当前 SDK —— 本仓库写的是 2026-12 的基线
npx expo run:ios           # 或 run:android（Skia / Reanimated 必须走 dev build，不能用 Expo Go）

# 数据源默认真实 BFF；本地开发可先起 Worker 或显式用 mock 预览动效：
#   cd apps/bff && pnpm dev
#   cd apps/mobile && EXPO_PUBLIC_BFF_URL=http://<你的内网IP>:8787 npx expo run:ios
#   EXPO_PUBLIC_PROVIDER=mock npx expo run:android   # 仅开发环境
```

## 目录约定

```
app/                    路由（Expo Router）。路由文件只做 re-export，逻辑在 features/
  (tabs)/index|hourly|week.tsx   三个主 Tab
  sun / cities / settings        详情与模态
src/
  design/               tokens（生成物）、theme（外观解析）、typography、icons、elevation
  components/           设计系统原语：面板、行、大数字、分段控件、chrome、图表
  features/<screen>/    屏幕实现，一屏一目录
  data/                 provider 接口 + mock/bff 实现、TanStack Query、zustand 设置
  lib/                  format（所有文案）、now（唯一的「现在」）、deviceTier、haptics
modules/day24-glass/   Android 原生局部玻璃，Expo 自动链接；JS 与无障碍仍由 RN 负责
e2e/                    Maestro 冒烟流程
```

## 三条不能破的规矩

1. **颜色 / 圆角 / 字号只能来自 `design/tokens`。** `npm run lint` 会扫描源码，出现 `#RRGGBB`、`borderRadius: 14`、`fontSize: 16` 直接失败。
2. **每屏必须画 `<Atmosphere>`。** 顶部冷雾 + 单一暖光晕是风格签名，不是装饰。lint 也会查。
3. **数值单位由 `bundle.units` 决定，换算只在 BFF 做一次。** 客户端只格式化，不做数学。

## 性能开关

`src/lib/deviceTier.ts` 决定「真玻璃 / 合成玻璃」：只有浮空 chrome（工具条、标签栏、弹层）在 high 档才开 `BlurView`，内容面板永远是半透明 + 白边 + 阴影的合成玻璃。低端安卓上整屏模糊会一帧吃掉 6–10ms，这是本项目最贵的错误。

## 远程降雨与预警推送

设置页「消息推送」提供降雨提醒与天气预警两个独立开关。只有用户主动开启时才申请通知权限、获取 Expo Push Token 并向 BFF 登记；App 启动、回到前台和切换城市时同步已有偏好，撤回权限或缺少必要配置时会关闭本地偏好并尝试退订。

配置要求：

1. **Expo 项目 ID**：`EXPO_PUBLIC_EAS_PROJECT_ID`、`Constants.easConfig.projectId` 或 `app.json` 的 `expo.extra.eas.projectId` 任一可用。未配置时设置页明确显示「尚未配置推送服务」，不伪装成功。
2. **Android FCM**：将 `google-services.json` 放到 `android/app/google-services.json`（Git 忽略，禁止提交）。Gradle 仅在文件存在时应用 `com.google.gms.google-services`，缺少时返回 `missing-firebase-config` 并关闭开关。
3. **iOS APNs**：通过 Expo / EAS 配置 APNs 凭据，bundle identifier 为 `app.day24.mobile`。
4. **Worker**：推送路由与 5 分钟 cron 已部署；按 [`apps/bff/README.md`](../bff/README.md) 与 [`docs/22-push-notifications.md`](../../docs/22-push-notifications.md) 配置 `PUSH_ADMIN_KEY` / `EXPO_PUSH_ACCESS_TOKEN` 后会自动生成新版本。

Android 渠道 `day24_rain`（静音、无震动）与 `day24_alerts`（高重要度、默认声音与震动）在开启时创建；通知图标与品牌色 `#B4791F` 已写入 `app.json` 与原生资源。`setNotificationHandler` 仅对预警类前台通知播放声音，本地日出提醒与降雨提醒保持安静。

BFF 在彩云不返回分钟降水时使用 Open-Meteo `minutely_15` 真实数据兜底；短时降水卡会按 `stepMinutes` 自动调整坐标轴，并在 15 分钟粒度下显示「按 15 分钟粒度预估，适合看趋势」。

通知深链只接受 `day24://sun`、`day24://hourly` 与 `day24://alert/<安全编码 ID>`，其他 URL 忽略。实现见 `src/data/pushNotifications.ts` 与 `app/_layout.tsx`。

## 验证

```bash
npx tsc -p tsconfig.json --noEmit
npm test -- --runInBand
```

当前基线：4 个测试套件、21 项 Jest 通过；推送相关覆盖权限时机、项目 ID 回退、Android 双渠道、旧 Token 回退、缺少 FCM 配置、退订失败与深链白名单。

## 构建产物

Android 开发预览由 `assembleRelease` 产出。Release 签名规则：`android/app/build.gradle` 在设置了 `DAY24_UPLOAD_STORE_FILE` 且文件存在时使用固定 `upload` 密钥；本地未设置时回退 `debug.keystore`（仅开发调试用，签名每次机器/重建都可能不同）。Android 13+ 的局部 AGSL 玻璃在 `modules/day24-glass` 中实现；API 31–32 及低内存设备沿用原有降级。远程通知配置要求在构建前放入 `google-services.json` 并设置 Expo projectId。

固定上传签名环境变量（keystore 与密码绝不入库）：

| 环境变量 | 说明 |
|---|---|
| `DAY24_UPLOAD_STORE_FILE` | keystore 文件绝对路径 |
| `DAY24_UPLOAD_STORE_PASSWORD` | keystore 密码 |
| `DAY24_UPLOAD_KEY_ALIAS` | 别名（默认 `day24-upload`） |
| `DAY24_UPLOAD_KEY_PASSWORD` | key 密码（默认等于 store 密码） |

手动打 arm64 正式体验包：在 GitHub Actions 运行 `.github/workflows/android-apk.yml`（仅 `workflow_dispatch`）。配置好仓库 Secrets `RELEASE_KEYSTORE_BASE64`、`RELEASE_KEYSTORE_PASSWORD`（可选 `RELEASE_KEY_ALIAS`、`RELEASE_KEY_PASSWORD`）后，每次 CI run 产出的 APK 证书 SHA-256 完全一致，可互相 `adb install -r` 覆盖安装并保留常用城市；未配置 Secrets 时回退临时 debug 签名并在日志/摘要里给出 `::warning::`（此类包无法互相覆盖安装）。workflow 额外支持可选 `api_fallback_url` 输入（写入 `EXPO_PUBLIC_BFF_FALLBACK_URL`），供主域名网络不可达时自动切换备用域。

> **旧 debug 签名包迁移提示**：历史 CI / 本地包各自使用不同的一次性 debug keystore，彼此之间签名已不一致。首次换用固定上传密钥包时，仍有一次 `INSTALL_FAILED_UPDATE_INCOMPATIBLE`：请先在旧包「城市」页截图记录常用城市（或导出设置），卸载旧包后安装新包；之后所有固定密钥包都能直接覆盖升级、保留数据。
