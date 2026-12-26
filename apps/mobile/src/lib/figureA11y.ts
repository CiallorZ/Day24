export const FIGURE_MAX_FONT_SCALE = 1.25;

export function shouldAnimateCountUp(reducedMotion: boolean): boolean {
  return !reducedMotion;
}

/** 400ms 缓出：从当前显示值接近新值，避免数值更新时短暂闪回 0。 */
export function countUpFrame(from: number, to: number, progress: number): number {
  const t = Math.min(1, Math.max(0, progress));
  const eased = 1 - Math.pow(1 - t, 3);
  return Math.round(from + (to - from) * eased);
}
