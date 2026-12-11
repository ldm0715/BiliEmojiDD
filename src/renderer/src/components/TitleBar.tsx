import { useEffect, useState } from 'react'
import { Copy, Minus, Moon, Square, Sun, X } from 'lucide-react'
import { cn } from '@/lib/utils'

interface TitleBarProps {
  isDark: boolean
  onToggleTheme: () => void
  version?: string
}

export function TitleBar({ isDark, onToggleTheme, version }: TitleBarProps) {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    void window.api.windowIsMaximized().then(setMaximized)
    return window.api.onWindowMaximizedChange(setMaximized)
  }, [])

  return (
    <header className="app-drag flex h-10 shrink-0 items-center justify-between border-b bg-background/80 px-3 backdrop-blur-md">
      <div className="flex items-center gap-2">
        <div className="flex size-5 items-center justify-center rounded-md bg-primary/15 text-xs font-bold text-primary">
          B
        </div>
        <span className="text-sm font-semibold tracking-tight">BiliEmojiDD</span>
        {version && (
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
            v{version}
          </span>
        )}
      </div>

      <div className="app-no-drag flex items-center gap-0.5">
        <button
          type="button"
          onClick={onToggleTheme}
          title={isDark ? '切换到浅色模式' : '切换到深色模式'}
          className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </button>

        <div className="mx-1 h-4 w-px bg-border" />

        <button
          type="button"
          onClick={() => void window.api.windowMinimize()}
          title="最小化"
          className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <Minus className="size-4" />
        </button>

        <button
          type="button"
          onClick={() => void window.api.windowToggleMaximize()}
          title={maximized ? '还原' : '最大化'}
          className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          {maximized ? <Copy className="size-3.5" /> : <Square className="size-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => void window.api.windowClose()}
          title="关闭"
          className={cn(
            'flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors',
            'hover:bg-destructive hover:text-destructive-foreground'
          )}
        >
          <X className="size-4" />
        </button>
      </div>
    </header>
  )
}
