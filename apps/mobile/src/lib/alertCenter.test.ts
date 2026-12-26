/// <reference types="jest" />
import {
  alertShortTitle,
  alertDetailHeading,
  alertTone,
  highestAlertLevel,
  isAlertActive,
  activeAlerts,
  notificationCenterLabel,
  notificationStatus,
  resolveAlertForDisplay,
} from './alertCenter';

const now = new Date('2026-12-24T08:00:00Z');

const alert = (overrides: Partial<Parameters<typeof isAlertActive>[0]> = {}) => ({
  id: 'cold-1',
  title: '寒冷黄色预警',
  level: 'yellow' as const,
  type: '寒冷',
  issuedAt: '2026-12-24T07:20:00Z',
  expiresAt: '2026-12-24T20:00:00Z',
  description: '降温',
  ...overrides,
});

test('有效期内的预警视为生效，过期后不再着色', () => {
  expect(isAlertActive(alert(), now)).toBe(true);
  expect(isAlertActive(alert({ expiresAt: '2026-12-24T07:50:00Z' }), now)).toBe(false);
  expect(highestAlertLevel([alert(), alert({ id: 'r', level: 'red' })], now)).toBe('red');
  expect(alertTone('orange')).toBe('orange');
  expect(alertTone(null)).toBe('neutral');
});

test('提示按级别和发布时间排列，过滤未发布和到期记录，保留原数组顺序', () => {
  const items = [alert(), alert({ id: 'new', issuedAt: '2026-12-24T07:55:00Z' }),
    alert({ id: 'urgent', level: 'red' }), alert({ issuedAt: '2026-12-24T08:05:00Z' }),
    alert({ expiresAt: now.toISOString() })];
  expect(activeAlerts(items, now).map(item => item.id)).toEqual(['urgent', 'new', 'cold-1']);
  expect(items[0]?.id).toBe('cold-1');
});

test('通知中心标签随预警数量变化', () => {
  expect(notificationCenterLabel(0)).toBe('通知中心');
  expect(notificationCenterLabel(2)).toBe('通知中心，2 条天气预警');
});

test('通知中心短标题去掉级别与示例后缀，空标题回退到类型', () => {
  expect(alertShortTitle({ title: 'High Wind Watch issued at 1:25PM by NWS', type: 'High Wind Watch' })).toBe('High Wind Watch');
  expect(alertShortTitle({ title: '雷阵雨黄色预警示例', type: '雷阵雨' })).toBe('雷阵雨');
  expect(alertShortTitle({ title: '大风蓝色预警示例', type: '大风' })).toBe('大风');
  expect(alertShortTitle({ title: '北京市暴雨橙色预警信号', type: '暴雨' })).toBe('暴雨');
  expect(alertShortTitle({ title: '顺德区气象台发布寒冷橙色预警', type: '寒冷' })).toBe('寒冷');
  expect(alertShortTitle({ title: '顺德区气象台发布寒冷橙色预警', type: '' })).toBe('寒冷');
  expect(alertShortTitle({ title: '道路结冰黄色预警（样例）', type: '道路结冰' })).toBe('道路结冰');
  expect(alertShortTitle({ title: '  ', type: '寒潮' })).toBe('寒潮');
  expect(alertShortTitle({ title: '  ', type: '' })).toBe('天气预警');
});

test('预警详情眉题不重复短标题里的气象现象', () => {
  expect(alertDetailHeading({ title: '雷阵雨黄色预警示例', type: '雷阵雨', level: 'yellow' })).toEqual({ eyebrow: '黄色预警', title: '雷阵雨' });
  expect(alertDetailHeading({ title: '雷阵雨黄色预警示例', type: '雷阵雨预警', level: 'yellow' })).toEqual({ eyebrow: '黄色预警', title: '雷阵雨' });
  expect(alertDetailHeading({ title: '寒冷黄色预警', type: '', level: 'yellow' })).toEqual({ eyebrow: '黄色预警', title: '寒冷' });
  expect(alertDetailHeading({ title: '大风蓝色预警', type: '大风', level: 'blue' })).toEqual({ eyebrow: '蓝色预警', title: '大风' });
  expect(alertDetailHeading({ title: '雷阵雨', type: '强对流', level: 'orange' })).toEqual({ eyebrow: '橙色预警', title: '强对流' });
  expect(alertDetailHeading({ title: '雷阵雨', type: '雷暴大风黄色预警信号', level: 'yellow' })).toEqual({ eyebrow: '黄色预警 · 雷暴大风', title: '雷阵雨' });
  expect(alertDetailHeading({ title: '  ', type: '', level: 'unknown' })).toEqual({ eyebrow: '未分级预警', title: '天气预警' });
});

test('详情接口明确返回 404 后不再展示旧摘要', () => {
  const summary = alert({ id: 'expired', title: '旧预警摘要' });
  expect(resolveAlertForDisplay(true, 'ready', null, summary)).toBeNull();
  expect(resolveAlertForDisplay(true, 'loading', null, summary)).toBe(summary);
  expect(resolveAlertForDisplay(true, 'error', null, summary)).toBe(summary);
  expect(resolveAlertForDisplay(false, 'ready', null, summary)).toBe(summary);
});

test('只有数据可用时才显示无预警，缓存中的提示保留时效说明', () => {
  expect(notificationStatus(0, true, true)).toContain('无法确认');
  expect(notificationStatus(0, false, false)).toContain('无法获取');
  expect(notificationStatus(0, false, true)).toContain('暂无生效');
  expect(notificationStatus(1, true)).toContain('上次更新');
  expect(notificationStatus(2, false, true)).toBeNull();
});
