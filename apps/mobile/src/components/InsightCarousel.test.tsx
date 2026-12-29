/// <reference types="jest" />
import { act } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import { InsightCarousel } from './InsightCarousel';
import type { SmartInsight } from '@/lib/insights';

const mockScroll = jest.fn();
const mockTap = jest.fn();
let mockReduced = false;
jest.mock('expo-router', () => ({ useIsFocused: () => true }));
jest.mock('@/lib/useMotionPreference', () => ({ useMotionPreference: () => mockReduced }));
jest.mock('@/lib/haptics', () => ({ tapLight: () => mockTap() }));
jest.mock('./primitives', () => ({ SingleRowPanel: 'Card' }));
jest.mock('react-native/Libraries/Components/ScrollView/ScrollView', () => ({
  default: ({ ref, ...props }: { ref: React.Ref<unknown> }) => {
    const React = require('react');
    React.useImperativeHandle(ref, () => ({ scrollTo: mockScroll }));
    return React.createElement('Scroll', props);
  },
}));

const { createRoot } = jest.requireActual('test-renderer');

const items: SmartInsight[] = [
  { id: 'temperature', eyebrow: '温差提醒', title: '早晚温差大', detail: '带件外套', score: 44, action: 'hourly' },
  { id: 'rain', eyebrow: '明日降水', title: '明天可能有雨', detail: '降水概率 60%', score: 58, action: 'week' },
];
const initial = AppState.currentState;
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  AppState.currentState = 'active';
});
afterEach(() => {
  AppState.currentState = initial;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test.each(['自动', '读屏', '减弱动态'])('出行建议在%s模式下尊重触摸停留和手动切页', async mode => {
  mockReduced = mode === '减弱动态';
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(mode === '读屏');
  const root = createRoot();
  const actions = jest.fn();
  const nodes = (type: string) => root.container.queryAll((n: { type: string }) => n.type === type);
  await act(async () => root.render(<InsightCarousel items={items} onAction={actions} />));
  await act(async () => nodes('View')[0].props.onLayout({ nativeEvent: { layout: { width: 312 } } }));
  const pager = () => nodes('Scroll')[0].props;
  expect(pager().pagingEnabled).toBe(true);
  await act(async () => {
    pager().onTouchStart();
    jest.advanceTimersByTime(13000);
    pager().onTouchEnd();
    jest.advanceTimersByTime(6500);
  });
  expect(mockScroll).not.toHaveBeenCalled();
  await act(async () => { jest.advanceTimersByTime(6500); });
  expect(mockScroll).toHaveBeenCalledTimes(mode === '自动' ? 1 : 0);
  await act(async () => {
    pager().onScrollBeginDrag();
    pager().onMomentumScrollEnd({ nativeEvent: { contentOffset: { x: 312 } } });
  });
  await act(async () => nodes('Card')[1].props.onPress());
  expect(actions).toHaveBeenCalledWith(items[1]);
  await act(async () => root.render(<InsightCarousel items={items.slice(0, 1)} onAction={actions} />));
  expect(nodes('Scroll')).toHaveLength(0);
  await act(async () => root.unmount());
});
