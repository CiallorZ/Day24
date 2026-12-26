import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toSimplifiedChinese } from './chineseSimplified.js';

test('地名繁体统一转为简体，并保留英文和标点', () => {
  assert.equal(toSimplifiedChinese('倫敦'), '伦敦');
  assert.equal(toSimplifiedChinese('西維吉尼亞州 · 美国'), '西维吉尼亚州 · 美国');
  assert.equal(toSimplifiedChinese('麻薩諸塞州'), '麻萨诸塞州');
  assert.equal(toSimplifiedChinese('紐約市'), '纽约市');
  assert.equal(toSimplifiedChinese('香港特別行政區'), '香港特别行政区');
  assert.equal(toSimplifiedChinese('臺灣'), '台湾');
  assert.equal(toSimplifiedChinese('大阪市'), '大阪市');
  assert.equal(toSimplifiedChinese('London · Ontario'), 'London · Ontario');
  assert.equal(toSimplifiedChinese(''), '');
});
