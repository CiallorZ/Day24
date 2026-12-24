import { ScrollView, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout } from '@/design/tokens';
import { Atmosphere } from '@/components/Atmosphere';
import { PrimaryButton } from '@/components/chrome';
import { Panel, T } from '@/components/primitives';
import { useSettings } from '@/data/store';
import { BottomSafeVeil, StatusBarVeil } from '@/components/Immersive';

export default function OnboardingPage() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const router = useRouter();
  const complete = useSettings((state) => state.completeOnboarding);
  const width = Math.min(windowWidth - insets.left - insets.right, layout.contentMaxWidthTablet);
  const enter = () => {
    complete();
    router.replace('/');
  };

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="scenic" />
      <ScrollView
        style={{ flex: 1 }}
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
        <T role="note" style={{ marginTop: 10 }}>一眼看见今天的重点。需要时，再看逐时、多日与日出日落。</T>
        <View style={{ marginTop: 30, gap: layout.panelGap }}>
          <Panel><T role="panelTitle">今天的重点</T><T role="note" style={{ marginTop: 6 }}>温度、天气变化和出行准备，更多信息向下滑动就能看到。</T></Panel>
          <Panel><T role="panelTitle">安静地变化</T><T role="note" style={{ marginTop: 6 }}>光影随天气变化，也会尊重系统的减少动态效果设置。</T></Panel>
          <Panel><T role="panelTitle">不定位也能用</T><T role="note" style={{ marginTop: 6 }}>手动选择城市也能看完整天气，不需要账号。</T></Panel>
        </View>
        <View style={{ flex: 1 }} />
        <PrimaryButton label="开始使用" icon="chevron" onPress={enter} />
        <T role="note" style={{ marginTop: 12, textAlign: 'center' }}>手动选择城市即可体验，定位只在你主动选择时申请。</T>
      </ScrollView>
      <StatusBarVeil />
      <BottomSafeVeil />
    </View>
  );
}
