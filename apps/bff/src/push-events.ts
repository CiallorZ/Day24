import {
  AlertLevelLabel,
  PUSH_CHANNELS,
  PUSH_POLICY,
  type Alert,
  type PushSubscribeRequest,
  type ScreenBundle,
} from '@day24/contract';
import { PRECIP_THRESHOLD_MM_H } from './weather-semantics.js';

export type PushKind = 'rain_start' | 'rain_stop' | 'alert' | 'alert_upgrade';
export type PushChannel = typeof PUSH_CHANNELS[keyof typeof PUSH_CHANNELS];

export type PushSubscriptionRecord = PushSubscribeRequest & {
  createdAt: string;
  updatedAt: string;
};

export type RainState = {
  phase: 'dry' | 'rain';
  startNotifiedAt?: number;
  stopNotifiedAt?: number;
  suppressStartUntil?: number;
};

export type AlertSentRecord = {
  rank: number;
  at: number;
  title: string;
};

export type PushState = {
  placeId: string;
  day: string;
  sentToday: number;
  recent: Array<{ kind: PushKind; at: number }>;
  rain: RainState;
  alerts: Record<string, AlertSentRecord>;
  pendingTickets?: Record<string, number>;
};

export type PushMessageDraft = {
  kind: PushKind;
  title: string;
  body: string;
  data: { kind: PushKind; url: string; placeId: string; alertId?: string };
  channelId: PushChannel;
  priority: 'default' | 'high';
  ttl: number;
};

const SIGNATURE = '— 廿四时 · 不打扰的天气';
const RAIN_THRESHOLD_MM_H = PRECIP_THRESHOLD_MM_H;
const MIN_SUSTAINED_RAIN_MINUTES = 5;
const MIN_SUSTAINED_DRY_MINUTES = 10;
const START_WINDOW_MINUTES = 15;
const STOP_WINDOW_MINUTES = 15;
const START_SUPPRESSION_MS = 120 * 60_000;
const DRY_GAP_SUPPRESSION_MS = 15 * 60_000;
const STOP_AFTER_START_MS = 4 * 60 * 60_000;
const ALERT_RETENTION_MS = 30 * 24 * 60 * 60_000;

export const PUSH_RAIN_POLICY = {
  thresholdMmH: RAIN_THRESHOLD_MM_H,
  minSustainedRainMinutes: MIN_SUSTAINED_RAIN_MINUTES,
  minSustainedDryMinutes: MIN_SUSTAINED_DRY_MINUTES,
  startWindowMinutes: START_WINDOW_MINUTES,
  stopWindowMinutes: STOP_WINDOW_MINUTES,
} as const;

export function emptyPushState(placeId: string, day: string): PushState {
  return { placeId, day, sentToday: 0, recent: [], rain: { phase: 'dry' }, alerts: {} };
}

export function localDateAndMinutes(now: Date, timeZone: string): { date: string; minutes: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
    const read = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
    const hour = Number(read('hour'));
    const minute = Number(read('minute'));
    return {
      date: `${read('year')}-${read('month')}-${read('day')}`,
      minutes: (Number.isFinite(hour) ? hour : 0) * 60 + (Number.isFinite(minute) ? minute : 0),
    };
  } catch {
    return {
      date: now.toISOString().slice(0, 10),
      minutes: now.getUTCHours() * 60 + now.getUTCMinutes(),
    };
  }
}

function minuteOfDay(label: string): number {
  const [hour = '0', minute = '0'] = label.split(':');
  return Number(hour) * 60 + Number(minute);
}

export function isQuietHours(minutes: number): boolean {
  const start = minuteOfDay(PUSH_POLICY.quietStart);
  const end = minuteOfDay(PUSH_POLICY.quietEnd);
  return start > end ? minutes >= start || minutes < end : minutes >= start && minutes < end;
}

export function alertLevelRank(level: Alert['level']): number {
  return level === 'red' ? 4 : level === 'orange' ? 3 : level === 'yellow' ? 2 : level === 'blue' ? 1 : 0;
}

const alertAdvice = (level: Alert['level']): string => {
  if (level === 'red') return '请尽量减少外出，留意当地应急部门的最新指引';
  if (level === 'orange') return '请提前安排行程，避开危险区域，留意最新通知';
  if (level === 'yellow') return '出门多留意天气变化，带好雨具并注意安全';
  return '出门前看看最新天气，注意安全';
};

const clampText = (value: string, max: number) => (value.length <= max ? value : `${value.slice(0, max - 1)}…`);

function signed(body: string, max = 180): string {
  const suffix = `。${SIGNATURE}`;
  const text = body.replace(/[。.\s]+$/u, '');
  return `${clampText(text, max - suffix.length)}${suffix}`;
}

function localClock(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
  } catch {
    return iso.slice(11, 16);
  }
}

function alertKey(alert: Alert): string {
  return alert.id.trim();
}

function isExpired(alert: Alert, nowMs: number): boolean {
  if (!alert.expiresAt) return false;
  const expires = Date.parse(alert.expiresAt);
  return Number.isFinite(expires) && expires <= nowMs;
}

function buildAlertDraft(args: {
  subscription: PushSubscriptionRecord;
  alert: Alert;
  upgrade: boolean;
}): PushMessageDraft {
  const { subscription, alert, upgrade } = args;
  const kind: PushKind = upgrade ? 'alert_upgrade' : 'alert';
  const advice = alertAdvice(alert.level);
  const title = clampText(upgrade ? `预警升级：${alert.title}` : alert.title, 64);
  const body = upgrade
    ? signed(`${subscription.place.name}的${alert.type || '气象'}预警已升级为${AlertLevelLabel[alert.level]}，${advice}`)
    : signed(`${subscription.place.name}：${alert.source?.trim() || '气象部门'} ${localClock(alert.issuedAt, subscription.place.tz)} 发布，${advice}`);
  const id = alertKey(alert);
  return {
    kind,
    title,
    body,
    data: {
      kind,
      url: `day24://alert/${encodeURIComponent(id)}`,
      placeId: subscription.place.id,
      alertId: id,
    },
    channelId: PUSH_CHANNELS.alerts,
    priority: 'high',
    ttl: 3600,
  };
}

function rainIntensityLabel(peak: number): string {
  if (peak >= 16) return '暴雨';
  if (peak >= 8) return '大雨';
  if (peak >= 2.5) return '中雨';
  return '小雨';
}

function roundDuration(minutes: number, stepMinutes = 1): number {
  const unit = stepMinutes > 1 ? stepMinutes : 5;
  return Math.max(MIN_SUSTAINED_RAIN_MINUTES, Math.round(minutes / unit) * unit);
}

function findSustainedDryStart(precip: number[], from: number, stepMinutes: number): number | undefined {
  let index = from;
  while (index < precip.length) {
    if ((precip[index] ?? 0) >= RAIN_THRESHOLD_MM_H) {
      index += 1;
      continue;
    }
    let dry = 0;
    while (index + dry < precip.length && (precip[index + dry] ?? 0) < RAIN_THRESHOLD_MM_H) dry += 1;
    if (dry * stepMinutes >= MIN_SUSTAINED_DRY_MINUTES) return index;
    index += dry;
  }
  return undefined;
}

function findRainStart(precip: number[], windowMinutes: number, stepMinutes: number): number | undefined {
  const limit = Math.min(Math.floor(windowMinutes / stepMinutes), precip.length - 1);
  let index = 1;
  while (index <= limit) {
    if ((precip[index] ?? 0) < RAIN_THRESHOLD_MM_H) {
      index += 1;
      continue;
    }
    let wet = 0;
    while (index + wet < precip.length && (precip[index + wet] ?? 0) >= RAIN_THRESHOLD_MM_H) wet += 1;
    if (wet * stepMinutes >= MIN_SUSTAINED_RAIN_MINUTES) return index;
    index += wet;
  }
  return undefined;
}

function peakIntensity(precip: number[], start: number, stop: number | undefined, stepMinutes: number): number {
  const end = Math.min(stop ?? precip.length, start + Math.max(1, Math.round(60 / stepMinutes)));
  let peak = 0;
  for (let index = start; index < end; index += 1) peak = Math.max(peak, precip[index] ?? 0);
  return peak;
}

function buildRainStartDraft(subscription: PushSubscriptionRecord, minutesUntilStart: number, duration: number | undefined, peak: number, stepMinutes: number): PushMessageDraft {
  const name = subscription.place.name;
  const intensity = rainIntensityLabel(peak);
  const approximate = stepMinutes > 1;
  const title = minutesUntilStart <= 0
    ? '开始下雨了'
    : minutesUntilStart <= 1
      ? '马上开始下雨'
      : `${approximate ? '约 ' : ''}${minutesUntilStart} 分钟后开始下雨`;
  const lead = minutesUntilStart <= 0
    ? `${name}已经开始下${intensity}`
    : minutesUntilStart <= 1
      ? `${name}马上要下${intensity}`
      : `${name}预计约 ${minutesUntilStart} 分钟后开始下${intensity}`;
  const tail = duration === undefined ? '接下来一段时间都有雨' : `预计持续约 ${duration} 分钟`;
  return {
    kind: 'rain_start',
    title,
    body: signed(`${lead}，${tail}。${minutesUntilStart <= 0 ? '出门记得带把伞' : '带把伞再出门'}`),
    data: { kind: 'rain_start', url: 'day24://hourly', placeId: subscription.place.id },
    channelId: PUSH_CHANNELS.rain,
    priority: 'default',
    ttl: 900,
  };
}

function buildRainStopDraft(subscription: PushSubscriptionRecord, stopMinutes: number | undefined): PushMessageDraft {
  const name = subscription.place.name;
  if (stopMinutes === undefined) {
    return {
      kind: 'rain_stop',
      title: '雨停了',
      body: signed(`${name}的雨停了，接下来出门可以收起雨伞`),
      data: { kind: 'rain_stop', url: 'day24://hourly', placeId: subscription.place.id },
      channelId: PUSH_CHANNELS.rain,
      priority: 'default',
      ttl: 600,
    };
  }
  const when = stopMinutes <= 1 ? '马上就会停' : `预计约 ${stopMinutes} 分钟后会停`;
  return {
    kind: 'rain_stop',
    title: '雨快停了',
    body: signed(`${name}这场雨${when}，可以准备收伞了`),
    data: { kind: 'rain_stop', url: 'day24://hourly', placeId: subscription.place.id },
    channelId: PUSH_CHANNELS.rain,
    priority: 'default',
    ttl: 600,
  };
}

function normaliseState(state: PushState | undefined, placeId: string, day: string, nowMs: number): PushState {
  const samePlace = state?.placeId === placeId;
  const rain: RainState = samePlace && state?.rain && (state.rain.phase === 'rain' || state.rain.phase === 'dry')
    ? { ...state.rain }
    : { phase: 'dry' };
  const recent = Array.isArray(state?.recent)
    ? state.recent
      .filter((item) => item && typeof item.at === 'number' && nowMs - item.at < 24 * 60 * 60_000)
      .slice(-20)
    : [];
  const alerts: Record<string, AlertSentRecord> = {};
  if (samePlace && state?.alerts && typeof state.alerts === 'object') {
    for (const [key, value] of Object.entries(state.alerts)) {
      if (value && typeof value.at === 'number' && typeof value.rank === 'number' && nowMs - value.at < ALERT_RETENTION_MS) {
        alerts[key] = { rank: value.rank, at: value.at, title: value.title ?? '' };
      }
    }
  }
  const pendingTickets: Record<string, number> = {};
  if (state?.pendingTickets && typeof state.pendingTickets === 'object') {
    const entries = Object.entries(state.pendingTickets)
      .filter(([, at]) => typeof at === 'number' && nowMs - at < 48 * 60 * 60_000)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20);
    for (const [id, at] of entries) pendingTickets[id] = at;
  }
  return {
    placeId,
    day,
    sentToday: state?.day === day && typeof state.sentToday === 'number' && Number.isFinite(state.sentToday)
      ? Math.max(0, Math.min(state.sentToday, PUSH_POLICY.dailyBudget))
      : 0,
    recent,
    rain,
    alerts,
    ...(Object.keys(pendingTickets).length ? { pendingTickets } : {}),
  };
}

export function planPushNotifications(input: {
  subscription: PushSubscriptionRecord;
  bundle: ScreenBundle;
  state?: PushState;
  now: Date;
}): { messages: PushMessageDraft[]; state: PushState } {
  const { subscription, bundle, now } = input;
  const nowMs = now.getTime();
  const local = localDateAndMinutes(now, subscription.place.tz);
  const next = normaliseState(input.state, subscription.place.id, local.date, nowMs);
  const messages: PushMessageDraft[] = [];
  const quiet = isQuietHours(local.minutes);
  const clock = nowMs;

  const cooldownActive = (kind: PushKind) => next.recent.some(
    (item) => item.kind === kind && clock - item.at < PUSH_POLICY.sameKindCooldownMinutes * 60_000,
  );
  const budgetLeft = () => next.sentToday < PUSH_POLICY.dailyBudget;
  const emit = (draft: PushMessageDraft) => {
    messages.push(draft);
    next.sentToday += 1;
    next.recent.push({ kind: draft.kind, at: clock });
  };

  if (subscription.preferences.alerts) {
    const active = new Map<string, Alert>();
    for (const alert of bundle.alerts) {
      const key = alertKey(alert);
      if (!key || !alert.title.trim() || isExpired(alert, nowMs)) continue;
      const previous = active.get(key);
      if (!previous || alertLevelRank(alert.level) > alertLevelRank(previous.level)) active.set(key, alert);
    }
    const ordered = [...active.entries()].sort((a, b) => alertLevelRank(b[1].level) - alertLevelRank(a[1].level));
    for (const [key, alert] of ordered) {
      const rank = alertLevelRank(alert.level);
      const previous = next.alerts[key];
      if (previous && rank <= previous.rank) continue;
      if (quiet && alert.level !== 'red') continue;
      const draft = buildAlertDraft({ subscription, alert, upgrade: Boolean(previous) });
      if (cooldownActive(draft.kind) || !budgetLeft()) continue;
      emit(draft);
      next.alerts[key] = { rank, at: clock, title: alert.title };
    }
  }

  if (subscription.preferences.rain) {
    const minutely = bundle.insights?.minutely;
    const series = minutely?.precipitation;
    const stepMinutes = Math.max(1, Math.min(60, Math.round(minutely?.stepMinutes ?? 1)));
    if (Array.isArray(series) && series.length >= 4 && series.length * stepMinutes >= 30) {
      const precip = series.map((value) => (Number.isFinite(value) ? Math.max(0, value) : 0));
      const nowWet = (precip[0] ?? 0) >= RAIN_THRESHOLD_MM_H;
      const previousPhase = next.rain.phase;
      const addRain = (draft: PushMessageDraft) => {
        if (quiet || cooldownActive(draft.kind) || !budgetLeft()) return false;
        emit(draft);
        return true;
      };

      if (nowWet) {
        if (previousPhase !== 'rain') {
          next.rain.phase = 'rain';
          next.rain.stopNotifiedAt = undefined;
          delete next.rain.suppressStartUntil;
          const alreadyAnnounced = next.rain.startNotifiedAt !== undefined
            && clock - next.rain.startNotifiedAt <= START_SUPPRESSION_MS;
          if (!alreadyAnnounced) {
            const stopAt = findSustainedDryStart(precip, 0, stepMinutes);
            const duration = stopAt === undefined ? undefined : roundDuration(stopAt * stepMinutes, stepMinutes);
            const peak = peakIntensity(precip, 0, stopAt, stepMinutes);
            if (addRain(buildRainStartDraft(subscription, 0, duration, peak, stepMinutes))) {
              next.rain.startNotifiedAt = clock;
            }
          }
        } else if (next.rain.stopNotifiedAt === undefined) {
          const stopIndex = findSustainedDryStart(precip, 0, stepMinutes);
          if (stopIndex !== undefined && stopIndex >= 1 && stopIndex * stepMinutes <= STOP_WINDOW_MINUTES) {
            if (addRain(buildRainStopDraft(subscription, stopIndex * stepMinutes))) {
              next.rain.stopNotifiedAt = clock;
            }
          }
        }
      } else if (previousPhase === 'rain') {
        const hadRecentStart = next.rain.startNotifiedAt !== undefined
          && next.rain.stopNotifiedAt === undefined
          && clock - next.rain.startNotifiedAt <= STOP_AFTER_START_MS;
        if (hadRecentStart) addRain(buildRainStopDraft(subscription, undefined));
        next.rain = { phase: 'dry', suppressStartUntil: clock + DRY_GAP_SUPPRESSION_MS };
      } else {
        if (next.rain.suppressStartUntil !== undefined && clock >= next.rain.suppressStartUntil) {
          delete next.rain.suppressStartUntil;
          delete next.rain.startNotifiedAt;
        }
        const startIndex = findRainStart(precip, START_WINDOW_MINUTES, stepMinutes);
        if (startIndex !== undefined) {
          const suppressed = next.rain.suppressStartUntil !== undefined && clock < next.rain.suppressStartUntil;
          if (!suppressed) {
            const stopAt = findSustainedDryStart(precip, startIndex, stepMinutes);
            const duration = stopAt === undefined ? undefined : roundDuration((stopAt - startIndex) * stepMinutes, stepMinutes);
            const peak = peakIntensity(precip, startIndex, stopAt, stepMinutes);
            const emitted = addRain(buildRainStartDraft(subscription, startIndex * stepMinutes, duration, peak, stepMinutes));
            if (emitted) {
              next.rain.startNotifiedAt = clock;
              next.rain.stopNotifiedAt = undefined;
              next.rain.suppressStartUntil = clock + START_SUPPRESSION_MS;
            }
          }
        }
      }
    }
  }

  return { messages, state: next };
}
