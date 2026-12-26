import { useMotionPreference } from '@/lib/useMotionPreference';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { layout, radius } from '@/design/tokens';
import { chipShadow } from '@/design/elevation';
import { useTheme } from '@/design/theme';
import { finiteOr, lgSpring, positiveSize } from '@/lib/liquidGlassMotion';
import { sliderProgressFromValue, sliderProgressFromX, sliderValueAfterStep, sliderValueFromProgress } from '@/lib/glassGesture';

export function LiquidGlassSlider({
  value,
  onValueChange,
  min = 0,
  max = 1,
  step,
  accessibilityLabel,
}: {
  value: number;
  onValueChange: (next: number) => void;
  min?: number;
  max?: number;
  step?: number;
  accessibilityLabel?: string;
}) {
  const { c, isDark } = useTheme();
  const reduced = useMotionPreference();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const progress = useSharedValue(sliderProgressFromValue(value, min, max));
  const lift = useSharedValue(0);
  useEffect(() => {
    if (reduced) lift.value = 0;
  }, [lift, reduced]);
  const trackWidth = useSharedValue(0);

  useEffect(() => {
    progress.value = sliderProgressFromValue(value, min, max);
  }, [max, min, progress, value]);

  const thumb = layout.lgSliderHeight * 0.72;
  const fillStyle = useAnimatedStyle(() => ({ width: `${Math.max(0, Math.min(1, finiteOr(progress.value, 0))) * 100}%` }));
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: Math.max(0, Math.min(1, finiteOr(progress.value, 0))) * Math.max(0, finiteOr(trackWidth.value, 0) - thumb) },
      { scale: 1 + finiteOr(lift.value, 0) * 0.08 },
    ],
  }));
  const emitChange = (nextProgress: number) => {
    onValueChange(sliderValueFromProgress(nextProgress, min, max));
  };
  const adjust = (direction: 'increment' | 'decrement') => {
    const next = sliderValueAfterStep(value, min, max, direction, step);
    progress.value = sliderProgressFromValue(next, min, max);
    onValueChange(next);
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

  const safeValue = sliderValueFromProgress(sliderProgressFromValue(value, min, max), min, max);
  return (
    <GestureDetector gesture={pan}>
      <Pressable
        accessibilityRole="adjustable"
        accessibilityLabel={accessibilityLabel}
        accessibilityValue={{
          min: Math.min(finiteOr(min, 0), finiteOr(max, 1)),
          max: Math.max(finiteOr(min, 0), finiteOr(max, 1)),
          now: safeValue,
        }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'increment' || event.nativeEvent.actionName === 'decrement') {
            adjust(event.nativeEvent.actionName);
          }
        }}
        onLayout={(event) => {
          trackWidth.value = positiveSize(event.nativeEvent.layout.width, 0);
        }}
        onPressIn={() => {
          lift.value = reduced ? 0 : withSpring(1, lgSpring('held'));
        }}
        onPressOut={() => {
          lift.value = reduced ? 0 : withSpring(0, lgSpring('release'));
        }}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.host, hovered && { borderColor: c.lgAccent }, focused && { borderColor: c.tint }]}
      >
        <View style={[styles.track, { backgroundColor: c.lgSliderTrack }]}>
          <Animated.View style={[styles.fill, { backgroundColor: c.lgAccent }, fillStyle]} />
        </View>
        <Animated.View
          style={[
            styles.thumb,
            {
              width: thumb,
              height: thumb,
              backgroundColor: c.markerRing,
              borderColor: c.lgSpecular,
              ...chipShadow(c.ink, isDark),
            },
            thumbStyle,
          ]}
        />
      </Pressable>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  host: {
    height: layout.lgSliderHeight,
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
    borderRadius: radius.capsule,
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
    borderWidth: 1,
    borderRadius: radius.circle,
  },
});
