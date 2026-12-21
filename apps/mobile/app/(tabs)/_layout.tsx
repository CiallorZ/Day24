import { Tabs, useRouter } from 'expo-router';
import { TabBar, type TabKey } from '@/components/chrome';
import { deviceTier } from '@/lib/deviceTier';

const ROUTE: Record<TabKey, string> = { today: 'index', hourly: 'hourly', week: 'week' };
const KEY: Record<string, TabKey> = { index: 'today', hourly: 'hourly', week: 'week' };

export default function TabsLayout() {
  const router = useRouter();
  // Avoid React Activity effect teardown on capable devices while allowing the
  // native navigator to detach offscreen surfaces and reclaim graphics memory.
  const keepEffects = deviceTier() === 'high';
  return (
    <Tabs
      detachInactiveScreens
      screenOptions={{ headerShown: false, animation: 'fade' }}
      // 自绘标签栏：浮空胶囊 + 分离圆钮，系统的 tabBar 无法做出这个形状
      tabBar={({ state, navigateToTab }) => (
        <TabBar
          value={KEY[state.routes[state.index]?.name ?? 'index'] ?? 'today'}
          onChange={(k) => {
            const route = state.routes.find((item) => item.name === ROUTE[k]);
            if (route) navigateToTab(route.key);
          }}
          onSearch={() => router.push('/cities')}
        />
      )}
    >
      <Tabs.Screen name="index" activityEnabled={!keepEffects} />
      <Tabs.Screen name="hourly" activityEnabled={!keepEffects} />
      <Tabs.Screen name="week" activityEnabled={!keepEffects} />
    </Tabs>
  );
}
