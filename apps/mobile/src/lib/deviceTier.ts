/**
 * 设备分级：决定「真玻璃」还是「合成玻璃」。
 * 这是本项目最重要的性能开关（docs/06 §2.2）：
 *   内容面板永远合成玻璃；只有浮空 chrome 在 high 档才开真模糊。
 */
import { Platform } from 'react-native';
import * as Device from 'expo-device';

export type Tier = 'high' | 'mid' | 'low';

let cached: Tier | null = null;

export function deviceTier(): Tier {
  if (cached) return cached;
  cached = compute();
  return cached;
}

function compute(): Tier {
  if (Platform.OS === 'ios') return 'high';               // UIVisualEffectView 由合成器处理
  const api = typeof Platform.Version === 'number' ? Platform.Version : 30;
  const ramGb = (Device.totalMemory ?? 4 * 1024 ** 3) / 1024 ** 3;
  if (api >= 31 && ramGb >= 6) return 'high';             // RenderEffect + 大内存
  if (api >= 29 && ramGb >= 4) return 'mid';
  return 'low';
}

/** 只有浮空 chrome 允许真模糊 */
export const canBlurChrome = () => deviceTier() !== 'low';

/** 模糊半径按档位收敛：高档 24pt，中档 12pt */
export const chromeBlurRadius = () => (deviceTier() === 'high' ? 24 : 12);

/** 测试与远端开关用 */
export function __setTierOverride(t: Tier | null) {
  cached = t;
}
