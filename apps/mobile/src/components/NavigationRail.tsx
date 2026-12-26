import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '@/design/icons';
import { layout, motion, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { font } from '@/design/typography';
import { NAVIGATION_RAIL_WIDTH } from '@/lib/adaptiveLayout';
import type { TabKey } from './chrome';
import { GlassSurface } from './glass';
import { T } from './primitives';

const ITEMS: Array<{ key: TabKey; label: string; icon: IconName }> = [
  { key: 'today', label: '今日', icon: 'sun' },
  { key: 'hourly', label: '逐时', icon: 'chart' },
  { key: 'week', label: '预报', icon: 'calendar' },
];

export function NavigationRail({
  value,
  onChange,
  onSearch,
  onSettings,
}: {
  value: TabKey;
  onChange: (key: TabKey) => void;
  onSearch: () => void;
  onSettings: () => void;
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.host, {
        width: NAVIGATION_RAIL_WIDTH + insets.left,
        paddingLeft: insets.left + layout.panelGapTight,
        paddingTop: insets.top + layout.panelGap,
        paddingBottom: Math.max(insets.bottom, layout.panelGap),
      }]}
    >
      <GlassSurface tone="floating" allowBlur={false} shapeRadius={radius.panel} style={styles.surface}>
        <View accessible accessibilityLabel="廿四时" style={styles.brand}>
          <Icon name="clock" size={24} color={c.tint} />
        </View>
        <View style={styles.tabs}>
          {ITEMS.map((item) => (
            <RailButton
              key={item.key}
              icon={item.icon}
              label={item.label}
              selected={item.key === value}
              accessibilityRole="tab"
              onPress={() => onChange(item.key)}
            />
          ))}
        </View>
        <View style={styles.actions}>
          <RailButton icon="search" label="城市" onPress={onSearch} />
          <RailButton icon="settings" label="设置" onPress={onSettings} />
        </View>
      </GlassSurface>
    </View>
  );
}

function RailButton({
  icon,
  label,
  selected = false,
  onPress,
  accessibilityRole = 'button',
}: {
  icon: IconName;
  label: string;
  selected?: boolean;
  onPress: () => void;
  accessibilityRole?: 'button' | 'tab';
}) {
  const { c } = useTheme();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={`${label}${selected ? '，已选中' : ''}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        styles.button,
        (selected || hovered) && { backgroundColor: c.lgHighlight },
        focused && { borderColor: c.tint, borderWidth: 2 },
        pressed && { opacity: motion.pressOpacity },
      ]}
    >
      <Icon name={icon} size={24} color={selected ? c.lgAccent : c.ink2} />
      <T role="caption" color={selected ? c.lgAccent : c.ink2} style={styles.label}>{label}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    zIndex: 60,
    paddingLeft: layout.panelGapTight,
    paddingRight: 0,
  },
  surface: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: layout.panelGapTight,
  },
  brand: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabs: {
    gap: layout.panelGapTight,
  },
  actions: {
    marginTop: 'auto',
    gap: layout.panelGapTight,
  },
  button: {
    width: 60,
    minHeight: 64,
    borderRadius: radius.tile,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  label: {
    ...font('caption'),
    textAlign: 'center',
  },
});
