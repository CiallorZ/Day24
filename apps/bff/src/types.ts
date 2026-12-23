/** Workers 运行时最小类型声明：不引入 @cloudflare/workers-types，保持依赖干净 */
export interface KVNamespace {
  get(key: string, type: 'json'): Promise<unknown | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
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
}
