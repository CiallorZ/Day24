import type { Env } from './types.js';
import { UpstreamError } from './qweather.js';

export type CaiyunValue = { value: number; datetime?: string; date?: string };
export type CaiyunWind = { datetime?: string; date?: string; speed: number; direction: number };
export type CaiyunDailyValue = { date: string; min: number; max: number; avg: number; probability?: number };
export type CaiyunResponse = {
  status: string;
  server_time: number;
  timezone: string;
  unit?: string;
  result: {
    realtime: {
      temperature: number;
      apparent_temperature: number;
      humidity: number;
      cloudrate: number;
      skycon: string;
      visibility: number;
      pressure: number;
      dswrf?: number;
      wind: { speed: number; direction: number };
      precipitation: { local: { intensity: number; datasource?: string }; nearest?: { distance: number; intensity: number } };
      air_quality?: { pm25: number; pm10: number; o3: number; so2: number; no2: number; co: number; aqi: { chn: number; usa: number }; description: { chn: string; usa: string } };
      life_index?: Record<string, { index: number; desc: string }>;
    };
    hourly: {
      description?: string;
      temperature: CaiyunValue[];
      apparent_temperature: CaiyunValue[];
      precipitation: Array<CaiyunValue & { probability: number }>;
      skycon: Array<{ datetime: string; value: string }>;
      wind: CaiyunWind[];
      humidity: CaiyunValue[];
      cloudrate: CaiyunValue[];
      pressure: CaiyunValue[];
      visibility: CaiyunValue[];
      dswrf?: CaiyunValue[];
      air_quality?: { aqi: Array<{ datetime: string; value: { chn: number; usa: number } }>; pm25?: CaiyunValue[] };
    };
    daily: {
      astro: Array<{ date: string; sunrise: { time: string }; sunset: { time: string } }>;
      temperature: CaiyunDailyValue[];
      precipitation: CaiyunDailyValue[];
      skycon: Array<{ date: string; value: string }>;
      skycon_08h_20h?: Array<{ date: string; value: string }>;
      wind: Array<{ date: string; avg: { speed: number; direction: number }; max: { speed: number; direction: number } }>;
      humidity: CaiyunDailyValue[];
      cloudrate: CaiyunDailyValue[];
      visibility: CaiyunDailyValue[];
      dswrf?: CaiyunDailyValue[];
      air_quality?: { aqi: Array<{ date: string; avg: { chn: number; usa: number }; max: { chn: number; usa: number } }> };
      life_index?: Record<string, Array<{ date: string; index: string; desc: string }>>;
    };
    minutely?: { datasource: string; precipitation_2h: number[]; probability?: number[]; accumulation?: number[]; description?: string };
  alert?: { content?: Array<Record<string, unknown>>; adcodes?: Array<{ adcode: number; name: string }> | null };
    forecast_keypoint?: string;
  };
};

/** The documented form encoding, including the Go example's padded URL-safe Base64. */
export function encodeQueryComponent(value: string): string {
  return encodeURIComponent(value)
    .replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, '+');
}

export function signatureInput(path: string, query: Record<string, string>, appKey: string, nonce: string, timestamp: number): string {
  const canonical = Object.keys(query).sort().map((key) => `${encodeQueryComponent(key)}=${encodeQueryComponent(query[key] ?? '')}`).join('&');
  return `GET:${path}:${canonical}:${appKey}:${nonce}:${timestamp}`;
}

export async function signCaiyun(secret: string, input: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(input));
  return btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_');
}

/** The currently provisioned credentials use v2.6 token-path authentication.
 * Signed requests are kept for accounts that explicitly enable key/secret authentication.
 */
export async function fetchCaiyunToken(token: string, lat: number, lon: number, hours: number, days: number): Promise<CaiyunResponse> {
  const query = new URLSearchParams({ alert: 'true', dailysteps: String(Math.max(3, days)), hourlysteps: String(hours), lang: 'zh_CN', unit: 'metric:v2' });
  const response = await fetch(`https://api.caiyunapp.com/v2.6/${token}/${lon},${lat}/weather?${query}`, {
    headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000),
  });
  const body = await response.text();
  if (!response.ok) throw new UpstreamError(response.status, '/v2.6/[redacted]/weather', body);
  const parsed = JSON.parse(body) as CaiyunResponse & { error?: string };
  if (parsed.status !== 'ok' || !parsed.result?.realtime || !parsed.result.hourly || !parsed.result.daily) {
    throw new UpstreamError(502, '/v2.6/[redacted]/weather', parsed.error ?? 'incomplete weather response');
  }
  return parsed;
}

export async function fetchCaiyun(env: Env, lat: number, lon: number, hours: number, days: number): Promise<CaiyunResponse> {
  const appKey = env.CAIYUN_APP_KEY;
  const secret = env.CAIYUN_APP_SECRET;
  if (!appKey) throw new UpstreamError(503, 'caiyun configuration', 'missing server credentials');
  if (!secret || env.CAIYUN_AUTH_MODE === 'token') return fetchCaiyunToken(appKey, lat, lon, hours, days);
  const path = `/v2.6/${appKey}/${lon},${lat}/weather`;
  const query: Record<string, string> = { alert: 'true', dailysteps: String(Math.max(3, days)), hourlysteps: String(hours), lang: 'zh_CN', unit: 'metric:v2' };
  const timestamp = Math.floor(Date.now() / 1000);
  const nonce = crypto.randomUUID();
  const signature = await signCaiyun(secret, signatureInput(path, query, appKey, nonce, timestamp));
  const canonical = Object.keys(query).sort().map((key) => `${encodeQueryComponent(key)}=${encodeQueryComponent(query[key] ?? '')}`).join('&');
  const response = await fetch(`https://api.caiyunapp.com${path}?${canonical}`, {
    headers: { accept: 'application/json', 'x-cy-nonce': nonce, 'x-cy-timestamp': String(timestamp), 'x-cy-signature': signature },
    signal: AbortSignal.timeout(8000),
  });
  const body = await response.text();
  if (!response.ok) throw new UpstreamError(response.status, '/v2.6/[redacted]/weather', body);
  const parsed = JSON.parse(body) as CaiyunResponse & { error?: string };
  if (parsed.status !== 'ok' || !parsed.result?.realtime || !parsed.result.hourly || !parsed.result.daily) {
    throw new UpstreamError(502, '/v2.6/[redacted]/weather', parsed.error ?? 'incomplete weather response');
  }
  return parsed;
}
