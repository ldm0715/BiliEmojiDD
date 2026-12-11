import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Loader2, Plus, Radio, RefreshCw, Search, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import type { ConfigSnapshot, EmotePackage, LiveEmotePack } from '@shared/types'
import { AvatarFallback, AvatarImage, AvatarRoot } from '@/components/smoothui/avatar'
import Badge from '@/components/smoothui/badge'
import Checkbox from '@/components/smoothui/checkbox'
import Input from '@/components/smoothui/input'
import SmoothButton from '@/components/smoothui/smooth-button'
import { TabsIndicator, TabsList, TabsPanel, TabsRoot, TabsTab } from '@/components/smoothui/tabs'
import { EmojiDetailPanel } from '@/components/EmojiDetailPanel'
import { EmoteGrid, type EmoteTile } from '@/components/EmoteGrid'
import { PaginationBar } from '@/components/PaginationBar'
import { SearchHistoryChips } from '@/components/SearchHistoryChips'
import {
  liveQueueKey,
  packageQueueKey,
  type DownloadQueueActions
} from '@/hooks/useDownloadQueue'
import { errorMessage } from '@/lib/format'
import { cn } from '@/lib/utils'

interface EmojiPageProps {
  snapshot: ConfigSnapshot | null
  queue: DownloadQueueActions
  onGoSetting: () => void
}

const PAGE_SIZE = 40

type EmojiTab = 'all' | 'id' | 'live'

export function EmojiPage({ snapshot, queue, onGoSetting }: EmojiPageProps) {
  const [tab, setTab] = useState<EmojiTab>('all')

  // ---- Tab 1: 全部表情包 ----
  const [allPackages, setAllPackages] = useState<EmotePackage[]>([])
  const [loadingAll, setLoadingAll] = useState(false)
  const [filterText, setFilterText] = useState('')
  const [filterHistory, setFilterHistory] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [downloadedSet, setDownloadedSet] = useState<Set<number>>(new Set())
  const [detailPkg, setDetailPkg] = useState<EmotePackage | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const loadedCookieRef = useRef<string>('')

  // ---- Tab 2: 按 ID 查询 ----
  const [idQuery, setIdQuery] = useState('')
  const [idHistory, setIdHistory] = useState<string[]>([])
  const [loadingId, setLoadingId] = useState(false)
  const [queriedPkg, setQueriedPkg] = useState<EmotePackage | null>(null)

  // ---- Tab 3: 直播间专属表情 ----
  const [roomQuery, setRoomQuery] = useState('')
  const [roomHistory, setRoomHistory] = useState<string[]>([])
  const [loadingLive, setLoadingLive] = useState(false)
  const [livePack, setLivePack] = useState<LiveEmotePack | null>(null)
  const [liveDownloaded, setLiveDownloaded] = useState(false)
  const [liveDownloading, setLiveDownloading] = useState(false)

  const hasCookie = Boolean(snapshot?.config.cookie)
  const downloadDir = snapshot?.config.downloadDir

  // 初始化搜索历史
  useEffect(() => {
    void window.api.listSearchHistory('emoji_filter').then(setFilterHistory).catch(() => undefined)
    void window.api.listSearchHistory('emoji_id').then(setIdHistory).catch(() => undefined)
    void window.api.listSearchHistory('live_room').then(setRoomHistory).catch(() => undefined)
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

  // 有 Cookie 且未加载当前账号数据时自动静默加载一次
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

  const filteredPackages = useMemo(() => {
    const kw = filterText.trim().toLowerCase()
    if (!kw) return allPackages
    return allPackages.filter(
      (pkg) => pkg.text.toLowerCase().includes(kw) || String(pkg.id).includes(kw)
    )
  }, [allPackages, filterText])

  const totalPages = Math.max(1, Math.ceil(filteredPackages.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pageItems = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE
    return filteredPackages.slice(start, start + PAGE_SIZE)
  }, [filteredPackages, currentPage])

  // 检测当前页表情包是否已下载
  useEffect(() => {
    if (pageItems.length === 0) return
    let cancelled = false
    void window.api
      .checkDownloaded(pageItems.map((p) => ({ kind: 'pkg' as const, id: p.id, text: p.text })))
      .then((flags) => {
        if (cancelled) return
        setDownloadedSet((prev) => {
          const next = new Set(prev)
          pageItems.forEach((p, idx) => {
            if (flags[idx]) next.add(p.id)
            else next.delete(p.id)
          })
          return next
        })
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [pageItems])

  const handleOpenPackageDetail = async (pkg: EmotePackage): Promise<void> => {
    setLoadingDetail(true)
    try {
      const full = await window.api.getCertainEmoji(pkg.id)
      setDetailPkg(full)
    } catch (err) {
      toast.error(errorMessage(err, `读取表情包 ${pkg.id} 详情失败`))
    } finally {
      setLoadingDetail(false)
    }
  }

  const toggleSelectId = (id: number, checked: boolean): void => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const handleSelectPageAll = (): void => {
    const allSelected = pageItems.every((p) => selectedIds.has(p.id))
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const p of pageItems) {
        if (allSelected) next.delete(p.id)
        else next.add(p.id)
      }
      return next
    })
  }

  const handleAddSelectedToQueue = (): void => {
    const chosen = allPackages.filter((p) => selectedIds.has(p.id))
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

  // ---- 按 ID 查询 ----
  const handleQueryById = async (override?: string): Promise<void> => {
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
      setQueriedPkg(pkg)
      const nextHist = await window.api.addSearchHistory('emoji_id', raw).catch(() => null)
      if (nextHist) setIdHistory(nextHist)
    } catch (err) {
      toast.error(errorMessage(err, `查询表情包 ${id} 失败`))
    } finally {
      setLoadingId(false)
    }
  }

  // ---- 直播间专属表情 ----
  const handleFetchLive = async (override?: string): Promise<void> => {
    const raw = (override ?? roomQuery).trim()
    if (!raw || !/^\d+$/.test(raw)) {
      toast.warning('请输入正确的直播间房间号（纯数字）')
      return
    }
    setRoomQuery(raw)
    setLoadingLive(true)
    try {
      const pack = await window.api.getLiveEmotes(raw)
      setLivePack(pack)
      const nextHist = await window.api.addSearchHistory('live_room', raw).catch(() => null)
      if (nextHist) setRoomHistory(nextHist)
      const [exists] = await window.api
        .checkDownloaded([{ kind: 'live', roomId: pack.roomId, roomName: pack.roomName }])
        .catch(() => [false])
      setLiveDownloaded(Boolean(exists))
    } catch (err) {
      toast.error(errorMessage(err, '获取直播间表情失败'))
    } finally {
      setLoadingLive(false)
    }
  }

  const handleDownloadLiveNow = async (): Promise<void> => {
    if (!livePack || livePack.emotes.length === 0) return
    setLiveDownloading(true)
    try {
      const report = await window.api.downloadMixedBatch({ livePacks: [livePack] })
      if (report.failed === 0) {
        toast.success(`下载完成：成功 ${report.ok}，跳过 ${report.skipped}`)
        setLiveDownloaded(true)
      } else {
        toast.warning(`部分失败：成功 ${report.ok}，跳过 ${report.skipped}，失败 ${report.failed}`)
      }
    } catch (err) {
      toast.error(errorMessage(err, '下载直播间表情失败'))
    } finally {
      setLiveDownloading(false)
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

  const liveInQueue = livePack ? queue.contains(liveQueueKey(livePack.roomId)) : false

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5 pb-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">表情包</h1>
        <p className="text-sm text-muted-foreground">
          浏览全量官方表情包、按包 ID 精确查询，或获取 B 站直播间专属表情。
        </p>
      </header>

      <TabsRoot value={tab} onValueChange={(v) => setTab(v as EmojiTab)}>
        <TabsList variant="underline" className="mb-4">
          <TabsTab value="all">全部表情包</TabsTab>
          <TabsTab value="id">按 ID 查询</TabsTab>
          <TabsTab value="live">直播间表情</TabsTab>
          <TabsIndicator />
        </TabsList>

        {/* Tab 1: 全部表情包 */}
        <TabsPanel value="all" keepMounted className="space-y-4">
          {detailPkg ? (
            <EmojiDetailPanel
              pkg={detailPkg}
              downloadDir={downloadDir}
              queue={queue}
              onBack={() => setDetailPkg(null)}
            />
          ) : !hasCookie ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-card/60 px-6 py-16 text-center">
              <Sparkles className="size-8 text-muted-foreground" />
              <div className="space-y-1">
                <p className="text-sm font-medium">需要登录 B 站账号才能拉取「全部表情包」</p>
                <p className="text-xs text-muted-foreground">
                  也可以切换到「按 ID 查询」免登录直接查询并下载指定表情包
                </p>
              </div>
              <SmoothButton size="sm" variant="solid" color="accent" onClick={onGoSetting}>
                前往设置登录
              </SmoothButton>
            </div>
          ) : (
            <>
              <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[220px] flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={filterText}
                      onChange={(e) => {
                        setFilterText(e.target.value)
                        setPage(1)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleCommitFilterHistory(filterText)
                      }}
                      placeholder="按表情包名称或 ID 过滤…"
                      className="pl-9"
                    />
                  </div>

                  <SmoothButton
                    size="sm"
                    variant="outline"
                    loading={loadingAll}
                    onClick={() => void loadAllPackages(true)}
                  >
                    <RefreshCw className="size-4" />
                    刷新
                  </SmoothButton>

                  <SmoothButton
                    size="sm"
                    variant="outline"
                    disabled={pageItems.length === 0}
                    onClick={handleSelectPageAll}
                  >
                    {pageItems.length > 0 && pageItems.every((p) => selectedIds.has(p.id))
                      ? '取消本页'
                      : '全选本页'}
                  </SmoothButton>

                  <SmoothButton
                    size="sm"
                    variant="solid"
                    color="accent"
                    disabled={selectedIds.size === 0}
                    onClick={handleAddSelectedToQueue}
                  >
                    <Plus className="size-4" />
                    加入队列 ({selectedIds.size})
                  </SmoothButton>
                </div>

                <SearchHistoryChips
                  items={filterHistory}
                  onSelect={(q) => {
                    setFilterText(q)
                    setPage(1)
                  }}
                  onRemove={(q) =>
                    void window.api
                      .removeSearchHistory('emoji_filter', q)
                      .then(setFilterHistory)
                      .catch(() => undefined)
                  }
                  onClear={() =>
                    void window.api
                      .clearSearchHistory('emoji_filter')
                      .then(setFilterHistory)
                      .catch(() => undefined)
                  }
                />
              </section>

              {loadingAll && allPackages.length === 0 ? (
                <div className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
                  <Loader2 className="size-5 animate-spin" />
                  正在拉取全部表情包…
                </div>
              ) : pageItems.length === 0 ? (
                <div className="rounded-xl border border-dashed bg-card/50 py-14 text-center text-sm text-muted-foreground">
                  没有匹配「{filterText}」的表情包
                </div>
              ) : (
                <>
                  {loadingDetail && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="size-3.5 animate-spin" />
                      正在读取表情包详情…
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                    {pageItems.map((pkg) => {
                      const checked = selectedIds.has(pkg.id)
                      const isDone = downloadedSet.has(pkg.id)
                      const inQ = queue.contains(packageQueueKey(pkg.id))

                      return (
                        <div
                          key={pkg.id}
                          onClick={() => void handleOpenPackageDetail(pkg)}
                          className={cn(
                            'group relative flex cursor-pointer flex-col items-center gap-2.5 rounded-xl border bg-card p-3.5 transition-all hover:border-primary/40 hover:bg-accent/40 hover:shadow-xs',
                            checked && 'border-primary bg-primary/5'
                          )}
                        >
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute top-2.5 left-2.5 z-10"
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(v) => toggleSelectId(pkg.id, v)}
                              aria-label={`选择 ${pkg.text}`}
                            />
                          </div>

                          <div className="pointer-events-none absolute top-2.5 right-2.5 flex flex-col items-end gap-1">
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

                          <div className="relative mt-3 flex size-20 items-center justify-center rounded-xl bg-muted/40 p-2">
                            {pkg.url ? (
                              <img
                                src={pkg.url}
                                alt={pkg.text}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="max-h-full max-w-full object-contain transition-transform duration-150 group-hover:scale-105"
                                draggable={false}
                              />
                            ) : (
                              <span className="text-xs text-muted-foreground">无封面</span>
                            )}
                            {pkg.hasGif && (
                              <Badge
                                variant="default"
                                size="sm"
                                className="pointer-events-none absolute -bottom-1 -left-1"
                              >
                                GIF
                              </Badge>
                            )}
                          </div>

                          <div className="w-full space-y-0.5 text-center">
                            <div className="truncate text-sm font-medium">{pkg.text}</div>
                            <div className="text-[11px] text-muted-foreground tabular-nums">
                              ID {pkg.id}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  <PaginationBar
                    page={currentPage}
                    totalPages={totalPages}
                    totalItems={filteredPackages.length}
                    onPageChange={setPage}
                  />
                </>
              )}
            </>
          )}
        </TabsPanel>

        {/* Tab 2: 按 ID 查询 */}
        <TabsPanel value="id" keepMounted className="space-y-4">
          <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={idQuery}
                onChange={(e) => setIdQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleQueryById()
                }}
                placeholder="输入表情包 ID（例如 1、451、1925）"
                className="w-72 font-mono"
              />
              <SmoothButton
                size="sm"
                variant="solid"
                color="accent"
                loading={loadingId}
                onClick={() => void handleQueryById()}
              >
                <Search className="size-4" />
                查询
              </SmoothButton>
            </div>

            <SearchHistoryChips
              items={idHistory}
              onSelect={(q) => void handleQueryById(q)}
              onRemove={(q) =>
                void window.api
                  .removeSearchHistory('emoji_id', q)
                  .then(setIdHistory)
                  .catch(() => undefined)
              }
              onClear={() =>
                void window.api
                  .clearSearchHistory('emoji_id')
                  .then(setIdHistory)
                  .catch(() => undefined)
              }
            />
          </section>

          {queriedPkg ? (
            <EmojiDetailPanel pkg={queriedPkg} downloadDir={downloadDir} queue={queue} />
          ) : (
            <div className="rounded-xl border border-dashed bg-card/50 py-14 text-center text-sm text-muted-foreground">
              输入 B 站表情包数字 ID 即可免登录预览并下载完整表情
            </div>
          )}
        </TabsPanel>

        {/* Tab 3: 直播间专属表情 */}
        <TabsPanel value="live" keepMounted className="space-y-4">
          <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={roomQuery}
                onChange={(e) => setRoomQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleFetchLive()
                }}
                placeholder="输入直播间房间号（例如 5236391）"
                className="w-72 font-mono"
              />
              <SmoothButton
                size="sm"
                variant="solid"
                color="accent"
                loading={loadingLive}
                onClick={() => void handleFetchLive()}
              >
                <Radio className="size-4" />
                获取
              </SmoothButton>
            </div>

            <SearchHistoryChips
              items={roomHistory}
              onSelect={(q) => void handleFetchLive(q)}
              onRemove={(q) =>
                void window.api
                  .removeSearchHistory('live_room', q)
                  .then(setRoomHistory)
                  .catch(() => undefined)
              }
              onClear={() =>
                void window.api
                  .clearSearchHistory('live_room')
                  .then(setRoomHistory)
                  .catch(() => undefined)
              }
            />
          </section>

          {livePack ? (
            <div className="flex flex-col gap-4">
              <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-5">
                <div className="flex min-w-0 items-center gap-3.5">
                  {livePack.anchorFace ? (
                    <AvatarRoot size="lg">
                      <AvatarImage
                        src={livePack.anchorFace}
                        alt={livePack.roomName}
                        referrerPolicy="no-referrer"
                      />
                      <AvatarFallback>{livePack.roomName.slice(0, 1)}</AvatarFallback>
                    </AvatarRoot>
                  ) : (
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                      <Radio className="size-5" />
                    </div>
                  )}

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-base font-semibold">{livePack.roomName}</h2>
                      {liveDownloaded && (
                        <Badge variant="success" size="sm">
                          已下载
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      房间号: {livePack.roomId} ·{' '}
                      {livePack.emotes.length > 0
                        ? `${livePack.emotes.length} 个专属表情`
                        : '该直播间没有专属表情'}
                    </p>
                  </div>
                </div>

                {livePack.emotes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <SmoothButton
                      size="sm"
                      variant="outline"
                      disabled={liveInQueue}
                      onClick={() => {
                        if (queue.addLivePack(livePack)) {
                          toast.success(`已将「${livePack.roomName}」加入下载队列`)
                        }
                      }}
                    >
                      {liveInQueue ? <Check className="size-4" /> : <Plus className="size-4" />}
                      {liveInQueue ? '已在队列' : '加入下载'}
                    </SmoothButton>

                    <SmoothButton
                      size="sm"
                      variant="solid"
                      color="accent"
                      loading={liveDownloading}
                      onClick={() => void handleDownloadLiveNow()}
                    >
                      立即下载
                    </SmoothButton>
                  </div>
                )}
              </section>

              <section className="rounded-xl border bg-card/60 p-4">
                <EmoteGrid items={liveTiles} emptyText="该直播间没有专属表情" />
              </section>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed bg-card/50 py-14 text-center text-sm text-muted-foreground">
              尚未获取直播间表情（接口需要登录 Cookie，过滤后仅展示该房间的专属表情）
            </div>
          )}
        </TabsPanel>
      </TabsRoot>
    </div>
  )
}
