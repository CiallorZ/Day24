/// <reference types="jest" />
import { act } from 'react';
import { RainPanel } from './RainPanel';

jest.mock('@/components/charts', () => ({ Bars: 'Bars' }));
jest.mock('@/components/primitives', () => ({ Panel: 'Panel', PanelHead: 'PanelHead', T: 'T' }));

const { createRoot } = jest.requireActual('test-renderer');

test('滑动可查看缺测时段，取消手势和读屏激活都恢复峰值摘要', async () => {
  const root = createRoot();
  const hours = [{ at: '08:00', pop: 0 }, { at: '09:00' }, { at: '10:00', pop: 0.6 }];
  const render = () => root.render(<RainPanel hours={hours} labels={[]} time={at => at} width={300} />);
  await act(async () => { render(); });
  const inspector = () => root.container.queryAll((item: { props: { accessibilityRole?: string } }) =>
    item.props.accessibilityRole === 'adjustable')[0]?.props;
  const peak = '10:00 · 最高 60%';
  expect(inspector().accessibilityValue.text).toBe(peak);
  await act(async () => inspector().onResponderGrant({ nativeEvent: { locationX: 120 } }));
  expect(inspector().accessibilityValue.text).toBe('09:00 · 暂无数据');
  await act(async () => inspector().onResponderMove({ nativeEvent: { locationX: 2 } }));
  expect(inspector().accessibilityValue.text).toBe('08:00 · 0%');
  await act(async () => inspector().onResponderTerminate());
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
