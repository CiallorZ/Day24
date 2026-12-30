/// <reference types="jest" />
import { createRadarVisibility, nextRadarFrame, radarExpiry, radarPlan, mapTiles, radarFrames, radarUri, RADAR_HOST } from './radar';

const now = Date.parse('2026-12-28T07:40:00Z');
const entry = (ago: number) => ({ time: now / 1000 - ago * 60, path: '/v2/radar/v' + ago });
const feed = (past: unknown[]) => ({ host: RADAR_HOST, radar: { past } });

test('历史帧去重并排除过期、未来和外部地址，不补造缺测时刻', () => {
  const frames = radarFrames(feed([entry(10), entry(70), entry(10), entry(200), entry(-10),
    { ...entry(40), path: '//example.com' }, null]), now);
  expect(frames.map(f => f.path)).toEqual(['/v2/radar/v70', '/v2/radar/v10']);
  expect(() => radarFrames(feed([entry(180)]), now)).toThrow();
  expect(() => radarFrames({ ...feed([entry(10)]), host: 'https://invalid.example' }, now)).toThrow();
});

test('雷达和底图在赤道、日期变更线、南北半球正确对齐', () => {
  for (const [lat, lon] of [[1.35, 103.82], [23.02, 113.12], [-33.9, 151.2], [0, 179.99], [0, -179.99]] as const) {
    const radar = mapTiles(lat, lon, 7, 360, 360);
    const base = mapTiles(lat, lon, 8, 180, 360);
    expect(radar.length).toBeLessThanOrEqual(4);
    for (const t of radar) {
      const [, x, y] = t.key.split('/').map(Number);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(128);
      expect(base.some(b => {
        const [, bx, by] = b.key.split('/').map(Number);
        return Math.floor(bx! / 2) === x && Math.floor(by! / 2) === y &&
          Math.abs(t.left + (bx! % 2) * 180 - b.left) < 0.001 &&
          Math.abs(t.top + (by! % 2) * 180 - b.top) < 0.001;
      })).toBe(true);
    }
  }
  expect(mapTiles(89, 0, 7, 256, 256)).toEqual([]);
  const tile = mapTiles(1.35, 103.82, 7, 360, 360).find(t => t.key === '7/100/63')!;
  expect(radarUri('coverage', tile)).toContain('/v2/coverage/0/256/7/100/63/0/0_0.png');
  expect(radarUri({ time: now, path: '/v2/radar/v10' }, tile)).toContain('/v2/radar/v10/512/7/100/63/2/1_0.png');
});

test('底图、覆盖和回波分别缓存，切换时只变更真实回波路径', () => {
  const frames = radarFrames(feed([entry(70), entry(40), entry(10)]), now);
  const plan = (layer: Parameters<typeof radarPlan>[3]) => radarPlan(23.02, 113.12, 7, layer);
  expect(plan('base').tiles.length).toBeLessThanOrEqual(9);
  expect(plan('base').region).not.toEqual(radarPlan(23.02, 113.12, 6, 'base').region);
  expect(plan('coverage').tiles).toEqual(plan(frames[0]!).tiles);
  expect(new Set(['base', 'coverage', ...frames.map(f => plan(f).id)]).size).toBe(5);
  expect(plan(frames[0]!).region).toBe(plan(frames[2]!).region);
});

test('只循环实际帧，暂停、后台、低动效及单帧时不推进', () => {
  const frames = radarFrames(feed([entry(70), entry(10)]), now);
  const first = frames[0]!;
  expect(nextRadarFrame(frames, first, true, false, false)).toBe(frames[1]);
  expect(nextRadarFrame(frames, frames[1]!, true, false, false)).toBe(first);
  expect(nextRadarFrame(frames, first, false, false, false)).toBeUndefined();
  expect(nextRadarFrame(frames, first, true, true, false)).toBeUndefined();
  expect(nextRadarFrame(frames, first, true, false, true)).toBeUndefined();
  expect(nextRadarFrame([first], first, true, false, false)).toBeUndefined();
});

test('尊重瓦片响应缓存期限、已有年龄和禁存指令', () => {
  const expiry = (values: Record<string, string>) => radarExpiry({ get: k => values[k] ?? null }, now, 604800000);
  expect(expiry({ 'cache-control': 'max-age=120, public', age: '15' })).toBe(now + 105000);
  expect(expiry({ 'cache-control': 'no-store' })).toBe(0);
  expect(expiry({ 'cache-control': 'no-cache' })).toBe(now);
  expect(expiry({ expires: new Date(now + 9000).toUTCString() })).toBe(now + 9000);
  expect(expiry({})).toBe(now + 604800000);
});

test('降水卡出入视口才触发变化，滚动中的其他项变化不触发重绘', () => {
  const state = createRadarVisibility();
  const change = jest.fn();
  const stop = state.subscribe(change);
  const show = (...items: string[]) => state.onViewableItemsChanged({ viewableItems: items.map(item => ({ item })) });
  show('hours');
  expect(state.read()).toBe(false);
  show('hours', 'rain');
  show('rain', 'metrics');
  expect(state.read()).toBe(true);
  show('metrics');
  expect(state.read()).toBe(false);
  stop();
  show('rain');
  expect(change).toHaveBeenCalledTimes(2);
});
