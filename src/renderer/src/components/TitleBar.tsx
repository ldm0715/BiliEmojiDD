import { memo, useEffect, useState, type MouseEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Copy, Minus, Moon, Search, Square, Sun, X } from 'lucide-react'
import type { AppPage } from '@shared/types'
import type { ThemeTransitionOrigin } from '@/hooks/useTheme'
import { cn } from '@/lib/utils'

const PAGE_LABELS: Record<AppPage, { title: string; subtitle: string }> = {
  home: { title: '工作台', subtitle: '快捷检索与状态总览' },
  emoji: { title: '表情包库', subtitle: '全量检索 · 按 ID 查询 · 直播间' },
  dress: { title: '收藏集', subtitle: '静态卡片与动态视频' },
  gacha: { title: '抽卡模拟', subtitle: '实体拆包 · 官方概率 · 战绩图鉴' },
  download: { title: '下载队列', subtitle: '批量并发落盘管理' },
  setting: { title: '偏好设置', subtitle: '账号 · 代理 · 缓存 · 外观' }
}

interface TitleBarProps {
  activePage: AppPage
  isDark: boolean
  onToggleTheme: (origin?: ThemeTransitionOrigin) => void
  onOpenCommand: () => void
}

function WindowButton({
  onClick,
  title,
  danger = false,
  dataThemeToggle,
  children
}: {
  onClick: (e: MouseEvent<HTMLButtonElement>) => void
  title: string
  danger?: boolean
  dataThemeToggle?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={title}
      data-theme-toggle={dataThemeToggle ? 'true' : undefined}
      onClick={onClick}
      className={cn(
        'flex size-7.5 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150',
        danger
          ? 'hover:bg-destructive hover:text-destructive-foreground'
          : 'hover:bg-muted hover:text-foreground'
      )}
    >
      {children}
    </button>
  )
}

/**
 * 融合式工作区顶栏：替代每个页面重复的巨型 PageHeader，
 * 将上下文标题、全局 Ctrl+K 入口、主题切换与窗口控制紧凑统一在 44px 高度内。
 */
export const TitleBar = memo(function TitleBar({
  activePage,
  isDark,
  onToggleTheme,
  onOpenCommand
}: TitleBarProps) {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    void window.api.windowIsMaximized().then(setMaximized)
    return window.api.onWindowMaximizedChange(setMaximized)
  }, [])

  const meta = PAGE_LABELS[activePage]

  return (
    <header className="app-drag relative z-20 flex h-11 shrink-0 items-center justify-between gap-3 border-b border-border/60 bg-background/95 px-4">
      {/* 左侧当前模块上下文 */}
      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate text-[13px] font-semibold text-foreground">{meta.title}</span>
        <span className="hidden text-xs text-muted-foreground/60 sm:inline">/</span>
        <span className="hidden truncate text-[11px] text-muted-foreground sm:inline">
          {meta.subtitle}
        </span>
      </div>

      {/* 右侧：全局命令入口 + 主题 + 窗口控制 */}
      <div className="app-no-drag flex items-center gap-1">
        <button
          type="button"
          onClick={onOpenCommand}
          title="全局命令与快速直达 (Ctrl+K)"
          className="mr-1 hidden h-7 cursor-pointer items-center gap-2 rounded-lg border border-border/75 bg-card/70 px-2.5 text-[11px] text-muted-foreground transition-colors hover:border-foreground/20 hover:bg-card hover:text-foreground md:inline-flex"
        >
          <Search className="size-3" />
          <span>快速直达…</span>
          <kbd className="rounded bg-muted px-1 py-0.5 font-mono text-[9px] text-muted-foreground">
            Ctrl+K
          </kbd>
        </button>

        <WindowButton
          dataThemeToggle
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            onToggleTheme({
              x: rect.left + rect.width / 2,
              y: rect.bottom - 2
            })
          }}
          title={isDark ? '切换到浅色模式' : '切换到深色模式'}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={isDark ? 'sun' : 'moon'}
              initial={{ opacity: 0, rotate: -60, scale: 0.6 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: 60, scale: 0.6 }}
              transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
              className="flex items-center justify-center"
            >
              {isDark ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
            </motion.span>
          </AnimatePresence>
        </WindowButton>

        <div className="mx-1 h-3.5 w-px bg-border/80" />

        <WindowButton onClick={() => void window.api.windowMinimize()} title="最小化">
          <Minus className="size-3.5" />
        </WindowButton>

        <WindowButton
          onClick={() => void window.api.windowToggleMaximize()}
          title={maximized ? '还原' : '最大化'}
        >
          {maximized ? <Copy className="size-3" /> : <Square className="size-3" />}
        </WindowButton>

        <WindowButton danger onClick={() => void window.api.windowClose()} title="关闭">
          <X className="size-3.5" />
        </WindowButton>
      </div>
    </header>
  )
})
