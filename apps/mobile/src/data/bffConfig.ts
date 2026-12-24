/** 客户端共享的 BFF 连接配置：天气聚合与推送订阅走同一个部署地址。 */
export const BFF_BASE_URL = process.env.EXPO_PUBLIC_BFF_URL ?? 'https://day24-bff.io2oul.workers.dev';

export const BFF_CLIENT_KEY = process.env.EXPO_PUBLIC_CLIENT_KEY ?? '';
