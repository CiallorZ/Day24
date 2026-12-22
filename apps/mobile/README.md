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

# 数据源：默认 mock（零密钥）。要真数据就先起 BFF：
#   cd apps/bff && pnpm dev
#   cd apps/mobile && EXPO_PUBLIC_PROVIDER=bff EXPO_PUBLIC_BFF_URL=http://<你的内网IP>:8787 npx expo run:ios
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

## 构建产物

Android 开发预览由 `assembleRelease` 产出。当前 Gradle release 配置使用 debug 签名，适合内部体验，正式发布需配置独立签名密钥。Android 13+ 的局部 AGSL 玻璃在 `modules/day24-glass` 中实现；API 31–32 及低内存设备沿用原有降级。
