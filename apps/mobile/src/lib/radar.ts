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

export const RADAR_HEADERS = { 'User-Agent': 'Day24 (https://github.com/CiallorZ/Day24)' };
export type RadarLayer = 'base' | 'coverage' | RadarFrame;

// 固定像素网格与屏幕宽度无关，旋转设备不会改变瓦片或合成结果。
export function radarPlan(lat: number, lon: number, zoom: number, layer: RadarLayer) {
  const base = layer === 'base';
  const tiles = mapTiles(lat, lon, zoom + Number(base), base ? 256 : 512, 512);
  const first = tiles[0];
  const region = first ? [first.key.replaceAll('/', '-'), Math.round(first.left), Math.round(first.top)].join('_') : '';
  const id = typeof layer === 'string' ? layer : layer.path;
  return { region, id, tiles };
}

export function radarExpiry(headers: Pick<Headers, 'get'>, now: number, fallback: number) {
  const control = headers.get('cache-control') ?? '';
  if (/\bno-store\b/i.test(control)) return 0;
  if (/\bno-cache\b/i.test(control)) return now;
  const age = Math.max(0, Number(headers.get('age')) || 0);
  const max = /\bmax-age\s*=\s*"?(\d+)/i.exec(control);
  if (max) return now + Math.max(0, Number(max[1]) - age) * 1000;
  const expires = Date.parse(headers.get('expires') ?? '');
  return Number.isFinite(expires) ? expires : now + fallback;
}

export function nextRadarFrame(frames: RadarFrame[], current: RadarFrame, active: boolean, paused: boolean, reduced: boolean) {
  if (!active || paused || reduced || frames.length < 2) return undefined;
  const index = frames.findIndex(item => item.time === current.time);
  return frames[(index + 1) % frames.length];
}

// 订阅列表的可见项变化，避免静止时反复跨线程测量地图位置。
export function createRadarVisibility() {
  const listeners = new Set<() => void>();
  let visible = false;
  return {
    read: () => visible,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    onViewableItemsChanged: ({ viewableItems }: { viewableItems: { item: unknown }[] }) => {
      const next = viewableItems.some(({ item }) => item === 'rain');
      if (next === visible) return;
      visible = next;
      for (const notify of listeners) notify();
    },
  };
}
