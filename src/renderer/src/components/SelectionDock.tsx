import { useEffect, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CheckSquare, Square, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface SelectionDockProps {
  count: number
  allSelected?: boolean
  selectAllLabel?: string
  onToggleSelectAll?: () => void
  onClear: () => void
  primaryAction: ReactNode
  secondaryAction?: ReactNode
  className?: string
  /** 存在底部固定条时往上避让 */
  offsetBottom?: boolean
}

/**
 * 桌面级悬浮批量操作岛：选中项 > 0 时从工作区底部浮出，
 * 无论页面滚动到哪一行都可以直接触发批量操作，无需滚回顶部。
 */
export function SelectionDock({
  count,
  allSelected = false,
  selectAllLabel,
  onToggleSelectAll,
  onClear,
  primaryAction,
  secondaryAction,
  className,
  offsetBottom = false
}: SelectionDockProps) {
  useEffect(() => {
    if (count <= 0) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        onClear()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [count, onClear])

  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 460, damping: 34 }}
          className={cn(
            'pointer-events-none fixed inset-x-0 z-30 flex justify-center px-4',
            offsetBottom ? 'bottom-14' : 'bottom-5',
            className
          )}
        >
          <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-border/80 bg-card/95 py-2 pr-2 pl-3.5 shadow-[0_18px_44px_-16px_rgba(0,0,0,0.38)] backdrop-blur-xl dark:border-white/12 dark:bg-card/92">
            <div className="flex items-center gap-2">
              <span className="flex size-5 items-center justify-center rounded-md bg-primary text-[11px] font-bold text-primary-foreground tabular-nums">
                {count}
              </span>
              <span className="text-xs font-medium text-foreground">项已选</span>
            </div>

            <div className="mx-1 h-4 w-px bg-border/80" />

            {onToggleSelectAll && (
              <Button size="xs" variant="ghost" onClick={onToggleSelectAll}>
                {allSelected ? (
                  <CheckSquare className="size-3.5 text-primary" />
                ) : (
                  <Square className="size-3.5" />
                )}
                {selectAllLabel ?? (allSelected ? '取消本页' : '全选本页')}
              </Button>
            )}

            {secondaryAction}

            {primaryAction}

            <button
              type="button"
              onClick={onClear}
              title="取消选择 (Esc)"
              className="flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
