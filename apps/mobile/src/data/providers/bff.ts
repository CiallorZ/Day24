/**
 * 走自建 BFF：客户端零密钥，只认 /v1/screen 与 /v1/place/search。
 * 响应必须通过 zod 校验才允许进 UI —— 契约漂移的 bug 在边界就被拦下。
 */
import { Alert, Place, ScreenBundle, ROUTES, gridKey } from '@day24/contract';
import { z } from 'zod';
import type { ScreenRequest, WeatherProvider } from './types';
import { BFF_CLIENT_KEY, getBffBaseUrls } from '../bffConfig';
import { normalizeSavedPlaces } from '../placeIdentity';

const TIMEOUT_MS = 15_000;
// 天气上游有 8 秒预算，配置备用地址时为切换预留时间。
const SCREEN_PRIMARY_MS = 9_000;
const initialScreens = new WeakSet<ScreenBundle>();
export const isInitialScreen = (bundle: ScreenBundle) => initialScreens.has(bundle);

const staleScreens = new WeakSet<ScreenBundle>();

export function isStaleScreen(bundle: ScreenBundle) {
  return staleScreens.has(bundle);
}
const MAX_ERROR_MESSAGE_LENGTH = 160;
const MAX_ZOD_ISSUES = 3;

class BffHttpError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`bff ${status}`);
    this.name = 'BffHttpError';
    this.status = status;
  }
}

export type BffDiagnosticStage = 'fetch' | 'http' | 'json' | 'zod' | 'ok';

export type BffDiagnosticIssue = Readonly<{
  code: string;
  path: string;
  message: string;
}>;

export type BffDiagnostic = Readonly<{
  stage: BffDiagnosticStage;
  host: string;
  path: string;
  attempt: number;
  totalAttempts: number;
  elapsedMs: number;
  timedOut: boolean;
  callerAborted: boolean;
  status?: number;
  errorType?: string;
  errorMessage?: string;
  issues?: readonly BffDiagnosticIssue[];
}>;

type BffTransportMeta = Omit<BffDiagnostic, 'stage' | 'status' | 'errorType' | 'errorMessage' | 'issues'>;
type BffTransportResult = { value: unknown; meta: BffTransportMeta; stale: boolean; initial: boolean };
type AttemptFailure = { stage: 'fetch' | 'http' | 'json'; error: unknown; status?: number };

let lastWeatherDiagnostic: BffDiagnostic | null = null;
let lastBffDiagnostic: BffDiagnostic | null = null;
const diagnosticByError = new WeakMap<object, BffDiagnostic>();

const SearchPlacesResponse = z.object({
  places: z.array(Place),
});

function readDiagnosticHost(baseUrl: string): string {
  try {
    return new URL(baseUrl).host || 'unknown';
  } catch {
    return 'invalid-host';
  }
}

function pathTemplate(path: string): string {
  const cut = path.search(/[?#]/);
  return cut >= 0 ? path.slice(0, cut) : path;
}

function shortMessage(value: string, maxLength = MAX_ERROR_MESSAGE_LENGTH): string {
  const compact = value
    .replace(/\b(?:https?|wss?):\/\/[^\s"'<>]+/gi, '[url]')
    .replace(/\s+/g, ' ')
    .trim();
  if (!compact) return '未知错误';
  return compact.length > maxLength ? `${compact.slice(0, Math.max(1, maxLength - 1))}…` : compact;
}

function diagnosticErrorType(error: unknown): string {
  if (error instanceof Error) return error.name || error.constructor?.name || 'Error';
  return typeof error;
}

function diagnosticErrorMessage(error: unknown): string {
  if (error instanceof Error) return shortMessage(error.message);
  if (typeof error === 'string') return shortMessage(error);
  return shortMessage(String(error));
}

function recordBffDiagnostic(diagnostic: BffDiagnostic): BffDiagnostic {
  lastBffDiagnostic = diagnostic;
  if (diagnostic.path === ROUTES.screen) lastWeatherDiagnostic = diagnostic;
  if (diagnostic.stage !== 'ok') console.warn('[day24:bff]', diagnostic);
  return diagnostic;
}

function attachBffDiagnostic(error: unknown, diagnostic: BffDiagnostic): void {
  if (typeof error === 'object' && error !== null) diagnosticByError.set(error, diagnostic);
}

/** 返回最近一次 BFF 请求的脱敏诊断，供「数据说明」页排查连接与契约问题。 */
export function getLastWeatherDiagnostic() {
  return lastWeatherDiagnostic;
}

export function getLastBffDiagnostic(): BffDiagnostic | null {
  return lastBffDiagnostic;
}

/** 返回与具体错误对象绑定的诊断，避免并发请求时把最后一次诊断串到旧错误上。 */
export function getBffDiagnosticForError(error: unknown): BffDiagnostic | null {
  return typeof error === 'object' && error !== null ? diagnosticByError.get(error) ?? null : null;
}

/**
 * 主备地址故障转移：网络不可达（DNS/SNI/TLS 重置等 fetch 拒绝）、单请求超时或 5xx 时尝试下一个 base URL。
 * 调用方主动 abort、4xx 参数错误不切换备用域（换地址也不会成功）。
 */
async function getJson(path: string, signal?: AbortSignal, headers?: Record<string, string>): Promise<BffTransportResult> {
  const bases = getBffBaseUrls();
  let lastError: unknown;
  const template = pathTemplate(path);
  const deadline = Date.now() + TIMEOUT_MS;
  for (let index = 0; index < bases.length; index += 1) {
    if (signal?.aborted) throw lastError ?? new Error('request aborted');
    const baseUrl = bases[index]!;
    const startedAt = Date.now();
    const ctrl = new AbortController();
    let timedOut = false;
    let callerAborted = false;
    const remaining = template === ROUTES.screen ? deadline - startedAt : TIMEOUT_MS;
    if (remaining <= 0) throw lastError;
    const budget = template === ROUTES.screen && index === 0 && bases.length > 1
      ? Math.min(SCREEN_PRIMARY_MS, remaining) : remaining;
    // 部分原生传输在终止后仍会返回数据，读取响应体也必须遵守同一截止时间。
    let interrupt!: (error: Error) => void;
    const interrupted = new Promise<never>((_, reject) => { interrupt = reject; });
    const stop = () => {
      const error = new Error(timedOut ? 'request timed out' : 'request aborted');
      error.name = 'AbortError';
      interrupt(error);
      ctrl.abort();
    };
    const timer = setTimeout(() => {
      timedOut = true;
      stop();
    }, budget);
    const onAbort = () => {
      callerAborted = true;
      stop();
    };
    signal?.addEventListener('abort', onAbort);
    let stale = false;
    let initial = false;
    let value: unknown;
    let failure: AttemptFailure | undefined;
    try {
      let res: Response | undefined;
      try {
        res = await Promise.race([fetch(`${baseUrl}${path}`, {
          headers: {
            ...(BFF_CLIENT_KEY ? { 'x-day24-client': BFF_CLIENT_KEY } : {}),
            ...headers,
          },
          signal: ctrl.signal,
        }), interrupted]);
      } catch (error) {
        failure = { stage: 'fetch', error };
      }
      if (!failure) {
        if (!res) {
          failure = { stage: 'fetch', error: new Error('empty fetch response') };
        } else if (!res.ok) {
          failure = { stage: 'http', error: new BffHttpError(res.status), status: res.status };
        } else {
          try {
            initial = res.headers?.get('x-day24-stage') === 'initial';
            stale = res.headers?.get('x-cache') === 'stale';
            value = await Promise.race([res.json(), interrupted]);
          } catch (error) {
            failure = { stage: 'json', error };
          }
        }
      }
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }

    if (!failure && (callerAborted || timedOut)) {
      failure = { stage: 'fetch', error: Object.assign(new Error('request aborted'), { name: 'AbortError' }) };
    }
    const meta: BffTransportMeta = {
      host: readDiagnosticHost(baseUrl),
      path: template,
      attempt: index + 1,
      totalAttempts: bases.length,
      elapsedMs: Math.max(0, Date.now() - startedAt),
      timedOut,
      callerAborted,
    };
    if (!failure) {
      recordBffDiagnostic({ ...meta, stage: 'ok' });
      return { value, meta, stale, initial };
    }

    lastError = failure.error;
    const diagnostic = recordBffDiagnostic({
      ...meta,
      stage: failure.stage,
      ...(failure.status !== undefined ? { status: failure.status } : {}),
      errorType: diagnosticErrorType(failure.error),
      errorMessage: diagnosticErrorMessage(failure.error),
    });
    attachBffDiagnostic(failure.error, diagnostic);
    if (callerAborted) throw failure.error;
    if (failure.status !== undefined && failure.status < 500) throw failure.error;
  }
  throw lastError;
}

function parseWithDiagnostic<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  response: BffTransportResult,
  label: string,
): z.infer<TSchema> {
  const parsed = schema.safeParse(response.value);
  if (parsed.success) {
    recordBffDiagnostic({ ...response.meta, stage: 'ok' });
    return parsed.data;
  }

  const issues = parsed.error.issues.slice(0, MAX_ZOD_ISSUES).map((issue) => ({
    code: String(issue.code),
    path: issue.path.length > 0 ? issue.path.join('.') : '(root)',
    message: shortMessage(issue.message, 120),
  }));
  const diagnostic = recordBffDiagnostic({
    ...response.meta,
    stage: 'zod',
    errorType: diagnosticErrorType(parsed.error),
    errorMessage: shortMessage(`${label}校验失败：${parsed.error.issues.length} 项`, 120),
    issues,
  });
  attachBffDiagnostic(parsed.error, diagnostic);
  throw parsed.error;
}

async function expectSchema<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  path: string,
  label: string,
  signal?: AbortSignal,
  headers?: Record<string, string>,
): Promise<z.infer<TSchema>> {
  return parseWithDiagnostic(schema, await getJson(path, signal, headers), label);
}

export const bffProvider: WeatherProvider = {
  id: 'bff',
  async getScreen({ place, hours, days, units, aqiScale, signal, fresh, progressive }: ScreenRequest) {
    const q = new URLSearchParams({
      lat: String(place.lat),
      lon: String(place.lon),
      tz: place.tz,
      hours: String(hours),
      days: String(days),
      units,
      aqiScale,
      name: place.name,
    });
    const response = await getJson(
      `${ROUTES.screen}?${q}`, signal,
      {
        ...(fresh ? { 'x-day24-refresh': '1', 'cache-control': 'no-cache' } : {}),
        ...(days === 7 && progressive ? { 'x-day24-progressive': '1' } : {}),
      },
    );
    const schema = ScreenBundle.refine(bundle =>
      bundle.units === units && bundle.place.tz === place.tz
      && gridKey(bundle.place.lat, bundle.place.lon) === gridKey(place.lat, place.lon),
    { message: '天气响应与请求地点、时区或单位不符' });
    const bundle = parseWithDiagnostic(schema, response, 'ScreenBundle');
    if (response.stale) staleScreens.add(bundle);
    if (response.initial) initialScreens.add(bundle);
    return bundle;
  },
  async getAlert({ place, hours, days, units, aqiScale, id, signal }: ScreenRequest & { id: string }) {
    const q = new URLSearchParams({
      lat: String(place.lat),
      lon: String(place.lon),
      tz: place.tz,
      hours: String(hours),
      days: String(days),
      units,
      aqiScale,
      name: place.name,
      id,
    });
    try {
      return await expectSchema(Alert, `${ROUTES.alert}?${q}`, 'Alert', signal);
    } catch (error) {
      if (error instanceof BffHttpError && error.status === 404) return null;
      throw error;
    }
  },
  async search(query: string, signal?: AbortSignal) {
    // v=2 绕过旧 Worker 曾缓存的空结果，同时保留服务端按查询词返回静态城市索引。
    const result = await expectSchema(
      SearchPlacesResponse,
      `${ROUTES.search}?q=${encodeURIComponent(query)}&v=2`,
      '城市搜索',
      signal,
    );
    return normalizeSavedPlaces(result.places);
  },
};
