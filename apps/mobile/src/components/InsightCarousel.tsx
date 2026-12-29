import { useMotionPreference } from '@/lib/useMotionPreference';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Pressable, ScrollView, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import type { SmartInsight } from '@/lib/insights';
import { SingleRowPanel } from './primitives';
import { layout, motion, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { tapLight } from '@/lib/haptics';

function CarouselDot({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        { minWidth: layout.controlMinTarget, minHeight: layout.controlMinTarget, alignItems: 'center', justifyContent: 'center', borderRadius: radius.capsule, borderWidth: 2, borderColor: 'transparent' },
        (pressed || hovered) && { backgroundColor: c.lgHighlight },
        pressed && { opacity: motion.pressOpacity },
        focused && { borderColor: c.tint },
      ]}
    >
      <View style={{ width: selected ? 14 : 5, height: 5, borderRadius: radius.progress, backgroundColor: selected ? c.tint : c.hairline }} />
    </Pressable>
  );
}

export function InsightCarousel({ items, onAction }: { items: SmartInsight[]; onAction: (insight: SmartInsight) => void }) {
  const reduced = useMotionPreference();
  const focused = useIsFocused();
  const [index, setIndex] = useState(0);
  const [width, setWidth] = useState(0);
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const resumeAt = useRef(0);
  const direction = useRef(1);
  const target = useRef<number | null>(null);
  const gutter = layout.panelGapTight;
  const count = items.length;
  const activeIndex = Math.min(index, Math.max(0, count - 1));
  const active = items[activeIndex];

  useEffect(() => {
    if (activeIndex !== index) setIndex(activeIndex);
  }, [activeIndex, index]);

  // 轮播只走相邻页。触摸、读屏或离开页面时不抢占用户的阅读位置。
  useEffect(() => {
    if (!focused || reduced || !width || count < 2) return;
    let reader = true;
    let changed = false;
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', enabled => {
      changed = true;
      reader = enabled;
    });
    void AccessibilityInfo.isScreenReaderEnabled().then(enabled => {
      if (!changed) reader = enabled;
    }).catch(error => console.warn('无法读取读屏状态，暂停出行建议轮播', error));
    const timer = setInterval(() => {
      if (reader || AppState.currentState !== 'active' || Date.now() < resumeAt.current) return;
      if (activeIndex === count - 1) direction.current = -1;
      if (activeIndex === 0) direction.current = 1;
      const next = activeIndex + direction.current;
      target.current = next;
      pager.current?.scrollTo({ x: next * width, animated: true });
      setIndex(next);
    }, 6500);
    return () => { clearInterval(timer); subscription.remove(); };
  }, [activeIndex, count, focused, reduced, width]);

  const pause = () => { resumeAt.current = Date.now() + 12000; };
  const select = (next: number) => {
    pause();
    if (next === activeIndex) return;
    target.current = next;
    pager.current?.scrollTo({ x: next * width, animated: !reduced });
    setIndex(next);
    void tapLight();
  };
  if (!active) return null;

  const card = (item: SmartInsight) => (
    <SingleRowPanel
      icon={item.id === 'commute' ? 'layers' : item.id === 'rain' ? 'umbrella' : item.id === 'air' ? 'air' : 'thermometer'}
      title={item.title} sub={item.detail} onPress={() => { pause(); onAction(item); }}
    />
  );
  if (count === 1) return card(active);
  return (
    <View style={{ marginHorizontal: -gutter }} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 ? <ScrollView ref={pager} horizontal pagingEnabled directionalLockEnabled
        style={{ marginVertical: -gutter }} showsHorizontalScrollIndicator={false} scrollsToTop={false}
        onTouchStart={() => { resumeAt.current = Infinity; }} onTouchEnd={pause} onTouchCancel={pause}
        onScrollBeginDrag={() => { target.current = null; }}
        onScrollEndDrag={pause}
        onContentSizeChange={() => pager.current?.scrollTo({ x: activeIndex * width, animated: false })}
        onMomentumScrollEnd={event => {
          const page = Math.max(0, Math.min(count - 1, Math.round(event.nativeEvent.contentOffset.x / width)));
          if (target.current !== null && page !== target.current) return;
          target.current = null;
          setIndex(page);
        }}>
        {items.map((item, i) => (
          <View key={item.id} style={{ width, padding: gutter, justifyContent: 'center' }}
            accessibilityElementsHidden={i !== activeIndex} importantForAccessibility={i === activeIndex ? 'auto' : 'no-hide-descendants'}>
            {card(item)}
          </View>
        ))}
      </ScrollView> : <View style={{ paddingHorizontal: gutter }}>{card(active)}</View>}
      <View accessibilityLabel={`${active.eyebrow}，第 ${activeIndex + 1} 张，共 ${items.length} 张`} style={{ flexDirection: 'row', justifyContent: 'center', gap: 0, marginTop: -4, marginBottom: -10 }}>
        {items.map((item, itemIndex) => (
          <CarouselDot
            key={item.id}
            label={`查看${item.eyebrow}`}
            selected={itemIndex === activeIndex}
            onPress={() => select(itemIndex)}
          />
        ))}
      </View>
    </View>
  );
}
