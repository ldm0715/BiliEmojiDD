import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Virtuoso,
  VirtuosoGrid,
  type GridStateSnapshot,
  type VirtuosoGridHandle
} from 'react-virtuoso'
import {
  ArrowLeft,
  ArrowUp,
  Check,
  Clock,
  Dices,
  Download,
  Eye,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  UserCheck,
  X
} from 'lucide-react'
import { toast } from 'sonner'
import type {
  ConfigSnapshot,
  DownloadProgressEvent,
  DressCollection,
  DressCollectionSummary,
  DressDownloadMode,
  DressHotRankType
} from '@shared/types'
import Badge from '@/components/smoothui/badge'
import Checkbox from '@/components/smoothui/checkbox'
import { EASE_OUT } from '@/components/smoothui/lib/animation'
import Progress from '@/components/smoothui/progress'
import { ImageLightbox, type LightboxItem } from '@/components/ImageLightbox'
import { PaginationBar } from '@/components/PaginationBar'
import { SearchInputWithHistory } from '@/components/SearchInputWithHistory'
import { SelectionDock } from '@/components/SelectionDock'
import { BiliImage } from '@/components/ui/bili-image'
import { Button } from '@/components/ui/button'
import { CardCheckbox } from '@/components/ui/card-checkbox'
import { DensityToggle } from '@/components/ui/density-toggle'
import { Segmented } from '@/components/ui/segmented'
import { SplitButton } from '@/components/ui/split-button'
import { EmptyState } from '@/components/ui/surface'
import {
  useGridDensityTransition,
  VIRTUAL_GRID_COMPONENTS,
  VIRTUAL_GRID_DOCK_COMPONENTS,
  VIRTUAL_GRID_INCREASE_VIEWPORT,
  VIRTUAL_SIDEBAR_COMPONENTS,
  type GridDensityPresets
} from '@/components/ui/virtual-grid'
import { collectionQueueKey, type DownloadQueueActions } from '@/hooks/useDownloadQueue'
import type { DressTab, GridDensity, NavigationIntent } from '@/types/navigation'
import { biliThumbUrl } from '@/lib/biliImage'
import { errorMessage } from '@/lib/format'
import { cn } from '@/lib/utils'

interface DressPageProps {
  active: boolean
  snapshot: ConfigSnapshot | null
  queue: DownloadQueueActions
  onGoSetting: () => void
  onOpenGacha: (summary: DressCollectionSummary) => void
  intent: NavigationIntent | null
  onIntentConsumed: (id: number) => void
}

const DRESS_TAB_OPTIONS: Array<{ value: DressTab; label: string }> = [
  { value: 'plaza', label: '收藏集广场' },
  { value: 'hot', label: '热榜' },
  { value: 'mine', label: '我的收藏集' }
]

const HOT_RANK_OPTIONS: Array<{ value: DressHotRankType; label: string }> = [
  { value: 'daily', label: '日榜' },
  { value: 'weekly', label: '周榜' },
  { value: 'monthly', label: '月榜' }
]

const DRESS_TAB_ORDER: Record<DressTab, number> = {
  plaza: 0,
  hot: 1,
  mine: 2
}

const HOT_RANK_ORDER: Record<DressHotRankType, number> = {
  daily: 0,
  weekly: 1,
  monthly: 2
}

/**
 * 整页横向滑切变体（旧页整页滑出、新页整页从对侧滑入，不按重叠项原地 diff 闪烁）
 */
const VIEW_SLIDE_VARIANTS = {
  enter: (dir: 1 | -1) => ({
    x: `${dir * 100}%`,
    opacity: 0.92
  }),
  center: {
    x: '0%',
    opacity: 1
  },
  exit: (dir: 1 | -1) => ({
    x: `${-dir * 100}%`,
    opacity: 0.92
  })
}

const VIEW_SLIDE_TRANSITION = {
  duration: 0.24,
  ease: [0.22, 1, 0.36, 1] as const
}

interface HotRankBucket {
  pages: DressCollectionSummary[][]
  page: number
  nextPage: number
  hasMore: boolean
  loaded: boolean
}

function createInitialHotBuckets(): Record<DressHotRankType, HotRankBucket> {
  return {
    daily: { pages: [], page: 1, nextPage: 1, hasMore: true, loaded: false },
    weekly: { pages: [], page: 1, nextPage: 1, hasMore: true, loaded: false },
    monthly: { pages: [], page: 1, nextPage: 1, hasMore: true, loaded: false }
  }
}

interface DressDetailState {
  summary: DressCollectionSummary
  collection: DressCollection
}

const CARD_GRID_CLASS: Record<GridDensity, string> = {
  compact: 'grid-cols-[repeat(auto-fill,minmax(144px,1fr))] gap-2.5',
  normal: 'grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-3.5',
  large: 'grid-cols-[repeat(auto-fill,minmax(216px,1fr))] gap-4'
}

const CARD_GRID_PRESETS: GridDensityPresets = {
  compact: { minWidth: '144px', gap: '0.625rem' },
  normal: { minWidth: '176px', gap: '0.875rem' },
  large: { minWidth: '216px', gap: '1rem' }
}

const NOOP_PAGE_CHANGE = (): void => undefined

interface ScarcityBadgeMeta {
  label: string
  pillClass: string
  textClass: string
}

function getScarcityMeta(scarcity: number | null): ScarcityBadgeMeta | null {
  if (scarcity === 40) {
    return {
      label: '大隐藏',
      pillClass: 'bg-amber-500/90 text-white shadow-xs',
      textClass: 'text-amber-600 dark:text-amber-400'
    }
  }
  if (scarcity === 30) {
    return {
      label: '小隐藏',
      pillClass: 'bg-fuchsia-500/90 text-white shadow-xs',
      textClass: 'text-fuchsia-600 dark:text-fuchsia-400'
    }
  }
  if (scarcity === 20) {
    return {
      label: '稀有',
      pillClass: 'bg-sky-500/90 text-white shadow-xs',
      textClass: 'text-sky-600 dark:text-sky-400'
    }
  }
  return null
}

interface DressResultCardProps {
  item: DressCollectionSummary
  checked: boolean
  selectionMode: boolean
  isDone: boolean
  inQueue: boolean
  isLoading: boolean
  onOpen: (item: DressCollectionSummary) => void
  onToggleSelect: (key: string, checked: boolean) => void
}

const DressResultCard = memo(function DressResultCard({
  item,
  checked,
  selectionMode,
  isDone,
  inQueue,
  isLoading,
  onOpen,
  onToggleSelect
}: DressResultCardProps) {
  return (
    <div
      onClick={() => onOpen(item)}
      className={cn(
        'group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-card transition-[border-color,transform] duration-150 [contain:layout_paint] hover:border-primary/45 active:scale-[0.98]',
        checked ? 'border-primary ring-2 ring-primary/25' : 'border-border/75'
      )}
    >
      {item.isCollection && !isDone && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'absolute top-2 left-2 z-10 flex transition-opacity duration-150',
            checked || selectionMode ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          )}
        >
          <CardCheckbox
            checked={checked}
            onCheckedChange={(v) => onToggleSelect(item.key, v)}
            aria-label={`选择 ${item.name}`}
          />
        </div>
      )}

      <div className="pointer-events-none absolute top-2 right-2 z-10 flex flex-wrap items-center justify-end gap-1">
        {item.rank != null ? (
          <span
            className={cn(
              'rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums',
              item.rank === 1
                ? 'bg-amber-500 text-white'
                : item.rank === 2
                  ? 'bg-slate-400 text-white'
                  : item.rank === 3
                    ? 'bg-amber-700 text-white'
                    : 'bg-black/65 text-white'
            )}
          >
            TOP{item.rank}
          </span>
        ) : item.ownedCount != null && item.totalCount != null && item.totalCount > 0 ? (
          <span className="rounded-full bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white">
            {item.ownedCount}/{item.totalCount}
          </span>
        ) : (
          <span className="rounded-full bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white">
            {item.categoryName}
          </span>
        )}
        {isDone && (
          <span className="inline-flex items-center gap-0.5 rounded-full bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
            <Check className="size-2.5 text-emerald-400" />
            已下
          </span>
        )}
        {inQueue && (
          <span className="inline-flex items-center gap-0.5 rounded-full bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
            <Clock className="size-2.5 text-sky-300" />
            队列
          </span>
        )}
      </div>

      <div className="relative aspect-[3/4] w-full overflow-hidden bg-muted/40">
        {item.imageCover ? (
          <BiliImage
            src={biliThumbUrl(item.imageCover, 400)}
            fallbackSrc={item.imageCover}
            alt={item.name}
            iconSize="md"
            className="size-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
            无封面
          </div>
        )}
        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/50">
            <Loader2 className="size-6 animate-spin text-white" />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1 border-t border-border/50 p-2.5">
        <div
          title={item.name}
          className="line-clamp-2 min-h-[2.2rem] text-xs leading-snug font-medium text-foreground"
        >
          {item.name}
        </div>
        <div className="flex items-center justify-between gap-1 text-[10px] text-muted-foreground">
          {item.saleCountDesc ? (
            <span className="truncate font-medium text-primary">{item.saleCountDesc}</span>
          ) : item.cardNum != null ? (
            <span className="font-medium text-primary">持有 {item.cardNum} 张</span>
          ) : (
            <span className="font-medium text-primary">
              {item.salePriceYuan !== null ? `¥${item.salePriceYuan}` : '暂无价格'}
            </span>
          )}
          {item.dlcLotteryId && <span className="shrink-0 font-mono">#{item.dlcLotteryId}</span>}
        </div>
      </div>
    </div>
  )
})

interface DressSidebarItemProps {
  item: DressCollectionSummary
  isActive: boolean
  isDone: boolean
  inQueue: boolean
  isLoading: boolean
  onOpen: (item: DressCollectionSummary) => void
}

const DressSidebarItem = memo(function DressSidebarItem({
  item,
  isActive,
  isDone,
  inQueue,
  isLoading,
  onOpen
}: DressSidebarItemProps) {
  return (
    <div className="px-2.5 pb-1">
      <button
        type="button"
        onClick={() => onOpen(item)}
        className={cn(
          'flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors duration-120',
          isActive
            ? 'bg-primary/12 text-foreground ring-1 ring-primary/25'
            : 'hover:bg-muted/60',
          !item.isCollection && 'opacity-55'
        )}
      >
        <div className="h-12 w-9 shrink-0 overflow-hidden rounded-lg border border-border/60 bg-muted/40">
          {item.imageCover ? (
            <BiliImage
              src={biliThumbUrl(item.imageCover, 400)}
              fallbackSrc={item.imageCover}
              alt={item.name}
              iconSize="xs"
              loading="eager"
              className="size-full object-cover"
            />
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 text-xs leading-snug font-medium text-foreground">
            {item.name}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
            {item.rank != null ? (
              <span className="font-medium text-primary tabular-nums">TOP{item.rank}</span>
            ) : item.ownedCount != null && item.totalCount != null && item.totalCount > 0 ? (
              <span className="text-primary">
                {item.ownedCount}/{item.totalCount}
              </span>
            ) : (
              item.salePriceYuan !== null && (
                <span className="text-primary">¥{item.salePriceYuan}</span>
              )
            )}
            {isDone && <span className="text-success">已下</span>}
            {inQueue && <span className="text-brand-blue">队列</span>}
          </div>
        </div>
        {isLoading && <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" />}
      </button>
    </div>
  )
})

export const DressPage = memo(function DressPage({
  active,
  snapshot,
  queue,
  onGoSetting,
  onOpenGacha,
  intent,
  onIntentConsumed
}: DressPageProps) {
  const [tab, setTab] = useState<DressTab>('plaza')
  const [keyword, setKeyword] = useState('')
  const [activeQuery, setActiveQuery] = useState('')
  const [mineFilter, setMineFilter] = useState('')
  const [history, setHistory] = useState<string[]>([])
  const [onlyCollections, setOnlyCollections] = useState(true)
  const [density, setDensity] = useState<GridDensity>('normal')
  const [searching, setSearching] = useState(false)
  const [searchResults, setSearchResults] = useState<DressCollectionSummary[]>([])
  // 收藏集广场按页缓存（每页固定 20 条，页码从 1 开始），翻页按需拉取
  const [feedPages, setFeedPages] = useState<DressCollectionSummary[][]>([])
  const [feedPage, setFeedPage] = useState(1)
  const [feedNextSite, setFeedNextSite] = useState(0)
  const [feedHasMore, setFeedHasMore] = useState(true)
  const [loadingFeed, setLoadingFeed] = useState(false)
  const [loadingFeedPage, setLoadingFeedPage] = useState(false)
  const feedLoadedRef = useRef(false)
  // 收藏集热榜（日/周/月榜各自按页缓存，每页 20 条，共前 100 名）
  const [hotType, setHotType] = useState<DressHotRankType>('daily')
  const [hotBuckets, setHotBuckets] = useState<Record<DressHotRankType, HotRankBucket>>(
    createInitialHotBuckets
  )
  const [loadingHot, setLoadingHot] = useState(false)
  const [loadingHotPage, setLoadingHotPage] = useState(false)
  const hotBucketsRef = useRef(hotBuckets)
  hotBucketsRef.current = hotBuckets
  const hotTypeRef = useRef(hotType)
  hotTypeRef.current = hotType
  // 我的收藏集（需登录 Cookie）
  const [myItems, setMyItems] = useState<DressCollectionSummary[]>([])
  const [loadingMine, setLoadingMine] = useState(false)
  const [mineError, setMineError] = useState<string | null>(null)
  const [showMineOwnership, setShowMineOwnership] = useState(true)
  const mineLoadedCookieRef = useRef<string | null>(null)
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [downloadedKeys, setDownloadedKeys] = useState<Set<string>>(new Set())

  // 详情态
  const [detail, setDetail] = useState<DressDetailState | null>(null)
  const [loadingDetailKey, setLoadingDetailKey] = useState<string | null>(null)
  const [detailTab, setDetailTab] = useState<'image' | 'video'>('image')
  const [detailDownloaded, setDetailDownloaded] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [progress, setProgress] = useState<DownloadProgressEvent | null>(null)
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null)
  const [activeVideoIdx, setActiveVideoIdx] = useState(0)
  const [videoSourceIdx, setVideoSourceIdx] = useState(0)
  const [videoTabVisitedKey, setVideoTabVisitedKey] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const videoWasPlayingRef = useRef(false)
  const searchGridRef = useRef<VirtuosoGridHandle | null>(null)
  const searchScrollerRef = useRef<HTMLElement | null>(null)
  const tabScrollTopRef = useRef<Record<string, number>>({})
  const tabGridStateRef = useRef<Record<string, GridStateSnapshot>>({})
  const restoringViewKeyRef = useRef<string | null>(null)
  const [showBackToTop, setShowBackToTop] = useState(false)
  const detailGridRef = useRef<VirtuosoGridHandle | null>(null)
  const searchGridTransition = useGridDensityTransition(density, CARD_GRID_PRESETS, active && !detail)
  const detailGridTransition = useGridDensityTransition(
    density,
    CARD_GRID_PRESETS,
    active && Boolean(detail) && detailTab === 'image'
  )
  const detailScrollRef = useRef<HTMLDivElement | null>(null)
  const detailImageCanvasRef = useRef<HTMLDivElement | null>(null)
  const toolbarSlotRef = useRef<HTMLDivElement | null>(null)
  const [viewSwitchDir, setViewSwitchDir] = useState<1 | -1>(1)
  const detailOpenKeyRef = useRef<string | null>(null)
  const lastAnimatedDetailKeyRef = useRef<string | null>(null)
  const videoRefreshAtRef = useRef<Map<string, number>>(new Map())

  const downloadDir = snapshot?.config.downloadDir
  const cookie = snapshot?.config.cookie ?? ''
  const hasCookie = Boolean(cookie.trim())
  const cookieState = snapshot?.cookieState ?? 'no_cookie'
  const cookieInvalid = hasCookie && cookieState === 'invalid'

  useEffect(() => {
    if (detail) {
      detailScrollRef.current?.scrollTo({ top: 0 })
      detailGridRef.current?.scrollTo({ top: 0 })
      videoWasPlayingRef.current = false
    } else {
      setVideoTabVisitedKey(null)
      videoWasPlayingRef.current = false
    }
  }, [detail?.summary.key])

  // 首次在当前收藏集切到视频 Tab 时标记为已挂载，之后在「静态卡片 <-> 动态视频」间保活不重建
  useEffect(() => {
    if (detail && detailTab === 'video' && videoTabVisitedKey !== detail.summary.key) {
      setVideoTabVisitedKey(detail.summary.key)
    }
  }, [detail, detailTab, videoTabVisitedKey])

  // 侧栏切换收藏集时原地复用 VirtuosoGrid，通过 WAAPI 播放与标题栏同步的纯 GPU 浮现动效
  useLayoutEffect(() => {
    const key = detail?.summary.key ?? null
    if (!key) {
      lastAnimatedDetailKeyRef.current = null
      return
    }
    const prevKey = lastAnimatedDetailKeyRef.current
    lastAnimatedDetailKeyRef.current = key
    if (!prevKey || prevKey === key || detailTab !== 'image') return
    const el = detailImageCanvasRef.current
    if (!el || typeof el.animate !== 'function') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    el.getAnimations().forEach((a) => a.cancel())
    el.animate(
      [
        { opacity: 0.72, transform: 'translate3d(0, 6px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' }
      ],
      { duration: 150, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    )
  }, [detail?.summary.key, detailTab])

  // 一级 Tab 切换时，顶部工具栏插槽跟随方向轻推
  const lastToolbarTabRef = useRef<DressTab>(tab)
  useLayoutEffect(() => {
    const prevTab = lastToolbarTabRef.current
    lastToolbarTabRef.current = tab
    if (prevTab === tab) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const dir = DRESS_TAB_ORDER[tab] > DRESS_TAB_ORDER[prevTab] ? 1 : -1
    const slot = toolbarSlotRef.current
    if (slot && typeof slot.animate === 'function') {
      slot.getAnimations().forEach((a) => a.cancel())
      slot.animate(
        [
          { opacity: 0.6, transform: `translate3d(${dir * 12}px, 0, 0)` },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' }
        ],
        { duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      )
    }
  }, [tab])

  // 离开收藏集页或切离视频 Tab 时记住播放状态并暂停，切回时自动续播
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (!active || detailTab !== 'video') {
      if (!video.paused) {
        videoWasPlayingRef.current = true
        video.pause()
      } else {
        videoWasPlayingRef.current = false
      }
    } else if (videoWasPlayingRef.current) {
      videoWasPlayingRef.current = false
      void video.play().catch(() => undefined)
    }
  }, [active, detailTab])

  useEffect(() => {
    void window.api.listSearchHistory('dress').then(setHistory).catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!downloading) return
    return window.api.onDownloadProgress((ev) => setProgress(ev))
  }, [downloading])

  const loadFeed = useCallback(async (forceRefresh = false): Promise<void> => {
    setLoadingFeed(true)
    try {
      const page = await window.api.getDressFeed(0, forceRefresh)
      feedLoadedRef.current = true
      setFeedPages(page.items.length > 0 ? [page.items] : [])
      setFeedPage(1)
      setFeedNextSite(page.nextSite)
      setFeedHasMore(page.isMore)
      searchGridRef.current?.scrollTo({ top: 0 })
      if (forceRefresh) {
        toast.success(`已刷新收藏集广场，本页 ${page.items.length} 个`)
      }
    } catch (err) {
      if (forceRefresh) {
        toast.error(errorMessage(err, '加载收藏集广场失败'))
      }
    } finally {
      setLoadingFeed(false)
    }
  }, [])

  // 仅拉取下一页并追加到 feedPages（供主页触底滚动与侧栏翻页共享）
  const fetchNextFeedPage = useCallback(async (): Promise<number | null> => {
    if (loadingFeedPage || !feedHasMore) return null
    setLoadingFeedPage(true)
    try {
      const next = await window.api.getDressFeed(feedNextSite, false)
      setFeedNextSite(next.nextSite)
      setFeedHasMore(next.isMore)
      if (next.items.length > 0) {
        let nextPageNum = feedPages.length + 1
        setFeedPages((prev) => {
          const seen = new Set(prev.flat().map((item) => item.key))
          const deduped = next.items.filter((item) => !seen.has(item.key))
          if (deduped.length === 0) {
            nextPageNum = prev.length
            return prev
          }
          const updated = [...prev, deduped]
          nextPageNum = updated.length
          return updated
        })
        return nextPageNum
      }
      setFeedHasMore(false)
      return null
    } catch (err) {
      toast.error(errorMessage(err, '加载更多收藏集失败'))
      return null
    } finally {
      setLoadingFeedPage(false)
    }
  }, [loadingFeedPage, feedHasMore, feedNextSite, feedPages.length])

  const handleSidebarPageChange = useCallback(
    async (targetPage: number): Promise<void> => {
      if (targetPage < 1 || loadingFeedPage) return
      if (targetPage <= feedPages.length) {
        setFeedPage(targetPage)
        return
      }
      if (!feedHasMore) return
      const loadedPage = await fetchNextFeedPage()
      if (loadedPage !== null) {
        setFeedPage(loadedPage)
      }
    },
    [loadingFeedPage, feedPages.length, feedHasMore, fetchNextFeedPage]
  )

  const loadMine = useCallback(
    async (forceRefresh = false): Promise<void> => {
      if (!cookie.trim()) return
      setLoadingMine(true)
      setMineError(null)
      try {
        const res = await window.api.getMyDressCollections(forceRefresh)
        mineLoadedCookieRef.current = cookie
        setMyItems(res.items)
        searchGridRef.current?.scrollTo({ top: 0 })
        if (forceRefresh) {
          toast.success(`已刷新我的收藏集，共 ${res.items.length} 个`)
        }
      } catch (err) {
        const msg = errorMessage(err, '获取我的收藏集失败')
        setMineError(msg)
        if (forceRefresh) {
          toast.error(msg)
        }
      } finally {
        setLoadingMine(false)
      }
    },
    [cookie]
  )

  // Cookie 变化或退出登录时清空已缓存的「我的收藏集」，防止切换账号后残留旧数据
  useEffect(() => {
    if (mineLoadedCookieRef.current !== null && mineLoadedCookieRef.current !== cookie) {
      mineLoadedCookieRef.current = null
      setMyItems([])
      setMineError(null)
      setSelectedKeys(new Set())
      if (tab === 'mine') {
        setDetail(null)
      }
    }
  }, [cookie, tab])

  // 首次进入收藏集页时自动拉取默认广场第 1 页（带 6 小时本地磁盘缓存，不重复请求）
  useEffect(() => {
    if (!active || tab !== 'plaza' || feedLoadedRef.current || loadingFeed) return
    void loadFeed(false)
  }, [active, tab, loadingFeed, loadFeed])

  const loadHotFirstPage = useCallback(
    async (targetType: DressHotRankType, forceRefresh = false): Promise<void> => {
      setLoadingHot(true)
      try {
        const res = await window.api.getDressHotRank(targetType, 1, forceRefresh)
        setHotBuckets((prev) => ({
          ...prev,
          [targetType]: {
            pages: res.items.length > 0 ? [res.items] : [],
            page: 1,
            nextPage: res.nextPage,
            hasMore: res.hasMore,
            loaded: true
          }
        }))
        searchGridRef.current?.scrollTo({ top: 0 })
        if (forceRefresh) {
          const label =
            HOT_RANK_OPTIONS.find((opt) => opt.value === targetType)?.label ?? '热榜'
          toast.success(`已刷新收藏集${label}，本页 ${res.items.length} 个`)
        }
      } catch (err) {
        if (forceRefresh) {
          toast.error(errorMessage(err, '加载收藏集热榜失败'))
        }
      } finally {
        setLoadingHot(false)
      }
    },
    []
  )

  const fetchNextHotPage = useCallback(
    async (targetType: DressHotRankType): Promise<number | null> => {
      const bucket = hotBucketsRef.current[targetType]
      if (loadingHotPage || !bucket.hasMore) return null
      setLoadingHotPage(true)
      try {
        const res = await window.api.getDressHotRank(targetType, bucket.nextPage, false)
        let nextPageNum: number | null = null
        setHotBuckets((prev) => {
          const cur = prev[targetType]
          const seen = new Set(cur.pages.flat().map((item) => item.key))
          const deduped = res.items.filter((item) => !seen.has(item.key))
          const updatedPages = deduped.length > 0 ? [...cur.pages, deduped] : cur.pages
          nextPageNum = deduped.length > 0 ? updatedPages.length : null
          return {
            ...prev,
            [targetType]: {
              ...cur,
              pages: updatedPages,
              nextPage: res.nextPage,
              hasMore: res.hasMore,
              loaded: true
            }
          }
        })
        return nextPageNum
      } catch (err) {
        toast.error(errorMessage(err, '加载更多热榜收藏集失败'))
        return null
      } finally {
        setLoadingHotPage(false)
      }
    },
    [loadingHotPage]
  )

  const handleHotSidebarPageChange = useCallback(
    async (targetPage: number): Promise<void> => {
      const curType = hotTypeRef.current
      const bucket = hotBucketsRef.current[curType]
      if (targetPage < 1 || loadingHotPage) return
      if (targetPage <= bucket.pages.length) {
        setHotBuckets((prev) => ({
          ...prev,
          [curType]: { ...prev[curType], page: targetPage }
        }))
        return
      }
      if (!bucket.hasMore) return
      const loadedPage = await fetchNextHotPage(curType)
      if (loadedPage !== null) {
        setHotBuckets((prev) => ({
          ...prev,
          [curType]: { ...prev[curType], page: loadedPage }
        }))
      }
    },
    [loadingHotPage, fetchNextHotPage]
  )

  const activeViewKey = tab === 'hot' ? `hot:${hotType}` : tab
  const activeViewKeyRef = useRef(activeViewKey)
  activeViewKeyRef.current = activeViewKey

  const updateBackToTop = useCallback((top: number) => {
    setShowBackToTop((prev) => {
      const next = top > 360
      return prev === next ? prev : next
    })
  }, [])

  const handleScrollToTop = useCallback(() => {
    restoringViewKeyRef.current = null
    tabScrollTopRef.current[activeViewKey] = 0
    const prev = tabGridStateRef.current[activeViewKey]
    if (prev) {
      tabGridStateRef.current[activeViewKey] = { ...prev, scrollTop: 0 }
    }
    setShowBackToTop(false)
    const scroller = searchScrollerRef.current
    if (scroller) {
      scroller.scrollTo({ top: 0, behavior: 'smooth' })
    } else {
      searchGridRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, [activeViewKey])

  // 切换 Tab / 榜单时，标记需要恢复滚动进度的视图，并同步回到顶部按钮显隐
  useEffect(() => {
    const savedTop = tabScrollTopRef.current[activeViewKey] ?? 0
    restoringViewKeyRef.current = savedTop > 0 ? activeViewKey : null
    updateBackToTop(savedTop)
  }, [activeViewKey, updateBackToTop])

  const saveCurrentScrollTop = useCallback(() => {
    const scroller = searchScrollerRef.current
    if (!scroller) return
    const top = scroller.scrollTop
    tabScrollTopRef.current[activeViewKey] = top
    const prev = tabGridStateRef.current[activeViewKey]
    if (prev) {
      tabGridStateRef.current[activeViewKey] = {
        ...prev,
        scrollTop: top
      }
    }
  }, [activeViewKey])

  const handleHotTypeChange = useCallback(
    (nextType: DressHotRankType): void => {
      if (nextType === hotType) return
      saveCurrentScrollTop()
      setViewSwitchDir(HOT_RANK_ORDER[nextType] > HOT_RANK_ORDER[hotType] ? 1 : -1)
      setHotType(nextType)
      setDetail(null)
      setSelectedKeys(new Set())
    },
    [hotType, saveCurrentScrollTop]
  )

  // 切换到「热榜」或切换日/周/月榜时，按需拉取第 1 页（30 分钟磁盘缓存）
  useEffect(() => {
    if (!active || tab !== 'hot' || loadingHot) return
    if (hotBuckets[hotType].loaded) return
    void loadHotFirstPage(hotType, false)
  }, [active, tab, hotType, hotBuckets, loadingHot, loadHotFirstPage])

  // 切换到「我的收藏集」Tab 且已登录时自动拉取（带 30 分钟磁盘缓存）
  useEffect(() => {
    if (!active || tab !== 'mine' || !hasCookie || cookieInvalid || loadingMine) return
    if (mineLoadedCookieRef.current === cookie) return
    void loadMine(false)
  }, [active, tab, hasCookie, cookieInvalid, cookie, loadingMine, loadMine])

  const handleTabChange = useCallback(
    (nextTab: DressTab): void => {
      if (nextTab === tab) return
      saveCurrentScrollTop()
      setViewSwitchDir(DRESS_TAB_ORDER[nextTab] > DRESS_TAB_ORDER[tab] ? 1 : -1)
      setTab(nextTab)
      setDetail(null)
      setSelectedKeys(new Set())
    },
    [tab, saveCurrentScrollTop]
  )

  const setSearchGridHandle = useCallback((handle: VirtuosoGridHandle | null) => {
    if (handle !== null) {
      searchGridRef.current = handle
    }
  }, [])

  const setSearchScroller = useCallback((el: HTMLElement | Window | null) => {
    if (el instanceof HTMLElement) {
      searchScrollerRef.current = el
    }
  }, [])

  const isHotTab = tab === 'hot'
  const isMineTab = tab === 'mine'
  const isSearchMode = tab === 'plaza' && activeQuery.length > 0
  const currentHotBucket = hotBuckets[hotType]
  // 主页网格展示已加载的全量列表（滚动触底自动加载），详情侧栏按 20 条一页分页切换
  const allFeedItems = useMemo(() => feedPages.flat(), [feedPages])
  const allHotItems = useMemo(() => currentHotBucket.pages.flat(), [currentHotBucket.pages])
  const results = isMineTab
    ? myItems
    : isHotTab
      ? allHotItems
      : isSearchMode
        ? searchResults
        : allFeedItems

  const visibleResults = useMemo(() => {
    if (isMineTab) {
      const kw = mineFilter.trim().toLowerCase()
      if (!kw) return myItems
      return myItems.filter(
        (item) =>
          item.name.toLowerCase().includes(kw) ||
          (item.dlcActId && item.dlcActId.includes(kw)) ||
          (item.dlcLotteryId && item.dlcLotteryId.includes(kw))
      )
    }
    if (isHotTab || !isSearchMode) return results
    return onlyCollections ? results.filter((item) => item.isCollection) : results
  }, [isMineTab, isHotTab, mineFilter, myItems, results, isSearchMode, onlyCollections])

  const sidebarItems = useMemo(() => {
    if (isMineTab || isSearchMode) return visibleResults
    if (isHotTab) return currentHotBucket.pages[currentHotBucket.page - 1] ?? []
    return feedPages[feedPage - 1] ?? []
  }, [isMineTab, isHotTab, isSearchMode, visibleResults, currentHotBucket, feedPages, feedPage])

  const detailSidebarIndex = useMemo(() => {
    if (!detail) return -1
    return sidebarItems.findIndex((item) => item.key === detail.summary.key)
  }, [detail, sidebarItems])

  const sidebarPage =
    isMineTab || isSearchMode ? 1 : isHotTab ? currentHotBucket.page : feedPage
  const sidebarTotalPages =
    isMineTab || isSearchMode
      ? 1
      : isHotTab
        ? Math.max(1, currentHotBucket.pages.length)
        : Math.max(1, feedPages.length)
  const sidebarHasMore = isHotTab
    ? currentHotBucket.hasMore
    : !isMineTab && !isSearchMode && feedHasMore
  const sidebarLoading = isHotTab ? loadingHotPage : loadingFeedPage
  const handleSidebarPaginationChange = useCallback(
    (nextPage: number): void => {
      if (isMineTab || isSearchMode) return
      if (isHotTab) {
        void handleHotSidebarPageChange(nextPage)
        return
      }
      void handleSidebarPageChange(nextPage)
    },
    [isMineTab, isHotTab, isSearchMode, handleHotSidebarPageChange, handleSidebarPageChange]
  )

  const lastListCheckRef = useRef<{
    items: DressCollectionSummary[] | null
    dir?: string
    at: number
  }>({ items: null, dir: undefined, at: 0 })

  // 检测当前搜索结果里哪些收藏集已下载（结果或目录变更时立即检测；来回切页 3 秒内跳过冗余 IPC）
  useEffect(() => {
    if (!active || visibleResults.length === 0) return
    const prev = lastListCheckRef.current
    if (prev.items === visibleResults && prev.dir === downloadDir && Date.now() - prev.at < 3000) {
      return
    }
    lastListCheckRef.current = { items: visibleResults, dir: downloadDir, at: Date.now() }
    let cancelled = false
    void window.api
      .checkDownloaded(visibleResults.map((s) => ({ kind: 'coll' as const, name: s.name })))
      .then((flags) => {
        if (cancelled) return
        const next = new Set<string>()
        visibleResults.forEach((item, idx) => {
          if (flags[idx]) next.add(item.key)
        })
        setDownloadedKeys((prev) => {
          if (prev.size === next.size) {
            let same = true
            for (const key of next) {
              if (!prev.has(key)) {
                same = false
                break
              }
            }
            if (same) return prev
          }
          return next
        })
        if (next.size > 0) {
          setSelectedKeys((prev) => {
            let changed = false
            const copy = new Set(prev)
            for (const key of next) {
              if (copy.delete(key)) changed = true
            }
            return changed ? copy : prev
          })
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [active, visibleResults, downloadDir])

  const lastDetailCheckRef = useRef<{ key: string; dir?: string; at: number }>({
    key: '',
    dir: undefined,
    at: 0
  })

  // 页面切回前台或下载目录变化时同步复检当前详情收藏集的本地存在状态
  useEffect(() => {
    if (!active || !detail) return
    const prev = lastDetailCheckRef.current
    if (
      prev.key === detail.summary.key &&
      prev.dir === downloadDir &&
      Date.now() - prev.at < 3000
    ) {
      return
    }
    lastDetailCheckRef.current = { key: detail.summary.key, dir: downloadDir, at: Date.now() }
    let cancelled = false
    void window.api
      .checkDownloaded([
        { kind: 'coll', name: detail.summary.name, altName: detail.collection.name }
      ])
      .then(([exists]) => {
        if (cancelled) return
        const isDone = Boolean(exists)
        setDetailDownloaded(isDone)
        setDownloadedKeys((prev) => {
          const has = prev.has(detail.summary.key)
          if (has === isDone) return prev
          const next = new Set(prev)
          if (isDone) next.add(detail.summary.key)
          else next.delete(detail.summary.key)
          return next
        })
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [active, detail, downloadDir])

  const handleSearch = useCallback(
    async (override?: string) => {
      const kw = (override ?? keyword).trim()
      if (!kw) {
        setActiveQuery('')
        setSearchResults([])
        setDetail(null)
        setSelectedKeys(new Set())
        searchGridRef.current?.scrollTo({ top: 0 })
        return
      }
      setKeyword(kw)
      setActiveQuery(kw)
      setSearching(true)
      setDetail(null)
      setSelectedKeys(new Set())
      try {
        const list = await window.api.searchDress(kw, 60)
        setSearchResults(list)
        searchGridRef.current?.scrollTo({ top: 0 })
        const nextHist = await window.api.addSearchHistory('dress', kw).catch(() => null)
        if (nextHist) setHistory(nextHist)
      } catch (err) {
        setSearchResults([])
        toast.error(errorMessage(err, '搜索收藏集失败'))
      } finally {
        setSearching(false)
      }
    },
    [keyword]
  )

  // 响应来自工作台或命令面板的直达搜索或子页切换
  useEffect(() => {
    if (!intent || intent.page !== 'dress') return
    if (intent.query !== undefined) {
      if (tab !== 'plaza') handleTabChange('plaza')
      void handleSearch(intent.query)
    } else if (intent.tab) {
      if (tab !== intent.tab) {
        handleTabChange(intent.tab)
      } else {
        setDetail(null)
        setSelectedKeys(new Set())
      }
    }
    onIntentConsumed(intent.id)
  }, [intent, tab, onIntentConsumed, handleTabChange, handleSearch])

  const detailRef = useRef(detail)
  detailRef.current = detail
  const downloadedKeysRef = useRef(downloadedKeys)
  downloadedKeysRef.current = downloadedKeys
  const downloadDirRef = useRef(downloadDir)
  downloadDirRef.current = downloadDir
  const feedPagesRef = useRef(feedPages)
  feedPagesRef.current = feedPages
  const isSearchModeRef = useRef(isSearchMode)
  isSearchModeRef.current = isSearchMode
  const isHotTabRef = useRef(isHotTab)
  isHotTabRef.current = isHotTab
  const isMineTabRef = useRef(isMineTab)
  isMineTabRef.current = isMineTab

  const handleOpenDetail = useCallback(async (summary: DressCollectionSummary): Promise<void> => {
    if (!summary.isCollection || !summary.dlcActId || !summary.dlcLotteryId) {
      toast.info('普通装扮不包含可下载的收藏集卡片，请选择带「收藏集」标识的项目')
      return
    }
    const openingFromGrid = detailRef.current === null
    setLoadingDetailKey(summary.key)
    try {
      const collection = await window.api.getDressDetail(summary.dlcActId, summary.dlcLotteryId)
      const [exists] = await window.api
        .checkDownloaded([{ kind: 'coll', name: summary.name, altName: collection.name }])
        .catch(() => [false])
      const isDone = Boolean(exists)
      if (openingFromGrid) {
        detailOpenKeyRef.current = summary.key
        if (isHotTabRef.current) {
          const curType = hotTypeRef.current
          const pages = hotBucketsRef.current[curType].pages
          const pageIdx = pages.findIndex((pageItems) =>
            pageItems.some((it) => it.key === summary.key)
          )
          if (pageIdx >= 0) {
            setHotBuckets((prev) => ({
              ...prev,
              [curType]: { ...prev[curType], page: pageIdx + 1 }
            }))
          }
        } else if (!isSearchModeRef.current && !isMineTabRef.current) {
          const pageIdx = feedPagesRef.current.findIndex((pageItems) =>
            pageItems.some((it) => it.key === summary.key)
          )
          if (pageIdx >= 0) {
            setFeedPage(pageIdx + 1)
          }
        }
      }
      lastDetailCheckRef.current = {
        key: summary.key,
        dir: downloadDirRef.current,
        at: Date.now()
      }
      setDetailDownloaded(isDone)
      setDetail({ summary, collection })
      setDetailTab('image')
      setActiveVideoIdx(0)
      setVideoSourceIdx(0)
      setProgress(null)
    } catch (err) {
      toast.error(errorMessage(err, '获取收藏集详情失败'))
    } finally {
      setLoadingDetailKey(null)
    }
  }, [])

  const toggleSelect = useCallback((key: string, checked: boolean): void => {
    if (checked && downloadedKeysRef.current.has(key)) return
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      if (checked) next.add(key)
      else next.delete(key)
      return next
    })
  }, [])

  const selectableVisible = useMemo(
    () => visibleResults.filter((item) => item.isCollection && !downloadedKeys.has(item.key)),
    [visibleResults, downloadedKeys]
  )

  const allSelected =
    selectableVisible.length > 0 && selectableVisible.every((s) => selectedKeys.has(s.key))

  const handleToggleAll = (): void => {
    setSelectedKeys(allSelected ? new Set() : new Set(selectableVisible.map((s) => s.key)))
  }

  const handleAddSelected = (): void => {
    const chosen = selectableVisible.filter((s) => selectedKeys.has(s.key))
    if (chosen.length === 0) return
    const added = queue.addCollections(chosen)
    if (added > 0) {
      toast.success(`已将 ${added} 个收藏集加入下载队列`)
    } else {
      toast.info('所选收藏集均已在下载队列中')
    }
    setSelectedKeys(new Set())
  }

  const handleDownloadDetail = async (mode: DressDownloadMode): Promise<void> => {
    if (!detail || detailDownloaded) return
    setDownloading(true)
    setProgress({ done: 0, total: 1, result: null, phase: 'prepare' })
    try {
      const report = await window.api.downloadMixedBatch({
        collections: [detail.summary],
        dressMode: mode
      })
      if (report.failed === 0 && report.ok + report.skipped > 0) {
        toast.success(
          `下载完成：成功 ${report.ok}，跳过 ${report.skipped}（耗时 ${(report.elapsedMs / 1000).toFixed(1)}s）`
        )
        setDetailDownloaded(true)
        setDownloadedKeys((prev) => new Set(prev).add(detail.summary.key))
        setSelectedKeys((prev) => {
          if (!prev.has(detail.summary.key)) return prev
          const next = new Set(prev)
          next.delete(detail.summary.key)
          return next
        })
        queue.removeByKeys([collectionQueueKey(detail.summary)])
      } else if (report.failed === 0) {
        toast.info('当前模式下没有可下载的收藏集素材')
      } else {
        toast.warning(`部分失败：成功 ${report.ok}，跳过 ${report.skipped}，失败 ${report.failed}`)
      }
    } catch (err) {
      toast.error(errorMessage(err, '下载收藏集失败'))
    } finally {
      setDownloading(false)
    }
  }

  const handleOpenDetailFolder = async (): Promise<void> => {
    if (!detail) return
    try {
      await window.api.openDownloadedDir({
        kind: 'coll',
        name: detail.summary.name,
        altName: detail.collection.name
      })
    } catch (err) {
      toast.error(errorMessage(err, '打开文件夹失败'))
      // 若本地文件夹已被手动删除，同步回未下载状态以便重新下载
      void window.api
        .checkDownloaded([
          { kind: 'coll', name: detail.summary.name, altName: detail.collection.name }
        ])
        .then(([exists]) => {
          const isDone = Boolean(exists)
          setDetailDownloaded(isDone)
          setDownloadedKeys((prev) => {
            const has = prev.has(detail.summary.key)
            if (has === isDone) return prev
            const next = new Set(prev)
            if (isDone) next.add(detail.summary.key)
            else next.delete(detail.summary.key)
            return next
          })
        })
        .catch(() => undefined)
    }
  }

  const ownershipLockedMode = isMineTab && showMineOwnership

  const imageItems = useMemo(() => {
    if (!detail) return []
    return detail.collection.itemList
      .filter((it) => Boolean(it.cardImgDownload))
      .map((it, idx) => ({
        key: `${it.cardId ?? idx}`,
        name: it.cardName || `卡片 ${idx + 1}`,
        url: it.cardImgDownload!,
        ownCount: it.ownCount ?? null,
        scarcity: it.cardScarcity ?? null
      }))
  }, [detail])

  const videoItems = useMemo(() => {
    if (!detail) return []
    return detail.collection.itemList
      .filter((it) => it.videoList.length > 0)
      .map((it, idx) => ({
        key: `${it.cardId ?? idx}`,
        name: it.cardName || `视频 ${idx + 1}`,
        poster: it.cardImgDownload || '',
        videoUrls: it.videoList,
        ownCount: it.ownCount ?? null,
        scarcity: it.cardScarcity ?? null
      }))
  }, [detail])

  const isItemUnowned = useCallback(
    (ownCount: number | null): boolean => ownershipLockedMode && ownCount !== null && ownCount <= 0,
    [ownershipLockedMode]
  )

  // 开启「持有状态」时，灯箱仅包含已拥有卡片（并维护原始下标到灯箱下标的映射）
  const { lightboxItems, imageToLightboxIndex } = useMemo(() => {
    const items: LightboxItem[] = []
    const indexMap = new Map<number, number>()
    imageItems.forEach((it, idx) => {
      if (isItemUnowned(it.ownCount)) return
      indexMap.set(idx, items.length)
      items.push({
        name: it.name,
        url: it.url,
        thumbUrl: biliThumbUrl(it.url, 160)
      })
    })
    return { lightboxItems: items, imageToLightboxIndex: indexMap }
  }, [imageItems, isItemUnowned])

  const firstPlayableVideoIdx = useMemo(() => {
    if (videoItems.length === 0) return -1
    if (!ownershipLockedMode) return 0
    return videoItems.findIndex((v) => !isItemUnowned(v.ownCount))
  }, [videoItems, ownershipLockedMode, isItemUnowned])

  // 切换收藏集或切换持有状态开关时，确保当前选中视频不是未拥有的锁定项
  useEffect(() => {
    if (!detail) return
    const cur = videoItems[activeVideoIdx]
    if (!cur || isItemUnowned(cur.ownCount)) {
      setActiveVideoIdx(firstPlayableVideoIdx)
      setVideoSourceIdx(0)
    }
  }, [detail?.summary.key, videoItems, activeVideoIdx, firstPlayableVideoIdx, isItemUnowned])

  // 开关变更时关闭可能已越界的灯箱
  useEffect(() => {
    setLightboxIdx(null)
  }, [ownershipLockedMode])

  const progressPct =
    progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : null

  const detailInQueue = detail ? queue.contains(collectionQueueKey(detail.summary)) : false
  const currentVideo =
    activeVideoIdx >= 0 && videoItems[activeVideoIdx] && !isItemUnowned(videoItems[activeVideoIdx].ownCount)
      ? videoItems[activeVideoIdx]
      : null
  const currentVideoUrl = currentVideo
    ? currentVideo.videoUrls[videoSourceIdx] ?? currentVideo.videoUrls[0] ?? ''
    : ''
  const selectionMode = selectedKeys.size > 0
  const showingSplit = Boolean(detail)

  // 视频播放出错时先切换备用 CDN 线路，全部失败再强制刷新一次最新防盗链签名
  const handleVideoError = useCallback(async () => {
    if (!detail || !currentVideo) return
    if (videoSourceIdx + 1 < currentVideo.videoUrls.length) {
      setVideoSourceIdx((idx) => idx + 1)
      return
    }
    const { key, dlcActId, dlcLotteryId } = detail.summary
    const lastRefreshedAt = videoRefreshAtRef.current.get(key) ?? 0
    if (dlcActId && dlcLotteryId && Date.now() - lastRefreshedAt > 60_000) {
      videoRefreshAtRef.current.set(key, Date.now())
      try {
        const fresh = await window.api.getDressDetail(dlcActId, dlcLotteryId, true)
        setDetail((prev) =>
          prev && prev.summary.key === key ? { summary: prev.summary, collection: fresh } : prev
        )
        setVideoSourceIdx(0)
        return
      } catch {
        // 刷新失败后走下方错误提示
      }
    }
    toast.error('视频流加载失败，可能受网络或代理影响')
  }, [detail, currentVideo, videoSourceIdx])

  const renderDetailCard = useCallback(
    (
      idx: number,
      item: {
        key: string
        name: string
        url: string
        ownCount: number | null
        scarcity: number | null
      }
    ) => {
      const locked = isItemUnowned(item.ownCount)
      const lbIdx = imageToLightboxIndex.get(idx)
      const scarcityMeta = getScarcityMeta(item.scarcity)
      return (
        <button
          type="button"
          disabled={locked}
          onClick={() => {
            if (locked || lbIdx === undefined) return
            setLightboxIdx(lbIdx)
          }}
          className={cn(
            'group relative flex w-full flex-col overflow-hidden rounded-xl border border-border/75 bg-card text-left transition-[border-color,box-shadow] duration-150 [contain:layout_paint]',
            locked
              ? 'cursor-not-allowed opacity-65'
              : 'cursor-pointer hover:border-primary/40 hover:shadow-card active:scale-[0.98]'
          )}
        >
          {scarcityMeta && (
            <span
              className={cn(
                'pointer-events-none absolute top-2 left-2 z-10 rounded-full px-1.5 py-0.5 text-[10px] font-semibold',
                locked ? 'bg-black/70 text-white/75' : scarcityMeta.pillClass
              )}
            >
              {scarcityMeta.label}
            </span>
          )}
          {ownershipLockedMode && item.ownCount !== null && (
            <span
              className={cn(
                'pointer-events-none absolute top-2 right-2 z-10 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium text-white tabular-nums',
                locked ? 'bg-black/75 text-white/75' : 'bg-black/65'
              )}
            >
              {locked ? (
                <>
                  <Lock className="size-2.5" />
                  未拥有
                </>
              ) : (
                `×${item.ownCount}`
              )}
            </span>
          )}
          <div className="relative aspect-[3/4] w-full overflow-hidden bg-muted/40">
            <BiliImage
              src={biliThumbUrl(item.url, 400)}
              fallbackSrc={item.url}
              alt={item.name}
              iconSize="md"
              className={cn(
                'size-full object-cover duration-300',
                locked ? 'grayscale opacity-75' : 'group-hover:scale-[1.03]'
              )}
            />
            {!locked && (
              <span className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-all duration-150 group-hover:bg-black/25 group-hover:opacity-100">
                <span className="flex size-8 items-center justify-center rounded-full bg-black/70 text-white shadow-sm">
                  <Eye className="size-4" />
                </span>
              </span>
            )}
          </div>
          <div
            className={cn(
              'truncate border-t border-border/50 px-2.5 py-2 text-[11px] font-medium',
              locked ? 'text-muted-foreground' : 'text-foreground'
            )}
          >
            {item.name}
          </div>
        </button>
      )
    },
    [isItemUnowned, imageToLightboxIndex, ownershipLockedMode]
  )

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      {/* 顶部固定工具栏 */}
      <div className="relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-border/60 bg-surface px-4 py-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
          <Segmented
            ariaLabel="收藏集来源"
            size="xs"
            options={DRESS_TAB_OPTIONS}
            value={tab}
            onValueChange={handleTabChange}
          />

          <div ref={toolbarSlotRef} className="flex min-w-0 flex-wrap items-center gap-2.5">
            {isHotTab ? (
              <>
                <Segmented
                  ariaLabel="热榜周期"
                  size="xs"
                  options={HOT_RANK_OPTIONS}
                  value={hotType}
                  onValueChange={handleHotTypeChange}
                />
                <span className="text-[11px] text-muted-foreground">
                  按自然日 / 周 / 月实时更新，仅展示前 100 名
                </span>
              </>
            ) : isMineTab ? (
              hasCookie && !cookieInvalid ? (
                <>
                  <div className="relative flex w-72 max-w-full items-center">
                    <Search className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
                    <input
                      type="text"
                      value={mineFilter}
                      onChange={(e) => setMineFilter(e.target.value)}
                      placeholder="筛选已购收藏集或卡池名称…"
                      className="h-8 w-full rounded-lg border border-border/75 bg-card/80 pr-7 pl-8 text-xs text-foreground placeholder:text-muted-foreground/75 focus:border-primary/60 focus:ring-2 focus:ring-primary/15 focus:outline-none"
                    />
                    {mineFilter && (
                      <button
                        type="button"
                        onClick={() => setMineFilter('')}
                        aria-label="清空筛选"
                        className="absolute right-2 flex size-4 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <X className="size-3" />
                      </button>
                    )}
                  </div>
                  <label
                    title="开启后显示每张卡片的持有数量，并将未拥有的卡片与视频置灰锁定"
                    className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border/75 bg-card/70 px-2.5 text-xs text-foreground transition-colors hover:bg-card"
                  >
                    <Checkbox checked={showMineOwnership} onCheckedChange={setShowMineOwnership} />
                    <span>显示持有状态</span>
                  </label>
                </>
              ) : null
            ) : (
              <>
                <SearchInputWithHistory
                  value={keyword}
                  onChange={(v) => {
                    setKeyword(v)
                    if (!v.trim() && activeQuery) {
                      setActiveQuery('')
                      setSearchResults([])
                      setSelectedKeys(new Set())
                      searchGridRef.current?.scrollTo({ top: 0 })
                    }
                  }}
                  onSubmit={(v) => void handleSearch(v)}
                  history={history}
                  onSelectHistory={(q) => void handleSearch(q)}
                  onRemoveHistory={(q) =>
                    void window.api
                      .removeSearchHistory('dress', q)
                      .then(setHistory)
                      .catch(() => undefined)
                  }
                  onClearHistory={() =>
                    void window.api
                      .clearSearchHistory('dress')
                      .then(setHistory)
                      .catch(() => undefined)
                  }
                  placeholder="输入收藏集关键词，例如 初音未来、明日方舟、原神…"
                  className="w-80 max-w-full"
                  actionSlot={
                    <Button
                      size="xs"
                      variant="primary"
                      loading={searching}
                      onClick={() => void handleSearch()}
                      className="h-6 rounded-md px-2 text-[11px]"
                    >
                      搜索
                    </Button>
                  }
                />

                {isSearchMode && (
                  <label className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border/75 bg-card/70 px-2.5 text-xs text-foreground transition-colors hover:bg-card">
                    <Checkbox checked={onlyCollections} onCheckedChange={setOnlyCollections} />
                    <span>仅看收藏集</span>
                  </label>
                )}
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {isHotTab ? (
            <Button
              size="icon"
              variant="secondary"
              loading={loadingHot}
              onClick={() => void loadHotFirstPage(hotType, true)}
              title="刷新当前热榜"
              aria-label="刷新当前热榜"
            >
              <RefreshCw className="size-3.5" />
            </Button>
          ) : isMineTab ? (
            hasCookie && !cookieInvalid ? (
              <Button
                size="icon"
                variant="secondary"
                loading={loadingMine}
                onClick={() => void loadMine(true)}
                title="刷新我的收藏集"
                aria-label="刷新我的收藏集"
              >
                <RefreshCw className="size-3.5" />
              </Button>
            ) : null
          ) : (
            !isSearchMode && (
              <Button
                size="icon"
                variant="secondary"
                loading={loadingFeed}
                onClick={() => void loadFeed(true)}
                title="刷新收藏集广场"
                aria-label="刷新收藏集广场"
              >
                <RefreshCw className="size-3.5" />
              </Button>
            )
          )}
          <DensityToggle value={density} onChange={setDensity} />
        </div>
      </div>

      {/* 主工作区 */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* 底层常驻全宽虚拟搜索网格：进入详情覆层后隔离绘制，退出时零重排瞬间恢复 */}
        <div
          className={cn(
            'flex min-h-0 flex-1 flex-col overflow-hidden',
            showingSplit && 'invisible pointer-events-none [contain:strict]'
          )}
        >
          <div className="relative min-h-0 flex-1 overflow-hidden">
            <AnimatePresence initial={false} mode="popLayout" custom={viewSwitchDir}>
              <motion.div
                key={isHotTab ? `hot:${hotType}` : tab}
                custom={viewSwitchDir}
                variants={VIEW_SLIDE_VARIANTS}
                initial="enter"
                animate="center"
                exit="exit"
                transition={VIEW_SLIDE_TRANSITION}
                className="absolute inset-0 overflow-hidden bg-background will-change-transform"
              >
                {isMineTab && (!hasCookie || cookieInvalid) ? (
              <div className="flex h-full items-center justify-center p-4">
                <EmptyState
                  icon={<UserCheck className="size-6" />}
                  title={cookieInvalid ? '登录态已失效，请重新登录' : '登录后查看我的收藏集'}
                  description={
                    cookieInvalid
                      ? '当前 Cookie 已过期，重新扫码或更新 Cookie 后即可拉取已购收藏集。'
                      : '拉取当前账号持有卡片的收藏集列表需要 B 站登录 Cookie。'
                  }
                  action={
                    <Button size="sm" variant="primary" onClick={onGoSetting}>
                      前往设置登录
                    </Button>
                  }
                  className="max-w-md"
                />
              </div>
            ) : (isHotTab
                ? loadingHot || !currentHotBucket.loaded
                : isMineTab
                  ? loadingMine || (mineLoadedCookieRef.current !== cookie && !mineError)
                  : searching || (!isSearchMode && (loadingFeed || !feedLoadedRef.current))) &&
              visibleResults.length === 0 ? (
              <div className="h-full overflow-y-auto p-4">
                <div className={cn('grid', CARD_GRID_CLASS[density])}>
                  {Array.from({ length: 10 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col overflow-hidden rounded-xl border border-border/70 bg-card"
                    >
                      <div className="skeleton-shimmer aspect-[3/4] w-full bg-muted/50" />
                      <div className="space-y-1.5 border-t border-border/50 p-2.5">
                        <div className="skeleton-shimmer h-3 w-4/5 rounded-full bg-muted" />
                        <div className="skeleton-shimmer h-2.5 w-2/5 rounded-full bg-muted/70" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : visibleResults.length === 0 ? (
              <div className="flex h-full items-center justify-center p-4">
                {isHotTab ? (
                  <EmptyState
                    icon={<Sparkles className="size-6" />}
                    title="暂无热榜数据"
                    description="当前榜单暂未返回可下载的收藏集，请稍后刷新重试。"
                    action={
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={loadingHot}
                        onClick={() => void loadHotFirstPage(hotType, true)}
                      >
                        重新加载
                      </Button>
                    }
                    className="max-w-md"
                  />
                ) : isMineTab ? (
                  <EmptyState
                    icon={<Sparkles className="size-6" />}
                    title={
                      mineError
                        ? '拉取我的收藏集失败'
                        : myItems.length > 0
                          ? '没有匹配的收藏集'
                          : '暂无持有的收藏集'
                    }
                    description={
                      mineError
                        ? mineError
                        : myItems.length > 0
                          ? '试试更换筛选关键词，或清空筛选条件。'
                          : '当前账号背包中未检测到收藏集卡片（已全部分解或赠出的收藏集不会出现在此列表中）。'
                    }
                    action={
                      mineError ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={loadingMine}
                          onClick={() => void loadMine(true)}
                        >
                          重试
                        </Button>
                      ) : myItems.length > 0 ? (
                        <Button size="sm" variant="secondary" onClick={() => setMineFilter('')}>
                          清空筛选
                        </Button>
                      ) : undefined
                    }
                    className="max-w-md"
                  />
                ) : (
                  <EmptyState
                    icon={<Sparkles className="size-6" />}
                    title={
                      results.length > 0
                        ? '当前结果里没有可下载的收藏集'
                        : '输入关键词搜索 B 站收藏集'
                    }
                    description={
                      results.length > 0
                        ? '取消勾选「仅看收藏集」可查看普通装扮结果。'
                        : '免登录即可检索，支持静态卡片画廊预览与动态视频剧场播放。'
                    }
                    className="max-w-md"
                  />
                )}
              </div>
            ) : (
              <div
                ref={searchGridTransition.ref}
                style={searchGridTransition.style}
                className="h-full"
              >
                <VirtuosoGrid
                  ref={setSearchGridHandle}
                  scrollerRef={setSearchScroller}
                  data={visibleResults}
                  computeItemKey={(_idx, item) => item.key}
                  increaseViewportBy={VIRTUAL_GRID_INCREASE_VIEWPORT}
                  restoreStateFrom={tabGridStateRef.current[activeViewKey]}
                  stateChanged={(snapshot) => {
                    // 仅记录当前激活视图，忽略 AnimatePresence 退出中旧页的残留回调
                    if (activeViewKeyRef.current !== activeViewKey) return
                    // 恢复滚动位置完成前，忽略 Virtuoso 首次上报的 0，防止覆盖已保存进度
                    if (restoringViewKeyRef.current === activeViewKey && snapshot.scrollTop === 0) {
                      return
                    }
                    tabGridStateRef.current[activeViewKey] = snapshot
                    tabScrollTopRef.current[activeViewKey] = snapshot.scrollTop
                  }}
                  readyStateChanged={(ready) => {
                    if (!ready || activeViewKeyRef.current !== activeViewKey) return
                    const savedTop = tabScrollTopRef.current[activeViewKey] ?? 0
                    if (savedTop <= 0) {
                      restoringViewKeyRef.current = null
                      return
                    }
                    // 等 VirtuosoGrid 撑开完整滚动高度后，两帧内精确恢复并解除保护锁
                    requestAnimationFrame(() => {
                      if (activeViewKeyRef.current !== activeViewKey) return
                      const scroller = searchScrollerRef.current
                      if (scroller && Math.abs(scroller.scrollTop - savedTop) > 4) {
                        scroller.scrollTop = savedTop
                      }
                      requestAnimationFrame(() => {
                        if (activeViewKeyRef.current !== activeViewKey) return
                        const scroller2 = searchScrollerRef.current
                        if (scroller2 && Math.abs(scroller2.scrollTop - savedTop) > 4) {
                          scroller2.scrollTop = savedTop
                        }
                        if (restoringViewKeyRef.current === activeViewKey) {
                          restoringViewKeyRef.current = null
                        }
                      })
                    })
                  }}
                  onScroll={(e) => {
                    if (activeViewKeyRef.current !== activeViewKey) return
                    const top = e.currentTarget.scrollTop
                    // 切回后尚未恢复完成时，忽略布局触发的 0 滚动事件
                    if (restoringViewKeyRef.current === activeViewKey && top === 0) {
                      return
                    }
                    if (restoringViewKeyRef.current === activeViewKey && top > 0) {
                      restoringViewKeyRef.current = null
                    }
                    tabScrollTopRef.current[activeViewKey] = top
                    updateBackToTop(top)
                    const prev = tabGridStateRef.current[activeViewKey]
                    if (prev) {
                      tabGridStateRef.current[activeViewKey] = { ...prev, scrollTop: top }
                    }
                  }}
                  endReached={() => {
                    if (isHotTab) {
                      if (currentHotBucket.hasMore && !loadingHotPage) {
                        void fetchNextHotPage(hotType)
                      }
                    } else if (!isMineTab && !isSearchMode && feedHasMore && !loadingFeedPage) {
                      void fetchNextFeedPage()
                    }
                  }}
                  className="h-full"
                  listClassName="virtual-density-grid px-4"
                  itemClassName="min-w-0"
                  components={VIRTUAL_GRID_DOCK_COMPONENTS}
                  itemContent={(_idx, item) => (
                    <DressResultCard
                      item={item}
                      checked={selectedKeys.has(item.key)}
                      selectionMode={selectionMode}
                      isDone={downloadedKeys.has(item.key)}
                      inQueue={queue.contains(collectionQueueKey(item))}
                      isLoading={loadingDetailKey === item.key}
                      onOpen={handleOpenDetail}
                      onToggleSelect={toggleSelect}
                    />
                  )}
                />
              </div>
            )}
              </motion.div>
            </AnimatePresence>

            {/* 回到顶部悬浮按钮：向下滚动超过一屏后出现，存在多选 Dock 时自动上移让位 */}
            <AnimatePresence>
              {showBackToTop && visibleResults.length > 0 && (
                <motion.button
                  key="dress-back-to-top"
                  type="button"
                  initial={{ opacity: 0, y: 12, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.9 }}
                  transition={{ duration: 0.18, ease: EASE_OUT }}
                  onClick={handleScrollToTop}
                  title="回到顶部"
                  aria-label="回到顶部"
                  className={cn(
                    'focus-ring absolute right-5 z-20 flex size-9 cursor-pointer items-center justify-center rounded-full border border-border/80 bg-card/92 text-foreground shadow-md backdrop-blur-sm transition-[bottom,background-color,border-color,color,transform] duration-200 hover:border-primary/50 hover:bg-card hover:text-primary active:scale-95',
                    selectionMode ? 'bottom-20' : 'bottom-5'
                  )}
                >
                  <ArrowUp className="size-4" />
                </motion.button>
              )}
            </AnimatePresence>
          </div>

          {/* 固定底部状态栏：主页网格保持滚动无限加载与全选入口 */}
          <PaginationBar
            page={1}
            totalPages={1}
            totalItems={visibleResults.length}
            onPageChange={NOOP_PAGE_CHANGE}
            leftExtra={
              <div className="flex items-center gap-3">
                {selectableVisible.length > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleAll}
                    className="cursor-pointer text-[11px] text-primary hover:underline"
                  >
                    {allSelected ? '取消全选' : isMineTab ? '全选' : '全选已加载'}
                  </button>
                )}
                {isHotTab ? (
                  currentHotBucket.hasMore ? (
                    <button
                      type="button"
                      disabled={loadingHotPage}
                      onClick={() => void fetchNextHotPage(hotType)}
                      className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                    >
                      {loadingHotPage && <Loader2 className="size-3 animate-spin" />}
                      {loadingHotPage ? '正在加载更多…' : '加载更多热榜'}
                    </button>
                  ) : (
                    visibleResults.length > 0 && (
                      <span className="text-[11px] text-muted-foreground">
                        榜单仅展示前 100 名
                      </span>
                    )
                  )
                ) : (
                  !isMineTab &&
                  !isSearchMode &&
                  feedHasMore && (
                    <button
                      type="button"
                      disabled={loadingFeedPage}
                      onClick={() => void fetchNextFeedPage()}
                      className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                    >
                      {loadingFeedPage && <Loader2 className="size-3 animate-spin" />}
                      {loadingFeedPage ? '正在加载更多…' : '加载更多收藏集'}
                    </button>
                  )
                )}
              </div>
            }
          />
        </div>

        {/* 独立覆盖式分栏详情层：纯 GPU opacity 过渡，避免整屏 scale 重采样卡顿 */}
        <AnimatePresence>
          {detail && (
            <motion.div
              key="dress-split-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14, ease: EASE_OUT }}
              className="absolute inset-0 z-10 flex overflow-hidden bg-background"
            >
              {/* 左侧宽屏快速切换栏：虚拟化 + 纯 CSS 选中态，避免虚拟列表内 layoutId 全局测量 */}
              <div className="hidden w-[264px] shrink-0 flex-col overflow-hidden border-r border-border/65 bg-surface lg:flex">
                <div className="min-h-0 flex-1 overflow-hidden">
                  <Virtuoso
                    key={`dress-sidebar-${isHotTab ? `hot-${hotType}-${currentHotBucket.page}` : isMineTab ? `mine-${mineFilter}` : isSearchMode ? activeQuery : `feed-${feedPage}`}`}
                    data={sidebarItems}
                    computeItemKey={(_idx, item) => item.key}
                    defaultItemHeight={64}
                    initialTopMostItemIndex={
                      detailSidebarIndex >= 0
                        ? { index: detailSidebarIndex, align: 'center' }
                        : undefined
                    }
                    increaseViewportBy={200}
                    className="h-full"
                    components={VIRTUAL_SIDEBAR_COMPONENTS}
                    itemContent={(_idx, item) => (
                      <DressSidebarItem
                        item={item}
                        isActive={detail.summary.key === item.key}
                        isDone={downloadedKeys.has(item.key)}
                        inQueue={queue.contains(collectionQueueKey(item))}
                        isLoading={loadingDetailKey === item.key}
                        onOpen={handleOpenDetail}
                      />
                    )}
                  />
                </div>

                <PaginationBar
                  page={sidebarPage}
                  totalPages={sidebarTotalPages}
                  totalItems={sidebarItems.length}
                  hasMore={sidebarHasMore}
                  loading={sidebarLoading}
                  onPageChange={handleSidebarPaginationChange}
                  compact
                />
              </div>

              {/* 右侧详情工作区 */}
              <div className="@container flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
                {/* 固定顶部详情栏 */}
                <div className="shrink-0 border-b border-border/70 bg-card px-4 py-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div
                      key={`dress-head-${detail.summary.key}`}
                      className={cn(
                        detailOpenKeyRef.current !== detail.summary.key && 'grid-enter',
                        'flex min-w-0 flex-1 items-center gap-2'
                      )}
                    >
                  <Button
                    size="icon"
                    variant="secondary"
                    onClick={() => setDetail(null)}
                    title="返回网格列表 (Esc)"
                    aria-label="返回网格列表"
                    className="shrink-0"
                  >
                    <ArrowLeft className="size-3.5" />
                  </Button>

                  {detail.summary.imageCover && (
                    <div className="h-10 w-7.5 shrink-0 overflow-hidden rounded-md border border-border/70 bg-muted/40">
                      <BiliImage
                        src={biliThumbUrl(detail.summary.imageCover, 400)}
                        fallbackSrc={detail.summary.imageCover}
                        alt={detail.summary.name}
                        iconSize="xs"
                        loading="eager"
                        className="size-full object-cover"
                      />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <h2 className="truncate text-sm font-semibold text-foreground">
                        {detail.summary.name || detail.collection.name}
                      </h2>
                      {detailDownloaded && (
                        <Badge variant="success" size="sm">
                          已下载
                        </Badge>
                      )}
                    </div>
                    <p className="truncate text-[11px] text-muted-foreground tabular-nums">
                      <span>{imageItems.length} 卡片</span>
                      {' · '}
                      <span>{videoItems.length} 视频</span>
                      {detail.summary.salePriceYuan !== null && (
                        <>
                          {' · '}
                          <span className="font-medium text-primary">
                            ¥{detail.summary.salePriceYuan}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                {/* 右侧操作区：模拟抽卡 + 下载/打开文件夹 */}
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    title="带入当前收藏集跳转到抽卡模拟页"
                    onClick={() => onOpenGacha(detail.summary)}
                  >
                    <Dices className="size-3.5" />
                    模拟抽卡
                  </Button>
                  <AnimatePresence mode="wait" initial={false}>
                    {detailDownloaded ? (
                      <motion.div
                        key="dress-downloaded"
                        initial={{ opacity: 0, scale: 0.96, y: 2 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.96, y: -2 }}
                        transition={{ duration: 0.15, ease: EASE_OUT }}
                        className="flex items-center gap-2"
                      >
                        <Button
                          size="sm"
                          variant="secondary"
                          title="打开该收藏集所在文件夹"
                          onClick={() => void handleOpenDetailFolder()}
                        >
                          <FolderOpen className="size-3.5" />
                          打开文件夹
                        </Button>
                      </motion.div>
                    ) : (
                      <motion.div
                        key="dress-download"
                        initial={{ opacity: 0, scale: 0.96, y: 2 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.96, y: -2 }}
                        transition={{ duration: 0.15, ease: EASE_OUT }}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={detailInQueue || downloading}
                          onClick={() => {
                            const added = queue.addCollection(detail.summary, {
                              imageCount: imageItems.length,
                              videoCount: videoItems.length
                            })
                            if (added) toast.success(`已将「${detail.summary.name}」加入下载队列`)
                          }}
                        >
                          {detailInQueue ? <Check className="size-3.5" /> : <Plus className="size-3.5" />}
                          {detailInQueue ? '已在队列' : '加入队列'}
                        </Button>

                        <SplitButton
                          label="全部下载"
                          icon={<Download className="size-3.5" />}
                          loading={downloading}
                          disabled={imageItems.length === 0 && videoItems.length === 0}
                          onPrimaryClick={() => void handleDownloadDetail('both')}
                          options={[
                            {
                              key: 'image',
                              label: '仅下载静态图片',
                              description: `${imageItems.length} 张卡片`,
                              icon: <ImageIcon className="size-3.5" />,
                              disabled: imageItems.length === 0,
                              onSelect: () => void handleDownloadDetail('image')
                            },
                            {
                              key: 'video',
                              label: '仅下载动态视频',
                              description: `${videoItems.length} 个视频`,
                              icon: <Film className="size-3.5" />,
                              disabled: videoItems.length === 0,
                              onSelect: () => void handleDownloadDetail('video')
                            }
                          ]}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

              {/* 详情二级栏：图片 / 视频切换 */}
              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border/50 pt-2">
                <Segmented
                  ariaLabel="收藏集素材类型"
                  size="xs"
                  options={[
                    { value: 'image', label: '静态卡片', count: imageItems.length },
                    { value: 'video', label: '动态视频', count: videoItems.length }
                  ]}
                  value={detailTab}
                  onValueChange={setDetailTab}
                />
                <span className="text-[11px] text-muted-foreground">
                  {detailTab === 'image'
                    ? ownershipLockedMode
                      ? '仅已拥有卡片可放大预览'
                      : '点击任意卡片进入画廊模式预览'
                    : ownershipLockedMode
                      ? '仅已拥有视频可点击播放'
                      : '点选列表切换视频'}
                </span>
              </div>

              {downloading && (
                <div className="mt-2.5 border-t border-border/60 pt-2.5">
                  <Progress
                    value={progress?.phase === 'prepare' ? null : progressPct}
                    label={
                      progress?.phase === 'prepare'
                        ? '正在准备下载任务…'
                        : `正在下载 (${progress?.done ?? 0} / ${progress?.total ?? 0})`
                    }
                    showValue={progress?.phase !== 'prepare'}
                    size="sm"
                  />
                </div>
              )}
            </div>

            {/* 详情主内容区：双层保活同步方向性交叉滑入，保留静态卡片滚动位置与视频播放进度 */}
            <div ref={detailScrollRef} className="relative min-h-0 flex-1 overflow-hidden">
              <motion.div
                initial={false}
                animate={{
                  opacity: detailTab === 'image' ? 1 : 0,
                  x: detailTab === 'image' ? 0 : -24
                }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
                inert={detailTab !== 'image'}
                className={cn(
                  'absolute inset-0 will-change-[transform,opacity]',
                  detailTab !== 'image' && 'pointer-events-none'
                )}
              >
                <div ref={detailImageCanvasRef} className="h-full">
                  {imageItems.length === 0 ? (
                    <div className="p-4">
                      <EmptyState icon={<ImageIcon className="size-6" />} title="该收藏集没有静态卡片" />
                    </div>
                  ) : (
                    <div
                      ref={detailGridTransition.ref}
                      style={detailGridTransition.style}
                      className="h-full"
                    >
                      <VirtuosoGrid
                        ref={detailGridRef}
                        data={imageItems}
                        computeItemKey={(_idx, item) => item.key}
                        increaseViewportBy={VIRTUAL_GRID_INCREASE_VIEWPORT}
                        className="h-full"
                        listClassName="virtual-density-grid px-4"
                        itemClassName="min-w-0"
                        components={VIRTUAL_GRID_COMPONENTS}
                        itemContent={renderDetailCard}
                      />
                    </div>
                  )}
                </div>
              </motion.div>

              {(detailTab === 'video' || videoTabVisitedKey === detail.summary.key) && (
                <motion.div
                  key={`dress-tab-video-${detail.summary.key}`}
                  initial={{ opacity: 0, x: 24 }}
                  animate={{
                    opacity: detailTab === 'video' ? 1 : 0,
                    x: detailTab === 'video' ? 0 : 24
                  }}
                  transition={{ duration: 0.2, ease: EASE_OUT }}
                  inert={detailTab !== 'video'}
                  className={cn(
                    'absolute inset-0 p-3 will-change-[transform,opacity] @[700px]:p-4',
                    detailTab !== 'video' && 'pointer-events-none'
                  )}
                >
                  {videoItems.length === 0 ? (
                    <EmptyState icon={<Film className="size-6" />} title="该收藏集不包含动态视频" />
                  ) : (
                    <div className="grid h-full grid-cols-1 grid-rows-[minmax(0,1fr)_auto] gap-3 @[520px]:grid-cols-[minmax(0,1fr)_200px] @[520px]:grid-rows-[minmax(0,1fr)] @[760px]:grid-cols-[minmax(0,1fr)_250px] @[760px]:gap-4">
                      {/* 左侧主播放器 */}
                      <div className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-border/75 bg-neutral-950 p-2.5 @[700px]:p-3">
                        <div
                          key={currentVideo?.key ?? 'empty'}
                          className="grid-enter relative min-h-0 w-full flex-1 overflow-hidden rounded-xl bg-black"
                        >
                          {currentVideo && currentVideoUrl ? (
                            <video
                              ref={videoRef}
                              key={currentVideoUrl}
                              src={currentVideoUrl}
                              poster={biliThumbUrl(currentVideo.poster, 640)}
                              controls
                              autoPlay
                              muted
                              loop
                              playsInline
                              preload="metadata"
                              onError={() => void handleVideoError()}
                              className="absolute inset-0 size-full object-contain"
                            />
                          ) : (
                            <div className="flex size-full flex-col items-center justify-center gap-2 px-4 text-center text-white/60">
                              <Lock className="size-7 text-white/40" />
                              <div className="text-xs font-medium text-white/80">
                                暂未拥有该卡池的动态视频卡片
                              </div>
                              <div className="text-[11px] text-white/45">
                                关闭顶部「显示持有状态」开关可预览全部视频
                              </div>
                            </div>
                          )}
                        </div>
                        {currentVideo && (
                          <div className="mt-2 flex shrink-0 items-center justify-between gap-2 px-1 text-xs text-white/85">
                            <span className="truncate font-medium">{currentVideo.name}</span>
                            <span className="shrink-0 text-white/50 tabular-nums">
                              {activeVideoIdx + 1} / {videoItems.length}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* 右侧/底部视频播放列表：宽屏与最小窗口均并排在右侧，极窄容器下收拢为单行横向切换条 */}
                      <div className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-border/75 bg-card">
                        <div className="hidden border-b border-border/60 px-3 py-2 text-[11px] font-semibold text-muted-foreground @[520px]:block">
                          视频列表 ({videoItems.length})
                        </div>
                        <div className="flex flex-1 gap-1.5 overflow-x-auto p-1.5 @[520px]:flex-col @[520px]:gap-1 @[520px]:overflow-x-hidden @[520px]:overflow-y-auto @[520px]:p-2">
                          {videoItems.map((vid, idx) => {
                            const locked = isItemUnowned(vid.ownCount)
                            const isActive = !locked && idx === activeVideoIdx
                            const scarcityMeta = getScarcityMeta(vid.scarcity)
                            return (
                              <button
                                key={vid.key}
                                type="button"
                                disabled={locked}
                                onClick={() => {
                                  if (locked) return
                                  setActiveVideoIdx(idx)
                                  setVideoSourceIdx(0)
                                }}
                                className={cn(
                                  'flex shrink-0 items-center gap-2 rounded-xl p-1.5 text-left transition-colors @[520px]:w-full @[520px]:gap-2.5',
                                  locked
                                    ? 'cursor-not-allowed opacity-50'
                                    : isActive
                                      ? 'cursor-pointer bg-primary/12 text-foreground ring-1 ring-primary/25'
                                      : 'cursor-pointer hover:bg-muted/60'
                                )}
                              >
                                <div className="relative h-10 w-7.5 shrink-0 overflow-hidden rounded-lg bg-muted/50 @[520px]:h-12 @[520px]:w-9">
                                  {vid.poster ? (
                                    <BiliImage
                                      src={biliThumbUrl(vid.poster, 400)}
                                      fallbackSrc={vid.poster}
                                      alt={vid.name}
                                      iconSize="xs"
                                      loading="eager"
                                      className={cn(
                                        'size-full object-cover',
                                        locked && 'grayscale'
                                      )}
                                    />
                                  ) : (
                                    <div className="flex size-full items-center justify-center text-muted-foreground">
                                      <Film className="size-3.5" />
                                    </div>
                                  )}
                                  <span className="absolute right-0.5 bottom-0.5 flex size-4 items-center justify-center rounded-full bg-black/65 text-white">
                                    {locked ? (
                                      <Lock className="size-2.5" />
                                    ) : (
                                      <Play className="size-2.5 fill-current" />
                                    )}
                                  </span>
                                </div>
                                <div className="min-w-0 max-w-[120px] @[520px]:max-w-none @[520px]:flex-1">
                                  <div
                                    className={cn(
                                      'truncate text-xs font-medium',
                                      locked && 'text-muted-foreground'
                                    )}
                                  >
                                    {vid.name}
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground tabular-nums">
                                    <span>#{idx + 1}</span>
                                    {scarcityMeta && (
                                      <span
                                        className={cn(
                                          'font-medium',
                                          locked ? 'text-muted-foreground' : scarcityMeta.textClass
                                        )}
                                      >
                                        {scarcityMeta.label}
                                      </span>
                                    )}
                                    {ownershipLockedMode && vid.ownCount !== null && (
                                      <span className={cn(!locked && 'font-medium text-primary')}>
                                        {locked ? '未拥有' : `×${vid.ownCount}`}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </motion.div>
              )}
            </div>

                <ImageLightbox
                  items={lightboxItems}
                  index={lightboxIdx}
                  onIndexChange={setLightboxIdx}
                  allowCopy={false}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 悬浮底部多选操作岛 */}
      {!showingSplit && (
        <SelectionDock
          count={selectedKeys.size}
          allSelected={allSelected}
          selectAllLabel={allSelected ? '取消全选' : '全选结果'}
          onToggleSelectAll={handleToggleAll}
          onClear={() => setSelectedKeys(new Set())}
          offsetBottom
          primaryAction={
            <Button size="xs" variant="primary" onClick={handleAddSelected}>
              <Plus className="size-3.5" />
              加入下载队列
            </Button>
          }
        />
      )}
    </div>
  )
})
