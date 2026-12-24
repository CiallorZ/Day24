/**
 * 最坏一屏样本：纽约 9 条 NWS 预警。输出压缩后的 ScreenBundle，供 perf:gate 量 gzip。
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ScreenBundle } from '../packages/contract/src/index.js';
import { compactScreenBundle } from '../apps/bff/src/alert-payload.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const fixture = JSON.parse(readFileSync(join(ROOT, 'scripts/fixtures/nyc-9-alerts.json'), 'utf8'));
const bundle = compactScreenBundle(ScreenBundle.parse(fixture));
process.stdout.write(JSON.stringify(bundle));
