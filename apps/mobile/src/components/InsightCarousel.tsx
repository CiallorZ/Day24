import { useMotionPreference } from '@/lib/useMotionPreference';
import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useIsFocused } from 'expo-router';
import type { SmartInsight } from '@/lib/insights';
import { SingleRowPanel } from './primitives';
import { layout, motion, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { tapLight } from '@/lib/haptics';

function CarouselDot({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={8}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        { minWidth: layout.controlMinTarget, minHeight: layout.controlMinTarget, alignItems: 'center', justifyContent: 'center', borderRadius: radius.capsule, borderWidth: 2, borderColor: 'transparent' },
        (pressed || hovered) && { backgroundColor: c.lgHighlight },
        pressed && { opacity: motion.pressOpacity },
        focused && { borderColor: c.tint },
      ]}
    >
      <View style={{ width: selected ? 14 : 5, height: 5, borderRadius: radius.progress, backgroundColor: selected ? c.tint : c.hairline }} />
    </Pressable>
  );
}

export function InsightCarousel({ items, onAction }: { items: SmartInsight[]; onAction: (insight: SmartInsight) => void }) {
  const { c } = useTheme();
  const reduced = useMotionPreference();
  const focused = useIsFocused();
  const [index, setIndex] = useState(0);
  const [foreground, setForeground] = useState(true);
  const resumeAt = useRef(0);
  const previousIndex = useRef(index);
  const progress = useSharedValue(1);
  const activeIndex = items.length ? index % items.length : 0;
  const active = items[activeIndex];

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!focused || !foreground || reduced || items.length < 2) return;
    const timer = setInterval(() => {
      if (Date.now() >= resumeAt.current) setIndex((value) => (value + 1) % items.length);
    }, 6500);
    return () => clearInterval(timer);
  }, [focused, foreground, items.length, reduced]);

  useEffect(() => {
    const changed = previousIndex.current !== index;
    previousIndex.current = index;
    if (!changed || reduced) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    progress.value = withTiming(1, { duration: 240 });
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
        <SingleRowPanel icon={icon} title={active.title} sub={active.detail} onPress={() => { resumeAt.current = Date.now() + 12000; onAction(active); }} />
      </Animated.View></GestureDetector>
      {items.length > 1 && <View accessibilityLabel={`${active.eyebrow}，第 ${activeIndex + 1} 张，共 ${items.length} 张`} style={{ flexDirection: 'row', justifyContent: 'center', gap: 0, marginTop: -4, marginBottom: -10 }}>
        {items.map((item, itemIndex) => (
          <CarouselDot
            key={item.id}
            label={`查看${item.eyebrow}`}
            selected={itemIndex === activeIndex}
            onPress={() => select(itemIndex)}
          />
        ))}
      </View>}
    </View>
  );
}
