/// <reference types="jest" />
import { alertGuidance } from './alertGuidance';

test('寒冷预警按低温防护给出建议，不套用河道与山口文案', () => {
  const text = alertGuidance('寒冷 寒冷橙色预警', 'orange').join(' ');
  expect(text).toContain('保暖');
  expect(text).not.toMatch(/河边|山口|寒潮|供暖/);
});

test('寒潮与寒冷使用不同强度的防护文案', () => {
  const coldWave = alertGuidance('寒潮 寒潮橙色预警', 'orange').join(' ');
  const cold = alertGuidance('寒冷 寒冷橙色预警', 'orange').join(' ');
  expect(coldWave).toContain('寒潮影响期间');
  expect(cold).not.toContain('寒潮影响期间');
  expect(cold).not.toContain('供暖');
});

test('暴雪优先识别为冰雪预警，不按暴雨处理', () => {
  const text = alertGuidance('暴雪 暴雪红色预警', 'red').join(' ');
  expect(text).toContain('防滑');
  expect(text).not.toMatch(/积水|强降雨/);
});

test.each([
  ['大雾 大雾黄色预警', 'yellow', /能见度|雾灯/],
  ['沙尘 沙尘暴橙色预警', 'orange', /口罩|护目镜/],
  ['雷电 雷电黄色预警', 'yellow', /雷声|室内/],
  ['台风 台风橙色预警', 'orange', /台风|门窗/],
  ['大风 大风蓝色预警', 'blue', /广告牌|高空坠物/],
  ['高温 高温红色预警', 'red', /补水|中暑/],
  ['暴雨 暴雨橙色预警', 'orange', /积水|防汛/],
] as const)('%s 命中对应类型的建议', (type, level, expected) => {
  expect(alertGuidance(type, level).join(' ')).toMatch(expected);
});

test('同类型预警的红蓝级别在行动强度上有区别', () => {
  const red = alertGuidance('暴雨 暴雨红色预警', 'red').join(' ');
  const blue = alertGuidance('暴雨 暴雨蓝色预警', 'blue').join(' ');
  expect(red).toContain('留在室内');
  expect(red).not.toBe(blue);
  expect(blue).toContain('路况');
});

test('纽约 9 条真实预警夹具全部命中对应行动建议，不落通用兜底', () => {
  const fixture = require('../../../../scripts/fixtures/nyc-9-alerts.json') as {
    alerts: Array<{ type: string; title: string; level: 'blue' | 'yellow' | 'orange' | 'red' | 'unknown' }>;
  };
  const general = alertGuidance('未分类事件', 'orange').join(' ');
  expect(fixture.alerts).toHaveLength(9);
  for (const alert of fixture.alerts) {
    expect(alertGuidance(`${alert.type} ${alert.title}`, alert.level).join(' ')).not.toBe(general);
  }
});

test.each([
  ['Flood Advisory', 'blue', /积水|路况/],
  ['Flood Watch', 'orange', /防汛|积水/],
  ['Flash Flood Warning', 'orange', /防汛|积水/],
  ['Coastal Flood Advisory', 'blue', /积水|路况/],
  ['Wind Advisory', 'yellow', /广告牌|高空坠物/],
  ['Heat Advisory', 'yellow', /带水|遮阳/],
  ['Excessive Heat Warning', 'red', /中暑|补水/],
  ['Winter Storm Warning', 'orange', /防滑|交通/],
  ['Blizzard Warning', 'red', /防滑/],
  ['Extreme Cold Warning', 'orange', /保暖|通风/],
  ['Cold Weather Advisory', 'yellow', /多加一层|保暖/],
  ['Severe Thunderstorm Warning', 'orange', /雷|室内/],
  ['Dust Storm Warning', 'orange', /口罩|护目镜/],
  ['Dense Smoke Advisory', 'yellow', /口罩|能见度/],
  ['Red Flag Warning', 'orange', /野外用火|禁火/],
  ['Tornado Warning', 'red', /地下室|无窗/],
] as const)('英文 NWS 事件 %s 命中对应建议', (type, level, expected) => {
  expect(alertGuidance(type, level).join(' ')).toMatch(expected);
});

test('英文事件大小写无关，复合预警按最高风险类型优先', () => {
  expect(alertGuidance('FLOOD WATCH', 'orange').join(' ')).toMatch(/防汛|积水/);
  const compound = alertGuidance('Winter Storm Warning and Wind Advisory', 'orange').join(' ');
  expect(compound).toContain('防滑');
  expect(compound).not.toContain('广告牌');
});

test('中文洪水类预警不会落回通用建议', () => {
  expect(alertGuidance('洪水关注 洪水关注橙色预警', 'orange').join(' ')).toMatch(/防汛|积水/);
  expect(alertGuidance('山洪警报 山洪警报橙色预警', 'orange').join(' ')).toMatch(/防汛|积水/);
});
