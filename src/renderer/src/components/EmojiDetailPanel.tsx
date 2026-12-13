import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, Check, Download, FolderOpen, Plus, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import type { DownloadProgressEvent, EmotePackage } from '@shared/types'
import Badge from '@/components/smoothui/badge'
import Checkbox from '@/components/smoothui/checkbox'
import { EASE_OUT } from '@/components/smoothui/lib/animation'
import Progress from '@/components/smoothui/progress'
import { EmoteGrid, type EmoteTile } from '@/components/EmoteGrid'
import { BiliImage } from '@/components/ui/bili-image'
import { Button } from '@/components/ui/button'
import { DensityToggle } from '@/components/ui/density-toggle'
import { packageQueueKey, type DownloadQueueActions } from '@/hooks/useDownloadQueue'
import type { GridDensity } from '@/types/navigation'
import { biliThumbUrl } from '@/lib/biliImage'
import { errorMessage } from '@/lib/format'
import { cn } from '@/lib/utils'

interface EmojiDetailPanelProps {
  pkg: EmotePackage
  active?: boolean
  downloadDir?: string
  queue: DownloadQueueActions
  density: GridDensity
  onDensityChange: (next: GridDensity) => void
  initialDownloaded?: boolean
  onDownloadedChange?: (pkgId: number, downloaded: boolean) => void
  headerExtra?: ReactNode
  onBack?: () => void
  onClose?: () => void
}

/**
 * 表情包详情工作区：顶部操作栏永久固定（不随下方表情滚动），
 * 支持包内搜索过滤、网格密度切换、GIF 选项、加入队列与立即下载。
 */
export const EmojiDetailPanel = memo(function EmojiDetailPanel({
  pkg,
  active = true,
  downloadDir,
  queue,
  density,
  onDensityChange,
  initialDownloaded,
  onDownloadedChange,
  headerExtra,
  onBack,
  onClose
}: EmojiDetailPanelProps) {
  const hasRealGif = pkg.emote.some((em) => Boolean(em.gifUrl))
  const [downloadGif, setDownloadGif] = useState<boolean>(hasRealGif)
  const [downloaded, setDownloaded] = useState<boolean | null>(initialDownloaded ?? null)
  const [downloading, setDownloading] = useState(false)
  const [progress, setProgress] = useState<DownloadProgressEvent | null>(null)
  const [emoteFilter, setEmoteFilter] = useState('')
  const [prevPkgId, setPrevPkgId] = useState(pkg.id)
  const [hasSwitchedPkg, setHasSwitchedPkg] = useState(false)

  // 仅在组件已挂载后切换表情包时触发头部进场动画，避免与外层详情展开动效叠加
  if (pkg.id !== prevPkgId) {
    setPrevPkgId(pkg.id)
    if (!hasSwitchedPkg) setHasSwitchedPkg(true)
  }

  const inQueue = queue.contains(packageQueueKey(pkg.id))
  const initialDownloadedRef = useRef(initialDownloaded)
  initialDownloadedRef.current = initialDownloaded
  const onDownloadedChangeRef = useRef(onDownloadedChange)
  onDownloadedChangeRef.current = onDownloadedChange
  const lastCheckedRef = useRef<{ key: string; at: number }>({
    key: initialDownloaded !== undefined ? `${pkg.id}:${downloadDir ?? ''}` : '',
    at: initialDownloaded !== undefined ? Date.now() : 0
  })

  const canvasRef = useRef<HTMLDivElement | null>(null)
  const lastAnimatedPkgIdRef = useRef<number>(pkg.id)

  // 侧栏切包时在不卸载 VirtuosoGrid 的前提下播放纯 GPU 浮现动效
  useLayoutEffect(() => {
    if (lastAnimatedPkgIdRef.current === pkg.id) return
    lastAnimatedPkgIdRef.current = pkg.id
    const el = canvasRef.current
    if (!el || typeof el.animate !== 'function') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    el.getAnimations().forEach((a) => a.cancel())
    el.animate(
      [
        { opacity: 0, transform: 'translate3d(0, 8px, 0)' },
        { opacity: 1, transform: 'translate3d(0, 0, 0)' }
      ],
      { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }
    )
  }, [pkg.id])

  // 切换表情包时重置包内状态并同步初始已下载状态，避免首帧闪烁
  useEffect(() => {
    setDownloadGif(pkg.emote.some((em) => Boolean(em.gifUrl)))
    setProgress(null)
    setEmoteFilter('')
    setDownloaded(initialDownloadedRef.current ?? null)
    if (initialDownloadedRef.current !== undefined) {
      lastCheckedRef.current = {
        key: `${pkg.id}:${downloadDir ?? ''}`,
        at: Date.now()
      }
    }
  }, [pkg, downloadDir])

  // 页面切回前台或下载目录变化时实时校验本地文件夹是否存在（刚由父级校验过时跳过重复 IPC）
  useEffect(() => {
    if (!active) return
    const checkKey = `${pkg.id}:${downloadDir ?? ''}`
    if (
      lastCheckedRef.current.key === checkKey &&
      Date.now() - lastCheckedRef.current.at < 3000
    ) {
      return
    }
    let cancelled = false
    lastCheckedRef.current = { key: checkKey, at: Date.now() }
    void window.api
      .checkDownloaded([{ kind: 'pkg', id: pkg.id, text: pkg.text }])
      .then(([exists]) => {
        if (cancelled) return
        const next = Boolean(exists)
        setDownloaded(next)
        onDownloadedChangeRef.current?.(pkg.id, next)
      })
      .catch(() => {
        if (!cancelled) setDownloaded(false)
      })
    return () => {
      cancelled = true
    }
  }, [active, pkg.id, pkg.text, downloadDir])

  useEffect(() => {
    if (!downloading) return
    return window.api.onDownloadProgress((ev) => {
      setProgress(ev)
    })
  }, [downloading])

  const handleDownloadNow = useCallback(async () => {
    if (downloaded) return
    setDownloading(true)
    setProgress({ done: 0, total: Math.max(pkg.emote.length, 1), result: null, phase: 'prepare' })
    try {
      const report = await window.api.downloadMixedBatch({
        packageIds: [pkg.id],
        gif: hasRealGif ? downloadGif : false
      })
      if (report.failed === 0 && report.ok + report.skipped > 0) {
        toast.success(
          `下载完成：成功 ${report.ok}，跳过 ${report.skipped}（耗时 ${(report.elapsedMs / 1000).toFixed(1)}s）`
        )
        setDownloaded(true)
        queue.removeByKeys([packageQueueKey(pkg.id)])
        onDownloadedChange?.(pkg.id, true)
      } else if (report.failed === 0) {
        toast.info('该表情包没有可下载的图片文件')
      } else {
        toast.warning(`部分失败：成功 ${report.ok}，跳过 ${report.skipped}，失败 ${report.failed}`)
      }
    } catch (err) {
      toast.error(errorMessage(err, '下载表情包失败'))
    } finally {
      setDownloading(false)
    }
  }, [downloaded, pkg.id, pkg.emote.length, hasRealGif, downloadGif, queue, onDownloadedChange])

  const handleAddToQueue = (): void => {
    if (downloaded) return
    const added = queue.addPackage(pkg, hasRealGif ? downloadGif : false)
    if (added) {
      toast.success(`已将「${pkg.text}」加入下载队列`)
    }
  }

  const handleOpenFolder = async (): Promise<void> => {
    try {
      await window.api.openDownloadedDir({ kind: 'pkg', id: pkg.id, text: pkg.text })
    } catch (err) {
      toast.error(errorMessage(err, '打开文件夹失败'))
      // 若本地文件夹已被手动删除，自动同步回未下载状态以便重新下载
      void window.api
        .checkDownloaded([{ kind: 'pkg', id: pkg.id, text: pkg.text }])
        .then(([exists]) => {
          const next = Boolean(exists)
          setDownloaded(next)
          onDownloadedChange?.(pkg.id, next)
        })
        .catch(() => undefined)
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
    <div className="@container flex h-full min-h-0 flex-col overflow-hidden">
      {/* 固定顶部详情控制条 */}
      <div className="shrink-0 border-b border-border/70 bg-card px-4 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* 左侧：返回 + 封面 + 元信息 */}
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {onBack && (
              <Button
                size="icon"
                variant="secondary"
                onClick={onBack}
                title="返回网格列表 (Esc)"
                aria-label="返回网格列表"
                className="shrink-0"
              >
                <ArrowLeft className="size-3.5" />
              </Button>
            )}

            <div
              key={`pkg-head-${pkg.id}`}
              className={cn(
                hasSwitchedPkg && 'grid-enter',
                'flex min-w-0 flex-1 items-center gap-2.5'
              )}
            >
              {pkg.url && (
                <div className="sticker-stage flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg p-0.5 ring-1 ring-border/70">
                  <BiliImage
                    src={biliThumbUrl(pkg.url, 256)}
                    fallbackSrc={pkg.url}
                    alt={pkg.text}
                    iconSize="xs"
                    loading="eager"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <h2 className="truncate text-sm font-semibold text-foreground">{pkg.text}</h2>
                  <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                    #{pkg.id}
                  </span>
                  {downloaded === true && (
                    <Badge variant="success" size="sm">
                      已下载
                    </Badge>
                  )}
                </div>
                <p className="truncate text-[11px] text-muted-foreground tabular-nums">
                  {allTiles.length} 个表情{hasRealGif ? ' · 含 GIF 动图' : ''}
                </p>
              </div>
            </div>
          </div>

          {/* 右侧：未下载显示下载操作，已下载平滑切换为打开对应文件夹 */}
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {headerExtra}
            <AnimatePresence mode="wait" initial={false}>
              {downloaded === true ? (
                <motion.div
                  key="downloaded"
                  initial={{ opacity: 0, scale: 0.96, y: 2 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: -2 }}
                  transition={{ duration: 0.15, ease: EASE_OUT }}
                  className="flex items-center gap-1.5"
                >
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void handleOpenFolder()}
                    title="打开该表情包所在文件夹"
                  >
                    <FolderOpen className="size-3.5" />
                    打开文件夹
                  </Button>
                </motion.div>
              ) : downloaded === false ? (
                <motion.div
                  key="download"
                  initial={{ opacity: 0, scale: 0.96, y: 2 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: -2 }}
                  transition={{ duration: 0.15, ease: EASE_OUT }}
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {hasRealGif && (
                    <label className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border/75 bg-muted/40 px-2 text-xs whitespace-nowrap text-foreground transition-colors hover:bg-muted/70">
                      <Checkbox
                        checked={downloadGif}
                        onCheckedChange={setDownloadGif}
                        disabled={downloading}
                      />
                      <span>GIF</span>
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
                </motion.div>
              ) : (
                <div key="checking" className="h-8" />
              )}
            </AnimatePresence>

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

        {/* 二级轻工具条：包内过滤、操作提示与视图密度 */}
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border/50 pt-2">
          <div className="relative w-52 max-w-[48%]">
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

          <div className="flex items-center gap-2.5">
            {emoteFilter ? (
              <span className="text-[11px] text-muted-foreground tabular-nums">
                匹配 {visibleTiles.length} / {allTiles.length}
              </span>
            ) : (
              <span className="hidden text-[11px] text-muted-foreground @[540px]:inline">
                点击大图预览，右键复制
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

      {/* 虚拟滚动表情画布：原地复用 VirtuosoGrid 实例，切包时通过 WAAPI 播放纯 GPU 浮现动画 */}
      <div ref={canvasRef} className="min-h-0 flex-1 overflow-hidden">
        <EmoteGrid
          items={visibleTiles}
          density={density}
          resetScrollKey={pkg.id}
          active={active}
          emptyText={
            emoteFilter
              ? `没有匹配「${emoteFilter}」的表情`
              : '该表情包没有可预览的图片（可能为纯颜文字包）'
          }
        />
      </div>
    </div>
  )
})
