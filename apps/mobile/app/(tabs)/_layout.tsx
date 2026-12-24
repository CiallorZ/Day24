import { Tabs, useRouter } from 'expo-router';
import { useCallback, useMemo, useState, type ReactNode, type ComponentRef } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { BlurTargetView } from 'expo-blur';
import { useReducedMotion } from 'react-native-reanimated';
import { TabBar, type TabKey } from '@/components/chrome';
import { motion } from '@/design/tokens';
import { canBlurChrome, deviceTier } from '@/lib/deviceTier';
import { useTheme } from '@/design/theme';
import { SceneTargetSync } from '@/components/SceneCapture';

const ROUTE: Record<TabKey, string> = { today: 'index', hourly: 'hourly', week: 'week' };
const KEY: Record<string, TabKey> = { index: 'today', hourly: 'hourly', week: 'week' };

export default function TabsLayout() {
  const router = useRouter();
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const [targets, setTargets] = useState<Record<string, ComponentRef<typeof View> | null>>({});
  const register = useCallback((name: string, target: ComponentRef<typeof View> | null) => {
    setTargets(previous => previous[name] === target ? previous : { ...previous, [name]: target });
  }, []);
  const blurTargets = useMemo(() => Object.fromEntries(Object.entries(targets).map(([name, current]) => [name, { current }])), [targets]);
  // 场景转场与 Dock 滑块共用时长与减速曲线，避免两套节奏。
  const sceneTransition = useMemo(() => ({
    transitionSpec: {
      animation: 'timing' as const,
      config: { duration: motion.duration.tabSceneShift, easing: Easing.out(Easing.cubic) },
    },
    sceneStyleInterpolator: ({ current }: { current: { progress: Animated.AnimatedInterpolation<number> } }) => ({
      sceneStyle: {
        opacity: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0] }),
        transform: [{ translateX: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [-motion.tabSceneShiftX, 0, motion.tabSceneShiftX] }) }],
      },
    }),
  }), []);
  // Avoid React Activity effect teardown on capable devices while allowing the
  // native navigator to detach offscreen surfaces and reclaim graphics memory.
  const keepEffects = deviceTier() === 'high';
  return (
    <Tabs
      detachInactiveScreens
      screenOptions={{ headerShown: false, animation: reduced ? 'none' : 'shift', ...(reduced ? {} : sceneTransition), sceneStyle: { backgroundColor: c.canvas } }}
      screenLayout={({ route, children }) => <TabScene name={route.name} register={register}>{children}</TabScene>}
      // 自绘标签栏：浮空胶囊 + 分离圆钮，系统的 tabBar 无法做出这个形状
      tabBar={({ state, navigateToTab }) => {
        const routeName = state.routes[state.index]?.name ?? 'index';
        return (
          <>
            <SceneTargetSync target={targets[routeName] ?? null} />
            <TabBar
              value={KEY[routeName] ?? 'today'}
              blurTarget={blurTargets[routeName]}
              onChange={(k) => {
                const route = state.routes.find((item) => item.name === ROUTE[k]);
                if (route) navigateToTab(route.key);
              }}
              onSearch={() => router.push('/cities')}
            />
          </>
        );
      }}
    >
      <Tabs.Screen name="index" activityEnabled={!keepEffects} />
      <Tabs.Screen name="hourly" activityEnabled={!keepEffects} />
      <Tabs.Screen name="week" activityEnabled={!keepEffects} />
    </Tabs>
  );
}

function TabScene({ name, register, children }: { name: string; register: (name: string, target: ComponentRef<typeof View> | null) => void; children: ReactNode }) {
  const target = useCallback((view: ComponentRef<typeof View> | null) => register(name, view), [name, register]);
  if (Platform.OS !== 'android' || Number(Platform.Version) < 31 || !canBlurChrome()) return <View style={{ flex: 1 }}>{children}</View>;
  // Android 13+ records the dock's ROI directly; the older native BlurView
  // still needs a dedicated Expo target on API 31–32.
  if (Number(Platform.Version) >= 33) return <View ref={target} collapsable={false} style={{ flex: 1 }}>{children}</View>;
  return <BlurTargetView ref={target} style={{ flex: 1 }}>{children}</BlurTargetView>;
}
