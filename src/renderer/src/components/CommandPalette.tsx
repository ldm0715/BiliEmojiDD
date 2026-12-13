import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowRight,
  Dices,
  Download,
  FolderOpen,
  Hash,
  Home,
  Moon,
  Radio,
  Search,
  Settings,
  Smile,
  Sparkles,
  Sun
} from 'lucide-react'
import { toast } from 'sonner'
import type { AppPage } from '@shared/types'
import type { NavigationIntentPayload } from '@/types/navigation'
import { errorMessage } from '@/lib/format'
import { cn } from '@/lib/utils'

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onNavigate: (page: AppPage) => void
  onIntent: (intent: NavigationIntentPayload) => void
  isDark: boolean
  onToggleTheme: () => void
  downloadDir?: string
  queueCount: number
}

interface CommandItem {
  id: string
  group: string
  label: string
  hint?: string
  icon: ReactNode
  keywords?: string
  run: () => void
}

export function CommandPalette({
  open,
  onOpenChange,
  onNavigate,
  onIntent,
  isDark,
  onToggleTheme,
  downloadDir,
  queueCount
}: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setActiveIdx(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  const trimmed = query.trim()
  const isDigits = /^\d+$/.test(trimmed)

  const items = useMemo<CommandItem[]>(() => {
    const closeAnd = (fn: () => void) => () => {
      onOpenChange(false)
      fn()
    }

    const dynamicActions: CommandItem[] = []
    if (trimmed) {
      if (isDigits) {
        dynamicActions.push({
          id: 'jump-emoji-id',
          group: '直达查询',
          label: `按 ID 查询表情包 #${trimmed}`,
          hint: '免登录',
          icon: <Hash className="size-4 text-primary" />,
          run: closeAnd(() => onIntent({ page: 'emoji', tab: 'id', query: trimmed }))
        })
        dynamicActions.push({
          id: 'jump-live-room',
          group: '直达查询',
          label: `获取直播间 ${trimmed} 专属表情`,
          hint: '直播间',
          icon: <Radio className="size-4 text-brand-blue" />,
          run: closeAnd(() => onIntent({ page: 'emoji', tab: 'live', query: trimmed }))
        })
      }
      dynamicActions.push({
        id: 'jump-dress-search',
        group: '直达查询',
        label: `搜索收藏集「${trimmed}」`,
        hint: '收藏集',
        icon: <Sparkles className="size-4 text-brand-blue" />,
        run: closeAnd(() => onIntent({ page: 'dress', query: trimmed }))
      })
      dynamicActions.push({
        id: 'jump-emoji-filter',
        group: '直达查询',
        label: `在全部表情包中过滤「${trimmed}」`,
        hint: '表情包库',
        icon: <Smile className="size-4 text-primary" />,
        run: closeAnd(() => onIntent({ page: 'emoji', tab: 'all', query: trimmed }))
      })
    }

    const baseItems: CommandItem[] = [
      {
        id: 'nav-home',
        group: '页面切换',
        label: '工作台',
        hint: '概览与快捷启动',
        keywords: 'home zhuye gongzuotai',
        icon: <Home className="size-4" />,
        run: closeAnd(() => onNavigate('home'))
      },
      {
        id: 'nav-emoji',
        group: '页面切换',
        label: '表情包库',
        hint: '全量表情 / ID 查询 / 直播间',
        keywords: 'emoji biaoqingbao',
        icon: <Smile className="size-4" />,
        run: closeAnd(() => onNavigate('emoji'))
      },
      {
        id: 'nav-dress',
        group: '页面切换',
        label: '收藏集',
        hint: '装扮卡片与动态视频',
        keywords: 'dress shoucangji zhuangban',
        icon: <Sparkles className="size-4" />,
        run: closeAnd(() => onNavigate('dress'))
      },
      {
        id: 'nav-gacha',
        group: '页面切换',
        label: '抽卡模拟',
        hint: '实体拆包与战绩图鉴',
        keywords: 'gacha chouka moni kabao',
        icon: <Dices className="size-4" />,
        run: closeAnd(() => onNavigate('gacha'))
      },
      {
        id: 'nav-download',
        group: '页面切换',
        label: '下载队列',
        hint: queueCount > 0 ? `${queueCount} 项待下载` : '批量下载管理',
        keywords: 'download xiazai duilie',
        icon: <Download className="size-4" />,
        run: closeAnd(() => onNavigate('download'))
      },
      {
        id: 'nav-setting',
        group: '页面切换',
        label: '偏好设置',
        hint: '账号 / 代理 / 缓存 / 外观',
        keywords: 'setting shezhi',
        icon: <Settings className="size-4" />,
        run: closeAnd(() => onNavigate('setting'))
      },
      {
        id: 'act-theme',
        group: '快捷操作',
        label: isDark ? '切换到浅色模式' : '切换到深色模式',
        keywords: 'theme dark light zhuti',
        icon: isDark ? <Sun className="size-4" /> : <Moon className="size-4" />,
        run: closeAnd(onToggleTheme)
      }
    ]

    if (downloadDir) {
      baseItems.push({
        id: 'act-open-dir',
        group: '快捷操作',
        label: '打开默认下载目录',
        hint: downloadDir,
        keywords: 'folder dir mulu wenjianjia',
        icon: <FolderOpen className="size-4" />,
        run: closeAnd(() => {
          void window.api
            .openPath(downloadDir)
            .catch((err) => toast.error(errorMessage(err, '打开目录失败')))
        })
      })
    }

    if (!trimmed) return baseItems

    const kw = trimmed.toLowerCase()
    const matchedBase = baseItems.filter(
      (it) =>
        it.label.toLowerCase().includes(kw) ||
        it.hint?.toLowerCase().includes(kw) ||
        it.keywords?.toLowerCase().includes(kw)
    )
    return [...dynamicActions, ...matchedBase]
  }, [
    trimmed,
    isDigits,
    onOpenChange,
    onIntent,
    onNavigate,
    isDark,
    onToggleTheme,
    downloadDir,
    queueCount
  ])

  useEffect(() => {
    setActiveIdx(0)
  }, [trimmed])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onOpenChange(false)
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveIdx((i) => (items.length > 0 ? (i + 1) % items.length : 0))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveIdx((i) => (items.length > 0 ? (i - 1 + items.length) % items.length : 0))
      } else if (e.key === 'Enter' && items[activeIdx]) {
        e.preventDefault()
        items[activeIdx].run()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, items, activeIdx, onOpenChange])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          onClick={() => onOpenChange(false)}
          className="app-no-drag fixed inset-0 z-[100] flex items-start justify-center bg-black/55 px-4 pt-[clamp(48px,12vh,140px)] pb-6"
        >
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[min(76vh,680px)] w-full max-w-[clamp(512px,46vw,740px)] flex-col overflow-hidden rounded-2xl border border-border/90 bg-popover shadow-float"
          >
            <div className="flex shrink-0 items-center gap-2.5 border-b border-border/70 px-4 py-3">
              <Search className="size-4 shrink-0 text-muted-foreground" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="输入关键词搜索收藏集 / 表情包，或输入纯数字 ID / 房间号…"
                className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/65"
              />
              <kbd className="rounded-md border border-border/80 bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                Esc
              </kbd>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
              {items.map((item, idx) => {
                const active = idx === activeIdx
                const prevGroup = idx > 0 ? items[idx - 1].group : null
                const showGroup = item.group !== prevGroup

                return (
                  <div key={item.id}>
                    {showGroup && (
                      <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold tracking-wider text-muted-foreground/80 uppercase">
                        {item.group}
                      </div>
                    )}
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIdx(idx)}
                      onClick={item.run}
                      className={cn(
                        'flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] transition-colors',
                        active
                          ? 'bg-primary/12 text-foreground'
                          : 'text-foreground/85 hover:bg-muted/60'
                      )}
                    >
                      <span className="flex size-7.5 shrink-0 items-center justify-center rounded-lg bg-muted/60 text-muted-foreground">
                        {item.icon}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
                      {item.hint && (
                        <span className="max-w-[40%] truncate text-xs text-muted-foreground">
                          {item.hint}
                        </span>
                      )}
                      {active && <ArrowRight className="size-3.5 shrink-0 text-primary" />}
                    </button>
                  </div>
                )
              })}
            </div>

            <div className="flex shrink-0 items-center justify-between border-t border-border/60 bg-muted/25 px-4 py-2 text-[11px] text-muted-foreground">
              <span>↑↓ 选择 · Enter 执行</span>
              <span>随时按 Ctrl+K 唤起</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
