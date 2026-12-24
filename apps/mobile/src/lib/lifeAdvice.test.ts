/// <reference types="jest" />
import { lifeAdvice } from './lifeAdvice';

describe('lifeAdvice', () => {
  it('把“较不适宜”判为不适合洗车', () => {
    expect(lifeAdvice({ key: 'carWashing', index: '3', description: '较不适宜' })).toContain('不太适合洗车');
  });

  it('保留“适宜”的正向建议', () => {
    expect(lifeAdvice({ key: 'carWashing', index: '2', description: '较适宜' })).toContain('想洗车可以安排');
  });

  it('把“不易发”判为感冒风险不高', () => {
    const advice = lifeAdvice({ key: 'coldRisk', index: '1', description: '不易发' });
    expect(advice).toContain('风险不高');
    expect(advice).not.toContain('偏高');
  });

  it('区分“较易发”和“易发”', () => {
    expect(lifeAdvice({ key: 'coldRisk', index: '2', description: '较易发' })).toContain('天气变化有点大');
    expect(lifeAdvice({ key: 'coldRisk', index: '3', description: '易发' })).toContain('风险偏高');
  });

  it('不把上游原始分值带进建议文案', () => {
    expect(lifeAdvice({ key: 'dressing', index: '2', description: '很热' })).not.toContain('2');
  });
});
