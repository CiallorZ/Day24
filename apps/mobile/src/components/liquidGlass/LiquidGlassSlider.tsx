import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { layout, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { lgSpring } from '@/lib/liquidGlassMotion';

export function LiquidGlassSlider({
  value,
  onValueChange,
  min = 0,
  max = 1,
  accessibilityLabel,
}: {
  value: number;
  onValueChange: (next: number) => void;
  min?: number;
  max?: number;
  accessibilityLabel?: string;
}) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const progress = useSharedValue((value - min) / Math.max(0.0001, max - min));
  const lift = useSharedValue(0);
  const span = Math.max(0.0001, max - min);
  progress.value = (value - min) / span;
  const thumb = layout.lgSliderHeight * 0.72;
  const fillStyle = useAnimatedStyle(() => ({ width: `${Math.max(0, Math.min(1, progress.value)) * 100}%` }));
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: progress.value * Math.max(0, width - thumb) },
      { scale: 1 + lift.value * 0.08 },
    ],
  }));
  const pan = Gesture.Pan()
    .onBegin(() => {
      lift.value = reduced ? 0 : withSpring(1, lgSpring('held'));
    })
    .onUpdate((event) => {
      const next = Math.max(0, Math.min(1, event.x / Math.max(1, width)));
      progress.value = next;
    })
    .onEnd(() => {
      lift.value = reduced ? 0 : withSpring(0, lgSpring('release'));
      onValueChange(min + progress.value * span);
    });

  return (
    <GestureDetector gesture={pan}>
      <View
        accessibilityRole="adjustable"
        accessibilityLabel={accessibilityLabel}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={styles.host}
      >
        <View style={[styles.track, { backgroundColor: c.lgSliderTrack }]}>
          <Animated.View style={[styles.fill, { backgroundColor: c.lgAccent }, fillStyle]} />
        </View>
        <Animated.View style={[styles.thumb, { width: thumb, height: thumb, backgroundColor: c.markerRing }, thumbStyle]} />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  host: {
    height: layout.lgSliderHeight,
    justifyContent: 'center',
  },
  track: {
    height: layout.lgSliderTrack,
    borderRadius: radius.capsule,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radius.capsule,
  },
  thumb: {
    position: 'absolute',
    left: 0,
    borderRadius: radius.circle,
  },
});
