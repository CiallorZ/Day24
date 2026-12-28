import { createContext, useCallback, useContext, useLayoutEffect, useRef, type ComponentRef, type RefObject } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView } from 'react-native';
import type { FlashListRef } from '@shopify/flash-list';
import { useIsFocused } from 'expo-router';
import { Easing, useAnimatedReaction, useAnimatedRef, useAnimatedStyle, useScrollOffset, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { motion } from '@/design/tokens';

export const DockHiddenContext = createContext<SharedValue<boolean> | null>(null);

export function useDockStyle(hidden: SharedValue<boolean>, today: boolean, height: number, reduced: boolean) {
  return useAnimatedStyle(() => {
    const offset = today && hidden.value ? height : 0;
    const translateY = reduced || !today ? offset
      : withTiming(offset, { duration: motion.duration.fast, easing: Easing.out(Easing.cubic) });
    return { transform: [{ translateY }] };
  });
}

export function useTodayDockScroll<T>(
  list: RefObject<FlashListRef<T> | null>,
  enabled: boolean,
  placeId: string,
  heroBottom: RefObject<number>,
  weatherVisibility: RefObject<((visible: boolean) => void) | null>,
) {
  const hidden = useContext(DockHiddenContext);
  const focused = useIsFocused();
  const active = enabled && focused;
  const scroll = useAnimatedRef<ScrollView>();
  const anchor = useSharedValue(0);
  const limit = useSharedValue(Infinity);
  const lastLimit = useRef(Infinity);
  const lastVisible = useRef<boolean | null>(null);

  // FlashList 在 JS 侧转发 onScroll，直接订阅内部原生滚动视图，保留列表自身的回收逻辑。
  useLayoutEffect(() => {
    // FlashList 2 的声明沿用旧版 ScrollView 类型，实际返回的是组件实例。
    const view = list.current?.getNativeScrollRef() as unknown as ComponentRef<typeof ScrollView> | null;
    if (enabled && view && view !== scroll.current) scroll(view);
  });
  const offset = useScrollOffset(enabled ? scroll : null);

  useLayoutEffect(() => {
    lastVisible.current = null;
    return () => {
      if (hidden) hidden.value = false;
    };
  }, [hidden, active, placeId]);

  useAnimatedReaction(
    () => active ? Math.max(0, Math.min(offset.value, limit.value)) : null,
    (y, previous) => {
      if (!hidden || y === null || !Number.isFinite(y)) return;
      // 从最近的方向拐点累计位移，过滤手指抖动和列表两端的回弹。
      if (previous === null || y <= 4) {
        anchor.value = y;
        hidden.value = false;
        return;
      }
      const delta = y - anchor.value;
      if (hidden.value ? delta <= -10 : delta >= 20) {
        hidden.value = !hidden.value;
        anchor.value = y;
      } else if (hidden.value ? delta > 0 : delta < 0) {
        anchor.value = y;
      }
    },
  );

  return useCallback(({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const maxY = Math.max(0, nativeEvent.contentSize.height - nativeEvent.layoutMeasurement.height);
    if (enabled && maxY !== lastLimit.current) {
      lastLimit.current = maxY;
      limit.value = maxY;
    }
    const visible = nativeEvent.contentOffset.y < heroBottom.current;
    if (visible !== lastVisible.current && weatherVisibility.current) {
      lastVisible.current = visible;
      weatherVisibility.current(visible);
    }
  }, [enabled, heroBottom, limit, weatherVisibility]);
}
