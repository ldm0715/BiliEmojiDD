import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

interface PaginationBarProps {
  page: number
  totalPages: number
  totalItems: number
  onPageChange: (page: number) => void
  compact?: boolean
  className?: string
  leftExtra?: React.ReactNode
}

function buildPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1)
  }
  const pages: Array<number | 'ellipsis'> = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)

  if (start > 2) pages.push('ellipsis')
  for (let p = start; p <= end; p += 1) pages.push(p)
  if (end < total - 1) pages.push('ellipsis')
  pages.push(total)
  return pages
}

/**
 * 底部状态分页栏：
 * - 常规宽屏：左侧统计 + 右侧完整页码条
 * - 紧凑模式（分栏窄侧栏）：单行 `< 第 X / Y 页 >`，避免页码挤压换行
 */
export function PaginationBar({
  page,
  totalPages,
  totalItems,
  onPageChange,
  compact = false,
  className,
  leftExtra
}: PaginationBarProps) {
  if (compact) {
    return (
      <div
        className={cn(
          'flex h-10 shrink-0 items-center justify-between gap-2 border-t border-border/60 bg-surface/85 px-2.5 text-[11px] text-muted-foreground backdrop-blur-md',
          className
        )}
      >
        <span className="truncate tabular-nums">共 {totalItems}</span>

        {totalPages > 1 && (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              title="上一页"
              className="flex size-6.5 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
            >
              <ChevronLeft className="size-3.5" />
            </button>
            <span className="min-w-[44px] text-center font-medium text-foreground tabular-nums">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              title="下一页"
              className="flex size-6.5 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
            >
              <ChevronRight className="size-3.5" />
            </button>
          </div>
        )}
      </div>
    )
  }

  const numbers = buildPageNumbers(page, totalPages)

  return (
    <div
      className={cn(
        'flex h-10 shrink-0 items-center justify-between gap-3 border-t border-border/60 bg-surface/80 px-4 text-[11px] text-muted-foreground backdrop-blur-md',
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-3 whitespace-nowrap tabular-nums">
        <span>共 {totalItems} 项</span>
        {totalPages > 1 && (
          <span className="text-muted-foreground/75">
            第 {page} / {totalPages} 页
          </span>
        )}
        {leftExtra}
      </div>

      {totalPages > 1 && (
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            title="上一页"
            className="flex size-6.5 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
          >
            <ChevronLeft className="size-3.5" />
          </button>

          {numbers.map((item, idx) =>
            item === 'ellipsis' ? (
              <span
                key={`el-${idx}`}
                className="flex size-6.5 items-center justify-center text-[11px] text-muted-foreground"
              >
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => onPageChange(item)}
                className={cn(
                  'flex h-6.5 min-w-6.5 cursor-pointer items-center justify-center rounded-md px-1.5 text-[11px] font-medium whitespace-nowrap tabular-nums transition-colors',
                  item === page
                    ? 'bg-primary text-primary-foreground shadow-2xs'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                {item}
              </button>
            )
          )}

          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            title="下一页"
            className="flex size-6.5 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
          >
            <ChevronRight className="size-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}
