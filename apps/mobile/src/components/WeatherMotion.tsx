/** A small, composited weather scene above the cards. Only the scene transforms animate. */
import { useMotionPreference } from '@/lib/useMotionPreference';
import { memo, useEffect, useMemo, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { weatherParticles } from '@day24/core';
import type { WeatherCode } from '@day24/contract';
import { useIsFocused } from 'expo-router';
import { motion } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { sunlightPose, cloudFrontPose, precipitationPose, starOpacity, weatherParticleDensity } from '@/lib/weatherMotion';

// Reserve the complete right-hand scene, including cloud and wind overscan.
const SCENE_X = 150;
const SCENE_WIDTH = 290;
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
  haze: { sky: 'haze', precipitation: 'none', duration: motion.duration.weatherFog, glow: 0.16 },
  dust: { sky: 'dust', precipitation: 'none', duration: motion.duration.weatherWind, glow: 0.25 },
  heavyRain: { sky: 'storm', precipitation: 'rain', duration: Math.round(motion.duration.weatherRain * 0.72), glow: 0.13 },
  heavySnow: { sky: 'cloud', precipitation: 'snow', duration: Math.round(motion.duration.weatherSnow * 0.82), glow: 0.24 },
  unknown: { sky: 'none', precipitation: 'none', duration: motion.duration.weatherCloud, glow: 0.7 },
} as const satisfies Record<WeatherCode, { sky: string; precipitation: string; duration: number; glow: number }>;

export const weatherGlow = (condition: WeatherCode) => profiles[condition].glow;

export const WeatherMotion = memo(function WeatherMotion({ condition, width, active }: { condition: WeatherCode; width: number; active: boolean }) {
  const { c, isDark } = useTheme();
  const focused = useIsFocused();
  const scale = width / SCENE_WIDTH;
  const height = SCENE_HEIGHT * scale;
  const profile = profiles[condition];
  const reduced = useMotionPreference();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const phase = useSharedValue(0);
  const cloudPhase = useSharedValue(0);
  const [settled, setSettled] = useState(false);
  const animate = focused && active && settled && foreground && !reduced && condition !== 'unknown';

  useEffect(() => {
    if (!focused || !active || !foreground || reduced) {
      setSettled(false);
      return;
    }
    const timer = setTimeout(() => setSettled(true), motion.duration.base);
    return () => clearTimeout(timer);
  }, [focused, active, foreground, reduced]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => subscription.remove();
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

  const density = weatherParticleDensity(condition);
  const particles = useMemo(() => weatherParticles(density, 2026), [density]);
  const farParticles = useMemo(() => particles.filter((_, index) => index % 3 !== 0), [particles]);
  const nearParticles = useMemo(() => particles.filter((_, index) => index % 3 === 0), [particles]);
  const dustParticles = useMemo(() => weatherParticles(16, 731), []);
  const stars = useMemo(() => weatherParticles(20, 24), []);
  const skyStyle = useAnimatedStyle(() => {
    const p = profile.precipitation === 'none' ? phase.value : cloudPhase.value;
    const wave = Math.sin(p * Math.PI * 2);
    return {
      opacity: profile.sky === 'moon' ? 0.94 + 0.06 * Math.cos(p * Math.PI * 2) : 1,
      transform: [{ translateX: scale * (profile.sky === 'fog' || profile.sky === 'haze' ? wave * 24 : profile.sky === 'wind' || profile.sky === 'dust' ? wave * 20 : profile.sky === 'cloud' || profile.sky === 'sunCloud' || profile.sky === 'storm' ? wave * 12 : 0) }],
    };
  });
  const sunStyle = useAnimatedStyle(() => {
    const pose = sunlightPose(phase.value);
    return { opacity: pose.opacity, transform: [{ scale: pose.scale }, { rotate: pose.turn + 'deg' }] };
  });
  const cloudFrontStyle = useAnimatedStyle(() => {
    const p = profile.precipitation === 'none' ? phase.value : cloudPhase.value;
    const pose = cloudFrontPose(p);
    return { transform: [{ translateX: pose.x * scale }, { translateY: pose.y * scale }] };
  });
  const fallStyle = useAnimatedStyle(() => {
    const pose = precipitationPose(phase.value, profile.precipitation);
    return {
      transform: [
        { translateY: pose.y * scale },
        { translateX: pose.x * scale },
        { rotate: `${pose.rotation}deg` },
      ],
    };
  });
  const nearFallStyle = useAnimatedStyle(() => {
    const pose = precipitationPose(phase.value, profile.precipitation, true);
    return {
      transform: [
        { translateY: pose.y * scale },
        { translateX: pose.x * scale },
        { rotate: `${pose.rotation}deg` },
      ],
    };
  });
  const starStyle = useAnimatedStyle(() => ({ opacity: starOpacity(phase.value) }));
  const alternateStarStyle = useAnimatedStyle(() => ({ opacity: starOpacity(phase.value, true) }));
  const stormStyle = useAnimatedStyle(() => {
    // One restrained, local glow per cloud cycle, with no full-screen flash.
    const pulse = Math.max(0, 1 - Math.abs(cloudPhase.value - 0.62) / 0.09);
    return { opacity: animate ? 0.52 * pulse * pulse : 0 };
  });
  const wet = profile.precipitation !== 'none';
  const cloudColor = isDark ? c.ink3 : wet || condition === 'overcast' ? c.ridge : c.cream;
  const shadeColor = isDark ? c.ink2 : c.ridge;
  const cloud = profile.sky === 'sunCloud' || profile.sky === 'cloud' || profile.sky === 'storm';
  const sun = profile.sky === 'sun' || profile.sky === 'sunCloud';
  const sunSize = (cloud ? 162 : 218) * scale;
  const cloudOffsetY = profile.sky === 'sunCloud' ? 43 : wet ? 0 : 24;
  const precipitationLayer = (near: boolean) => {
    const layerParticles = near ? nearParticles : farParticles;
    return (
      <Svg width={width} height={(SCENE_HEIGHT + TILE_HEIGHT) * scale} viewBox={`${SCENE_X} 0 ${SCENE_WIDTH} ${SCENE_HEIGHT + TILE_HEIGHT}`}>
        {[0, 1, 2].map((tile) => (
          <G key={tile} y={tile * TILE_HEIGHT}>
            {layerParticles.map((p, i) => {
              const x = 196 + p.x * 197;
              const y = p.y * TILE_HEIGHT;
              const snow = profile.precipitation === 'snow' || (profile.precipitation === 'sleet' && i % 2 === 0);
              const length = (profile.precipitation === 'drizzle' ? 7 : condition === 'thunder' || condition === 'heavyRain' ? 24 : 17) * p.size * (near ? 1.12 : 1);
              const opacity = (isDark ? 0.60 : 0.56) * p.size * (0.35 + p.x * 0.65) * (near ? 1.12 : 1);
              return snow ? <Circle key={i} cx={x} cy={y} r={((condition === 'heavySnow' ? 1.6 : 1) + 2.2 * p.size * p.size) * (near ? 1.08 : 1)} fill={isDark ? c.ink : c.ink2} opacity={opacity * 1.5} /> : <Path key={i} d={`M${x} ${y}l${-length * (condition === 'thunder' || condition === 'heavyRain' ? 0.48 : 0.24)} ${length}`} stroke={c.ink2} strokeWidth={(1.2 + p.size * 0.9) * (near ? 1.08 : 1)} strokeLinecap="round" opacity={opacity} />;
            })}
          </G>
        ))}
      </Svg>
    );
  };

  if (profile.sky === 'none') return null;

  return (
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.scene, { width, height }]}>
      {sun ? (
        <Animated.View style={[{ position: 'absolute', left: (cloud ? 105 : 146) * scale - sunSize / 2,
          top: (cloud ? 83 : 119) * scale - sunSize / 2, width: sunSize, height: sunSize }, sunStyle]}>
          <Svg width={sunSize} height={sunSize} viewBox="0 0 220 220">
            <Defs>
              <RadialGradient id="halo">
                <Stop offset="0.38" stopColor={c.glow} stopOpacity={0.78} />
                <Stop offset="0.62" stopColor={c.glow} stopOpacity={0.26} />
                <Stop offset="1" stopColor={c.glow} stopOpacity={0} />
              </RadialGradient>
              <RadialGradient id="sunDisc">
                <Stop offset="0" stopColor={c.cream} />
                <Stop offset="0.78" stopColor={c.glow} />
                <Stop offset="1" stopColor={c.glow} stopOpacity={0.84} />
              </RadialGradient>
            </Defs>
            <Circle cx={110} cy={110} r={110} fill="url(#halo)" />
            {[0,1,2,3,4,5,6,7].map(i => <G key={i} rotation={i * 45} origin="110,110" strokeLinecap="round">
              <Path d="M110 46 L110 24" stroke={c.glow} strokeWidth={5} />
              <Path d="M135 50 L139 40" stroke={c.cream} strokeWidth={2} opacity={0.9} />
            </G>)}
            <Circle cx={110} cy={110} r={51} fill="url(#sunDisc)" stroke={c.cream} strokeWidth={1.8} />
          </Svg>
        </Animated.View>
      ) : null}

      <Animated.View style={[StyleSheet.absoluteFill, skyStyle]}>
        <Svg width={width} height={height} viewBox={`${SCENE_X} 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}`}>
          <Defs>
            <RadialGradient id="cloudLight"><Stop offset="0" stopColor={cloudColor} stopOpacity={isDark ? 0.70 : 0.82} /><Stop offset="0.55" stopColor={cloudColor} stopOpacity={isDark ? 0.42 : 0.65} /><Stop offset="1" stopColor={cloudColor} stopOpacity={0} /></RadialGradient>
            <RadialGradient id="cloudShade"><Stop offset="0" stopColor={shadeColor} stopOpacity={isDark ? 0.22 : 0.36} /><Stop offset="0.55" stopColor={shadeColor} stopOpacity={0.18} /><Stop offset="1" stopColor={shadeColor} stopOpacity={0} /></RadialGradient>
          </Defs>
          {cloud ? (
            <G x={-22} y={cloudOffsetY} opacity={profile.sky === 'sunCloud' ? 0.83 : 1}>
              <Ellipse cx={330} cy={117} rx={103} ry={36} fill="url(#cloudShade)" />
              <Ellipse cx={283} cy={94} rx={60} ry={32} fill="url(#cloudLight)" />
              <Ellipse cx={330} cy={78} rx={49} ry={38} fill="url(#cloudLight)" />
              <Ellipse cx={376} cy={106} rx={62} ry={30} fill="url(#cloudLight)" />
              {condition === 'overcast' || profile.sky === 'storm' ? <><Ellipse cx={285} cy={53} rx={89} ry={32} fill="url(#cloudShade)" /><Ellipse cx={355} cy={42} rx={86} ry={35} fill="url(#cloudShade)" /><Ellipse cx={266} cy={94} rx={76} ry={30} fill="url(#cloudShade)" /></> : null}
            </G>
          ) : null}
          {profile.sky === 'moon' ? (
            <G transform="translate(-106 -3) scale(1.28)">
              <Ellipse cx={314} cy={80} rx={64} ry={59} fill="url(#cloudShade)" />
              <Path d="M330 51 A32 32 0 1 0 347 101 A36 36 0 0 1 330 51Z" fill={isDark ? c.ink2 : c.markerRing} stroke={shadeColor} strokeWidth={0.7} opacity={0.88} />
            </G>
          ) : null}
          {profile.sky === 'fog' ? (
            <G>
              {[0, 1, 2, 3].map((i) => <Ellipse key={i} cx={i % 2 ? 234 : 314} cy={50 + i * 46} rx={175 + i * 12} ry={20 + i * 5} fill={i % 2 ? 'url(#cloudShade)' : 'url(#cloudLight)'} opacity={0.72 - i * 0.10} />)}
            </G>
          ) : null}
          {profile.sky === 'haze' ? (
            <G>
              {[0, 1, 2, 3, 4].map((i) => <Ellipse key={i} cx={i % 2 ? 250 : 326} cy={40 + i * 35} rx={155 + i * 14} ry={9 + i * 2} fill={i % 2 ? 'url(#cloudShade)' : 'url(#cloudLight)'} opacity={0.48 - i * 0.045} />)}
              <G fill="none" stroke={c.glow} strokeWidth={1.1} strokeLinecap="round" opacity={0.24}>
                <Path d="M176 76 H350 M232 111 H416 M164 147 H330" />
              </G>
            </G>
          ) : null}
          {profile.sky === 'wind' ? (
            <G fill="none" stroke={shadeColor} strokeWidth={2.8} strokeLinecap="round" opacity={0.84}>
              <Path d="M192 61 Q255 44 328 57 Q380 71 373 44 Q368 28 354 43" />
              <Path d="M164 104 Q246 82 338 94 Q385 100 374 122 Q368 132 354 123" />
              <Path d="M216 145 Q260 131 310 143 Q355 159 384 143" />
            </G>
          ) : null}
          {profile.sky === 'dust' ? (
            <G>
              <G fill="none" stroke={c.glow} strokeWidth={1.4} strokeLinecap="round" opacity={0.48}>
                <Path d="M172 61 Q250 44 334 57 Q390 69 382 43" />
                <Path d="M154 104 Q244 82 344 94 Q394 101 384 124" />
                <Path d="M202 145 Q260 131 318 143 Q362 155 398 140" />
              </G>
              {dustParticles.map((particle, i) => <Circle key={i} cx={184 + particle.x * 210} cy={35 + particle.y * 140} r={0.8 + particle.size * 1.4} fill={i % 3 === 0 ? c.glow : shadeColor} opacity={0.24 + particle.size * 0.34} />)}
            </G>
          ) : null}
        </Svg>
      </Animated.View>

      {cloud ? (
        <Animated.View style={[StyleSheet.absoluteFill, cloudFrontStyle]}>
          <Svg width={width} height={height} viewBox={`${SCENE_X} 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}`}>
            <Defs>
              <LinearGradient id="cloudFront" x1="0" y1="0" x2="0" y2="100%">
                <Stop offset="0" stopColor={cloudColor} stopOpacity={isDark ? 0.92 : 0.98} />
                <Stop offset="0.65" stopColor={cloudColor} stopOpacity={isDark ? 0.63 : 0.74} />
                <Stop offset="1" stopColor={cloudColor} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <G x={-22} y={cloudOffsetY} opacity={profile.sky === 'sunCloud' ? 0.83 : 1}>
              <Path d="M219 124 C220 104 243 91 264 98 C266 73 288 58 310 65 C330 43 367 55 373 84 C400 79 421 97 424 122 Q329 149 219 124Z" fill="url(#cloudFront)" />
              <Path d="M219 124 C220 104 243 91 264 98 C266 73 288 58 310 65 C330 43 367 55 373 84 C400 79 421 97 424 122"
                fill="none" stroke={isDark ? c.ink2 : c.cream} strokeWidth={2} opacity={0.7} />
              <Path d="M185 155 C190 143 204 138 221 141 C231 116 269 110 283 135 C307 131 318 145 319 156 Q248 168 185 155Z"
                fill="url(#cloudFront)" opacity={0.92} />
            </G>
          </Svg>
        </Animated.View>
      ) : null}

      {profile.sky === 'moon' ? [false, true].map((alternate) => (
        <Animated.View key={String(alternate)} style={[StyleSheet.absoluteFill, alternate ? alternateStarStyle : starStyle]}>
          <Svg width={width} height={height} viewBox={`${SCENE_X} 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}`}>
            {stars.filter((_, index) => index % 2 === (alternate ? 1 : 0)).map((star, i) => (
              <Circle key={i} cx={196 + star.x * 184} cy={18 + star.y * 157} r={star.size * 2.8} fill={isDark ? c.ink : c.ink2} opacity={star.size * 0.6} />
            ))}
          </Svg>
        </Animated.View>
      )) : null}

      {profile.precipitation !== 'none' ? (
        <>
          {[false, true].map((near) => (
            <Animated.View
              key={String(near)}
              style={[
                { position: 'absolute', left: 0, top: 0, width, height: (SCENE_HEIGHT + TILE_HEIGHT) * scale },
                near ? nearFallStyle : fallStyle,
              ]}
            >
              {precipitationLayer(near)}
            </Animated.View>
          ))}
        </>
      ) : null}

      {condition === 'thunder' && !reduced ? <Animated.View style={[StyleSheet.absoluteFill, stormStyle]}><Svg width={width} height={height} viewBox={`${SCENE_X} 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}`}><Defs><RadialGradient id="stormGlow"><Stop offset="0" stopColor={c.glow} stopOpacity={0.44} /><Stop offset="1" stopColor={c.glow} stopOpacity={0} /></RadialGradient></Defs><Ellipse cx={326} cy={111} rx={54} ry={40} fill="url(#stormGlow)" /><Path d="M330 88 L313 116 L327 124 L307 154 M313 116 L294 138 M327 124 L346 137" fill="none" stroke={c.glow} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" /></Svg></Animated.View> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  scene: { overflow: 'hidden', flexShrink: 0, alignSelf: 'center' },
});
