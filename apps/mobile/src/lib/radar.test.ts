import { mapTiles, radarFrames, radarUri, RADAR_HOST } from './radar';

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
