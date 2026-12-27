/// <reference types="jest" />
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MAIN_PAGE_ATTRIBUTION, notificationCenterLabel } from './alertCenter';

test('主页面数据源署名保持指定短句', () => {
  expect(MAIN_PAGE_ATTRIBUTION).toBe('部分气象数据来自 彩云天气、和风天气');
  expect(MAIN_PAGE_ATTRIBUTION.includes('融合')).toBe(false);
  expect(MAIN_PAGE_ATTRIBUTION.includes('Open-Meteo')).toBe(false);
});

test('通知中心文案保持简短', () => {
  expect(notificationCenterLabel(0)).toBe('通知中心');
  expect(notificationCenterLabel(1)).toContain('通知中心');
});

const settings = readFileSync(resolve(__dirname, '../features/settings/SettingsScreen.tsx'), 'utf8');
const legal = readFileSync(resolve(__dirname, '../features/legal/LegalScreen.tsx'), 'utf8');
const dataPage = readFileSync(resolve(__dirname, '../../app/debug.tsx'), 'utf8');

test('设置与关于共用数据说明，来源署名只在数据说明页出现一次', () => {
  for (const page of [settings, legal]) {
    expect(page).toMatch(/title="数据说明"[^>]*=> router\.push\('\/debug'\)/);
    expect(page).not.toContain('SourceAttribution');
  }
  expect(settings).not.toContain('数据来源');
  expect(settings).not.toContain('expoConfig?.version');
  expect(legal).toContain('title="版本"');
  expect(dataPage.match(/<SectionLabel>数据来源<\/SectionLabel>/g)).toHaveLength(1);
  expect(dataPage).not.toContain('<SourceAttribution');
  expect(dataPage).toContain('<SourceLogo id={source.id}');
});

test('设置保留关于和法律页面入口，许可页保留数据及开源署名', () => {
  for (const path of ['about', 'licenses', 'terms', 'privacy']) {
    expect(settings).toContain(`router.push('/${path}')`);
  }
  expect(legal).toContain("router.push('/licenses')");
  const licenses = legal.slice(legal.indexOf('  licenses: {'), legal.indexOf('  terms: {'));
  for (const credit of ['彩云天气', '和风天气', 'Open-Meteo', 'MET Norway', 'CC BY 4.0', 'Copernicus', 'NOAA NWS', 'GeoNames', 'ISC License']) {
    expect(licenses).toContain(credit);
  }
});
