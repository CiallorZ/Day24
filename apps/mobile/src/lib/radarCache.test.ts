/// <reference types="jest" />
import { Skia } from '@shopify/react-native-skia';
import { radarPlan } from './radar';
import { loadRadarLayer, radarCoverage } from './radarCache';

jest.mock('expo-file-system', () => {
  const disk = new Map<string, string | Uint8Array>();
  return {
    Paths: { cache: 'cache' },
    Directory: class { exists = true; list() { return []; } },
    File: class {
      name: string; constructor(_: unknown, key: string) { this.name = key; }
      get exists() { return disk.has(this.name); }
      async write(value: string | Uint8Array) { disk.set(this.name, value); }
      async text() { return disk.get(this.name); }
      async bytes() { return disk.get(this.name); }
    },
  };
});
jest.mock('@shopify/react-native-skia', () => {
  const image = () => ({ width: () => 256, height: () => 256, dispose: jest.fn(), encodeToBytes: () => new Uint8Array([1]) });
  return { Skia: {
    Color: jest.fn(), Paint: jest.fn(() => ({ dispose() {} })), XYWHRect: jest.fn(),
    Data: { fromBytes: () => ({ dispose() {} }) }, Image: { MakeImageFromEncoded: jest.fn(image) },
    Surface: { Make: jest.fn(() => ({
      getCanvas: () => ({ clear() {}, drawImageRect() {} }), makeImageSnapshot: image, dispose() {},
    })) },
  } };
});

afterEach(() => { jest.restoreAllMocks(); });

test('重新进入直接读取合成底图，换回波不重新拼接或下载底图', async () => {
  const fetcher = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => ({
    ok: true, status: 200, headers: { get: () => null }, arrayBuffer: async () => new ArrayBuffer(4),
  } as unknown as Response));
  const signal = new AbortController().signal;
  const plan = radarPlan(23.02, 113.12, 7, 'base');
  await loadRadarLayer(plan, 'base', signal);
  await loadRadarLayer(plan, 'base', signal);
  expect(fetcher).toHaveBeenCalledTimes(plan.tiles.length);
  expect(Skia.Surface.Make).toHaveBeenCalledTimes(1);
  const frame = { path: '/v2/radar/123', time: 123000 };
  const next = radarPlan(23.02, 113.12, 7, frame);
  await loadRadarLayer(next, frame, signal);
  expect(fetcher).toHaveBeenCalledTimes(plan.tiles.length + next.tiles.length);
  expect(fetcher.mock.calls.slice(plan.tiles.length).every(([uri]) => String(uri).includes(frame.path + '/'))).toBe(true);
});

test('覆盖遮罩区分整幅无覆盖、仅周边、中心有覆盖与读取失败', () => {
  const pixels = new Uint8Array(512 * 512 * 4).fill(255);
  const image = { readPixels: () => pixels } as unknown as Parameters<typeof radarCoverage>[0];
  expect(radarCoverage(image)).toBe('none');
  pixels[3] = 0;
  expect(radarCoverage(image)).toBe('nearby');
  pixels[(256 * 512 + 256) * 4 + 3] = 0;
  expect(radarCoverage(image)).toBe('local');
  expect(() => radarCoverage({ readPixels: () => null } as unknown as typeof image)).toThrow('读取失败');
});

test('取消不发请求，部分失败释放已解码的瓦片且不合成残图', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const frame = { path: '/v2/radar/456', time: 456000 };
  const plan = radarPlan(23.02, 113.12, 7, frame);
  const controller = new AbortController();
  controller.abort();
  const fetcher = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => ({
    ok: true, status: 200, headers: { get: () => null }, arrayBuffer: async () => new ArrayBuffer(4),
  } as unknown as Response));
  await expect(loadRadarLayer(plan, frame, controller.signal)).rejects.toThrow('中止');
  expect(fetcher).not.toHaveBeenCalled();
  const decode = jest.mocked(Skia.Image.MakeImageFromEncoded);
  decode.mockClear();
  jest.mocked(Skia.Surface.Make).mockClear();
  fetcher.mockImplementationOnce(async () => {
    await new Promise(resolve => setTimeout(resolve, 1));
    throw new Error('断网');
  });
  await expect(loadRadarLayer(plan, frame, new AbortController().signal)).rejects.toThrow('断网');
  expect(decode).toHaveBeenCalledTimes(plan.tiles.length - 1);
  for (const result of decode.mock.results) expect(result.value.dispose).toHaveBeenCalledTimes(1);
  expect(Skia.Surface.Make).not.toHaveBeenCalled();
  expect(warn).toHaveBeenCalledWith('雷达图层加载失败', frame.path, expect.any(Error));
});
