/// <reference types="jest" />
import { act } from 'react';
import { RainPanel } from './RainPanel';

jest.mock('@/components/charts', () => ({ Bars: 'Bars' }));
jest.mock('@/components/primitives', () => ({ Panel: 'Panel', PanelHead: 'PanelHead', T: 'T' }));

jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: 'Detector',
  Gesture: { Pan: () => ({
    runOnJS: jest.fn().mockReturnThis(), maxPointers: jest.fn().mockReturnThis(),
    activeOffsetX: jest.fn().mockReturnThis(), failOffsetY: jest.fn().mockReturnThis(),
    onBegin: jest.fn().mockReturnThis(), onStart: jest.fn().mockReturnThis(),
    onUpdate: jest.fn().mockReturnThis(), onFinalize: jest.fn().mockReturnThis(),
  }) },
}));

afterEach(() => { jest.useRealTimers(); });

const { createRoot } = jest.requireActual('test-renderer');

test('滑动可查看缺测时段，取消手势和读屏激活都恢复峰值摘要', async () => {
  jest.useFakeTimers();
  const root = createRoot();
  const hours = [{ at: '08:00', pop: 0 }, { at: '09:00' }, { at: '10:00', pop: 0.6 }];
  const render = () => root.render(<RainPanel hours={hours} labels={[]} time={at => at} width={300} />);
  await act(async () => { render(); });
  const inspector = () => root.container.queryAll((item: { props: { accessibilityRole?: string } }) =>
    item.props.accessibilityRole === 'adjustable')[0]?.props;
  const peak = '10:00 · 最高 60%';
  expect(inspector().accessibilityValue.text).toBe(peak);
  const gesture = () => root.container.queryAll((node: { type: string }) => node.type === 'Detector')[0].props.gesture;
  const pan = gesture();
  expect(pan.activeOffsetX).toHaveBeenCalledWith([-8, 8]);
  expect(pan.failOffsetY).toHaveBeenCalledWith([-6, 6]);
  const begin = pan.onBegin.mock.calls[0][0];
  const finish = pan.onFinalize.mock.calls[0][0];
  // 纵向起手在激活前失败，不能留下延迟选点。
  await act(async () => {
    begin({ x: 120 });
    finish();
    jest.advanceTimersByTime(300);
  });
  expect(inspector().accessibilityValue.text).toBe(peak);
  await act(async () => { begin({ x: 120 }); });
  expect(inspector().accessibilityValue.text).toBe(peak);
  await act(async () => { jest.advanceTimersByTime(300); });
  expect(inspector().accessibilityValue.text).toBe('09:00 · 暂无数据');
  await act(async () => finish());
  expect(inspector().accessibilityValue.text).toBe(peak);
  await act(async () => {
    begin({ x: 280 });
    pan.onStart.mock.calls[0][0]({ x: 120 });
    jest.advanceTimersByTime(300);
  });
  expect(gesture()).toBe(pan);
  expect(inspector().accessibilityValue.text).toBe('09:00 · 暂无数据');
  await act(async () => pan.onUpdate.mock.calls[0][0]({ x: 2 }));
  expect(inspector().accessibilityValue.text).toBe('08:00 · 0%');
  await act(async () => finish());
  expect(inspector().accessibilityValue.text).toBe(peak);
  const action = (actionName: string) => act(async () => inspector().onAccessibilityAction({ nativeEvent: { actionName } }));
  await action('decrement');
  await action('unknown');
  expect(inspector().accessibilityValue.text).toBe('09:00 · 暂无数据');
  await action('activate');
  expect(inspector().accessibilityValue.text).toBe(peak);
  const dry = hours.map(hour => ({ ...hour, pop: 0 }));
  await act(async () => {
    root.render(<RainPanel hours={dry} labels={[]} time={at => at} width={300} />);
  });
  expect(inspector()).toBeUndefined();
  await act(async () => root.unmount());
});
