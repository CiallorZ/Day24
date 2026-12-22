/**
 * 根布局：主题 → 查询 → 手势/安全区 → 路由栈。
 * 顺序很重要：ThemeProvider 必须在任何会读 useTheme 的组件之前。
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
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
import { prepareStartup } from '@/data/startup';
import { BootSplash } from '@/components/BootSplash';
import { syncSunriseReminder } from '@/data/sunriseNotifications';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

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

export default function RootLayout() {
  const appearance = useSettings((s) => s.appearance);
  const onboardingComplete = useSettings((s) => s.onboardingComplete);
  const place = useSettings((s) => s.place);
  const sunriseReminderEnabled = useSettings((s) => s.sunriseReminderEnabled);
  const setSunriseReminderEnabled = useSettings((s) => s.setSunriseReminderEnabled);
  const notificationResponse = Notifications.useLastNotificationResponse();
  const [hydrated, setHydrated] = useState(() => useSettings.persist.hasHydrated());
  const [startupReady, setStartupReady] = useState(false);
  const [bootVisible, setBootVisible] = useState(true);
  const finishBoot = useCallback(() => setBootVisible(false), []);

  useEffect(() => {
    const frame = requestAnimationFrame(() => { void SplashScreen.hideAsync().catch(() => undefined); });
    return () => cancelAnimationFrame(frame);
  }, []);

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
        if (active && result.status === 'permission-denied') setSunriseReminderEnabled(false);
      } catch {
        // 保留现有系统调度，下次回到前台再重试。
      }
    };
    void synchronize();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') void synchronize(); });
    return () => { active = false; subscription.remove(); };
  }, [hydrated, place, sunriseReminderEnabled, setSunriseReminderEnabled]);

  useEffect(() => {
    if (!startupReady) return;
    const data = notificationResponse?.notification.request.content.data;
    if (data?.kind === 'sunrise' && data.url === 'day24://sun') {
      void Linking.openURL(data.url);
      void Notifications.clearLastNotificationResponse();
    }
  }, [notificationResponse, startupReady]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider preference={appearance}>
          <NavigationCanvas>
          <QueryClientProvider client={queryClient}>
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
                <Stack.Screen name="sun" options={{ animation: 'slide_from_right' }} />
                <Stack.Screen name="cities" options={{ animation: 'slide_from_bottom', presentation: 'modal' }} />
                <Stack.Screen name="settings" options={{ animation: 'slide_from_right' }} />
              </Stack>
            ) : <View style={{ flex: 1 }} />}
            {bootVisible ? <BootSplash exiting={startupReady} onFinished={finishBoot} /> : null}
          </QueryClientProvider>
          </NavigationCanvas>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
