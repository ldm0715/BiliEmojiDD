import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Virtuoso } from 'react-virtuoso'
import { Download, FolderOpen, Inbox, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { ConfigSnapshot, DownloadProgressEvent, DressDownloadMode } from '@shared/types'
import Badge from '@/components/smoothui/badge'
import Checkbox from '@/components/smoothui/checkbox'
import Dialog from '@/components/smoothui/dialog'
import { EASE_OUT } from '@/components/smoothui/lib/animation'
import Progress from '@/components/smoothui/progress'
import { ShredderRow, type QueueRowAnimState } from '@/components/ShredderRow'
import { BiliImage } from '@/components/ui/bili-image'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import { EmptyState } from '@/components/ui/surface'
import { VIRTUAL_LIST_COMPONENTS } from '@/components/ui/virtual-grid'
import {
  queueItemCover,
  queueItemKindLabel,
  queueItemTitle,
  type DownloadQueueActions,
  type QueueItem
} from '@/hooks/useDownloadQueue'
import { biliThumbUrl } from '@/lib/biliImage'
import { errorMessage } from '@/lib/format'
import { cn } from '@/lib/utils'

interface DownloadPageProps {
  snapshot: ConfigSnapshot | null
  queue: DownloadQueueActions
}

const DRESS_MODES: Array<{ value: DressDownloadMode; label: string }> = [
  { value: 'both', label: '图片 + 视频' },
  { value: 'image', label: '仅图片' },
  { value: 'video', label: '仅视频' }
]

type KindFilter = 'all' | QueueItem['kind']

type QueueRemoveConfirm =
  | { mode: 'one'; key: string; title: string }
  | { mode: 'selected'; keys: string[]; titles: string[] }
  | { mode: 'clear'; count: number }

const KIND_FILTERS: Array<{ value: KindFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'pkg', label: '表情包' },
  { value: 'coll', label: '收藏集' },
  { value: 'live', label: '直播间' }
]

const META_CONCURRENCY = 2
const failedMetaKeys = new Set<string>()

function CollapsibleHintPart({
  visible,
  children
}: {
  visible: boolean
  children: React.ReactNode
}) {
  return (
    <span
      aria-hidden={!visible}
      className={cn(
        'inline-grid overflow-hidden align-bottom transition-[grid-template-columns,opacity] duration-260 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
        visible ? 'grid-cols-[1fr] opacity-100' : 'grid-cols-[0fr] opacity-0'
      )}
    >
      <span className="min-w-0 overflow-hidden whitespace-nowrap">{children}</span>
    </span>
  )
}

/**
 * 队列项副标题：收藏集在「图片 + 视频 / 仅图片 / 仅视频」之间切换时，
 * 图片数量、分隔点与视频数量原地平滑横向收起/展开，支持快速连点无缝反向过渡。
 */
function QueueItemHint({
  item,
  dressMode,
  isLoading,
  isFailed
}: {
  item: QueueItem
  dressMode: DressDownloadMode
  isLoading: boolean
  isFailed: boolean
}) {
  if (item.imageCount === undefined && item.videoCount === undefined) {
    return <span className="truncate">{isFailed ? '内容数量未知' : isLoading ? '读取中…' : '读取中…'}</span>
  }

  const imgCount = item.imageCount ?? 0
  const vidCount = item.videoCount ?? 0

  if (imgCount === 0 && vidCount === 0) {
    return <span className="truncate">暂无可下载文件</span>
  }

  if (item.kind !== 'coll') {
    const parts: string[] = []
    if (imgCount > 0) parts.push(`${imgCount} 张图片`)
    if (vidCount > 0) parts.push(`${vidCount} 个视频`)
    return <span className="truncate">{parts.join(' · ')}</span>
  }

  const showImg = imgCount > 0 && dressMode !== 'video'
  const showVid = vidCount > 0 && dressMode !== 'image'
  const showSep = showImg && showVid
  const showNoImg = imgCount === 0 && dressMode === 'image'
  const showNoVid = vidCount === 0 && dressMode === 'video'

  return (
    <span className="inline-flex min-w-0 items-center overflow-hidden whitespace-nowrap">
      {imgCount > 0 && <CollapsibleHintPart visible={showImg}>{imgCount} 张图片</CollapsibleHintPart>}
      {imgCount > 0 && vidCount > 0 && (
        <CollapsibleHintPart visible={showSep}>{' · '}</CollapsibleHintPart>
      )}
      {vidCount > 0 && <CollapsibleHintPart visible={showVid}>{vidCount} 个视频</CollapsibleHintPart>}
      {imgCount === 0 && (
        <CollapsibleHintPart visible={showNoImg}>当前模式无静态图片</CollapsibleHintPart>
      )}
      {vidCount === 0 && (
        <CollapsibleHintPart visible={showNoVid}>当前模式无动态视频</CollapsibleHintPart>
      )}
    </span>
  )
}

interface QueueItemRowProps {
  item: QueueItem
  isFirst: boolean
  isLast: boolean
  checked: boolean
  downloading: boolean
  animState: QueueRowAnimState
  shredDelay: number
  isLoadingMeta: boolean
  isFailedMeta: boolean
  dressMode: DressDownloadMode
  onToggleOne: (key: string, checked: boolean) => void
  onUpdateGif: (key: string, gif: boolean) => void
  onRemoveOne: (key: string) => void
}

const QueueItemRow = memo(function QueueItemRow({
  item,
  isFirst,
  isLast,
  checked,
  downloading,
  animState,
  shredDelay,
  isLoadingMeta,
  isFailedMeta,
  dressMode,
  onToggleOne,
  onUpdateGif,
  onRemoveOne
}: QueueItemRowProps) {
  const cover = queueItemCover(item)
  const title = queueItemTitle(item)
  const pkgHasGif = item.kind === 'pkg' && item.pkg.hasGif
  const pkgGifEnabled = item.kind === 'pkg' ? (item.gif ?? item.pkg.hasGif) : false
  const isBusy = downloading || animState !== 'idle'

  return (
    <div className="mx-auto max-w-[1040px]">
      <div
        className={cn(
          'overflow-hidden border-x border-border/75 bg-card',
          isFirst ? 'rounded-t-2xl border-t' : 'border-t border-t-border/55',
          isLast && 'rounded-b-2xl border-b'
        )}
      >
        <ShredderRow animState={animState} shredDelay={shredDelay}>
          <div
            onClick={() => {
              if (!isBusy) onToggleOne(item.key, !checked)
            }}
            className={cn(
              'flex items-center gap-3 px-4 py-2.5 transition-colors duration-150',
              isBusy ? 'pointer-events-none opacity-80' : 'cursor-pointer',
              checked ? 'bg-primary/[0.06]' : 'hover:bg-muted/40'
            )}
          >
            <div onClick={(e) => e.stopPropagation()} className="flex shrink-0 items-center">
              <Checkbox
                checked={checked}
                disabled={isBusy}
                onCheckedChange={(v) => onToggleOne(item.key, v)}
                aria-label={`选择 ${title}`}
              />
            </div>

            <div className="sticker-stage flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/65">
              {cover ? (
                <BiliImage
                  src={biliThumbUrl(cover, 128)}
                  fallbackSrc={cover}
                  alt={title}
                  iconSize="xs"
                  className="size-full object-cover"
                />
              ) : (
                <span className="text-[9px] text-muted-foreground">无封面</span>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                <Badge variant="secondary" size="sm">
                  {queueItemKindLabel(item)}
                </Badge>
                <span className="truncate text-[13px] font-medium text-foreground">{title}</span>
              </div>
              <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                {isLoadingMeta && item.imageCount === undefined && (
                  <Loader2 className="size-3 shrink-0 animate-spin" />
                )}
                <QueueItemHint
                  item={item}
                  dressMode={dressMode}
                  isLoading={isLoadingMeta}
                  isFailed={isFailedMeta}
                />
              </p>
            </div>

            {pkgHasGif && (
              <label
                onClick={(e) => e.stopPropagation()}
                className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border/70 bg-muted/40 px-2 py-1 text-[11px] text-foreground transition-colors hover:bg-muted"
              >
                <Checkbox
                  checked={pkgGifEnabled}
                  disabled={isBusy}
                  onCheckedChange={(v) => onUpdateGif(item.key, v)}
                />
                <span>GIF</span>
              </label>
            )}

            <button
              type="button"
              disabled={isBusy}
              onClick={(e) => {
                e.stopPropagation()
                onRemoveOne(item.key)
              }}
              title="移出队列"
              className="flex size-7.5 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        </ShredderRow>
      </div>
    </div>
  )
})

/**
 * 桌面级下载队列页：顶部固定筛选栏 + 中间独立滚动清单 + 底部固定执行控制条。
 * 每个含动图的表情包项均支持在队列内直接切换是否下载 GIF。
 */
export const DownloadPage = memo(function DownloadPage({ snapshot, queue }: DownloadPageProps) {
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [kindFilter, setKindFilter] = useState<KindFilter>('all')
  const [dressMode, setDressMode] = useState<DressDownloadMode>('both')
  const [downloading, setDownloading] = useState(false)
  const [progress, setProgress] = useState<DownloadProgressEvent | null>(null)
  const [loadingMetaKeys, setLoadingMetaKeys] = useState<Set<string>>(new Set())
  const [removingKeys, setRemovingKeys] = useState<Set<string>>(new Set())
  const [shreddingKeys, setShreddingKeys] = useState<Set<string>>(new Set())
  const [confirmState, setConfirmState] = useState<QueueRemoveConfirm | null>(null)
  const [, setFailedVersion] = useState(0)
  const inflightMetaRef = useRef<Set<string>>(new Set())
  const pendingTimersRef = useRef<Set<number>>(new Set())

  useEffect(() => {
    const timers = pendingTimersRef.current
    return () => {
      for (const timer of timers) {
        window.clearTimeout(timer)
      }
      timers.clear()
    }
  }, [])

  const downloadDir = snapshot?.config.downloadDir

  // 自动后台补全队列中尚未拿到图片/视频数量的表情包与收藏集
  useEffect(() => {
    const pending = queue.items.filter(
      (item) =>
        item.imageCount === undefined &&
        !failedMetaKeys.has(item.key) &&
        !inflightMetaRef.current.has(item.key)
    )
    if (pending.length === 0) return

    let cancelled = false
    let cursor = 0

    const runWorker = async (): Promise<void> => {
      while (!cancelled) {
        const idx = cursor
        cursor += 1
        if (idx >= pending.length) return

        const item = pending[idx]
        if (inflightMetaRef.current.has(item.key)) continue
        inflightMetaRef.current.add(item.key)
        setLoadingMetaKeys((prev) => new Set(prev).add(item.key))

        try {
          if (item.kind === 'pkg') {
            const full = await window.api.getCertainEmoji(item.pkg.id)
            const imageCount = full.emote.filter((em) => {
              const u = em.gifUrl || em.url || ''
              return u.startsWith('http')
            }).length
            queue.updateItemMeta(item.key, { imageCount, videoCount: 0 })
          } else if (item.kind === 'coll') {
            if (!item.summary.dlcActId || !item.summary.dlcLotteryId) {
              throw new Error('缺少收藏集 ID')
            }
            const coll = await window.api.getDressDetail(
              item.summary.dlcActId,
              item.summary.dlcLotteryId
            )
            const imageCount = coll.itemList.filter((it) => Boolean(it.cardImgDownload)).length
            const videoCount = coll.itemList.filter((it) => it.videoList.length > 0).length
            queue.updateItemMeta(item.key, { imageCount, videoCount })
          }
        } catch {
          failedMetaKeys.add(item.key)
          if (!cancelled) {
            setFailedVersion((v) => v + 1)
          }
        } finally {
          inflightMetaRef.current.delete(item.key)
          if (!cancelled) {
            setLoadingMetaKeys((prev) => {
              if (!prev.has(item.key)) return prev
              const next = new Set(prev)
              next.delete(item.key)
              return next
            })
          }
        }
      }
    }

    const workers = Math.min(META_CONCURRENCY, pending.length)
    void Promise.all(Array.from({ length: workers }, () => runWorker()))

    return () => {
      cancelled = true
    }
  }, [queue.items, queue.updateItemMeta])

  useEffect(() => {
    const valid = new Set(queue.items.map((it) => it.key))
    setSelectedKeys((prev) => {
      const next = new Set([...prev].filter((k) => valid.has(k)))
      return next.size === prev.size ? prev : next
    })
  }, [queue.items])

  useEffect(() => {
    if (!downloading) return
    return window.api.onDownloadProgress((ev) => setProgress(ev))
  }, [downloading])

  const kindCounts = useMemo(() => {
    const counts: Record<KindFilter, number> = {
      all: queue.items.length,
      pkg: 0,
      coll: 0,
      live: 0
    }
    for (const item of queue.items) {
      counts[item.kind] += 1
    }
    return counts
  }, [queue.items])

  const visibleItems = useMemo(() => {
    const byKind =
      kindFilter === 'all' ? queue.items : queue.items.filter((item) => item.kind === kindFilter)
    if (dressMode === 'video') {
      // 仅视频模式下只保留可能含视频的收藏集（表情包与直播间均为纯图片）
      return byKind.filter(
        (item) => item.kind === 'coll' && (item.videoCount === undefined || item.videoCount > 0)
      )
    }
    return byKind
  }, [queue.items, kindFilter, dressMode])

  const selectedVisibleCount = useMemo(
    () => visibleItems.filter((item) => selectedKeys.has(item.key)).length,
    [visibleItems, selectedKeys]
  )

  const allSelected =
    visibleItems.length > 0 && visibleItems.every((item) => selectedKeys.has(item.key))

  const handleToggleAll = (): void => {
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      for (const item of visibleItems) {
        if (allSelected) next.delete(item.key)
        else next.add(item.key)
      }
      return next
    })
  }

  const handleToggleOne = useCallback((key: string, checked: boolean): void => {
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      if (checked) next.add(key)
      else next.delete(key)
      return next
    })
  }, [])

  const scheduleAnimatedRemove = useCallback(
    (keys: string[]): void => {
      if (keys.length === 0) return
      setRemovingKeys((prev) => new Set([...prev, ...keys]))
      setSelectedKeys((prev) => {
        let changed = false
        const next = new Set(prev)
        for (const k of keys) {
          if (next.delete(k)) changed = true
        }
        return changed ? next : prev
      })
      const timer = window.setTimeout(() => {
        pendingTimersRef.current.delete(timer)
        queue.removeByKeys(keys)
        setRemovingKeys((prev) => {
          const next = new Set(prev)
          for (const k of keys) next.delete(k)
          return next
        })
      }, 190)
      pendingTimersRef.current.add(timer)
    },
    [queue.removeByKeys]
  )

  const handleRemoveOne = useCallback(
    (key: string): void => {
      const target = queue.items.find((it) => it.key === key)
      if (!target) return
      setConfirmState({ mode: 'one', key, title: queueItemTitle(target) })
    },
    [queue.items]
  )

  const handleRemoveSelected = (): void => {
    const targets = visibleItems.filter(
      (item) => selectedKeys.has(item.key) && !removingKeys.has(item.key)
    )
    if (targets.length === 0) return
    setConfirmState({
      mode: 'selected',
      keys: targets.map((item) => item.key),
      titles: targets.map((item) => queueItemTitle(item))
    })
  }

  const handleRequestClear = (): void => {
    if (queue.items.length === 0) return
    setConfirmState({ mode: 'clear', count: queue.items.length })
  }

  const handleConfirmRemove = (): void => {
    if (!confirmState) return
    const action = confirmState
    setConfirmState(null)
    if (action.mode === 'one') {
      scheduleAnimatedRemove([action.key])
    } else if (action.mode === 'selected') {
      scheduleAnimatedRemove(action.keys)
    } else {
      queue.clear()
      setSelectedKeys(new Set())
      setKindFilter('all')
    }
  }

  const handleStartBatch = async (): Promise<void> => {
    const targetItems =
      selectedVisibleCount > 0
        ? visibleItems.filter((it) => selectedKeys.has(it.key))
        : visibleItems

    if (targetItems.length === 0) return

    const packageIds: number[] = []
    const packageGifMap: Record<number, boolean> = {}
    const collections = []
    const livePacks = []
    for (const item of targetItems) {
      if (item.kind === 'pkg') {
        packageIds.push(item.pkg.id)
        if (item.gif !== undefined) {
          packageGifMap[item.pkg.id] = item.gif
        }
      } else if (item.kind === 'coll') collections.push(item.summary)
      else livePacks.push(item.pack)
    }

    setDownloading(true)
    setProgress({ done: 0, total: targetItems.length, result: null, phase: 'prepare' })
    try {
      const report = await window.api.downloadMixedBatch({
        packageIds,
        packageGifMap: Object.keys(packageGifMap).length > 0 ? packageGifMap : undefined,
        collections,
        livePacks,
        dressMode
      })

      const succeededKeys = Object.entries(report.outcomes)
        .filter(([, outcome]) => outcome.allOk)
        .map(([key]) => key)
      if (succeededKeys.length > 0) {
        // 先播放纯 GPU 完成扫光与右滑淡出动效，再从队列中移除对应项
        setShreddingKeys((prev) => new Set([...prev, ...succeededKeys]))
        const maxStaggerMs = Math.min(Math.max(0, succeededKeys.length - 1) * 20, 120)
        const timer = window.setTimeout(() => {
          pendingTimersRef.current.delete(timer)
          queue.removeByKeys(succeededKeys)
          setShreddingKeys((prev) => {
            const next = new Set(prev)
            for (const k of succeededKeys) next.delete(k)
            return next
          })
        }, 380 + maxStaggerMs)
        pendingTimersRef.current.add(timer)
      }

      if (report.failed === 0) {
        toast.success(
          `批量下载完成：成功 ${report.ok}，跳过 ${report.skipped}（耗时 ${(report.elapsedMs / 1000).toFixed(1)}s）`
        )
      } else {
        toast.warning(
          `下载结束：成功 ${report.ok}，跳过 ${report.skipped}，失败 ${report.failed}（失败项已保留在队列中）`,
          { duration: 7000 }
        )
      }
    } catch (err) {
      toast.error(errorMessage(err, '批量下载失败'))
    } finally {
      setDownloading(false)
    }
  }

  const hasAnyCollections = queue.items.some((it) => it.kind === 'coll')
  const progressPct =
    progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : null
  const downloadCount = selectedVisibleCount > 0 ? selectedVisibleCount : visibleItems.length
  const listViewKey =
    queue.items.length === 0
      ? 'empty-all'
      : visibleItems.length === 0
        ? `empty-${kindFilter}-${dressMode === 'video' ? 'v' : 'a'}`
        : `list-${kindFilter}`

  const shredDelayMap = useMemo(() => {
    const map = new Map<string, number>()
    if (shreddingKeys.size === 0) return map
    let order = 0
    for (const item of visibleItems) {
      if (shreddingKeys.has(item.key)) {
        map.set(item.key, Math.min(order * 0.024, 0.16))
        order += 1
      }
    }
    return map
  }, [visibleItems, shreddingKeys])

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      {/* 顶部固定筛选栏 */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-border/60 bg-surface px-4 py-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <Segmented
            ariaLabel="队列类型筛选"
            size="xs"
            options={KIND_FILTERS.map((opt) => ({
              value: opt.value,
              label: opt.label,
              count: kindCounts[opt.value]
            }))}
            value={kindFilter}
            onValueChange={setKindFilter}
            disabled={downloading}
          />

          {hasAnyCollections && (
            <Segmented
              ariaLabel="收藏集下载模式"
              size="xs"
              options={DRESS_MODES}
              value={dressMode}
              onValueChange={setDressMode}
              disabled={downloading}
            />
          )}
        </div>

        {downloadDir && (
          <Button
            size="xs"
            variant="secondary"
            onClick={() =>
              void window.api
                .openPath(downloadDir)
                .catch((err) => toast.error(errorMessage(err, '打开下载目录失败')))
            }
          >
            <FolderOpen className="size-3.5" />
            打开下载目录
          </Button>
        )}
      </div>

      {/* 中央虚拟滚动任务列表：仅挂载视口内行，避免长队列勾选/筛选/滚动掉帧 */}
      <div className="min-h-0 flex-1 overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          {queue.items.length === 0 ? (
            <motion.div
              key={listViewKey}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
              className="flex h-full items-center justify-center p-4"
            >
              <EmptyState
                icon={<Inbox className="size-6" />}
                title="下载队列为空"
                description="在「表情包」或「收藏集」中勾选项目，通过底部悬浮操作岛批量加入队列。"
                className="max-w-md"
              />
            </motion.div>
          ) : visibleItems.length === 0 ? (
            <motion.div
              key={listViewKey}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
              className="flex h-full items-center justify-center p-4"
            >
              <EmptyState
                icon={<Inbox className="size-6" />}
                title="当前分类下没有待下载项"
                description="切换上方分类，或查看全部队列。"
                action={
                  <Button size="sm" variant="secondary" onClick={() => setKindFilter('all')}>
                    查看全部 ({queue.items.length})
                  </Button>
                }
                className="max-w-md"
              />
            </motion.div>
          ) : (
            <motion.div
              key={listViewKey}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
              className="h-full will-change-[transform,opacity]"
            >
              <Virtuoso
                data={visibleItems}
                computeItemKey={(_idx, item) => item.key}
                increaseViewportBy={240}
                className="h-full"
                components={VIRTUAL_LIST_COMPONENTS}
                itemContent={(idx, item) => {
                  const animState: QueueRowAnimState = shreddingKeys.has(item.key)
                    ? 'shredding'
                    : removingKeys.has(item.key)
                      ? 'removing'
                      : 'idle'
                  return (
                    <div className="px-4">
                      <QueueItemRow
                        item={item}
                        isFirst={idx === 0}
                        isLast={idx === visibleItems.length - 1}
                        checked={selectedKeys.has(item.key)}
                        downloading={downloading}
                        animState={animState}
                        shredDelay={shredDelayMap.get(item.key) ?? 0}
                        isLoadingMeta={loadingMetaKeys.has(item.key)}
                        isFailedMeta={failedMetaKeys.has(item.key)}
                        dressMode={dressMode}
                        onToggleOne={handleToggleOne}
                        onUpdateGif={queue.updatePackageGif}
                        onRemoveOne={handleRemoveOne}
                      />
                    </div>
                  )
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 底部固定执行控制栏：无论列表多长，操作永远触手可及 */}
      <div className="shrink-0 border-t border-border/70 bg-card px-4 py-2.5">
        <AnimatePresence initial={false}>
          {downloading && (
            <motion.div
              key="download-progress"
              initial={{ opacity: 0, height: 0, marginBottom: 0 }}
              animate={{ opacity: 1, height: 'auto', marginBottom: 10 }}
              exit={{ opacity: 0, height: 0, marginBottom: 0 }}
              transition={{ duration: 0.18, ease: EASE_OUT }}
              className="overflow-hidden"
            >
              <Progress
                value={progress?.phase === 'prepare' ? null : progressPct}
                label={
                  progress?.phase === 'prepare'
                    ? `正在获取详情并构建任务 (${progress.done} / ${progress.total})…`
                    : `正在并发下载 (${progress?.done ?? 0} / ${progress?.total ?? 0})`
                }
                showValue={progress?.phase !== 'prepare'}
                size="sm"
              />
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={visibleItems.length === 0 || downloading}
              onClick={handleToggleAll}
            >
              {allSelected ? '取消全选' : '全选当前'}
            </Button>

            {selectedVisibleCount > 0 && (
              <Button
                size="sm"
                variant="secondary"
                disabled={downloading}
                onClick={handleRemoveSelected}
              >
                <Trash2 className="size-3.5" />
                移除选中 ({selectedVisibleCount})
              </Button>
            )}

            <Button
              size="sm"
              variant="ghost"
              disabled={queue.items.length === 0 || downloading}
              onClick={handleRequestClear}
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              清空队列
            </Button>
          </div>

          <Button
            size="sm"
            variant="primary"
            loading={downloading}
            disabled={visibleItems.length === 0}
            onClick={() => void handleStartBatch()}
          >
            <Download className="size-4" />
            {selectedVisibleCount > 0
              ? `下载选中 (${downloadCount})`
              : kindFilter === 'all'
                ? `开始全部下载 (${downloadCount})`
                : `下载当前分类 (${downloadCount})`}
          </Button>
        </div>
      </div>

      <Dialog
        open={confirmState !== null}
        onOpenChange={(next) => {
          if (!next) setConfirmState(null)
        }}
        title={
          confirmState?.mode === 'one'
            ? '移出下载队列？'
            : confirmState?.mode === 'selected'
              ? `移除选中的 ${confirmState.keys.length} 个任务？`
              : `清空全部 ${confirmState?.count ?? 0} 个队列任务？`
        }
        description={
          confirmState?.mode === 'one'
            ? `将「${confirmState.title}」从待下载队列中移除，不会删除本地已下载的文件。`
            : confirmState?.mode === 'selected'
              ? '仅从待下载队列中移除所选任务，不会删除本地已下载的文件。'
              : '将清空当前下载队列中的所有待下载任务，不会删除本地已下载的文件。'
        }
        className="sm:max-w-md"
        footer={
          <div className="flex w-full items-center justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => setConfirmState(null)}>
              取消
            </Button>
            <Button size="sm" variant="danger" onClick={handleConfirmRemove}>
              <Trash2 className="size-3.5" />
              {confirmState?.mode === 'clear' ? '确认清空' : '确认移除'}
            </Button>
          </div>
        }
      >
        {confirmState?.mode === 'selected' && confirmState.titles.length > 0 && (
          <div className="rounded-xl border border-border/70 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            <ul className="space-y-1">
              {confirmState.titles.slice(0, 3).map((title, idx) => (
                <li key={idx} className="truncate text-foreground/90">
                  · {title}
                </li>
              ))}
              {confirmState.titles.length > 3 && (
                <li className="text-[11px] text-muted-foreground">
                  …等共 {confirmState.titles.length} 项
                </li>
              )}
            </ul>
          </div>
        )}
      </Dialog>
    </div>
  )
})
