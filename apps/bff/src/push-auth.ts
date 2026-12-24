import { sameSecret } from './auth.js';
import type { Env } from './types.js';

/** 订阅/退订在配置了任一推送鉴权条件时强制校验，本地未配置时保持开放。 */
export function pushAuthRequired(env: Env): boolean {
  return env.PUSH_AUTH_REQUIRED === '1' || Boolean(env.CLIENT_KEY) || Boolean(env.PUSH_SIGNING_SECRET);
}

export async function pushSubscribeAccepted(offered: string | null, env: Env): Promise<boolean> {
  if (!pushAuthRequired(env)) return true;
  const candidates = [env.PUSH_SIGNING_SECRET, env.CLIENT_KEY].filter((value): value is string => Boolean(value));
  if (!candidates.length) return false;
  const value = offered ?? '';
  for (const expected of candidates) {
    if (await sameSecret(value, expected)) return true;
  }
  return false;
}
