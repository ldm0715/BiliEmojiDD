import { useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, Pin, X } from 'lucide-react'
import type { PinnedSearchItem } from '@shared/types'
import { EASE_OUT } from '@/components/smoothui/lib/animation'
import { BiliImage } from '@/components/ui/bili-image'
import { biliThumbUrl } from '@/lib/biliImage'
import { cn } from '@/lib/utils'

interface PinnedSearchBarProps {
  items: PinnedSearchItem[]
  activeQuery?: string | null
  prefix?: string
  roundCover?: boolean
  onSelect: (item: PinnedSearchItem) => void
  onUnpin: (query: string) => void
  className?: string
}

const MAX_COLLAPSED_ROWS = 2
const MAX_EXPANDED_HEIGHT = 180
const FLEX_GAP_PX = 6

interface FoldState {
  hasOverflow: boolean
  collapsedCount: number
}

const NO_OVERFLOW: FoldState = {
  hasOverflow: false,
  collapsedCount: Infinity
}

/**
 * 模拟 flex-wrap 行数计算，用于精确判断 2 行内最多可容纳多少芯片
 */
function countWrappedRows(widths: number[], containerWidth: number, gap: number): number {
  if (widths.length === 0 || containerWidth <= 0) return 0
  let rows = 1
  let used = 0
  for (const w of widths) {
    if (used === 0) {
      used = w
    } else if (used + gap + w <= containerWidth + 0.5) {
      used += gap + w
    } else {
      rows += 1
      used = w
    }
  }
  return rows
}

/**
 * 常用固定快捷栏：标签与芯片同流自然换行，充分利用整行宽度；
 * 超过两行时在末尾以内联胶囊展示剩余数量并支持平滑展开/收起。
 */
export function PinnedSearchBar({
  items,
  activeQuery,
  prefix = '#',
  roundCover = false,
  onSelect,
  onUnpin,
  className
}: PinnedSearchBarProps) {
  const measureRef = useRef<HTMLDivElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [fold, setFold] = useState<FoldState>(NO_OVERFLOW)
  const [animatedHeight, setAnimatedHeight] = useState<number | 'auto'>('auto')

  // 通过轻量隐藏测量层计算 2 行内可显示的精确芯片数（不触发图片加载）
  useLayoutEffect(() => {
    const el = measureRef.current
    if (!el || items.length === 0) {
      setFold(NO_OVERFLOW)
      setExpanded(false)
      return
    }

    const computeFold = (): void => {
      const containerWidth = el.clientWidth
      if (containerWidth <= 0) return

      const labelEl = el.querySelector<HTMLElement>('[data-measure="label"]')
      const toggleEl = el.querySelector<HTMLElement>('[data-measure="toggle"]')
      const chipEls = Array.from(el.querySelectorAll<HTMLElement>('[data-measure="chip"]'))

      const labelW = labelEl ? labelEl.getBoundingClientRect().width : 0
      const toggleW = toggleEl ? toggleEl.getBoundingClientRect().width : 64
      const chipWidths = chipEls.map((c) => c.getBoundingClientRect().width)

      const totalRows = countWrappedRows([labelW, ...chipWidths], containerWidth, FLEX_GAP_PX)
      if (totalRows <= MAX_COLLAPSED_ROWS) {
        setFold({ hasOverflow: false, collapsedCount: items.length })
        setExpanded(false)
        return
      }

      // 在两行内为末尾的 "+N" 展开胶囊预留位置，从大到小找最大可展示数量
      let fitCount = 1
      for (let k = chipWidths.length - 1; k >= 1; k -= 1) {
        const rows = countWrappedRows(
          [labelW, ...chipWidths.slice(0, k), toggleW],
          containerWidth,
          FLEX_GAP_PX
        )
        if (rows <= MAX_COLLAPSED_ROWS) {
          fitCount = k
          break
        }
      }
      setFold({ hasOverflow: true, collapsedCount: fitCount })
    }

    computeFold()
    const observer = new ResizeObserver(computeFold)
    observer.observe(el)
    return () => observer.disconnect()
  }, [items, prefix])

  // 监听真实内容区流内高度（offsetHeight 不受 popLayout 绝对定位退场元素影响）
  useLayoutEffect(() => {
    const contentEl = contentRef.current
    if (!contentEl || items.length === 0) {
      setAnimatedHeight('auto')
      return
    }

    if (!expanded && scrollRef.current) {
      scrollRef.current.scrollTop = 0
    }

    const syncHeight = (): void => {
      const next = Math.min(Math.ceil(contentEl.offsetHeight), MAX_EXPANDED_HEIGHT)
      if (next > 0) {
        setAnimatedHeight(next)
      }
    }

    syncHeight()
    const observer = new ResizeObserver(syncHeight)
    observer.observe(contentEl)
    return () => observer.disconnect()
  }, [items, expanded, fold])

  const isCollapsed = fold.hasOverflow && !expanded
  const visibleItems = isCollapsed ? items.slice(0, fold.collapsedCount) : items
  const hiddenCount = Math.max(0, items.length - fold.collapsedCount)

  return (
    <AnimatePresence initial={false}>
      {items.length > 0 && (
        <motion.div
          key="pinned-search-bar"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.18, ease: EASE_OUT }}
          className={cn(
            'relative shrink-0 overflow-hidden border-b border-border/60 bg-surface/60',
            className
          )}
        >
          <div className="relative px-4 py-1.5">
            {/* 隐藏纯文本测量层：同宽同字号，不加载图片，用于精确计算两行截断位置 */}
            <div
              ref={measureRef}
              aria-hidden="true"
              className="pointer-events-none invisible absolute inset-x-4 top-1.5 -z-10 flex flex-wrap items-center gap-1.5 py-0.5"
            >
              <span
                data-measure="label"
                className="inline-flex h-6 shrink-0 items-center gap-1 pr-0.5 text-[11px] font-medium"
              >
                <Pin className="size-3" />
                已固定
              </span>
              {items.map((item) => (
                <span
                  key={item.query}
                  data-measure="chip"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border py-0.5 pr-1 pl-1.5 text-xs"
                >
                  <span className="flex items-center gap-1.5">
                    {item.coverUrl && <span className="size-4 shrink-0" />}
                    <span className="max-w-[132px] truncate text-[11px] font-medium">
                      {item.label}
                    </span>
                    <span className="font-mono text-[10px]">
                      {prefix}
                      {item.query}
                    </span>
                  </span>
                  <span className="size-4 shrink-0" />
                </span>
              ))}
              <span
                data-measure="toggle"
                className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium"
              >
                +{items.length} 展开
                <ChevronDown className="size-3" />
              </span>
            </div>

            {/* 实际展示层：平滑高度过渡，展开超限时支持纵向滚动 */}
            <motion.div
              ref={scrollRef}
              animate={{ height: animatedHeight }}
              transition={{ duration: 0.22, ease: EASE_OUT }}
              className={cn(
                'overflow-x-hidden',
                expanded ? 'overflow-y-auto' : 'overflow-y-hidden'
              )}
            >
              <div
                ref={contentRef}
                className="relative flex flex-wrap items-center gap-1.5 py-0.5"
              >
                <span className="inline-flex h-6 shrink-0 items-center gap-1 pr-0.5 text-[11px] font-medium text-muted-foreground">
                  <Pin className="size-3 text-primary/80" />
                  已固定
                </span>

                <AnimatePresence mode="popLayout" initial={false}>
                  {visibleItems.map((item) => {
                    const isActive = activeQuery === item.query
                    return (
                      <motion.div
                        key={item.query}
                        layout="position"
                        initial={{ opacity: 0, scale: 0.88 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.88 }}
                        transition={{ duration: 0.16, ease: EASE_OUT }}
                        className={cn(
                          'group inline-flex shrink-0 items-center gap-1 rounded-full border py-0.5 pr-1 pl-1.5 text-xs transition-colors',
                          isActive
                            ? 'border-primary/45 bg-primary/12 text-foreground'
                            : 'border-border/75 bg-card/85 text-foreground hover:border-primary/30 hover:bg-accent/70'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => onSelect(item)}
                          title={`${item.label} (${prefix}${item.query})`}
                          className="flex min-w-0 cursor-pointer items-center gap-1.5 text-left"
                        >
                          {item.coverUrl && (
                            <span
                              className={cn(
                                'flex size-4 shrink-0 items-center justify-center overflow-hidden bg-muted/60',
                                roundCover ? 'rounded-full' : 'rounded'
                              )}
                            >
                              <BiliImage
                                src={biliThumbUrl(item.coverUrl, 64)}
                                fallbackSrc={item.coverUrl}
                                alt={item.label}
                                iconSize="xs"
                                className="size-full object-cover"
                              />
                            </span>
                          )}
                          <span className="max-w-[132px] truncate text-[11px] font-medium">
                            {item.label}
                          </span>
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {prefix}
                            {item.query}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onUnpin(item.query)
                          }}
                          title="取消固定"
                          aria-label={`取消固定 ${item.label}`}
                          className="flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground opacity-65 transition-all hover:bg-foreground/10 hover:text-foreground group-hover:opacity-100"
                        >
                          <X className="size-2.5" />
                        </button>
                      </motion.div>
                    )
                  })}

                  {fold.hasOverflow && (
                    <motion.button
                      key="pinned-fold-pill"
                      layout="position"
                      type="button"
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      transition={{ duration: 0.16, ease: EASE_OUT }}
                      onClick={() => setExpanded((v) => !v)}
                      className="inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-dashed border-border/90 bg-muted/45 px-2.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/45 hover:bg-primary/8 hover:text-primary"
                    >
                      <span>{expanded ? '收起' : `+${hiddenCount} 展开`}</span>
                      <motion.span
                        animate={{ rotate: expanded ? 180 : 0 }}
                        transition={{ duration: 0.2, ease: EASE_OUT }}
                        className="inline-flex items-center"
                      >
                        <ChevronDown className="size-3" />
                      </motion.span>
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
