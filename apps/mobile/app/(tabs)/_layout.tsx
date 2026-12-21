import { Tabs, useRouter } from 'expo-router';
import { TabBar, type TabKey } from '@/components/chrome';

const ROUTE: Record<TabKey, string> = { today: 'index', hourly: 'hourly', week: 'week' };
const KEY: Record<string, TabKey> = { index: 'today', hourly: 'hourly', week: 'week' };

export default function TabsLayout() {
  const router = useRouter();
  return (
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: 'transparent' } }}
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
      <Tabs.Screen name="index" />
      <Tabs.Screen name="hourly" />
      <Tabs.Screen name="week" />
    </Tabs>
  );
}
