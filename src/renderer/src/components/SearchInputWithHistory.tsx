import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Clock, Pin, Search, Users, X } from 'lucide-react'
import type { PinnedSearchItem } from '@shared/types'
import { cn } from '@/lib/utils'

export interface SearchSuggestionItem {
  key: string
  value: string
  label: string
  subLabel?: string
  badge?: string
}

interface SearchInputWithHistoryProps {
  value: string
  onChange: (value: string) => void
  onSubmit?: (value: string) => void
  history: string[]
  onSelectHistory: (value: string) => void
  onRemoveHistory: (value: string) => void
  onClearHistory?: () => void
  pinned?: PinnedSearchItem[]
  onSelectPinned?: (item: PinnedSearchItem) => void
  onUnpin?: (query: string) => void
  suggestions?: SearchSuggestionItem[]
  suggestionsTitle?: string
  onSelectSuggestion?: (item: SearchSuggestionItem) => void
  placeholder?: string
  icon?: ReactNode
  mono?: boolean
  className?: string
  inputClassName?: string
  actionSlot?: ReactNode
}

interface DropdownRect {
  top: number
  left: number
  width: number
}

/**
 * 桌面级紧凑搜索框：搜索历史通过 Portal 挂到 document.body，
 * 避免被父级 backdrop-blur 或 overflow-hidden 裁切遮挡。
 */
export function SearchInputWithHistory({
  value,
  onChange,
  onSubmit,
  history,
  onSelectHistory,
  onRemoveHistory,
  onClearHistory,
  pinned = [],
  onSelectPinned,
  onUnpin,
  suggestions = [],
  suggestionsTitle = '已关注主播',
  onSelectSuggestion,
  placeholder = '搜索…',
  icon,
  mono = false,
  className,
  inputClassName,
  actionSlot
}: SearchInputWithHistoryProps) {
  const [open, setOpen] = useState(false)
  const [rect, setRect] = useState<DropdownRect | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const dropdownRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const syncRect = (): void => {
    const el = containerRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setRect({ top: r.bottom + 6, left: r.left, width: r.width })
  }

  useLayoutEffect(() => {
    if (!open) return
    syncRect()
    window.addEventListener('resize', syncRect)
    window.addEventListener('scroll', syncRect, true)
    return () => {
      window.removeEventListener('resize', syncRect)
      window.removeEventListener('scroll', syncRect, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent): void => {
      const target = e.target as Node
      if (containerRef.current?.contains(target) || dropdownRef.current?.contains(target)) {
        return
      }
      setOpen(false)
    }
    window.addEventListener('mousedown', onPointerDown)
    return () => window.removeEventListener('mousedown', onPointerDown)
  }, [open])

  const kw = value.trim().toLowerCase()
  const filteredPinned = kw
    ? pinned.filter(
        (item) =>
          item.query.toLowerCase().includes(kw) || item.label.toLowerCase().includes(kw)
      )
    : pinned
  const pinnedQuerySet = new Set(pinned.map((item) => item.query))
  const filteredSuggestions = (
    kw
      ? suggestions.filter(
          (item) =>
            item.label.toLowerCase().includes(kw) ||
            item.value.toLowerCase().includes(kw) ||
            (item.subLabel?.toLowerCase().includes(kw) ?? false)
        )
      : suggestions
  )
    .filter((item) => !pinnedQuerySet.has(item.value))
    .slice(0, 12)
  const filteredHistory = (
    kw ? history.filter((item) => item.toLowerCase().includes(kw)) : history
  ).filter((item) => !pinnedQuerySet.has(item))

  const showDropdown =
    open &&
    (filteredPinned.length > 0 ||
      filteredSuggestions.length > 0 ||
      filteredHistory.length > 0) &&
    rect !== null

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <div className="relative flex items-center">
        <span className="pointer-events-none absolute left-2.5 flex items-center text-muted-foreground">
          {icon ?? <Search className="size-3.5" />}
        </span>

        <input
          ref={inputRef}
          type="text"
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              setOpen(false)
              onSubmit?.(value)
            } else if (e.key === 'Escape') {
              setOpen(false)
              inputRef.current?.blur()
            }
          }}
          placeholder={placeholder}
          className={cn(
            'h-8 w-full rounded-lg border border-border/80 bg-card/85 pr-7 pl-8 text-xs text-foreground shadow-2xs outline-none transition-[border-color,box-shadow,background-color] duration-150 placeholder:text-muted-foreground/60 hover:border-foreground/20 focus:border-primary/50 focus:bg-card focus:ring-2 focus:ring-primary/15',
            mono && 'font-mono',
            actionSlot && 'pr-16',
            inputClassName
          )}
        />

        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('')
              inputRef.current?.focus()
            }}
            title="清空输入"
            className={cn(
              'absolute flex size-5 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
              actionSlot ? 'right-14' : 'right-1.5'
            )}
          >
            <X className="size-3" />
          </button>
        )}

        {actionSlot && <div className="absolute right-1 flex items-center">{actionSlot}</div>}
      </div>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showDropdown && rect && (
              <motion.div
                ref={dropdownRef}
                initial={{ opacity: 0, y: -4, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.99 }}
                transition={{ duration: 0.12 }}
                style={{ top: rect.top, left: rect.left, width: rect.width }}
                className="fixed z-50 overflow-hidden rounded-xl border border-border/90 bg-popover p-1.5 shadow-float"
              >
                {filteredPinned.length > 0 && (
                  <>
                    <div className="flex items-center justify-between px-2 py-1 text-[10px] font-medium text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Pin className="size-3 text-primary/80" />
                        已固定
                      </span>
                    </div>

                    <div className="max-h-40 overflow-y-auto">
                      {filteredPinned.map((item) => (
                        <div
                          key={`pin-${item.query}`}
                          className="group flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs transition-colors hover:bg-muted/70"
                        >
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setOpen(false)
                              if (onSelectPinned) {
                                onSelectPinned(item)
                              } else {
                                onSelectHistory(item.query)
                              }
                            }}
                            className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 text-left text-foreground"
                          >
                            <span className="truncate font-medium">{item.label}</span>
                            <span
                              className={cn(
                                'shrink-0 text-[11px] text-muted-foreground',
                                mono && 'font-mono'
                              )}
                            >
                              {item.query}
                            </span>
                          </button>
                          {onUnpin && (
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={(e) => {
                                e.stopPropagation()
                                onUnpin(item.query)
                              }}
                              title="取消固定"
                              className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-foreground/10 hover:text-foreground group-hover:opacity-100"
                            >
                              <X className="size-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {filteredPinned.length > 0 &&
                  (filteredSuggestions.length > 0 || filteredHistory.length > 0) && (
                    <div className="my-1 border-t border-border/60" />
                  )}

                {filteredSuggestions.length > 0 && (
                  <>
                    <div className="flex items-center justify-between px-2 py-1 text-[10px] font-medium text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Users className="size-3 text-primary/80" />
                        {suggestionsTitle}
                      </span>
                    </div>

                    <div className="max-h-44 overflow-y-auto">
                      {filteredSuggestions.map((item) => (
                        <button
                          key={`sug-${item.key}`}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setOpen(false)
                            if (onSelectSuggestion) {
                              onSelectSuggestion(item)
                            } else {
                              onSelectHistory(item.value)
                            }
                          }}
                          className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-muted/70"
                        >
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate font-medium">{item.label}</span>
                            {item.badge && (
                              <span className="shrink-0 rounded bg-primary/12 px-1 py-0.5 text-[9px] font-medium text-primary">
                                {item.badge}
                              </span>
                            )}
                          </span>
                          <span
                            className={cn(
                              'shrink-0 text-[11px] text-muted-foreground',
                              mono && 'font-mono'
                            )}
                          >
                            {item.subLabel ?? item.value}
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {filteredSuggestions.length > 0 && filteredHistory.length > 0 && (
                  <div className="my-1 border-t border-border/60" />
                )}

                {filteredHistory.length > 0 && (
                  <>
                    <div className="flex items-center justify-between px-2 py-1 text-[10px] font-medium text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" />
                        最近搜索
                      </span>
                      {onClearHistory && history.length > 1 && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            onClearHistory()
                            if (filteredPinned.length === 0) setOpen(false)
                          }}
                          className="cursor-pointer text-[10px] text-muted-foreground transition-colors hover:text-foreground"
                        >
                          全部清空
                        </button>
                      )}
                    </div>

                    <div className="max-h-56 overflow-y-auto">
                      {filteredHistory.map((item) => (
                        <div
                          key={item}
                          className="group flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs transition-colors hover:bg-muted/70"
                        >
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setOpen(false)
                              onSelectHistory(item)
                            }}
                            className={cn(
                              'min-w-0 flex-1 cursor-pointer truncate text-left text-foreground',
                              mono && 'font-mono'
                            )}
                          >
                            {item}
                          </button>
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={(e) => {
                              e.stopPropagation()
                              onRemoveHistory(item)
                            }}
                            title="移除该记录"
                            className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-foreground/10 hover:text-foreground group-hover:opacity-100"
                          >
                            <X className="size-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  )
}
