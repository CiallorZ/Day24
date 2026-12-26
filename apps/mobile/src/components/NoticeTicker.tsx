import { useMotionPreference } from '@/lib/useMotionPreference';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useIsFocused } from 'expo-router';
import { motion, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { shouldRotateNotices, type NoticeItem } from '@/lib/noticeTicker';
import { T } from './primitives';

export function NoticeTicker({ items }: { items: NoticeItem[] }) {
  const { c } = useTheme();
  const reduced = useMotionPreference();
  const focused = useIsFocused();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const resumeAt = useRef(0);
  const progress = useSharedValue(1);
  const active = items[items.length ? index % items.length : 0];
  const rotate = shouldRotateNotices(items, reduced);

  useEffect(() => {
    setIndex(0);
  }, [items.map((item) => item.id).join('|')]);

  useEffect(() => {
    if (!rotate || paused || !focused) return;
    const timer = setInterval(() => {
      if (Date.now() < resumeAt.current) return;
      setIndex((value) => (value + 1) % items.length);
    }, 5200);
    return () => clearInterval(timer);
  }, [focused, items.length, paused, rotate]);

  useEffect(() => {
    progress.value = reduced ? 1 : 0;
    progress.value = withTiming(1, { duration: reduced ? 0 : motion.duration.base, easing: Easing.out(Easing.cubic) });
  }, [index, progress, reduced]);

  const style = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 8 }],
  }));

  if (!active) return null;

  return (
    <Pressable
      onPressIn={() => {
        setPaused(true);
        resumeAt.current = Date.now() + 12_000;
      }}
      onPressOut={() => setPaused(false)}
      onHoverIn={() => setPaused(true)}
      onHoverOut={() => setPaused(false)}
      accessibilityRole="text"
      accessibilityLabel={items.map((item) => item.text).join('。')}
    >
      <View style={{ minHeight: 40, justifyContent: 'center' }}>
        <Animated.View style={style}>
          <T role="statement" numberOfLines={2}>{active.text}</T>
        </Animated.View>
        {rotate ? (
          <View style={{ flexDirection: 'row', gap: 5, marginTop: 6 }}>
            {items.map((item, itemIndex) => (
              <View
                key={item.id}
                style={{
                  width: itemIndex === index % items.length ? 10 : 4,
                  height: 4,
                  borderRadius: radius.progress,
                  backgroundColor: itemIndex === index % items.length ? c.tint : c.ink3,
                }}
              />
            ))}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}
