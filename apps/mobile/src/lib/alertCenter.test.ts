/// <reference types="jest" />
import {
  alertTone,
  highestAlertLevel,
  isAlertActive,
  isNearIssueTime,
  notificationCenterLabel,
  pickIssueTip,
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

test('临近发布时间且未看过的预警会给出轻提示', () => {
  expect(isNearIssueTime(alert(), now)).toBe(true);
  expect(isNearIssueTime(alert({ issuedAt: '2026-12-24T04:00:00Z' }), now)).toBe(false);
  expect(pickIssueTip([alert()], now, new Set())?.id).toBe('cold-1');
  expect(pickIssueTip([alert()], now, new Set(['cold-1']))).toBeNull();
  expect(pickIssueTip([alert({ issuedAt: '2026-12-24T04:00:00Z' })], now, new Set())?.id).toBe('cold-1');
});

test('通知中心标签随预警数量变化', () => {
  expect(notificationCenterLabel(0)).toBe('通知中心');
  expect(notificationCenterLabel(2)).toBe('通知中心，2 条天气预警');
});
