import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Download,
  Eye,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Play,
  Plus,
  Search,
  Sparkles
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
import { TabsIndicator, TabsList, TabsPanel, TabsRoot, TabsTab } from '@/components/smoothui/tabs'
import { ImageLightbox, type LightboxItem } from '@/components/ImageLightbox'
import { SearchHistoryChips } from '@/components/SearchHistoryChips'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/ui/page-header'
import { EmptyState, Surface } from '@/components/ui/surface'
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
  const detailScrollRef = useRef<HTMLDivElement | null>(null)

  // 进入或切换收藏集详情时独立滚动容器回到顶部
  useEffect(() => {
    if (detail) {
      detailScrollRef.current?.scrollTo({ top: 0 })
    }
  }, [detail?.summary.key])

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

  const detailInQueue = detail ? queue.contains(collectionQueueKey(detail.summary)) : false
  const currentVideo = videoItems[activeVideoIdx] ?? videoItems[0] ?? null

  return (
    <div className="relative h-full overflow-hidden">
      {/* 搜索结果列表：独立滚动容器，进入详情时隐藏以保留滚动位置 */}
      <div
        aria-hidden={Boolean(detail)}
        className={cn('h-full overflow-y-auto', detail ? 'hidden' : 'block')}
      >
        <div className="page-container max-w-[1240px]">
          <PageHeader
            eyebrow="Collection Archive"
            icon={<Sparkles className="size-5" />}
            title="收藏集"
          />

          <Surface className="flex flex-col gap-3 p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <form
                className="relative min-w-[220px] flex-1"
                onSubmit={(e) => {
                  e.preventDefault()
                  void handleSearch()
                }}
              >
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="输入收藏集关键词，例如 初音未来、明日方舟、原神…"
                  className="pl-9"
                />
              </form>

              <Button size="sm" variant="primary" loading={searching} onClick={() => void handleSearch()}>
                <Search className="size-4" />
                搜索
              </Button>

              <label className="mx-1 flex cursor-pointer items-center gap-2 rounded-full border border-border/70 bg-muted/40 px-3 py-1.5 text-[11px] text-foreground">
                <Checkbox checked={onlyCollections} onCheckedChange={setOnlyCollections} />
                <span>仅看收藏集</span>
              </label>

              {selectableVisible.length > 0 && (
                <>
                  <Button size="sm" variant="secondary" onClick={handleToggleAll}>
                    {selectableVisible.every((s) => selectedKeys.has(s.key)) ? '取消全选' : '全选'}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={selectedKeys.size === 0}
                    onClick={handleAddSelected}
                  >
                    <Plus className="size-4" />
                    加入队列
                    {selectedKeys.size > 0 && (
                      <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary tabular-nums">
                        {selectedKeys.size}
                      </span>
                    )}
                  </Button>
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
          </Surface>

          {loadingDetail && (
            <div className="flex items-center gap-2 px-1 text-[11px] text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" />
              正在读取收藏集详情…
            </div>
          )}

          {visibleResults.length === 0 ? (
            <EmptyState
              icon={<Sparkles className="size-6" />}
              title={
                results.length > 0
                  ? '当前结果里没有可下载的收藏集'
                  : '输入关键词搜索 B 站收藏集'
              }
              description={
                results.length > 0
                  ? '取消勾选「仅看收藏集」可查看装扮结果。'
                  : '无需登录即可搜索，支持静态卡片与动态视频预览。'
              }
            />
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-4">
              {visibleResults.map((item) => {
                const checked = selectedKeys.has(item.key)
                const isDone = downloadedKeys.has(item.key)
                const inQ = queue.contains(collectionQueueKey(item))

                return (
                  <div
                    key={item.key}
                    onClick={() => void handleOpenDetail(item)}
                    className={cn(
                      'group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-card shadow-card shadow-black/[0.03] transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-float',
                      checked ? 'border-primary ring-2 ring-primary/25' : 'border-border/80'
                    )}
                  >
                    {item.isCollection && (
                      <div onClick={(e) => e.stopPropagation()} className="absolute top-2 left-2 z-10">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(v) => toggleSelect(item.key, v)}
                          aria-label={`选择 ${item.name}`}
                          className="size-[18px] rounded-md border-white/70 bg-white/90 shadow-sm data-unchecked:border-white/70 data-unchecked:bg-white/90"
                        />
                      </div>
                    )}

                    <div className="pointer-events-none absolute top-2 right-2 left-2 z-10 flex flex-wrap items-center justify-end gap-1">
                      <span className="rounded-full border border-white/25 bg-black/45 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur">
                        {item.categoryName}
                      </span>
                      {isDone && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-black/55 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur">
                          <Check className="size-3 text-emerald-400" />
                          已下载
                        </span>
                      )}
                      {inQ && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-black/55 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur">
                          <Clock className="size-3 text-sky-300" />
                          队列中
                        </span>
                      )}
                    </div>

                    <div className="aspect-[3/4] w-full overflow-hidden bg-muted/40">
                      {item.imageCover ? (
                        <img
                          src={item.imageCover}
                          alt={item.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                          draggable={false}
                        />
                      ) : (
                        <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
                          无封面
                        </div>
                      )}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex translate-y-3 items-center justify-between bg-gradient-to-t from-black/65 to-transparent px-3 pt-6 pb-2.5 opacity-0 transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100">
                        <span className="text-[11px] font-medium text-white">
                          {item.isCollection ? '查看详情' : '普通装扮'}
                        </span>
                        <ArrowRight className="size-4 text-white" />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1 border-t border-border/60 p-3">
                      <div
                        title={item.name}
                        className="line-clamp-2 min-h-[2.5rem] text-xs leading-snug font-semibold"
                      >
                        {item.name}
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                        <span className="font-medium text-primary">
                          {item.salePriceYuan !== null ? `¥${item.salePriceYuan}` : '暂无价格'}
                        </span>
                        {item.dlcLotteryId && (
                          <span className="font-mono text-[10px]">#{item.dlcLotteryId}</span>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* 收藏集详情：独立滚动容器，进入时始终位于顶部 */}
      {detail && (
        <div ref={detailScrollRef} className="h-full overflow-y-auto">
          <div className="page-container max-w-[1240px]">
            <Surface className="relative overflow-hidden">
              {detail.summary.imageCover && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-15 blur-2xl"
                  style={{
                    backgroundImage: `url(${detail.summary.imageCover})`,
                    backgroundPosition: 'center',
                    backgroundSize: 'cover'
                  }}
                />
              )}
              <div className="relative flex flex-wrap items-start justify-between gap-4 p-5">
                <div className="flex min-w-0 items-center gap-4">
                  <Button
                    size="icon"
                    variant="secondary"
                    onClick={() => setDetail(null)}
                    title="返回搜索结果"
                  >
                    <ArrowLeft className="size-4" />
                  </Button>

                  {detail.summary.imageCover && (
                    <img
                      src={detail.summary.imageCover}
                      alt={detail.summary.name}
                      referrerPolicy="no-referrer"
                      className="h-[72px] w-[54px] shrink-0 rounded-xl border border-border/70 object-cover shadow-sm"
                      draggable={false}
                    />
                  )}

                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-xl font-semibold tracking-tight">
                        {detail.summary.name || detail.collection.name}
                      </h2>
                      {detailDownloaded && (
                        <Badge variant="success" size="sm">
                          已下载
                        </Badge>
                      )}
                    </div>
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <ImageIcon className="size-3" />
                        {imageItems.length} 张静态卡片
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Film className="size-3" />
                        {videoItems.length} 个动态视频
                      </span>
                      {detail.summary.salePriceYuan !== null && (
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">
                          ¥{detail.summary.salePriceYuan}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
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
                    {detailInQueue ? <Check className="size-4" /> : <Plus className="size-4" />}
                    {detailInQueue ? '已在队列' : '加入下载'}
                  </Button>

                  {imageItems.length > 0 && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={downloading}
                      onClick={() => void handleDownloadDetail('image')}
                    >
                      <ImageIcon className="size-4" />
                      下载图片
                    </Button>
                  )}

                  {videoItems.length > 0 && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={downloading}
                      onClick={() => void handleDownloadDetail('video')}
                    >
                      <Film className="size-4" />
                      下载视频
                    </Button>
                  )}

                  <Button
                    size="sm"
                    variant="primary"
                    loading={downloading}
                    disabled={imageItems.length === 0 && videoItems.length === 0}
                    onClick={() => void handleDownloadDetail('both')}
                  >
                    <Download className="size-4" />
                    全部下载
                  </Button>

                  {detailDownloaded && downloadDir && (
                    <Button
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
                    </Button>
                  )}
                </div>
              </div>

              {downloading && (
                <div className="relative border-t border-border/70 px-5 py-3">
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

            <TabsRoot value={detailTab} onValueChange={(v) => setDetailTab(v as 'image' | 'video')}>
              <TabsList variant="pill" className="mb-1">
                <TabsTab value="image">静态图片 ({imageItems.length})</TabsTab>
                <TabsTab value="video">动态视频 ({videoItems.length})</TabsTab>
                <TabsIndicator />
              </TabsList>

              <TabsPanel value="image">
                {imageItems.length === 0 ? (
                  <EmptyState
                    icon={<ImageIcon className="size-6" />}
                    title="该收藏集没有静态卡片图片"
                  />
                ) : (
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
                    {imageItems.map((item, idx) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setLightboxIdx(idx)}
                        className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-border/80 bg-card text-left shadow-card shadow-black/[0.03] transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-float"
                      >
                        <div className="relative aspect-[3/4] w-full overflow-hidden bg-muted/40">
                          <img
                            src={item.url}
                            alt={item.name}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                            draggable={false}
                          />
                          <span className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-all duration-200 group-hover:bg-black/25 group-hover:opacity-100">
                            <span className="flex size-9 items-center justify-center rounded-full bg-black/55 text-white shadow-sm backdrop-blur">
                              <Eye className="size-4" />
                            </span>
                          </span>
                        </div>
                        <div className="truncate border-t border-border/60 px-3 py-2 text-[11px] font-medium">
                          {item.name}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </TabsPanel>

              <TabsPanel value="video">
                {videoItems.length === 0 ? (
                  <EmptyState icon={<Film className="size-6" />} title="该收藏集不包含动态视频" />
                ) : (
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start">
                    {/* 左侧原生 HTML5 播放器：尺寸随视口高度收敛，避免竖向视频撑满 */}
                    <Surface className="mx-auto flex w-full max-w-[520px] flex-col gap-3 p-3.5 lg:sticky lg:top-4 lg:max-w-none">
                      <div className="flex w-full justify-center overflow-hidden rounded-2xl bg-black p-1 ring-1 ring-black/20">
                        <div className="flex aspect-[3/4] w-full max-w-[45vh] items-center justify-center">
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
                              className="size-full rounded-xl object-contain"
                            />
                          )}
                        </div>
                      </div>
                      {currentVideo && (
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-medium">{currentVideo.name}</span>
                          <span className="shrink-0 text-muted-foreground tabular-nums">
                            {activeVideoIdx + 1} / {videoItems.length}
                          </span>
                        </div>
                      )}
                    </Surface>

                    {/* 右侧视频选择网格：按可用宽度自动决定列数 */}
                    <div className="grid max-h-[60vh] grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-2.5 overflow-y-auto pr-1">
                      {videoItems.map((vid, idx) => {
                        const isActive = idx === activeVideoIdx
                        return (
                          <button
                            key={vid.key}
                            type="button"
                            onClick={() => setActiveVideoIdx(idx)}
                            className={cn(
                              'group flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-card text-left transition-all duration-200',
                              isActive
                                ? 'border-primary shadow-card ring-2 ring-primary/25'
                                : 'border-border/80 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-float'
                            )}
                          >
                            <div className="relative aspect-[3/4] w-full overflow-hidden bg-muted/40">
                              {vid.poster ? (
                                <img
                                  src={vid.poster}
                                  alt={vid.name}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                                  draggable={false}
                                />
                              ) : (
                                <div className="flex size-full items-center justify-center text-muted-foreground">
                                  <Film className="size-6" />
                                </div>
                              )}
                              <div className="pointer-events-none absolute right-2 bottom-2 flex size-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur">
                                <Play className="size-3.5 fill-current" />
                              </div>
                            </div>
                            <div className="truncate border-t border-border/60 px-2.5 py-2 text-[11px] font-medium">
                              {vid.name}
                            </div>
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
        </div>
      )}
    </div>
  )
}
