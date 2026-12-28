/**
 * 透明 Modal 无法让 BlurView 跨窗口采样底层页面。
 * Android 12+ 复用原生玻璃模块的 RenderNode/Blur 能力，直接采样主窗口内容；
 * 更低版本返回空视图，由 GlassSurface 的高致密磨砂回退兜底。
 */
import { Platform, StyleSheet, View, type ViewProps } from 'react-native';
import { requireNativeView } from 'expo';
import { canBlurChrome, chromeBlurRadius } from '@/lib/deviceTier';

type NativeBackdropProps = ViewProps & {
  targetTag: number | null;
  panelWidth: number;
  blurRadius: number;
  dark: boolean;
  tintColor: string;
  mode: 'backdrop';
};

const NativeGlassBackdrop = Platform.OS === 'android' && Number(Platform.Version) >= 31 && canBlurChrome()
  ? requireNativeView<NativeBackdropProps>('Day24Glass')
  : null;

export const supportsNativeBackdrop = NativeGlassBackdrop !== null;

export function GlassBackdrop({
  targetTag,
  dark,
  tintColor,
  fallbackColor,
}: {
  targetTag: number | null;
  dark: boolean;
  tintColor: string;
  fallbackColor?: string;
}) {
  if (!NativeGlassBackdrop) return null;
  if (targetTag === null) {
    return fallbackColor ? (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: fallbackColor }]} />
    ) : null;
  }
  return (
    <NativeGlassBackdrop
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, fallbackColor ? { backgroundColor: fallbackColor } : null]}
      mode="backdrop"
      targetTag={targetTag}
      panelWidth={0}
      blurRadius={chromeBlurRadius()}
      dark={dark}
      tintColor={tintColor}
    />
  );
}
