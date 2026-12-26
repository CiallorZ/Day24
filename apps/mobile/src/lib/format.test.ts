/// <reference types="jest" />
import { aqiScaleCaption, formatClock, formatLocalClock, formatPrecipAmount, formatPrecipRate } from './format';

describe('formatClock', () => {
  it('24 小时制保持两位小时', () => {
    expect(formatClock('2026-12-23T13:00:00Z', 'Asia/Shanghai', false)).toBe('21:00');
  });

  it('12 小时制使用中文时段，不出现 AM/PM', () => {
    const label = formatClock('2026-12-23T13:00:00Z', 'Asia/Shanghai', true);
    expect(label).toBe('晚上9:00');
    expect(label).not.toMatch(/AM|PM/i);
  });

  it('12 小时制正确区分午夜、中午、凌晨与早上', () => {
    expect(formatClock('2026-12-23T04:00:00Z', 'Asia/Shanghai', true)).toBe('中午12:00');
    expect(formatClock('2026-12-23T16:00:00Z', 'Asia/Shanghai', true)).toBe('午夜12:00');
    expect(formatClock('2026-12-23T16:30:00Z', 'Asia/Shanghai', true)).toBe('午夜12:30');
    expect(formatClock('2026-12-23T16:05:00Z', 'Asia/Shanghai', true)).toBe('午夜12:05');
    expect(formatClock('2026-12-23T23:05:00Z', 'Asia/Shanghai', true)).toBe('早上7:05');
  });

  it('本地钟表时间沿用同一套 12 小时制口径', () => {
    expect(formatLocalClock('00:00', true)).toBe('午夜12:00');
    expect(formatLocalClock('00:30', true)).toBe('午夜12:30');
    expect(formatLocalClock('07:02', true)).toBe('早上7:02');
    expect(formatLocalClock('13:04', true)).toBe('下午1:04');
    expect(formatLocalClock('19:05', true)).toBe('晚上7:05');
    expect(formatLocalClock('07:02', false)).toBe('07:02');
    expect(formatLocalClock('--:--', true)).toBe('--:--');
  });
});

describe('aqiScaleCaption', () => {
  it('请求国标却只拿到美标时标明暂用美标', () => {
    expect(aqiScaleCaption('cn', 'us')).toBe('暂用美标');
    expect(aqiScaleCaption('cn', 'cn')).toBe('国标');
    expect(aqiScaleCaption('us', 'us')).toBe('美标');
  });
});

describe('降水显示格式化（入参固定 mm）', () => {
  it('英制降水保留 2 位小数，0.5 mm 小雨不显示成 0', () => {
    expect(formatPrecipRate(0.5, 'imperial')).toBe('0.02 in/h');
    expect(formatPrecipRate(0.5, 'metric')).toBe('0.5 mm/h');
    expect(formatPrecipAmount(0.5, 'imperial')).toBe('0.02 in');
    expect(formatPrecipAmount(0.1, 'imperial')).toBe('<0.01 in');
    expect(formatPrecipAmount(0.5, 'metric')).toBe('0.5 mm');
    expect(formatPrecipAmount(0, 'metric')).toBe('0 mm');
    expect(formatPrecipAmount(0, 'imperial')).toBe('0 in');
  });
});
