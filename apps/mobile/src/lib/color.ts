/** 颜色小工具：把 #RRGGBB + alpha 变成 rgba()，Skia / SVG / RN 都吃这一套 */
export function withAlpha(hex: string, alpha: number): string {
  if (hex.startsWith('rgb')) return hex;
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}
