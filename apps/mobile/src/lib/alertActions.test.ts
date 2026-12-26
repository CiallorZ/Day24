/// <reference types="jest" />
import { alertToolbarAction } from './alertActions';

const alert = { id: 'a1', title: '暴雨', level: 'blue' as const, type: '暴雨', issuedAt: '2026-12-24T00:00:00Z', expiresAt: null, description: '有雨' };

test.each([[], [alert], [alert, { ...alert, id: 'a2' }]].map(alerts => ({ alerts })))(
  '无论有几条预警，铃铛都先打开通知提示', ({ alerts }) => {
    const open = jest.fn();
    const action = alertToolbarAction(alerts, open);
    expect(action.icon).toBe('bell');
    expect(action.label).toBe(alerts.length ? `通知中心，${alerts.length} 条天气预警` : '通知中心');
    action.onPress();
    expect(open).toHaveBeenCalledTimes(1);
  },
);
