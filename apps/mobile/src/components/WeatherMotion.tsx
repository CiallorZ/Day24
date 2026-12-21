/** A small, composited weather scene above the cards. Only the scene transforms animate. */
import { memo, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, AppState, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { weatherParticles } from '@day24/core';
import type { WeatherCode } from '@day24/contract';
import { motion } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { deviceTier } from '@/lib/deviceTier';

const SCENE_WIDTH = 393;
const SCENE_HEIGHT = 240;
const TILE_HEIGHT = 120;

const profiles = {
  clear: { sky: 'sun', precipitation: 'none', duration: motion.duration.weatherSun, glow: 1 },
  clearNight: { sky: 'moon', precipitation: 'none', duration: motion.duration.weatherNight, glow: 0.2 },
  partlyCloudy: { sky: 'sunCloud', precipitation: 'none', duration: motion.duration.weatherCloud, glow: 0.88 },
  cloudy: { sky: 'cloud', precipitation: 'none', duration: motion.duration.weatherCloud, glow: 0.32 },
  overcast: { sky: 'cloud', precipitation: 'none', duration: motion.duration.weatherCloud, glow: 0.16 },
  fog: { sky: 'fog', precipitation: 'none', duration: motion.duration.weatherFog, glow: 0.24 },
  drizzle: { sky: 'cloud', precipitation: 'drizzle', duration: motion.duration.weatherDrizzle, glow: 0.24 },
  rain: { sky: 'cloud', precipitation: 'rain', duration: motion.duration.weatherRain, glow: 0.19 },
  thunder: { sky: 'storm', precipitation: 'rain', duration: motion.duration.weatherRain, glow: 0.13 },
  snow: { sky: 'cloud', precipitation: 'snow', duration: motion.duration.weatherSnow, glow: 0.34 },
  sleet: { sky: 'cloud', precipitation: 'sleet', duration: motion.duration.weatherDrizzle, glow: 0.23 },
  windy: { sky: 'wind', precipitation: 'none', duration: motion.duration.weatherWind, glow: 0.50 },
  unknown: { sky: 'none', precipitation: 'none', duration: motion.duration.weatherCloud, glow: 0.7 },
} as const satisfies Record<WeatherCode, { sky: string; precipitation: string; duration: number; glow: number }>;

export const weatherGlow = (condition: WeatherCode) => profiles[condition].glow;

export const WeatherMotion = memo(function WeatherMotion({ condition, width, active }: { condition: WeatherCode; width: number; active: boolean }) {
  const { c, isDark } = useTheme();
  const profile = profiles[condition];
  const initiallyReduced = useReducedMotion();
  const [reduced, setReduced] = useState(initiallyReduced);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const phase = useSharedValue(0);
  const cloudPhase = useSharedValue(0);
  const low = deviceTier() === 'low';
  const animate = active && foreground && !reduced && condition !== 'unknown';

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    const accessibility = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { subscription.remove(); accessibility.remove(); };
  }, []);

  useEffect(() => {
    phase.value = 0;
    cloudPhase.value = 0;
    if (animate) {
      phase.value = withRepeat(withTiming(1, { duration: profile.duration, easing: Easing.linear }), -1, false);
      if (profile.precipitation !== 'none') {
        cloudPhase.value = withRepeat(withTiming(1, { duration: motion.duration.weatherCloud, easing: Easing.linear }), -1, false);
      }
    }
    return () => { cancelAnimation(phase); cancelAnimation(cloudPhase); };
  }, [animate, phase, cloudPhase, profile.duration, profile.precipitation]);

  const particles = useMemo(() => weatherParticles(low ? 12 : 24, 2026), [low]);
  const stars = useMemo(() => weatherParticles(low ? 6 : 12, 24), [low]);
  const skyStyle = useAnimatedStyle(() => {
    const p = profile.precipitation === 'none' ? phase.value : cloudPhase.value;
    const wave = Math.sin(p * Math.PI * 2);
    return {
      opacity: profile.sky === 'moon' ? 0.85 + 0.15 * Math.cos(p * Math.PI * 2) : 1,
      transform: [{ translateX: profile.sky === 'cloud' || profile.sky === 'sunCloud' || profile.sky === 'storm' || profile.sky === 'fog' || profile.sky === 'wind' ? wave * 12 : 0 }],
    };
  });
  const sunStyle = useAnimatedStyle(() => ({ opacity: 0.87 + 0.13 * Math.cos(phase.value * Math.PI * 2), transform: [{ scale: 1 + 0.055 * Math.sin(phase.value * Math.PI * 2) }] }));
  const fallStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (phase.value - 1) * TILE_HEIGHT }, { translateX: profile.precipitation === 'snow' || profile.precipitation === 'sleet' ? Math.sin(phase.value * Math.PI * 2) * 9 : 0 }],
  }));
  const stormStyle = useAnimatedStyle(() => ({ opacity: 0.28 + 0.22 * (1 + Math.cos(cloudPhase.value * Math.PI * 2)) / 2 }));
  const wet = profile.precipitation !== 'none';
  const cloudColor = isDark ? c.ink3 : wet || condition === 'overcast' ? c.ridge : c.cream;
  const shadeColor = isDark ? c.ink2 : c.ridge;
  const cloud = profile.sky === 'sunCloud' || profile.sky === 'cloud' || profile.sky === 'storm';
  const sun = profile.sky === 'sun' || profile.sky === 'sunCloud';
  const cloudOffsetY = profile.sky === 'sunCloud' ? 34 : 0;

  if (profile.sky === 'none') return null;

  return (
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.scene, { width }]}>
      {sun ? (
        <Animated.View style={[{ position: 'absolute', left: width * 0.8 - 25, top: 55, width: 50, height: 50 }, sunStyle]}>
          <Svg width={50} height={50}>
            <Defs><RadialGradient id="sunDisc"><Stop offset="0.52" stopColor={isDark ? c.glow : c.cream} stopOpacity={isDark ? 0.65 : 1} /><Stop offset="0.8" stopColor={c.glow} stopOpacity={isDark ? 0.16 : 0.24} /><Stop offset="1" stopColor={c.glow} stopOpacity={0} /></RadialGradient></Defs>
            <Circle cx={25} cy={25} r={25} fill="url(#sunDisc)" />
          </Svg>
        </Animated.View>
      ) : null}

      <Animated.View style={[StyleSheet.absoluteFill, skyStyle]}>
        <Svg width={width} height={SCENE_HEIGHT} viewBox={`0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}`} preserveAspectRatio="none">
          <Defs>
            <RadialGradient id="cloudLight"><Stop offset="0" stopColor={cloudColor} stopOpacity={isDark ? 0.70 : 0.82} /><Stop offset="0.55" stopColor={cloudColor} stopOpacity={isDark ? 0.42 : 0.65} /><Stop offset="1" stopColor={cloudColor} stopOpacity={0} /></RadialGradient>
            <RadialGradient id="cloudShade"><Stop offset="0" stopColor={shadeColor} stopOpacity={isDark ? 0.22 : 0.36} /><Stop offset="0.55" stopColor={shadeColor} stopOpacity={0.18} /><Stop offset="1" stopColor={shadeColor} stopOpacity={0} /></RadialGradient>
            <LinearGradient id="cloudFront" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={cloudColor} stopOpacity={isDark ? 0.55 : 0.74} /><Stop offset="0.65" stopColor={cloudColor} stopOpacity={isDark ? 0.36 : 0.46} /><Stop offset="1" stopColor={cloudColor} stopOpacity={0} /></LinearGradient>
          </Defs>
          {cloud ? (
            <G y={cloudOffsetY} opacity={profile.sky === 'sunCloud' ? 0.83 : 1}>
              <Ellipse cx={330} cy={117} rx={103} ry={36} fill="url(#cloudShade)" />
              <Ellipse cx={283} cy={94} rx={60} ry={32} fill="url(#cloudLight)" />
              <Ellipse cx={330} cy={78} rx={49} ry={38} fill="url(#cloudLight)" />
              <Ellipse cx={376} cy={106} rx={62} ry={30} fill="url(#cloudLight)" />
              <Path d="M219 124 C220 104 243 91 264 98 C266 73 288 58 310 65 C330 43 367 55 373 84 C400 79 421 97 424 122 Q329 149 219 124Z" fill="url(#cloudFront)" />
              {condition === 'overcast' || profile.sky === 'storm' ? <Ellipse cx={263} cy={52} rx={98} ry={30} fill="url(#cloudShade)" /> : null}
            </G>
          ) : null}
          {profile.sky === 'moon' ? (
            <G>
              <Ellipse cx={314} cy={80} rx={64} ry={59} fill="url(#cloudShade)" />
              <Path d="M330 51 A32 32 0 1 0 347 101 A36 36 0 0 1 330 51Z" fill={isDark ? c.ink2 : c.markerRing} stroke={shadeColor} strokeWidth={0.7} opacity={0.88} />
              {stars.map((star, i) => <Circle key={i} cx={196 + star.x * 184} cy={18 + star.y * 157} r={star.size * 2} fill={isDark ? c.ink : c.ink2} opacity={star.size * 0.6} />)}
            </G>
          ) : null}
          {profile.sky === 'fog' ? (
            <G>
              {[0, 1, 2, 3].map((i) => <Ellipse key={i} cx={i % 2 ? 234 : 314} cy={50 + i * 46} rx={175} ry={27} fill={i % 2 ? 'url(#cloudShade)' : 'url(#cloudLight)'} opacity={0.72} />)}
            </G>
          ) : null}
          {profile.sky === 'wind' ? (
            <G fill="none" stroke={shadeColor} strokeWidth={1.3} strokeLinecap="round" opacity={0.7}>
              <Path d="M192 61 Q255 44 328 57 Q380 71 373 44 Q368 28 354 43" />
              <Path d="M164 104 Q246 82 338 94 Q385 100 374 122 Q368 132 354 123" />
              <Path d="M216 145 Q260 131 310 143 Q355 159 384 143" />
            </G>
          ) : null}
        </Svg>
      </Animated.View>

      {profile.precipitation !== 'none' ? (
        <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width, height: SCENE_HEIGHT + TILE_HEIGHT }, fallStyle]}>
          <Svg width={width} height={SCENE_HEIGHT + TILE_HEIGHT} viewBox={`0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT + TILE_HEIGHT}`} preserveAspectRatio="none">
            {[0, 1, 2].map((tile) => (
              <G key={tile} y={tile * TILE_HEIGHT}>
                {particles.map((p, i) => {
                  const x = 196 + p.x * 197;
                  const y = p.y * TILE_HEIGHT;
                  const snow = profile.precipitation === 'snow' || (profile.precipitation === 'sleet' && i % 2 === 0);
                  const length = (profile.precipitation === 'drizzle' ? 7 : 19) * p.size;
                  const opacity = (isDark ? 0.40 : 0.42) * p.size * (0.46 + p.x * 0.54);
                  return snow ? <Circle key={i} cx={x} cy={y} r={2.6 * p.size} fill={isDark ? c.ink : c.ink2} opacity={opacity * 1.5} /> : <Path key={i} d={`M${x} ${y}l${-length * 0.30} ${length}`} stroke={c.ink2} strokeWidth={1.2} strokeLinecap="round" opacity={opacity} />;
                })}
              </G>
            ))}
          </Svg>
        </Animated.View>
      ) : null}

      {profile.sky === 'storm' ? <Animated.View style={[StyleSheet.absoluteFill, stormStyle]}><Svg width={width} height={SCENE_HEIGHT} viewBox={`0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}`}><Path d="M326 103 L310 135 H326 L315 165 L347 126 H330 L345 103Z" fill={c.tint} /></Svg></Animated.View> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  scene: { position: 'absolute', top: 95, left: 0, height: SCENE_HEIGHT, overflow: 'hidden' },
});
