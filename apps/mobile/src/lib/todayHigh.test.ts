/// <reference types="jest" />
import { resolveTodayHigh } from './todayHigh';

const hour = (at: string, temperature: number) => ({ at, temperature });

describe('resolveTodayHigh', () => {
  it('完整覆盖白天时返回达到日最高的时段', () => {
    const result = resolveTodayHigh({
      dailyMax: 30.6,
      currentTemperature: 27.2,
      hours: [
        hour('2026-12-23T12:00:00+08:00', 29.4),
        hour('2026-12-23T14:00:00+08:00', 30.6),
        hour('2026-12-23T15:00:00+08:00', 30.1),
      ],
    });

    expect(result.value).toBe(30.6);
    expect(result.hour?.at).toBe('2026-12-23T14:00:00+08:00');
  });

  it('夜间仅剩尾部时段时保留日最高值，不把当前时段误标成最高', () => {
    const result = resolveTodayHigh({
      dailyMax: 30.6,
      currentTemperature: 26.2,
      hours: [
        hour('2026-12-23T22:00:00+08:00', 25.8),
        hour('2026-12-23T23:00:00+08:00', 25.2),
      ],
    });

    expect(result.value).toBe(30.6);
    expect(result.hour).toBeUndefined();
  });

  it('按界面取整口径识别达到日最高的小时', () => {
    const result = resolveTodayHigh({
      dailyMax: 30.6,
      currentTemperature: 27,
      hours: [
        hour('2026-12-23T13:00:00+08:00', 30.4),
        hour('2026-12-23T14:00:00+08:00', 30.5),
      ],
    });

    expect(result.hour?.at).toBe('2026-12-23T14:00:00+08:00');
  });

  it('缺少日预报时退回已有时段最高，且不推测时段', () => {
    const result = resolveTodayHigh({
      currentTemperature: 26,
      hours: [hour('2026-12-23T22:00:00+08:00', 25.8)],
    });

    expect(result.value).toBe(26);
    expect(result.hour).toBeUndefined();
  });
});
