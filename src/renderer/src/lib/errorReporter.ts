import type { RendererErrorReport } from '@shared/types'

let installed = false

export function reportRendererError(report: RendererErrorReport): void {
  try {
    void window.api?.reportRendererError(report).catch(() => undefined)
  } catch {
    // 忽略上报自身的异常，避免递归触发
  }
}

/**
 * 安装渲染进程全局未捕获错误监听器，将异常转发到主进程统一脱敏落盘。
 */
export function installGlobalErrorHandlers(): void {
  if (installed) return
  installed = true

  window.addEventListener('error', (event) => {
    const err = event.error instanceof Error ? event.error : null
    reportRendererError({
      source: 'window.error',
      message: err?.message || event.message || '未捕获前端错误',
      stack: err?.stack
    })
  })

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason
    if (reason instanceof Error) {
      reportRendererError({
        source: 'unhandledrejection',
        message: reason.message || reason.name || '未处理 Promise 拒绝',
        stack: reason.stack
      })
    } else {
      reportRendererError({
        source: 'unhandledrejection',
        message: typeof reason === 'string' ? reason : String(reason ?? '未处理 Promise 拒绝')
      })
    }
  })
}
