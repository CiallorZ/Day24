/** Workers 运行时最小类型声明：不引入 @cloudflare/workers-types，保持依赖干净 */
export interface KVListOptions {
  prefix?: string;
  cursor?: string;
  limit?: number;
}
export interface KVListResult {
  keys: Array<{ name: string; expiration?: number }>;
  list_complete: boolean;
  cursor?: string;
}
export interface KVNamespace {
  get(key: string, type: 'json'): Promise<unknown | null>;
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
  delete?(key: string): Promise<void>;
  list?(options?: KVListOptions): Promise<KVListResult>;
}
export interface Env {
  DAY24_CACHE: KVNamespace;
  QWEATHER_API_HOST: string;
  QWEATHER_PROJECT_ID: string;
  QWEATHER_KEY_ID: string;
  QWEATHER_PRIVATE_KEY_PEM: string;
  CLIENT_KEY?: string;
  CAIYUN_TOKEN?: string;
  CAIYUN_APP_KEY?: string;
  CAIYUN_APP_SECRET?: string;
  CAIYUN_AUTH_MODE?: 'token' | 'signed';
  PUBLIC_API_CONTACT?: string;
  EXPO_PUSH_URL?: string;
  EXPO_PUSH_RECEIPTS_URL?: string;
  EXPO_PUSH_ACCESS_TOKEN?: string;
  PUSH_ADMIN_KEY?: string;
}
