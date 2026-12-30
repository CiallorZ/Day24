/**
 * 外观（Appearance）解析层 —— 组件永远读 `useTheme().c`，不读原始色值。
 * 亮/暗不是两套设计，而是同一个 `ref` 的两份取值（docs/03 §1）。
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { ref, type Appearance } from './tokens';

export type Palette = (typeof ref)[Appearance];
export type Theme = { appearance: Appearance; isDark: boolean; c: Palette };

const themes: Record<Appearance, Theme> = {
  light: { appearance: 'light', isDark: false, c: ref.light },
  dark: { appearance: 'dark', isDark: true, c: ref.dark },
};
const ThemeCtx = createContext<Theme>(themes.light);

export type ThemePreference = Appearance | 'system';

export function ThemeProvider({
  preference = 'system',
  children,
}: {
  preference?: ThemePreference;
  children: ReactNode;
}) {
  const system = useColorScheme();
  const appearance: Appearance = preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference;
  return <ThemeCtx.Provider value={themes[appearance]}>{children}</ThemeCtx.Provider>;
}

export const useTheme = () => useContext(ThemeCtx);

/**
 * 氛围层参数（原型里的 --glow-1 / --mist-a / --ridge-op）。
 * 暗色下暖光减半、山脊降透明度 —— 规范：暗色的光只来自 glow。
 */
export function useAtmosphere() {
  const { isDark } = useTheme();
  return useMemo(
    () =>
      isDark
        ? { glow1: 0.26, glow2: 0.07, glowSoft: 0.16, mist: 0.85, ridge: 0.09 }
        : { glow1: 0.55, glow2: 0.16, glowSoft: 0.34, mist: 0.9, ridge: 0.5 },
    [isDark]
  );
}
