/// <reference types="jest" />
import { mockProvider } from './mock';
import { bffProvider, isInitialScreen, isStaleScreen, getBffDiagnosticForError, getLastBffDiagnostic, getLastWeatherDiagnostic } from './bff';
import { getBffBaseUrls, normalizeBffBaseUrl } from '../bffConfig';

const ENV_KEYS = ['EXPO_PUBLIC_BFF_URL', 'EXPO_PUBLIC_BFF_FALLBACK_URL'] as const;
let savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  delete process.env.EXPO_PUBLIC_BFF_URL;
  delete process.env.EXPO_PUBLIC_BFF_FALLBACK_URL;
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.useRealTimers();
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
  expect(String(fetchSpy.mock.calls[1]?.[0])).toContain('v=2');
  expect(getLastBffDiagnostic()).toMatchObject({
    stage: 'ok',
    host: 'day24-bff.io2oul.workers.dev',
    path: '/v1/place/search',
    attempt: 2,
    totalAttempts: 2,
    timedOut: false,
    callerAborted: false,
  });
});

test('搜索结果进入界面前后统一简体并归并同城记录', async () => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      places: [
        { id: 'sg', name: '新加坡', admin: '新加坡', lat: 1.3521, lon: 103.8198, tz: 'Asia/Singapore' },
        { id: 'om-sg', name: '新加坡', admin: '新加坡', lat: 1.36667, lon: 103.8, tz: 'Asia/Singapore' },
        { id: 'om-ldn', name: '倫敦', admin: '英格蘭 · 英國', lat: 51.50853, lon: -0.12574, tz: 'Europe/London' },
      ],
    }),
  } as Response);

  const places = await bffProvider.search('London');
  expect(places.map((item) => item.id)).toEqual(['sg', 'om-ldn']);
  expect(places[1]).toMatchObject({ name: '伦敦', admin: '英格兰 · 英国' });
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
  expect(getLastBffDiagnostic()).toMatchObject({
    stage: 'http',
    host: 'api.example.com',
    path: '/v1/place/search',
    attempt: 1,
    totalAttempts: 2,
    status: 400,
    errorType: 'BffHttpError',
  });

  fail.mockClear();
  const ctrl = new AbortController();
  fail.mockImplementationOnce((_url: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => new Promise((_resolve, reject) => {
    const sig = init?.signal as AbortSignal;
    sig.addEventListener('abort', () => reject(new Error('Aborted')), { once: true });
    ctrl.abort();
  }));
  await expect(bffProvider.search('北京', ctrl.signal)).rejects.toBeDefined();
  expect(fail).toHaveBeenCalledTimes(1);
  expect(getLastBffDiagnostic()).toMatchObject({
    stage: 'fetch',
    attempt: 1,
    totalAttempts: 2,
    timedOut: false,
    callerAborted: true,
    errorType: 'Error',
  });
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
  expect(getLastBffDiagnostic()).toMatchObject({
    stage: 'http',
    host: 'backup.example.com',
    path: '/v1/alert',
    attempt: 2,
    totalAttempts: 2,
    status: 503,
    errorType: 'BffHttpError',
  });
});

const screenRequest = {
  place: { id: 'fs', name: '佛山市', lat: 23.0215, lon: 113.1214, tz: 'Asia/Shanghai' },
  hours: 48,
  days: 7,
  units: 'metric' as const,
  aqiScale: 'cn' as const,
};

test('单次请求 15 秒超时后记录脱敏诊断且不泄漏查询参数', async () => {
  jest.useFakeTimers();
  process.env.EXPO_PUBLIC_BFF_URL = 'https://user:pass@api.example.com:8443';
  jest.spyOn(globalThis, 'fetch').mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => {
    const signal = init?.signal;
    const rejectAbort = () => {
      const error = new Error('This operation was aborted');
      error.name = 'AbortError';
      reject(error);
    };
    if (signal?.aborted) rejectAbort();
    else signal?.addEventListener('abort', rejectAbort, { once: true });
  }));

  const pending = bffProvider.getScreen(screenRequest);
  const rejection = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  await jest.advanceTimersByTimeAsync(15_000);
  await rejection;

  expect(getLastBffDiagnostic()).toMatchObject({
    stage: 'fetch',
    host: 'api.example.com:8443',
    path: '/v1/screen',
    attempt: 1,
    totalAttempts: 1,
    timedOut: true,
    callerAborted: false,
    errorType: 'AbortError',
  });
  const warned = JSON.stringify((console.warn as jest.Mock).mock.calls);
  expect(warned).toContain('[day24:bff]');
  expect(warned).not.toContain('佛山市');
  expect(warned).not.toContain('23.0215');
  expect(warned).not.toContain('113.1214');
  expect(warned).not.toContain('name=');
  expect(warned).not.toContain(encodeURIComponent('佛山市'));
  expect(warned).not.toContain('pass');
});

test('fetch 错误消息里的完整 URL 在诊断日志中会被替换为占位符', async () => {
  process.env.EXPO_PUBLIC_BFF_URL = 'https://api.example.com';
  jest.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
    new TypeError('Network request failed: https://api.example.com/v1/screen?lat=23.0215&lon=113.1214&name=%E4%BD%9B%E5%B1%B1%E5%B8%82'),
  );

  await expect(bffProvider.getScreen(screenRequest)).rejects.toThrow('Network request failed');
  const warned = JSON.stringify((console.warn as jest.Mock).mock.calls);
  expect(warned).toContain('[url]');
  expect(warned).not.toContain('lat=23.0215');
  expect(warned).not.toContain('lon=113.1214');
  expect(warned).not.toContain('name=');
  expect(warned).not.toContain('%E4%BD%9B%E5%B1%B1%E5%B8%82');
});

test('响应 JSON 解析失败归类为 json 阶段', async () => {
  process.env.EXPO_PUBLIC_BFF_URL = 'https://api.example.com';
  jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
    ok: true,
    json: async () => {
      throw new SyntaxError('Unexpected token < in JSON');
    },
  } as unknown as Response);

  await expect(bffProvider.getScreen(screenRequest)).rejects.toBeInstanceOf(SyntaxError);
  expect(getLastBffDiagnostic()).toMatchObject({
    stage: 'json',
    host: 'api.example.com',
    path: '/v1/screen',
    attempt: 1,
    totalAttempts: 1,
    errorType: 'SyntaxError',
    errorMessage: 'Unexpected token < in JSON',
  });
});

test('ScreenBundle 契约校验失败归类为 zod 阶段并只保留前三条问题', async () => {
  process.env.EXPO_PUBLIC_BFF_URL = 'https://api.example.com';
  jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
    ok: true,
    json: async () => ({}),
  } as Response);

  await expect(bffProvider.getScreen(screenRequest)).rejects.toMatchObject({ name: 'ZodError' });
  const diagnostic = getLastBffDiagnostic();
  expect(diagnostic).toMatchObject({
    stage: 'zod',
    host: 'api.example.com',
    path: '/v1/screen',
    attempt: 1,
    totalAttempts: 1,
    errorType: 'ZodError',
  });
  expect(diagnostic?.issues).toHaveLength(3);
  expect(diagnostic?.issues?.every((issue) => issue.path.length > 0 && issue.code.length > 0)).toBe(true);
});

test('4xx 不切换备用域，诊断保留首个地址与 HTTP 状态', async () => {
  process.env.EXPO_PUBLIC_BFF_URL = 'https://api.example.com';
  process.env.EXPO_PUBLIC_BFF_FALLBACK_URL = 'https://backup.example.com';
  const fetchSpy = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValue({ ok: false, status: 429, json: async () => ({}) } as Response);

  await expect(bffProvider.getScreen(screenRequest)).rejects.toThrow('bff 429');
  expect(fetchSpy).toHaveBeenCalledTimes(1);
  expect(getLastBffDiagnostic()).toMatchObject({
    stage: 'http',
    host: 'api.example.com',
    attempt: 1,
    totalAttempts: 2,
    status: 429,
  });
});

test('诊断绑定到具体错误，后续请求不会污染旧错误的文案依据', async () => {
  process.env.EXPO_PUBLIC_BFF_URL = 'https://api.example.com';
  const fetchSpy = jest.spyOn(globalThis, 'fetch');
  fetchSpy.mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) } as Response);

  let staleError: unknown;
  try {
    await bffProvider.getScreen(screenRequest);
  } catch (error) {
    staleError = error;
  }
  expect(staleError).toBeDefined();
  expect(getBffDiagnosticForError(staleError)).toMatchObject({ stage: 'http', status: 503 });

  fetchSpy.mockResolvedValueOnce({
    ok: true,
    json: async () => {
      throw new SyntaxError('Unexpected token');
    },
  } as unknown as Response);
  await expect(bffProvider.getScreen(screenRequest)).rejects.toBeInstanceOf(SyntaxError);

  expect(getLastBffDiagnostic()).toMatchObject({ stage: 'json' });
  expect(getBffDiagnosticForError(staleError)).toMatchObject({ stage: 'http', status: 503 });
});

test('搜索响应契约不合法时抛出 ZodError 并记录 zod 诊断', async () => {
  process.env.EXPO_PUBLIC_BFF_URL = 'https://api.example.com';
  jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
    ok: true,
    json: async () => ({ places: [{ id: 'broken', name: '缺坐标' }] }),
  } as Response);

  let searchError: unknown;
  try {
    await bffProvider.search('北京');
  } catch (error) {
    searchError = error;
  }
  expect(searchError).toMatchObject({ name: 'ZodError' });
  expect(getBffDiagnosticForError(searchError)).toMatchObject({
    stage: 'zod',
    path: '/v1/place/search',
    errorType: 'ZodError',
  });
});

test('搜索响应 HTTP 200 但缺少 places 字段时按契约错误处理', async () => {
  process.env.EXPO_PUBLIC_BFF_URL = 'https://api.example.com';
  jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
    ok: true,
    json: async () => ({}),
  } as Response);

  let searchError: unknown;
  try {
    await bffProvider.search('北京');
  } catch (error) {
    searchError = error;
  }

  expect(searchError).toMatchObject({ name: 'ZodError' });
  expect(getBffDiagnosticForError(searchError)).toMatchObject({
    stage: 'zod',
    path: '/v1/place/search',
    errorType: 'ZodError',
  });
});

test('搜索响应显式返回空数组时视为合法空结果', async () => {
  process.env.EXPO_PUBLIC_BFF_URL = 'https://api.example.com';
  jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
    ok: true,
    json: async () => ({ places: [] }),
  } as Response);

  await expect(bffProvider.search('不存在的城市')).resolves.toEqual([]);
  expect(getLastBffDiagnostic()).toMatchObject({
    stage: 'ok',
    path: '/v1/place/search',
  });
});

test('城市搜索不会覆盖多日天气请求的诊断状态', async () => {
  const sample = await mockProvider.getScreen({ ...screenRequest, days: 14 });
  const fetchSpy = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce({ ok: true, json: async () => sample } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => ({ places: [] }) } as Response);
  await bffProvider.getScreen({ ...screenRequest, days: 14 });
  await bffProvider.search('佛山');
  expect(new URL(String(fetchSpy.mock.calls[0]![0])).searchParams.get('days')).toBe('14');
  expect(getLastWeatherDiagnostic()).toMatchObject({ stage: 'ok', path: '/v1/screen' });
  expect(getLastBffDiagnostic()).toMatchObject({ stage: 'ok', path: '/v1/place/search' });
});

test('天气主备共享总预算，原生请求忽略取消也不会无限等待', async () => {
  jest.useFakeTimers();
  process.env.EXPO_PUBLIC_BFF_FALLBACK_URL = 'https://fallback.example.com';
  const spy = jest.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));
  const rejected = expect(bffProvider.getScreen(screenRequest)).rejects.toMatchObject({ name: 'AbortError' });
  await jest.advanceTimersByTimeAsync(9000);
  expect(spy).toHaveBeenCalledTimes(2);
  expect(spy.mock.calls[0]![1]!.signal!.aborted).toBe(true);
  await jest.advanceTimersByTimeAsync(6000);
  await rejected;
  expect(getLastWeatherDiagnostic()).toMatchObject({ timedOut: true, attempt: 2, elapsedMs: 6000 });
});

test('读取天气响应体期间取消，不切备用地址也不接受迟到数据', async () => {
  process.env.EXPO_PUBLIC_BFF_FALLBACK_URL = 'https://fallback.example.com';
  const ctrl = new AbortController();
  const spy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true, json: () => { ctrl.abort(); return new Promise(() => {}); },
  } as Response);
  await expect(bffProvider.getScreen({ ...screenRequest, signal: ctrl.signal })).rejects.toMatchObject({ name: 'AbortError' });
  expect(spy).toHaveBeenCalledTimes(1);
  expect(getLastWeatherDiagnostic()).toMatchObject({ stage: 'json', callerAborted: true });
});

test('网格中心响应可用，陈旧标记只跟随本次结果，异地响应被拒绝', async () => {
  const sample = await mockProvider.getScreen(screenRequest);
  const grid = { ...sample, place: { ...sample.place, lat: 23.02, lon: 113.12 } };
  const spy = jest.spyOn(globalThis, 'fetch');
  for (const status of ['stale', 'refresh']) {
    spy.mockResolvedValueOnce({ ok: true, headers: new Headers({ 'x-cache': status }), json: async () => grid } as Response);
    expect(isStaleScreen(await bffProvider.getScreen(screenRequest))).toBe(status === 'stale');
  }
  spy.mockResolvedValueOnce({ ok: true, json: async () => ({ ...grid, place: { ...grid.place, lat: 39.9 } }) } as Response);
  await expect(bffProvider.getScreen(screenRequest)).rejects.toThrow('请求地点');
  expect(getLastWeatherDiagnostic()).toMatchObject({ stage: 'zod' });
});

test('渐进式七日请求识别首包，全量续取不强制刷新、不重复请求首包', async () => {
  const sample = await mockProvider.getScreen(screenRequest);
  const spy = jest.spyOn(globalThis, 'fetch');
  for (const stage of ['initial', 'full']) {
    spy.mockResolvedValueOnce({ ok: true, headers: new Headers({ 'x-day24-stage': stage }), json: async () => sample } as Response);
    const bundle = await bffProvider.getScreen({ ...screenRequest, progressive: stage === 'initial' });
    expect(isInitialScreen(bundle)).toBe(stage === 'initial');
  }
  expect(spy.mock.calls[0]![1]?.headers).toMatchObject({ 'x-day24-progressive': '1' });
  expect(spy.mock.calls[1]![1]?.headers).not.toHaveProperty('x-day24-progressive');
  expect(spy.mock.calls[1]![1]?.headers).not.toHaveProperty('x-day24-refresh');
});
