/// <reference types="jest" />
import type { BffDiagnostic } from '@/data/providers/bff';
import { weatherErrorDetail } from './weatherErrorCopy';

const failure = (patch: Partial<BffDiagnostic>): BffDiagnostic => ({
  stage: 'fetch',
  host: 'api.example.com',
  path: '/v1/screen',
  attempt: 1,
  totalAttempts: 1,
  elapsedMs: 12,
  timedOut: false,
  callerAborted: false,
  ...patch,
});

test('按诊断阶段给出网络、服务与数据响应文案', () => {
  expect(weatherErrorDetail(new TypeError('Network request failed'), failure({}))).toContain('网络连接失败');
  expect(weatherErrorDetail(new Error('bff 503'), failure({ stage: 'http', status: 503, errorType: 'BffHttpError' }))).toBe('服务暂不可用，请稍后重试。');
  expect(weatherErrorDetail(new SyntaxError('bad json'), failure({ stage: 'json', errorType: 'SyntaxError' }))).toBe('数据响应异常，请稍后重试。');
  expect(weatherErrorDetail(new Error('zod'), failure({ stage: 'zod', errorType: 'ZodError' }))).toBe('数据响应异常，请稍后重试。');
});

test('超时与调用方取消优先于普通网络失败', () => {
  expect(weatherErrorDetail(new Error('aborted'), failure({ timedOut: true, errorType: 'AbortError' }))).toBe('请求超时，请检查网络后重试。');
  expect(weatherErrorDetail(new Error('aborted'), failure({ timedOut: true, callerAborted: true }))).toBe('请求已取消，请重新加载。');
});

test('缺少诊断时仍能从原始错误类型得到克制文案', () => {
  expect(weatherErrorDetail(new TypeError('Network request failed'), null)).toBe('网络连接失败，请检查网络后重试。');
  expect(weatherErrorDetail(new Error('bff 502'), null)).toBe('服务暂不可用，请稍后重试。');
  expect(weatherErrorDetail(Object.assign(new Error('invalid response'), { name: 'ZodError' }), null)).toBe('数据响应异常，请稍后重试。');
  expect(weatherErrorDetail(new Error('unknown'), null)).toBe('请检查网络连接，或稍后重试。');
});
