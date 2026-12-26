/** 通知中心轻量列表行：直接在弹层内排布，不嵌套第二层玻璃面板。 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Alert } from '@day24/contract';
import { layout, radius, stroke } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Icon } from '@/design/icons';
import { alertLevelText } from '@/lib/alertGuidance';
import { alertShortTitle, alertTone } from '@/lib/alertCenter';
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
  const shortTitle = alertShortTitle(alert);
  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      accessibilityRole="button"
      accessibilityLabel={`${shortTitle}，${alertLevelText(alert.level)}预警，${formatDateTime(alert.issuedAt, timezone, hour12)}，查看详情`}
      style={({ pressed }) => [
        styles.row,
        (pressed || hovered) && { backgroundColor: c.lgHighlight },
        focused && { borderColor: c.tint },
      ]}
    >
      {!first ? <View style={[styles.separator, { backgroundColor: c.hairline, left: layout.rowSeparatorInset }]} /> : null}
      <View style={[styles.iconColumn, { width: layout.rowIconColumn }]}>
        <Icon name="bell" size={layout.rowIconSize} color={accent} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T role="rowTitle" numberOfLines={1}>{shortTitle}</T>
        <T role="caption" color={accent} numberOfLines={1} style={{ marginTop: 2 }}>{alertLevelText(alert.level)}预警</T>
        <T role="note" numberOfLines={1} style={{ marginTop: 2 }}>{alert.source || '发布方暂未注明'}</T>
        <T role="note" tabularNums numberOfLines={1} style={{ marginTop: 2 }}>{formatDateTime(alert.issuedAt, timezone, hour12)}</T>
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
    right: 0,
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
