import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

interface PaginationBarProps {
  page: number
  totalPages: number
  totalItems: number
  onPageChange: (page: number) => void
  /** 是否还有未加载的后续页（服务端游标分页场景，允许在当前末页继续点下一页加载） */
  hasMore?: boolean
  loading?: boolean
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
  hasMore = false,
  loading = false,
  compact = false,
  className,
  leftExtra
}: PaginationBarProps) {
  const showControls = totalPages > 1 || hasMore
  const canPrev = page > 1 && !loading
  const canNext = (page < totalPages || hasMore) && !loading

  if (compact) {
    return (
      <div
        className={cn(
          'flex h-10 shrink-0 items-center justify-between gap-2 border-t border-border/60 bg-surface px-2.5 text-[11px] text-muted-foreground',
          className
        )}
      >
        <span className="truncate tabular-nums">
          {hasMore ? `本页 ${totalItems}` : `共 ${totalItems}`}
        </span>

        {showControls && (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={!canPrev}
              onClick={() => onPageChange(page - 1)}
              title="上一页"
              className="flex size-6.5 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
            >
              <ChevronLeft className="size-3.5" />
            </button>
            <span className="min-w-[44px] text-center font-medium text-foreground tabular-nums">
              {hasMore ? `第 ${page} 页` : `${page} / ${totalPages}`}
            </span>
            <button
              type="button"
              disabled={!canNext}
              onClick={() => onPageChange(page + 1)}
              title="下一页"
              className="flex size-6.5 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
            >
              {loading ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <ChevronRight className="size-3.5" />
              )}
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
        'flex h-10 shrink-0 items-center justify-between gap-3 border-t border-border/60 bg-surface px-4 text-[11px] text-muted-foreground',
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-3 whitespace-nowrap tabular-nums">
        <span>{hasMore ? `本页 ${totalItems} 项` : `共 ${totalItems} 项`}</span>
        {showControls && (
          <span className="text-muted-foreground/75">
            {hasMore ? `第 ${page} 页` : `第 ${page} / ${totalPages} 页`}
          </span>
        )}
        {leftExtra}
      </div>

      {showControls && (
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            disabled={!canPrev}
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
                disabled={loading}
                onClick={() => onPageChange(item)}
                className={cn(
                  'flex h-6.5 min-w-6.5 cursor-pointer items-center justify-center rounded-md px-1.5 text-[11px] font-medium whitespace-nowrap tabular-nums transition-colors disabled:pointer-events-none disabled:opacity-50',
                  item === page
                    ? 'bg-primary text-primary-foreground shadow-2xs'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                {item}
              </button>
            )
          )}

          {hasMore && (
            <span className="flex size-6.5 items-center justify-center text-[11px] text-muted-foreground">
              …
            </span>
          )}

          <button
            type="button"
            disabled={!canNext}
            onClick={() => onPageChange(page + 1)}
            title="下一页"
            className="flex size-6.5 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
          >
            {loading ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <ChevronRight className="size-3.5" />
            )}
          </button>
        </div>
      )}
    </div>
  )
}
