import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/** 触觉只在有意义的三处出现：切 Tab、开弹层、下拉刷新完成 */
export async function tapLight() {
  if (Platform.OS === 'android') return; // 安卓的轻触反馈通常过于廉价，直接不响
  try {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {
    /* 用户关了系统触觉，忽略 */
  }
}

export async function select() {
  if (Platform.OS === 'android') return;
  try {
    await Haptics.selectionAsync();
  } catch {
    /* noop */
  }
}
