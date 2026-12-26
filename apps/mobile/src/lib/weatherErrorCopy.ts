import type { BffDiagnostic } from '@/data/providers/bff';

/** 根据请求阶段与错误本身选择克制的用户文案，技术细节留在「数据说明」。 */
export function weatherErrorDetail(error: unknown, diagnostic?: BffDiagnostic | null): string {
  if (diagnostic) {
    if (diagnostic.callerAborted) return '请求已取消，请重新加载。';
    if (diagnostic.timedOut) return '请求超时，请检查网络后重试。';
    if (diagnostic.stage === 'fetch') return '网络连接失败，请检查网络后重试。';
    if (diagnostic.stage === 'http') {
      if (diagnostic.status === 429) return '请求过于频繁，请稍后重试。';
      if (diagnostic.status !== undefined && diagnostic.status >= 500) return '服务暂不可用，请稍后重试。';
      return '服务暂时无法完成请求，请稍后重试。';
    }
    if (diagnostic.stage === 'json' || diagnostic.stage === 'zod') return '数据响应异常，请稍后重试。';
  }

  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  if (name === 'TimeoutError' || /timeout|timed out|超时/i.test(message)) return '请求超时，请检查网络后重试。';
  if (/^bff 5\d\d$/i.test(message)) return '服务暂不可用，请稍后重试。';
  if (/^bff \d{3}$/i.test(message)) return '服务暂时无法完成请求，请稍后重试。';
  if (name === 'ZodError' || name === 'SyntaxError') return '数据响应异常，请稍后重试。';
  if (name === 'TypeError' || /network request failed|failed to fetch/i.test(message)) return '网络连接失败，请检查网络后重试。';
  return '请检查网络连接，或稍后重试。';
}
