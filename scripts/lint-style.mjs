#!/usr/bin/env node
/**
 * 设计约束的静态门禁（不依赖 ESLint，CI 里零安装即可跑）。
 *
 * 这些规则不是风格偏好，是 DESIGN.md 的硬约束：
 *   1. 颜色只能来自 tokens —— 组件里出现 #RRGGBB / rgb() 就是绕过了主题
 *   2. 圆角只有 8 / 24 / 26 / 28 / 9999 —— 12–16 一律禁止
 *   3. 字号只能来自 font() —— 手写 fontSize 迟早失控
 *   4. 每个屏幕必须画氛围层（顶部冷雾 + 单一暖光晕）
 *   5. 原型不得引用任何外链（预览沙箱无网络）
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))); // 仓库根，与 cwd 无关
const errors = [];
const warnings = [];

const rel = (p) => relative(ROOT, p);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name === 'node_modules' || name === 'dist' || name === '.expo') continue;
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|mjs|js|html)$/.test(name)) out.push(p);
  }
  return out;
}

const SRC = join(ROOT, 'apps/mobile/src');
// 只有这两个文件可以出现原始设计值：令牌本体，与「CSS 阴影 → RN 四元组」的解析器
const ALLOWED = new Set([join(SRC, 'design/tokens.ts'), join(SRC, 'design/elevation.ts')]);

const HEX = /#[0-9a-fA-F]{3,8}\b/g;
const RGBA = /\brgba?\(\s*\d+/g;
const RADIUS_LITERAL = /\bborderRadius:\s*(\d+(?:\.\d+)?)/;
const FONT_LITERAL = /\b(fontSize|fontWeight|letterSpacing|shadowRadius):\s*['"]?\d/;
const FORBIDDEN_RADII = new Set([12, 13, 14, 15, 16]);

/* ---------- 1–3：组件层 ---------- */
for (const file of walk(SRC)) {
  if (ALLOWED.has(file)) continue;
  const text = readFileSync(file, 'utf8');
  const lines = text.split('\n');

  lines.forEach((line, i) => {
    const at = `${rel(file)}:${i + 1}`;
    if (line.trimStart().startsWith('*') || line.trimStart().startsWith('//')) return;

    for (const m of line.match(HEX) ?? []) errors.push(`${at} 颜色字面量 ${m} —— 请从 useTheme() 或 tokens 取`);
    if (RGBA.test(line)) errors.push(`${at} 颜色字面量 rgba() —— 请从 tokens 取`);

    const r = RADIUS_LITERAL.exec(line);
    if (r) {
      const v = Number(r[1]);
      errors.push(
        FORBIDDEN_RADII.has(v)
          ? `${at} 圆角 ${v} 是规范禁止的中间档（只允许 8/24/26/28/9999）`
          : `${at} 圆角字面量 ${v} —— 请用 radius.*`
      );
    }
    if (FONT_LITERAL.test(line)) errors.push(`${at} 排版字面量 —— 请用 font('role') 或 figureScale`);
  });
}

/* ---------- 4：屏幕必须画氛围层 ---------- */
for (const file of walk(join(SRC, 'features'))) {
  if (!/Screen\.tsx$/.test(file)) continue;
  const text = readFileSync(file, 'utf8');
  if (!text.includes('<Atmosphere')) errors.push(`${rel(file)} 缺少 <Atmosphere>：每屏必须有顶部冷雾 + 单一暖光晕`);
}

/* ---------- 5：原型零外链 ---------- */
try {
  const proto = readFileSync(join(ROOT, 'prototype/index.html'), 'utf8');
  const external = proto.match(/(?:src|href)=["']https?:\/\/[^"']+/g) ?? [];
  for (const e of external) errors.push(`prototype/index.html 引用了外链 ${e} —— 预览沙箱无网络`);
  if (/\bfetch\(|XMLHttpRequest/.test(proto)) warnings.push('prototype/index.html 出现 fetch/XHR，确认不是外部请求');
} catch {
  warnings.push('未找到 prototype/index.html');
}

/* ---------- 汇总 ---------- */
for (const w of warnings) console.warn(`⚠ ${w}`);
for (const e of errors) console.error(`✗ ${e}`);
if (errors.length === 0) {
  console.log(`✓ 设计门禁通过（${warnings.length} 条警告）`);
  process.exit(0);
}
console.error(`\n✗ ${errors.length} 处违反设计约束`);
process.exit(1);
