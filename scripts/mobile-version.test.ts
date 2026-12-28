import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('日期和当日迭代序号在应用、构建元数据和工作区中保持一致', () => {
  const read = (file: string) => readFileSync(file, 'utf8');
  const { expo } = JSON.parse(read('apps/mobile/app.json'));
  const gradle = read('apps/mobile/android/app/build.gradle');
  assert.match(expo.version, /^\d{2}\.\d{4}\.[1-9]\d{0,2}$/);
  const [year, monthDay, iteration] = expo.version.split('.');
  const date = '20' + year + '-' + monthDay.slice(0, 2) + '-' + monthDay.slice(2);
  assert.equal(new Date(date).toISOString().slice(0, 10), date);
  const code = year + monthDay + iteration.padStart(3, '0');
  assert.equal(expo.ios.buildNumber, code);
  assert.equal(expo.android.versionCode, Number(code));
  assert.equal(gradle.match(/versionCode\s+(\d+)/)?.[1], code);
  assert.equal(gradle.match(/versionName\s+"([^"]+)"/)?.[1], expo.version);
  for (const file of ['package.json', 'apps/mobile/package.json']) {
    assert.equal(JSON.parse(read(file)).version, expo.version);
  }
});
