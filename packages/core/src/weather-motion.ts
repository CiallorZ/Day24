/** Repeatable normalized positions for composited weather particles. */
export function weatherParticles(count: number, seed: number) {
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  return Array.from({ length: count }, (_, index) => ({
    x: (index + random()) / count,
    y: random(),
    size: 0.5 + random() * 0.5,
  }));
}
