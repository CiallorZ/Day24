export function hourAtX(x: number, width: number, count: number) {
  const ratio = (x - 10) / Math.max(1, width - 20);
  return Math.round(Math.max(0, Math.min(1, ratio)) * (count - 1));
}

export function hourTicks(count: number, width: number, fontScale: number, hour12: boolean) {
  const capacity = Math.floor(width / ((hour12 ? 94 : 60) * Math.max(1, fontScale)));
  const size = Math.min(count, capacity, 5);
  if (size < 2) return [];
  if (count === 24 && size === 5) return [0, 6, 12, 18, 23];
  return Array.from({ length: size }, (_, i) => Math.round(i * (count - 1) / (size - 1)));
}
