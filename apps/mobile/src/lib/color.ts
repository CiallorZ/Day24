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

/** 把 token 色解析成 0–1 RGB，供 Skia shader uniform 使用。解析失败时回落到白。 */
export function colorToRgb01(color: string): [number, number, number] {
  const raw = color.trim();
  if (raw.startsWith('rgb')) {
    const parts = raw.replace(/rgba?\(/, '').replace(')', '').split(',').map((part) => Number(part.trim()));
    const r = Number.isFinite(parts[0]) ? parts[0]! / 255 : 1;
    const g = Number.isFinite(parts[1]) ? parts[1]! / 255 : 1;
    const b = Number.isFinite(parts[2]) ? parts[2]! / 255 : 1;
    return [r, g, b];
  }
  const h = raw.replace('#', '');
  const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (![r, g, b].every((n) => Number.isFinite(n))) return [1, 1, 1];
  return [r / 255, g / 255, b / 255];
}
