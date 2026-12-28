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
uniform float4 touch;

half4 main(float2 xy) {
  float2 halfSize = max(size * 0.5, float2(0.5));
  float2 p = xy - halfSize;
  float r = clamp(radius, 0.0, min(halfSize.x, halfSize.y));
  float2 q = abs(p) - halfSize + float2(r);
  float2 corner = max(q, float2(0.0));
  float len = length(corner);
  float d = min(max(q.x, q.y), 0.0) + len - r;
  if (d >= 0.65) return half4(0.0);

  float veil = 0.021 * veilBoost * mix(1.0, 0.78, dark);
  float spot = 0.0;
  if (touch.z > 0.0) {
    float2 delta = (xy - touch.xy) / max(touch.w, 1.0);
    spot = touch.z * (1.0 - smoothstep(0.0, 1.0, dot(delta, delta)));
  }
  float alpha = veil + spot * 0.14;
  float3 rgb = veilTint * veil + mix(chromaWarm, veilTint, 0.65) * (spot * 0.14);
  if (d < -5.0) return half4(rgb, alpha);

  // 圆角与直边共用外法线。左上主光和右下反光沿弧线收束。
  float2 axis = q.x > q.y ? float2(1.0, 0.0) : float2(0.0, 1.0);
  float2 n = sign(p) * (len > 0.001 ? corner / max(len, 0.001) : axis);
  float facing = dot(n, float2(-0.6, -0.8));
  float key = max(facing, 0.0);
  float bounce = max(-facing, 0.0);
  float edge = max(0.0, -d);
  float rim = 1.0 - smoothstep(0.12, 1.28, edge);
  float shoulder = smoothstep(0.2, 1.1, edge) * (1.0 - smoothstep(1.1, 4.8, edge));
  float spec = rim * (0.10 + 0.65 * key * key + 0.40 * bounce * bounce + 0.32 * spot);
  float lift = min(1.0, (spec + shoulder * (0.11 * key + 0.12 * spot)) * shine);
  float band = shoulder * (0.045 + bounce * 0.08);
  float3 prism = mix(chromaCool, chromaWarm, 0.5 + 0.5 * facing);
  rgb = rgb * (1.0 - band) + prism * band;
  alpha = alpha * (1.0 - band) + band;
  rgb = mix(rgb, veilTint, lift);
  alpha = mix(alpha, 1.0, lift);
  return half4(rgb, alpha) * half(1.0 - smoothstep(-0.65, 0.65, d));
}
`;
