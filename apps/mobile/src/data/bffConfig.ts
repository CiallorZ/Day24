/** 客户端共享的 BFF 连接配置：天气聚合与推送订阅走同一个部署地址。 */
export const DEFAULT_BFF_BASE_URL = 'https://day24-bff.io2oul.workers.dev';

/** 规范化 BFF base URL：去首尾空白与末尾斜杠，避免拼出 //v1/screen 或带空格的 URL。 */
export function normalizeBffBaseUrl(value: string | undefined): string {
  return (value ?? '').trim().replace(/\/+$/, '');
}

export const BFF_BASE_URL = normalizeBffBaseUrl(process.env.EXPO_PUBLIC_BFF_URL) || DEFAULT_BFF_BASE_URL;

export const BFF_CLIENT_KEY = process.env.EXPO_PUBLIC_CLIENT_KEY ?? '';

/**
 * 主备 BFF 地址列表（去重、规范化）。
 * 典型用法：EXPO_PUBLIC_BFF_URL 指向自有域名（大陆更稳），EXPO_PUBLIC_BFF_FALLBACK_URL 填 *.workers.dev 备用域。
 */
export function getBffBaseUrls(): string[] {
  const primary = normalizeBffBaseUrl(process.env.EXPO_PUBLIC_BFF_URL) || DEFAULT_BFF_BASE_URL;
  const fallback = normalizeBffBaseUrl(process.env.EXPO_PUBLIC_BFF_FALLBACK_URL);
  return Array.from(new Set(fallback ? [primary, fallback] : [primary]));
}
