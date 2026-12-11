import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

interface PaginationBarProps {
  page: number
  totalPages: number
  totalItems: number
  onPageChange: (page: number) => void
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

export function PaginationBar({ page, totalPages, totalItems, onPageChange }: PaginationBarProps) {
  if (totalPages <= 1) return null
  const numbers = buildPageNumbers(page, totalPages)

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
      <span className="text-[11px] text-muted-foreground tabular-nums">
        共 {totalItems} 项 · 第 {page} / {totalPages} 页
      </span>

      <div className="flex items-center gap-0.5 rounded-full border border-border/70 bg-card p-1 shadow-xs">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="flex size-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
        >
          <ChevronLeft className="size-4" />
        </button>

        {numbers.map((item, idx) =>
          item === 'ellipsis' ? (
            <span
              key={`el-${idx}`}
              className="flex size-7 items-center justify-center text-[11px] text-muted-foreground"
            >
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              onClick={() => onPageChange(item)}
              className={cn(
                'flex size-7 cursor-pointer items-center justify-center rounded-full text-[11px] font-medium tabular-nums transition-all',
                item === page
                  ? 'bg-primary text-primary-foreground shadow-xs'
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
          className="flex size-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  )
}
