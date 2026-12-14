import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Virtuoso, VirtuosoGrid, type VirtuosoGridHandle } from 'react-virtuoso'
import {
  Check,
  Clock,
  Download,
  FolderOpen,
  Hash,
  Loader2,
  Pin,
  PinOff,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  X
} from 'lucide-react'
import { toast } from 'sonner'
import type {
  ConfigSnapshot,
  DownloadProgressEvent,
  EmotePackage,
  FollowedLiveAnchor,
  LiveEmotePack,
  PinnedSearchItem
} from '@shared/types'
import { AvatarFallback, AvatarImage, AvatarRoot } from '@/components/smoothui/avatar'
import Badge from '@/components/smoothui/badge'
import { EASE_OUT } from '@/components/smoothui/lib/animation'
import Progress from '@/components/smoothui/progress'
import { EmojiDetailPanel } from '@/components/EmojiDetailPanel'
import { EmoteGrid, type EmoteTile } from '@/components/EmoteGrid'
import { PaginationBar } from '@/components/PaginationBar'
import { PinnedSearchBar } from '@/components/PinnedSearchBar'
import {
  SearchInputWithHistory,
  type SearchSuggestionItem
} from '@/components/SearchInputWithHistory'
import { SelectionDock } from '@/components/SelectionDock'
import { BiliImage } from '@/components/ui/bili-image'
import { Button } from '@/components/ui/button'
import { CardCheckbox } from '@/components/ui/card-checkbox'
import { DensityToggle } from '@/components/ui/density-toggle'
import { Segmented } from '@/components/ui/segmented'
import { EmptyState } from '@/components/ui/surface'
import {
  useGridDensityTransition,
  VIRTUAL_GRID_DOCK_COMPONENTS,
  VIRTUAL_GRID_INCREASE_VIEWPORT,
  VIRTUAL_SIDEBAR_COMPONENTS,
  type GridDensityPresets
} from '@/components/ui/virtual-grid'
import {
  liveQueueKey,
  packageQueueKey,
  type DownloadQueueActions
} from '@/hooks/useDownloadQueue'
import type { GridDensity, NavigationIntent } from '@/types/navigation'
import { biliThumbUrl } from '@/lib/biliImage'
import { errorMessage } from '@/lib/format'
import { cn } from '@/lib/utils'

interface EmojiPageProps {
  active: boolean
  snapshot: ConfigSnapshot | null
  queue: DownloadQueueActions
  onGoSetting: () => void
  intent: NavigationIntent | null
  onIntentConsumed: (id: number) => void
}

const PAGE_SIZE = 48
const FOLLOWED_PAGE_SIZE = 42

/**
 * 判断已关注主播是否为已注销账号（B 站注销账号名称通常为「账号已注销」/「已注销」，
 * 部分早期注销或封禁清理账号表现为 bili_<uid> 搭配默认无头像）
 */
function isCancelledAnchor(anchor: FollowedLiveAnchor): boolean {
  const name = anchor.uname.trim()
  if (!name || name === '账号已注销' || name === '已注销' || name === '用户已注销') {
    return true
  }
  const hasNoFace = !anchor.face || /\/member\/noface\.(?:jpg|png|webp)/i.test(anchor.face)
  if (hasNoFace && /^bili_\d+$/i.test(name)) {
    return true
  }
  return false
}

type EmojiTab = 'all' | 'id' | 'live'

const TAB_OPTIONS: Array<{ value: EmojiTab; label: string }> = [
  { value: 'all', label: '全部表情包' },
  { value: 'id', label: '按 ID 查询' },
  { value: 'live', label: '直播间表情' }
]

const PACKAGE_GRID_CLASS: Record<GridDensity, string> = {
  compact: 'grid-cols-[repeat(auto-fill,minmax(122px,1fr))] gap-2.5',
  normal: 'grid-cols-[repeat(auto-fill,minmax(152px,1fr))] gap-3',
  large: 'grid-cols-[repeat(auto-fill,minmax(188px,1fr))] gap-3.5'
}

const PACKAGE_GRID_PRESETS: GridDensityPresets = {
  compact: { minWidth: '122px', gap: '0.625rem', stagePadding: '0.75rem' },
  normal: { minWidth: '152px', gap: '0.75rem', stagePadding: '1rem' },
  large: { minWidth: '188px', gap: '0.875rem', stagePadding: '1rem' }
}

function SkeletonGrid({ density }: { density: GridDensity }) {
  return (
    <div className={cn('grid', PACKAGE_GRID_CLASS[density])}>
      {Array.from({ length: 12 }).map((_, idx) => (
        <div
          key={idx}
          className="flex flex-col overflow-hidden rounded-xl border border-border/70 bg-card"
        >
          <div className="sticker-stage skeleton-shimmer flex aspect-square w-full items-center justify-center">
            <span className="size-10 rounded-xl bg-muted-foreground/10" />
          </div>
          <div className="space-y-1.5 border-t border-border/50 px-2.5 py-2">
            <div className="skeleton-shimmer h-3 w-2/3 rounded-full bg-muted" />
            <div className="skeleton-shimmer h-2 w-1/3 rounded-full bg-muted/70" />
          </div>
        </div>
      ))}
    </div>
  )
}

function DetailLoadingSkeleton({
  density,
  roundAvatar = false
}: {
  density: GridDensity
  roundAvatar?: boolean
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* 顶部详情控制条骨架：与真实控制条高度结构一致，避免加载完出现布局跳动 */}
      <div className="shrink-0 border-b border-border/70 bg-card px-4 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className={cn(
                'skeleton-shimmer size-9 shrink-0 bg-muted',
                roundAvatar ? 'rounded-full' : 'rounded-lg'
              )}
            />
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <div className="skeleton-shimmer h-3.5 w-28 rounded-full bg-muted" />
                <div className="skeleton-shimmer h-3 w-14 rounded-full bg-muted/70" />
              </div>
              <div className="skeleton-shimmer h-2.5 w-48 rounded-full bg-muted/70" />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="skeleton-shimmer h-8 w-16 rounded-lg bg-muted/80" />
            <div className="skeleton-shimmer h-8 w-24 rounded-lg bg-muted/80" />
            <div className="skeleton-shimmer h-8 w-24 rounded-lg bg-muted" />
            <div className="skeleton-shimmer size-8 rounded-lg bg-muted/70" />
          </div>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border/50 pt-2">
          <div className="skeleton-shimmer h-7 w-56 rounded-lg bg-muted/70" />
          <div className="skeleton-shimmer h-7 w-24 rounded-lg bg-muted/70" />
        </div>
      </div>

      {/* 下方表情网格骨架 */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <SkeletonGrid density={density} />
      </div>
    </div>
  )
}

interface EmojiPackageCardProps {
  pkg: EmotePackage
  checked: boolean
  selectionMode: boolean
  isDone: boolean
  inQueue: boolean
  isLoading: boolean
  onOpen: (pkg: EmotePackage) => void
  onToggleSelect: (id: number, checked: boolean) => void
}

/**
 * 表情包网格单卡片（memo 隔离）：
 * 点选、加载详情或切页回前台时仅重渲染状态实际变化的卡片。
 */
const EmojiPackageCard = memo(function EmojiPackageCard({
  pkg,
  checked,
  selectionMode,
  isDone,
  inQueue,
  isLoading,
  onOpen,
  onToggleSelect
}: EmojiPackageCardProps) {
  return (
    <div
      onClick={() => onOpen(pkg)}
      className={cn(
        'group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-card transition-[border-color,transform] duration-150 [contain:layout_paint] hover:border-primary/45 active:scale-[0.98]',
        checked ? 'border-primary ring-2 ring-primary/25' : 'border-border/75'
      )}
    >
      {!isDone && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'absolute top-2 left-2 z-10 flex transition-opacity duration-150',
            checked || selectionMode ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          )}
        >
          <CardCheckbox
            checked={checked}
            onCheckedChange={(v) => onToggleSelect(pkg.id, v)}
            aria-label={`选择 ${pkg.text}`}
          />
        </div>
      )}

      {(isDone || inQueue) && (
        <div className="pointer-events-none absolute top-2 right-2 z-10 flex items-center gap-1">
          {isDone && (
            <span
              title="已下载"
              className="inline-flex items-center gap-0.5 rounded-full bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white"
            >
              <Check className="size-2.5 text-emerald-400" />
              已下
            </span>
          )}
          {inQueue && (
            <span
              title="已在下载队列"
              className="inline-flex items-center gap-0.5 rounded-full bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white"
            >
              <Clock className="size-2.5 text-sky-300" />
              队列
            </span>
          )}
        </div>
      )}

      <div className="sticker-stage relative flex aspect-square w-full items-center justify-center p-[var(--grid-stage-pad)]">
        {pkg.url ? (
          <BiliImage
            src={biliThumbUrl(pkg.url, 256)}
            fallbackSrc={pkg.url}
            alt={pkg.text}
            iconSize="sm"
            className="max-h-full max-w-full object-contain transition-transform duration-150 ease-out group-hover:scale-105"
          />
        ) : (
          <span className="text-[11px] text-muted-foreground">无封面</span>
        )}

        {pkg.hasGif && (
          <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-primary/90 px-1.5 py-0.5 text-[9px] leading-none font-bold text-primary-foreground">
            GIF
          </span>
        )}

        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/65">
            <Loader2 className="size-5 animate-spin text-primary" />
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-1 border-t border-border/50 px-2.5 py-2">
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
          {pkg.text}
        </span>
        <span className="shrink-0 font-mono text-[10px] text-muted-foreground/80">
          #{pkg.id}
        </span>
      </div>
    </div>
  )
})

interface EmojiSidebarItemProps {
  pkg: EmotePackage
  isCurrent: boolean
  isDone: boolean
  inQueue: boolean
  isLoading: boolean
  onOpen: (pkg: EmotePackage) => void
}

const EmojiSidebarItem = memo(function EmojiSidebarItem({
  pkg,
  isCurrent,
  isDone,
  inQueue,
  isLoading,
  onOpen
}: EmojiSidebarItemProps) {
  return (
    <div className="px-2.5 pb-1">
      <button
        type="button"
        onClick={() => onOpen(pkg)}
        className={cn(
          'flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors duration-120',
          isCurrent
            ? 'bg-primary/12 text-foreground ring-1 ring-primary/25'
            : 'hover:bg-muted/60'
        )}
      >
        <div className="sticker-stage flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/60 p-0.5">
          {pkg.url ? (
            <BiliImage
              src={biliThumbUrl(pkg.url, 256)}
              fallbackSrc={pkg.url}
              alt={pkg.text}
              iconSize="xs"
              loading="eager"
              className="max-h-full max-w-full object-contain"
            />
          ) : (
            <span className="text-[9px] text-muted-foreground">无</span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-medium text-foreground">{pkg.text}</div>
          <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
            <span className="font-mono">#{pkg.id}</span>
            {pkg.hasGif && <span className="text-primary">GIF</span>}
            {isDone && <span className="text-success">已下</span>}
            {inQueue && <span className="text-brand-blue">队列</span>}
          </div>
        </div>
        {isLoading && <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" />}
      </button>
    </div>
  )
})

export const EmojiPage = memo(function EmojiPage({
  active,
  snapshot,
  queue,
  onGoSetting,
  intent,
  onIntentConsumed
}: EmojiPageProps) {
  const [tab, setTab] = useState<EmojiTab>('all')
  const [density, setDensity] = useState<GridDensity>('normal')

  // ---- Tab 1: 全部表情包 ----
  const [allPackages, setAllPackages] = useState<EmotePackage[]>([])
  const [loadingAll, setLoadingAll] = useState(false)
  const [filterText, setFilterText] = useState('')
  const [onlyGif, setOnlyGif] = useState(false)
  const [filterHistory, setFilterHistory] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [downloadedSet, setDownloadedSet] = useState<Set<number>>(new Set())
  const [detailPkg, setDetailPkg] = useState<EmotePackage | null>(null)
  const [loadingDetailId, setLoadingDetailId] = useState<number | null>(null)
  const loadedCookieRef = useRef<string>('')
  const pkgGridRef = useRef<VirtuosoGridHandle | null>(null)
  const pkgGridTransition = useGridDensityTransition(
    density,
    PACKAGE_GRID_PRESETS,
    active && tab === 'all' && !detailPkg
  )

  // ---- Tab 2: 按 ID 查询 ----
  const [idQuery, setIdQuery] = useState('')
  const [idHistory, setIdHistory] = useState<string[]>([])
  const [idPinned, setIdPinned] = useState<PinnedSearchItem[]>([])
  const [loadingId, setLoadingId] = useState(false)
  const [queriedPkg, setQueriedPkg] = useState<EmotePackage | null>(null)
  const [queriedDownloaded, setQueriedDownloaded] = useState(false)

  // ---- Tab 3: 直播间专属表情 ----
  const [roomQuery, setRoomQuery] = useState('')
  const [roomHistory, setRoomHistory] = useState<string[]>([])
  const [roomPinned, setRoomPinned] = useState<PinnedSearchItem[]>([])
  const [followedAnchors, setFollowedAnchors] = useState<FollowedLiveAnchor[]>([])
  const [followedPage, setFollowedPage] = useState(1)
  const [hideCancelledAnchors, setHideCancelledAnchors] = useState(true)
  const [loadingFollowed, setLoadingFollowed] = useState(false)
  const loadedFollowedCookieRef = useRef<string>('')
  const followedScrollRef = useRef<HTMLDivElement | null>(null)
  const [loadingLive, setLoadingLive] = useState(false)
  const [livePack, setLivePack] = useState<LiveEmotePack | null>(null)
  const [liveDownloaded, setLiveDownloaded] = useState(false)
  const [liveDownloading, setLiveDownloading] = useState(false)
  const [liveProgress, setLiveProgress] = useState<DownloadProgressEvent | null>(null)
  const [liveFilter, setLiveFilter] = useState('')

  const hasCookie = Boolean(snapshot?.config.cookie)
  const downloadDir = snapshot?.config.downloadDir

  // 初始化搜索历史与常用固定项
  useEffect(() => {
    void window.api.listSearchHistory('emoji_filter').then(setFilterHistory).catch(() => undefined)
    void window.api.listSearchHistory('emoji_id').then(setIdHistory).catch(() => undefined)
    void window.api.listSearchHistory('live_room').then(setRoomHistory).catch(() => undefined)
    void window.api.listPinnedSearches('emoji_id').then(setIdPinned).catch(() => undefined)
    void window.api.listPinnedSearches('live_room').then(setRoomPinned).catch(() => undefined)
  }, [])

  const loadAllPackages = useCallback(
    async (forceRefresh = false, silentCache = false) => {
      const cookie = snapshot?.config.cookie ?? ''
      if (!cookie) return
      setLoadingAll(true)
      try {
        const res = await window.api.getAllEmojiPackages(forceRefresh)
        loadedCookieRef.current = cookie
        setAllPackages(res.packages)
        setPage(1)
        if (forceRefresh) {
          toast.success(`已刷新，共 ${res.packages.length} 个表情包`)
        } else if (!silentCache && !res.fromCache) {
          toast.success(`已加载 ${res.packages.length} 个表情包`)
        }
      } catch (err) {
        toast.error(errorMessage(err, '拉取全部表情包失败'))
      } finally {
        setLoadingAll(false)
      }
    },
    [snapshot?.config.cookie]
  )

  useEffect(() => {
    const cookie = snapshot?.config.cookie ?? ''
    if (!cookie) {
      loadedCookieRef.current = ''
      setAllPackages([])
      return
    }
    if (loadedCookieRef.current !== cookie && !loadingAll) {
      void loadAllPackages(false, true)
    }
  }, [snapshot?.config.cookie, loadingAll, loadAllPackages])

  // ---- 按 ID 查询 ----
  const handleQueryById = useCallback(
    async (override?: string): Promise<void> => {
      const raw = (override ?? idQuery).trim()
      const id = Number(raw)
      if (!raw || !Number.isInteger(id) || id <= 0) {
        toast.warning('请输入有效的正整数表情包 ID')
        return
      }
      setIdQuery(raw)
      setLoadingId(true)
      try {
        const pkg = await window.api.getCertainEmoji(id)
        const [exists] = await window.api
          .checkDownloaded([{ kind: 'pkg', id: pkg.id, text: pkg.text }])
          .catch(() => [false])
        setQueriedDownloaded(Boolean(exists))
        setQueriedPkg(pkg)
        const nextHist = await window.api.addSearchHistory('emoji_id', raw).catch(() => null)
        if (nextHist) setIdHistory(nextHist)
        if (idPinned.some((item) => item.query === String(pkg.id))) {
          const nextPinned = await window.api
            .pinSearch('emoji_id', {
              query: String(pkg.id),
              label: pkg.text,
              coverUrl: pkg.url ?? undefined
            })
            .catch(() => null)
          if (nextPinned) setIdPinned(nextPinned)
        }
      } catch (err) {
        toast.error(errorMessage(err, `查询表情包 ${id} 失败`))
      } finally {
        setLoadingId(false)
      }
    },
    [idQuery, idPinned]
  )

  // 加载已关注主播列表（走直播域低风控接口，支持本地 30 分钟缓存）
  const loadFollowedAnchors = useCallback(
    async (forceRefresh = false): Promise<void> => {
      const cookie = snapshot?.config.cookie ?? ''
      if (!cookie) return
      setLoadingFollowed(true)
      try {
        const res = await window.api.getFollowedLiveAnchors(forceRefresh)
        loadedFollowedCookieRef.current = cookie
        setFollowedAnchors(res.anchors)
        setFollowedPage(1)
        if (forceRefresh) {
          toast.success(`已刷新关注主播列表，共 ${res.anchors.length} 位`)
        }
      } catch (err) {
        if (forceRefresh) {
          toast.error(errorMessage(err, '获取已关注主播失败'))
        }
      } finally {
        setLoadingFollowed(false)
      }
    },
    [snapshot?.config.cookie]
  )

  useEffect(() => {
    const cookie = snapshot?.config.cookie ?? ''
    if (!cookie) {
      loadedFollowedCookieRef.current = ''
      setFollowedAnchors([])
      return
    }
    if (
      active &&
      tab === 'live' &&
      loadedFollowedCookieRef.current !== cookie &&
      !loadingFollowed
    ) {
      void loadFollowedAnchors(false)
    }
  }, [active, tab, snapshot?.config.cookie, loadingFollowed, loadFollowedAnchors])

  const visibleFollowedPool = useMemo(() => {
    if (!hideCancelledAnchors) return followedAnchors
    return followedAnchors.filter((a) => !isCancelledAnchor(a))
  }, [followedAnchors, hideCancelledAnchors])

  // ---- 直播间专属表情 ----
  const handleFetchLive = useCallback(
    async (override?: string, options?: { preserveQuery?: boolean }): Promise<void> => {
      const raw = (override ?? roomQuery).trim()
      if (!raw) {
        toast.warning('请输入房间号、直播间/空间链接，或搜索已关注主播')
        return
      }
      if (!options?.preserveQuery) {
        setRoomQuery(raw)
      }
      setLoadingLive(true)
      try {
        let targetRoomId = raw
        if (!/^\d+$/.test(raw)) {
          // 1) 优先尝试链接 / uid:<id> 解析
          const looksLikeLinkOrUid =
            /(?:live|space|m)\.bilibili\.com\//i.test(raw) ||
            /^(?:uid|mid)\s*[:：=]?\s*\d+$/i.test(raw)

          if (looksLikeLinkOrUid) {
            const resolved = await window.api.resolveLiveInput(raw)
            targetRoomId = resolved.roomId
          } else {
            // 2) 非链接文本：在已固定项和已关注主播中本地按名称匹配（零风控）
            const kw = raw.toLowerCase()
            const exactPin = roomPinned.find((p) => p.label.toLowerCase() === kw)
            const exactFollowed = visibleFollowedPool.find((a) => a.uname.toLowerCase() === kw)
            const matchedFollowed = visibleFollowedPool.filter((a) =>
              a.uname.toLowerCase().includes(kw)
            )
            const matchedPin = roomPinned.filter((p) => p.label.toLowerCase().includes(kw))

            if (exactPin) {
              targetRoomId = exactPin.query
            } else if (exactFollowed) {
              targetRoomId = exactFollowed.roomId
            } else if (matchedFollowed.length === 1) {
              targetRoomId = matchedFollowed[0].roomId
            } else if (matchedFollowed.length === 0 && matchedPin.length === 1) {
              targetRoomId = matchedPin[0].query
            } else if (matchedFollowed.length > 1) {
              // 若当前正停留在详情覆盖层，自动退回列表露出搜索结果
              setLivePack(null)
              setLiveFilter('')
              setLiveProgress(null)
              setFollowedPage(1)
              toast.info(`匹配到 ${matchedFollowed.length} 位已关注主播，请在列表中选择`)
              setLoadingLive(false)
              return
            } else {
              setLivePack(null)
              setLiveFilter('')
              setLiveProgress(null)
              toast.warning(
                '未在已关注主播中找到该 UP 主，可粘贴其空间链接（space.bilibili.com/UID）或输入房间号'
              )
              setLoadingLive(false)
              return
            }
          }
        }

        if (!options?.preserveQuery) {
          setRoomQuery(targetRoomId)
        }
        const pack = await window.api.getLiveEmotes(targetRoomId)
        const [exists] = await window.api
          .checkDownloaded([{ kind: 'live', roomId: pack.roomId, roomName: pack.roomName }])
          .catch(() => [false])
        setLiveDownloaded(Boolean(exists))
        setLivePack(pack)
        setLiveFilter('')
        setLiveProgress(null)
        const nextHist = await window.api
          .addSearchHistory('live_room', pack.roomId)
          .catch(() => null)
        if (nextHist) setRoomHistory(nextHist)
        if (roomPinned.some((item) => item.query === pack.roomId)) {
          const nextPinned = await window.api
            .pinSearch('live_room', {
              query: pack.roomId,
              label: pack.roomName,
              coverUrl: pack.anchorFace || undefined
            })
            .catch(() => null)
          if (nextPinned) setRoomPinned(nextPinned)
        }
      } catch (err) {
        toast.error(errorMessage(err, '获取直播间表情失败'))
      } finally {
        setLoadingLive(false)
      }
    },
    [roomQuery, roomPinned, visibleFollowedPool]
  )

  const handleTogglePinId = useCallback(async (pkg: EmotePackage): Promise<void> => {
    const query = String(pkg.id)
    const alreadyPinned = idPinned.some((item) => item.query === query)
    try {
      if (alreadyPinned) {
        const next = await window.api.unpinSearch('emoji_id', query)
        setIdPinned(next)
        toast.success(`已取消固定「${pkg.text}」`)
      } else {
        const next = await window.api.pinSearch('emoji_id', {
          query,
          label: pkg.text,
          coverUrl: pkg.url ?? undefined
        })
        setIdPinned(next)
        toast.success(`已固定表情包「${pkg.text}」`)
      }
    } catch (err) {
      toast.error(errorMessage(err, '更新固定列表失败'))
    }
  }, [idPinned])

  const handleUnpinId = useCallback((query: string): void => {
    void window.api
      .unpinSearch('emoji_id', query)
      .then(setIdPinned)
      .catch(() => undefined)
  }, [])

  const handleTogglePinRoom = useCallback(async (pack: LiveEmotePack): Promise<void> => {
    const query = pack.roomId
    const alreadyPinned = roomPinned.some((item) => item.query === query)
    try {
      if (alreadyPinned) {
        const next = await window.api.unpinSearch('live_room', query)
        setRoomPinned(next)
        toast.success(`已取消固定「${pack.roomName}」`)
      } else {
        const next = await window.api.pinSearch('live_room', {
          query,
          label: pack.roomName,
          coverUrl: pack.anchorFace || undefined
        })
        setRoomPinned(next)
        toast.success(`已固定直播间「${pack.roomName}」`)
      }
    } catch (err) {
      toast.error(errorMessage(err, '更新固定列表失败'))
    }
  }, [roomPinned])

  const handleUnpinRoom = useCallback((query: string): void => {
    void window.api
      .unpinSearch('live_room', query)
      .then(setRoomPinned)
      .catch(() => undefined)
  }, [])

  // 响应来自工作台或命令面板的直达意图
  useEffect(() => {
    if (!intent || intent.page !== 'emoji') return
    setTab(intent.tab)
    if (intent.tab === 'all') {
      setDetailPkg(null)
      if (intent.query !== undefined) {
        setFilterText(intent.query)
        setPage(1)
      }
    } else if (intent.tab === 'id') {
      if (intent.query) void handleQueryById(intent.query)
    } else if (intent.tab === 'live') {
      if (intent.query) void handleFetchLive(intent.query)
    }
    onIntentConsumed(intent.id)
  }, [intent, onIntentConsumed, handleQueryById, handleFetchLive])

  const filteredPackages = useMemo(() => {
    const kw = filterText.trim().toLowerCase()
    return allPackages.filter((pkg) => {
      if (onlyGif && !pkg.hasGif) return false
      if (!kw) return true
      return pkg.text.toLowerCase().includes(kw) || String(pkg.id).includes(kw)
    })
  }, [allPackages, filterText, onlyGif])

  const totalPages = Math.max(1, Math.ceil(filteredPackages.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pageItems = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE
    return filteredPackages.slice(start, start + PAGE_SIZE)
  }, [filteredPackages, currentPage])

  const detailSidebarIndex = useMemo(() => {
    if (!detailPkg) return -1
    return pageItems.findIndex((p) => p.id === detailPkg.id)
  }, [detailPkg, pageItems])

  const lastPageCheckRef = useRef<{ items: EmotePackage[] | null; dir?: string; at: number }>({
    items: null,
    dir: undefined,
    at: 0
  })

  // 检测当前页表情包是否已下载（页面或下载目录变化时立即检测；来回切页 3 秒内跳过冗余 IPC）
  useEffect(() => {
    if (!active || pageItems.length === 0) return
    const prev = lastPageCheckRef.current
    if (prev.items === pageItems && prev.dir === downloadDir && Date.now() - prev.at < 3000) {
      return
    }
    lastPageCheckRef.current = { items: pageItems, dir: downloadDir, at: Date.now() }
    let cancelled = false
    void window.api
      .checkDownloaded(pageItems.map((p) => ({ kind: 'pkg' as const, id: p.id, text: p.text })))
      .then((flags) => {
        if (cancelled) return
        const doneInPage = new Set<number>()
        pageItems.forEach((p, idx) => {
          if (flags[idx]) doneInPage.add(p.id)
        })
        setDownloadedSet((prev) => {
          let changed = false
          for (const p of pageItems) {
            const shouldHave = doneInPage.has(p.id)
            if (prev.has(p.id) !== shouldHave) {
              changed = true
              break
            }
          }
          if (!changed) return prev
          const next = new Set(prev)
          for (const p of pageItems) {
            if (doneInPage.has(p.id)) next.add(p.id)
            else next.delete(p.id)
          }
          return next
        })
        if (doneInPage.size > 0) {
          setSelectedIds((prev) => {
            let changed = false
            const next = new Set(prev)
            for (const id of doneInPage) {
              if (next.delete(id)) changed = true
            }
            return changed ? next : prev
          })
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [active, pageItems, downloadDir])

  const handlePkgDownloadedChange = useCallback((pkgId: number, isDownloaded: boolean) => {
    setDownloadedSet((prev) => {
      const has = prev.has(pkgId)
      if (has === isDownloaded) return prev
      const next = new Set(prev)
      if (isDownloaded) next.add(pkgId)
      else next.delete(pkgId)
      return next
    })
    if (isDownloaded) {
      setSelectedIds((prev) => {
        if (!prev.has(pkgId)) return prev
        const next = new Set(prev)
        next.delete(pkgId)
        return next
      })
    }
  }, [])

  const downloadedSetRef = useRef(downloadedSet)
  downloadedSetRef.current = downloadedSet

  const cancelledAnchorCount = useMemo(
    () => followedAnchors.reduce((acc, a) => acc + (isCancelledAnchor(a) ? 1 : 0), 0),
    [followedAnchors]
  )

  const followedSuggestions = useMemo<SearchSuggestionItem[]>(() => {
    return visibleFollowedPool.map((a) => ({
      key: a.roomId,
      value: a.roomId,
      label: a.uname,
      subLabel: a.roomId,
      badge: a.liveStatus === 1 ? '直播中' : undefined
    }))
  }, [visibleFollowedPool])

  const filteredFollowedAnchors = useMemo(() => {
    const kw = roomQuery.trim().toLowerCase()
    if (!kw || /^\d+$/.test(kw) || /bilibili\.com\//i.test(kw) || /^(?:uid|mid)/i.test(kw)) {
      return visibleFollowedPool
    }
    return visibleFollowedPool.filter(
      (a) => a.uname.toLowerCase().includes(kw) || a.roomId.includes(kw)
    )
  }, [visibleFollowedPool, roomQuery])

  const followedTotalPages = Math.max(
    1,
    Math.ceil(filteredFollowedAnchors.length / FOLLOWED_PAGE_SIZE)
  )
  const currentFollowedPage = Math.min(followedPage, followedTotalPages)
  const followedPageItems = useMemo(() => {
    const start = (currentFollowedPage - 1) * FOLLOWED_PAGE_SIZE
    return filteredFollowedAnchors.slice(start, start + FOLLOWED_PAGE_SIZE)
  }, [filteredFollowedAnchors, currentFollowedPage])

  const handleFollowedPageChange = useCallback((nextPage: number) => {
    setFollowedPage(nextPage)
    followedScrollRef.current?.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  const handleOpenPackageDetail = useCallback(
    async (pkg: EmotePackage): Promise<void> => {
      setLoadingDetailId(pkg.id)
      try {
        const full = await window.api.getCertainEmoji(pkg.id)
        const [exists] = await window.api
          .checkDownloaded([{ kind: 'pkg', id: full.id, text: full.text }])
          .catch(() => [downloadedSetRef.current.has(pkg.id)])
        handlePkgDownloadedChange(full.id, Boolean(exists))
        setDetailPkg(full)
      } catch (err) {
        toast.error(errorMessage(err, `读取表情包 ${pkg.id} 详情失败`))
      } finally {
        setLoadingDetailId(null)
      }
    },
    [handlePkgDownloadedChange]
  )

  const handlePageChange = useCallback((nextPage: number) => {
    setPage(nextPage)
    pkgGridRef.current?.scrollTo({ top: 0 })
  }, [])

  const toggleSelectId = useCallback((id: number, checked: boolean): void => {
    if (checked && downloadedSetRef.current.has(id)) return
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])

  const handleCloseDetail = useCallback(() => {
    setDetailPkg(null)
  }, [])

  const selectablePageItems = useMemo(
    () => pageItems.filter((p) => !downloadedSet.has(p.id)),
    [pageItems, downloadedSet]
  )

  const pageAllSelected =
    selectablePageItems.length > 0 && selectablePageItems.every((p) => selectedIds.has(p.id))

  const handleSelectPageAll = (): void => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const p of selectablePageItems) {
        if (pageAllSelected) next.delete(p.id)
        else next.add(p.id)
      }
      return next
    })
  }

  const handleAddSelectedToQueue = (): void => {
    const chosen = allPackages.filter((p) => selectedIds.has(p.id) && !downloadedSet.has(p.id))
    if (chosen.length === 0) return
    const added = queue.addPackages(chosen)
    if (added > 0) {
      toast.success(`已将 ${added} 个表情包加入下载队列`)
    } else {
      toast.info('所选表情包均已在下载队列中')
    }
    setSelectedIds(new Set())
  }

  const handleCommitFilterHistory = async (value: string): Promise<void> => {
    const kw = value.trim()
    if (!kw) return
    const next = await window.api.addSearchHistory('emoji_filter', kw).catch(() => null)
    if (next) setFilterHistory(next)
  }

  useEffect(() => {
    if (!liveDownloading) return
    return window.api.onDownloadProgress((ev) => {
      setLiveProgress(ev)
    })
  }, [liveDownloading])

  useEffect(() => {
    if (!active || !livePack) return
    let cancelled = false
    void window.api
      .checkDownloaded([{ kind: 'live', roomId: livePack.roomId, roomName: livePack.roomName }])
      .then(([exists]) => {
        if (!cancelled) setLiveDownloaded(Boolean(exists))
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [active, livePack, downloadDir])

  const handleDownloadLiveNow = async (): Promise<void> => {
    if (!livePack || livePack.emotes.length === 0 || liveDownloaded) return
    setLiveDownloading(true)
    setLiveProgress({
      done: 0,
      total: Math.max(livePack.emotes.length, 1),
      result: null,
      phase: 'prepare'
    })
    try {
      const report = await window.api.downloadMixedBatch({ livePacks: [livePack] })
      if (report.failed === 0 && report.ok + report.skipped > 0) {
        toast.success(
          `下载完成：成功 ${report.ok}，跳过 ${report.skipped}（耗时 ${(report.elapsedMs / 1000).toFixed(1)}s）`
        )
        setLiveDownloaded(true)
        queue.removeByKeys([liveQueueKey(livePack.roomId)])
      } else if (report.failed === 0) {
        toast.info('该直播间没有可下载的表情文件')
      } else {
        toast.warning(`部分失败：成功 ${report.ok}，跳过 ${report.skipped}，失败 ${report.failed}`)
      }
    } catch (err) {
      toast.error(errorMessage(err, '下载直播间表情失败'))
    } finally {
      setLiveDownloading(false)
    }
  }

  const handleOpenLiveFolder = async (): Promise<void> => {
    if (!livePack) return
    try {
      await window.api.openDownloadedDir({
        kind: 'live',
        roomId: livePack.roomId,
        roomName: livePack.roomName
      })
    } catch (err) {
      toast.error(errorMessage(err, '打开文件夹失败'))
      // 若本地文件夹已被手动删除，同步回未下载状态以便重新下载
      void window.api
        .checkDownloaded([{ kind: 'live', roomId: livePack.roomId, roomName: livePack.roomName }])
        .then(([exists]) => setLiveDownloaded(Boolean(exists)))
        .catch(() => undefined)
    }
  }

  const liveTiles: EmoteTile[] = useMemo(() => {
    if (!livePack) return []
    return livePack.emotes.map((em) => ({
      key: em.unique || em.url,
      name: em.text || em.unique,
      staticUrl: em.url,
      animatedUrl: em.isGif ? em.url : null,
      isGif: em.isGif
    }))
  }, [livePack])

  const visibleLiveTiles = useMemo(() => {
    const kw = liveFilter.trim().toLowerCase()
    if (!kw) return liveTiles
    return liveTiles.filter((t) => t.name.toLowerCase().includes(kw))
  }, [liveTiles, liveFilter])

  const liveHasGif = useMemo(() => liveTiles.some((t) => t.isGif), [liveTiles])
  const liveProgressPct =
    liveProgress && liveProgress.total > 0
      ? Math.round((liveProgress.done / liveProgress.total) * 100)
      : null

  const liveInQueue = livePack ? queue.contains(liveQueueKey(livePack.roomId)) : false
  const selectionMode = selectedIds.size > 0
  const showingSplitDetail = tab === 'all' && Boolean(detailPkg)

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      {/* 顶部固定统一工具栏 */}
      <div className="relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-border/60 bg-surface px-4 py-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
          <Segmented
            ariaLabel="表情包来源"
            size="xs"
            options={TAB_OPTIONS}
            value={tab}
            onValueChange={setTab}
          />

          {/* 按当前 Tab 切换紧凑搜索输入 */}
          {tab === 'all' && hasCookie && (
            <SearchInputWithHistory
              value={filterText}
              onChange={(v) => {
                setFilterText(v)
                setPage(1)
              }}
              onSubmit={(v) => void handleCommitFilterHistory(v)}
              history={filterHistory}
              onSelectHistory={(q) => {
                setFilterText(q)
                setPage(1)
              }}
              onRemoveHistory={(q) =>
                void window.api
                  .removeSearchHistory('emoji_filter', q)
                  .then(setFilterHistory)
                  .catch(() => undefined)
              }
              onClearHistory={() =>
                void window.api
                  .clearSearchHistory('emoji_filter')
                  .then(setFilterHistory)
                  .catch(() => undefined)
              }
              placeholder="按名称或 ID 过滤全部表情包…"
              className="w-64 max-w-full"
            />
          )}

          {tab === 'id' && (
            <SearchInputWithHistory
              value={idQuery}
              onChange={setIdQuery}
              onSubmit={(v) => void handleQueryById(v)}
              history={idHistory}
              onSelectHistory={(q) => void handleQueryById(q)}
              onRemoveHistory={(q) =>
                void window.api
                  .removeSearchHistory('emoji_id', q)
                  .then(setIdHistory)
                  .catch(() => undefined)
              }
              onClearHistory={() =>
                void window.api
                  .clearSearchHistory('emoji_id')
                  .then(setIdHistory)
                  .catch(() => undefined)
              }
              pinned={idPinned}
              onSelectPinned={(item) => void handleQueryById(item.query)}
              onUnpin={handleUnpinId}
              icon={<Hash className="size-3.5" />}
              mono
              placeholder="输入表情包 ID，例如 1、451、1925"
              className="w-72 max-w-full"
              actionSlot={
                <Button
                  size="xs"
                  variant="primary"
                  loading={loadingId}
                  onClick={() => void handleQueryById()}
                  className="h-6 rounded-md px-2 text-[11px]"
                >
                  查询
                </Button>
              }
            />
          )}

          {tab === 'live' && (
            <SearchInputWithHistory
              value={roomQuery}
              onChange={(v) => {
                setRoomQuery(v)
                setFollowedPage(1)
              }}
              onSubmit={(v) => void handleFetchLive(v)}
              history={roomHistory}
              onSelectHistory={(q) => void handleFetchLive(q)}
              onRemoveHistory={(q) =>
                void window.api
                  .removeSearchHistory('live_room', q)
                  .then(setRoomHistory)
                  .catch(() => undefined)
              }
              onClearHistory={() =>
                void window.api
                  .clearSearchHistory('live_room')
                  .then(setRoomHistory)
                  .catch(() => undefined)
              }
              pinned={roomPinned}
              onSelectPinned={(item) => void handleFetchLive(item.query)}
              onUnpin={handleUnpinRoom}
              suggestions={followedSuggestions}
              suggestionsTitle="已关注主播"
              onSelectSuggestion={(item) => void handleFetchLive(item.value)}
              icon={<Radio className="size-3.5" />}
              placeholder="房间号、已关注 UP 主名，或直播间/空间链接"
              className="w-80 max-w-full"
              actionSlot={
                <Button
                  size="xs"
                  variant="primary"
                  loading={loadingLive}
                  onClick={() => void handleFetchLive()}
                  className="h-6 rounded-md px-2 text-[11px]"
                >
                  获取
                </Button>
              }
            />
          )}
        </div>

        {/* 右侧工具区 */}
        {tab === 'all' && hasCookie && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setOnlyGif((v) => !v)
                setPage(1)
              }}
              className={cn(
                'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors',
                onlyGif
                  ? 'border-primary/40 bg-primary/12 text-primary'
                  : 'border-border/75 bg-card/70 text-muted-foreground hover:text-foreground'
              )}
            >
              仅看 GIF
            </button>

            {!showingSplitDetail && <DensityToggle value={density} onChange={setDensity} />}

            <Button
              size="icon"
              variant="secondary"
              loading={loadingAll}
              onClick={() => void loadAllPackages(true)}
              title="强制刷新全部表情包"
            >
              <RefreshCw className="size-3.5" />
            </Button>
          </div>
        )}
      </div>

      {/* 主工作区：Tab 切换带平滑过渡 */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
        {/* ---- Tab 1: 全部表情包 ---- */}
        {tab === 'all' && (
          <motion.div
            key="tab-all"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: EASE_OUT }}
            className="flex min-h-0 flex-1 overflow-hidden"
          >
            {!hasCookie ? (
              <div className="flex flex-1 items-center justify-center p-6">
                <EmptyState
                  icon={<Sparkles className="size-6" />}
                  title="需要登录 B 站账号才能拉取「全部表情包」"
                  description="也可以切换到上方「按 ID 查询」，免登录直接查询并下载指定表情包。"
                  action={
                    <Button size="sm" variant="primary" onClick={onGoSetting}>
                      前往偏好设置登录
                    </Button>
                  }
                  className="max-w-md"
                />
              </div>
            ) : (
              <div className="relative flex min-h-0 flex-1 overflow-hidden">
                {/* 底层常驻全宽虚拟网格：进入详情覆层后隔离绘制，退出时零重排瞬间恢复 */}
                <div
                  className={cn(
                    'flex min-h-0 flex-1 flex-col overflow-hidden',
                    showingSplitDetail && 'invisible pointer-events-none [contain:strict]'
                  )}
                >
                  <div className="min-h-0 flex-1 overflow-hidden">
                    {loadingAll && allPackages.length === 0 ? (
                      <div className="h-full overflow-y-auto p-4">
                        <SkeletonGrid density={density} />
                      </div>
                    ) : pageItems.length === 0 ? (
                      <div className="h-full overflow-y-auto p-4">
                        <EmptyState
                          icon={<Search className="size-6" />}
                          title={
                            filterText
                              ? `没有匹配「${filterText}」的表情包`
                              : '当前筛选条件下没有表情包'
                          }
                          description="调整关键词或关闭「仅看 GIF」后再试。"
                        />
                      </div>
                    ) : (
                      <div
                        ref={pkgGridTransition.ref}
                        style={pkgGridTransition.style}
                        className="h-full"
                      >
                        <VirtuosoGrid
                          ref={pkgGridRef}
                          data={pageItems}
                          computeItemKey={(_idx, pkg) => pkg.id}
                          increaseViewportBy={VIRTUAL_GRID_INCREASE_VIEWPORT}
                          className="h-full"
                          listClassName="virtual-density-grid px-4"
                          itemClassName="min-w-0"
                          components={VIRTUAL_GRID_DOCK_COMPONENTS}
                          itemContent={(_idx, pkg) => (
                            <EmojiPackageCard
                              pkg={pkg}
                              checked={selectedIds.has(pkg.id)}
                              selectionMode={selectionMode}
                              isDone={downloadedSet.has(pkg.id)}
                              inQueue={queue.contains(packageQueueKey(pkg.id))}
                              isLoading={loadingDetailId === pkg.id}
                              onOpen={handleOpenPackageDetail}
                              onToggleSelect={toggleSelectId}
                            />
                          )}
                        />
                      </div>
                    )}
                  </div>

                  {/* 固定底部状态分页栏 */}
                  <PaginationBar
                    page={currentPage}
                    totalPages={totalPages}
                    totalItems={filteredPackages.length}
                    onPageChange={handlePageChange}
                    leftExtra={
                      selectablePageItems.length > 0 ? (
                        <button
                          type="button"
                          onClick={handleSelectPageAll}
                          className="cursor-pointer text-[11px] text-primary hover:underline"
                        >
                          {pageAllSelected ? '取消本页' : '全选本页'}
                        </button>
                      ) : null
                    }
                  />
                </div>

                {/* 独立覆盖式分栏详情层：纯 GPU opacity 过渡，避免整屏 scale 重采样卡顿 */}
                <AnimatePresence>
                  {showingSplitDetail && detailPkg && (
                    <motion.div
                      key="emoji-split-overlay"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.14, ease: EASE_OUT }}
                      className="absolute inset-0 z-10 flex overflow-hidden bg-background"
                    >
                      {/* 左侧宽屏快速切换栏：虚拟化 + 纯 CSS 选中态，避免虚拟列表内 layoutId 全局测量 */}
                      <div className="hidden w-[256px] shrink-0 flex-col overflow-hidden border-r border-border/65 bg-surface lg:flex">
                        <div className="min-h-0 flex-1 overflow-hidden">
                          <Virtuoso
                            key={`sidebar-page-${currentPage}`}
                            data={pageItems}
                            computeItemKey={(_idx, pkg) => pkg.id}
                            defaultItemHeight={52}
                            initialTopMostItemIndex={
                              detailSidebarIndex >= 0
                                ? { index: detailSidebarIndex, align: 'center' }
                                : undefined
                            }
                            increaseViewportBy={200}
                            className="h-full"
                            components={VIRTUAL_SIDEBAR_COMPONENTS}
                            itemContent={(_idx, pkg) => (
                              <EmojiSidebarItem
                                pkg={pkg}
                                isCurrent={detailPkg.id === pkg.id}
                                isDone={downloadedSet.has(pkg.id)}
                                inQueue={queue.contains(packageQueueKey(pkg.id))}
                                isLoading={loadingDetailId === pkg.id}
                                onOpen={handleOpenPackageDetail}
                              />
                            )}
                          />
                        </div>

                        <PaginationBar
                          page={currentPage}
                          totalPages={totalPages}
                          totalItems={filteredPackages.length}
                          onPageChange={handlePageChange}
                          compact
                        />
                      </div>

                      {/* 右侧详情工作区 */}
                      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
                        <EmojiDetailPanel
                          pkg={detailPkg}
                          active={active && tab === 'all'}
                          downloadDir={downloadDir}
                          queue={queue}
                          density={density}
                          onDensityChange={setDensity}
                          initialDownloaded={downloadedSet.has(detailPkg.id)}
                          onDownloadedChange={handlePkgDownloadedChange}
                          onBack={handleCloseDetail}
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {/* 悬浮底部多选操作岛：无需滑回顶部 */}
            {!showingSplitDetail && (
              <SelectionDock
                count={selectedIds.size}
                allSelected={pageAllSelected}
                onToggleSelectAll={handleSelectPageAll}
                onClear={() => setSelectedIds(new Set())}
                offsetBottom
                primaryAction={
                  <Button size="xs" variant="primary" onClick={handleAddSelectedToQueue}>
                    <Plus className="size-3.5" />
                    加入下载队列
                  </Button>
                }
              />
            )}
          </motion.div>
        )}

        {/* ---- Tab 2: 按 ID 查询 ---- */}
        {tab === 'id' && (
          <motion.div
            key="tab-id"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: EASE_OUT }}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <PinnedSearchBar
              items={idPinned}
              activeQuery={queriedPkg ? String(queriedPkg.id) : null}
              prefix="#"
              onSelect={(item) => void handleQueryById(item.query)}
              onUnpin={handleUnpinId}
            />

            <AnimatePresence mode="wait" initial={false}>
              {loadingId ? (
                <motion.div
                  key="id-loading"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="flex min-h-0 flex-1 flex-col overflow-hidden"
                >
                  <DetailLoadingSkeleton density={density} />
                </motion.div>
              ) : queriedPkg ? (
                <motion.div
                  key={`id-pkg-${queriedPkg.id}`}
                  initial={{ opacity: 0, y: 10, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.985 }}
                  transition={{ duration: 0.18, ease: EASE_OUT }}
                  className="flex min-h-0 flex-1 flex-col overflow-hidden"
                >
                  <EmojiDetailPanel
                    pkg={queriedPkg}
                    active={active && tab === 'id'}
                    downloadDir={downloadDir}
                    queue={queue}
                    density={density}
                    onDensityChange={setDensity}
                    initialDownloaded={queriedDownloaded}
                    onDownloadedChange={(pkgId, isDone) => {
                      setQueriedDownloaded(isDone)
                      handlePkgDownloadedChange(pkgId, isDone)
                    }}
                    headerExtra={
                      <Button
                        size="sm"
                        variant={
                          idPinned.some((item) => item.query === String(queriedPkg.id))
                            ? 'secondary'
                            : 'ghost'
                        }
                        onClick={() => void handleTogglePinId(queriedPkg)}
                        title={
                          idPinned.some((item) => item.query === String(queriedPkg.id))
                            ? '从常用固定中移除'
                            : '固定到常用栏，方便下次直查'
                        }
                      >
                        {idPinned.some((item) => item.query === String(queriedPkg.id)) ? (
                          <>
                            <PinOff className="size-3.5 text-primary" />
                            已固定
                          </>
                        ) : (
                          <>
                            <Pin className="size-3.5" />
                            固定
                          </>
                        )}
                      </Button>
                    }
                    onClose={() => setQueriedPkg(null)}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key="id-empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="flex flex-1 items-center justify-center p-6"
                >
                  <EmptyState
                    icon={<Hash className="size-6" />}
                    title="输入表情包数字 ID 即可查询"
                    description="免登录预览并下载完整表情包，支持 GIF 动图和右键直接复制到剪贴板。"
                    className="max-w-md"
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}

        {/* ---- Tab 3: 直播间专属表情 ---- */}
        {tab === 'live' && (
          <motion.div
            key="tab-live"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: EASE_OUT }}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <PinnedSearchBar
              items={roomPinned}
              activeQuery={livePack?.roomId ?? null}
              prefix=""
              roundCover
              onSelect={(item) => void handleFetchLive(item.query)}
              onUnpin={handleUnpinRoom}
            />

            <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
              {/* 底层：我关注的主播列表（保持挂载，进出直播间详情不丢失滚动位置与页码） */}
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                <div ref={followedScrollRef} className="min-h-0 flex-1 overflow-y-auto p-4">
                  {hasCookie && (followedAnchors.length > 0 || loadingFollowed) ? (
                    <div className="flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                            <Users className="size-3.5 text-primary" />
                            我关注的主播
                          </span>
                          <span className="text-[11px] text-muted-foreground tabular-nums">
                            {filteredFollowedAnchors.length} / {visibleFollowedPool.length} 位 · 点击直接拉取表情
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {cancelledAnchorCount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setHideCancelledAnchors((v) => !v)
                                setFollowedPage(1)
                              }}
                              title={
                                hideCancelledAnchors
                                  ? `已过滤 ${cancelledAnchorCount} 个已注销账号，点击显示`
                                  : `点击隐藏 ${cancelledAnchorCount} 个已注销账号`
                              }
                              className={cn(
                                'inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors',
                                hideCancelledAnchors
                                  ? 'border-primary/40 bg-primary/12 text-primary'
                                  : 'border-border/75 bg-card/70 text-muted-foreground hover:text-foreground'
                              )}
                            >
                              过滤注销 ({cancelledAnchorCount})
                            </button>
                          )}
                          <Button
                            size="xs"
                            variant="ghost"
                            loading={loadingFollowed}
                            onClick={() => void loadFollowedAnchors(true)}
                            title="刷新已关注主播列表"
                          >
                            <RefreshCw className="size-3" />
                            刷新关注
                          </Button>
                        </div>
                      </div>

                      {loadingFollowed && followedAnchors.length === 0 ? (
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7">
                          {Array.from({ length: 12 }).map((_, idx) => (
                            <div
                              key={idx}
                              className="h-14 animate-pulse rounded-xl border border-border/60 bg-card/70"
                            />
                          ))}
                        </div>
                      ) : followedPageItems.length > 0 ? (
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7">
                          {followedPageItems.map((anchor) => (
                            <button
                              key={anchor.roomId}
                              type="button"
                              onClick={() =>
                                void handleFetchLive(anchor.roomId, { preserveQuery: true })
                              }
                              title={`${anchor.uname} · 房间 ${anchor.roomId}${anchor.title ? `\n${anchor.title}` : ''}`}
                              className="group flex min-w-0 cursor-pointer items-center gap-2.5 rounded-xl border border-border/75 bg-card/85 p-2.5 text-left transition-all hover:border-primary/40 hover:bg-accent/60"
                            >
                              {anchor.face ? (
                                <AvatarRoot size="sm" className="shrink-0 ring-1 ring-border/80">
                                  <AvatarImage
                                    src={biliThumbUrl(anchor.face, 96)}
                                    alt={anchor.uname}
                                    referrerPolicy="no-referrer"
                                  />
                                  <AvatarFallback>{anchor.uname.slice(0, 1)}</AvatarFallback>
                                </AvatarRoot>
                              ) : (
                                <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                                  <Radio className="size-3.5" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1">
                                  <span className="truncate text-xs font-medium text-foreground">
                                    {anchor.uname}
                                  </span>
                                  {anchor.liveStatus === 1 && (
                                    <span
                                      className="size-1.5 shrink-0 rounded-full bg-primary"
                                      title="直播中"
                                    />
                                  )}
                                </div>
                                <p className="truncate font-mono text-[10px] text-muted-foreground">
                                  {anchor.roomId}
                                </p>
                              </div>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="flex justify-center py-10">
                          <EmptyState
                            icon={<Users className="size-6" />}
                            title={`已关注主播中没有匹配「${roomQuery.trim()}」的结果`}
                            description="未关注的 UP 主可直接粘贴其空间链接（space.bilibili.com/UID）或输入直播间房间号。"
                            className="max-w-md"
                          />
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex h-full items-center justify-center">
                      <EmptyState
                        icon={<Radio className="size-6" />}
                        title="输入房间号、链接或搜已关注主播"
                        description="支持纯数字房间号、live.bilibili.com / space.bilibili.com 链接或 uid:123；登录后可直接按名称筛选已关注的主播。"
                        className="max-w-md"
                      />
                    </div>
                  )}
                </div>

                {hasCookie && filteredFollowedAnchors.length > FOLLOWED_PAGE_SIZE && (
                  <PaginationBar
                    page={currentFollowedPage}
                    totalPages={followedTotalPages}
                    totalItems={filteredFollowedAnchors.length}
                    onPageChange={handleFollowedPageChange}
                  />
                )}
              </div>

              {/* 覆盖层：外层常驻不透明背景，避免 loading -> result 切换间隙闪回底层列表 */}
              <AnimatePresence initial={false}>
                {(loadingLive || livePack) && (
                  <motion.div
                    key="live-detail-overlay"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.14, ease: EASE_OUT }}
                    className="absolute inset-0 z-10 flex flex-col overflow-hidden bg-background"
                  >
                    {loadingLive ? (
                      <DetailLoadingSkeleton density={density} roundAvatar />
                    ) : livePack ? (
                      <motion.div
                        key={`live-pack-${livePack.roomId}`}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.14, ease: EASE_OUT }}
                        className="flex min-h-0 flex-1 flex-col overflow-hidden"
                      >
                        {/* 固定直播间详情控制条：与表情包详情页保持一致 */}
                        <div className="shrink-0 border-b border-border/70 bg-card px-4 py-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-2.5">
                              {livePack.anchorFace ? (
                                <AvatarRoot size="md" className="ring-1 ring-border">
                                  <AvatarImage
                                    src={biliThumbUrl(livePack.anchorFace, 128)}
                                    alt={livePack.roomName}
                                    referrerPolicy="no-referrer"
                                  />
                                  <AvatarFallback>{livePack.roomName.slice(0, 1)}</AvatarFallback>
                                </AvatarRoot>
                              ) : (
                                <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                                  <Radio className="size-4" />
                                </div>
                              )}

                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <h2 className="truncate text-sm font-semibold text-foreground">
                                    {livePack.roomName}
                                  </h2>
                                  <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                                    房间 {livePack.roomId}
                                  </span>
                                  {liveDownloaded && (
                                    <Badge variant="success" size="sm">
                                      已下载
                                    </Badge>
                                  )}
                                </div>
                                <p className="truncate text-[11px] text-muted-foreground tabular-nums">
                                  {liveTiles.length > 0
                                    ? `${liveTiles.length} 个专属表情${liveHasGif ? ' · 含 GIF 动图' : ''}`
                                    : '该直播间没有专属表情'}
                                </p>
                              </div>
                            </div>

                            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                              <Button
                                size="sm"
                                variant={
                                  roomPinned.some((item) => item.query === livePack.roomId)
                                    ? 'secondary'
                                    : 'ghost'
                                }
                                onClick={() => void handleTogglePinRoom(livePack)}
                                title={
                                  roomPinned.some((item) => item.query === livePack.roomId)
                                    ? '从常用固定中移除'
                                    : '固定到常用栏，方便下次直查'
                                }
                              >
                                {roomPinned.some((item) => item.query === livePack.roomId) ? (
                                  <>
                                    <PinOff className="size-3.5 text-primary" />
                                    已固定
                                  </>
                                ) : (
                                  <>
                                    <Pin className="size-3.5" />
                                    固定
                                  </>
                                )}
                              </Button>

                              {liveTiles.length > 0 && (
                                <AnimatePresence mode="wait" initial={false}>
                                  {liveDownloaded ? (
                                    <motion.div
                                      key="live-downloaded"
                                      initial={{ opacity: 0, scale: 0.96, y: 2 }}
                                      animate={{ opacity: 1, scale: 1, y: 0 }}
                                      exit={{ opacity: 0, scale: 0.96, y: -2 }}
                                      transition={{ duration: 0.15, ease: EASE_OUT }}
                                      className="flex items-center gap-2"
                                    >
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        onClick={() => void handleOpenLiveFolder()}
                                        title="打开该直播间表情所在文件夹"
                                      >
                                        <FolderOpen className="size-3.5" />
                                        打开文件夹
                                      </Button>
                                    </motion.div>
                                  ) : (
                                    <motion.div
                                      key="live-download"
                                      initial={{ opacity: 0, scale: 0.96, y: 2 }}
                                      animate={{ opacity: 1, scale: 1, y: 0 }}
                                      exit={{ opacity: 0, scale: 0.96, y: -2 }}
                                      transition={{ duration: 0.15, ease: EASE_OUT }}
                                      className="flex flex-wrap items-center gap-2"
                                    >
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        disabled={liveInQueue || liveDownloading}
                                        onClick={() => {
                                          if (queue.addLivePack(livePack)) {
                                            toast.success(`已将「${livePack.roomName}」加入下载队列`)
                                          }
                                        }}
                                      >
                                        {liveInQueue ? (
                                          <Check className="size-3.5" />
                                        ) : (
                                          <Plus className="size-3.5" />
                                        )}
                                        {liveInQueue ? '已在队列' : '加入队列'}
                                      </Button>

                                      <Button
                                        size="sm"
                                        variant="primary"
                                        loading={liveDownloading}
                                        onClick={() => void handleDownloadLiveNow()}
                                      >
                                        <Download className="size-3.5" />
                                        立即下载
                                      </Button>
                                    </motion.div>
                                  )}
                                </AnimatePresence>
                              )}

                              <Button
                                size="icon"
                                variant="ghost"
                                title="关闭当前结果"
                                aria-label="关闭当前结果"
                                onClick={() => {
                                  setLivePack(null)
                                  setLiveFilter('')
                                  setLiveProgress(null)
                                }}
                              >
                                <X className="size-3.5" />
                              </Button>
                            </div>
                          </div>

                          {/* 二级轻工具条：包内过滤与视图密度 */}
                          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border/50 pt-2">
                            <div className="relative w-56">
                              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                              <input
                                type="text"
                                value={liveFilter}
                                onChange={(e) => setLiveFilter(e.target.value)}
                                placeholder="在当前直播间表情中筛选…"
                                className="h-7 w-full rounded-lg border border-border/70 bg-background/70 pr-6 pl-7.5 text-[11px] text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-primary/50"
                              />
                              {liveFilter && (
                                <button
                                  type="button"
                                  onClick={() => setLiveFilter('')}
                                  className="absolute top-1/2 right-1.5 flex size-4 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted-foreground hover:text-foreground"
                                >
                                  <X className="size-3" />
                                </button>
                              )}
                            </div>

                            <div className="flex items-center gap-2.5">
                              {liveFilter ? (
                                <span className="text-[11px] text-muted-foreground tabular-nums">
                                  匹配 {visibleLiveTiles.length} / {liveTiles.length}
                                </span>
                              ) : (
                                liveTiles.length > 0 && (
                                  <span className="hidden text-[11px] text-muted-foreground sm:inline">
                                    点击大图预览，右键复制
                                  </span>
                                )
                              )}
                              <DensityToggle value={density} onChange={setDensity} />
                            </div>
                          </div>

                          {liveDownloading && (
                            <div className="mt-2.5 border-t border-border/60 pt-2.5">
                              <Progress
                                value={liveProgress?.phase === 'prepare' ? null : liveProgressPct}
                                label={
                                  liveProgress?.phase === 'prepare'
                                    ? '正在准备下载任务…'
                                    : `正在下载 (${liveProgress?.done ?? 0} / ${liveProgress?.total ?? 0})`
                                }
                                showValue={liveProgress?.phase !== 'prepare'}
                                size="sm"
                              />
                            </div>
                          )}
                        </div>

                        {/* 虚拟滚动表情网格 */}
                        <div className="min-h-0 flex-1 overflow-hidden">
                          <EmoteGrid
                            items={visibleLiveTiles}
                            density={density}
                            resetScrollKey={livePack.roomId}
                            active={active && tab === 'live'}
                            emptyText={
                              liveFilter
                                ? `没有匹配「${liveFilter}」的表情`
                                : '该直播间没有专属表情'
                            }
                          />
                        </div>
                      </motion.div>
                    ) : null}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}
        </AnimatePresence>
      </div>
    </div>
  )
})
