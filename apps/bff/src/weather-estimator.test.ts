import assert from 'node:assert/strict';
import { test } from 'node:test';
import { robustEstimate } from './weather-estimator.js';

const samples = [20, 21, 55].map((value, index) => ({ source: `source-${index}`, value, weight: 1 }));

test('多源融合剔除离群值并保留一致来源', () => {
  const result = robustEstimate(samples, 3)!;
  assert.equal(result.value, 20.5);
  assert.deepEqual(result.rejected, ['source-2']);
  assert.equal(result.sampleCount, 3);
});

test('双源严重分歧保留高可信来源，不平均异常天气', () => {
  const result = robustEstimate([
    { source: 'observation', value: 20, weight: 1 },
    { source: 'model', value: 28, weight: 0.65 },
  ], 3)!;
  assert.equal(result.value, 20);
  assert.deepEqual(result.rejected, ['model']);
});

test('正常多源分歧按可靠性加权', () => {
  const result = robustEstimate([
    { source: 'a', value: 20, weight: 1 },
    { source: 'b', value: 22, weight: 0.5 },
    { source: 'c', value: 21, weight: 0.75 },
  ], 3)!;
  assert.ok(Math.abs(result.value - 20.77777777777778) < 1e-9);
  assert.deepEqual(result.rejected, []);
});

test('高权重离群值不能把自己设成中心', () => {
  const result = robustEstimate([
    { source: 'local-a', value: 10, weight: 0.35 },
    { source: 'local-b', value: 11, weight: 0.3 },
    { source: 'official-wild', value: 40, weight: 1 },
  ], 3)!;
  assert.deepEqual(result.rejected, ['official-wild']);
  assert.ok(result.value > 10 && result.value < 11);
});
test('非法数值不参与估计，空输入没有伪造回退值', () => {
  assert.equal(robustEstimate([{ source: 'bad', value: Number.NaN, weight: 1 }], 3), null);
  assert.equal(robustEstimate([], 3), null);
});
