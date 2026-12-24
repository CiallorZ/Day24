/// <reference types="jest" />
import { MAIN_PAGE_ATTRIBUTION } from './alertCenter';
import { notificationCenterLabel } from './alertCenter';

test('主页面数据源署名保持指定短句', () => {
  expect(MAIN_PAGE_ATTRIBUTION).toBe('部分数据源来源于彩云天气、和风天气。');
  expect(MAIN_PAGE_ATTRIBUTION.includes('融合')).toBe(false);
  expect(MAIN_PAGE_ATTRIBUTION.includes('Open-Meteo')).toBe(false);
});

test('通知中心文案保持简短', () => {
  expect(notificationCenterLabel(0)).toBe('通知中心');
  expect(notificationCenterLabel(1)).toContain('通知中心');
});
