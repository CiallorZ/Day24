/**
 * 城市（模态）
 * 搜索框 → 已添加城市 → 搜索结果。列表行复用 Row，不做另一套视觉。
 */
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import type { Place } from '@day24/contract';
import { layout, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { font } from '@/design/typography';
import { Panel, Row, SectionLabel, T } from '@/components/primitives';
import { Toolbar } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { useSettings } from '@/data/store';
import { provider } from '@/data/providers';
import { Icon } from '@/design/icons';

export function CitiesScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { c } = useTheme();
  const { places, place, addPlace, setPlace, removePlace } = useSettings();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [message, setMessage] = useState('');
  const searching = query.trim().length > 0;

  useEffect(() => {
    setResults([]);
    setMessage('');
    if (query.trim().length === 0) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      provider
        .search(query.trim(), ctrl.signal)
        .then(items => { if (!ctrl.signal.aborted) { setResults(items); setMessage(items.length ? '' : '暂时没找到这个地方。换一种写法，或试试附近的城市名。'); } })
        .catch(() => { if (!ctrl.signal.aborted) setMessage('搜索这会儿有点慢，网络恢复后再试一次；已收藏的城市不会受影响。'); });
    }, 250);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [query]);

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <ScrollView
        style={{ marginTop: insets.top }} contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
      >
        <Toolbar back={() => router.back()} actions={[{ icon: 'pin', label: '定位到当前位置', onPress: () => router.push('/permission') }]} />

        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 22 }}>
          <T role="largeTitle">城市</T>
          <T role="note" style={{ marginTop: 4 }}>
            把常看的城市留在这里，最多 12 个；想看别处，随时搜索。
          </T>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 14 }}>
          <View style={[styles.search, { backgroundColor: c.well, borderRadius: radius.capsule }]}>
            <Icon name="search" size={18} color={c.ink3} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="搜索城市或地区"
              placeholderTextColor={c.ink3}
              style={[font('rowTitle'), { color: c.ink, flex: 1, marginLeft: 10, paddingVertical: 0 }]}
              returnKeyType="search"
              autoCorrect={false}
            />
            {query.length > 0 ? (
              <Text style={[font('caption'), { color: c.ink2 }]} onPress={() => setQuery('')}>
                清除
              </Text>
            ) : null}
          </View>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 20 }}>
          <SectionLabel>{searching ? '搜索结果' : '常看的城市'}</SectionLabel>
          {message ? <T role="note" style={{ marginTop: 8 }}>{message}</T> : null}
          <Panel variant="list" padded={false} style={{ marginTop: 6 }}>
            {(searching ? results : places).map((p, i) => (
              <Row
                key={p.id}
                first={i === 0}
                title={p.name}
                sub={p.admin ?? p.tz.replace('_', ' ')}
                current={p.id === place.id}
                icon="pin"
                value={p.id === place.id ? '当前' : undefined}
                chevron={p.id !== place.id}
                onPress={() => {
                  if (searching) { if (!addPlace(p)) { setMessage('常用城市已经有 12 个了。先移除一个不常看的，再添加这里吧。'); return; } }
                  else setPlace(p);
                  router.back();
                }}
              />
            ))}
          </Panel>
          {places.length > 1 ? (
            <View style={{ marginTop: 12, alignItems: 'center' }}>
              <Text
                style={[font('note'), { color: c.ink3 }]}
                onPress={() => removePlace(place.id)}
                accessibilityRole="button"
              >
                从常用城市中移除「{place.name}」
              </Text>
            </View>
          ) : null}
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <Panel variant="list" padded={false}>
            <Row first icon="settings" title="设置与提醒" sub="外观、单位和日出提醒" chevron onPress={() => router.push('/settings')} />
          </Panel>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  search: { height: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18 },
});
