import { memo, useEffect, useImperativeHandle, useMemo, useState, type Ref } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';
import Svg, { Path } from 'react-native-svg';
import { useIsFocused } from 'expo-router';
import { WeatherText, type WeatherCode } from '@day24/contract';
import { motion } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { useMotionPreference } from '@/lib/useMotionPreference';
import {
  cloudFrontPose, cycleStart, skyDrift, FALL_MARGIN, lightningOpacity, precipitationPaths, precipitationPose, rainSlope,
  SCENE_HEIGHT, SCENE_WIDTH, sunlightPose, TILE_HEIGHT, weatherScene, type WeatherScene,
} from '@/lib/weatherMotion';
import { LightBreak, SkyLight, WeatherAir } from './WeatherLandscape';

export { weatherGlow } from '@/lib/weatherMotion';

type Props = {
  condition: WeatherCode;
  width: number;
  active: boolean;
  visibilityRef?: Ref<(visible: boolean) => void>;
  isNight?: boolean;
};

// 只在画面稳定后启动待机循环。切出时连同等待中的定时器一起取消。
function useCycle(active: boolean, duration: number) {
  const phase = useSharedValue(0);
  useEffect(() => {
    if (!active) return;
    // 在动画线程读取暂停位置，避免回到首屏时逐层同步等待。
    const timer = setTimeout(() => scheduleOnUI(() => {
      'worklet';
      // 重新可见时从暂停点继续一个完整周期，不让雾层和雨丝跳回原位。
      const start = cycleStart(phase.value);
      phase.value = start;
      phase.value = withRepeat(withTiming(start + 1, { duration, easing: Easing.linear }), -1, false);
    }), motion.duration.instant);
    return () => {
      clearTimeout(timer);
      cancelAnimation(phase);
    };
  }, [active, duration, phase]);
  return phase;
}

type FallProps = {
  scene: WeatherScene;
  near: boolean;
  scale: number;
  phase: SharedValue<number>;
  pulse: SharedValue<number>;
};

const Fall = memo(function Fall({ scene, near, scale, phase, pulse }: FallProps) {
  const { c, isDark } = useTheme();
  const { condition, precipitation } = scene;
  const { rain, snow } = useMemo(() => precipitationPaths(condition, near), [condition, near]);

  const slope = rainSlope(condition);
  const style = useAnimatedStyle(() => {
    const pose = precipitationPose(cycleStart(phase.value), precipitation, near, slope);
    return {
      opacity: (near ? 0.69 : 0.44) + pulse.value * 0.16,
      transform: [
        { translateX: (pose.x - pulse.value * (near ? 9 : 4)) * scale },
        { translateY: pose.y * scale },
      ],
    };
  });
  const height = 2 * TILE_HEIGHT + 2 * FALL_MARGIN;
  return (
    <Animated.View style={[{ position: 'absolute', top: -FALL_MARGIN * scale }, style]}>
      <Svg width={SCENE_WIDTH * scale} height={height * scale} viewBox={`0 -${FALL_MARGIN} ${SCENE_WIDTH} ${height}`}>
        {rain ? <Path d={rain} fill="none" stroke={isDark ? c.ink : c.ink2} strokeLinecap="round" strokeWidth={near ? 1.5 : 1} /> : null}
        {snow ? <Path d={snow} fill={isDark ? c.markerRing : c.ridge} stroke={isDark ? c.ink2 : c.ink3} strokeOpacity={0.34} strokeWidth={near ? 1 : 0.7} /> : null}
      </Svg>
    </Animated.View>
  );
});

export const WeatherMotion = memo(function WeatherMotion({ condition, width, active, isNight, visibilityRef }: Props) {
  // 滚动越过首屏时只暂停场景，避免重建整页卡片及图表。
  const [inViewport, setInViewport] = useState(true);
  useImperativeHandle(visibilityRef, () => setInViewport, []);
  const scene = useMemo(() => weatherScene(condition, isNight), [condition, isNight]);
  const focused = useIsFocused();
  const reduced = useMotionPreference();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const visible = inViewport && focused && active && foreground && condition !== 'unknown' && width > 0;
  const running = visible && !reduced;
  // 刚滚出首屏时保留已栅格化的光影，反向滚动无需重新上传。切页或退后台即释放。
  const cacheLayers = focused && active && foreground && !reduced;
  const phase = useCycle(running, scene.skyDuration);
  const fall = useCycle(running && scene.wet, scene.duration);
  const pulse = useSharedValue(0);

  const scale = width / SCENE_WIDTH;
  const height = SCENE_HEIGHT * scale;
  const layer = { scene, width, height };

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    pulse.value = 0;
    return () => cancelAnimation(pulse);
  }, [running, scene, pulse]);

  // 轻触增强光影、推开前后云层，雷光始终只受慢速时钟控制。
  const animateTouch = () => {
    'worklet';
    pulse.value = withSequence(
      withTiming(1, { duration: motion.duration.fast, easing: Easing.out(Easing.cubic) }),
      withTiming(0, { duration: motion.duration.slow + motion.duration.count + motion.duration.fast, easing: Easing.inOut(Easing.quad) }),
    );
  };

  const wind = scene.sky === 'wind' || scene.sky === 'dust';
  const drift = scene.drift;

  const frontSnow = scene.precipitation === 'snow' || scene.precipitation === 'sleet';
  const lightning = useAnimatedStyle(() => ({ opacity: running ? lightningOpacity(cycleStart(phase.value)) : 0 }));
  const lightStyle = useAnimatedStyle(() => {
    const light = sunlightPose(phase.value, pulse.value);
    return { opacity: light.opacity, transform: [{ scale: light.scale }] };
  });
  const airStyle = useAnimatedStyle(() => {
    const pose = skyDrift(phase.value, pulse.value, drift);
    return {
      opacity: 1 - pulse.value * 0.14,
      transform: [
        { translateX: pose.x * scale },
        { translateY: pose.y * scale },
        { scale: pose.scale },
      ],
    };
  });
  const frontStyle = useAnimatedStyle(() => {
    const pose = cloudFrontPose(phase.value);
    return {
      opacity: 1,
      transform: [
        { translateX: (-pose.x * (wind ? 3.2 : 1.35) + pulse.value * drift) * scale },
        { translateY: (pose.y * 0.68 + pulse.value * 2) * scale },
      ],
    };
  });

  if (condition === 'unknown' || !(width > 0)) return null;

  return (
    <Pressable
      disabled={!running}
      accessible={running}
      accessibilityRole="button"
      accessibilityLabel={`${WeatherText[condition]}，播放天气动效`}
      onPress={running ? () => scheduleOnUI(animateTouch) : undefined}
      style={[styles.scene, { width, height }]}
    >
      <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
        <Animated.View renderToHardwareTextureAndroid={cacheLayers} style={[StyleSheet.absoluteFill, lightStyle]}>
          <SkyLight {...layer} />
        </Animated.View>
        {scene.wet ? (
          <View style={[styles.rain, { top: 80 * scale, height: TILE_HEIGHT * scale }]}>
            <Fall scene={scene} near={false} scale={scale} phase={fall} pulse={pulse} />
            {!frontSnow && <Fall scene={scene} near scale={scale} phase={fall} pulse={pulse} />}
          </View>
        ) : null}
        {scene.sky !== 'clear' && <>
          <Animated.View renderToHardwareTextureAndroid={cacheLayers} style={[StyleSheet.absoluteFill, airStyle]}>
            <WeatherAir {...layer} front={false} />
          </Animated.View>
          {condition === 'thunder' && <Animated.View style={[StyleSheet.absoluteFill, lightning]}>
            <LightBreak {...layer} />
          </Animated.View>}
          <Animated.View style={[StyleSheet.absoluteFill, frontStyle]}>
            <WeatherAir {...layer} front />
          </Animated.View>
        </>}
        {frontSnow && (
          <View style={[styles.rain, { top: 102 * scale, height: TILE_HEIGHT * scale }]}>
            <Fall scene={scene} near scale={scale} phase={fall} pulse={pulse} />
          </View>
        )}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  scene: { overflow: 'hidden', flexShrink: 0, alignSelf: 'center' },
  rain: { position: 'absolute', left: 0, right: 0, overflow: 'hidden' },
});
