# AGENTS.md · 给 CodeX 的工作手册

> 你接手的是一个**已经有完整设计与骨架**的天气 App 仓库（廿四时 / Day24）。
> 先读这一页，再读 [`docs/09-dev-plan.md`](docs/09-dev-plan.md)（当前进度 + 任务队列），最后按任务队列从上往下做。

---

## 1. 一句话现状

设计侧（规范 / 令牌 / 效果图 / 可交互原型 / 文档）全部完成。
工程侧已超过 M0：契约、核心算法、多源 BFF、App 全部屏幕与 CI 门禁都在仓库里，`npm run ci` 全绿。
Android 独立 APK 曾在模拟器与实体机运行；iOS 真机仍未验收。当前进度以 [`docs/09-dev-plan.md`](docs/09-dev-plan.md) 为准。`main` 已合并 Wave 2 PR #5（`8417954`，缓存键 `screen:v12`）。生产 `CLIENT_KEY`、推送凭据（含 `PUSH_TOKEN_ENCRYPTION_KEY`）与生产 Worker 部署仍待后续。

---

## 2. 环境

| 要求 | 值 |
|---|---|
| Node | **≥ 22.13**（Expo SDK 58 硬要求；Node 20 会直接失败） |
| 包管理器 | pnpm 9（`packageManager` 已锁定；`corepack enable` 即可） |
| 移动端 | Xcode 16+ / Android Studio（真机或模拟器都行；**Skia 与 Reanimated 必须 dev build，Expo Go 跑不起来**） |
| Python | 3.11+（只用于 `design/*.py` 的截图与图标生成，非必需） |

```bash
corepack enable
pnpm i                                  # 第一次会生成 pnpm-lock.yaml —— 请提交它，然后把 CI 里的
                                        # pnpm install --no-frozen-lockfile 改回 --frozen-lockfile
cd apps/mobile
npx expo install --fix                  # 仓库里写的是 2026-12 基线版本，按当前 SDK 再对齐一次
npx expo run:ios                        # 或 npx expo run:android
```

数据源默认是真实 BFF（`EXPO_PUBLIC_PROVIDER=bff`）。先起 BFF（见 `apps/bff/README.md`），再配置 `EXPO_PUBLIC_BFF_URL=http://<内网IP>:8787`。
本地 mock 只允许开发环境显式设置 `EXPO_PUBLIC_PROVIDER=mock` 预览天气动效，生产构建禁止用 mock 替代真实请求。

---

## 3. 仓库地图（改哪里）

```
DESIGN.md                 Native 规范原文 —— 一切视觉争议以此为准
docs/01…08                技术路线 / 架构 / 设计系统 / 页面规格 / 数据层 / 性能 / 排期 / 发布
docs/09-dev-plan.md       ★ 当前进度 + 任务队列（每完成一项就更新那张表）
HANDOFF.md                人类向交接说明（现状 / 已验证命令 / 环境坑）
design/tokens.json        ★ 令牌唯一真源 → 生成 tokens.css / tokens.ts / App 内 tokens.ts
design/build-tokens.mjs   令牌构建器（--check 用于 CI）
design/*.py               效果图与 App 图标的可复现脚本
prototype/index.html      可交互原型 = 视觉验收基准（与 App 同源令牌）
mockups/                  效果图（7 张）
packages/contract/        zod 契约：BFF ⇄ App 单一真源
packages/core/            纯函数：太阳位置/日出日落/曲线数学（有单测）
apps/bff/                 Cloudflare Worker：5 路数据 → 一屏一响应
apps/mobile/              Expo App：app/（路由）+ src/（design/components/features/data/lib）
scripts/                  lint-style.mjs（设计门禁）· perf-gate.mjs（性能门禁）
```

---

## 4. 四条硬规矩（违反即返工）

1. **颜色 / 圆角 / 字号只能来自 `design/tokens`。** 源码里出现 `#RRGGBB`、`rgba(`、`borderRadius: 14`、`fontSize: 16` 会被 `npm run lint` 拦下。唯一例外：`src/design/tokens.ts`（生成物）与 `src/design/elevation.ts`（阴影解析器）。
2. **每屏必须画 `<Atmosphere variant>`**（quiet / scenic / warm）。顶部冷雾 + 单一暖光晕是风格签名，lint 会查。
3. **内容面板不做实时模糊。** 只有浮空 chrome（工具条、标签栏、弹层）允许 `BlurView`，且半径由 `src/lib/deviceTier.ts` 决定。低端安卓上整屏模糊一帧吃掉 6–10ms，这是本项目最贵的错误。
4. **单位换算只在 `apps/bff/src/mappers.ts` 做一次**，客户端只格式化。上游每个数值都自带 `unit` 字段，换算必须以它为准。

其它不要做：别手改 `design/tokens.ts`（改 `tokens.json` 后跑 `npm run tokens`）；别把 Skia 升到 3.x；别给「今日」屏加逐小时行列表（必超 852pt）；别引外部字体/CDN（预览沙箱无网络）。

---

## 5. 每次改完都要跑的验证

```bash
npm run ci        # = tokens:check → typecheck → test → lint → perf:gate，全绿才算完成
```

单项：

| 命令 | 查什么 |
|---|---|
| `npm run tokens:check` | 令牌生成物是否过期（含 `apps/mobile/src/design/tokens.ts`） |
| `npm run typecheck` | `packages/core`、`packages/contract`、`apps/bff` 三个 tsc |
| `npm run test` | 单测：太阳算法 / 曲线数学 / 契约 / 映射 / 融合 / 推送 / 刷新限流 |
| `npm run lint` | 设计约束门禁 |
| `npm run perf:gate` | 令牌同步 + 一屏与纽约 9 预警最坏响应体积（预算 6 KB gzip）+ 首屏请求数 |

App 与移动端的类型检查需要装完依赖：`cd apps/mobile && npx tsc -p tsconfig.json --noEmit`。

---

## 6. 当前优先事项

1. 先读 [`docs/09-dev-plan.md`](docs/09-dev-plan.md) 的进度表，不要按 2026-12-20 的「真机未跑起来」行动。
2. 合并并部署 Worker 前，确认生产仍未配置 `CLIENT_KEY` 时普通 `/v1/screen` 保持开放；完整强制客户端密钥需要先发布带 `EXPO_PUBLIC_CLIENT_KEY` 的安装包。生产开启真实推送前配置 `PUSH_TOKEN_ENCRYPTION_KEY`。
3. 真机 / Maestro / iOS 验收仍按 `docs/09` 任务队列继续，不要把未跑过的步骤写成已完成。

---

## 7. 交付标准（DoD）

- `npm run ci` 全绿；新增逻辑必须有单测（纯函数放 `packages/core`，映射放 `apps/bff`）。
- 视觉改动必须**同时**更新 `prototype/index.html`（它是验收基准）并重出对应 `mockups/*.png`（`python3 design/shoot.py`）。
- 动过令牌就跑 `npm run tokens`，并确认原型里的注入也一起更新。
- 每完成一个任务，更新 `docs/09-dev-plan.md` 的进度表（`✅ / 🚧 / ⏳`）与 `docs/07-roadmap.md` 的里程碑状态。
