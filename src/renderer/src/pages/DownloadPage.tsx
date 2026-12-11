import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, FolderOpen, Inbox, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { ConfigSnapshot, DownloadProgressEvent, DressDownloadMode } from '@shared/types'
import Badge from '@/components/smoothui/badge'
import Checkbox from '@/components/smoothui/checkbox'
import Progress from '@/components/smoothui/progress'
import SmoothButton from '@/components/smoothui/smooth-button'
import {
  queueItemCover,
  queueItemKindLabel,
  queueItemTitle,
  type DownloadQueueActions,
  type QueueItem
} from '@/hooks/useDownloadQueue'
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

// 本会话内拉取内容数量失败的 key，避免反复请求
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
        return imgCount > 0 ? `将下载：${imgCount} 张图片` : '当前模式无静态图片可下载'
      }
      if (dressMode === 'video') {
        return vidCount > 0 ? `将下载：${vidCount} 个视频` : '当前模式无动态视频可下载'
      }
    }

    const parts: string[] = []
    if (imgCount > 0) parts.push(`${imgCount} 张图片`)
    if (vidCount > 0) parts.push(`${vidCount} 个视频`)
    return parts.length > 0 ? `将下载：${parts.join(' · ')}` : '暂无可下载文件'
  }
  if (isFailed) return '内容数量未知'
  if (isLoading) return '内容读取中…'
  return '内容读取中…'
}

export function DownloadPage({ snapshot, queue }: DownloadPageProps) {
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [kindFilter, setKindFilter] = useState<KindFilter>('all')
  const [dressMode, setDressMode] = useState<DressDownloadMode>('both')
  const [downloading, setDownloading] = useState(false)
  const [progress, setProgress] = useState<DownloadProgressEvent | null>(null)
  const [loadingMetaKeys, setLoadingMetaKeys] = useState<Set<string>>(new Set())
  const [, setFailedVersion] = useState(0)
  const inflightMetaRef = useRef<Set<string>>(new Set())

  const downloadDir = snapshot?.config.downloadDir

  // 自动后台补全队列中尚未拿到图片/视频数量的表情包与收藏集（走磁盘 TTL 缓存，最多 2 并发）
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

  // 队列内容变化时同步清理失效勾选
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
    if (kindFilter === 'all') return queue.items
    return queue.items.filter((item) => item.kind === kindFilter)
  }, [queue.items, kindFilter])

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
    const collections = []
    const livePacks = []
    for (const item of targetItems) {
      if (item.kind === 'pkg') packageIds.push(item.pkg.id)
      else if (item.kind === 'coll') collections.push(item.summary)
      else livePacks.push(item.pack)
    }

    setDownloading(true)
    setProgress({ done: 0, total: targetItems.length, result: null, phase: 'prepare' })
    try {
      const report = await window.api.downloadMixedBatch({
        packageIds,
        collections,
        livePacks,
        dressMode
      })

      // 全部成功的队列项自动移出队列；有失败的保留方便用户重试
      const succeededKeys = Object.entries(report.outcomes)
        .filter(([, outcome]) => outcome.allOk)
        .map(([key]) => key)
      if (succeededKeys.length > 0) {
        queue.removeByKeys(succeededKeys)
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

  const hasVisibleCollections = visibleItems.some((it) => it.kind === 'coll')
  const progressPct =
    progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : null
  const downloadCount = selectedVisibleCount > 0 ? selectedVisibleCount : visibleItems.length

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5 pb-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">下载队列</h1>
        <p className="text-sm text-muted-foreground">
          会话级批量下载队列；全部下载成功的项目会自动移出，失败项将保留以便重试。
        </p>
      </header>

      <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
        {/* 类型筛选条 */}
        {queue.items.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted p-1">
              {KIND_FILTERS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  disabled={downloading}
                  onClick={() => setKindFilter(opt.value)}
                  className={cn(
                    'flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors disabled:opacity-50',
                    kindFilter === opt.value
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <span>{opt.label}</span>
                  <span className="text-[11px] opacity-70 tabular-nums">
                    {kindCounts[opt.value]}
                  </span>
                </button>
              ))}
            </div>

            {hasVisibleCollections && (
              <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
                {DRESS_MODES.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    disabled={downloading}
                    onClick={() => setDressMode(m.value)}
                    className={cn(
                      'rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50',
                      dressMode === m.value
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <SmoothButton
              size="sm"
              variant="outline"
              disabled={visibleItems.length === 0 || downloading}
              onClick={handleToggleAll}
            >
              {allSelected ? '取消全选' : '全选'}
            </SmoothButton>

            <SmoothButton
              size="sm"
              variant="outline"
              disabled={selectedVisibleCount === 0 || downloading}
              onClick={handleRemoveSelected}
            >
              <Trash2 className="size-4" />
              移除选中 ({selectedVisibleCount})
            </SmoothButton>

            <SmoothButton
              size="sm"
              variant="ghost"
              color="destructive"
              disabled={queue.items.length === 0 || downloading}
              onClick={() => {
                queue.clear()
                setSelectedKeys(new Set())
                setKindFilter('all')
              }}
            >
              清空队列
            </SmoothButton>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {downloadDir && (
              <SmoothButton
                size="sm"
                variant="outline"
                onClick={() =>
                  void window.api
                    .openPath(downloadDir)
                    .catch((err) => toast.error(errorMessage(err, '打开下载目录失败')))
                }
              >
                <FolderOpen className="size-4" />
                打开目录
              </SmoothButton>
            )}

            <SmoothButton
              size="sm"
              variant="solid"
              color="accent"
              loading={downloading}
              disabled={visibleItems.length === 0}
              onClick={() => void handleStartBatch()}
            >
              <Download className="size-4" />
              {selectedVisibleCount > 0
                ? `下载选中 (${downloadCount})`
                : kindFilter === 'all'
                  ? `全部下载 (${downloadCount})`
                  : `下载当前筛选 (${downloadCount})`}
            </SmoothButton>
          </div>
        </div>

        {downloading && (
          <div className="border-t pt-3">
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
      </section>

      {queue.items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed bg-card/50 py-20 text-center">
          <Inbox className="size-9 text-muted-foreground/70" />
          <p className="text-sm font-medium text-foreground">下载队列为空</p>
          <p className="text-xs text-muted-foreground">
            在「表情包」或「收藏集」页面勾选项目并加入队列，即可统一批量下载
          </p>
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed bg-card/50 py-16 text-center">
          <Inbox className="size-8 text-muted-foreground/70" />
          <p className="text-sm font-medium text-foreground">当前分类下没有待下载项</p>
          <SmoothButton size="xs" variant="outline" onClick={() => setKindFilter('all')}>
            查看全部 ({queue.items.length})
          </SmoothButton>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {visibleItems.map((item) => {
            const checked = selectedKeys.has(item.key)
            const cover = queueItemCover(item)
            const title = queueItemTitle(item)

            return (
              <div
                key={item.key}
                onClick={() => {
                  if (!downloading) handleToggleOne(item.key, !checked)
                }}
                className={cn(
                  'flex cursor-pointer items-center gap-3.5 rounded-xl border bg-card p-3.5 transition-all hover:border-primary/40',
                  checked && 'border-primary bg-primary/5',
                  downloading && 'pointer-events-none opacity-80'
                )}
              >
                <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                  <Checkbox
                    checked={checked}
                    disabled={downloading}
                    onCheckedChange={(v) => handleToggleOne(item.key, v)}
                    aria-label={`选择 ${title}`}
                  />
                </div>

                <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted/40">
                  {cover ? (
                    <img
                      src={cover}
                      alt={title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="size-full object-cover"
                      draggable={false}
                    />
                  ) : (
                    <span className="text-[11px] text-muted-foreground">无封面</span>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <Badge variant="secondary" size="sm">
                      {queueItemKindLabel(item)}
                    </Badge>
                    <span className="truncate text-sm font-semibold">{title}</span>
                  </div>
                  <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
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

                <button
                  type="button"
                  disabled={downloading}
                  onClick={(e) => {
                    e.stopPropagation()
                    queue.removeByKeys([item.key])
                  }}
                  title="移出队列"
                  className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
