export type EstimateSample = { source: string; value: number; weight: number };
export type EstimateResult = {
  value: number;
  spread: number;
  rejected: string[];
  sampleCount: number;
};

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** 多源稳健估计：先检查物理有效性，再用不受单票绑架的中位数剔除离群值。 */
export function robustEstimate(input: EstimateSample[], tolerance: number, anchor?: EstimateSample): EstimateResult | null {
  const samples = input.filter((sample) => Number.isFinite(sample.value) && sample.weight > 0);
  if (!samples.length) return null;
  const spread = Math.max(...samples.map((sample) => sample.value)) - Math.min(...samples.map((sample) => sample.value));
  if (samples.length === 1) return { value: samples[0]!.value, spread: 0, rejected: [], sampleCount: 1 };

  // 足够近且新鲜的站点提供参考中心。只融合与它相符的样本，避免区域模式投票盖过局地实况。
  if (anchor && samples.includes(anchor)) {
    const usable = samples.filter((sample) => Math.abs(sample.value - anchor.value) <= tolerance);
    const weight = usable.reduce((sum, sample) => sum + sample.weight, 0);
    return {
      value: usable.reduce((sum, sample) => sum + sample.value * sample.weight, 0) / weight,
      spread,
      rejected: samples.filter((sample) => !usable.includes(sample)).map((sample) => sample.source),
      sampleCount: samples.length,
    };
  }

  // 双源没有第三个裁判，分歧过大时保留高可信源，避免平均出不存在的天气。
  if (samples.length === 2 && spread > tolerance) {
    const selected = [...samples].sort((a, b) => b.weight - a.weight)[0]!;
    const rejected = samples.filter((sample) => sample !== selected).map((sample) => sample.source);
    return { value: selected.value, spread, rejected, sampleCount: samples.length };
  }

  // 中心不用加权中位数。否则一个权重很高的离群值会把自己设成中心，把其余来源全部留在圈内。
  const center = median(samples.map((sample) => sample.value));
  const deviations = samples.map((sample) => Math.abs(sample.value - center));
  const threshold = Math.max(tolerance, median(deviations) * 3);
  const accepted = samples.filter((sample) => Math.abs(sample.value - center) <= threshold);
  const rejected = samples.filter((sample) => !accepted.includes(sample)).map((sample) => sample.source);
  const usable = accepted.length ? accepted : samples;
  const weight = usable.reduce((sum, sample) => sum + sample.weight, 0);
  const value = usable.reduce((sum, sample) => sum + sample.value * sample.weight, 0) / weight;
  return { value, spread, rejected, sampleCount: samples.length };
}

export const roundEstimate = (value: number) => Math.round(value * 10) / 10;
