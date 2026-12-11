import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  Download,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Play,
  Plus,
  Search
} from 'lucide-react'
import { toast } from 'sonner'
import type {
  ConfigSnapshot,
  DownloadProgressEvent,
  DressCollection,
  DressCollectionSummary,
  DressDownloadMode
} from '@shared/types'
import Badge from '@/components/smoothui/badge'
import Checkbox from '@/components/smoothui/checkbox'
import Input from '@/components/smoothui/input'
import Progress from '@/components/smoothui/progress'
import SmoothButton from '@/components/smoothui/smooth-button'
import { TabsIndicator, TabsList, TabsPanel, TabsRoot, TabsTab } from '@/components/smoothui/tabs'
import { ImageLightbox, type LightboxItem } from '@/components/ImageLightbox'
import { SearchHistoryChips } from '@/components/SearchHistoryChips'
import { collectionQueueKey, type DownloadQueueActions } from '@/hooks/useDownloadQueue'
import { errorMessage } from '@/lib/format'
import { cn } from '@/lib/utils'

interface DressPageProps {
  active: boolean
  snapshot: ConfigSnapshot | null
  queue: DownloadQueueActions
}

interface DressDetailState {
  summary: DressCollectionSummary
  collection: DressCollection
}

export function DressPage({ active, snapshot, queue }: DressPageProps) {
  const [keyword, setKeyword] = useState('')
  const [history, setHistory] = useState<string[]>([])
  const [onlyCollections, setOnlyCollections] = useState(true)
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState<DressCollectionSummary[]>([])
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [downloadedKeys, setDownloadedKeys] = useState<Set<string>>(new Set())

  // 详情态
  const [detail, setDetail] = useState<DressDetailState | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [detailTab, setDetailTab] = useState<'image' | 'video'>('image')
  const [detailDownloaded, setDetailDownloaded] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [progress, setProgress] = useState<DownloadProgressEvent | null>(null)
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null)
  const [activeVideoIdx, setActiveVideoIdx] = useState(0)
  const videoRef = useRef<HTMLVideoElement | null>(null)

  const downloadDir = snapshot?.config.downloadDir

  // 离开收藏集页或切离视频 Tab 时暂停视频，避免后台继续出声
  useEffect(() => {
    if (!active || detailTab !== 'video') {
      videoRef.current?.pause()
    }
  }, [active, detailTab])

  useEffect(() => {
    void window.api.listSearchHistory('dress').then(setHistory).catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!downloading) return
    return window.api.onDownloadProgress((ev) => setProgress(ev))
  }, [downloading])

  const visibleResults = useMemo(() => {
    return onlyCollections ? results.filter((item) => item.isCollection) : results
  }, [results, onlyCollections])

  // 检测当前搜索结果里哪些收藏集已下载
  useEffect(() => {
    if (visibleResults.length === 0) return
    let cancelled = false
    void window.api
      .checkDownloaded(visibleResults.map((s) => ({ kind: 'coll' as const, name: s.name })))
      .then((flags) => {
        if (cancelled) return
        const next = new Set<string>()
        visibleResults.forEach((item, idx) => {
          if (flags[idx]) next.add(item.key)
        })
        setDownloadedKeys(next)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [visibleResults])

  const handleSearch = useCallback(
    async (override?: string) => {
      const kw = (override ?? keyword).trim()
      if (!kw) {
        toast.warning('请输入收藏集或装扮关键词')
        return
      }
      setKeyword(kw)
      setSearching(true)
      setDetail(null)
      setSelectedKeys(new Set())
      try {
        const list = await window.api.searchDress(kw, 60)
        setResults(list)
        const nextHist = await window.api.addSearchHistory('dress', kw).catch(() => null)
        if (nextHist) setHistory(nextHist)
      } catch (err) {
        setResults([])
        toast.error(errorMessage(err, '搜索收藏集失败'))
      } finally {
        setSearching(false)
      }
    },
    [keyword]
  )

  const handleOpenDetail = async (summary: DressCollectionSummary): Promise<void> => {
    if (!summary.isCollection || !summary.dlcActId || !summary.dlcLotteryId) {
      toast.info('普通装扮不包含可下载的收藏集卡片，请选择带「收藏集」标识的项目')
      return
    }
    setLoadingDetail(true)
    try {
      const collection = await window.api.getDressDetail(summary.dlcActId, summary.dlcLotteryId)
      setDetail({ summary, collection })
      setDetailTab('image')
      setActiveVideoIdx(0)
      setProgress(null)
      const [exists] = await window.api
        .checkDownloaded([{ kind: 'coll', name: summary.name, altName: collection.name }])
        .catch(() => [false])
      setDetailDownloaded(Boolean(exists))
    } catch (err) {
      toast.error(errorMessage(err, '获取收藏集详情失败'))
    } finally {
      setLoadingDetail(false)
    }
  }

  const toggleSelect = (key: string, checked: boolean): void => {
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      if (checked) next.add(key)
      else next.delete(key)
      return next
    })
  }

  const selectableVisible = useMemo(
    () => visibleResults.filter((item) => item.isCollection),
    [visibleResults]
  )

  const handleToggleAll = (): void => {
    const allChosen =
      selectableVisible.length > 0 && selectableVisible.every((s) => selectedKeys.has(s.key))
    setSelectedKeys(allChosen ? new Set() : new Set(selectableVisible.map((s) => s.key)))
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
    if (!detail) return
    setDownloading(true)
    setProgress({ done: 0, total: 1, result: null, phase: 'prepare' })
    try {
      const report = await window.api.downloadMixedBatch({
        collections: [detail.summary],
        dressMode: mode
      })
      if (report.failed === 0) {
        toast.success(
          `下载完成：成功 ${report.ok}，跳过 ${report.skipped}（耗时 ${(report.elapsedMs / 1000).toFixed(1)}s）`
        )
        setDetailDownloaded(true)
      } else {
        toast.warning(`部分失败：成功 ${report.ok}，跳过 ${report.skipped}，失败 ${report.failed}`)
      }
    } catch (err) {
      toast.error(errorMessage(err, '下载收藏集失败'))
    } finally {
      setDownloading(false)
    }
  }

  // ---- 详情视图数据 ----
  const imageItems = useMemo(() => {
    if (!detail) return []
    return detail.collection.itemList
      .filter((it) => Boolean(it.cardImgDownload))
      .map((it, idx) => ({
        key: `${it.cardId ?? idx}`,
        name: it.cardName || `卡片 ${idx + 1}`,
        url: it.cardImgDownload!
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
        videoUrl: it.videoList[0]
      }))
  }, [detail])

  const lightboxItems: LightboxItem[] = useMemo(
    () => imageItems.map((it) => ({ name: it.name, url: it.url })),
    [imageItems]
  )

  const progressPct =
    progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : null

  if (detail) {
    const inQueue = queue.contains(collectionQueueKey(detail.summary))
    const currentVideo = videoItems[activeVideoIdx] ?? videoItems[0] ?? null

    return (
      <div className="mx-auto flex max-w-6xl flex-col gap-5 pb-8">
        <section className="rounded-xl border bg-card p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <SmoothButton
                size="icon-sm"
                variant="outline"
                onClick={() => setDetail(null)}
                title="返回搜索结果"
              >
                <ArrowLeft className="size-4" />
              </SmoothButton>

              {detail.summary.imageCover && (
                <img
                  src={detail.summary.imageCover}
                  alt={detail.summary.name}
                  referrerPolicy="no-referrer"
                  className="h-16 w-12 shrink-0 rounded-lg border object-cover"
                  draggable={false}
                />
              )}

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate text-lg font-semibold">
                    {detail.summary.name || detail.collection.name}
                  </h2>
                  {detailDownloaded && (
                    <Badge variant="success" size="sm">
                      已下载
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {imageItems.length} 张静态卡片 · {videoItems.length} 个动态视频
                  {detail.summary.salePriceYuan !== null
                    ? ` · ¥${detail.summary.salePriceYuan}`
                    : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <SmoothButton
                size="sm"
                variant="outline"
                disabled={inQueue || downloading}
                onClick={() => {
                  const added = queue.addCollection(detail.summary, {
                    imageCount: imageItems.length,
                    videoCount: videoItems.length
                  })
                  if (added) toast.success(`已将「${detail.summary.name}」加入下载队列`)
                }}
              >
                {inQueue ? <Check className="size-4" /> : <Plus className="size-4" />}
                {inQueue ? '已在队列' : '加入下载'}
              </SmoothButton>

              {imageItems.length > 0 && (
                <SmoothButton
                  size="sm"
                  variant="outline"
                  disabled={downloading}
                  onClick={() => void handleDownloadDetail('image')}
                >
                  <ImageIcon className="size-4" />
                  下载图片
                </SmoothButton>
              )}

              {videoItems.length > 0 && (
                <SmoothButton
                  size="sm"
                  variant="outline"
                  disabled={downloading}
                  onClick={() => void handleDownloadDetail('video')}
                >
                  <Film className="size-4" />
                  下载视频
                </SmoothButton>
              )}

              <SmoothButton
                size="sm"
                variant="solid"
                color="accent"
                loading={downloading}
                disabled={imageItems.length === 0 && videoItems.length === 0}
                onClick={() => void handleDownloadDetail('both')}
              >
                <Download className="size-4" />
                全部下载
              </SmoothButton>

              {detailDownloaded && downloadDir && (
                <SmoothButton
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    void window.api
                      .openPath(downloadDir)
                      .catch((err) => toast.error(errorMessage(err, '打开目录失败')))
                  }
                >
                  <FolderOpen className="size-4" />
                  打开目录
                </SmoothButton>
              )}
            </div>
          </div>

          {downloading && (
            <div className="mt-4 border-t pt-3">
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
        </section>

        <TabsRoot value={detailTab} onValueChange={(v) => setDetailTab(v as 'image' | 'video')}>
          <TabsList variant="underline" className="mb-4">
            <TabsTab value="image">静态图片 ({imageItems.length})</TabsTab>
            <TabsTab value="video">动态视频 ({videoItems.length})</TabsTab>
            <TabsIndicator />
          </TabsList>

          <TabsPanel value="image">
            {imageItems.length === 0 ? (
              <div className="rounded-xl border border-dashed bg-card/50 py-14 text-center text-sm text-muted-foreground">
                该收藏集没有静态卡片图片
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {imageItems.map((item, idx) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setLightboxIdx(idx)}
                    className="group flex flex-col overflow-hidden rounded-xl border bg-card text-left transition-all hover:border-primary/40 hover:shadow-xs"
                  >
                    <div className="aspect-[3/4] w-full overflow-hidden bg-muted/40">
                      <img
                        src={item.url}
                        alt={item.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="size-full object-cover transition-transform duration-200 group-hover:scale-105"
                        draggable={false}
                      />
                    </div>
                    <div className="truncate px-3 py-2 text-xs font-medium">{item.name}</div>
                  </button>
                ))}
              </div>
            )}
          </TabsPanel>

          <TabsPanel value="video">
            {videoItems.length === 0 ? (
              <div className="rounded-xl border border-dashed bg-card/50 py-14 text-center text-sm text-muted-foreground">
                该收藏集不包含动态视频
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* 左侧原生 HTML5 播放器 */}
                <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 lg:col-span-5">
                  <div className="flex aspect-[3/4] max-h-[60vh] w-full items-center justify-center overflow-hidden rounded-lg bg-black">
                    {currentVideo && (
                      <video
                        ref={videoRef}
                        key={currentVideo.videoUrl}
                        src={currentVideo.videoUrl}
                        poster={currentVideo.poster}
                        controls
                        autoPlay
                        loop
                        playsInline
                        className="size-full object-contain"
                      />
                    )}
                  </div>
                  {currentVideo && (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium">{currentVideo.name}</span>
                      <span className="shrink-0 text-muted-foreground tabular-nums">
                        {activeVideoIdx + 1} / {videoItems.length}
                      </span>
                    </div>
                  )}
                </div>

                {/* 右侧视频选择网格 */}
                <div className="grid max-h-[68vh] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3 lg:col-span-7">
                  {videoItems.map((vid, idx) => {
                    const active = idx === activeVideoIdx
                    return (
                      <button
                        key={vid.key}
                        type="button"
                        onClick={() => setActiveVideoIdx(idx)}
                        className={cn(
                          'group flex flex-col overflow-hidden rounded-xl border bg-card text-left transition-all',
                          active
                            ? 'border-primary ring-2 ring-primary/30'
                            : 'hover:border-primary/40'
                        )}
                      >
                        <div className="relative aspect-[3/4] w-full overflow-hidden bg-muted/40">
                          {vid.poster ? (
                            <img
                              src={vid.poster}
                              alt={vid.name}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="size-full object-cover transition-transform duration-200 group-hover:scale-105"
                              draggable={false}
                            />
                          ) : (
                            <div className="flex size-full items-center justify-center text-muted-foreground">
                              <Film className="size-6" />
                            </div>
                          )}
                          <div className="pointer-events-none absolute right-2 bottom-2 flex size-7 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur-xs">
                            <Play className="size-3.5 fill-current" />
                          </div>
                        </div>
                        <div className="truncate px-2.5 py-2 text-xs font-medium">{vid.name}</div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </TabsPanel>
        </TabsRoot>

        <ImageLightbox
          items={lightboxItems}
          index={lightboxIdx}
          onIndexChange={setLightboxIdx}
          allowCopy={false}
        />
      </div>
    )
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 pb-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">收藏集</h1>
        <p className="text-sm text-muted-foreground">
          按关键词搜索 B 站收藏集与装扮，支持静态卡片预览、原生 HTML5 动态视频播放与批量下载。
        </p>
      </header>

      <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSearch()
              }}
              placeholder="输入收藏集关键词，例如 初音未来、明日方舟、原神…"
              className="pl-9"
            />
          </div>

          <SmoothButton
            size="sm"
            variant="solid"
            color="accent"
            loading={searching}
            onClick={() => void handleSearch()}
          >
            搜索
          </SmoothButton>

          <label className="mx-1 flex cursor-pointer items-center gap-2 text-xs text-foreground">
            <Checkbox checked={onlyCollections} onCheckedChange={setOnlyCollections} />
            <span>仅看收藏集</span>
          </label>

          {selectableVisible.length > 0 && (
            <>
              <SmoothButton size="sm" variant="outline" onClick={handleToggleAll}>
                {selectableVisible.every((s) => selectedKeys.has(s.key)) ? '取消全选' : '全选'}
              </SmoothButton>
              <SmoothButton
                size="sm"
                variant="outline"
                disabled={selectedKeys.size === 0}
                onClick={handleAddSelected}
              >
                <Plus className="size-4" />
                加入队列 ({selectedKeys.size})
              </SmoothButton>
            </>
          )}
        </div>

        <SearchHistoryChips
          items={history}
          onSelect={(q) => void handleSearch(q)}
          onRemove={(q) =>
            void window.api
              .removeSearchHistory('dress', q)
              .then(setHistory)
              .catch(() => undefined)
          }
          onClear={() =>
            void window.api
              .clearSearchHistory('dress')
              .then(setHistory)
              .catch(() => undefined)
          }
        />
      </section>

      {loadingDetail && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          正在读取收藏集详情…
        </div>
      )}

      {visibleResults.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card/50 py-16 text-center text-sm text-muted-foreground">
          {results.length > 0
            ? '当前结果里没有可下载的收藏集，取消勾选「仅看收藏集」可查看装扮结果'
            : '输入关键词搜索 B 站收藏集（无需登录）'}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
          {visibleResults.map((item) => {
            const checked = selectedKeys.has(item.key)
            const isDone = downloadedKeys.has(item.key)
            const inQ = queue.contains(collectionQueueKey(item))

            return (
              <div
                key={item.key}
                onClick={() => void handleOpenDetail(item)}
                className={cn(
                  'group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border bg-card transition-all hover:border-primary/40 hover:shadow-sm',
                  checked && 'border-primary ring-2 ring-primary/20'
                )}
              >
                {item.isCollection && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute top-2.5 left-2.5 z-10 rounded-md bg-background/80 p-0.5 backdrop-blur-xs"
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(v) => toggleSelect(item.key, v)}
                      aria-label={`选择 ${item.name}`}
                    />
                  </div>
                )}

                <div className="pointer-events-none absolute top-2.5 right-2.5 z-10 flex flex-col items-end gap-1">
                  <Badge variant={item.isCollection ? 'default' : 'secondary'} size="sm">
                    {item.categoryName}
                  </Badge>
                  {isDone && (
                    <Badge variant="success" size="sm">
                      已下载
                    </Badge>
                  )}
                  {inQ && (
                    <Badge variant="secondary" size="sm">
                      队列中
                    </Badge>
                  )}
                </div>

                <div className="aspect-[3/4] w-full overflow-hidden bg-muted/40">
                  {item.imageCover ? (
                    <img
                      src={item.imageCover}
                      alt={item.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="size-full object-cover transition-transform duration-200 group-hover:scale-105"
                      draggable={false}
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
                      无封面
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-1 p-3">
                  <div
                    title={item.name}
                    className="line-clamp-2 min-h-[2.5rem] text-sm leading-snug font-medium"
                  >
                    {item.name}
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      {item.salePriceYuan !== null ? `¥${item.salePriceYuan}` : '暂无价格'}
                    </span>
                    {item.dlcLotteryId && (
                      <span className="font-mono text-[11px]">#{item.dlcLotteryId}</span>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
