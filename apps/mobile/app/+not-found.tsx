import { Link } from 'expo-router';
import { View } from 'react-native';
import { T } from '@/components/primitives';
import { Atmosphere } from '@/components/Atmosphere';

export default function NotFound() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <Atmosphere variant="quiet" />
      <T role="largeTitle">走丢了</T>
      <Link href="/">
        <T role="rowTitleCurrent">回到今日</T>
      </Link>
    </View>
  );
}
