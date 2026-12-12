import { useState } from 'react'
import type { AppPage, ConfigSnapshot } from '@shared/types'
import {
  ArrowRight,
  Download,
  FolderOpen,
  Hash,
  Radio,
  Search,
  Settings,
  Smile,
  Sparkles,
  UserRound
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { queueItemCover, queueItemTitle, type QueueItem } from '@/hooks/useDownloadQueue'
import type { NavigationIntentPayload } from '@/types/navigation'
import { biliThumbUrl, fallbackToOriginalImage } from '@/lib/biliImage'
import { errorMessage, getCookieLight } from '@/lib/format'
import { cn } from '@/lib/utils'

interface HomePageProps {
  onNavigate: (page: AppPage) => void
  onIntent: (intent: NavigationIntentPayload) => void
  snapshot: ConfigSnapshot | null
  queueItems: QueueItem[]
}

/**
 * 桌面级工作台首页：
 * - 万能直达输入栏：输入数字直接查表情包 ID / 直播间，输入关键词直接搜收藏集 / 过滤表情包
 * - 紧凑状态条：账号连接、默认下载目录（一键打开）、待下载队列概览
 * - 4 个功能模块快速入口
 */
export function HomePage({ onNavigate, onIntent, snapshot, queueItems }: HomePageProps) {
  const [quickQuery, setQuickQuery] = useState('')

  const hasCookie = Boolean(snapshot?.config.cookie)
  const account = snapshot?.config.account
  const downloadDir = snapshot?.config.downloadDir
  const cookieLight = getCookieLight(snapshot?.cookieState ?? 'no_cookie')

  const trimmed = quickQuery.trim()
  const isDigits = /^\d+$/.test(trimmed)

  const previewItems = queueItems.slice(0, 6)
  const extraCount = Math.max(0, queueItems.length - previewItems.length)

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

  return (
    <div className="page-container max-w-[1080px]">
      {/* 万能直达搜索框 */}
      <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-foreground">快速开始</h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              输入关键词搜索收藏集或表情包，输入纯数字直接查表情包 ID 或直播间房间号
            </p>
          </div>
          <span className="hidden rounded-md border border-border/70 bg-muted/50 px-2 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
            Ctrl+K 全局唤起
          </span>
        </div>

        <form onSubmit={handleQuickSubmit} className="mt-3.5 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
              placeholder="例如：初音未来 / 1925 / 5236391…"
              className="h-10 w-full rounded-xl border border-border/85 bg-background/70 pr-3 pl-9.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 hover:border-foreground/20 focus:border-primary/50 focus:bg-background focus:ring-2 focus:ring-primary/15"
            />
          </div>

          {trimmed ? (
            isDigits ? (
              <>
                <Button
                  size="md"
                  variant="primary"
                  type="submit"
                >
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
      </section>

      {/* 状态总览条（3 列） */}
      <section className="grid gap-3 md:grid-cols-3">
        {/* 账号状态 */}
        <button
          type="button"
          onClick={() => onNavigate('setting')}
          className="flex cursor-pointer items-center gap-3 rounded-2xl border border-border/75 bg-card p-3.5 text-left transition-colors hover:border-primary/35"
        >
          <span className="relative flex size-10 shrink-0">
            <span className="flex size-full items-center justify-center overflow-hidden rounded-full bg-muted text-muted-foreground ring-1 ring-border/70">
              {account?.face ? (
                <img
                  src={biliThumbUrl(account.face, 128)}
                  alt={account.name}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={(e) => fallbackToOriginalImage(e, account.face)}
                  className="size-full object-cover"
                  draggable={false}
                />
              ) : (
                <UserRound className="size-4" />
              )}
            </span>
            <span
              title={cookieLight.label}
              className={cn(
                'absolute right-0 bottom-0 size-2.5 rounded-full ring-2 ring-card',
                cookieLight.dotStatus === 'online'
                  ? 'bg-success'
                  : cookieLight.dotStatus === 'busy'
                    ? 'bg-destructive'
                    : cookieLight.dotStatus === 'away'
                      ? 'bg-warning'
                      : 'bg-muted-foreground/60'
              )}
            />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] text-muted-foreground">B 站账号</div>
            <div className="truncate text-sm font-semibold text-foreground">
              {account?.name || (hasCookie ? '已登录' : '未登录')}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
              {snapshot?.cookieState === 'invalid'
                ? '登录已失效，点击重新登录'
                : account?.mid
                  ? `UID ${account.mid}`
                  : hasCookie
                    ? '已连接账号'
                    : '点击前往登录'}
            </div>
          </div>
          <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
        </button>

        {/* 下载目录 */}
        <div className="flex items-center gap-3 rounded-2xl border border-border/75 bg-card p-3.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-blue/12 text-brand-blue">
            <FolderOpen className="size-4.5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] text-muted-foreground">默认下载目录</div>
            <div
              title={downloadDir ?? ''}
              className="truncate font-mono text-xs font-medium text-foreground"
            >
              {downloadDir ?? '读取中…'}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              并发 {snapshot?.config.maxWorkers ?? 8} 线程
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

        {/* 下载队列状态 */}
        <button
          type="button"
          onClick={() => onNavigate('download')}
          className="flex cursor-pointer items-center gap-3 rounded-2xl border border-border/75 bg-card p-3.5 text-left transition-colors hover:border-primary/35"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
            <Download className="size-4.5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] text-muted-foreground">待下载队列</div>
            <div className="text-sm font-semibold text-foreground tabular-nums">
              {queueItems.length > 0 ? `${queueItems.length} 个项目等待下载` : '当前队列为空'}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              支持表情包、收藏集、直播间混排
            </div>
          </div>
          <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </section>

      {/* 待下载队列可视化预览（有项时才展示） */}
      {queueItems.length > 0 && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border/75 bg-card px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex items-center -space-x-2">
              {previewItems.map((item) => {
                const cover = queueItemCover(item)
                return (
                  <div
                    key={item.key}
                    title={queueItemTitle(item)}
                    className="sticker-stage flex size-10 items-center justify-center overflow-hidden rounded-lg border-2 border-card shadow-2xs"
                  >
                    {cover ? (
                      <img
                        src={biliThumbUrl(cover, 128)}
                        alt={queueItemTitle(item)}
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={(e) => fallbackToOriginalImage(e, cover)}
                        className="size-full object-cover"
                        draggable={false}
                      />
                    ) : (
                      <Download className="size-3.5 text-muted-foreground" />
                    )}
                  </div>
                )
              })}
              {extraCount > 0 && (
                <div className="flex size-10 items-center justify-center rounded-lg border-2 border-card bg-muted text-[11px] font-semibold text-muted-foreground tabular-nums">
                  +{extraCount}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-foreground">
                队列就绪 · 共 {queueItems.length} 项
              </div>
              <div className="text-[11px] text-muted-foreground">
                下载完成后成功项会自动移出队列
              </div>
            </div>
          </div>

          <Button size="xs" variant="primary" onClick={() => onNavigate('download')}>
            前往批量下载
            <ArrowRight className="size-3.5" />
          </Button>
        </section>
      )}

      {/* 核心功能模块入口 */}
      <section className="grid gap-3 sm:grid-cols-2">
        {[
          {
            page: 'emoji' as AppPage,
            title: '表情包库',
            desc: '全量表情包检索、按 ID 免登录直查、直播间专属表情，支持动图一键复制',
            icon: Smile,
            tone: 'bg-primary/12 text-primary'
          },
          {
            page: 'dress' as AppPage,
            title: '收藏集与装扮',
            desc: '搜索 B 站收藏集，静态卡片画廊看图、动态视频剧场预览与拆分下载',
            icon: Sparkles,
            tone: 'bg-brand-blue/12 text-brand-blue'
          },
          {
            page: 'download' as AppPage,
            title: '下载队列',
            desc: '跨页面收集待下载素材，逐包切换 GIF 选项并多线程并发落盘',
            icon: Download,
            tone: 'bg-amber/15 text-amber-ink'
          },
          {
            page: 'setting' as AppPage,
            title: '偏好设置',
            desc: '扫码 / Cookie 登录管理、默认目录、并发数、代理与磁盘缓存上限',
            icon: Settings,
            tone: 'bg-green/12 text-green-ink'
          }
        ].map((item) => {
          const Icon = item.icon
          return (
            <button
              key={item.page}
              type="button"
              onClick={() => onNavigate(item.page)}
              className="group flex cursor-pointer items-start gap-3.5 rounded-2xl border border-border/75 bg-card p-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-card"
            >
              <span
                className={cn(
                  'flex size-10 shrink-0 items-center justify-center rounded-xl',
                  item.tone
                )}
              >
                <Icon className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground">{item.title}</span>
                  <ArrowRight className="size-4 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-primary" />
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.desc}</p>
              </div>
            </button>
          )
        })}
      </section>
    </div>
  )
}
