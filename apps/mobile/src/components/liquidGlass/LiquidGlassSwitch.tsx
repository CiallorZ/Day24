import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { layout, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { lgSpring } from '@/lib/liquidGlassMotion';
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
  const reduced = useReducedMotion();
  const progress = useSharedValue(value ? 1 : 0);
  const lift = useSharedValue(0);
  progress.value = reduced ? (value ? 1 : 0) : withSpring(value ? 1 : 0, lgSpring('lensMove'));
  const travel = layout.lgSwitchWidth - layout.lgSwitchHeight;
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: progress.value * travel },
      { scale: 1 + lift.value * 0.08 },
    ],
  }));
  const fillStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  return (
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
      style={[styles.hit, disabled && { opacity: 0.5 }]}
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
  );
}

const styles = StyleSheet.create({
  hit: {
    width: layout.lgSwitchWidth,
    height: layout.lgSwitchHeight,
    justifyContent: 'center',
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
