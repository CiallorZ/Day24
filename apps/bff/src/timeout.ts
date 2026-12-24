/** 上游请求上限。彩云已是 8s；和风 / Expo / 统一推送联盟对齐同一墙钟。 */
export const UPSTREAM_TIMEOUT_MS = 8000;

export function timeoutSignal(ms = UPSTREAM_TIMEOUT_MS): AbortSignal {
  return AbortSignal.timeout(ms);
}

export function isTimeoutError(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
}

export async function fetchWithTimeout(input: string, init: RequestInit = {}, ms = UPSTREAM_TIMEOUT_MS): Promise<Response> {
  return fetch(input, { ...init, signal: init.signal ?? timeoutSignal(ms) });
}
