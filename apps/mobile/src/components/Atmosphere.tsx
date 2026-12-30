/**
 * 氛围层：每屏必画，一次性绘制、滚动零重绘（docs/06 §2.2 的「预模糊」思路）。
 * quiet   列表/图表屏（默认）
 * scenic  首屏/详情：冷雾 + 右上暖光 + 山脊剪影
 * warm    日出日落：dusk 顶色 + 更大的暖光，位置更低
 */
import { memo } from 'react';
import Animated, { useAnimatedStyle, withTiming, Easing } from 'react-native-reanimated';
import { useMotionPreference } from '@/lib/useMotionPreference';
import { motion } from '@/design/tokens';
import { Platform, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useAtmosphere, useTheme } from '@/design/theme';
import { withAlpha } from '@/lib/color';
import type { WeatherCode } from '@day24/contract';
import { weatherGlow } from '@/lib/weatherMotion';

export type AtmosphereVariant = 'quiet' | 'scenic' | 'warm';

export const Atmosphere = memo(function Atmosphere({ variant = 'quiet', condition, isNight, transparent = false, style }: {
  variant?: AtmosphereVariant;
  condition?: WeatherCode;
  isNight?: boolean;
  transparent?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { c, isDark } = useTheme();
  const a = useAtmosphere();
  const { width } = useWindowDimensions();

  // Android SVG caches an ARGB bitmap at its measured size. The soft
  // atmosphere can use half the dimensions while retaining its full layout.
  const rasterScale = Platform.OS === 'android' ? 3 : 1;
  const topHeight = variant === 'quiet' ? 330 : 580;
  const weatherAlpha = condition ? weatherGlow(condition, isNight) : 1;
  const scenicWeather = variant === 'scenic' && condition !== undefined && condition !== 'unknown';
  const coolSky = scenicWeather && weatherAlpha < 0.6;
  const bleed = scenicWeather ? Math.min(300, width / 2) : 0;
  const skyWidth = width + 2 * bleed;
  const reduced = useMotionPreference();
  const center = condition === 'cloudy' || condition === 'overcast' || condition === 'windy'
    || condition === 'snow' || condition === 'heavySnow' || condition === 'sleet';
  const offset = scenicWeather ? width * (center ? -0.3 : isNight && (condition === 'clearNight' || condition === 'clear' || condition === 'partlyCloudy') ? -0.58 : -0.08) : 0;
  const skyStyle = useAnimatedStyle(() => {
    const config = { duration: motion.duration.weatherTransition, easing: Easing.linear };
    return {
      transform: [{ translateX: reduced ? offset : withTiming(offset, config) }],
      opacity: reduced ? weatherAlpha : withTiming(weatherAlpha, config),
    };
  });
  const glow =
    variant === 'quiet'
      ? { x: width * 0.92, y: 85, r: 250, alpha: a.glowSoft }
      : variant === 'scenic'
        ? { x: width * 0.8, y: 175, r: 300, alpha: a.glow1 }
        : { x: width * 0.74, y: 300, r: 380, alpha: a.glow1 };

  const topColors: [string, string, string] =
    variant === 'quiet'
      ? [withAlpha(c.mist, a.mist), withAlpha(c.mist, 0), withAlpha(c.mist, 0)]
      : variant === 'scenic'
        ? [c.mist, coolSky ? c.canvas : c.mistMid, c.canvas]
        : [c.dusk, c.mistMid, c.canvas];

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, !transparent && { backgroundColor: c.canvas }, style]}>
      <LinearGradient
        colors={topColors}
        locations={variant === 'quiet' ? [0, 1, 1] : [0, 0.56, 0.82]}
        style={{ height: topHeight }}
      />

      <Animated.View style={[StyleSheet.absoluteFill, skyStyle]}>
      <Svg width={skyWidth / rasterScale} height={topHeight / rasterScale} viewBox={`${-bleed} 0 ${skyWidth} ${topHeight}`} style={{ position: 'absolute', top: 0, left: -bleed, transformOrigin: 'top left', transform: [{ scale: rasterScale }] }}>
        <Defs>
          <RadialGradient id="glow" cx={glow.x} cy={glow.y} r={glow.r} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={c.glow} stopOpacity={glow.alpha} />
            <Stop offset="0.33" stopColor={c.glow} stopOpacity={glow.alpha * (variant === 'quiet' ? 0.4 : 0.29)} />
            <Stop offset="1" stopColor={c.glow} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="disc" cx={glow.x} cy={glow.y} r={19} gradientUnits="userSpaceOnUse">
            <Stop offset="0.65" stopColor={isDark ? c.glow : c.cream} stopOpacity={isDark ? 0.22 : 1} />
            <Stop offset="1" stopColor={isDark ? c.glow : c.cream} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={-bleed} y={0} width={skyWidth} height={topHeight} fill="url(#glow)" />
        {variant !== 'quiet' && !scenicWeather ? <Circle cx={glow.x} cy={glow.y} r={19} fill="url(#disc)" /> : null}
      </Svg>
      </Animated.View>
      {variant === 'scenic' && !scenicWeather ? (
        <Svg width={width / rasterScale} height={200 / rasterScale} viewBox="0 0 393 200" preserveAspectRatio="none" style={{ position: 'absolute', top: 250, left: 0, transformOrigin: 'top left', transform: [{ scale: rasterScale }] }}>
          <Defs>
            <SvgGradient id="ridgefade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={c.ridge} stopOpacity={0.55 * a.ridge} />
              <Stop offset="1" stopColor={c.ridge} stopOpacity={0} />
            </SvgGradient>
          </Defs>
          <Path d="M0 118c46-26 74-40 110-34s66 30 104 28 58-26 92-30 62 12 87 22v96H0z" fill="url(#ridgefade)" />
          <Path d="M0 152c52-16 82-22 118-12s74 26 112 20 64-24 98-24 50 10 65 16v48H0z" fill="url(#ridgefade)" opacity={0.7} />
        </Svg>
      ) : null}
    </View>
  );
});
