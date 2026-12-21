/**
 * 生成一份「一屏」响应样本，供 perf:gate 量体积。
 * 用 mock provider 的真实代码路径，不另写假数据 —— 否则量出来的不是真实契约大小。
 */
import { mockProvider } from '../apps/mobile/src/data/providers/mock.js';

const place = { id: 'sg', name: '新加坡', admin: '新加坡', lat: 1.3521, lon: 103.8198, tz: 'Asia/Singapore' };

async function main() {
  const bundle = await mockProvider.getScreen({
    place,
    hours: 48,
    days: 7,
    units: 'metric',
    aqiScale: 'cn',
  });
  process.stdout.write(JSON.stringify(bundle));
}

void main();
