import { useMotionPreference } from '@/lib/useMotionPreference';
import { useSharedValue, type SharedValue } from 'react-native-reanimated';
import { DockHiddenContext } from '@/lib/useTodayDockScroll';
import { Tabs, useRouter } from 'expo-router';
import { createContext, memo, useCallback, useContext, useMemo, useState, type ReactNode, type ComponentRef } from 'react';
import { Animated, Easing, findNodeHandle, Platform, View } from 'react-native';
import { BlurTargetView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrimaryButton, TabBar, type TabKey } from '@/components/chrome';
import { layout, motion } from '@/design/tokens';
import { useSettings } from '@/data/store';
import { Atmosphere } from '@/components/Atmosphere';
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
        <T role="largeTitle">选择天气位置</T>
        <T role="note">使用期间可选精确或大致位置。</T>
        <PrimaryButton icon="pin" label="使用当前位置" onPress={() => router.push('/permission')} />
        <TextButton label="搜索城市或区县" onPress={() => router.push('/cities')} />
      </View>
    </View>
  );
}

type Target = ComponentRef<typeof View>;
type Register = (name: string, target: Target | null) => void;
type TargetRef = { current: Target; tag: number | null };
const SceneTargets = createContext<Record<string, TargetRef | undefined>>({});

function WeatherTabs() {
  const [targets, setTargets] = useState<Record<string, TargetRef | undefined>>({});
  const register = useCallback<Register>((name, target) => {
    // 只在原生视图挂载时读取句柄，切换时直接使用当前场景的记录。
    const entry = target ? { current: target, tag: Number(Platform.Version) >= 33 ? findNodeHandle(target) ?? null : null } : undefined;
    setTargets(previous => previous[name]?.current === entry?.current ? previous : { ...previous, [name]: entry });
  }, []);
  return <SceneTargets.Provider value={targets}><WeatherNavigator register={register} /></SceneTargets.Provider>;
}

function Dock({ name, hidden, onChange, onSearch }: {
  name: string;
  hidden: SharedValue<boolean>;
  onChange: (key: TabKey) => void;
  onSearch: () => void;
}) {
  const target = useContext(SceneTargets)[name];
  return (
    <>
      <SceneTargetSync target={target?.current ?? null} />
      <TabBar hidden={hidden} value={KEY[name] ?? 'today'} blurTarget={target}
        onChange={onChange} onSearch={onSearch} />
    </>
  );
}

// 新场景首次注册背景时只更新底栏，避免导航器重新创建转场。
const WeatherNavigator = memo(function WeatherNavigator({ register }: { register: Register }) {
  const router = useRouter();
  const { c } = useTheme();
  const reduced = useMotionPreference();
  const dockHidden = useSharedValue(false);
  const adaptive = useAdaptiveLayout({ navigationRail: true });
  const insets = useSafeAreaInsets();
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
          if (ROUTE[key] === routeName) return;
          const route = state.routes.find((item) => item.name === ROUTE[key]);
          if (route) navigateToTab(route.key);
        };
        if (adaptive.navigation === 'rail') {
          return <NavigationRail value={KEY[routeName] ?? 'today'} onChange={changeTab} onSearch={() => router.push('/cities')} onSettings={() => router.push('/settings')} />;
        }
        return <Dock name={routeName} hidden={dockHidden} onChange={changeTab} onSearch={() => router.push('/cities')} />;
      }}
    >
      <Tabs.Screen name="index" activityEnabled={false} />
      <Tabs.Screen name="hourly" activityEnabled={false} />
      <Tabs.Screen name="week" activityEnabled={false} />
    </Tabs>
  );
});

function TabScene({ name, register, children }: { name: string; register: Register; children: ReactNode }) {
  const target = useCallback((view: ComponentRef<typeof View> | null) => register(name, view), [name, register]);
  if (Platform.OS !== 'android' || Number(Platform.Version) < 31 || !canBlurChrome()) return <View style={{ flex: 1 }}>{children}</View>;
  // Android 13 起直接采样底栏区域，旧版仍需专用模糊目标。
  if (Number(Platform.Version) >= 33) return <View ref={target} collapsable={false} style={{ flex: 1 }}>{children}</View>;
  return <BlurTargetView ref={target} style={{ flex: 1 }}>{children}</BlurTargetView>;
}
