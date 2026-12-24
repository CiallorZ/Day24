/**
 * 排版令牌 → React Native TextStyle。
 *
 * ⚠️ RN 不解析 CSS 字体栈：`-apple-system, …` 这种写法在 RN 里是无效的。
 * 系统字体就是「不设 fontFamily」：iOS 得到 SF Pro + PingFang SC，Android 得到 Roboto + Noto Sans CJK。
 * 这正是 Native 风格要的（docs/03 §3）。
 */
import type { TextStyle, FontVariant } from 'react-native';
import { type as scale } from './tokens';

export type TypeRole = keyof typeof scale.roles;

/** 字号 / 字重 / 字距 / 行高；颜色由调用处从 theme 取，避免样式与主题耦合 */
export function font(role: TypeRole): TextStyle {
  const r = scale.roles[role];
  return {
    fontSize: r.size,
    // RN 的 fontWeight 是字符串字面量
    fontWeight: String(r.weight) as TextStyle['fontWeight'],
    letterSpacing: r.tracking,
    lineHeight: Math.round(r.size * r.lineHeight),
    includeFontPadding: false,
  };
}

/** 行内数值一律等宽数字（大数字例外，用比例数字更精致） */
export const tabular = (): TextStyle => ({ fontVariant: ['tabular-nums' as FontVariant] });
export const proportional = (): TextStyle => ({ fontVariant: ['proportional-nums' as FontVariant] });

/** 三种大数字规格：size / unit / tracking 必须成对使用 */
export const figureScale = {
  hero: {
    size: scale.roles.heroFigure.size,
    unit: scale.roles.heroUnit.size,
    tracking: scale.roles.heroFigure.tracking,
    weight: '500' as TextStyle['fontWeight'],
    gap: 3,                                   // 数字与单位之间 3pt
    pairGap: scale.roles.heroFigure.size * 0.13, // 两对数字之间 13% 字号
  },
  panel: {
    size: scale.roles.panelFigure.size,
    unit: scale.roles.panelUnit.size,
    tracking: scale.roles.panelFigure.tracking,
    weight: '500' as TextStyle['fontWeight'],
    gap: 3,
    pairGap: scale.roles.panelFigure.size * 0.13,
  },
  tile: {
    size: scale.roles.tileFigure.size,
    unit: scale.roles.tileUnit.size,
    tracking: scale.roles.tileFigure.tracking,
    weight: '500' as TextStyle['fontWeight'],
    gap: 2,
    pairGap: scale.roles.tileFigure.size * 0.13,
  },
} as const;

export type FigureSize = keyof typeof figureScale;
