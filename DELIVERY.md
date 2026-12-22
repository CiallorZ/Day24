# 交付说明 · 廿四时 Day24 v0.1.0（M0 骨架）

交接对象：**CodeX（继续开发 + 真机实测）** · 交付日期：2026-12-20

---

## 1. 这个包里有什么

| 类别 | 内容 | 状态 |
|---|---|---|
| 设计 | `DESIGN.md`（Native 规范原文）、`design/tokens.json`（451 个令牌，唯一真源）、生成物 `tokens.css` / `tokens.ts` | ✅ 完成 |
| 效果图 | `mockups/` 7 张（亮色 4 屏 3× + 暗色 1 屏 + 亮/暗画廊） | ✅ 完成 |
| 原型 | `prototype/index.html`：单文件、零外链、三 Tab、城市与空气弹层、亮暗切换、窄屏自适应 | ✅ 完成 |
| 文档 | `docs/01…08` 开发文档 + **`docs/09-dev-plan.md`（计划与进度，唯一需要不断更新的表）** | ✅ 完成 |
| 代码 | `packages/contract`（zod 契约）、`packages/core`（太阳与曲线纯函数）、`apps/bff`（Cloudflare Worker 聚合层）、`apps/mobile`（Expo App 全量屏幕） | ✅ 代码齐全，⏳ App 未上真机 |
| 门禁 | `scripts/lint-style.mjs`（设计约束）、`scripts/perf-gate.mjs`（体积/请求数）、`.github/workflows/ci.yml` | ✅ 全绿 |
| 图标识材 | `apps/mobile/assets/*`（`design/make-app-icons.py` 可复现，发布前建议设计重出） | ✅ 占位版 |

**当前交付**：GitHub v0.2.2 prerelease 提供 APK，源码由 Git 提交与标签对应。`npm run pack` 仅用于生成源码 ZIP 到系统临时目录，不会把压缩包或清单写入仓库。

依赖目录、构建目录、临时真机截图与 .env 均通过 .gitignore 排除，最新 Git 中已包含 `pnpm-lock.yaml`。

历史骨架说明见下文。

**历史初始交付不含**：`node_modules/`、`.fonts/`（17MB 中文字体，仅截图脚本用）。

---

## 2. 两分钟验证（不需要装 App）

```bash
corepack enable && pnpm i        # 或 npm i（根目录）
npm run ci
```

期望输出：

```
✓ tokens up to date
# tests 40  # pass 40  # fail 0
✓ 设计门禁通过（0 条警告）
✓ 一屏响应：7.3 KB 原始 / 2.00 KB gzip（预算 6 KB）
✓ 路由数 3，首屏请求数 = 1
✓ 性能门禁通过
```

再打开两个文件确认设计与代码同源：

```bash
open prototype/index.html          # 视觉验收基准
open mockups/gallery-light.png     # 效果图
```

---

## 3. 交给 CodeX 的第一步

1. 让它读 **`AGENTS.md`**（仓库约定 + 四条硬规矩 + 交付标准）。
2. 让它读 **`docs/09-dev-plan.md`**（当前进度 + P0…P6 任务队列，每项都有验收标准）。
3. 第一个任务是 **P0**：`pnpm i` → `npx expo install --fix` → `npx expo run:ios`，把 App 装上真机并跑 `maestro test e2e`。
   首次编译最可能报错的三处（以及改法）写在 `HANDOFF.md §4` 与 `docs/09 §3 P0-2`。

> 真机环境要求：**Node ≥ 22.13**、pnpm 9、Xcode 16+ 或 Android Studio。
> Skia 与 Reanimated 必须走 dev build（`expo run:*`），**Expo Go 跑不起来**。

---

## 4. 数据源

- 默认 `EXPO_PUBLIC_PROVIDER=mock`：**零密钥**，按纬度/日期/时刻生成形状合理的真实曲线，足以开发与视觉验收。
- 真数据：起 `apps/bff`（`npx wrangler dev`，需要和风 `PROJECT_ID` / `KEY_ID` / `PRIVATE_KEY_PEM`），再设 `EXPO_PUBLIC_PROVIDER=bff` + `EXPO_PUBLIC_BFF_URL`。
- 和风用的是 **v1 接口**（v7 天气预报 2027-08-01 停服、v7 空气质量 2026-06-01 已关），密钥只在 Worker secret 里。

---

## 5. 已知未完成（都写进了任务队列）

1. **App 未上真机**（本环境 Node 20 装不了 SDK 58 依赖）→ P0。
2. 三处 SDK 58 API 细节待首次编译确认：自绘 tabBar 的 `state.index` 映射、`expo-sqlite/kv-store` 导出形状、Skia 2.14 渐变 props。
3. 与真实上游联调：预警 / 空气质量 / 天文端点字段需控制台 API Explorer 核对（T-0.6）。
4. 视觉与效果图的像素级一致（SSIM）需真机截图才能算 → P1-1。
5. Sentry / EAS Update / 商店素材 → P6。
