import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { Download, FolderOpen, Inbox, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { ConfigSnapshot, DownloadProgressEvent, DressDownloadMode } from '@shared/types'
import Badge from '@/components/smoothui/badge'
import Checkbox from '@/components/smoothui/checkbox'
import Progress from '@/components/smoothui/progress'
import { ShredderRow } from '@/components/ShredderRow'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import { EmptyState } from '@/components/ui/surface'
import {
  queueItemCover,
  queueItemKindLabel,
  queueItemTitle,
  type DownloadQueueActions,
  type QueueItem
} from '@/hooks/useDownloadQueue'
import { biliThumbUrl, fallbackToOriginalImage } from '@/lib/biliImage'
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

const KIND_FILTERS: Array<{ value: KindFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'pkg', label: '表情包' },
  { value: 'coll', label: '收藏集' },
  { value: 'live', label: '直播间' }
]

const META_CONCURRENCY = 2
const failedMetaKeys = new Set<string>()

function itemContentHint(
  item: QueueItem,
  dressMode: DressDownloadMode,
  isLoading: boolean,
  isFailed: boolean
): string {
  if (item.imageCount !== undefined || item.videoCount !== undefined) {
    const imgCount = item.imageCount ?? 0
    const vidCount = item.videoCount ?? 0

    if (item.kind === 'coll') {
      if (dressMode === 'image') {
        return imgCount > 0 ? `${imgCount} 张静态图片` : '当前模式无静态图片'
      }
      if (dressMode === 'video') {
        return vidCount > 0 ? `${vidCount} 个动态视频` : '当前模式无动态视频'
      }
    }

    const parts: string[] = []
    if (imgCount > 0) parts.push(`${imgCount} 张图片`)
    if (vidCount > 0) parts.push(`${vidCount} 个视频`)
    return parts.length > 0 ? parts.join(' · ') : '暂无可下载文件'
  }
  if (isFailed) return '内容数量未知'
  if (isLoading) return '读取中…'
  return '读取中…'
}

/**
 * 桌面级下载队列页：顶部固定筛选栏 + 中间独立滚动清单 + 底部固定执行控制条。
 * 每个含动图的表情包项均支持在队列内直接切换是否下载 GIF。
 */
export function DownloadPage({ snapshot, queue }: DownloadPageProps) {
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [kindFilter, setKindFilter] = useState<KindFilter>('all')
  const [dressMode, setDressMode] = useState<DressDownloadMode>('both')
  const [downloading, setDownloading] = useState(false)
  const [progress, setProgress] = useState<DownloadProgressEvent | null>(null)
  const [loadingMetaKeys, setLoadingMetaKeys] = useState<Set<string>>(new Set())
  const [shreddingKeys, setShreddingKeys] = useState<Set<string>>(new Set())
  const [, setFailedVersion] = useState(0)
  const inflightMetaRef = useRef<Set<string>>(new Set())
  const shredTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (shredTimerRef.current !== null) {
        window.clearTimeout(shredTimerRef.current)
      }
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

  const handleToggleOne = (key: string, checked: boolean): void => {
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      if (checked) next.add(key)
      else next.delete(key)
      return next
    })
  }

  const handleRemoveSelected = (): void => {
    const keysToRemove = visibleItems
      .filter((item) => selectedKeys.has(item.key))
      .map((item) => item.key)
    if (keysToRemove.length === 0) return
    queue.removeByKeys(keysToRemove)
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      for (const k of keysToRemove) next.delete(k)
      return next
    })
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
        // 先播放碎纸清除动效，再从队列中移除对应项
        setShreddingKeys((prev) => new Set([...prev, ...succeededKeys]))
        shredTimerRef.current = window.setTimeout(() => {
          queue.removeByKeys(succeededKeys)
          setShreddingKeys((prev) => {
            const next = new Set(prev)
            for (const k of succeededKeys) next.delete(k)
            return next
          })
          shredTimerRef.current = null
        }, 680)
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

      {/* 中央独立滚动任务列表 */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {queue.items.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <EmptyState
              icon={<Inbox className="size-6" />}
              title="下载队列为空"
              description="在「表情包」或「收藏集」中勾选项目，通过底部悬浮操作岛批量加入队列。"
              className="max-w-md"
            />
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="flex h-full items-center justify-center">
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
          </div>
        ) : (
          <div className="mx-auto max-w-[1040px] rounded-2xl border border-border/75 bg-card">
            <div className="divide-y divide-border/55">
              <AnimatePresence initial={false}>
                {visibleItems.map((item) => {
                  const checked = selectedKeys.has(item.key)
                  const isShredding = shreddingKeys.has(item.key)
                  const cover = queueItemCover(item)
                  const title = queueItemTitle(item)
                  const pkgHasGif = item.kind === 'pkg' && item.pkg.hasGif
                  const pkgGifEnabled = item.kind === 'pkg' ? (item.gif ?? item.pkg.hasGif) : false

                  return (
                    <ShredderRow key={item.key} shredding={isShredding}>
                      <div
                        onClick={() => {
                          if (!downloading && !isShredding) handleToggleOne(item.key, !checked)
                        }}
                        className={cn(
                          'flex items-center gap-3 px-4 py-2.5 transition-colors duration-150',
                          downloading || isShredding
                            ? 'pointer-events-none opacity-80'
                            : 'cursor-pointer',
                          checked ? 'bg-primary/[0.06]' : 'hover:bg-muted/40'
                        )}
                      >
                        <div onClick={(e) => e.stopPropagation()} className="flex shrink-0 items-center">
                          <Checkbox
                            checked={checked}
                            disabled={downloading || isShredding}
                            onCheckedChange={(v) => handleToggleOne(item.key, v)}
                            aria-label={`选择 ${title}`}
                          />
                        </div>

                        <div className="sticker-stage flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/65">
                          {cover ? (
                            <img
                              src={biliThumbUrl(cover, 128)}
                              alt={title}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={(e) => fallbackToOriginalImage(e, cover)}
                              className="size-full object-cover"
                              draggable={false}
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
                            <span className="truncate text-[13px] font-medium text-foreground">
                              {title}
                            </span>
                          </div>
                          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-muted-foreground">
                            {loadingMetaKeys.has(item.key) && item.imageCount === undefined && (
                              <Loader2 className="size-3 shrink-0 animate-spin" />
                            )}
                            <span className="truncate">
                              {itemContentHint(
                                item,
                                dressMode,
                                loadingMetaKeys.has(item.key),
                                failedMetaKeys.has(item.key)
                              )}
                            </span>
                          </p>
                        </div>

                        {pkgHasGif && (
                          <label
                            onClick={(e) => e.stopPropagation()}
                            className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border/70 bg-muted/40 px-2 py-1 text-[11px] text-foreground transition-colors hover:bg-muted"
                          >
                            <Checkbox
                              checked={pkgGifEnabled}
                              disabled={downloading || isShredding}
                              onCheckedChange={(v) => queue.updatePackageGif(item.key, v)}
                            />
                            <span>GIF</span>
                          </label>
                        )}

                        <button
                          type="button"
                          disabled={downloading || isShredding}
                          onClick={(e) => {
                            e.stopPropagation()
                            queue.removeByKeys([item.key])
                          }}
                          title="移出队列"
                          className="flex size-7.5 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </ShredderRow>
                  )
                })}
              </AnimatePresence>
            </div>
          </div>
        )}
      </div>

      {/* 底部固定执行控制栏：无论列表多长，操作永远触手可及 */}
      <div className="shrink-0 border-t border-border/70 bg-card px-4 py-2.5">
        {downloading && (
          <div className="mb-2.5">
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
          </div>
        )}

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
              onClick={() => {
                queue.clear()
                setSelectedKeys(new Set())
                setKindFilter('all')
              }}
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
    </div>
  )
}
