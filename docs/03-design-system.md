# 03 · 设计系统落地（Native）

> 上游依据：[`DESIGN.md`](../DESIGN.md)（参考规范原文，已保存于项目根目录）。
> 本文回答：**规范里的每条硬规则，在代码里由哪个 token、哪个组件、哪行注释保证。**
> 视觉基准：[`mockups/gallery-light.png`](../mockups/gallery-light.png) · [`mockups/gallery-dark.png`](../mockups/gallery-dark.png) · 可交互版：[`prototype/index.html`](../prototype/index.html)

---

## 1. Token 的三层结构（唯一真源）

```
design/tokens.json
  ├─ ref   ← 原始值（唯一出现 #hex 的地方；light / dark 两套）
  ├─ sys   ← 语义角色（text.primary / surface.glass / accent.tint …）→ 只引用 ref
  └─ comp  ← 组件别名（panel.radius / tabBar.selectionFill / chart.lineTravelled）
        │
        ├──> tokens.css   （原型 / HTML 交付物）
        └──> tokens.ts    （RN：import { sys, type, radius, layout, motion }）
```

**三条铁律**

1. **只有 `ref` 允许出现色值**。`sys`/`comp` 里写 `#fff` 视为错误（构建脚本的 palette guard 会直接失败）。
2. **暗色不是第二套设计**，只是 `ref.dark` 对 `ref.light` 的整体替换；组件永远引用 `sys.*`，因此自动获得暗色。
3. **尺寸、圆角、间距、时长**同样只从 token 取；`12`、`16` 这类中间圆角在体系里不存在（见 §7）。

构建与校验：

```bash
node design/build-tokens.mjs          # 生成 tokens.css / tokens.ts 并注入原型
node design/build-tokens.mjs --check  # CI：生成物是否过期
node design/build-tokens.mjs          # 任何「超出调色板」的颜色都会让构建失败
```

---

## 2. 颜色：一屏 2–4 处琥珀，其余全是墨与灰

| sys 角色 | Light | Dark | 用在哪 | 绝不用在 |
|---|---|---|---|---|
| `text.primary` | `#111113` | `#F5F5F7` | 大数字、标题、行标题、当前行的值、工具条图标 | — |
| `text.secondary` | `#6E6E73` | `#98989F` | eyebrow、单位、副行、右侧值、图标、轴标签 | 大数字 |
| `text.tertiary` | `#B4B4B9` | `#4A4A50` | chevron、过去行的图标、未来虚线、次刻度 | 正文 |
| `surface.glass` | `rgba(255,255,255,.72)` | `rgba(44,44,48,.60)` | 所有面板/瓦片/浮空 chrome | 全屏背景 |
| `surface.glassClear` | `rgba(255,255,255,.50)` | `rgba(44,44,48,.40)` | 首屏第一块面板（让天空透上来） | 列表面板 |
| `surface.well` | `#ECECE9` | `#2A2A2E` | 分段控件轨道、标签选中药丸、进度槽、柱状底 | 面板填充 |
| `border.hairline` | `#DCDCD8` | `#303034` | 0.5pt 行分隔、图表基线 | 面板描边 |
| `accent.tint` | `#B4791F` | `#E9B45C` | 选中的 Tab、当前行图标/副行、走过的曲线、现在点 | 正文、大数字、面板填充 |
| `accent.glow` | `#F2C97A` | `#F3CB84` | 曲线下渐变、光晕、唯一主按钮填充 | 描边 |
| `text.onGlow` | `#111113` | `#111113` | 主按钮上的字（**永远是墨色，不是白色**） | — |

**琥珀预算检查表（每个屏评审时逐条打勾）**
- [ ] 琥珀出现 ≤ 4 处，且都是「小面积标记」
- [ ] 全屏最多 1 个 glow 填充按钮
- [ ] 没有第二个色相（没有系统蓝、没有红绿涨跌）
- [ ] 大数字与正文都不是琥珀

---

## 3. 字体：系统字 + 「大数字 / 小单位」

```ts
// 用 type.roles 直接取，组件不写 size
<Text style={typography('heroFigure')}>30</Text>
```

| role | size | weight | tracking | 说明 |
|---|---|---|---|---|
| `heroFigure` / `heroUnit` | 96 / 38 | 500 | -2.4 / 0 | 每屏唯一一个；单位 ≈ 40% 且灰 |
| `panelFigure` / `panelUnit` | 64 / 26 | 500 | -1.6 | 详情/弹层里的大数 |
| `tileFigure` / `tileUnit` | 36 / 17 | 500 | -0.9 | 双列统计瓦片 |
| `largeTitle` | 34 | 700 | 0 | 列表/图表屏大标题 |
| `statement` | 20 | 500 | 0 | 大数字下面那句人话 |
| `eyebrow` | 17 | 500 | 0 | 大数字上面那行灰字 |
| `panelTitle` | 16 | 500 | 0 | 面板头 |
| `sectionLabel` | 15 | 500 | 0 | 列表上方的小标签 |
| `rowTitle` / `rowTitleCurrent` | 17 | 400 / 500 | 0 | 行标题；当前行加重不加长 |
| `rowValue` / `rowValueCurrent` | 17 | 400 / 500 | 0 | 行尾值，`tabular-nums` |
| `note` / `label` | 15 | 400 / 500 | 0 | 注释、标签 |
| `stampLabel` / `stampValue` | 13 / 17 | 400 / 500 | 0 | 三列印章 |
| `axis` / `axisCurrent` | 12 | 400 / 700 | 0 | 轴标签，当前期加粗 |
| `tabLabel` | 10 | 600 | 0 | 标签栏文字 |

**实现要点**
- 字体栈：`-apple-system, "SF Pro Text", "PingFang SC", "Noto Sans SC", system-ui`（`type.family.sans`）。
- 行内值一律 `fontVariant: ['tabular-nums']`；36pt 以上的大数字用比例数字（`proportional-nums`），避免 `1` 太瘦。
- 拆分数字与单位：`<Figure pairs={[[String(t), '°']]} />`，单位左距 3pt，同基线；两对数字之间间距 = 0.13 × 字号（如 `9h 23m`）。
- 中文不出负字距（token 中追踪为 0），拉丁/数字才应用负值。
- 允许 Dynamic Type 的：标题、行、statement、note；**固定**：大数字、Tab 标签、轴、印章（否则排版会崩）。

---

## 4. 圆角、间距、阴影

| token | 值 | 用在哪 |
|---|---|---|
| `radius.progress` | 4 | 进度条、细轨 |
| `radius.ribbon` | 8 | 七日温度带、时间带 |
| `radius.tile` | 24 | 统计瓦片、快捷方块、单行面板 |
| `radius.panel` | 26 | 列表面板 |
| `radius.heroPanel` | 28 | 首屏第一块、图表面板、弹层 |
| `radius.capsule` / `circle` | 9999 | 按钮、胶囊、TabBar、圆形按钮 |

**没有 12 / 16 / 20 的卡片圆角。** 大圆角是硬规则；`no-raw-style` 规则会拦住临时值。

| 间距 | 值 | 说明 |
|---|---|---|
| 页边距 | 20（hero/detail）· 16（大标题屏） | 工具条圆与内容左缘对齐 |
| 面板间距 | 14（同组 12） | hero 块 → 首块面板 46（紧张时 30） |
| 面板内边距 | 18 × 16 | 列表面板上下 4，由行高撑开 |
| 行高 | 54（单行）/ 66（带副行） | 分隔线左缩进 60，右贴边 |
| 浮空 chrome | 工具条 44 / TabBar 62 / 主按钮 50 | TabBar 距底 20、距边 20 |

阴影只有一种：`0 10pt 30pt rgba(17,17,19,0.07)`（`elevation.glass`）。
描边是「上亮下暗」的 0.5pt rim：`inset 0 .5px rgba(255,255,255,.95)` + `inset 0 -.5px rgba(255,255,255,.25)`；暗色为 `18% → 4%`。

---

## 5. 组件规格（与原型一一对应）

### 5.1 `Atmosphere` — 每屏必画的氛围层
| 变体 | 用在哪 | 配方 |
|---|---|---|
| `quiet` | 逐时 / 七日 / 设置（默认） | canvas `#F6F6F4` + 顶部 330pt 竖向渐变 mist `#DCE5EB` 90%→0 + 径向暖光 250pt 半径、中心 (92%, 85pt)、34%→0 |
| `scenic` | 今日、详情 | 顶部 580pt：`#DCE5EB` 0 → `#F3EFE8` 325pt → canvas 476pt；径向暖光 300pt，(80%, 175pt) 55% → 33% 处 16% → 0；中心一颗 30pt `#FFFBF0` 圆盘（blur 3） |
| `warm` | 日出日落 / 傍晚类 | 同上，顶部换 `#F4E2C8`；暖光 380pt、中心下移到 (74%, 300pt)，85% → 36% → 0；圆盘 34pt |

- 氛围层**一次性绘制**（Skia `Picture` 或静态图），滚动时零重绘。
- 山脊剪影（`quiet` 不用，`scenic` 可选）：2–3 条 `#AEBDBC` 软带，只在足够柔和时画；笔直硬边比不画更糟。
- 暗色：mist → `#141A20`，暖光 alpha 减半，山脊 9%。

### 5.1.1 今日天气场景

今日屏根据实时 `WeatherCode` 切换前景天气图层，基础雾色、山脊和玻璃面板仍由原有氛围层绘制。天气图层只铺在顶部，避开主要温度数字与卡片。

| 天气 | 视觉与动效 |
|---|---|
| 晴、晴夜 | 暖光圆盘慢慢呼吸；晴夜使用冷色月牙与星点的明暗变化 |
| 少云、多云、阴 | 云层横向缓移；少云露出太阳，阴天减弱暖光并增加云层厚度 |
| 小雨、雨 | 短雨丝缓落、较长斜雨丝快速落下，冷雾背景 |
| 雷阵雨 | 云层、雨丝和低亮度缓变的雷电符号，避免高频闪烁 |
| 雪、雨夹雪 | 雪点轻缓飘落；雨夹雪同时绘制雪点与雨丝 |
| 雾、大风 | 渐隐雾带横向漂移；细长弧线随风来回移动 |

所有颜色和持续时间来自令牌，天气图层失去焦点或进入后台时暂停，减少动态效果时保留静态场景。低档设备降低粒子密度。仅本地 mock 数据源在设置提供「天气动效预览」，选择后返回今日屏，真实 BFF 数据源依照当前天气自动切换。

### 5.2 `Glass` / `Panel`
```tsx
<Panel variant="hero" | "list" | "tile" | "single">…</Panel>
```
- 变体决定半径（28/26/24/24）、内边距、是否用 `glassClear`。
- 实现见 `components/Glass.tsx`：`tier === 'low'` 时**不挂模糊**，只提亮填充到 78%（视觉几乎等价，见 06 章）。
- 一块面板一个想法：图表卡只有图表+头+印章；列表卡只有 3–7 行；**不嵌套面板**。

### 5.3 `Figure`
```tsx
<Figure size="hero" pairs={[['9','h'],['23','m']]} />
```
- 数字 `weight 500`、单位 `text.secondary`；单位宽 ≈ 40%（96→38，64→26，36→17）。
- 行高 1.05，给足行盒，避免逗号/降部撞下一行。
- 96pt 一行约放 6 个字形；超长就降到 80/72，**不换行**。

### 5.4 `Row`
- 左 30pt 图标列（18pt 裸图标，`text.secondary`，12pt 间距）+ 标题 + 可选副行 + 右值 + 可选 chevron（`text.tertiary`，值后 8pt）。
- **当前行全列表最多一条**：图标/副行转琥珀、标题 600、值 600 墨色。
- 过去行：图标 `text.tertiary`、标题与值 `text.secondary`。
- 分隔线 0.5pt、左 60pt 缩进、右贴边、最后一行不画。

### 5.5 图表组件（Skia 单 canvas）
| 组件 | 规范 |
|---|---|
| `Curve` | 走过段 2.5pt 琥珀实线圆头；未来段 2pt `text.tertiary` 点线（`0.1/6` round cap）；基线 1pt hairline；面积填充 `glow` 42%→4%（暗色 20%→2%）；端点 9pt 空心圆（canvas 填充 + 1.5pt 描边） |
| `NowMarker` | 12–14pt 琥珀点 + 19pt 白盘 + 26–38pt 径向光晕（80%→0）；**每图仅一个**；呼吸 scale 1→1.08 / 2s |
| `Bars` | 5–12 根，well 底、顶部圆角 6、间距 ≥6；当前柱琥珀，柱顶印 13pt/600 数值；轴 12pt，当前项加粗 |
| `Arc` | 太阳路径半圆弧，走过实线 + 未来点线 + 现在点；基线为地平线 |
| `Dial` | 风向盘：1pt 刻度按等级分三级灰，4pt 琥珀弧 + 末端 now 标记；中心两行文字 |
| `Ribbon` | 七日温度带：6pt 轨道（`well`）+ 区间段（普通日 `text.tertiary` 55%，今天为 `glow→tint` 渐变） |

**禁止**：网格线、图例、多色系列、饼图、第二个色相。要区分只用「琥珀的不透明度台阶」或「墨 vs 灰」。

### 5.6 导航与 chrome
- **工具条**：透明，无底、无分隔线。左：44pt 玻璃胶囊（13pt 琥珀 glyph + 16pt/600 墨标签，如「新加坡」）；右：44pt 玻璃圆（bell / search）。详情屏左侧换返回圆。
- **TabBar**：62pt 玻璃胶囊 + 右侧分离 62pt 玻璃圆（城市/搜索）。选中项 = well 色药丸（内缩 4pt）+ 琥珀 glyph 与 10pt/600 标签；药丸 250ms 弹簧滑动。内容从它下面滚过，底部留 100pt。
- **主按钮**：50pt 全宽胶囊，glow 填充 + **墨色** 17pt/600 文字，距底 28pt；每屏最多一个。
- **弹层**：玻璃，顶部半径 28、36×5 grabber，内部复用 Row / 主按钮。

### 5.7 快捷方块与统计瓦片
- 快捷方块：一行 4 个，76pt 高、24pt 圆角、22pt `text.secondary` 图标 + 13pt/500 墨标签；最多一个图标可用琥珀；**禁止彩色底**。
- 统计瓦片：两列、14pt 间距、标签 15/600 → 数字 36pt → 注释 15pt，左对齐。
- 印章：三列 13pt 标签 / 17pt600 值，首列左、中列中、末列右。

---

## 6. 动效（全部在 UI 线程）

| 动作 | 参数 | 实现 |
|---|---|---|
| 面板入场 | opacity 0→1，translateY 8→0，300ms `cubic-bezier(.32,.72,0,1)`，逐块延迟 40ms | Reanimated 入场布局动画 |
| 数字滚动 | 400ms ease-out-cubic | `withTiming` + `useDerivedValue` + `AnimatedText` |
| 现在点呼吸 | scale 1→1.08→1，2s 无限 | `withRepeat(withTiming(...), -1, true)` |
| Tab 药丸滑动 | 250ms 弹簧 | `withSpring` translateX |
| 按压 | scale .97 + opacity .7 | CSS/`Pressable` + Reanimated |
| 城市分页 | 手势跟随 + 松手 300ms 落位 | `Gesture.Pan` + `withSpring` |

**尊重 `prefers-reduced-motion` / `AccessibilityInfo.isReduceMotionEnabled`**：只保留淡入，去掉位移与呼吸。

---

## 7. 扩展规则（当产品需要一个规范里没有的东西）

1. 先用「面板 + 行 + 大数字 + 胶囊」四件套拼，不新增颜色、不新增圆角。
2. 需要新语义色？只有在**语义色**（错误/成功）范畴才允许，且 15pt 文字或 18pt 图标，绝不做成背景。
3. 需要新组件？在 `tokens.json` 的 `comp.*` 增加别名，再过一次「琥珀预算」与「圆角家族」检查。
4. 屏幕觉得空 → 加一块面板或一行；觉得挤 → 拆面板让它滚，**不要缩字号、不要去掉氛围层**。

---

## 8. 无障碍与适配

- 触控目标：行 54/66 全宽、工具条圆 44、Tab ≥ 60×54、主按钮 50。
- 对比度：`text.secondary` 在 `glass` 上 ≈ 4.9:1（正文 15pt 达标）；`text.tertiary` 只用于非文本元素。
- 大数字提供 `accessibilityLabel`（「现在 30 摄氏度，少云」）而不是逐字读数。
- 375pt 宽：大数字 80pt、页边距 16；430pt+：同度量，面板变宽；平板：面板最大 560pt 居中，TabBar 仍是浮空胶囊。
- 安全区：氛围层铺到状态栏下方，工具条圆紧贴安全区下缘，TabBar 与主按钮在安全区内浮起。

---

## 9. 视觉回归基线

| 基线 | 文件 | 用途 |
|---|---|---|
| 亮色四屏 | `mockups/gallery-light.png` | 今日 / 逐时 / 七日 / 日出日落 |
| 暗色三屏 | `mockups/gallery-dark.png` | 今日 / 七日 / 日出日落 |
| 单屏 3× | `mockups/shot-*.png` | 逐像素对比（1179 × 2556 的 3 倍图） |

`design/shoot.py` 可随时重出图；改了 token 之后必须重跑，并把旧图移入 `mockups/archive/` 再对比。

---

## 10. RN 实现对照（令牌 → 代码）

| 本文概念 | 代码位置 | 说明 |
|---|---|---|
| `ref` / `sys` / `comp` 三层 | `design/tokens.json` → `src/design/tokens.ts` | 生成物，勿手改；App 与原型吃同一份 |
| 亮/暗外观 | `src/design/theme.tsx` → `useTheme().c` | 组件只读 `c`，`ref.light` / `ref.dark` 在 Provider 里解析 |
| 排版 12 role | `src/design/typography.ts` → `font('role')` | ⚠️ RN 不解析 CSS 字体栈，**系统字就是「不设 fontFamily」** |
| 三档大数字 | `figureScale.hero / panel / tile` | 96 / 64 / 36，单位 38 / 26 / 17，同基线，对数间距 13% |
| CSS 阴影 | `src/design/elevation.ts` | `0 10 30 rgba(...)` 拆成 RN 四元组，暗色 opacity 归零 |
| 图标 | `src/design/icons.tsx` | 与原型同源 path；`weatherIcon` 把 12 个天气码映射到图标名 |
| 氛围层 | `src/components/Atmosphere.tsx` | quiet / scenic / warm 三种；Svg 一次性绘制，滚动零重绘 |
| 玻璃 | `src/components/primitives.tsx` `Panel` + `src/components/chrome.tsx` | 面板=合成玻璃；chrome=真模糊（`deviceTier` 决定半径） |

**唯一允许出现原始设计值的两个文件**：`design/tokens.ts`（生成物）与 `design/elevation.ts`（阴影解析器）。
其余源码里出现 `#RRGGBB`、`rgba(`、`borderRadius: 14`、`fontSize: 16` 都会被 `npm run lint`（`scripts/lint-style.mjs`）拦下 —— 这是 T-0.4 的落地形态：用一个零依赖脚本替代自定义 ESLint 规则，任何环境都能跑。
