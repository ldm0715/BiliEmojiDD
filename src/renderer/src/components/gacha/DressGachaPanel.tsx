import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpen,
  Dices,
  Layers,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Sparkles,
  Zap
} from 'lucide-react'
import { toast } from 'sonner'
import type { DressCollectionSummary, DressGachaPool } from '@shared/types'
import Checkbox from '@/components/smoothui/checkbox'
import { BiliImage } from '@/components/ui/bili-image'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/surface'
import { biliThumbUrl } from '@/lib/biliImage'
import { errorMessage } from '@/lib/format'
import {
  drawGachaCards,
  emptyPoolStats,
  flushSaveGachaStore,
  getGachaRarityTheme,
  loadGachaStore,
  saveGachaStore,
  scheduleSaveGachaStore,
  type GachaDrawItem,
  type GachaHistoryEntry,
  type GachaPoolStats,
  type GachaStoreData
} from '@/lib/gacha'
import { GachaBoosterPack, GachaFlipCard, type GachaPackMouthRect } from './GachaCardView'
import {
  GachaCardInspectDialog,
  GachaOddsCollectionDialog,
  GachaPoolPickerDialog
} from './GachaDialogs'
import { useGachaFx } from './GachaFxCanvas'
import { GachaRecordSidebar } from './GachaRecordSidebar'

interface DressGachaPanelProps {
  active: boolean
  selectedSummary: DressCollectionSummary | null
  quickPools: DressCollectionSummary[]
  onSelectSummary: (summary: DressCollectionSummary) => void
}

type GachaPhase = 'idle' | 'tearing' | 'bursting' | 'reveal'

function scarcityToPower(scarcity: number): 'normal' | 'rare' | 'epic' | 'legendary' {
  if (scarcity >= 40) return 'legendary'
  if (scarcity >= 30) return 'epic'
  if (scarcity >= 20) return 'rare'
  return 'normal'
}

/**
 * 将已翻开的卡片增量合并进卡池战绩与历史记录，保证未翻牌前绝不提前剧透背包与统计
 */
function commitRevealedItems(
  prevStore: GachaStoreData,
  poolKey: string,
  itemsToCommit: GachaDrawItem[]
): GachaStoreData {
  if (itemsToCommit.length === 0 || !poolKey) return prevStore
  const prevPool = prevStore.pools[poolKey] ?? emptyPoolStats()
  const nextCounts: Record<string, number> = { ...prevPool.cardCounts }
  const nextByScarcity: Record<number, number> = {
    10: prevPool.byScarcity[10] ?? 0,
    20: prevPool.byScarcity[20] ?? 0,
    30: prevPool.byScarcity[30] ?? 0,
    40: prevPool.byScarcity[40] ?? 0
  }
  const newHistory: GachaHistoryEntry[] = []
  const now = Date.now()
  let pullCursor = prevPool.totalPulls

  for (const it of itemsToCommit) {
    pullCursor += 1
    const prevCnt = nextCounts[it.cardKey] ?? 0
    nextCounts[it.cardKey] = prevCnt + 1
    nextByScarcity[it.card.scarcity] = (nextByScarcity[it.card.scarcity] ?? 0) + 1
    newHistory.unshift({
      id: it.drawId,
      pullNo: pullCursor,
      cardKey: it.cardKey,
      cardId: it.card.cardId,
      cardName: it.card.cardName,
      cardImg: it.card.cardImg,
      scarcity: it.card.scarcity,
      probability: it.card.probability,
      isNew: prevCnt === 0,
      at: now
    })
  }

  const nextPool: GachaPoolStats = {
    totalPulls: pullCursor,
    byScarcity: nextByScarcity,
    cardCounts: nextCounts,
    history: [...newHistory, ...prevPool.history].slice(0, 500),
    updatedAt: now
  }

  return {
    pools: {
      ...prevStore.pools,
      [poolKey]: nextPool
    }
  }
}

export const DressGachaPanel = memo(function DressGachaPanel({
  active,
  selectedSummary,
  quickPools,
  onSelectSummary
}: DressGachaPanelProps) {
  const [pool, setPool] = useState<DressGachaPool | null>(null)
  const [loadingPool, setLoadingPool] = useState(false)
  const [poolError, setPoolError] = useState<string | null>(null)

  const [store, setStore] = useState<GachaStoreData>({ pools: {} })
  const storeRef = useRef(store)
  storeRef.current = store

  // 首次挂载后在下一帧解析 localStorage 中的抽卡战绩（避免历史记录较多时同步 JSON.parse 阻塞切页首帧）
  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      const loaded = loadGachaStore()
      storeRef.current = loaded
      setStore(loaded)
    })
    return () => cancelAnimationFrame(rafId)
  }, [])

  const [skipAnim, setSkipAnim] = useState(false)
  const [autoFlipCommon, setAutoFlipCommon] = useState(false)
  const [phase, setPhase] = useState<GachaPhase>('idle')
  const [tearProgress, setTearProgress] = useState(0)
  const [batchId, setBatchId] = useState(0)
  const [drawnItems, setDrawnItems] = useState<GachaDrawItem[]>([])
  const [flippedSet, setFlippedSet] = useState<Set<number>>(new Set())

  const [pickerOpen, setPickerOpen] = useState(false)
  const [oddsOpen, setOddsOpen] = useState(false)
  const [inspectItem, setInspectItem] = useState<GachaDrawItem | null>(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [previewPullCount, setPreviewPullCount] = useState<1 | 10 | null>(null)

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const autoTearRafRef = useRef<number | null>(null)
  const timersRef = useRef<number[]>([])
  const tearCompletedRef = useRef(false)
  const lastSparkAtRef = useRef(0)
  // 记录当前批次中哪些下标已提交进背包/历史，防止重复记账，也防止切池/再抽时丢弃未翻开的已抽卡
  const committedIdxRef = useRef<Set<number>>(new Set())
  const pendingPoolKeyRef = useRef<string>('')
  const drawnItemsRef = useRef<GachaDrawItem[]>([])
  drawnItemsRef.current = drawnItems

  const fx = useGachaFx(canvasRef)

  const clearTimers = useCallback(() => {
    if (autoTearRafRef.current !== null) {
      cancelAnimationFrame(autoTearRafRef.current)
      autoTearRafRef.current = null
    }
    for (const id of timersRef.current) {
      window.clearTimeout(id)
    }
    timersRef.current = []
  }, [])

  const flushUncommittedDraws = useCallback(() => {
    const items = drawnItemsRef.current
    const pKey = pendingPoolKeyRef.current
    if (!pKey || items.length === 0) return
    const remaining: GachaDrawItem[] = []
    items.forEach((it, idx) => {
      if (!committedIdxRef.current.has(idx)) {
        committedIdxRef.current.add(idx)
        remaining.push(it)
      }
    })
    if (remaining.length === 0) return
    const nextStore = commitRevealedItems(storeRef.current, pKey, remaining)
    storeRef.current = nextStore
    setStore(nextStore)
    scheduleSaveGachaStore(nextStore)
  }, [])

  const commitIndices = useCallback((indices: number[]) => {
    const items = drawnItemsRef.current
    const pKey = pendingPoolKeyRef.current
    if (!pKey || items.length === 0) return
    const toCommit: GachaDrawItem[] = []
    for (const idx of indices) {
      if (committedIdxRef.current.has(idx)) continue
      const it = items[idx]
      if (!it) continue
      committedIdxRef.current.add(idx)
      toCommit.push(it)
    }
    if (toCommit.length === 0) return
    const nextStore = commitRevealedItems(storeRef.current, pKey, toCommit)
    storeRef.current = nextStore
    setStore(nextStore)
    scheduleSaveGachaStore(nextStore)
  }, [])

  useEffect(() => {
    return () => {
      clearTimers()
      flushUncommittedDraws()
      flushSaveGachaStore()
    }
  }, [clearTimers, flushUncommittedDraws])

  // 首次进入抽卡页面且尚未选定卡池时，自动带入第一个可用收藏集
  useEffect(() => {
    if (!active || selectedSummary || quickPools.length === 0) return
    onSelectSummary(quickPools[0])
  }, [active, selectedSummary, quickPools, onSelectSummary])

  // 切换卡池时先将上一批未翻开的卡片落盘，再加载新卡池
  useEffect(() => {
    flushUncommittedDraws()
    const actId = selectedSummary?.dlcActId
    const lotteryId = selectedSummary?.dlcLotteryId
    if (!actId || !lotteryId) {
      setPool(null)
      setPoolError(null)
      return
    }

    let cancelled = false
    clearTimers()
    fx.clear()
    setPhase('idle')
    setTearProgress(0)
    setDrawnItems([])
    drawnItemsRef.current = []
    committedIdxRef.current = new Set()
    pendingPoolKeyRef.current = ''
    setFlippedSet(new Set())
    setLoadingPool(true)
    setPoolError(null)

    void window.api
      .getDressGachaPool(actId, lotteryId)
      .then((res) => {
        if (cancelled) return
        setPool(res)
      })
      .catch((err) => {
        if (cancelled) return
        const msg = errorMessage(err, '获取卡池信息失败')
        setPoolError(msg)
        setPool(null)
      })
      .finally(() => {
        if (!cancelled) setLoadingPool(false)
      })

    return () => {
      cancelled = true
    }
  }, [selectedSummary?.dlcActId, selectedSummary?.dlcLotteryId, clearTimers, flushUncommittedDraws, fx])

  // 卡池就绪后在浏览器空闲期低优先级预热图鉴缩略图，打开「概率与图鉴」时零等待出图
  useEffect(() => {
    if (!active || !pool || pool.cards.length === 0) return
    let cancelled = false
    const urls = pool.cards.slice(0, 24).map((c) => biliThumbUrl(c.cardImg, 400))
    let idx = 0
    let idleId: number | null = null
    let timerId: number | null = null

    const warmNext = (): void => {
      if (cancelled || idx >= urls.length) return
      // 每批预热 3 张，避免挤占主线程或带宽
      for (let i = 0; i < 3 && idx < urls.length; i += 1, idx += 1) {
        const img = new Image()
        img.decoding = 'async'
        img.src = urls[idx]
      }
      if (idx < urls.length) {
        timerId = window.setTimeout(schedule, 120)
      }
    }

    const schedule = (): void => {
      if (cancelled) return
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(warmNext, { timeout: 800 })
      } else {
        timerId = window.setTimeout(warmNext, 160)
      }
    }

    timerId = window.setTimeout(schedule, 300)
    return () => {
      cancelled = true
      if (idleId !== null && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId)
      }
      if (timerId !== null) {
        window.clearTimeout(timerId)
      }
    }
  }, [active, pool])

  const poolKey = selectedSummary?.key ?? ''
  const poolStats = useMemo(
    () => (poolKey && store.pools[poolKey] ? store.pools[poolKey] : emptyPoolStats()),
    [store, poolKey]
  )

  const maxBatchScarcity = useMemo(() => {
    let best = 10
    for (const item of drawnItems) {
      if (item.card.scarcity > best) best = item.card.scarcity
    }
    return best
  }, [drawnItems])

  const fireBurstAt = useCallback(
    (clientX: number, clientY: number, scarcity: number) => {
      const theme = getGachaRarityTheme(scarcity)
      fx.triggerBurst(clientX, clientY, {
        rgb: theme.glowRgb,
        softHex: theme.glowSoftHex,
        colors: theme.particleColors,
        power: scarcityToPower(scarcity)
      })
    },
    [fx]
  )

  const fireStageCenterBurst = useCallback(
    (scarcity: number) => {
      const el = stageRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      fireBurstAt(rect.left + rect.width / 2, rect.top + rect.height * 0.42, scarcity)
    },
    [fireBurstAt]
  )

  const enterRevealPhase = useCallback(
    (items: GachaDrawItem[], autoFlipAll: boolean) => {
      setPhase('reveal')
      setTearProgress(0)
      if (autoFlipAll) {
        const allIdx = items.map((_, idx) => idx)
        setFlippedSet(new Set(allIdx))
        commitIndices(allIdx)
        const best = items.reduce((m, it) => Math.max(m, it.card.scarcity), 10)
        if (best >= 30) {
          fireStageCenterBurst(best)
        }
        return
      }

      if (items.length === 1) {
        if (autoFlipCommon && items[0].card.scarcity >= 30) {
          // 默认翻卡开启时，单抽若出大/小隐藏则保留卡背让玩家亲自翻开
          setFlippedSet(new Set())
          return
        }
        setFlippedSet(new Set())
        const t = window.setTimeout(() => {
          setFlippedSet(new Set([0]))
          commitIndices([0])
          if (items[0].card.scarcity >= 30) {
            fireStageCenterBurst(items[0].card.scarcity)
          }
        }, 220)
        timersRef.current.push(t)
      } else if (autoFlipCommon) {
        // 默认翻卡：除大隐藏(40)与小隐藏(30)外，其余普通/稀有卡自动翻开并入库，隐藏款留给玩家手翻
        const commonIndices: number[] = []
        items.forEach((it, idx) => {
          if (it.card.scarcity < 30) commonIndices.push(idx)
        })
        setFlippedSet(new Set())
        if (commonIndices.length > 0) {
          const t = window.setTimeout(() => {
            setFlippedSet(new Set(commonIndices))
            commitIndices(commonIndices)
          }, 260)
          timersRef.current.push(t)
        }
      } else {
        setFlippedSet(new Set())
      }
    },
    [autoFlipCommon, commitIndices, fireStageCenterBurst]
  )

  const firePackMouthBurst = useCallback(
    (mouth: GachaPackMouthRect, scarcity: number) => {
      const theme = getGachaRarityTheme(scarcity)
      fx.triggerPackOpenBurst(mouth.centerX, mouth.y, mouth.width, {
        rgb: theme.glowRgb,
        softHex: theme.glowSoftHex,
        colors: theme.particleColors,
        power: scarcityToPower(scarcity)
      })
    },
    [fx]
  )

  const finishTearSequence = useCallback(
    (items: GachaDrawItem[], mouth?: GachaPackMouthRect) => {
      if (tearCompletedRef.current) return
      tearCompletedRef.current = true
      setTearProgress(1)
      setPhase('bursting')
      const best = items.reduce((m, it) => Math.max(m, it.card.scarcity), 10)
      if (mouth) {
        firePackMouthBurst(mouth, best)
      } else {
        const el = stageRef.current
        const rect = el?.getBoundingClientRect()
        firePackMouthBurst(
          {
            centerX: rect ? rect.left + rect.width / 2 : window.innerWidth / 2,
            y: rect ? rect.top + rect.height * 0.34 : window.innerHeight * 0.36,
            width: 280
          },
          best
        )
      }
      const t = window.setTimeout(() => {
        enterRevealPhase(items, false)
      }, 420)
      timersRef.current.push(t)
    },
    [enterRevealPhase, firePackMouthBurst]
  )

  const handleDraw = useCallback(
    (count: 1 | 10) => {
      if (!pool || !poolKey) return
      clearTimers()
      // 若上一批还有没翻完的卡片，先结算进背包再开启新一批
      flushUncommittedDraws()
      tearCompletedRef.current = false

      const prevStats = storeRef.current.pools[poolKey] ?? emptyPoolStats()
      // 仅生成抽卡结果，不提前写入 store（等玩家翻牌时逐张入库，避免剧透）
      const { items } = drawGachaCards(pool.cards, count, prevStats)

      // 预热卡面缩略图
      for (const it of items) {
        const img = new Image()
        img.src = biliThumbUrl(it.card.cardImg, count === 1 ? 640 : 400)
      }

      pendingPoolKeyRef.current = poolKey
      committedIdxRef.current = new Set()
      drawnItemsRef.current = items
      setDrawnItems(items)
      setBatchId((id) => id + 1)

      if (skipAnim || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        enterRevealPhase(items, true)
        return
      }

      setPreviewPullCount(null)
      setTearProgress(0)
      setFlippedSet(new Set())
      setPhase('tearing')
    },
    [pool, poolKey, skipAnim, clearTimers, flushUncommittedDraws, enterRevealPhase]
  )

  const handleTearDrag = useCallback(
    (progress: number, clientX: number, clientY: number, mouth?: GachaPackMouthRect) => {
      if (phase !== 'tearing' || tearCompletedRef.current) return
      setTearProgress(progress)

      const now = performance.now()
      if (progress > 0.04 && clientX > 0 && clientY > 0 && now - lastSparkAtRef.current > 28) {
        lastSparkAtRef.current = now
        const theme = getGachaRarityTheme(maxBatchScarcity)
        fx.emitTearSparks(clientX, clientY, theme.particleColors, 0.7 + progress * 0.9)
      }

      if (progress >= 0.94) {
        finishTearSequence(drawnItems, mouth)
      }
    },
    [phase, drawnItems, maxBatchScarcity, fx, finishTearSequence]
  )

  const handleQuickOpenPack = useCallback(
    (mouth: GachaPackMouthRect) => {
      if (phase !== 'tearing' || tearCompletedRef.current) return
      if (autoTearRafRef.current !== null) return
      const started = performance.now()
      const duration = 380
      const theme = getGachaRarityTheme(maxBatchScarcity)
      const halfW = mouth.width * 0.46
      const step = (now: number): void => {
        const p = Math.min(1, (now - started) / duration)
        const eased = 1 - (1 - p) ** 2.6
        setTearProgress(eased)
        if (now - lastSparkAtRef.current > 36) {
          lastSparkAtRef.current = now
          // 沿真实封口宽度从左到右发射撕裂星火
          const tipX = mouth.centerX - halfW + eased * halfW * 2
          fx.emitTearSparks(tipX, mouth.y, theme.particleColors, 0.9 + eased * 0.8)
        }
        if (p < 1) {
          autoTearRafRef.current = requestAnimationFrame(step)
        } else {
          autoTearRafRef.current = null
          finishTearSequence(drawnItems, mouth)
        }
      }
      autoTearRafRef.current = requestAnimationFrame(step)
    },
    [phase, drawnItems, maxBatchScarcity, fx, finishTearSequence]
  )

  const handleFlipCard = useCallback(
    (idx: number, rect: DOMRect) => {
      setFlippedSet((prev) => {
        if (prev.has(idx)) return prev
        const next = new Set(prev)
        next.add(idx)
        return next
      })
      commitIndices([idx])
      const item = drawnItems[idx]
      if (item && item.card.scarcity >= 30) {
        fireBurstAt(rect.left + rect.width / 2, rect.top + rect.height / 2, item.card.scarcity)
      }
    },
    [drawnItems, commitIndices, fireBurstAt]
  )

  const handleFlipAll = useCallback(() => {
    const unflipped: number[] = []
    drawnItems.forEach((_, idx) => {
      if (!flippedSet.has(idx)) unflipped.push(idx)
    })
    if (unflipped.length === 0) return

    unflipped.forEach((idx, order) => {
      const t = window.setTimeout(() => {
        setFlippedSet((prev) => {
          const next = new Set(prev)
          next.add(idx)
          return next
        })
        commitIndices([idx])
        const card = drawnItems[idx]?.card
        if (card && card.scarcity >= 30) {
          fireStageCenterBurst(card.scarcity)
        }
      }, order * 55)
      timersRef.current.push(t)
    })
  }, [drawnItems, flippedSet, commitIndices, fireStageCenterBurst])

  const handleResetPoolStats = useCallback(() => {
    if (!poolKey || poolStats.totalPulls === 0) return
    clearTimers()
    drawnItemsRef.current = []
    committedIdxRef.current = new Set()
    pendingPoolKeyRef.current = ''
    setDrawnItems([])
    setFlippedSet(new Set())
    setPhase('idle')

    const nextPools = { ...storeRef.current.pools }
    delete nextPools[poolKey]
    const nextStore: GachaStoreData = {
      pools: nextPools
    }
    storeRef.current = nextStore
    setStore(nextStore)
    saveGachaStore(nextStore)
    toast.success('已重置当前卡池的模拟抽卡记录')
  }, [poolKey, poolStats.totalPulls, clearTimers])

  const remainingUnflipped = drawnItems.length - flippedSet.size
  const hasOnlyHiddenUnflipped =
    remainingUnflipped > 0 &&
    drawnItems.every((it, idx) => flippedSet.has(idx) || it.card.scarcity >= 30)

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      {/* 顶部卡池信息与操作条 */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/60 bg-surface px-4 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {selectedSummary?.imageCover ? (
            <div className="h-9 w-7 shrink-0 overflow-hidden rounded-md border border-border/70 bg-muted/40">
              <BiliImage
                src={biliThumbUrl(selectedSummary.imageCover, 160)}
                fallbackSrc={selectedSummary.imageCover}
                alt={selectedSummary.name}
                iconSize="xs"
                className="size-full object-cover"
              />
            </div>
          ) : (
            <div className="flex h-9 w-7 shrink-0 items-center justify-center rounded-md border border-border/70 bg-muted/40 text-muted-foreground">
              <Dices className="size-4" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div
              title={selectedSummary?.name}
              className="truncate text-xs font-semibold text-foreground"
            >
              {selectedSummary?.name ?? '未选择收藏集卡池'}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <span className="truncate">
                {pool
                  ? `共 ${pool.cards.length} 张卡片${selectedSummary?.salePriceYuan != null ? ` · 单抽 ¥${selectedSummary.salePriceYuan}` : ''}`
                  : '请选择一个收藏集开始模拟抽卡'}
              </span>
              {pool && (
                <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-0.25 text-[10px] font-medium text-primary">
                  {pool.ratesSource === 'official' ? '官方全站概率' : '标准稀有度概率'}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <label
            title="跳过撕包与翻牌动画，直接展示全部结果（与默认翻卡互斥）"
            className="flex h-7.5 cursor-pointer items-center gap-1.5 rounded-lg border border-border/75 bg-card px-2 text-[11px] text-foreground transition-colors hover:bg-muted/40"
          >
            <Checkbox
              checked={skipAnim}
              onCheckedChange={(checked) => {
                setSkipAnim(checked)
                if (checked) setAutoFlipCommon(false)
              }}
            />
            <Zap className="size-3 text-amber-500" />
            <span>跳过动画</span>
          </label>

          <label
            title="发牌后自动翻开普通与稀有卡，仅保留大隐藏（橙）和小隐藏（紫）手动翻开（禁用一键全翻，且与跳过动画互斥）"
            className="flex h-7.5 cursor-pointer items-center gap-1.5 rounded-lg border border-border/75 bg-card px-2 text-[11px] text-foreground transition-colors hover:bg-muted/40"
          >
            <Checkbox
              checked={autoFlipCommon}
              onCheckedChange={(checked) => {
                setAutoFlipCommon(checked)
                if (checked) {
                  setSkipAnim(false)
                  // 若当前正处于翻牌阶段，立即翻开剩余的普通与稀有卡（仅保留大/小隐藏手动翻开）
                  if (phase === 'reveal' && drawnItems.length > 0) {
                    const commonToFlip: number[] = []
                    drawnItems.forEach((it, idx) => {
                      if (it.card.scarcity < 30 && !flippedSet.has(idx)) {
                        commonToFlip.push(idx)
                      }
                    })
                    if (commonToFlip.length > 0) {
                      setFlippedSet((prev) => {
                        const next = new Set(prev)
                        for (const idx of commonToFlip) next.add(idx)
                        return next
                      })
                      commitIndices(commonToFlip)
                    }
                  }
                }
              }}
            />
            <Sparkles className="size-3 text-fuchsia-500" />
            <span>默认翻卡</span>
          </label>

          <Button size="xs" variant="secondary" disabled={!pool} onClick={() => setOddsOpen(true)}>
            <BookOpen className="size-3.5" />
            概率与图鉴
          </Button>

          <Button size="xs" variant="secondary" onClick={() => setPickerOpen(true)}>
            <Layers className="size-3.5" />
            切换卡池
          </Button>

          {poolStats.totalPulls > 0 && (
            <Button
              size="xs"
              variant="ghost"
              onClick={handleResetPoolStats}
              title="重置当前卡池的抽数与图鉴记录"
            >
              <RotateCcw className="size-3.5" />
              重置
            </Button>
          )}

          <Button
            size="icon"
            variant="secondary"
            onClick={() => setSidebarCollapsed((v) => !v)}
            title={sidebarCollapsed ? '展开抽卡统计与背包' : '收起抽卡统计与背包'}
            aria-label={sidebarCollapsed ? '展开抽卡统计与背包' : '收起抽卡统计与背包'}
          >
            {sidebarCollapsed ? (
              <PanelRightOpen className="size-3.5" />
            ) : (
              <PanelRightClose className="size-3.5" />
            )}
          </Button>
        </div>
      </div>

      {/* 主体：左侧抽卡舞台 + 右侧常驻「已抽背包 / 抽卡记录」 */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div
          ref={stageRef}
          className="relative flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center overflow-x-hidden overflow-y-auto px-4 py-5"
        >
          {/* 体积光爆 + 镜头耀斑 + 拖尾星火 Canvas（仅激活时运行 rAF） */}
          <canvas
            ref={canvasRef}
            className="pointer-events-none absolute inset-0 z-30 size-full"
          />

          {!selectedSummary ? (
            <EmptyState
              icon={<Dices className="size-6" />}
              title="选择一个收藏集开始模拟抽卡"
              description="支持从热榜、广场或全站搜索任选收藏集，按 B 站真实卡池出率模拟一发与十发。"
              action={
                <Button size="sm" variant="primary" onClick={() => setPickerOpen(true)}>
                  选择收藏集卡池
                </Button>
              }
              className="max-w-md"
            />
          ) : !loadingPool && (poolError || !pool) ? (
            <EmptyState
              icon={<Sparkles className="size-6" />}
              title="卡池加载失败"
              description={poolError ?? '该收藏集暂时无法用于模拟抽卡，请切换其他卡池。'}
              action={
                <Button size="sm" variant="secondary" onClick={() => setPickerOpen(true)}>
                  切换其他卡池
                </Button>
              }
              className="max-w-md"
            />
          ) : phase === 'idle' || phase === 'tearing' || phase === 'bursting' ? (
            <div className="gacha-pack-enter relative z-10 flex flex-col items-center gap-5">
              <GachaBoosterPack
                coverUrl={selectedSummary.imageCover}
                title={selectedSummary.name || pool?.name || ''}
                priceYuan={selectedSummary.salePriceYuan}
                cardCount={pool?.cards.length}
                thickPack={
                  phase === 'idle' ? previewPullCount === 10 : drawnItems.length >= 10
                }
                tearing={phase === 'tearing'}
                bursting={phase === 'bursting'}
                tearProgress={tearProgress}
                pullCount={drawnItems.length || 1}
                maxScarcity={maxBatchScarcity}
                onStartTearDrag={handleTearDrag}
                onQuickOpen={handleQuickOpenPack}
              />

              {phase === 'idle' ? (
                <div className="flex h-10 items-center gap-3">
                  <Button
                    size="md"
                    variant="secondary"
                    disabled={loadingPool || !pool}
                    loading={loadingPool}
                    onMouseEnter={() => setPreviewPullCount(1)}
                    onMouseLeave={() => setPreviewPullCount(null)}
                    onFocus={() => setPreviewPullCount(1)}
                    onBlur={() => setPreviewPullCount(null)}
                    onClick={() => handleDraw(1)}
                    className="min-w-28"
                  >
                    {!loadingPool && <Sparkles className="size-4" />}
                    一发
                  </Button>
                  <Button
                    size="md"
                    variant="primary"
                    disabled={loadingPool || !pool}
                    loading={loadingPool}
                    onMouseEnter={() => setPreviewPullCount(10)}
                    onMouseLeave={() => setPreviewPullCount(null)}
                    onFocus={() => setPreviewPullCount(10)}
                    onBlur={() => setPreviewPullCount(null)}
                    onClick={() => handleDraw(10)}
                    className="min-w-28"
                  >
                    {!loadingPool && <Dices className="size-4" />}
                    十发
                  </Button>
                </div>
              ) : phase === 'tearing' ? (
                <div className="flex h-10 items-center justify-center">
                  <p className="text-xs text-muted-foreground">
                    按住顶部封口向右划开，或直接点击卡包一键拆开
                  </p>
                </div>
              ) : (
                <div className="h-10" />
              )}
            </div>
          ) : (
            <div className="relative z-10 flex w-full max-w-[min(100%,1560px,calc((100vh-215px)*1.82))] flex-col items-center gap-4 px-3">
              {drawnItems.length === 1 ? (
                <div key={batchId} className="flex justify-center">
                  <GachaFlipCard
                    item={drawnItems[0]}
                    index={0}
                    total={1}
                    flipped={flippedSet.has(0)}
                    large
                    onFlip={handleFlipCard}
                    onInspect={setInspectItem}
                  />
                </div>
              ) : (
                <div
                  key={batchId}
                  className="grid w-full grid-cols-2 gap-3 sm:grid-cols-5 sm:gap-3.5 lg:gap-4"
                >
                  {drawnItems.map((item, idx) => (
                    <GachaFlipCard
                      key={item.drawId}
                      item={item}
                      index={idx}
                      total={drawnItems.length}
                      flipped={flippedSet.has(idx)}
                      onFlip={handleFlipCard}
                      onInspect={setInspectItem}
                    />
                  ))}
                </div>
              )}

              <div className="flex min-h-9 flex-wrap items-center justify-center gap-2.5">
                {remainingUnflipped > 0 ? (
                  !autoFlipCommon ? (
                    <Button size="sm" variant="primary" onClick={handleFlipAll}>
                      <Sparkles className="size-3.5" />
                      一键全翻 ({remainingUnflipped})
                    </Button>
                  ) : hasOnlyHiddenUnflipped ? (
                    <span className="inline-flex animate-[bili-fade-in_200ms_ease-out] items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <Sparkles className="size-3.5 text-amber-500" />
                      点击卡背翻开隐藏款 ({remainingUnflipped})
                    </span>
                  ) : null
                ) : (
                  <div className="flex animate-[bili-fade-in_220ms_ease-out] flex-wrap items-center justify-center gap-2.5">
                    <Button size="sm" variant="secondary" onClick={() => handleDraw(1)}>
                      再来一发
                    </Button>
                    <Button size="sm" variant="primary" onClick={() => handleDraw(10)}>
                      再来十发
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        clearTimers()
                        flushUncommittedDraws()
                        setPhase('idle')
                      }}
                    >
                      返回卡包
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <GachaRecordSidebar
          pool={pool}
          stats={poolStats}
          priceYuan={selectedSummary?.salePriceYuan ?? null}
          collapsed={sidebarCollapsed}
          onInspect={setInspectItem}
        />
      </div>

      <GachaPoolPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        quickPools={quickPools}
        activeKey={selectedSummary?.key ?? null}
        onSelect={onSelectSummary}
      />

      <GachaOddsCollectionDialog
        open={oddsOpen}
        onOpenChange={setOddsOpen}
        pool={pool}
        stats={poolStats}
        onInspectCard={(item) => setInspectItem(item)}
      />

      <GachaCardInspectDialog item={inspectItem} onClose={() => setInspectItem(null)} />
    </div>
  )
})
