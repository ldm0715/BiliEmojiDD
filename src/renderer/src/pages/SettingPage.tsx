import type { ThemeMode } from '@shared/types'
import { cn } from '@/lib/utils'

interface SettingPageProps {
  themeMode: ThemeMode
  onThemeModeChange: (mode: ThemeMode) => void
}

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string }> = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' }
]

export function SettingPage({ themeMode, onThemeModeChange }: SettingPageProps) {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">设置</h1>
        <p className="text-sm text-muted-foreground">
          账号扫码登录、下载目录、并发数、代理与外观设置将逐步迁移至此处。
        </p>
      </header>

      <section className="rounded-xl border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h2 className="text-sm font-medium">应用主题</h2>
            <p className="text-xs text-muted-foreground">
              使用 CSS 变量瞬时切换浅色与深色模式
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
            {THEME_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onThemeModeChange(opt.value)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  themeMode === opt.value
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
