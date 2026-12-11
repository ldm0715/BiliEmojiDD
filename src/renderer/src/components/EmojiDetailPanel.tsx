import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Check, Download, FolderOpen, Plus, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import type { DownloadProgressEvent, EmotePackage } from '@shared/types'
import Badge from '@/components/smoothui/badge'
import Checkbox from '@/components/smoothui/checkbox'
import Progress from '@/components/smoothui/progress'
import { EmoteGrid, type EmoteTile } from '@/components/EmoteGrid'
import { Button } from '@/components/ui/button'
import { Surface } from '@/components/ui/surface'
import { packageQueueKey, type DownloadQueueActions } from '@/hooks/useDownloadQueue'
import { errorMessage } from '@/lib/format'

interface EmojiDetailPanelProps {
  pkg: EmotePackage
  downloadDir?: string
  queue: DownloadQueueActions
  onBack?: () => void
}

export function EmojiDetailPanel({ pkg, downloadDir, queue, onBack }: EmojiDetailPanelProps) {
  const hasRealGif = pkg.emote.some((em) => Boolean(em.gifUrl))
  const [downloadGif, setDownloadGif] = useState<boolean>(hasRealGif)
  const [downloaded, setDownloaded] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [progress, setProgress] = useState<DownloadProgressEvent | null>(null)

  const inQueue = queue.contains(packageQueueKey(pkg.id))

  useEffect(() => {
    setDownloadGif(pkg.emote.some((em) => Boolean(em.gifUrl)))
    setProgress(null)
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
      } else {
        toast.warning(`部分失败：成功 ${report.ok}，跳过 ${report.skipped}，失败 ${report.failed}`)
      }
    } catch (err) {
      toast.error(errorMessage(err, '下载表情包失败'))
    } finally {
      setDownloading(false)
    }
  }, [pkg.id, pkg.emote.length, hasRealGif, downloadGif])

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

  const tiles: EmoteTile[] = pkg.emote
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

  const progressPct =
    progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : null

  return (
    <div className="flex flex-col gap-4">
      <Surface className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-4 p-5">
          <div className="flex min-w-0 items-center gap-4">
            {onBack && (
              <Button size="icon" variant="secondary" onClick={onBack} title="返回列表">
                <ArrowLeft className="size-4" />
              </Button>
            )}

            {pkg.url && (
              <div className="sticker-stage flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl ring-1 ring-border/70">
                <img
                  src={pkg.url}
                  alt={pkg.text}
                  referrerPolicy="no-referrer"
                  className="max-h-full max-w-full object-contain p-1.5"
                  draggable={false}
                />
              </div>
            )}

            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-semibold tracking-tight">{pkg.text}</h2>
                <Badge variant="secondary" size="sm">
                  ID {pkg.id}
                </Badge>
                {hasRealGif && (
                  <Badge variant="default" size="sm">
                    含动图
                  </Badge>
                )}
                {downloaded && (
                  <Badge variant="success" size="sm">
                    已下载
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                共 {tiles.length} 个可下载表情 · 点击预览大图，右键或点图标复制到剪贴板
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasRealGif && (
              <label className="mr-1 flex cursor-pointer items-center gap-2 rounded-full border border-border/70 bg-muted/40 px-3 py-1.5 text-xs text-foreground">
                <Checkbox
                  checked={downloadGif}
                  onCheckedChange={setDownloadGif}
                  disabled={downloading}
                />
                <span>下载动图 (GIF)</span>
              </label>
            )}

            <Button
              size="sm"
              variant="secondary"
              disabled={inQueue || downloading}
              onClick={handleAddToQueue}
            >
              {inQueue ? <Check className="size-4" /> : <Plus className="size-4" />}
              {inQueue ? '已在队列' : '加入下载'}
            </Button>

            <Button
              size="sm"
              variant="primary"
              loading={downloading}
              disabled={tiles.length === 0}
              onClick={() => void handleDownloadNow()}
            >
              <Download className="size-4" />
              立即下载
            </Button>

            {downloaded && downloadDir && (
              <Button size="sm" variant="ghost" onClick={() => void handleOpenFolder()}>
                <FolderOpen className="size-4" />
                打开目录
              </Button>
            )}
          </div>
        </div>

        {downloading && (
          <div className="border-t border-border/70 px-5 py-3">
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
      </Surface>

      <Surface className="p-4">
        <div className="mb-3 flex items-center gap-2 px-1">
          <Sparkles className="size-3.5 text-primary" />
          <span className="text-xs font-semibold text-foreground">表情预览</span>
          <span className="text-[10px] text-muted-foreground">点击查看大图 · 右键复制</span>
        </div>
        <EmoteGrid items={tiles} emptyText="该表情包没有可预览的图片（可能为纯颜文字包）" />
      </Surface>
    </div>
  )
}
