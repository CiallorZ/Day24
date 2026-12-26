import { useMotionPreference } from '@/lib/useMotionPreference';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { layout, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { finiteOr, lgSpring } from '@/lib/liquidGlassMotion';
import { switchValueAfterDrag } from '@/lib/glassGesture';
import { chipShadow } from '@/design/elevation';

export function LiquidGlassSwitch({
  value,
  onValueChange,
  disabled = false,
  accessibilityLabel,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const { c, isDark } = useTheme();
  const reduced = useMotionPreference();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const progress = useSharedValue(value ? 1 : 0);
  const lift = useSharedValue(0);
  useEffect(() => {
    if (reduced) lift.value = 0;
  }, [lift, reduced]);
  const travel = layout.lgSwitchWidth - layout.lgSwitchHeight;

  useEffect(() => {
    progress.value = reduced ? (value ? 1 : 0) : withSpring(value ? 1 : 0, lgSpring('lensMove'));
  }, [progress, reduced, value]);

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: finiteOr(progress.value, 0) * travel },
      { scale: 1 + finiteOr(lift.value, 0) * 0.08 },
    ],
  }));
  const fillStyle = useAnimatedStyle(() => ({
    opacity: finiteOr(progress.value, 0),
  }));

  const commit = (next: boolean) => {
    if (disabled || next === value) return;
    onValueChange(next);
  };
  const pan = Gesture.Pan()
    .enabled(!disabled)
    .activeOffsetX([-8, 8])
    .onBegin(() => {
      lift.value = reduced ? 0 : withSpring(1, lgSpring('held'));
    })
    .onEnd((event) => {
      lift.value = reduced ? 0 : withSpring(0, lgSpring('release'));
      runOnJS(commit)(switchValueAfterDrag(event.translationX, value));
    })
    .onFinalize((_event, success) => {
      if (!success) lift.value = reduced ? 0 : withSpring(0, lgSpring('release'));
    });

  return (
    <GestureDetector gesture={pan}>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ checked: value, disabled }}
        disabled={disabled}
        onPress={() => onValueChange(!value)}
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
        style={[styles.hit, hovered && { borderColor: c.lgAccent }, focused && { borderColor: c.tint }, disabled && { opacity: 0.5 }]}
      >
        <View style={[styles.track, { backgroundColor: c.lgSwitchOff }]}>
          <Animated.View style={[styles.fill, { backgroundColor: c.lgSwitchOn }, fillStyle]} />
        </View>
        <Animated.View
          style={[
            styles.thumb,
            { backgroundColor: c.markerRing, ...chipShadow(c.ink, isDark) },
            thumbStyle,
          ]}
        />
      </Pressable>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  hit: {
    width: layout.lgSwitchWidth,
    height: layout.lgSwitchHeight,
    justifyContent: 'center',
    borderRadius: radius.capsule,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  track: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.capsule,
    overflow: 'hidden',
  },
  fill: {
    ...StyleSheet.absoluteFill,
  },
  thumb: {
    position: 'absolute',
    left: 1,
    width: layout.lgSwitchHeight - 2,
    height: layout.lgSwitchHeight - 2,
    borderRadius: radius.circle,
  },
});
