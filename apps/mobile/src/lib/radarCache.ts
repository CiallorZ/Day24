import { Directory, File, Paths } from 'expo-file-system';
import { Skia, type SkImage } from '@shopify/react-native-skia';
import { RADAR_HEADERS, radarExpiry, radarPlan, radarUri, type MapTile, type RadarLayer } from './radar';

const DAY = 86_400_000;
type Cached = { expires: number; etag?: string; modified?: string };
type Raster = { image: SkImage; expires: number; coverage?: 'none' | 'nearby' | 'local' };

// RainViewer 遮罩透明处有覆盖。中心缺测时仍可查看周边，整幅不透明时不请求回波。
export function radarCoverage(image: SkImage) {
  const pixels = image.readPixels();
  if (!(pixels instanceof Uint8Array) || pixels.length !== 512 * 512 * 4) throw new Error('雷达覆盖范围读取失败');
  if (pixels[(256 * 512 + 256) * 4 + 3] === 0) return 'local';
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] === 0) return 'nearby';
  }
  return 'none';
}

const directory = new Directory(Paths.cache, 'day24-radar-v1');
let cleanedAt = 0;
const MAX_CACHE_BYTES = 24 * 1024 * 1024;
const MAX_CACHE_FILES = 192;

function decode(bytes: Uint8Array) {
  const data = Skia.Data.fromBytes(bytes);
  try {
    const image = Skia.Image.MakeImageFromEncoded(data);
    if (!image) throw new Error('无法解码地图图像');
    return image;
  } finally {
    data.dispose();
  }
}

// 只保留当前视口曾使用过的静态瓦片及合成底图，回波按目录路径短暂驻留内存。
async function readStatic(name: string) {
  const file = new File(directory, name + '.png');
  const info = new File(directory, name + '.json');
  if (!file.exists || !info.exists) return;
  try {
    const metadata: Cached = JSON.parse(await info.text());
    if (!Number.isFinite(metadata.expires)) throw new Error('缓存期限无效');
    return { image: decode(await file.bytes()), ...metadata };
  } catch (error) {
    console.warn('雷达缓存损坏，重新请求当前图层', error);
  }
}

async function saveStatic(name: string, bytes: Uint8Array, metadata: Cached) {
  try {
    if (!directory.exists) directory.create({ idempotent: true });
    await new File(directory, name + '.png').write(bytes);
    await new File(directory, name + '.json').write(JSON.stringify(metadata));
    if (Date.now() - cleanedAt > 60_000) {
      cleanedAt = Date.now();
      const files = directory.list().filter((file): file is File => file instanceof File)
        .map(file => ({ file, size: file.size, time: file.modificationTime ?? cleanedAt }))
        .sort((a, b) => b.time - a.time);
      let total = 0;
      for (const [index, entry] of files.entries()) {
        total += entry.size;
        if (index >= MAX_CACHE_FILES || total > MAX_CACHE_BYTES || cleanedAt - entry.time > 14 * DAY) entry.file.delete();
      }
    }
  } catch (error) {
    console.warn('雷达磁盘缓存写入或清理失败，仅使用内存', error);
  }
}

async function tileImage(layer: RadarLayer, tile: MapTile, signal: AbortSignal): Promise<Raster> {
  const name = typeof layer === 'string' ? layer + '-' + tile.key.replaceAll('/', '-') : '';
  const cached = name ? await readStatic(name) : undefined;
  if (cached && cached.expires > Date.now()) return cached;
  const headers: Record<string, string> = { ...RADAR_HEADERS };
  if (cached?.etag) headers['If-None-Match'] = cached.etag;
  if (cached?.modified) headers['If-Modified-Since'] = cached.modified;
  const uri = layer === 'base' ? 'https://tile.openstreetmap.org/' + tile.key + '.png' : radarUri(layer, tile);
  let retained = false;
  try {
    if (signal.aborted) throw new Error('瓦片请求中止');
    const response = await fetch(uri, { headers, signal });
    const expires = radarExpiry(response.headers, Date.now(), layer === 'base' ? 7 * DAY : DAY);
    if (response.status === 304 && cached) {
      if (expires) await saveStatic(name, cached.image.encodeToBytes(), { expires, etag: cached.etag, modified: cached.modified });
      retained = true;
      return { image: cached.image, expires };
    }
    if (!response.ok) throw new Error('地图瓦片 HTTP ' + response.status);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (signal.aborted) throw new Error('瓦片请求中止');
    const image = decode(bytes);
    if (name && expires) await saveStatic(name, bytes, {
      expires, etag: response.headers.get('etag') ?? undefined, modified: response.headers.get('last-modified') ?? undefined,
    });
    return { image, expires };
  } finally {
    if (!retained) cached?.image.dispose();
  }
}

export async function loadRadarLayer(plan: ReturnType<typeof radarPlan>, layer: RadarLayer, signal: AbortSignal): Promise<Raster> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal.aborted) throw new Error('雷达图层加载中止');
  signal.addEventListener('abort', cancel);
  const timer = setTimeout(cancel, 16_000);
  const images: Raster[] = [];
  try {
    const name = layer === 'base' ? 'map-' + plan.region : '';
    const cached = name ? await readStatic(name) : undefined;
    if (cached && !controller.signal.aborted && cached.expires > Date.now()) return cached;
    cached?.image.dispose();
    if (controller.signal.aborted || !plan.tiles.length) throw new Error('雷达视口不可用');
    // 部分瓦片失败时也要释放已到达和取消后晚到的图像。
    await Promise.all(plan.tiles.map(async (tile, index) => {
      const item = await tileImage(layer, tile, controller.signal);
      if (controller.signal.aborted) item.image.dispose();
      else images[index] = item;
    }));
    if (controller.signal.aborted) throw new Error('雷达图层加载中止');
    const surface = Skia.Surface.Make(512, 512);
    if (!surface) throw new Error('无法创建雷达画布');
    try {
      const canvas = surface.getCanvas();
      canvas.clear(Skia.Color('transparent'));
      const paint = Skia.Paint();
      try {
        plan.tiles.forEach(({ left, top, size }, index) => {
          const { image } = images[index]!;
          canvas.drawImageRect(image, Skia.XYWHRect(0, 0, image.width(), image.height()),
            Skia.XYWHRect(Math.round(left), Math.round(top), size, size), paint);
        });
      } finally {
        paint.dispose();
      }
      const image = surface.makeImageSnapshot();
      try {
        const expires = Math.min(...images.map(item => item.expires));
        if (name && expires > Date.now()) await saveStatic(name, image.encodeToBytes(), { expires });
        if (controller.signal.aborted) throw new Error('雷达图层加载中止');
        return { image, expires, coverage: layer === 'coverage' ? radarCoverage(image) : undefined };
      } catch (error) {
        image.dispose();
        throw error;
      }
    } finally {
      surface.dispose();
    }
  } catch (error) {
    if (!signal.aborted) console.warn('雷达图层加载失败', plan.id, error);
    throw error;
  } finally {
    cancel();
    images.forEach(item => item.image.dispose());
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
  }
}
