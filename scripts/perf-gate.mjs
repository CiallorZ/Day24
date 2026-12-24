#!/usr/bin/env node
/**
 * 性能门禁（CI 可跑的确定性部分）
 *
 * 设备上的指标（帧率、冷启动、内存）在 CI 里测不出来 —— 那部分由 docs/06 的
 * 真机基准流程承担。这里守住的是**每一次提交都可能悄悄恶化、而且能自动发现**的四件事：
 *
 *   1. 令牌产物是否与 tokens.json 同步
 *   2. 一屏响应的体积预算（docs/06 §1「首屏网络 ≤ 6 KB gzip」）
 *   3. 一屏请求数预算（≤ 1 个请求 —— 聚合是 BFF 的存在理由）
 *   4. 真机基准报告（reports/perf/*.json）一旦存在，就按预算表逐项判定
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const failures = [];
const notes = [];

/* ---------- 1. 令牌同步 ---------- */
try {
  execFileSync('node', [join(ROOT, 'design/build-tokens.mjs'), '--check'], { stdio: 'pipe' });
  notes.push('✓ tokens 与 tokens.json 同步');
} catch (e) {
  failures.push(`tokens 产物过期：${String(e.stdout ?? e.message).trim()} → 运行 npm run tokens`);
}

/* ---------- 2 & 3. 一屏响应体积与请求数 ---------- */
const doc = readFileSync(join(ROOT, 'docs/06-performance.md'), 'utf8');
const row = doc.split('\n').find((l) => l.includes('首屏网络'));
const kbBudget = Number(/≤\s*([\d.]+)\s*KB/i.exec(row ?? '')?.[1] ?? 6);
const reqBudget = Number(/(\d)\s*请求/.exec(row ?? '')?.[1] ?? 1);

let payloadBytes = 0;
try {
  const json = execFileSync(process.execPath, [require.resolve('tsx/cli'), join(ROOT, 'scripts/bundle-sample.ts')], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 8 * 1024 * 1024,
  });
  payloadBytes = json.length;
  const gz = gzipSync(json).length;
  const kb = gz / 1024;
  const line = `一屏响应：${(payloadBytes / 1024).toFixed(1)} KB 原始 / ${kb.toFixed(2)} KB gzip（预算 ${kbBudget} KB）`;
  if (kb > kbBudget) failures.push(`${line} —— 超预算`);
  else notes.push(`✓ ${line}`);

  // 首屏请求数由架构保证：/v1/screen 一次拿全。推送订阅/退订/管理端点是独立后台能力，
  // 不参与首屏数据请求，但这里仍会拦截未知天气端点。
  const bffIndex = readFileSync(join(ROOT, 'apps/bff/src/index.ts'), 'utf8');
  const routeRefs = [...new Set([...bffIndex.matchAll(/url\.pathname === ROUTES\.(\w+)/g)].map((match) => match[1]))];
  const pushRoutes = new Set(['pushSubscribe', 'pushUnsubscribe', 'pushRun']);
  const screenRoutes = new Set(['screen', 'search', 'health', 'alert', 'timezone']);
  const unknownRoutes = routeRefs.filter((name) => !screenRoutes.has(name) && !pushRoutes.has(name));
  const missingRoutes = [...screenRoutes].filter((name) => !routeRefs.includes(name));
  const screenCount = (bffIndex.match(/url\.pathname === ROUTES\.screen\b/g) ?? []).length;
  if (screenCount !== 1 || missingRoutes.length > 0 || unknownRoutes.length > 0) {
    failures.push(`BFF 路由异常：${routeRefs.join(', ') || '无'}（首屏只应有 screen / search / health，预警详情为按需请求）`);
  } else {
    const pushCount = routeRefs.filter((name) => pushRoutes.has(name)).length;
    notes.push(`✓ 路由 ${routeRefs.length} 个（推送 ${pushCount}），首屏请求数 = ${Math.min(reqBudget, 1)}`);
  }

  const worst = execFileSync(process.execPath, [require.resolve('tsx/cli'), join(ROOT, 'scripts/bundle-worst-case.ts')], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 8 * 1024 * 1024,
  });
  const worstGz = gzipSync(worst).length;
  const worstKb = worstGz / 1024;
  const worstLine = `最坏多预警响应：${(worst.length / 1024).toFixed(1)} KB 原始 / ${worstKb.toFixed(2)} KB gzip（预算 ${kbBudget} KB）`;
  if (worstKb > kbBudget) failures.push(`${worstLine} —— 超预算`);
  else notes.push(`✓ ${worstLine}`);
} catch (e) {
  failures.push(`无法生成响应样本（需要 tsx）：${String(e.message).split('\n')[0]}`);
}

/* ---------- 4. 真机基准报告（可选） ---------- */
const reportDir = join(ROOT, 'reports/perf');
if (existsSync(reportDir)) {
  const budgets = new Map();
  for (const line of doc.split('\n')) {
    const cells = line.split('|').map((c) => c.trim());
    if (cells.length < 5 || !line.startsWith('|')) continue;
    const name = cells[1];
    const ceiling = /(\d+(?:\.\d+)?)\s*(ms|s|MB|fps|%|KB)/.exec(cells[3]);
    if (name && ceiling) budgets.set(name, { value: Number(ceiling[1]), unit: ceiling[2] });
  }

  for (const file of readdirSync(reportDir).filter((f) => f.endsWith('.json'))) {
    const report = JSON.parse(readFileSync(join(reportDir, file), 'utf8'));
    for (const [name, measured] of Object.entries(report.metrics ?? {})) {
      const budget = budgets.get(name);
      if (!budget) {
        notes.push(`· 报告 ${file} 中的「${name}」在预算表里没有对应行，跳过`);
        continue;
      }
      const value = typeof measured === 'object' ? measured.value : measured;
      const over = budget.unit === 'fps' ? value < budget.value : value > budget.value;
      const line = `${name}：${value}${budget.unit}（上限 ${budget.value}${budget.unit}）`;
      if (over) failures.push(`✗ ${line}`);
      else notes.push(`✓ ${line}`);
    }
  }
} else {
  notes.push('· 未发现 reports/perf/*.json，跳过真机指标（M3 起接入）');
}

/* ---------- 汇总 ---------- */
for (const n of notes) console.log(n);
if (failures.length) {
  console.error('');
  for (const f of failures) console.error(`✗ ${f}`);
  process.exit(1);
}
console.log('\n✓ 性能门禁通过');
