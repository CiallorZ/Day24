import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Alert, ScreenBundle } from '@day24/contract';
import { compactAlertDescription, compactScreenBundle, findAlert, SCREEN_ALERT_DESCRIPTION_MAX } from './alert-payload.js';

const alert = (id: string, description: string): Alert => ({
  id,
  title: 'Flood Advisory',
  level: 'blue',
  type: 'Flood',
  issuedAt: '2026-12-24T12:55:00.000Z',
  expiresAt: null,
  source: 'NOAA NWS',
  description,
});

test('短预警正文保持原样，超长正文截到上限并保留省略号', () => {
  assert.equal(compactAlertDescription('短讯'), '短讯');
  const long = 'A'.repeat(SCREEN_ALERT_DESCRIPTION_MAX + 40);
  const compacted = compactAlertDescription(long);
  assert.equal(compacted.endsWith('…'), true);
  assert.ok(compacted.length <= SCREEN_ALERT_DESCRIPTION_MAX + 1);
});

test('一屏 bundle 只压缩预警正文，详情查找仍按 id', () => {
  const bundle = {
    alerts: [alert('a1', 'B'.repeat(SCREEN_ALERT_DESCRIPTION_MAX + 10)), alert('a2', '完整短讯')],
  } as ScreenBundle;
  const compacted = compactScreenBundle(bundle);
  assert.equal(compacted.alerts[0]?.description.endsWith('…'), true);
  assert.equal(compacted.alerts[1]?.description, '完整短讯');
  assert.equal(findAlert(bundle, 'a2')?.description, '完整短讯');
});
