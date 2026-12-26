import { useMotionPreference } from '@/lib/useMotionPreference';
import { Tabs, useRouter } from 'expo-router';
import { useCallback, useMemo, useState, type ReactNode, type ComponentRef } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { BlurTargetView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TabBar, type TabKey } from '@/components/chrome';
import { motion } from '@/design/tokens';
import { canBlurChrome } from '@/lib/deviceTier';
import { useTheme } from '@/design/theme';
import { SceneTargetSync } from '@/components/SceneCapture';
import { NavigationRail } from '@/components/NavigationRail';
import { useAdaptiveLayout } from '@/design/adaptive';

const ROUTE: Record<TabKey, string> = { today: 'index', hourly: 'hourly', week: 'week' };
const KEY: Record<string, TabKey> = { index: 'today', hourly: 'hourly', week: 'week' };

export default function TabsLayout() {
  const router = useRouter();
  const { c } = useTheme();
  const reduced = useMotionPreference();
  const adaptive = useAdaptiveLayout({ navigationRail: true });
  const insets = useSafeAreaInsets();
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
  // 保留离屏路由与 ScrollView：旋转、切屏和 Tab 往返都不能丢失浏览位置。
  const keepEffects = true;
  return (
    <Tabs
      detachInactiveScreens={false}
      screenOptions={{ headerShown: false, animation: reduced ? 'none' : 'shift', ...(reduced ? {} : sceneTransition), sceneStyle: { backgroundColor: c.canvas } }}
      screenLayout={({ route, children }) => (
        <View style={{
          flex: 1,
          marginLeft: adaptive.railWidth,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        }}>
          <TabScene name={route.name} register={register}>{children}</TabScene>
        </View>
      )}
      // 手机/小窗使用底部 Dock；平板、展开折叠屏和大横屏使用 Navigation Rail。
      tabBar={({ state, navigateToTab }) => {
        const routeName = state.routes[state.index]?.name ?? 'index';
        const changeTab = (key: TabKey) => {
          const route = state.routes.find((item) => item.name === ROUTE[key]);
          if (route) navigateToTab(route.key);
        };
        if (adaptive.navigation === 'rail') {
          return <NavigationRail value={KEY[routeName] ?? 'today'} onChange={changeTab} onSearch={() => router.push('/cities')} onSettings={() => router.push('/settings')} />;
        }
        return (
          <>
            <SceneTargetSync target={targets[routeName] ?? null} />
            <TabBar
              value={KEY[routeName] ?? 'today'}
              blurTarget={blurTargets[routeName]}
              onChange={changeTab}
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
