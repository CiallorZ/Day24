import type { Alert } from '@day24/contract';

export const alertLevelText = (level: Alert['level']) => ({ blue: '蓝色', yellow: '黄色', orange: '橙色', red: '红色', unknown: '未分级' })[level];

export function alertGuidance(type: string, level: Alert['level']): string[] {
  if (level === 'red' || level === 'orange') return ['能不出门就先别出门，避开河边、山口和临时搭建物。', '留意当地应急部门的最新通知，按现场指引行动。', '如果已经在危险区域，先转移到安全地方，再联系当地应急部门。'];
  if (/雷|雨|暴|洪|台风/.test(type)) return ['雨大时先在室内等一等，避开积水、井盖和广告牌。', '出门前看一眼路况和车次信息，给自己留点余量。', '持续关注发布台站的后续更新。'];
  return ['天气有变化，出门前给自己留五分钟看一眼预报。', '关注发布台站的后续信息。', '遇到危险情况，以现场指引为准。'];
}
