# HANDOFF · 廿四时 Day24 当前状态（2026-12-24）

> 这份文件就是「接手入口」。上一位工程师停在哪里、什么验证过了、下一步该动哪个文件，都在这里。
> 设计规范看 [`DESIGN.md`](DESIGN.md)，架构看 [`docs/02`](docs/02-architecture.md)，排期看 [`docs/07`](docs/07-roadmap.md)。
> **要动手就按 [`AGENTS.md`](AGENTS.md)（约定）+ [`docs/09-dev-plan.md`](docs/09-dev-plan.md)（进度与任务队列）来做**，本文只负责讲清「现在是什么状态、哪里有坑」。

---

## 1. 一句话现状

**设计侧完成，工程侧已可运行**：`main` 为 `8417954`（已合并 Wave 2 PR #5，缓存键 `screen:v12`），版本 `1.2.0 (11)`，GitHub Release 已发布。Android 独立 APK 曾在模拟器与实体机 `2509FPN0BC` 运行；iOS 真机仍未验收。生产 BFF 已提供多源融合、和风 5 分钟短时降水与海平面气压。Wave 3 整改在本分支，尚未合并或部署。推送凭据、`PUSH_TOKEN_ENCRYPTION_KEY` 与生产 `CLIENT_KEY` 仍未配置。

---

## 2. 各部分状态

| 部分 | 状态 | 位置 |
|---|---|---|
| 设计规范 | ✅ 与线上原文逐字节一致 | `DESIGN.md` |
| 令牌（唯一真源） | ✅ 451 个变量，`--check` 通过；同时产出 CSS / TS / App 内 TS | `design/tokens.json` → `build-tokens.mjs` |
| 可交互原型 | ✅ 三 Tab、城市与空气弹层、亮暗切换、窄屏 autoFit、零外链 | `prototype/index.html` |
| 效果图 | ✅ 7 张（4 屏亮 + 1 屏暗 + 2 张画廊） | `mockups/` |
| 开发文档 | ✅ 8 篇（技术路线/架构/设计系统/页面/数据层/性能/排期/发布） | `docs/` |
| 契约 | ✅ zod，屏幕 / 推送契约均有单测 | `packages/contract` |
| 核心算法 | ✅ 太阳位置、日出日落（含极昼极夜）、曲线数学，均有单测 | `packages/core` |
| BFF | ✅ 多源聚合 + KV / Cache API + SWR + single-flight + 降级 + 换算 + 推送骨架；缓存键 `screen:v12` | `apps/bff` |
| App | ✅ 代码完整；Android 模拟器与实体机曾安装运行。iOS 真机与本轮真机复测未做 | `apps/mobile` |
| CI / 门禁 | ✅ tokens → typecheck → test → lint → perf:gate | `.github/workflows/ci.yml`、`scripts/` |

---

## 3. 已经验证过的（可以直接引用）

在这台机器上跑过并通过：

```bash
npm run tokens:check    # ✓ tokens 与 tokens.json 同步（含 apps/mobile/src/design/tokens.ts）
npm run typecheck       # ✓ packages/core · packages/contract · apps/bff 三个 tsc 全绿
npm run test            # ✓ 230 passed；0 failed
npm run lint            # ✓ 设计门禁通过（颜色/圆角/字号/氛围层/零外链）
npm run perf:gate       # ✓ 一屏 17.0 KB 原始 / 3.38 KB gzip；纽约 9 预警夹具 5.21 KB gzip（预算 6 KB）
cd apps/mobile && pnpm exec tsc -p tsconfig.json --noEmit  # ✓ 移动端类型检查
cd apps/mobile && npm test -- --runInBand                  # ✓ 12 suites / 47 tests
# 历史：Android 模拟器与实体机 2509FPN0BC 曾安装运行。本轮 Wave 3 未复测真机 PSS，也未跑 Maestro。
```

写测试时抓出的真 bug（都已修，值得记住）：

1. **风速换算**：上游每个数值自带 `unit`，按 m/s 硬乘 3.6 会把 14 km/h 变成 50.4 km/h。现在 `mappers.ts` 全部按 `unit` 判定。
2. **极昼/极夜判反**：用 `cos(lat)·cos(dec)` 判方向在南半球会反；改为「当地正午太阳高度 > 0 ? 极昼 : 极夜」。
3. **now 点被挤走**：往曲线里插一个点会改变整条线的 x 间距；现在 now 点按 `w·i/(n-1)` 定位，插入点不影响几何。
4. **`-0°`**：`Math.round(-0.5)` 得到 `-0`，界面上会显示「-0°」。`roundTemp` 里 `|| 0` 归一。
5. **查询串没 coerce**：`ScreenQuery` 的 lat/lon 来自 `URLSearchParams` 是字符串，原 schema 会 400。现在用 `z.coerce.number()`。

---

## 4. 下一步（按这个顺序做，不要跳）

仍待：配置生产 `CLIENT_KEY` 前先发出带 `EXPO_PUBLIC_CLIENT_KEY` 的安装包；生产开启真实推送前配置 `PUSH_TOKEN_ENCRYPTION_KEY`；部署 Wave 2/3 Worker。R-02、R-12 真机浸泡、R-25、R-26 独立 preview KV、R-27、R-29、R-30 仍待外部条件。

### 第一步：让 App 真的跑起来（半天）

```bash
# 需要 Node ≥ 22.13（SDK 58 的硬要求）+ Android Studio 或 Xcode + 真机/模拟器
pnpm i
cd apps/mobile && npx expo install --fix   # 仓库里写的是 2026-12 基线版本，按 SDK 再对齐一次
npx expo run:android                       # Windows 先走 Android，Skia / Reanimated 必须 dev build
# macOS 可改为 npx expo run:ios
```

第一次跑起来大概率要修这三处（都无法在本沙箱验证）：

- `app/(tabs)/_layout.tsx` 的 `Tabs` + 自绘 `tabBar`：`state.index` 与路由名映射若报类型错，改成 `(state.routes[state.index]?.name)` 再映射。
- `src/data/storage.ts` 里 `expo-sqlite/kv-store` 的默认导出：SDK 58 的导出形状是 `{ getItem, setItem, removeItem }`，若报错改成具名导入。
- `src/components/charts.tsx` 的 Skia `LinearGradient` / `RadialGradient` 子元素：2.14 的 API 是 `<Path>` 内嵌 `<LinearGradient start end colors positions>`，若报错对照 Skia 2.14 文档微调 props 名。

### 第二步：视觉对齐（M1 出口，3–5 天）

1. 打开 `prototype/index.html` 与真机截图并排，用 `docs/03 §9` 的视觉回归方法逐屏比。
2. 差异一定集中在这几处：`Atmosphere` 的光晕位置与透明度、面板 `glass` 的透明度、`Figure` 的基线与字距。**只调令牌或那三个组件，不要在屏幕里打补丁**。
3. 建议补 `design/visual-diff.py`（SSIM ≥ 0.97 作为出口条件）。

### 第三步：M1 剩余项

- [ ] `Storybook`（RN）：11 个原语各自一页，方便设计与工程共同确认
- [ ] 把 `buildBundle` 从 `apps/bff/src/index.ts` 挪到 `bundle.ts`，并为「逐时挂掉仍返回实况」写降级测试
- [ ] T-0.6：控制台 API Explorer 核对预警 / 分钟级降水 / 天文端点字段，改 `PATHS` 与 `mappers.ts`
- [x] 通知（`expo-notifications`）：✅ 本地日出提醒；✅ 远程降雨/预警推送的契约、BFF 订阅与 5 分钟 cron、按步长换算的降雨状态机、设置开关、Android 渠道与深链完成；✅ Open-Meteo `minutely_15` 兜底彩云缺失的分钟降水；✅ Worker 已部署（`d35cfb14-a665-4d35-b92a-eaa5d03b05ac`），143+21 项测试通过；🚧 真实系统送达待 EAS projectId、FCM/APNs 与 Worker 推送 secrets（`docs/22-push-notifications.md`）
- [ ] 城市页：定位授权（`expo-location`）与「最多 12 城」上限
- [ ] 雷达图与小组件（M4/M5，`docs/04` 有规格，暂不实现）

---

## 5. 环境坑（都踩过了，别再踩）

| 坑 | 结论 |
|---|---|
| 沙箱 Node 20.20.2 | 不支持 `--experimental-strip-types`；测试统一用 `tsx --test`（已装 devDep）。SDK 58 需要 Node ≥ 22.13 |
| `playwright install chromium --with-deps` | 非 root 会失败；去掉 `--with-deps` 即可 |
| 中文渲染 | 需要 `/home/user/.fonts/NotoSansSC.ttf`；原型内**禁止外链字体**（预览 iframe 无网络） |
| bash 嵌套花括号 `mkdir -p {a,{b}/c}` | 不可靠，会生成字面量目录名；一律显式分步 `mkdir -p` |
| 生成器三坑 | `ref.*` 必须留 `var()`；点号不得进变量名；`duration` 需特判 ms |
| 原型 CSS 变量 | BEM 大写变量名生成器不产出 → 一律小写连字符 |
| 早期「today 用行列表」方案 | 必超 852pt；today 只保留 hero + 曲线 + 四宫格 + 单行面板 |
| `body{zoom}` 做窄屏适配 | 会让设备框定位与截图错乱；已改 `.d` 上的 `transform:scale()` + root 尺寸回填 |

---

## 6. 命令速查

```bash
npm run tokens          # 改完 tokens.json 后重新生成（CSS + TS + 原型注入）
npm run tokens:check    # CI 用：生成物是否过期 / 是否越出调色板
npm run typecheck       # core + contract + bff
npm run test            # 230 个单测
npm run lint            # 设计约束门禁
npm run perf:gate       # 一屏体积 + 纽约 9 预警最坏夹具 + 请求数 + 真机基准报告（若有）
python3 design/shoot.py # 重出 7 张效果图（需 playwright chromium）
cd apps/bff && npx wrangler dev     # 本地 BFF（凭据放 .dev.vars）
cd apps/mobile && EXPO_PUBLIC_PROVIDER=bff EXPO_PUBLIC_BFF_URL=https://day24-bff.io2oul.workers.dev npx expo run:ios
```
