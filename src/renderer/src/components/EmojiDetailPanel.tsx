import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, Download, FolderOpen, Plus, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import type { DownloadProgressEvent, EmotePackage } from '@shared/types'
import Badge from '@/components/smoothui/badge'
import Checkbox from '@/components/smoothui/checkbox'
import Progress from '@/components/smoothui/progress'
import { EmoteGrid, type EmoteTile } from '@/components/EmoteGrid'
import { Button } from '@/components/ui/button'
import { DensityToggle } from '@/components/ui/density-toggle'
import { packageQueueKey, type DownloadQueueActions } from '@/hooks/useDownloadQueue'
import type { GridDensity } from '@/types/navigation'
import { errorMessage } from '@/lib/format'

interface EmojiDetailPanelProps {
  pkg: EmotePackage
  downloadDir?: string
  queue: DownloadQueueActions
  density: GridDensity
  onDensityChange: (next: GridDensity) => void
  onDownloaded?: (pkgId: number) => void
  onBack?: () => void
  onClose?: () => void
}

/**
 * 表情包详情工作区：顶部操作栏永久固定（不随下方表情滚动），
 * 支持包内搜索过滤、网格密度切换、GIF 选项、加入队列与立即下载。
 */
export function EmojiDetailPanel({
  pkg,
  downloadDir,
  queue,
  density,
  onDensityChange,
  onDownloaded,
  onBack,
  onClose
}: EmojiDetailPanelProps) {
  const hasRealGif = pkg.emote.some((em) => Boolean(em.gifUrl))
  const [downloadGif, setDownloadGif] = useState<boolean>(hasRealGif)
  const [downloaded, setDownloaded] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [progress, setProgress] = useState<DownloadProgressEvent | null>(null)
  const [emoteFilter, setEmoteFilter] = useState('')
  const scrollRef = useRef<HTMLDivElement | null>(null)

  const inQueue = queue.contains(packageQueueKey(pkg.id))

  useEffect(() => {
    setDownloadGif(pkg.emote.some((em) => Boolean(em.gifUrl)))
    setProgress(null)
    setEmoteFilter('')
    scrollRef.current?.scrollTo({ top: 0 })
    void window.api
      .checkDownloaded([{ kind: 'pkg', id: pkg.id, text: pkg.text }])
      .then(([exists]) => setDownloaded(Boolean(exists)))
      .catch(() => setDownloaded(false))
  }, [pkg])

  useEffect(() => {
    if (!downloading) return
    return window.api.onDownloadProgress((ev) => {
      setProgress(ev)
    })
  }, [downloading])

  const handleDownloadNow = useCallback(async () => {
    setDownloading(true)
    setProgress({ done: 0, total: Math.max(pkg.emote.length, 1), result: null, phase: 'prepare' })
    try {
      const report = await window.api.downloadMixedBatch({
        packageIds: [pkg.id],
        gif: hasRealGif ? downloadGif : false
      })
      if (report.failed === 0) {
        toast.success(
          `下载完成：成功 ${report.ok}，跳过 ${report.skipped}（耗时 ${(report.elapsedMs / 1000).toFixed(1)}s）`
        )
        setDownloaded(true)
        onDownloaded?.(pkg.id)
      } else {
        toast.warning(`部分失败：成功 ${report.ok}，跳过 ${report.skipped}，失败 ${report.failed}`)
      }
    } catch (err) {
      toast.error(errorMessage(err, '下载表情包失败'))
    } finally {
      setDownloading(false)
    }
  }, [pkg.id, pkg.emote.length, hasRealGif, downloadGif, onDownloaded])

  const handleAddToQueue = (): void => {
    const added = queue.addPackage(pkg, hasRealGif ? downloadGif : false)
    if (added) {
      toast.success(`已将「${pkg.text}」加入下载队列`)
    }
  }

  const handleOpenFolder = async (): Promise<void> => {
    if (!downloadDir) return
    try {
      await window.api.openPath(downloadDir)
    } catch (err) {
      toast.error(errorMessage(err, '打开下载目录失败'))
    }
  }

  const allTiles = useMemo<EmoteTile[]>(() => {
    return pkg.emote
      .filter((em) => {
        const candidate = em.gifUrl || em.url || ''
        return candidate.startsWith('http')
      })
      .map((em) => ({
        key: `${pkg.id}-${em.id}`,
        name: em.text,
        staticUrl: em.url || em.gifUrl || '',
        animatedUrl: em.gifUrl,
        isGif: Boolean(em.gifUrl)
      }))
  }, [pkg])

  const visibleTiles = useMemo(() => {
    const kw = emoteFilter.trim().toLowerCase()
    if (!kw) return allTiles
    return allTiles.filter((t) => t.name.toLowerCase().includes(kw))
  }, [allTiles, emoteFilter])

  const progressPct =
    progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : null

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      {/* 固定顶部详情控制条 */}
      <div className="shrink-0 border-b border-border/70 bg-card px-4 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* 左侧：返回 + 封面 + 元信息 */}
          <div className="flex min-w-0 items-center gap-2.5">
            {onBack && (
              <Button
                size="xs"
                variant="secondary"
                onClick={onBack}
                title="返回网格列表 (Esc)"
                className="shrink-0"
              >
                <ArrowLeft className="size-3.5" />
                返回网格
              </Button>
            )}

            {pkg.url && (
              <div className="sticker-stage flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg ring-1 ring-border/70">
                <img
                  src={pkg.url}
                  alt={pkg.text}
                  referrerPolicy="no-referrer"
                  className="max-h-full max-w-full object-contain p-0.5"
                  draggable={false}
                />
              </div>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate text-sm font-semibold text-foreground">{pkg.text}</h2>
                <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                  #{pkg.id}
                </span>
                {downloaded && (
                  <Badge variant="success" size="sm">
                    已下载
                  </Badge>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground tabular-nums">
                {allTiles.length} 个表情{hasRealGif ? ' · 含 GIF 动图' : ''} · 点击大图预览，右键复制
              </p>
            </div>
          </div>

          {/* 右侧：操作区 */}
          <div className="flex flex-wrap items-center gap-2">
            {hasRealGif && (
              <label className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border/75 bg-muted/40 px-2.5 text-xs text-foreground transition-colors hover:bg-muted/70">
                <Checkbox
                  checked={downloadGif}
                  onCheckedChange={setDownloadGif}
                  disabled={downloading}
                />
                <span>下载 GIF</span>
              </label>
            )}

            <Button
              size="sm"
              variant="secondary"
              disabled={inQueue || downloading}
              onClick={handleAddToQueue}
            >
              {inQueue ? <Check className="size-3.5" /> : <Plus className="size-3.5" />}
              {inQueue ? '已在队列' : '加入队列'}
            </Button>

            <Button
              size="sm"
              variant="primary"
              loading={downloading}
              disabled={allTiles.length === 0}
              onClick={() => void handleDownloadNow()}
            >
              <Download className="size-3.5" />
              立即下载
            </Button>

            {downloaded && downloadDir && (
              <Button
                size="icon"
                variant="secondary"
                onClick={() => void handleOpenFolder()}
                title="打开下载目录"
              >
                <FolderOpen className="size-3.5" />
              </Button>
            )}

            {onClose && (
              <Button
                size="icon"
                variant="ghost"
                onClick={onClose}
                title="关闭当前结果"
                aria-label="关闭当前结果"
              >
                <X className="size-3.5" />
              </Button>
            )}
          </div>
        </div>

        {/* 二级轻工具条：包内过滤与视图密度 */}
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border/50 pt-2">
          <div className="relative w-56">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={emoteFilter}
              onChange={(e) => setEmoteFilter(e.target.value)}
              placeholder="在当前表情包中筛选…"
              className="h-7 w-full rounded-lg border border-border/70 bg-background/70 pr-6 pl-7.5 text-[11px] text-foreground outline-none placeholder:text-muted-foreground/60 focus:border-primary/50"
            />
            {emoteFilter && (
              <button
                type="button"
                onClick={() => setEmoteFilter('')}
                className="absolute top-1/2 right-1.5 flex size-4 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted-foreground hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {emoteFilter && (
              <span className="text-[11px] text-muted-foreground tabular-nums">
                匹配 {visibleTiles.length} / {allTiles.length}
              </span>
            )}
            <DensityToggle value={density} onChange={onDensityChange} />
          </div>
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

      {/* 独立滚动表情画布 */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto p-4">
        <EmoteGrid
          items={visibleTiles}
          density={density}
          emptyText={
            emoteFilter
              ? `没有匹配「${emoteFilter}」的表情`
              : '该表情包没有可预览的图片（可能为纯颜文字包）'
          }
        />
      </div>
    </div>
  )
}
