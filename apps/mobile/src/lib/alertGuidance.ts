import type { Alert } from '@day24/contract';

export const alertLevelText = (level: Alert['level']) => ({ blue: '蓝色', yellow: '黄色', orange: '橙色', red: '红色', unknown: '未分级' })[level];

export function alertGuidance(type: string, level: Alert['level']): string[] {
  if (level === 'red' || level === 'orange') return ['尽量减少外出，避开危险区域。', '关注主管部门后续发布，按现场指引行动。', '如处于危险环境，及时联系当地应急部门。'];
  if (/雷|雨|暴|洪|台风/.test(type)) return ['减少户外活动，避开积水与高空坠物。', '出行前确认交通与天气变化。', '持续关注发布台站的后续信息。'];
  return ['留意天气变化，合理安排出行。', '关注发布台站的后续信息。', '如遇危险情况，以现场指引为准。'];
}
