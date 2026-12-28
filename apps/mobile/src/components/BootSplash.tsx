import { useMotionPreference } from '@/lib/useMotionPreference';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Atmosphere } from './Atmosphere';
import { PrimaryButton } from './chrome';
import { T, TextButton } from './primitives';
import { COMPONENT_MAX_WIDTH } from '@/lib/adaptiveLayout';
import { layout, motion, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { withAlpha } from '@/lib/color';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const ARC_LENGTH = 780;

export function BootSplash({
  exiting,
  onFinished,
  onPainted,
  initialLocation,
  onLocate,
  onChooseCity,
}: {
  exiting: boolean;
  onFinished: () => void;
  onPainted?: () => void;
  initialLocation: 'choose' | 'locating' | null;
  onLocate: () => void;
  onChooseCity: () => void;
}) {
  const { c, isDark } = useTheme();
  // 淡出时保持首次开屏的布局，避免按钮消失导致标志跳动。
  const [firstLaunch] = useState(initialLocation !== null);
  const locating = initialLocation === 'locating';
  const insets = useSafeAreaInsets();
  const reduced = useMotionPreference();
  const entrance = useSharedValue(0);
  const mark = useSharedValue(0);
  const line = useSharedValue(0);
  const glow = useSharedValue(0);
  const slogan = useSharedValue(0);
  const exit = useSharedValue(0);

  useEffect(() => {
    const duration = reduced ? 0 : motion.duration.slow;
    entrance.value = withTiming(1, { duration, easing: Easing.out(Easing.cubic) });
    mark.value = reduced
      ? 1
      : withDelay(70, withTiming(1, { duration: motion.duration.slow + 60, easing: Easing.out(Easing.cubic) }));
    line.value = reduced
      ? 1
      : withDelay(190, withTiming(1, { duration: motion.duration.base + 150, easing: Easing.out(Easing.cubic) }));
    slogan.value = reduced
      ? 1
      : withDelay(280, withTiming(1, { duration: motion.duration.slow, easing: Easing.out(Easing.cubic) }));
    if (!reduced) {
      glow.value = withRepeat(
        withTiming(1, { duration: (motion.duration.breathe + 600) * 2, easing: Easing.linear }),
        -1,
        false,
      );
    }
    return () => {
      cancelAnimation(entrance);
      cancelAnimation(mark);
      cancelAnimation(line);
      cancelAnimation(glow);
      cancelAnimation(slogan);
    };
  }, [entrance, glow, line, mark, reduced, slogan]);

  useEffect(() => {
    if (!exiting) return;
    if (reduced) {
      exit.value = 1;
      onFinished();
      return;
    }
    exit.value = withTiming(1, { duration: motion.duration.slow, easing: Easing.inOut(Easing.cubic) }, (finished) => {
      if (finished) runOnJS(onFinished)();
    });
  }, [exit, exiting, onFinished, reduced]);

  const rootStyle = useAnimatedStyle(() => ({
    opacity: 1 - exit.value,
    transform: [
      { scale: 1 + exit.value * 0.012 },
      { translateY: exit.value * -8 },
    ],
  }));
  const glowStyle = useAnimatedStyle(() => ({
    opacity: 0.34 + (0.5 - 0.5 * Math.cos(glow.value * Math.PI * 2)) * 0.26,
    transform: [{ scale: 0.9 + mark.value * 0.08 + (0.5 - 0.5 * Math.cos(glow.value * Math.PI * 2)) * 0.05 }],
  }));
  const markStyle = useAnimatedStyle(() => ({
    opacity: mark.value,
    transform: [
      { translateY: (1 - mark.value) * 10 },
      { scale: 0.86 + mark.value * 0.14 + (0.5 - 0.5 * Math.cos(glow.value * Math.PI * 2)) * 0.018 },
    ],
  }));
  const arcProps = useAnimatedProps(() => ({ strokeDashoffset: ARC_LENGTH * (1 - mark.value) }) as never);
  const titleStyle = useAnimatedStyle(() => ({
    opacity: entrance.value,
    transform: [{ translateY: (1 - entrance.value) * 12 }],
  }));
  const lineStyle = useAnimatedStyle(() => ({
    opacity: line.value,
    transform: [{ scaleX: line.value }],
  }));
  const sloganStyle = useAnimatedStyle(() => ({
    opacity: slogan.value,
    transform: [{ translateY: (1 - slogan.value) * 8 }],
  }));

  return (
    <Animated.View
      pointerEvents={exiting ? 'none' : 'auto'}
      onLayout={onPainted}
      style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: c.canvas }, rootStyle]}
    >
      <Atmosphere variant="scenic" />
      <ScrollView
        scrollEnabled={firstLaunch}
        contentContainerStyle={[styles.content, firstLaunch && {
          paddingTop: insets.top + layout.pageMarginHero,
          paddingBottom: insets.bottom + layout.pageMarginHero,
          marginLeft: insets.left,
          marginRight: insets.right,
        }]}
      >
        <Animated.View style={[styles.markStage, markStyle]}>
          <Animated.View pointerEvents="none" style={[styles.outerGlow, glowStyle]}>
            <Svg width={92} height={92} viewBox="0 0 92 92">
              <Defs>
                <RadialGradient id="bootGlow" cx="46" cy="46" r="46" gradientUnits="userSpaceOnUse">
                  <Stop offset="0" stopColor={c.glow} stopOpacity={isDark ? 0.34 : 0.48} />
                  <Stop offset="0.5" stopColor={c.glow} stopOpacity={isDark ? 0.12 : 0.20} />
                  <Stop offset="1" stopColor={c.glow} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Circle cx={46} cy={46} r={46} fill="url(#bootGlow)" />
            </Svg>
          </Animated.View>
          <Svg width={140} height={98} viewBox="0 0 600 420">
            <AnimatedPath
              d="M63.7 328.3A240 240 0 0 1 536.3 328.3"
              stroke={c.ink}
              strokeWidth={21}
              strokeLinecap="round"
              strokeDasharray={`${ARC_LENGTH} ${ARC_LENGTH}`}
              animatedProps={arcProps}
              fill="none"
            />
            <Circle cx={300} cy={130} r={42} fill={c.canvas} />
            <Circle cx={300} cy={130} r={24} fill={c.tint} />
          </Svg>
        </Animated.View>
        <Animated.View style={titleStyle}>
          <T role="keyWord" style={{ marginTop: 12, color: c.ink }}>廿四时</T>
        </Animated.View>
        <Animated.View
          style={[
            styles.accentLine,
            { backgroundColor: withAlpha(c.tint, isDark ? 0.72 : 0.64) },
            lineStyle,
          ]}
        />
        {firstLaunch ? (
          <View style={styles.locationChoice}>
            <T role="note" color={c.ink2} style={{ textAlign: 'center' }}>
              仅在使用期间获取位置，坐标取整到约 1 公里后查询附近天气。
            </T>
            <PrimaryButton icon="pin" label={locating ? '正在获取位置…' : '使用当前位置'} disabled={locating} onPress={onLocate} />
            <TextButton label="手动选择城市" onPress={onChooseCity} />
          </View>
        ) : null}
      </ScrollView>
      {!firstLaunch ? <Animated.View style={[styles.slogan, { paddingBottom: Math.max(insets.bottom, 18) + 10 }, sloganStyle]}>
        <T role="note" color={c.ink2}>天气预报，不必热闹。</T>
      </Animated.View> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { zIndex: 20 },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: layout.pageMarginHero,
  },
  locationChoice: {
    width: '100%',
    maxWidth: COMPONENT_MAX_WIDTH,
    marginTop: layout.heroToPanelTight,
    gap: layout.panelGap,
  },
  markStage: {
    width: 160,
    height: 116,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outerGlow: {
    position: 'absolute',
    top: -7,
    left: 34,
    width: 92,
    height: 92,
    borderRadius: radius.circle,
  },
  accentLine: {
    width: 42,
    height: 2,
    borderRadius: radius.progress,
    marginTop: 14,
  },
  slogan: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
  },
});
