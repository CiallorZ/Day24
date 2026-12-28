/**
 * 根布局：主题 → 查询 → 手势/安全区 → 路由栈。
 * 顺序很重要：ThemeProvider 必须在任何会读 useTheme 的组件之前。
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Linking, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { DarkTheme, DefaultTheme, Redirect, Stack, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from '@/design/theme';
import { useSettings } from '@/data/store';
import { queryClient } from '@/data/queries';
import { prepareStartup, refreshForegroundWeather } from '@/data/startup';
import { BootSplash } from '@/components/BootSplash';
import { syncSunriseReminder } from '@/data/sunriseNotifications';
import { notificationDeepLink, syncRemotePush } from '@/data/pushNotifications';
import { SceneCaptureProvider } from '@/components/SceneCapture';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);
SplashScreen.setOptions({ duration: 0, fade: false });

function StatusBarSync() {
  const { isDark } = useTheme();
  return <StatusBar style={isDark ? 'light' : 'dark'} />;
}

function NavigationCanvas({ children }: { children: ReactNode }) {
  const { c, isDark } = useTheme();
  const base = isDark ? DarkTheme : DefaultTheme;
  return <NavigationThemeProvider value={{ ...base, colors: { ...base.colors, background: c.canvas, card: c.canvas, text: c.ink, border: c.hairline, primary: c.tint } }}>
    <View style={{ flex: 1, backgroundColor: c.canvas }}>{children}</View>
  </NavigationThemeProvider>;
}

function ThemedRoot({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  return <View style={{ flex: 1, backgroundColor: c.canvas }}>{children}</View>;
}

export default function RootLayout() {
  const appearance = useSettings((s) => s.appearance);
  const onboardingComplete = useSettings((s) => s.onboardingComplete);
  const place = useSettings((s) => s.place);
  const sunriseReminderEnabled = useSettings((s) => s.sunriseReminderEnabled);
  const setSunriseReminderEnabled = useSettings((s) => s.setSunriseReminderEnabled);
  const [hydrated, setHydrated] = useState(() => useSettings.persist.hasHydrated());
  const [startupReady, setStartupReady] = useState(false);
  useEffect(() => {
    if (!startupReady) return;
    let background = AppState.currentState === 'background';
    let generation = 0;
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background') {
        background = true;
        generation += 1;
      }
      if (state === 'active' && background) {
        background = false;
        const request = ++generation;
        void refreshForegroundWeather(() => request === generation && AppState.currentState === 'active').catch(() => undefined);
      }
    });
    return () => { generation += 1; subscription.remove(); };
  }, [startupReady]);
  const [bootVisible, setBootVisible] = useState(true);
  const [bootPainted, setBootPainted] = useState(false);
  const [pendingDeepLink, setPendingDeepLink] = useState<string | null>(null);
  const lastNotificationId = useRef<string | null>(null);
  const finishBoot = useCallback(() => setBootVisible(false), []);
  const markBootPainted = useCallback(() => setBootPainted(true), []);

  useEffect(() => {
    if (!hydrated || !bootPainted) return;
    const frame = requestAnimationFrame(() => { void SplashScreen.hideAsync().catch(() => undefined); });
    return () => cancelAnimationFrame(frame);
  }, [bootPainted, hydrated]);

  useEffect(() => {
    if (hydrated) return;
    return useSettings.persist.onFinishHydration(() => setHydrated(true));
  }, [hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    let active = true;
    const minimum = new Promise<void>((resolve) => setTimeout(resolve, 850));
    void Promise.all([prepareStartup(), minimum]).finally(() => { if (active) setStartupReady(true); });
    return () => { active = false; };
  }, [hydrated]);

  useEffect(() => {
    if (!hydrated) return;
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
    if (!hydrated) return;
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
    if (!startupReady || !pendingDeepLink) return;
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
  }, [pendingDeepLink, startupReady]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider preference={appearance}>
          <ThemedRoot>
          <NavigationCanvas>
          <QueryClientProvider client={queryClient}>
            <SceneCaptureProvider>
            <StatusBarSync />
            {startupReady && !onboardingComplete ? <Redirect href="/onboarding" /> : null}
            {startupReady ? (
              <Stack
                screenOptions={{
                  headerShown: false,
                  animation: 'fade',
                  contentStyle: { backgroundColor: 'transparent' },
                }}
              >
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="onboarding" options={{ animation: 'fade', gestureEnabled: false }} />
                <Stack.Screen name="permission" options={{ animation: 'slide_from_right' }} />
                <Stack.Screen name="alert/[id]" options={{ animation: 'slide_from_right' }} />
                <Stack.Screen name="about" options={{ animation: 'slide_from_right' }} />
                <Stack.Screen name="privacy" options={{ animation: 'slide_from_right' }} />
                <Stack.Screen name="licenses" options={{ animation: 'slide_from_right' }} />
                <Stack.Screen name="terms" options={{ animation: 'slide_from_right' }} />
                <Stack.Screen name="debug" options={{ animation: 'slide_from_right' }} />
                <Stack.Screen name="forecast" options={{ animation: 'slide_from_right' }} />
                <Stack.Screen name="sun" options={{ animation: 'slide_from_right' }} />
                <Stack.Screen
                  name="cities"
                  options={{
                    animation: 'fade',
                    presentation: 'transparentModal',
                    contentStyle: { backgroundColor: 'transparent' },
                  }}
                />
                <Stack.Screen name="settings" options={{ animation: 'slide_from_right' }} />
              </Stack>
            ) : <View style={{ flex: 1 }} />}
            {hydrated && bootVisible ? <BootSplash exiting={startupReady} onFinished={finishBoot} onPainted={markBootPainted} /> : null}
            </SceneCaptureProvider>
          </QueryClientProvider>
          </NavigationCanvas>
          </ThemedRoot>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
