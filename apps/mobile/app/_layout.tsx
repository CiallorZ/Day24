/**
 * 根布局：主题 → 查询 → 手势/安全区 → 路由栈。
 * 顺序很重要：ThemeProvider 必须在任何会读 useTheme 的组件之前。
 */
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Linking, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { DarkTheme, DefaultTheme, Redirect, Stack, ThemeProvider as NavigationThemeProvider, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from '@/design/theme';
import { useMotionPreference } from '@/lib/useMotionPreference';
import { useSettings } from '@/data/store';
import { queryClient } from '@/data/queries';
import { prepareStartup, refreshForegroundWeather, requestInitialLocation } from '@/data/startup';
import { BootSplash } from '@/components/BootSplash';
import { syncSunriseReminder } from '@/data/sunriseNotifications';
import { notificationDeepLink, syncRemotePush } from '@/data/pushNotifications';
import { SceneCaptureProvider } from '@/components/SceneCapture';

void SplashScreen.preventAutoHideAsync().catch((error) => console.warn('无法延长原生开屏', error));
SplashScreen.setOptions({ duration: 0, fade: false });

function StatusBarSync() {
  const { isDark } = useTheme();
  return <StatusBar style={isDark ? 'light' : 'dark'} />;
}

function AppTheme({ children }: { children: ReactNode }) {
  const appearance = useSettings(s => s.appearance);
  // 先提交选中状态和弹层收起，再以可中断的优先级更新全局配色。
  const preference = useDeferredValue(appearance);
  return <ThemeProvider preference={preference}><NavigationCanvas>{children}</NavigationCanvas></ThemeProvider>;
}

function NavigationCanvas({ children }: { children: ReactNode }) {
  const { c, isDark } = useTheme();
  const value = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, background: c.canvas, card: c.canvas, text: c.ink, border: c.hairline, primary: c.tint } };
  }, [c, isDark]);
  return <NavigationThemeProvider value={value}>
    <View style={{ flex: 1, backgroundColor: c.canvas }}>{children}</View>
  </NavigationThemeProvider>;
}

// 启动层、提醒和通知状态变化时保持路由配置稳定。
const AppStack = memo(function AppStack() {
  const reduced = useMotionPreference();
  const fade = reduced ? 'none' : 'fade';
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: reduced ? 'none' : 'slide_from_right',
        contentStyle: { backgroundColor: 'transparent' },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ animation: fade }} />
      <Stack.Screen name="onboarding" options={{ animation: fade, gestureEnabled: false }} />
      <Stack.Screen name="permission" />
      <Stack.Screen name="alert/[id]" />
      <Stack.Screen name="about" />
      <Stack.Screen name="privacy" />
      <Stack.Screen name="licenses" />
      <Stack.Screen name="terms" />
      <Stack.Screen name="debug" />
      <Stack.Screen name="radar" />
      <Stack.Screen name="forecast" />
      <Stack.Screen name="sun" />
      <Stack.Screen
        name="cities"
        options={{
          animation: fade,
          presentation: 'transparentModal',
          contentStyle: { backgroundColor: 'transparent' },
        }}
      />
      <Stack.Screen name="settings" />
    </Stack>
  );
});

export default function RootLayout() {
  const router = useRouter();
  const initialLocation = useSettings((s) => s.initialLocation);
  const onboardingComplete = useSettings((s) => s.onboardingComplete);
  const place = useSettings((s) => s.place);
  const sunriseReminderEnabled = useSettings((s) => s.sunriseReminderEnabled);
  const setSunriseReminderEnabled = useSettings((s) => s.setSunriseReminderEnabled);
  const [hydrated, setHydrated] = useState(() => useSettings.persist.hasHydrated());
  const [startupTarget, setStartupTarget] = useState<'home' | 'cities' | null>(null);
  const startupReady = startupTarget !== null;
  const generation = useRef(0);
  useEffect(() => {
    if (!hydrated) return;
    let background = AppState.currentState === 'background';
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background') {
        background = true;
        generation.current += 1;
      }
      if (state === 'active' && background) {
        background = false;
        const request = ++generation.current;
        void refreshForegroundWeather(() => request === generation.current && AppState.currentState === 'active');
      }
    });
    return () => { generation.current += 1; subscription.remove(); };
  }, [hydrated]);

  const locate = async () => {
    const target = await requestInitialLocation(() => AppState.currentState !== 'background');
    if (target) setStartupTarget(target);
  };
  const chooseCity = () => {
    useSettings.getState().completeOnboarding();
    setStartupTarget('cities');
  };
  useEffect(() => {
    if (startupTarget !== 'cities') return;
    // 城市选择是透明弹层，保留首页供选完城市后返回。
    router.push('/cities');
    setStartupTarget('home');
  }, [router, startupTarget]);
  const [bootVisible, setBootVisible] = useState(true);
  const [bootPainted, setBootPainted] = useState(false);
  const [pendingDeepLink, setPendingDeepLink] = useState<string | null>(null);
  const lastNotificationId = useRef<string | null>(null);
  const finishBoot = useCallback(() => setBootVisible(false), []);
  const markBootPainted = useCallback(() => setBootPainted(true), []);

  useEffect(() => {
    if (!hydrated || !bootPainted) return;
    const frame = requestAnimationFrame(() => { void SplashScreen.hideAsync().catch((error) => console.warn('隐藏原生开屏失败', error)); });
    return () => cancelAnimationFrame(frame);
  }, [bootPainted, hydrated]);

  useEffect(() => {
    if (hydrated) return;
    const unsubscribe = useSettings.persist.onFinishHydration(() => setHydrated(true));
    if (useSettings.persist.hasHydrated()) setHydrated(true);
    return unsubscribe;
  }, [hydrated]);

  useEffect(() => {
    if (!hydrated || useSettings.getState().initialLocation) return;
    let active = true;
    const request = generation.current;
    const minimum = new Promise<void>((resolve) => setTimeout(resolve, 540));
    const startup = prepareStartup(() => active && request === generation.current && AppState.currentState !== 'background')
      .catch((error) => console.warn('启动预取失败，交由页面加载', error instanceof Error ? error.name : '未知错误'));
    void Promise.all([startup, minimum]).then(() => { if (active) setStartupTarget('home'); });
    return () => { active = false; };
  }, [hydrated]);

  useEffect(() => {
    if (!hydrated || !place.id) return;
    let active = true;
    const synchronize = async () => {
      try {
        const result = await syncSunriseReminder(sunriseReminderEnabled, place);
        if (active && (result.status === 'permission-denied' || result.status === 'unavailable')) {
          setSunriseReminderEnabled(false);
        }
      } catch {
        // 保留现有系统调度，下次回到前台再重试。
      }
    };
    void synchronize();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') void synchronize(); });
    return () => { active = false; subscription.remove(); };
  }, [hydrated, place, sunriseReminderEnabled, setSunriseReminderEnabled]);

  useEffect(() => {
    if (!hydrated || !place.id) return;
    let active = true;
    const synchronize = async () => {
      const current = useSettings.getState();
      try {
        const result = await syncRemotePush(
          { rain: current.pushRainEnabled, alerts: current.pushAlertsEnabled },
          current.place,
        );
        if (!active) return;
        const unavailable = result.status === 'unavailable' ? result.reason : null;
        if (result.status === 'permission-denied' || unavailable === 'missing-project-id' || unavailable === 'missing-firebase-config') {
          useSettings.getState().setPushRainEnabled(false);
          useSettings.getState().setPushAlertsEnabled(false);
          await syncRemotePush({ rain: false, alerts: false }, current.place);
        }
      } catch {
        // 下次回到前台再试，不阻塞天气主流程。
      }
    };
    void synchronize();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') void synchronize(); });
    return () => { active = false; subscription.remove(); };
  }, [hydrated, place]);

  const handleNotificationResponse = useCallback((response: Notifications.NotificationResponse | null) => {
    if (!response) return;
    const identifier = response.notification.request.identifier;
    if (lastNotificationId.current === identifier) return;
    const url = notificationDeepLink(response.notification.request.content.data);
    if (!url) return;
    lastNotificationId.current = identifier;
    setPendingDeepLink(url);
  }, []);

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener(handleNotificationResponse);
    void Notifications.getLastNotificationResponseAsync().then(handleNotificationResponse).catch(() => undefined);
    return () => subscription.remove();
  }, [handleNotificationResponse]);

  useEffect(() => {
    if (!startupReady || !pendingDeepLink || !place.id) return;
    let active = true;
    const open = async () => {
      try {
        await Linking.openURL(pendingDeepLink);
      } catch {
        // 目标页不存在时保持当前页，避免启动流程因此中断。
      } finally {
        if (!active) return;
        setPendingDeepLink(null);
        Notifications.clearLastNotificationResponse();
      }
    };
    void open();
    return () => { active = false; };
  }, [pendingDeepLink, startupReady, place.id]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppTheme>
          <QueryClientProvider client={queryClient}>
            <SceneCaptureProvider>
              {!bootVisible ? <StatusBarSync /> : null}
              {startupReady && !onboardingComplete ? <Redirect href="/onboarding" /> : null}
              {startupReady ? <AppStack /> : <View style={{ flex: 1 }} />}
              {hydrated && bootVisible ? (
                <ThemeProvider preference="system">
                  <StatusBarSync />
                  <BootSplash
                    exiting={startupReady}
                    onFinished={finishBoot}
                    onPainted={markBootPainted}
                    initialLocation={initialLocation}
                    onLocate={() => void locate()}
                    onChooseCity={chooseCity}
                  />
                </ThemeProvider>
              ) : null}
            </SceneCaptureProvider>
          </QueryClientProvider>
        </AppTheme>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
