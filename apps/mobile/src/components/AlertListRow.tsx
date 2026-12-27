/** 通知中心轻量列表行：直接在弹层内排布，不嵌套第二层玻璃面板。 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Alert } from '@day24/contract';
import { layout, radius, stroke } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Icon } from '@/design/icons';
import { alertLevelText } from '@/lib/alertGuidance';
import { alertTone } from '@/lib/alertCenter';
import { formatDateTime } from '@/lib/format';
import { T } from './primitives';

export function AlertListRow({
  alert,
  timezone,
  hour12,
  first,
  onPress,
}: {
  alert: Alert;
  timezone: string;
  hour12: boolean;
  first: boolean;
  onPress: () => void;
}) {
  const { c } = useTheme();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const tone = alertTone(alert.level);
  const accent = tone === 'blue' ? c.alertBlue : tone === 'yellow' ? c.alertYellow : tone === 'orange' ? c.alertOrange : tone === 'red' ? c.alertRed : c.tint;
  const title = alert.title || alert.type;
  const issued = formatDateTime(alert.issuedAt, timezone, hour12);
  const stamp = issued.replace(/^\d{4}-(\d{2})-(\d{2}) /, '$1/$2 ');
  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      accessibilityRole="button"
      accessibilityLabel={`${title}，${alertLevelText(alert.level)}预警，${issued}，查看详情`}
      style={({ pressed }) => [
        styles.row,
        (pressed || hovered) && { backgroundColor: c.lgHighlight },
        focused && { borderColor: c.tint },
      ]}
    >
      {!first ? <View style={[styles.separator, { backgroundColor: c.hairline, left: layout.rowSeparatorInset, right: layout.panelPadX }]} /> : null}
      <View style={[styles.iconColumn, { width: layout.rowIconColumn }]}>
        <View style={{ width: 10, height: 10, borderRadius: radius.circle, backgroundColor: accent }} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T role="rowTitle" numberOfLines={3}>{title}</T>
        {!/issued|发布/i.test(title) && <T role="caption" color={c.ink2} tabularNums style={{ marginTop: 3 }}>{stamp} 发布</T>}
      </View>
      <View style={styles.chevron}>
        <Icon name="chevron" size={15} color={c.ink3} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.panelPadX,
    paddingVertical: layout.panelGapTight,
    gap: layout.rowIconGap,
    borderRadius: radius.ribbon,
    borderWidth: stroke.hairline,
    borderColor: 'transparent',
  },
  separator: {
    position: 'absolute',
    top: 0,
    height: StyleSheet.hairlineWidth,
  },
  iconColumn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevron: {
    marginLeft: 8,
  },
});
