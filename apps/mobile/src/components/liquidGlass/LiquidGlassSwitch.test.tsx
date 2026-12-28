/// <reference types="jest" />
import { act } from 'react';
import { layout } from '@/design/tokens';
import { useMotionPreference } from '@/lib/useMotionPreference';
import { LiquidGlassSwitch } from './LiquidGlassSwitch';

jest.mock('../glass', () => ({ useReduceTransparency: () => false }));
jest.mock('@/lib/useMotionPreference', () => ({ useMotionPreference: jest.fn() }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'Gradient' }));
jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: 'Detector',
  Gesture: { Pan: () => {
    const gesture = {
      enabled: jest.fn().mockReturnThis(),
      activeOffsetX: jest.fn().mockReturnThis(),
      failOffsetY: jest.fn().mockReturnThis(),
      onBegin: jest.fn().mockReturnThis(),
      onUpdate: jest.fn().mockReturnThis(),
      onEnd: jest.fn().mockReturnThis(),
      onFinalize: jest.fn().mockReturnThis(),
    };
    return gesture;
  } },
}));
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: 'AnimatedView' },
  useSharedValue: (value: number) => ({ value }),
  useAnimatedStyle: (read: () => unknown) => read,
  withSpring: (target: number) => target,
  runOnJS: (callback: unknown) => callback,
}));

const { createRoot } = jest.requireActual('test-renderer');

test.each([true, false])('开关跟手、取消回位和松手单次提交，减少动态效果=%s', async reduced => {
  jest.mocked(useMotionPreference).mockReturnValue(reduced);
  const change = jest.fn();
  const renderer = createRoot();
  await act(async () => {
    renderer.render(<LiquidGlassSwitch value={false} onValueChange={change} />);
  });
  const nodes = (type: string) => renderer.container.queryAll((node: { type: string }) => node.type === type);
  const gesture = nodes('Detector')[0].props.gesture;
  const thumb = nodes('AnimatedView')[1].props.style.at(-1);
  const distance = (layout.lgSwitchWidth - layout.lgSwitchHeight) / 2;
  const event = { translationX: distance };
  for (const success of [false, true]) {
    gesture.onBegin.mock.calls[0][0]();
    gesture.onUpdate.mock.calls[0][0](event);
    expect(thumb().transform[0].translateX).toBe(reduced ? 0 : distance);
    expect(change).not.toHaveBeenCalled();
    gesture.onEnd.mock.calls[0][0](event, success);
    gesture.onFinalize.mock.calls[0][0](event, success);
    expect(thumb().transform[0].translateX).toBe(0);
    expect(change).toHaveBeenCalledTimes(success ? 1 : 0);
  }
  expect(change).toHaveBeenCalledWith(true);
  await act(async () => renderer.unmount());
});
