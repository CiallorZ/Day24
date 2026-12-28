import { useMotionPreference } from '@/lib/useMotionPreference';
import { useSharedValue } from 'react-native-reanimated';
import { DockHiddenContext } from '@/lib/useTodayDockScroll';
import { Tabs, useRouter } from 'expo-router';
import { useCallback, useMemo, useState, type ReactNode, type ComponentRef } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { BlurTargetView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TabBar, type TabKey } from '@/components/chrome';
import { layout, motion } from '@/design/tokens';
import { useSettings } from '@/data/store';
import { Atmosphere } from '@/components/Atmosphere';
import { PrimaryButton } from '@/components/chrome';
import { T, TextButton } from '@/components/primitives';
import { canBlurChrome } from '@/lib/deviceTier';
import { useTheme } from '@/design/theme';
import { SceneTargetSync } from '@/components/SceneCapture';
import { NavigationRail } from '@/components/NavigationRail';
import { useAdaptiveLayout } from '@/design/adaptive';

const ROUTE: Record<TabKey, string> = { today: 'index', hourly: 'hourly', week: 'week' };
const KEY: Record<string, TabKey> = { index: 'today', hourly: 'hourly', week: 'week' };

export default function TabsLayout() {
  const selected = useSettings(state => Boolean(state.place.id));
  const router = useRouter();
  if (selected) return <WeatherTabs />;
  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: layout.pageMarginHero }}>
      <Atmosphere variant="scenic" />
      <View style={{ width: '100%', maxWidth: 360, gap: layout.panelGap }}>
        <T role="largeTitle">想看哪里的天气？</T>
        <T role="note">使用当前位置，或搜索城市和区县。</T>
        <PrimaryButton icon="pin" label="使用当前位置" onPress={() => router.push('/permission')} />
        <TextButton label="手动选择城市" onPress={() => router.push('/cities')} />
      </View>
    </View>
  );
}

function WeatherTabs() {
  const router = useRouter();
  const { c } = useTheme();
  const reduced = useMotionPreference();
  const dockHidden = useSharedValue(false);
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
          <DockHiddenContext.Provider value={dockHidden}>
            <TabScene name={route.name} register={register}>{children}</TabScene>
          </DockHiddenContext.Provider>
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
              hidden={dockHidden}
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
