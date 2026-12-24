/// <reference types="jest" />
import { alertToolbarAction, openAlertTarget } from './alertActions';

const alert = { id: 'a1', title: '暴雨', level: 'blue' as const, type: '暴雨', issuedAt: '2026-12-24T00:00:00Z', expiresAt: null, description: '有雨' };

test('通知中心始终可打开，没有预警时列表为空', () => {
  expect(alertToolbarAction([], () => undefined).label).toBe('通知中心');
  expect(openAlertTarget([])).toBeNull();
});

test('有预警时工具栏给出通知中心，多条时打开列表', () => {
  const open = jest.fn();
  expect(alertToolbarAction([alert], open).icon).toBe('bell');
  expect(openAlertTarget([alert])).toEqual({ kind: 'detail', id: 'a1' });
  expect(openAlertTarget([alert, { ...alert, id: 'a2' }])).toEqual({ kind: 'list' });
});
