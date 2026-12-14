import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Search, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import type { DressCollectionSummary, DressGachaCard, DressGachaPool } from '@shared/types'
import Dialog from '@/components/smoothui/dialog'
import { BiliImage } from '@/components/ui/bili-image'
import { Button } from '@/components/ui/button'
import { biliThumbUrl } from '@/lib/biliImage'
import { errorMessage } from '@/lib/format'
import {
  formatProbability,
  gachaCardKey,
  getGachaRarityTheme,
  type GachaDrawItem,
  type GachaPoolStats
} from '@/lib/gacha'
import { cn } from '@/lib/utils'

/**
 * 双帧延迟挂载：弹窗打开首帧先流畅完成弹层入场，下一帧再挂载重卡片网格，
 * 不降低画质的同时消除点击按钮瞬间的掉帧卡顿
 */
function useDeferredDialogBody(open: boolean): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!open) {
      setReady(false)
      return
    }
    let raf2: number | null = null
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setReady(true)
      })
    })
    return () => {
      cancelAnimationFrame(raf1)
      if (raf2 !== null) cancelAnimationFrame(raf2)
    }
  }, [open])
  return ready
}

// 记录已预取过的卡池 key，避免重复悬停反复发起 IPC
const prefetchedPoolKeys = new Set<string>()

function prefetchGachaPool(item: DressCollectionSummary): void {
  if (!item.dlcActId || !item.dlcLotteryId) return
  if (prefetchedPoolKeys.has(item.key)) return
  prefetchedPoolKeys.add(item.key)
  // 静默预取卡池数据进主进程磁盘缓存，并预热高清卡包封面
  void window.api.getDressGachaPool(item.dlcActId, item.dlcLotteryId).catch(() => {
    prefetchedPoolKeys.delete(item.key)
  })
  if (item.imageCover) {
    const img = new Image()
    img.decoding = 'async'
    img.src = biliThumbUrl(item.imageCover, 540)
  }
}

interface PoolPickerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  quickPools: DressCollectionSummary[]
  activeKey: string | null
  onSelect: (summary: DressCollectionSummary) => void
}

export const GachaPoolPickerDialog = memo(function GachaPoolPickerDialog({
  open,
  onOpenChange,
  quickPools,
  activeKey,
  onSelect
}: PoolPickerDialogProps) {
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [remoteResults, setRemoteResults] = useState<DressCollectionSummary[] | null>(null)
  const bodyReady = useDeferredDialogBody(open)
  const hoverTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current)
      }
    }
  }, [])

  const schedulePrefetch = (item: DressCollectionSummary): void => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current)
    }
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null
      prefetchGachaPool(item)
    }, 100)
  }

  const cancelPrefetch = (): void => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current)
      hoverTimerRef.current = null
    }
  }

  const handleSearch = async (): Promise<void> => {
    const kw = query.trim()
    if (!kw) {
      setRemoteResults(null)
      return
    }
    setSearching(true)
    try {
      const list = await window.api.searchDress(kw, 30)
      const colls = list.filter((it) => it.isCollection && it.dlcActId && it.dlcLotteryId)
      setRemoteResults(colls)
      if (colls.length === 0) {
        toast.info('未找到可抽卡的收藏集')
      }
    } catch (err) {
      toast.error(errorMessage(err, '搜索收藏集失败'))
      setRemoteResults([])
    } finally {
      setSearching(false)
    }
  }

  const displayList = remoteResults ?? quickPools

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="选择抽卡收藏集"
      description="支持从热榜/广场/我的收藏集快速选择，或搜索全站收藏集。"
      className="sm:max-w-[min(92vw,1160px)]"
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                if (!e.target.value.trim()) setRemoteResults(null)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSearch()
              }}
              placeholder="输入收藏集关键词搜索（例如：初音未来、原神、拜年纪）…"
              className="h-9 w-full rounded-lg border border-border/75 bg-card pr-3 pl-8 text-xs text-foreground placeholder:text-muted-foreground/75 focus:border-primary/60 focus:ring-2 focus:ring-primary/15 focus:outline-none"
            />
          </div>
          <Button size="sm" variant="primary" loading={searching} onClick={() => void handleSearch()}>
            搜索
          </Button>
          {remoteResults !== null && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setQuery('')
                setRemoteResults(null)
              }}
            >
              返回推荐
            </Button>
          )}
        </div>

        <div className="max-h-[70vh] min-h-[260px] overflow-y-auto pr-1">
          {searching ? (
            <div className="flex items-center justify-center py-12 text-xs text-muted-foreground">
              <Loader2 className="mr-2 size-4 animate-spin" />
              正在搜索收藏集…
            </div>
          ) : !bodyReady ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
              {Array.from({ length: 12 }).map((_, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-3 rounded-xl border border-border/50 bg-card/70 p-2.5"
                >
                  <div className="h-16 w-12 shrink-0 rounded-lg bg-muted/50" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-4/5 rounded bg-muted/60" />
                    <div className="h-2.5 w-1/3 rounded bg-muted/40" />
                  </div>
                </div>
              ))}
            </div>
          ) : displayList.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              暂无可选收藏集，试试输入关键词搜索
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
              {displayList.map((item) => {
                const isCurrent = item.key === activeKey
                return (
                  <button
                    key={item.key}
                    type="button"
                    onMouseEnter={() => schedulePrefetch(item)}
                    onMouseLeave={cancelPrefetch}
                    onFocus={() => prefetchGachaPool(item)}
                    onClick={() => {
                      cancelPrefetch()
                      prefetchGachaPool(item)
                      onSelect(item)
                      onOpenChange(false)
                    }}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 rounded-xl border p-2.5 text-left transition-colors [contain:layout_paint] [content-visibility:auto] [contain-intrinsic-size:86px]',
                      isCurrent
                        ? 'border-primary bg-primary/10'
                        : 'border-border/70 bg-card hover:border-primary/40 hover:bg-muted/40'
                    )}
                  >
                    <div className="h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-muted/40">
                      {item.imageCover && (
                        <BiliImage
                          src={biliThumbUrl(item.imageCover, 320)}
                          fallbackSrc={item.imageCover}
                          alt={item.name}
                          iconSize="sm"
                          className="size-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 text-[13px] leading-snug font-medium text-foreground">
                        {item.name}
                      </div>
                      <div className="mt-1 text-[11px] text-muted-foreground">
                        {item.salePriceYuan !== null ? `¥${item.salePriceYuan}` : '收藏集'}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </Dialog>
  )
})

interface OddsCollectionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  pool: DressGachaPool | null
  stats: GachaPoolStats
  onInspectCard?: (item: GachaDrawItem) => void
}

const SCARCITY_ORDER = [40, 30, 20, 10] as const

export const GachaOddsCollectionDialog = memo(function GachaOddsCollectionDialog({
  open,
  onOpenChange,
  pool,
  stats,
  onInspectCard
}: OddsCollectionDialogProps) {
  const bodyReady = useDeferredDialogBody(open)
  const groups = useMemo(() => {
    if (!pool) return []
    return SCARCITY_ORDER.map((scarcity) => {
      const cards = pool.cards.filter((c) => c.scarcity === scarcity)
      const tierProb = cards.reduce((acc, c) => acc + c.probability, 0)
      return { scarcity, cards, tierProb }
    }).filter((g) => g.cards.length > 0)
  }, [pool])

  if (!pool) return null

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`${pool.name} · 概率与图鉴`}
      description={
        pool.ratesSource === 'official'
          ? '概率取自 B 站官方卡池全站实际出货比例'
          : '该卡池未返回官方比例，当前使用 B 站收藏集标准稀有度权重模拟'
      }
      className="sm:max-w-[min(92vw,1260px)]"
    >
      <div className="max-h-[74vh] min-h-[320px] space-y-5 overflow-y-auto pr-1">
        {!bodyReady ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-3">
            {Array.from({ length: Math.min(pool.cards.length, 12) }).map((_, idx) => (
              <div
                key={idx}
                className="aspect-[3/4] w-full rounded-xl border border-border/50 bg-muted/45"
              />
            ))}
          </div>
        ) : (
          groups.map(({ scarcity, cards, tierProb }) => {
            const theme = getGachaRarityTheme(scarcity)
            const unlockedInTier = cards.filter((c) => (stats.cardCounts[gachaCardKey(c)] ?? 0) > 0).length
            return (
              <div key={scarcity} className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className={cn('rounded-full px-2.5 py-0.5 text-[11px]', theme.badgeClass)}>
                      {theme.label}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      合计出率 {formatProbability(tierProb)}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    已解锁 {unlockedInTier} / {cards.length}
                  </span>
                </div>

                <div className="grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-3">
                  {cards.map((card: DressGachaCard) => {
                    const key = gachaCardKey(card)
                    const cnt = stats.cardCounts[key] ?? 0
                    const unlocked = cnt > 0
                    return (
                      <button
                        key={key}
                        type="button"
                        disabled={!unlocked || !onInspectCard}
                        onClick={() => {
                          if (!unlocked || !onInspectCard) return
                          onInspectCard({
                            drawId: `odds-${key}`,
                            pullNo: 0,
                            cardKey: key,
                            isNew: false,
                            card
                          })
                        }}
                        className={cn(
                          'group relative flex flex-col overflow-hidden rounded-xl border bg-card text-left transition-colors [contain:layout_paint] [content-visibility:auto] [contain-intrinsic-size:156px_208px]',
                          unlocked
                            ? cn(theme.borderClass, onInspectCard && 'cursor-pointer hover:border-primary/60')
                            : 'cursor-default border-border/60 opacity-55'
                        )}
                      >
                        <div className="relative aspect-[3/4] w-full overflow-hidden bg-neutral-950">
                          <BiliImage
                            src={biliThumbUrl(card.cardImg, 400)}
                            fallbackSrc={card.cardImg}
                            alt={card.cardName}
                            iconSize="sm"
                            className={cn(
                              'size-full object-cover transition-transform duration-200',
                              unlocked ? 'group-hover:scale-[1.03]' : 'grayscale'
                            )}
                          />
                          {unlocked && (
                            <span className="absolute top-1.5 right-1.5 rounded-full bg-black/80 px-2 py-0.5 text-[10px] font-semibold text-white ring-1 ring-white/20 tabular-nums">
                              ×{cnt}
                            </span>
                          )}
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2 pt-7 pb-1.5">
                            <div className="truncate text-[11px] font-medium text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                              {card.cardName}
                            </div>
                            <div className="text-[10px] text-white/70 tabular-nums">
                              {formatProbability(card.probability)}
                            </div>
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })
        )}
      </div>
    </Dialog>
  )
})

interface CardInspectDialogProps {
  item: GachaDrawItem | null
  onClose: () => void
}

export const GachaCardInspectDialog = memo(function GachaCardInspectDialog({
  item,
  onClose
}: CardInspectDialogProps) {
  const theme = item ? getGachaRarityTheme(item.card.scarcity) : null

  return (
    <Dialog
      open={Boolean(item)}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={item?.card.cardName ?? ''}
      description={
        item && theme
          ? `${theme.label} · 单抽出率 ${formatProbability(item.card.probability)}`
          : undefined
      }
      className="sm:max-w-[min(92vw,calc((86vh-110px)*0.75+56px),640px)]"
    >
      {item && theme && (
        <div className="flex flex-col items-center gap-3">
          <div
            style={{ boxShadow: item.card.scarcity >= 30 ? theme.auraShadow : undefined }}
            className={cn(
              'relative aspect-[3/4] w-[min(100%,calc((86vh-120px)*0.75),560px)] overflow-hidden rounded-2xl border bg-black',
              theme.borderClass
            )}
          >
            {item.card.videoUrl ? (
              <video
                src={item.card.videoUrl}
                poster={biliThumbUrl(item.card.cardImg, 960)}
                autoPlay
                loop
                muted
                controls
                playsInline
                className="size-full object-contain"
              />
            ) : (
              <BiliImage
                src={biliThumbUrl(item.card.cardImg, 1200)}
                fallbackSrc={item.card.cardImg}
                alt={item.card.cardName}
                iconSize="lg"
                className="size-full object-contain"
              />
            )}
            <span
              className={cn(
                'pointer-events-none absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px]',
                theme.badgeClass
              )}
            >
              <Sparkles className="size-3" />
              {theme.label}
            </span>
          </div>
        </div>
      )}
    </Dialog>
  )
})
