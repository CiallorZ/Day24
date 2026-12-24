import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useIsFocused } from 'expo-router';
import type { SmartInsight } from '@/lib/insights';
import { SingleRowPanel } from './primitives';
import { layout, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { tapLight } from '@/lib/haptics';

export function InsightCarousel({ items, onAction }: { items: SmartInsight[]; onAction: (insight: SmartInsight) => void }) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const focused = useIsFocused();
  const [index, setIndex] = useState(0);
  const [foreground, setForeground] = useState(true);
  const resumeAt = useRef(0);
  const progress = useSharedValue(1);
  const activeIndex = items.length ? index % items.length : 0;
  const active = items[activeIndex];

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (reduced || items.length < 2) return;
    const timer = setInterval(() => {
      if (focused && foreground && Date.now() >= resumeAt.current) setIndex((value) => (value + 1) % items.length);
    }, 6500);
    return () => clearInterval(timer);
  }, [focused, foreground, items.length, reduced]);

  useEffect(() => {
    progress.value = reduced ? 1 : 0;
    progress.value = withTiming(1, { duration: reduced ? 0 : 240 });
  }, [index, progress, reduced]);

  const select = (next: number) => {
    resumeAt.current = Date.now() + 12000;
    setIndex((next + items.length) % items.length);
    void tapLight();
  };
  const swipe = Gesture.Pan().runOnJS(true).activeOffsetX([-14, 14]).failOffsetY([-12, 12]).onEnd((event) => {
    if (Math.abs(event.translationX) >= 38) select(index + (event.translationX < 0 ? 1 : -1));
  });
  const style = useAnimatedStyle(() => ({ opacity: progress.value, transform: [{ translateX: (1 - progress.value) * 12 }] }));
  if (!active) return null;
  const icon = active.id === 'commute' ? 'layers' : active.id === 'rain' ? 'umbrella' : active.id === 'air' ? 'air' : 'thermometer';

  return (
    <View>
      <GestureDetector gesture={swipe}><Animated.View style={style}>
        <SingleRowPanel icon={icon} title={active.title} sub={`${active.eyebrow} · ${active.detail}`} onPress={() => { resumeAt.current = Date.now() + 12000; onAction(active); }} />
      </Animated.View></GestureDetector>
      <View accessibilityLabel={`${active.eyebrow}，第 ${activeIndex + 1} 张，共 ${items.length} 张`} style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 8 }}>
        {items.map((item, itemIndex) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={`查看${item.eyebrow}`}
            onPress={() => select(itemIndex)}
            hitSlop={8}
            style={{ minWidth: layout.controlMinTarget, minHeight: layout.controlMinTarget, alignItems: 'center', justifyContent: 'center' }}
          >
            <View style={{ width: itemIndex === activeIndex ? 14 : 5, height: 5, borderRadius: radius.progress, backgroundColor: itemIndex === activeIndex ? c.tint : c.hairline }} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}
