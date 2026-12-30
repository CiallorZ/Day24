import { z } from 'zod';
import { Place } from './screen.js';

/** Expo Push Service 令牌；不接受任意字符串，避免把无效登记带进 Worker。 */
export const EXPO_PUSH_TOKEN_PATTERN = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{16,64}\]$/;

/** 统一推送联盟成员下发的设备标识，个推 CID 为常见形态。 */
export const UPA_CID_PATTERN = /^[A-Za-z0-9]{16,64}$/;

export const PushPlatform = z.enum(['ios', 'android']);
export const MIPUSH_REG_ID_PATTERN = /^[A-Za-z0-9_:+/=-]{16,256}$/;
export const PushChannel = z.enum(['expo', 'upa', 'mipush']);
export const PushPreferences = z.object({
  rain: z.boolean(),
  alerts: z.boolean(),
});

export const PushSubscribeRequest = z.object({
  token: z.string().min(16).max(256),
  channel: PushChannel.optional(),
  platform: PushPlatform,
  place: Place.extend({
    id: z.string().min(1).max(80),
    name: z.string().trim().min(1).max(40),
    admin: z.string().trim().max(40).optional(),
  }),
  preferences: PushPreferences,
}).superRefine((value, ctx) => {
  const channel = value.channel ?? (EXPO_PUSH_TOKEN_PATTERN.test(value.token) ? 'expo' : 'upa');
  if (channel === 'expo' && !EXPO_PUSH_TOKEN_PATTERN.test(value.token)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['token'], message: 'invalid push token' });
  }
  if (channel === 'upa' && !UPA_CID_PATTERN.test(value.token)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['token'], message: 'invalid unified push cid' });
  }
  if (channel === 'mipush' && (value.platform !== 'android' || !MIPUSH_REG_ID_PATTERN.test(value.token))) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['token'], message: 'invalid Mi Push registration' });
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value.place.tz }).format(0);
  } catch {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['place', 'tz'], message: 'invalid timezone' });
  }
});
export type PushSubscribeRequest = z.infer<typeof PushSubscribeRequest>;

export const PushUnsubscribeRequest = z.object({
  token: z.string().min(16).max(256),
});
export type PushUnsubscribeRequest = z.infer<typeof PushUnsubscribeRequest>;

export const PushSubscriptionResponse = z.object({
  ok: z.literal(true),
  subscribed: z.boolean(),
});
export type PushSubscriptionResponse = z.infer<typeof PushSubscriptionResponse>;

/** Android 通知渠道 ID，BFF 载荷与客户端渠道定义共用。 */
export const PUSH_CHANNELS = {
  rain: 'day24_rain',
  alerts: 'day24_alerts',
} as const;

/** 通知节流口径（F-35 / F-36）。 */
export const PUSH_POLICY = {
  dailyBudget: 4,
  sameKindCooldownMinutes: 30,
  quietStart: '22:30',
  quietEnd: '07:00',
} as const;
