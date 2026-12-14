import { memo, useCallback, useMemo, useState } from 'react'
import { Virtuoso } from 'react-virtuoso'
import { History, Sparkles } from 'lucide-react'
import type { DressGachaCard, DressGachaPool } from '@shared/types'
import { BiliImage } from '@/components/ui/bili-image'
import { Segmented } from '@/components/ui/segmented'
import { VIRTUAL_SIDEBAR_COMPONENTS } from '@/components/ui/virtual-grid'
import { biliThumbUrl } from '@/lib/biliImage'
import {
  formatProbability,
  gachaCardKey,
  getGachaRarityTheme,
  type GachaDrawItem,
  type GachaHistoryEntry,
  type GachaPoolStats
} from '@/lib/gacha'
import { cn } from '@/lib/utils'

type RecordTab = 'bag' | 'history'

const RECORD_TAB_OPTIONS: Array<{ value: RecordTab; label: string }> = [
  { value: 'bag', label: '已抽背包' },
  { value: 'history', label: '抽卡记录' }
]

interface HistoryRowProps {
  entry: GachaHistoryEntry
  onInspect: (entry: GachaHistoryEntry) => void
}

const GachaHistoryRow = memo(function GachaHistoryRow({ entry, onInspect }: HistoryRowProps) {
  const theme = getGachaRarityTheme(entry.scarcity)
  return (
    <div className="px-2.5 pb-1.5">
      <button
        type="button"
        onClick={() => onInspect(entry)}
        className={cn(
          'flex w-full cursor-pointer items-center gap-2 rounded-lg border bg-card/85 p-1.5 text-left transition-colors [contain:layout_paint] hover:bg-muted/50',
          entry.scarcity >= 30 ? theme.borderClass : 'border-border/65'
        )}
      >
        <div className="h-10 w-7.5 shrink-0 overflow-hidden rounded bg-muted/40">
          <BiliImage
            src={biliThumbUrl(entry.cardImg, 160)}
            fallbackSrc={entry.cardImg}
            alt={entry.cardName}
            iconSize="xs"
            className="size-full object-cover"
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <span className="truncate text-[11px] font-medium text-foreground">
              {entry.cardName}
            </span>
            {entry.isNew && (
              <span className="shrink-0 rounded bg-emerald-500/15 px-1 py-0.2 text-[9px] font-bold text-emerald-600 dark:text-emerald-400">
                NEW
              </span>
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground tabular-nums">
            <span>第 {entry.pullNo} 抽</span>
            <span
              className={cn(
                'rounded px-1 py-0.2 text-[9px] leading-tight',
                theme.badgeClass
              )}
            >
              {theme.shortLabel}
            </span>
            <span className="ml-auto">{formatProbability(entry.probability)}</span>
          </div>
        </div>
      </button>
    </div>
  )
})

interface GachaRecordSidebarProps {
  pool: DressGachaPool | null
  stats: GachaPoolStats
  globalTotalPulls: number
  priceYuan: number | null
  collapsed: boolean
  onInspect: (item: GachaDrawItem) => void
}

/**
 * 右侧常驻战绩面板：
 * - 顶部独立统计区：总抽数、图鉴进度、等效花费与各稀有度出货数
 * - 下方切换「已抽背包」与「抽卡记录（Virtuoso 虚拟滚动，百千条零卡顿）」
 * - 外层 width 裁剪 + 内层固定宽度 translate3d 平滑收起/展开
 */
export const GachaRecordSidebar = memo(function GachaRecordSidebar({
  pool,
  stats,
  globalTotalPulls,
  priceYuan,
  collapsed,
  onInspect
}: GachaRecordSidebarProps) {
  const [tab, setTab] = useState<RecordTab>('bag')
  const [onlyRare, setOnlyRare] = useState(false)

  const cardByKey = useMemo(() => {
    const map = new Map<string, DressGachaCard>()
    if (pool) {
      for (const c of pool.cards) {
        map.set(gachaCardKey(c), c)
      }
    }
    return map
  }, [pool])

  const unlockedCount = useMemo(() => {
    if (!pool) return 0
    return pool.cards.filter((c) => (stats.cardCounts[gachaCardKey(c)] ?? 0) > 0).length
  }, [pool, stats.cardCounts])

  const estimatedCost =
    priceYuan !== null && stats.totalPulls > 0 ? priceYuan * stats.totalPulls : null

  const exactCostText =
    estimatedCost !== null
      ? `¥${estimatedCost % 1 === 0 ? estimatedCost.toFixed(0) : estimatedCost.toFixed(1)}`
      : '—'

  const displayCostText = useMemo(() => {
    if (estimatedCost === null) return '—'
    if (estimatedCost >= 100_000) return `¥${(estimatedCost / 10_000).toFixed(1)}万`
    if (estimatedCost >= 10_000) return `¥${(estimatedCost / 10_000).toFixed(2)}万`
    if (estimatedCost >= 1000) return `¥${Math.round(estimatedCost)}`
    return estimatedCost % 1 === 0 ? `¥${estimatedCost.toFixed(0)}` : `¥${estimatedCost.toFixed(1)}`
  }, [estimatedCost])

  const ownedCards = useMemo(() => {
    if (!pool) return []
    return pool.cards
      .map((card) => {
        const key = gachaCardKey(card)
        return { card, key, count: stats.cardCounts[key] ?? 0 }
      })
      .filter((entry) => entry.count > 0 && (!onlyRare || entry.card.scarcity >= 30))
      .sort((a, b) => b.card.scarcity - a.card.scarcity || b.count - a.count)
  }, [pool, stats.cardCounts, onlyRare])

  const visibleHistory = useMemo(() => {
    if (!onlyRare) return stats.history
    return stats.history.filter((entry) => entry.scarcity >= 30)
  }, [stats.history, onlyRare])

  const inspectHistoryEntry = useCallback(
    (entry: GachaHistoryEntry): void => {
      const liveCard = cardByKey.get(entry.cardKey)
      onInspect({
        drawId: entry.id,
        pullNo: entry.pullNo,
        cardKey: entry.cardKey,
        isNew: entry.isNew,
        card: liveCard ?? {
          cardId: entry.cardId,
          cardName: entry.cardName,
          cardImg: entry.cardImg,
          videoUrl: null,
          scarcity: entry.scarcity,
          weight: 0,
          probability: entry.probability
        }
      })
    },
    [cardByKey, onInspect]
  )

  const renderHistoryRow = useCallback(
    (_idx: number, entry: GachaHistoryEntry) => (
      <GachaHistoryRow entry={entry} onInspect={inspectHistoryEntry} />
    ),
    [inspectHistoryEntry]
  )

  return (
    <div
      aria-hidden={collapsed}
      inert={collapsed || undefined}
      className={cn(
        'relative shrink-0 overflow-hidden transition-[width] duration-260 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
        collapsed ? 'w-0' : 'w-[288px] xl:w-[312px]'
      )}
    >
      <aside
        className={cn(
          'flex h-full w-[288px] flex-col overflow-hidden border-l border-border/65 bg-surface transition-[transform,opacity] duration-260 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[transform,opacity] motion-reduce:transition-none xl:w-[312px]',
          collapsed ? 'translate-x-6 opacity-0' : 'translate-x-0 opacity-100'
        )}
      >
        {/* 独立抽卡数据统计区 */}
        <div className="shrink-0 space-y-2.5 border-b border-border/60 bg-card/50 p-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg border border-border/65 bg-card px-2.5 py-2">
              <div className="text-[10px] text-muted-foreground">本池总抽数</div>
              <div className="mt-0.5 text-base leading-tight font-bold text-foreground tabular-nums">
                {stats.totalPulls}
              </div>
              {globalTotalPulls > stats.totalPulls && (
                <div className="mt-0.5 text-[9px] text-muted-foreground tabular-nums">
                  累计 {globalTotalPulls}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-border/65 bg-card px-2.5 py-2">
              <div className="text-[10px] text-muted-foreground">图鉴进度</div>
              <div className="mt-0.5 text-base leading-tight font-bold text-foreground tabular-nums">
                {unlockedCount}
                <span className="text-[11px] font-normal text-muted-foreground">
                  /{pool?.cards.length ?? 0}
                </span>
              </div>
            </div>

            <div
              title={estimatedCost !== null ? `精确等效花费：${exactCostText}` : undefined}
              className="rounded-lg border border-border/65 bg-card px-2.5 py-2"
            >
              <div className="text-[10px] text-muted-foreground">等效花费</div>
              <div
                className={cn(
                  'mt-0.5 leading-tight font-bold whitespace-nowrap text-primary tabular-nums',
                  displayCostText.length >= 6 ? 'text-sm' : 'text-base'
                )}
              >
                {displayCostText}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5 text-center tabular-nums">
            {(
              [
                { s: 40, label: '大隐藏', cls: 'text-amber-600 dark:text-amber-400' },
                { s: 30, label: '小隐藏', cls: 'text-fuchsia-600 dark:text-fuchsia-400' },
                { s: 20, label: '稀有', cls: 'text-sky-600 dark:text-sky-400' },
                { s: 10, label: '普通', cls: 'text-muted-foreground' }
              ] as const
            ).map((tier) => {
              const cnt = stats.byScarcity[tier.s] ?? 0
              const pct = stats.totalPulls > 0 ? ((cnt / stats.totalPulls) * 100).toFixed(1) : '0.0'
              return (
                <div
                  key={tier.s}
                  className="rounded-md border border-border/55 bg-card/80 px-1 py-1.5"
                >
                  <div className={cn('text-[10px] font-medium', tier.cls)}>{tier.label}</div>
                  <div className="mt-0.5 text-xs font-semibold text-foreground">{cnt}</div>
                  <div className="text-[9px] text-muted-foreground">{pct}%</div>
                </div>
              )
            })}
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 px-3 py-2">
          <Segmented
            ariaLabel="抽卡结果面板"
            size="xs"
            options={RECORD_TAB_OPTIONS}
            value={tab}
            onValueChange={setTab}
          />
          <button
            type="button"
            onClick={() => setOnlyRare((v) => !v)}
            className={cn(
              'cursor-pointer rounded-md border px-2 py-1 text-[10px] font-medium transition-colors',
              onlyRare
                ? 'border-amber-500/50 bg-amber-500/12 text-amber-600 dark:text-amber-400'
                : 'border-border/70 bg-card/70 text-muted-foreground hover:text-foreground'
            )}
          >
            仅看隐藏
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-hidden">
          {tab === 'bag' ? (
            ownedCards.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-1.5 px-4 text-center text-xs text-muted-foreground">
                <Sparkles className="size-5 opacity-45" />
                <span>{onlyRare ? '暂未抽到隐藏款' : '开始抽卡后这里会展示已抽到的卡片'}</span>
              </div>
            ) : (
              <div className="h-full overflow-y-auto p-2.5">
                <div className="grid grid-cols-2 gap-2">
                  {ownedCards.map(({ card, key, count }) => {
                    const theme = getGachaRarityTheme(card.scarcity)
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() =>
                          onInspect({
                            drawId: `bag-${key}`,
                            pullNo: 0,
                            cardKey: key,
                            isNew: false,
                            card
                          })
                        }
                        className={cn(
                          'group relative flex cursor-pointer flex-col overflow-hidden rounded-lg border bg-card text-left transition-colors [contain:layout_paint] hover:border-primary/50',
                          card.scarcity >= 30 ? theme.borderClass : 'border-border/70'
                        )}
                      >
                        <div className="relative aspect-[3/4] w-full overflow-hidden bg-neutral-950">
                          <BiliImage
                            src={biliThumbUrl(card.cardImg, 240)}
                            fallbackSrc={card.cardImg}
                            alt={card.cardName}
                            iconSize="xs"
                            className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                          />
                          {card.scarcity >= 20 && (
                            <span
                              className={cn(
                                'pointer-events-none absolute top-1 left-1 rounded-full px-1.5 py-0.5 text-[9px] leading-none ring-1 ring-white/25',
                                theme.badgeClass
                              )}
                            >
                              {theme.shortLabel}
                            </span>
                          )}
                          <span className="pointer-events-none absolute top-1 right-1 rounded-full bg-black/75 px-1.5 py-0.5 text-[9px] leading-none font-semibold text-white ring-1 ring-white/20 tabular-nums backdrop-blur-xs">
                            ×{count}
                          </span>
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-1.5 pt-6 pb-1">
                            <div className="truncate text-[10px] font-medium text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                              {card.cardName}
                            </div>
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          ) : visibleHistory.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-1.5 px-4 text-center text-xs text-muted-foreground">
              <History className="size-5 opacity-45" />
              <span>{onlyRare ? '记录中暂无隐藏款出货' : '暂无抽卡记录'}</span>
            </div>
          ) : (
            <Virtuoso
              data={visibleHistory}
              computeItemKey={(_idx, entry) => entry.id}
              defaultItemHeight={62}
              increaseViewportBy={240}
              className="h-full"
              components={VIRTUAL_SIDEBAR_COMPONENTS}
              itemContent={renderHistoryRow}
            />
          )}
        </div>
      </aside>
    </div>
  )
})
