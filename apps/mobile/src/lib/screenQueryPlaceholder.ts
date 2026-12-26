/**
 * 单位或 AQI 标准切换时只改变展示口径，城市与时间窗口不变。
 * 复用上一份 ScreenBundle 作为占位数据，避免整页骨架闪烁；城市切换时绝不复用。
 */
export function canReuseScreenPlaceholder(previousKey: unknown, nextKey: unknown): boolean {
  if (!Array.isArray(previousKey) || !Array.isArray(nextKey)) return false;
  if (previousKey.length < 8 || nextKey.length < 8) return false;
  if (previousKey[0] !== 'screen' || nextKey[0] !== 'screen') return false;

  // 0 标识、1 城市 ID、2-3 取整坐标、6 小时窗口、7 天窗口；忽略 4 单位和 5 AQI 标准。
  for (const index of [0, 1, 2, 3, 6, 7]) {
    if (!Object.is(previousKey[index], nextKey[index])) return false;
  }

  const previousMock = previousKey[8] === 'mock';
  const nextMock = nextKey[8] === 'mock';
  if (previousMock !== nextMock) return false;
  if (previousMock) {
    if (previousKey.length !== nextKey.length) return false;
    for (let index = 8; index < previousKey.length; index += 1) {
      if (!Object.is(previousKey[index], nextKey[index])) return false;
    }
  }
  return true;
}
