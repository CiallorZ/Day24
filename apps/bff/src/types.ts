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
  /** 控制台设置页的开发者 ID，JWT 的 iss。 */
  QWEATHER_DEVELOPER_ID?: string;
  /** 控制台项目 ID，JWT 的 sub。 */
  QWEATHER_PROJECT_ID: string;
  /** 凭据 ID，JWT header 的 kid。 */
  QWEATHER_KEY_ID: string;
  QWEATHER_PRIVATE_KEY_PEM: string;
  /** 控制台密钥算法。缺省 Ed25519；P-256 项目设为 ES256。 */
  QWEATHER_JWT_ALG?: 'EdDSA' | 'ES256';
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
  /** 统一推送联盟成员通道。默认走个推 REST v2，由个推转发到厂商统一推送。 */
  UPA_APP_ID?: string;
  UPA_APP_KEY?: string;
  UPA_MASTER_SECRET?: string;
  UPA_BASE_URL?: string;
}
