import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { View } from 'react-native';
import { motion } from '@/design/tokens';

type Props = {
  label: string;
  reading?: string;
  count: number;
  index: number;
  select: (index: number | null) => void;
  width: number;
  indexAt: (x: number, width: number, count: number) => number;
  children: ReactNode;
};

/** 气温和降水共用触摸与读屏操作，松手或取消手势后恢复摘要。 */
export function HourInspector({ label, reading, count, index, select, width, indexAt, children }: Props) {
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const last = useRef<number | null>(null);
  useEffect(() => () => clearTimeout(hold.current), []);

  const pan = useMemo(() => {
    const inspect = (x: number) => {
      const next = indexAt(x, width, count);
      if (last.current === next) return;
      last.current = next;
      select(next);
    };
    // 横滑交给图表，纵向移动优先滚动。静止按住也能查看，不在落指时抢占滚动。
    return Gesture.Pan().runOnJS(true).maxPointers(1)
      .activeOffsetX([-8, 8]).failOffsetY([-6, 6])
      .onBegin(({ x }) => {
        hold.current = setTimeout(() => inspect(x), motion.duration.fast);
      })
      .onStart(({ x }) => {
        clearTimeout(hold.current);
        inspect(x);
      })
      .onUpdate(({ x }) => inspect(x))
      .onFinalize(() => {
        clearTimeout(hold.current);
        if (last.current !== null) {
          last.current = null;
          select(null);
        }
      });
  }, [count, indexAt, select, width]);

  return (
    <GestureDetector gesture={pan}>
      <View
        collapsable={false}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: reading }}
        accessibilityHint="上下轻扫切换小时，激活返回摘要"
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
        onAccessibilityAction={({ nativeEvent: { actionName } }) => {
          if (actionName === 'activate') select(null);
          else if (actionName === 'increment') select(Math.min(count - 1, index + 1));
          else if (actionName === 'decrement') select(Math.max(0, index - 1));
        }}
      >
        <View pointerEvents="none">{children}</View>
      </View>
    </GestureDetector>
  );
}
