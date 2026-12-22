#!/usr/bin/env node
/**
 * 打交付包：node scripts/pack.mjs
 *
 * 复制到系统暂存目录 → 生成 MANIFEST.txt → 在父目录创建 zip，避免自包含。
 * 明确排除：依赖目录、缓存、字体（17MB）、真机截图、旧压缩包。
 * 产物：<repo>/day24-v<version>.zip
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const NAME = `day24-v${pkg.version}`;
const STAGE = mkdtempSync(join(tmpdir(), 'day24-pack-'));
const ZIP = join(STAGE, `${NAME}.zip`);

const EXCLUDES = [
  'node_modules',
  '.npm',
  '.cache',
  '.fonts',
  '.git',
  '.expo',
  '.wrangler',
  'dist',
  'build',
  'coverage',
  '__pycache__',
  'mockups/device',
  'mockups/diff',
  'apps/mobile/e2e/screens',
  'docs/product-spec-v2',
  'reports/perf',
  '*.zip',
  '*.tsbuildinfo',
  '.DS_Store',
];

function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { cwd: ROOT, stdio: 'pipe', maxBuffer: 64 * 1024 * 1024, ...opts });
}

function walk(dir, base = dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const rel = relative(base, p);
    if (EXCLUDES.some((e) => rel === e || rel.startsWith(`${e}/`) || (e.startsWith('*') && name.endsWith(e.slice(1))))) continue;
    const st = statSync(p);
    if (st.isDirectory()) walk(p, base, out);
    else out.push({ rel, size: st.size });
  }
  return out;
}

rmSync(ZIP, { force: true });
run('mkdir', ['-p', join(STAGE, NAME)]);

// 用 tar 做排除式复制：比逐个 cp 稳，且保留权限位
const tarExcludes = EXCLUDES.flatMap((e) => ['--exclude', e.startsWith('*') ? e : `${e}`]);
run('bash', ['-c', `tar -cf - ${tarExcludes.map((a) => `'${a}'`).join(' ')} . | tar -xf - -C '${join(STAGE, NAME)}'`]);

const files = walk(join(STAGE, NAME), join(STAGE, NAME)).sort((a, b) => a.rel.localeCompare(b.rel));
const totalBytes = files.reduce((s, f) => s + f.size, 0);
const manifest = [
  `${NAME} · 廿四时 / Day24`,
  `打时间：${new Date().toISOString()}`,
  `文件数：${files.length} · 未压缩体积：${(totalBytes / 1024 / 1024).toFixed(2)} MB`,
  '',
  '交接顺序：AGENTS.md（约定）→ docs/09-dev-plan.md（进度与任务队列）→ HANDOFF.md（环境坑）',
  '',
  '文件清单（路径 · 字节）：',
  ...files.map((f) => `${f.rel}  ${f.size}`),
  '',
].join('\n');
writeFileSync(join(STAGE, NAME, 'MANIFEST.txt'), manifest);

run('zip', ['-r', '-q', '-X', ZIP, NAME], { cwd: STAGE });
const zipBytes = statSync(ZIP).size;
const sha = createHash('sha256').update(readFileSync(ZIP)).digest('hex');

console.log(`✓ ${relative(ROOT, ZIP)}`);
console.log(`  ${files.length + 1} 个文件 · 解开 ${(totalBytes / 1024 / 1024).toFixed(2)} MB · 压缩后 ${(zipBytes / 1024 / 1024).toFixed(2)} MB`);
console.log(`  sha256 ${sha}`);
if (!existsSync(join(STAGE, NAME, 'MANIFEST.txt'))) throw new Error('MANIFEST 未写入');
