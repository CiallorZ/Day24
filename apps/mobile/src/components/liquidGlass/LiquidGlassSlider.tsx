import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { layout, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { finiteOr, lgSpring, positiveSize } from '@/lib/liquidGlassMotion';
import { sliderProgressFromX, sliderValueFromProgress } from '@/lib/glassGesture';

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
  const span = Math.max(0.0001, finiteOr(max, 1) - finiteOr(min, 0));
  const progress = useSharedValue((finiteOr(value, min) - min) / span);
  const lift = useSharedValue(0);
  const trackWidth = useSharedValue(0);

  useEffect(() => {
    progress.value = (finiteOr(value, min) - min) / span;
  }, [min, progress, span, value]);

  const thumb = layout.lgSliderHeight * 0.72;
  const fillStyle = useAnimatedStyle(() => ({ width: `${Math.max(0, Math.min(1, finiteOr(progress.value, 0))) * 100}%` }));
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: finiteOr(progress.value, 0) * Math.max(0, finiteOr(trackWidth.value, 0) - thumb) },
      { scale: 1 + finiteOr(lift.value, 0) * 0.08 },
    ],
  }));
  const emitChange = (nextProgress: number) => {
    onValueChange(sliderValueFromProgress(nextProgress, min, max));
  };
  const pan = Gesture.Pan()
    .onBegin(() => {
      lift.value = reduced ? 0 : withSpring(1, lgSpring('held'));
    })
    .onUpdate((event) => {
      progress.value = sliderProgressFromX(event.x, trackWidth.value);
    })
    .onEnd(() => {
      lift.value = reduced ? 0 : withSpring(0, lgSpring('release'));
      runOnJS(emitChange)(progress.value);
    })
    .onFinalize((_event, success) => {
      if (!success) lift.value = reduced ? 0 : withSpring(0, lgSpring('release'));
    });

  return (
    <GestureDetector gesture={pan}>
      <View
        accessibilityRole="adjustable"
        accessibilityLabel={accessibilityLabel}
        onLayout={(event) => {
          trackWidth.value = positiveSize(event.nativeEvent.layout.width, 0);
        }}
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
