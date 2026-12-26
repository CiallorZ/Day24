import { useMotionPreference } from '@/lib/useMotionPreference';
import { useEffect, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useIsFocused } from 'expo-router';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { motion } from '@/design/tokens';

/** A small native-thread heading reveal, leaving the data and charts readable. */
export function TabHeading({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const focused = useIsFocused();
  const reduced = useMotionPreference();
  const progress = useSharedValue(1);

  useEffect(() => {
    if (!focused || reduced) {
      progress.value = 1;
      return;
    }
    progress.value = 0.88;
    progress.value = withTiming(1, { duration: motion.duration.instant, easing: Easing.out(Easing.cubic) });
    return () => cancelAnimation(progress);
  }, [focused, reduced, progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 2 }],
  }));
  return <View style={style}><Animated.View style={animatedStyle}>{children}</Animated.View></View>;
}
