import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { Atmosphere } from './Atmosphere';
import { T } from './primitives';
import { Icon } from '@/design/icons';
import { layout, motion } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { useSettings } from '@/data/store';

export function BootSplash({ exiting, onFinished }: { exiting: boolean; onFinished: () => void }) {
  const { c } = useTheme();
  const city = useSettings((state) => state.place.name);
  const reduced = useReducedMotion();
  const opacity = useSharedValue(0);
  const breath = useSharedValue(0.96);

  useEffect(() => {
    opacity.value = withTiming(1, { duration: reduced ? 0 : motion.duration.base });
    if (!reduced) breath.value = withRepeat(withTiming(1.04, { duration: 900, easing: Easing.inOut(Easing.cubic) }), -1, true);
  }, [breath, opacity, reduced]);

  useEffect(() => {
    if (!exiting) return;
    opacity.value = withTiming(0, { duration: reduced ? 0 : motion.duration.fast }, (finished) => { if (finished) runOnJS(onFinished)(); });
  }, [exiting, onFinished, opacity, reduced]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: breath.value }] }));
  return (
    <Animated.View pointerEvents={exiting ? 'none' : 'auto'} style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: c.canvas }, style]}>
      <Atmosphere variant="scenic" />
      <View style={styles.content}>
        <Animated.View style={iconStyle}><Icon name="sunrise" size={44} color={c.tint} /></Animated.View>
        <T role="largeTitle" style={{ marginTop: 18 }}>廿四时</T>
        <T role="eyebrow" style={{ marginTop: 6 }}>DAY24</T>
        <T role="note" style={{ marginTop: 28 }}>正在同步 {city}天气</T>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { zIndex: 20 },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: layout.pageMarginHero },
});
