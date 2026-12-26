import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { layout } from '@/design/tokens';

/** Equal-width columns keep panels from stretching into long, unreadable lines. */
export function AdaptiveColumns({
  columns,
  children,
  gap = layout.panelGap,
  style,
}: {
  columns: 1 | 2;
  children: ReactNode;
  gap?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ flexDirection: columns === 2 ? 'row' : 'column', alignItems: 'flex-start', gap }, style]}>
      {children}
    </View>
  );
}

export function AdaptiveColumn({ columns, children }: { columns: 1 | 2; children: ReactNode }) {
  return <View style={{ flex: columns === 2 ? 1 : undefined, alignSelf: columns === 1 ? 'stretch' : undefined, minWidth: 0, gap: layout.panelGap }}>{children}</View>;
}
