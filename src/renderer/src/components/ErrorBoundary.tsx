import { Component, type ErrorInfo, type ReactNode } from 'react'
import { reportRendererError } from '@/lib/errorReporter'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
  message: string
}

/**
 * 顶层渲染异常边界：捕获未处理的 React 渲染错误并上报至主进程日志，同时提供恢复入口。
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: ''
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || '页面发生未知异常'
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    reportRendererError({
      source: 'react.boundary',
      message: error.message || String(error),
      stack: error.stack,
      componentStack: info.componentStack || undefined
    })
  }

  private handleReload = (): void => {
    window.location.reload()
  }

  private handleOpenLogs = (): void => {
    void window.api?.openLogDir().catch(() => undefined)
  }

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children
    }

    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center bg-background p-6 text-foreground">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 shadow-sm">
          <div className="space-y-1">
            <h1 className="text-base font-semibold">界面出现异常</h1>
            <p className="text-xs leading-relaxed text-muted-foreground">
              错误详情已自动脱敏并写入本地日志。你可以重新加载界面，或打开日志目录反馈问题。
            </p>
          </div>
          {this.state.message && (
            <pre className="max-h-32 overflow-auto rounded-lg border border-border/70 bg-muted/40 p-3 font-mono text-[11px] break-all whitespace-pre-wrap text-muted-foreground">
              {this.state.message}
            </pre>
          )}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleOpenLogs}
              className="rounded-lg border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-secondary-foreground hover:bg-secondary/80"
            >
              打开日志目录
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
            >
              重新加载
            </button>
          </div>
        </div>
      </div>
    )
  }
}
