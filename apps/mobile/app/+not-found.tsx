import { Link } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T } from '@/components/primitives';
import { Atmosphere } from '@/components/Atmosphere';
import { StatusBarVeil } from '@/components/Immersive';
import { PrimaryButton } from '@/components/chrome';
import { useAdaptiveLayout } from '@/design/adaptive';
import { layout } from '@/design/tokens';

export default function NotFound() {
  const insets = useSafeAreaInsets();
  const { readingWidth } = useAdaptiveLayout();
  return (
    <View style={{
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingTop: insets.top,
      paddingBottom: insets.bottom,
      paddingLeft: insets.left + layout.pageMarginHero,
      paddingRight: insets.right + layout.pageMarginHero,
    }}>
      <Atmosphere variant="quiet" />
      <StatusBarVeil />
      <View style={{ width: '100%', maxWidth: readingWidth, alignItems: 'center', gap: layout.panelGap }}>
        <T role="largeTitle">找不到这个页面</T>
        <Link href="/" asChild>
          <PrimaryButton label="回到今日" />
        </Link>
      </View>
    </View>
  );
}
