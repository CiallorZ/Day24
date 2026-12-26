/// <reference types="jest" />
import { bffProvider } from './bff';
import { getBffBaseUrls, normalizeBffBaseUrl } from '../bffConfig';

const ENV_KEYS = ['EXPO_PUBLIC_BFF_URL', 'EXPO_PUBLIC_BFF_FALLBACK_URL'] as const;
let savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  delete process.env.EXPO_PUBLIC_BFF_URL;
  delete process.env.EXPO_PUBLIC_BFF_FALLBACK_URL;
});

afterEach(() => {
  jest.restoreAllMocks();
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

test('normalizeBffBaseUrl 去尾斜杠与空白，getBffBaseUrls 去重', () => {
  expect(normalizeBffBaseUrl(' https://api.example.com/// ')).toBe('https://api.example.com');
  expect(normalizeBffBaseUrl(undefined)).toBe('');
  process.env.EXPO_PUBLIC_BFF_URL = 'https://api.example.com/';
  process.env.EXPO_PUBLIC_BFF_FALLBACK_URL = 'https://backup.example.workers.dev/';
  expect(getBffBaseUrls()).toEqual(['https://api.example.com', 'https://backup.example.workers.dev']);

  process.env.EXPO_PUBLIC_BFF_FALLBACK_URL = 'https://api.example.com';
  expect(getBffBaseUrls()).toEqual(['https://api.example.com']);
});

test('主地址网络不可达（SNI/TLS 重置抛 TypeError）时自动切到备用地址，URL 无双斜杠', async () => {
  process.env.EXPO_PUBLIC_BFF_URL = 'https://api.example.com/';
  process.env.EXPO_PUBLIC_BFF_FALLBACK_URL = 'https://day24-bff.io2oul.workers.dev/';
  const fetchSpy = jest.spyOn(globalThis, 'fetch')
    .mockRejectedValueOnce(new TypeError('Network request failed'))
    .mockResolvedValueOnce({ ok: true, json: async () => ({ places: [{ id: 'p1', name: '北京', lat: 39.9, lon: 116.4, tz: 'Asia/Shanghai' }] }) } as Response);

  const places = await bffProvider.search('北京');
  expect(places).toHaveLength(1);
  expect(fetchSpy).toHaveBeenCalledTimes(2);
  expect(String(fetchSpy.mock.calls[0]?.[0])).toMatch(/^https:\/\/api\.example\.com\/v1\/place\/search\?/);
  expect(String(fetchSpy.mock.calls[1]?.[0])).toMatch(/^https:\/\/day24-bff\.io2oul\.workers\.dev\/v1\/place\/search\?/);
});

test('主地址 502 也会尝试备用域，4xx 或调用方主动 abort 则不切换', async () => {
  process.env.EXPO_PUBLIC_BFF_URL = 'https://api.example.com';
  process.env.EXPO_PUBLIC_BFF_FALLBACK_URL = 'https://backup.example.com';

  const fail = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce({ ok: false, status: 502, json: async () => ({}) } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => ({ places: [] }) } as Response);
  await bffProvider.search('上海');
  expect(fail).toHaveBeenCalledTimes(2);

  fail.mockClear();
  fail.mockReset().mockResolvedValue({ ok: false, status: 400, json: async () => ({}) } as Response);
  await expect(bffProvider.search('')).rejects.toThrow('bff 400');
  expect(fail).toHaveBeenCalledTimes(1);

  fail.mockClear();
  const ctrl = new AbortController();
  fail.mockImplementationOnce((_url: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => new Promise((_resolve, reject) => {
    const sig = init?.signal as AbortSignal;
    sig.addEventListener('abort', () => reject(new Error('Aborted')), { once: true });
    ctrl.abort();
  }));
  await expect(bffProvider.search('北京', ctrl.signal)).rejects.toBeDefined();
  expect(fail).toHaveBeenCalledTimes(1);
});

const alertPlace = { id: '39.98,116.32', name: '北京', lat: 39.98, lon: 116.32, tz: 'Asia/Shanghai' };
const alertRequest = { place: alertPlace, hours: 48, days: 7, units: 'metric' as const, aqiScale: 'cn' as const, id: 'a1' };
const alertFixture = {
  id: 'a1',
  title: '暴雨黄色预警',
  level: 'yellow' as const,
  type: '暴雨',
  issuedAt: '2026-12-24T00:00:00Z',
  expiresAt: null,
  source: '北京气象台',
  description: '预计未来六小时有暴雨。',
};

test('getAlert 在 404 时返回 null，且不切换备用域', async () => {
  process.env.EXPO_PUBLIC_BFF_URL = 'https://api.example.com';
  process.env.EXPO_PUBLIC_BFF_FALLBACK_URL = 'https://backup.example.com';
  const fetchSpy = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValue({ ok: false, status: 404, json: async () => ({}) } as Response);

  await expect(bffProvider.getAlert!(alertRequest)).resolves.toBeNull();
  expect(fetchSpy).toHaveBeenCalledTimes(1);
  expect(String(fetchSpy.mock.calls[0]?.[0])).toMatch(/^https:\/\/api\.example\.com\/v1\/alert\?/);
});

test('getAlert 对其他 4xx 直接抛错，不切换备用域', async () => {
  process.env.EXPO_PUBLIC_BFF_URL = 'https://api.example.com';
  process.env.EXPO_PUBLIC_BFF_FALLBACK_URL = 'https://backup.example.com';
  const fetchSpy = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValue({ ok: false, status: 403, json: async () => ({}) } as Response);

  await expect(bffProvider.getAlert!(alertRequest)).rejects.toThrow('bff 403');
  expect(fetchSpy).toHaveBeenCalledTimes(1);
});

test('getAlert 在 502 和网络失败时切到备用域并解析正文', async () => {
  process.env.EXPO_PUBLIC_BFF_URL = 'https://api.example.com';
  process.env.EXPO_PUBLIC_BFF_FALLBACK_URL = 'https://backup.example.com';
  const fetchSpy = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce({ ok: false, status: 502, json: async () => ({}) } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => alertFixture } as Response);

  await expect(bffProvider.getAlert!(alertRequest)).resolves.toEqual(alertFixture);
  expect(fetchSpy).toHaveBeenCalledTimes(2);
  expect(String(fetchSpy.mock.calls[1]?.[0])).toMatch(/^https:\/\/backup\.example\.com\/v1\/alert\?/);

  fetchSpy.mockClear();
  fetchSpy
    .mockRejectedValueOnce(new TypeError('Network request failed'))
    .mockResolvedValueOnce({ ok: true, json: async () => alertFixture } as Response);
  await expect(bffProvider.getAlert!(alertRequest)).resolves.toEqual(alertFixture);
  expect(fetchSpy).toHaveBeenCalledTimes(2);
});

test('getAlert 所有地址失败时继续抛出错误', async () => {
  process.env.EXPO_PUBLIC_BFF_URL = 'https://api.example.com';
  process.env.EXPO_PUBLIC_BFF_FALLBACK_URL = 'https://backup.example.com';
  const fetchSpy = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce({ ok: false, status: 502, json: async () => ({}) } as Response)
    .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) } as Response);

  await expect(bffProvider.getAlert!(alertRequest)).rejects.toThrow('bff 503');
  expect(fetchSpy).toHaveBeenCalledTimes(2);
});
