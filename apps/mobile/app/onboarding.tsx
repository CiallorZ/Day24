import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout } from '@/design/tokens';
import { useAdaptiveLayout } from '@/design/adaptive';
import { Atmosphere } from '@/components/Atmosphere';
import { StatusBarVeil } from '@/components/Immersive';
import { PrimaryButton } from '@/components/chrome';
import { Panel, T } from '@/components/primitives';
import { useSettings } from '@/data/store';
import { BottomSafeVeil } from '@/components/Immersive';

export default function OnboardingPage() {
  const insets = useSafeAreaInsets();
  const { readingWidth: width } = useAdaptiveLayout();
  const router = useRouter();
  const complete = useSettings((state) => state.completeOnboarding);
  const enter = () => {
    complete();
    router.replace('/');
  };

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="scenic" />
      <StatusBarVeil />
      <ScrollView
        style={{ flex: 1, marginLeft: insets.left, marginRight: insets.right }}
        contentContainerStyle={{
          width,
          alignSelf: 'center',
          flexGrow: 1,
          paddingTop: insets.top + 32,
          paddingBottom: insets.bottom + layout.heroToPanelTight,
          paddingHorizontal: layout.pageMarginHero,
        }}
        showsVerticalScrollIndicator={false}
      >
        <T role="eyebrow">廿四时</T>
        <T role="largeTitle" style={{ marginTop: 18 }}>天气预报，{'\n'}不必热闹。</T>
        <T role="note" style={{ marginTop: 10 }}>从今天的体感，到接下来几天的冷暖。</T>
        <View style={{ marginTop: 30, gap: layout.panelGap }}>
          <Panel><T role="panelTitle">出门前看一眼</T><T role="note" style={{ marginTop: 6 }}>按住今日气温曲线，左右滑动查看每小时的温度。</T></Panel>
          <Panel><T role="panelTitle">随天气变化的光影</T><T role="note" style={{ marginTop: 6 }}>开启系统的“减少动态效果”后，天气动效会随之减少。</T></Panel>
          <Panel><T role="panelTitle">由你选择城市</T><T role="note" style={{ marginTop: 6 }}>可以搜索城市，也可以用当前位置查看附近天气。</T></Panel>
        </View>
        <View style={{ flex: 1, minHeight: 24 }} />
        <PrimaryButton label="开始使用" icon="chevron" onPress={enter} />
        <T role="note" style={{ marginTop: 12, textAlign: 'center' }}>无需注册。仅在使用当前位置时申请定位权限。</T>
      </ScrollView>
      <BottomSafeVeil />
    </View>
  );
}
