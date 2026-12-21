/**
 * 图表路径数学：把「数值数组」变成 SVG/Skia 路径字符串。
 * 纯函数 → 有单测 → 曲线在两端（原型 Canvas / App Skia）画出完全相同的结果。
 */
import { extent } from './num.js';

export type Point = readonly [number, number];

export function seriesPoints(
  values: readonly number[],
  w: number,
  h: number,
  padTop: number,
  padBottom: number
): Point[] {
  const { min, max, span } = extent(values);
  const inner = h - padTop - padBottom;
  const n = Math.max(values.length - 1, 1);
  const flat = max === min; // 全天同一度：画在中线，别贴底
  return values.map(
    (v, i) => [(w * i) / n, flat ? padTop + inner / 2 : padTop + inner * (1 - (v - min) / span)] as Point
  );
}

/** Catmull-Rom → 三次贝塞尔，得到平滑曲线（与原型一致） */
export function smoothPath(points: readonly Point[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const [x, y] = points[0]!;
    return `M${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  const p = points;
  let d = `M${p[0]![0].toFixed(2)} ${p[0]![1].toFixed(2)}`;
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[i - 1] ?? p[i]!;
    const p1 = p[i]!;
    const p2 = p[i + 1]!;
    const p3 = p[i + 2] ?? p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C${c1x.toFixed(2)} ${c1y.toFixed(2)} ${c2x.toFixed(2)} ${c2y.toFixed(2)} ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`;
  }
  return d;
}

export function areaPath(points: readonly Point[], w: number, baseY: number): string {
  if (points.length === 0) return '';
  return `${smoothPath(points)}L${w.toFixed(2)} ${baseY.toFixed(2)}L0 ${baseY.toFixed(2)}Z`;
}

/** 在 nowIndex（可含小数）处插值出一个点，并把点数组切开：走过 / 未来 */
export function splitAtNow(
  values: readonly number[],
  nowIndex: number,
  w: number,
  h: number,
  padTop: number,
  padBottom: number
): { past: Point[]; future: Point[]; now: Point; nowValue: number; points: Point[] } {
  const n = values.length;
  const clamped = Math.max(0, Math.min(n - 1, nowIndex));
  const i0 = Math.floor(clamped);
  const i1 = Math.min(i0 + 1, n - 1);
  const t = clamped - i0;

  const pts = seriesPoints(values, w, h, padTop, padBottom);
  // now 点的 x 必须按「第几个点」的真实比例落位，不能因为插入一个点而挤动整条曲线
  const nowX = (w * clamped) / Math.max(n - 1, 1);
  const y0 = pts[i0]?.[1] ?? 0;
  const y1 = pts[i1]?.[1] ?? y0;
  const now: Point = [nowX, y0 + (y1 - y0) * t];

  const nowValue = (values[i0] ?? 0) + ((values[i1] ?? values[i0] ?? 0) - (values[i0] ?? 0)) * t;

  return {
    past: [...pts.slice(0, i0 + 1), now],
    future: [now, ...pts.slice(i1)],
    now,
    nowValue,
    points: [...pts.slice(0, i0 + 1), now, ...pts.slice(i1)],
  };
}

/** 太阳/月亮路径：半圆弧上的点（t: 0..1 → 0..π） */
export function arcPoints(w: number, h: number, steps = 60, lift = 40): Point[] {
  const cy = h - 14;
  const R = (w - 12) / 2;
  const cx = w / 2;
  const out: Point[] = [];
  for (let k = 0; k <= steps; k++) {
    const t = (Math.PI * k) / steps;
    out.push([cx - R * Math.cos(t), cy - Math.sin(t) * (h - lift)]);
  }
  return out;
}

/** 把点数组按 0..1 进度切开，并给出切开处的点 */
export function splitByProgress(points: readonly Point[], progress: number): { past: Point[]; future: Point[]; at: Point } {
  const i = Math.max(0, Math.min(points.length - 1, Math.round((points.length - 1) * progress)));
  return { past: points.slice(0, i + 1), future: points.slice(i), at: points[i]! };
}
