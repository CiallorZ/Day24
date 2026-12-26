/**
 * Liquid Glass 边缘光学：对照 Amir Mushich 的 veil / bevel / 对角高光模型。
 * 内部只铺极薄面纱，边缘做羽化镜面与轻微色散，避免再叠一层乳白填充。
 */
export const LIQUID_GLASS_SKSL = `
uniform float2 size;
uniform float radius;
uniform float shine;
uniform float dark;
uniform float veilBoost;
uniform float3 veilTint;
uniform float3 chromaWarm;
uniform float3 chromaCool;

float sdRoundBox(float2 p, float2 halfSize, float r) {
  float2 q = abs(p) - halfSize + float2(r);
  return min(max(q.x, q.y), 0.0) + length(max(q, float2(0.0))) - r;
}

half4 main(float2 xy) {
  float2 halfSize = max(size * 0.5, float2(0.5));
  float2 p = xy - halfSize;
  float r = min(max(radius, 0.0), min(halfSize.x, halfSize.y));
  float d = sdRoundBox(p, halfSize, r);
  float aa = 1.0;
  if (d > aa * 1.6) {
    return half4(0.0);
  }
  // Keep the specular rim narrow on charts, sheets and tablet panels.
  float scale = clamp(min(halfSize.x, halfSize.y) * 0.085, 1.0, 2.5);
  float edge = max(0.0, -d / scale);
  float veil = (0.021 + 0.011 * exp(-edge / 16.0)) * max(veilBoost, 0.0);
  float bevel = 0.038 * exp(-edge / 17.0);
  float2 safeHalf = max(halfSize, float2(1.0));
  float diagonal = dot(p / safeHalf, float2(0.5));
  float light = 0.24 + 0.25 * smoothstep(0.05, 0.83, abs(diagonal));
  float rim = 1.0 - smoothstep(0.12 * scale, 0.78 * scale + aa * 0.68, abs(d));
  float spec = clamp(light * rim * shine, 0.0, 1.0);
  float inside = 1.0 - smoothstep(-aa * 0.69, aa * 0.69, d);
  float3 interior = veilTint * (1.0 - bevel);
  float chroma = rim * 0.28;
  float3 prism = mix(chromaCool, chromaWarm, clamp(diagonal * 0.5 + 0.5, 0.0, 1.0));
  float3 rgb = mix(interior, float3(1.0), spec);
  rgb = mix(rgb, prism, chroma * 0.42);
  float veilAlpha = veil * (dark > 0.5 ? 0.78 : 1.0);
  float alpha = inside * clamp(max(veilAlpha, spec * 0.92) + chroma * 0.10, 0.0, 0.55);
  return half4(rgb * alpha, alpha);
}
`;
