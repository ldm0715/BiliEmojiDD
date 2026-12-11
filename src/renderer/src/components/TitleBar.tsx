import { useEffect, useState } from 'react'
import { Copy, Minus, Moon, Smile, Square, Sun, X } from 'lucide-react'
import { cn } from '@/lib/utils'

interface TitleBarProps {
  isDark: boolean
  onToggleTheme: () => void
  version?: string
}

function WindowButton({
  onClick,
  title,
  danger = false,
  children
}: {
  onClick: () => void
  title: string
  danger?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={cn(
        'flex size-8 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150',
        danger
          ? 'hover:bg-destructive hover:text-destructive-foreground'
          : 'hover:bg-muted hover:text-foreground'
      )}
    >
      {children}
    </button>
  )
}

export function TitleBar({ isDark, onToggleTheme, version }: TitleBarProps) {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    void window.api.windowIsMaximized().then(setMaximized)
    return window.api.onWindowMaximizedChange(setMaximized)
  }, [])

  return (
    <header className="app-drag relative z-30 flex h-12 shrink-0 items-center justify-between border-b border-border/60 bg-background/70 px-3 backdrop-blur-xl">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="relative flex size-7 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-brand-secondary text-white shadow-[0_4px_12px_-4px_var(--primary)]">
          <Smile className="size-4" strokeWidth={2.4} />
          <span className="absolute -right-0.5 -bottom-0.5 size-2 rounded-full border border-background bg-brand-blue" />
        </div>
        <span className="truncate text-[13px] font-semibold tracking-tight">
          BiliEmojiDD
        </span>
        <span className="hidden rounded-full border border-border/70 bg-card/70 px-2 py-0.5 text-[10px] text-muted-foreground tabular-nums sm:inline">
          表情收藏册
        </span>
        {version && (
          <span className="hidden rounded-full bg-muted/70 px-2 py-0.5 text-[10px] text-muted-foreground tabular-nums md:inline">
            v{version}
          </span>
        )}
      </div>

      <div className="app-no-drag flex items-center gap-0.5">
        <WindowButton
          onClick={onToggleTheme}
          title={isDark ? '切换到浅色模式' : '切换到深色模式'}
        >
          {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </WindowButton>

        <div className="mx-1.5 h-4 w-px bg-border/80" />

        <WindowButton onClick={() => void window.api.windowMinimize()} title="最小化">
          <Minus className="size-4" />
        </WindowButton>

        <WindowButton
          onClick={() => void window.api.windowToggleMaximize()}
          title={maximized ? '还原' : '最大化'}
        >
          {maximized ? <Copy className="size-3.5" /> : <Square className="size-3.5" />}
        </WindowButton>

        <WindowButton danger onClick={() => void window.api.windowClose()} title="关闭">
          <X className="size-4" />
        </WindowButton>
      </div>
    </header>
  )
}
