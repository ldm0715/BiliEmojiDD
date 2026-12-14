import { memo, useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import type { AppPage, ConfigSnapshot, DressCollectionSummary } from '@shared/types'
import {
  AlertCircle,
  ArrowRight,
  Clock,
  Dices,
  Download,
  Flame,
  FolderOpen,
  Hash,
  Radio,
  Search,
  Smile,
  Sparkles,
  UserCheck,
  UserRound
} from 'lucide-react'
import { toast } from 'sonner'
import appLogo from '@/assets/logo.svg'
import emojiShow1 from '@/assets/showcase/01.png'
import emojiShow2 from '@/assets/showcase/03.png'
import emojiShow3 from '@/assets/showcase/06.png'
import emojiShow4 from '@/assets/showcase/07.png'
import dressShow1 from '@/assets/showcase/02.jpg'
import dressShow2 from '@/assets/showcase/03.jpg'
import dressShow3 from '@/assets/showcase/06.jpg'
import { BiliImage } from '@/components/ui/bili-image'
import { Button } from '@/components/ui/button'
import { queueItemCover, queueItemTitle, type QueueItem } from '@/hooks/useDownloadQueue'
import type { DressTab, NavigationIntentPayload } from '@/types/navigation'
import { biliThumbUrl } from '@/lib/biliImage'
import { errorMessage } from '@/lib/format'
import { loadGachaStore, loadLastGachaPool, type GachaPoolStats } from '@/lib/gacha'
import { cn } from '@/lib/utils'

interface HomePageProps {
  active: boolean
  onNavigate: (page: AppPage) => void
  onIntent: (intent: NavigationIntentPayload) => void
  snapshot: ConfigSnapshot | null
  queueItems: QueueItem[]
}

interface RecentShortcut {
  key: string
  label: string
  kind: 'dress' | 'id' | 'live'
  query: string
}

const DEFAULT_SUGGESTIONS: RecentShortcut[] = [
  { key: 'def-dress-1', label: '初音未来', kind: 'dress', query: '初音未来' },
  { key: 'def-dress-2', label: '2233', kind: 'dress', query: '2233' },
  { key: 'def-id-1', label: '#1 经典表情', kind: 'id', query: '1' },
  { key: 'def-id-2', label: '#451 表情包', kind: 'id', query: '451' }
]

const EMOJI_SHOWCASE = [
  { src: emojiShow1, alt: '表情预览 1', rotate: '-6deg' },
  { src: emojiShow2, alt: '表情预览 2', rotate: '5deg' },
  { src: emojiShow3, alt: '表情预览 3', rotate: '-4deg' },
  { src: emojiShow4, alt: '表情预览 4', rotate: '6deg' }
] as const

const DRESS_SHOWCASE = [
  { src: dressShow1, alt: '收藏集预览 1', cls: '-rotate-8 translate-y-2 scale-95 opacity-90' },
  { src: dressShow2, alt: '收藏集预览 2', cls: 'z-10 -translate-y-1 scale-105 shadow-md' },
  { src: dressShow3, alt: '收藏集预览 3', cls: 'rotate-8 translate-y-2 scale-95 opacity-90' }
] as const

const EMOJI_QUICK_TABS: Array<{ tab: 'all' | 'id' | 'live'; label: string }> = [
  { tab: 'all', label: '全部表情' },
  { tab: 'id', label: '按 ID 查' },
  { tab: 'live', label: '直播间' }
]

const DRESS_QUICK_TABS: Array<{ tab: DressTab; label: string; icon: 'sparkles' | 'flame' | 'user' }> =
  [
    { tab: 'plaza', label: '广场', icon: 'sparkles' },
    { tab: 'hot', label: '热榜', icon: 'flame' },
    { tab: 'mine', label: '我的收藏集', icon: 'user' }
  ]

function handleCardKeyDown(e: KeyboardEvent<HTMLDivElement>, action: () => void): void {
  if (e.target !== e.currentTarget) return
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    action()
  }
}

/**
 * 桌面级工作台首页：
 * - 顶部微光 Hero + 万能直达输入栏 + 最近搜索芯片 + 账号异常轻量提醒
 * - 中上双视觉主卡（表情包库 / 收藏集与装扮），卡片内直接提供子页直达芯片
 * - 中下抽卡模拟通栏动态卡：有记录时展示上次卡池与本池战绩，首次使用展示今日热榜可抽卡池
 * - 底部单行紧凑状态条：默认下载目录 + 待下载队列，在 1064x694 最小窗口下完整一屏展示
 */
export const HomePage = memo(function HomePage({
  active,
  onNavigate,
  onIntent,
  snapshot,
  queueItems
}: HomePageProps) {
  const [quickQuery, setQuickQuery] = useState('')
  const [recentItems, setRecentItems] = useState<RecentShortcut[]>([])
  const [lastPool, setLastPool] = useState<DressCollectionSummary | null>(() => loadLastGachaPool())
  const [lastPoolStats, setLastPoolStats] = useState<GachaPoolStats | null>(() => {
    const pool = loadLastGachaPool()
    if (!pool) return null
    return loadGachaStore().pools[pool.key] ?? null
  })
  const [hotGachaPools, setHotGachaPools] = useState<DressCollectionSummary[]>([])

  const hasCookie = Boolean(snapshot?.config.cookie)
  const cookieInvalid = snapshot?.cookieState === 'invalid'
  const downloadDir = snapshot?.config.downloadDir

  const refreshLocalState = useCallback(() => {
    const pool = loadLastGachaPool()
    setLastPool(pool)
    if (pool) {
      const store = loadGachaStore()
      setLastPoolStats(store.pools[pool.key] ?? null)
    } else {
      setLastPoolStats(null)
    }
  }, [])

  // 每次切回工作台时刷新搜索历史与上次抽卡卡池战绩
  useEffect(() => {
    if (!active) return
    refreshLocalState()
    let cancelled = false
    void Promise.all([
      window.api.listSearchHistory('dress').catch(() => [] as string[]),
      window.api.listSearchHistory('emoji_id').catch(() => [] as string[]),
      window.api.listSearchHistory('live_room').catch(() => [] as string[])
    ]).then(([dressList, idList, liveList]) => {
      if (cancelled) return
      const merged: RecentShortcut[] = []
      for (const q of dressList.slice(0, 3)) {
        merged.push({ key: `dress:${q}`, label: q, kind: 'dress', query: q })
      }
      for (const q of idList.slice(0, 2)) {
        merged.push({ key: `id:${q}`, label: `#${q}`, kind: 'id', query: q })
      }
      for (const q of liveList.slice(0, 1)) {
        merged.push({ key: `live:${q}`, label: `直播间 ${q}`, kind: 'live', query: q })
      }
      setRecentItems(merged.slice(0, 5))
    })
    return () => {
      cancelled = true
    }
  }, [active, refreshLocalState])

  // 拉取今日热榜第 1 页（走本地磁盘缓存）作为首次抽卡的推荐卡池
  useEffect(() => {
    if (!active || hotGachaPools.length > 0) return
    let cancelled = false
    void window.api
      .getDressHotRank('daily', 1)
      .then((res) => {
        if (cancelled || !res?.items) return
        const valid = res.items
          .filter((item) => item.isCollection && item.dlcActId && item.dlcLotteryId)
          .slice(0, 4)
        setHotGachaPools(valid)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [active, hotGachaPools.length])

  const trimmed = quickQuery.trim()
  const isDigits = /^\d+$/.test(trimmed)

  const previewItems = queueItems.slice(0, 4)
  const extraCount = Math.max(0, queueItems.length - previewItems.length)

  const shortcuts = useMemo(
    () => (recentItems.length > 0 ? recentItems : DEFAULT_SUGGESTIONS),
    [recentItems]
  )

  const hiddenCount =
    (lastPoolStats?.byScarcity[40] ?? 0) + (lastPoolStats?.byScarcity[30] ?? 0)
  const rareCount = lastPoolStats?.byScarcity[20] ?? 0
  const totalPulls = lastPoolStats?.totalPulls ?? 0

  const handleQuickSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!trimmed) {
      onNavigate(hasCookie ? 'emoji' : 'dress')
      return
    }
    if (isDigits) {
      onIntent({ page: 'emoji', tab: 'id', query: trimmed })
    } else {
      onIntent({ page: 'dress', query: trimmed })
    }
    setQuickQuery('')
  }

  const handleShortcutClick = (item: RecentShortcut): void => {
    if (item.kind === 'dress') {
      onIntent({ page: 'dress', query: item.query })
    } else if (item.kind === 'id') {
      onIntent({ page: 'emoji', tab: 'id', query: item.query })
    } else {
      onIntent({ page: 'emoji', tab: 'live', query: item.query })
    }
  }

  return (
    <div className="page-container max-w-[1040px] gap-3 py-3.5 pb-5">
      {/* 顶部 Hero + 万能搜索框 */}
      <section className="relative overflow-hidden rounded-2xl border border-border/80 bg-card p-4 shadow-card">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(460px_200px_at_0%_0%,color-mix(in_oklab,var(--primary)_9%,transparent),transparent_70%),radial-gradient(420px_200px_at_100%_0%,color-mix(in_oklab,var(--brand-secondary)_11%,transparent),transparent_70%)]"
        />

        <div className="relative">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center">
                <img
                  src={appLogo}
                  alt="BiliEmojiDD"
                  draggable={false}
                  className="size-9 object-contain drop-shadow-[0_4px_10px_color-mix(in_oklab,var(--primary)_32%,transparent)]"
                />
              </div>
              <div className="min-w-0">
                <h1 className="text-[15px] font-bold tracking-tight text-foreground">
                  BiliEmojiDD 收藏工作台
                </h1>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  搜收藏集、查表情包 ID 或直播间房间号，也可以直接去热榜和模拟抽卡
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {cookieInvalid ? (
                <button
                  type="button"
                  onClick={() => onNavigate('setting')}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-destructive/35 bg-destructive/10 px-2.5 py-1 text-[11px] font-medium text-destructive transition-colors hover:bg-destructive/15"
                >
                  <AlertCircle className="size-3.5" />
                  登录已失效 · 去重登
                </button>
              ) : !hasCookie ? (
                <button
                  type="button"
                  onClick={() => onNavigate('setting')}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border/75 bg-background/75 px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                >
                  <UserRound className="size-3" />
                  登录 B 站解锁全量与已购
                </button>
              ) : null}

              <span className="hidden rounded-lg border border-border/75 bg-background/70 px-2.5 py-1 font-mono text-[10px] text-muted-foreground sm:inline">
                Ctrl+K 全局唤起
              </span>
            </div>
          </div>

          <form onSubmit={handleQuickSubmit} className="mt-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                placeholder="例如：初音未来 / 2233 / 1925 / 5236391…"
                className="h-9.5 w-full rounded-xl border border-border/85 bg-background/80 pr-3.5 pl-10 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 hover:border-foreground/20 focus:border-primary/50 focus:bg-background focus:ring-2 focus:ring-primary/15"
              />
            </div>

            {trimmed ? (
              isDigits ? (
                <>
                  <Button size="md" variant="primary" type="submit">
                    <Hash className="size-4" />
                    查表情包 #{trimmed}
                  </Button>
                  <Button
                    size="md"
                    variant="secondary"
                    onClick={() => {
                      onIntent({ page: 'emoji', tab: 'live', query: trimmed })
                      setQuickQuery('')
                    }}
                  >
                    <Radio className="size-4" />
                    查直播间
                  </Button>
                </>
              ) : (
                <>
                  <Button size="md" variant="primary" type="submit">
                    <Sparkles className="size-4" />
                    搜收藏集
                  </Button>
                  <Button
                    size="md"
                    variant="secondary"
                    onClick={() => {
                      onIntent({ page: 'emoji', tab: 'all', query: trimmed })
                      setQuickQuery('')
                    }}
                  >
                    <Smile className="size-4" />
                    过滤表情包
                  </Button>
                </>
              )
            ) : (
              <Button size="md" variant="primary" type="submit">
                {hasCookie ? '进入表情包库' : '逛逛收藏集'}
                <ArrowRight className="size-4" />
              </Button>
            )}
          </form>

          {/* 最近搜索 / 推荐直达芯片 */}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <Clock className="size-3" />
              {recentItems.length > 0 ? '最近搜索' : '快速试试'}
            </span>
            {shortcuts.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => handleShortcutClick(item)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border/75 bg-background/70 px-2.5 py-0.5 text-[11px] text-foreground/85 transition-colors hover:border-primary/40 hover:bg-primary/8 hover:text-primary"
              >
                {item.kind === 'dress' ? (
                  <Sparkles className="size-2.5 text-primary" />
                ) : item.kind === 'id' ? (
                  <Hash className="size-2.5 text-primary" />
                ) : (
                  <Radio className="size-2.5 text-primary" />
                )}
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 中上：双核心视觉入口卡片（表情包库 / 收藏集与装扮） */}
      <section className="grid gap-3 md:grid-cols-2">
        {/* 表情包库 */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('emoji')}
          onKeyDown={(e) => handleCardKeyDown(e, () => onNavigate('emoji'))}
          className="group relative flex min-h-[176px] cursor-pointer items-stretch justify-between gap-3.5 overflow-hidden rounded-2xl border border-border/80 bg-card p-4.5 text-left transition-all duration-180 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-card focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(260px_160px_at_100%_100%,color-mix(in_oklab,var(--primary)_12%,transparent),transparent_72%)] opacity-80 transition-opacity group-hover:opacity-100"
          />

          <div className="relative z-10 flex min-w-0 flex-1 flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/12 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                  <Smile className="size-3.5" />
                  表情包库
                </span>
                <ArrowRight className="size-3.5 text-muted-foreground/70 transition-all duration-150 group-hover:translate-x-0.5 group-hover:text-primary" />
              </div>
              <h2 className="mt-2.5 text-[15px] font-bold tracking-tight text-foreground">
                全量检索与动图一键复制
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                拉取全量表情包与直播间专属表情，免登录按 ID 直查，悬停预览 GIF 右键直接复制。
              </p>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {EMOJI_QUICK_TABS.map((item) => (
                <button
                  key={item.tab}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onIntent({ page: 'emoji', tab: item.tab })
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border/75 bg-background/80 px-2 py-1 text-[11px] font-medium text-foreground/85 transition-colors hover:border-primary/45 hover:bg-primary/10 hover:text-primary"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* 右侧 2x2 表情贴纸展示墙 */}
          <div className="relative z-10 hidden w-[124px] shrink-0 grid-cols-2 gap-1.5 self-center sm:grid">
            {EMOJI_SHOWCASE.map((item, idx) => (
              <div
                key={idx}
                style={{ transform: `rotate(${item.rotate})` }}
                className="sticker-stage flex aspect-square items-center justify-center rounded-xl border border-border/75 p-1.5 shadow-2xs transition-transform duration-200 group-hover:scale-105"
              >
                <img
                  src={item.src}
                  alt={item.alt}
                  draggable={false}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            ))}
          </div>
        </div>

        {/* 收藏集与装扮 */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onNavigate('dress')}
          onKeyDown={(e) => handleCardKeyDown(e, () => onNavigate('dress'))}
          className="group relative flex min-h-[176px] cursor-pointer items-stretch justify-between gap-3.5 overflow-hidden rounded-2xl border border-border/80 bg-card p-4.5 text-left transition-all duration-180 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-card focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(260px_160px_at_100%_100%,color-mix(in_oklab,var(--brand-secondary)_12%,transparent),transparent_72%)] opacity-80 transition-opacity group-hover:opacity-100"
          />

          <div className="relative z-10 flex min-w-0 flex-1 flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/12 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                  <Sparkles className="size-3.5" />
                  收藏集与装扮
                </span>
                <ArrowRight className="size-3.5 text-muted-foreground/70 transition-all duration-150 group-hover:translate-x-0.5 group-hover:text-primary" />
              </div>
              <h2 className="mt-2.5 text-[15px] font-bold tracking-tight text-foreground">
                广场热榜、动态剧场与已购收藏
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                直搜收藏集、逛日/周/月热榜或查看已购卡册，灯箱缩放看图、剧场播视频并按需下载。
              </p>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {DRESS_QUICK_TABS.map((item) => (
                <button
                  key={item.tab}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onIntent({ page: 'dress', tab: item.tab })
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border/75 bg-background/80 px-2 py-1 text-[11px] font-medium text-foreground/85 transition-colors hover:border-primary/45 hover:bg-primary/10 hover:text-primary"
                >
                  {item.icon === 'flame' ? (
                    <Flame className="size-3 text-primary" />
                  ) : item.icon === 'user' ? (
                    <UserCheck className="size-3 text-primary" />
                  ) : (
                    <Sparkles className="size-3 text-primary" />
                  )}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 右侧扇形叠放收藏集卡片 */}
          <div className="relative z-10 hidden w-[132px] shrink-0 items-center justify-center self-center sm:flex">
            <div className="flex items-center -space-x-6">
              {DRESS_SHOWCASE.map((item, idx) => (
                <div
                  key={idx}
                  className={cn(
                    'h-[102px] w-[60px] overflow-hidden rounded-xl border border-border/80 bg-muted shadow-xs transition-transform duration-220 group-hover:scale-105',
                    item.cls
                  )}
                >
                  <img
                    src={item.src}
                    alt={item.alt}
                    draggable={false}
                    className="size-full object-cover"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 中下：抽卡模拟通栏动态卡 */}
      <section className="group relative overflow-hidden rounded-2xl border border-border/80 bg-card p-4 transition-all duration-180 hover:border-primary/40 hover:shadow-card">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(360px_140px_at_0%_50%,color-mix(in_oklab,var(--primary)_10%,transparent),transparent_72%),radial-gradient(300px_140px_at_100%_50%,color-mix(in_oklab,var(--brand-secondary)_11%,transparent),transparent_72%)]"
        />

        {lastPool ? (
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3.5">
            <div className="flex min-w-0 flex-1 items-center gap-3.5">
              <div className="h-[62px] w-[46px] shrink-0 overflow-hidden rounded-xl border border-border/80 bg-muted shadow-xs">
                {lastPool.imageCover ? (
                  <BiliImage
                    src={biliThumbUrl(lastPool.imageCover, 180)}
                    fallbackSrc={lastPool.imageCover}
                    alt={lastPool.name}
                    iconSize="xs"
                    className="size-full object-cover"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center text-muted-foreground">
                    <Dices className="size-5" />
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/12 px-2 py-0.5 text-[11px] font-semibold text-primary">
                    <Dices className="size-3" />
                    抽卡模拟
                  </span>
                  <span className="text-[11px] text-muted-foreground">上次卡池</span>
                  {lastPool.salePriceYuan !== null && (
                    <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground/80 tabular-nums">
                      ¥{lastPool.salePriceYuan}/抽
                    </span>
                  )}
                </div>

                <div className="mt-1 truncate text-sm font-bold text-foreground">
                  {lastPool.name}
                </div>

                <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
                  {totalPulls > 0 ? (
                    <>
                      <span>本池已抽 {totalPulls} 次</span>
                      <span>隐藏 {hiddenCount}</span>
                      <span>稀有 {rareCount}</span>
                    </>
                  ) : (
                    <span>实体箔包撕拉与真实概率模拟，支持单抽 / 十连与图鉴记录</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {hotGachaPools.length > 0 && (
                <div className="hidden items-center gap-1.5 lg:flex">
                  <span className="text-[11px] text-muted-foreground">热榜卡池</span>
                  {hotGachaPools.slice(0, 3).map((pool) => (
                    <button
                      key={pool.key}
                      type="button"
                      title={`切换至「${pool.name}」抽卡`}
                      onClick={() => onIntent({ page: 'gacha', summary: pool })}
                      className="h-10 w-8 cursor-pointer overflow-hidden rounded-lg border border-border/80 bg-muted transition-transform duration-150 hover:-translate-y-0.5 hover:border-primary/50"
                    >
                      {pool.imageCover ? (
                        <BiliImage
                          src={biliThumbUrl(pool.imageCover, 128)}
                          fallbackSrc={pool.imageCover}
                          alt={pool.name}
                          iconSize="xs"
                          className="size-full object-cover"
                        />
                      ) : (
                        <Dices className="m-auto size-3.5 text-muted-foreground" />
                      )}
                    </button>
                  ))}
                </div>
              )}

              <Button size="sm" variant="primary" onClick={() => onNavigate('gacha')}>
                继续撕包
                <ArrowRight className="size-3.5" />
              </Button>
            </div>
          </div>
        ) : (
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/12 px-2 py-0.5 text-[11px] font-semibold text-primary">
                  <Dices className="size-3" />
                  抽卡模拟
                </span>
                <span className="text-[11px] text-muted-foreground">
                  实体箔包撕拉 · 官方公示概率
                </span>
              </div>
              <h2 className="mt-1.5 text-sm font-bold tracking-tight text-foreground">
                选一个收藏集卡池，免费体验单抽与十连拆包
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                支持自定义搜索任意收藏集，自动记录本池出货与图鉴进度。
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {hotGachaPools.length > 0 && (
                <div className="hidden items-center gap-1.5 sm:flex">
                  {hotGachaPools.slice(0, 3).map((pool) => (
                    <button
                      key={pool.key}
                      type="button"
                      title={`直接抽「${pool.name}」`}
                      onClick={() => onIntent({ page: 'gacha', summary: pool })}
                      className="group/pool flex cursor-pointer items-center gap-1.5 rounded-xl border border-border/75 bg-background/80 p-1 pr-2 text-left transition-colors hover:border-primary/45 hover:bg-primary/8"
                    >
                      <span className="h-9 w-7 shrink-0 overflow-hidden rounded-lg bg-muted">
                        {pool.imageCover ? (
                          <BiliImage
                            src={biliThumbUrl(pool.imageCover, 128)}
                            fallbackSrc={pool.imageCover}
                            alt={pool.name}
                            iconSize="xs"
                            className="size-full object-cover"
                          />
                        ) : (
                          <Dices className="m-auto size-3.5 text-muted-foreground" />
                        )}
                      </span>
                      <span className="hidden max-w-[74px] truncate text-[11px] font-medium text-foreground/90 group-hover/pool:text-primary md:inline">
                        {pool.name}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <Button size="sm" variant="primary" onClick={() => onNavigate('gacha')}>
                开始抽卡
                <ArrowRight className="size-3.5" />
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* 底部：单行紧凑状态条（默认下载目录 + 待下载队列） */}
      <section className="grid gap-3 md:grid-cols-[1.15fr_1fr]">
        {/* 默认下载目录 */}
        <div className="flex items-center gap-3 rounded-2xl border border-border/75 bg-card px-3.5 py-3">
          <span className="flex size-8.5 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
            <FolderOpen className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-muted-foreground">默认下载目录</span>
              <span className="text-[10px] text-muted-foreground/80 tabular-nums">
                {snapshot?.config.maxWorkers ?? 8} 线程 · 缓存 {snapshot?.config.cacheLimitMb ?? 512}{' '}
                MB
              </span>
            </div>
            <div
              title={downloadDir ?? ''}
              className="mt-0.5 truncate font-mono text-xs font-medium text-foreground"
            >
              {downloadDir ?? '读取中…'}
            </div>
          </div>
          {downloadDir && (
            <Button
              size="xs"
              variant="secondary"
              onClick={() =>
                void window.api
                  .openPath(downloadDir)
                  .catch((err) => toast.error(errorMessage(err, '打开目录失败')))
              }
            >
              打开
            </Button>
          )}
        </div>

        {/* 待下载队列 */}
        <button
          type="button"
          onClick={() => onNavigate('download')}
          className={cn(
            'flex cursor-pointer items-center gap-3 rounded-2xl border px-3.5 py-3 text-left transition-colors',
            queueItems.length > 0
              ? 'border-primary/30 bg-primary/[0.04] hover:border-primary/45'
              : 'border-border/75 bg-card hover:border-primary/35'
          )}
        >
          {queueItems.length > 0 ? (
            <div className="flex shrink-0 items-center -space-x-2">
              {previewItems.map((item) => {
                const cover = queueItemCover(item)
                return (
                  <div
                    key={item.key}
                    title={queueItemTitle(item)}
                    className="sticker-stage flex size-8 items-center justify-center overflow-hidden rounded-lg border-2 border-card shadow-2xs"
                  >
                    {cover ? (
                      <BiliImage
                        src={biliThumbUrl(cover, 128)}
                        fallbackSrc={cover}
                        alt={queueItemTitle(item)}
                        iconSize="xs"
                        className="size-full object-cover"
                      />
                    ) : (
                      <Download className="size-3.5 text-muted-foreground" />
                    )}
                  </div>
                )
              })}
              {extraCount > 0 && (
                <div className="flex size-8 items-center justify-center rounded-lg border-2 border-card bg-muted text-[10px] font-semibold text-muted-foreground tabular-nums">
                  +{extraCount}
                </div>
              )}
            </div>
          ) : (
            <span className="flex size-8.5 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
              <Download className="size-4" />
            </span>
          )}

          <div className="min-w-0 flex-1">
            <div className="text-[11px] text-muted-foreground">待下载队列</div>
            <div className="mt-0.5 truncate text-xs font-semibold text-foreground tabular-nums">
              {queueItems.length > 0 ? `${queueItems.length} 项就绪，前往批量下载` : '当前队列为空'}
            </div>
          </div>

          <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </section>
    </div>
  )
})
