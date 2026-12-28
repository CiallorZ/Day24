export type RadarFrame = { time: number; path: string };
export const RADAR_HOST = 'https://tilecache.rainviewer.com';
export const RADAR_FEED = 'https://api.rainviewer.com/public/weather-maps.json';

export function radarFrames(feed: unknown, now: number): RadarFrame[] {
  const info = feed as { host?: string; radar?: { past?: unknown } } | null;
  const past = info?.radar?.past;
  if (info?.host !== RADAR_HOST || !Array.isArray(past)) throw new Error('雷达目录格式异常');
  const frames = new Map<number, RadarFrame>();
  for (const entry of past) {
    if (!Number.isSafeInteger(entry?.time) || typeof entry.path !== 'string' ||
        !/^\/v2\/radar\/[a-z0-9_-]+$/i.test(entry.path)) continue;
    const time = entry.time * 1000;
    if (time > now + 60_000 || time < now - 2 * 3600_000) continue;
    frames.set(time, { time, path: entry.path });
  }
  const ordered = Array.from(frames.values()).sort((a, b) => b.time - a.time);
  const latest = ordered[0];
  if (!latest) throw new Error('没有可用的近期雷达观测');
  // 仅选择真实存在的历史帧，缺测时不复制相邻时刻。
  return [60, 30, 0].flatMap(minutes => {
    const target = latest.time - minutes * 60_000;
    const found = ordered.find(frame => Math.abs(frame.time - target) <= 5 * 60_000);
    return found ? [found] : [];
  });
}

export type MapTile = { key: string; left: number; top: number; size: number };

/** 底图和雷达共用 Web Mercator 坐标。中心点在设备内计算，外部请求只含区域瓦片编号。 */
export function mapTiles(lat: number, lon: number, zoom: number, size: number, viewport: number): MapTile[] {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85.05112878 ||
      Math.abs(lon) > 180 || size <= 0 || viewport <= 0) return [];
  const n = 2 ** zoom;
  const centerX = n * (lon + 180) / 360;
  const centerY = n * (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2;
  const half = viewport / (2 * size);
  const tiles: MapTile[] = [];
  for (let y = Math.max(0, Math.floor(centerY - half)); y < Math.min(n, centerY + half); y++) {
    for (let x = Math.floor(centerX - half); x < centerX + half; x++) {
      const key = [zoom, (x + n) % n, y].join('/');
      tiles.push({ key, left: viewport / 2 + (x - centerX) * size, top: viewport / 2 + (y - centerY) * size, size });
    }
  }
  return tiles;
}

export function radarUri(layer: RadarFrame | 'coverage', tile: MapTile) {
  return layer === 'coverage'
    ? RADAR_HOST + '/v2/coverage/0/256/' + tile.key + '/0/0_0.png'
    : RADAR_HOST + layer.path + '/512/' + tile.key + '/2/1_0.png';
}
