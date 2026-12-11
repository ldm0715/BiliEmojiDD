import { Clock, X } from 'lucide-react'

interface SearchHistoryChipsProps {
  items: string[]
  onSelect: (query: string) => void
  onRemove: (query: string) => void
  onClear?: () => void
}

export function SearchHistoryChips({
  items,
  onSelect,
  onRemove,
  onClear
}: SearchHistoryChipsProps) {
  if (items.length === 0) return null

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
        <Clock className="size-3" />
        最近
      </span>
      {items.map((query) => (
        <span
          key={query}
          className="inline-flex items-center gap-0.5 rounded-full border border-border/70 bg-muted/50 py-0.5 pr-1 pl-2.5 text-[11px] text-foreground transition-colors hover:border-primary/25 hover:bg-accent"
        >
          <button
            type="button"
            onClick={() => onSelect(query)}
            className="max-w-[160px] cursor-pointer truncate"
          >
            {query}
          </button>
          <button
            type="button"
            onClick={() => onRemove(query)}
            title="删除记录"
            className="flex size-4 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
          >
            <X className="size-2.5" />
          </button>
        </span>
      ))}
      {onClear && items.length > 2 && (
        <button
          type="button"
          onClick={onClear}
          className="ml-1 cursor-pointer text-[11px] text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline"
        >
          清空
        </button>
      )}
    </div>
  )
}
