/**
 * 阴影：CSS 的 `0 10 30 rgba(17,17,19,0.07)` 在 RN 里必须拆成四个字段。
 * 这个文件是唯一允许出现「阴影数字」的地方 —— 数字全部从 tokens 的 elevation 字符串解析，
 * 规则同一条：源码里不手写设计值。
 *
 * 规范要求：暗色下阴影消失（光只来自 glow），所以 dark 时 opacity 归零。
 */
import { Platform, type ViewStyle } from 'react-native';
import { elevation } from './tokens';
import { withAlpha } from '@/lib/color';

type Shadow = Pick<ViewStyle, 'shadowColor' | 'shadowOpacity' | 'shadowRadius' | 'shadowOffset' | 'boxShadow'>;

function parse(css: string): { y: number; blur: number; alpha: number } {
  const m = /^(-?\d+)\s+(-?\d+)\s+(\d+)\s+rgba\(([^)]+)\)/.exec(css.trim());
  if (!m) return { y: 0, blur: 0, alpha: 0 };
  const alpha = Number(m[4]!.split(',')[3] ?? 0);
  return { y: Number(m[2]), blur: Number(m[3]), alpha: Number.isFinite(alpha) ? alpha : 0 };
}

const GLASS = parse(elevation.glass);
const CHIP = parse(elevation.raisedChip);

/** 玻璃面板 / 浮空 chrome 的柔和阴影 */
export function glassShadow(color: string, dark = false): Shadow {
  if (Platform.OS === 'android') {
    return { boxShadow: dark ? [] : [{ offsetX: 0, offsetY: GLASS.y, blurRadius: GLASS.blur, color: withAlpha(color, GLASS.alpha) }] };
  }
  return {
    shadowColor: color,
    shadowOpacity: dark ? 0 : GLASS.alpha,
    shadowRadius: GLASS.blur,
    shadowOffset: { width: 0, height: GLASS.y },
  };
}

/** 分段控件里那颗药丸的小阴影 */
export function chipShadow(color: string, dark = false): Shadow {
  if (Platform.OS === 'android') {
    return { boxShadow: dark ? [] : [{ offsetX: 0, offsetY: CHIP.y, blurRadius: CHIP.blur, color: withAlpha(color, CHIP.alpha) }] };
  }
  return {
    shadowColor: color,
    shadowOpacity: dark ? 0 : CHIP.alpha,
    shadowRadius: CHIP.blur,
    shadowOffset: { width: 0, height: CHIP.y },
  };
}
