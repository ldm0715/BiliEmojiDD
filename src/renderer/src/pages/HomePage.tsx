import type { AppPage, ConfigSnapshot } from '@shared/types'
import {
  ArrowRight,
  Download,
  Settings,
  Smile,
  Sparkles,
  type LucideIcon
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { queueItemCover, queueItemTitle, type QueueItem } from '@/hooks/useDownloadQueue'
import { cn } from '@/lib/utils'

interface HomePageProps {
  onNavigate: (page: AppPage) => void
  snapshot: ConfigSnapshot | null
  queueItems: QueueItem[]
}

const QUICK_ENTRIES: Array<{
  page: AppPage
  title: string
  description: string
  icon: LucideIcon
  emoji: string
  accent: string
}> = [
  {
    page: 'emoji',
    title: '表情包',
    description: '全量表情包检索、按 ID 查询、直播间专属表情',
    icon: Smile,
    emoji: '😀',
    accent: 'from-primary/14 to-primary/5 text-primary'
  },
  {
    page: 'dress',
    title: '收藏集',
    description: '搜索 B 站收藏集与装扮，静态卡片与动态视频',
    icon: Sparkles,
    emoji: '✨',
    accent: 'from-brand-blue/14 to-brand-blue/5 text-brand-blue'
  },
  {
    page: 'download',
    title: '下载队列',
    description: '统一管理待下载内容，批量并发落盘',
    icon: Download,
    emoji: '📥',
    accent: 'from-amber/16 to-amber/5 text-amber-ink'
  },
  {
    page: 'setting',
    title: '设置',
    description: '账号登录、下载目录、并发与网络代理',
    icon: Settings,
    emoji: '⚙️',
    accent: 'from-green/14 to-green/5 text-green-ink'
  }
]

const STICKERS = [
  { emoji: '😀', rotate: '-7deg', accent: 'from-primary/20 to-primary/5' },
  { emoji: '🎉', rotate: '5deg', accent: 'from-brand-blue/20 to-brand-blue/5' },
  { emoji: '🐱', rotate: '4deg', accent: 'from-amber/25 to-amber/5' },
  { emoji: '💖', rotate: '-5deg', accent: 'from-primary/18 to-brand-blue/10' }
]

export function HomePage({ onNavigate, snapshot, queueItems }: HomePageProps) {
  const previewItems = queueItems.slice(0, 6)
  const extraCount = Math.max(0, queueItems.length - previewItems.length)
  const hasCookie = Boolean(snapshot?.config.cookie)

  return (
    <div className="page-container max-w-[1240px]">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-border/70 bg-card shadow-card">
        <div className="pointer-events-none absolute -top-28 -right-10 size-80 rounded-full bg-primary/12 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-36 left-1/3 size-72 rounded-full bg-brand-blue/10 blur-3xl" />

        <div className="relative grid items-center gap-10 p-7 lg:grid-cols-[1.1fr_0.9fr] lg:p-9">
          <div className="min-w-0 space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-border/70 px-2.5 py-1 text-[10px] tracking-wider text-muted-foreground uppercase">
                Bilibili Sticker Studio
              </span>
            </div>

            <div className="space-y-2.5">
              <h1 className="text-[32px] leading-[1.16] font-bold tracking-tight text-foreground sm:text-[36px]">
                把喜欢的表情，
                <br />
                收进自己的收藏册
              </h1>
              <p className="max-w-lg text-[13px] leading-relaxed text-muted-foreground">
                全量表情包、直播间专属表情、收藏集静动态卡片，一次检索、预览、批量下载。
                动图还能直接复制到剪贴板。
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                size="lg"
                variant="primary"
                onClick={() => onNavigate(hasCookie ? 'emoji' : 'setting')}
              >
                {hasCookie ? '开始逛表情包' : '先登录 B 站账号'}
                <ArrowRight className="size-4" />
              </Button>
              <Button size="lg" variant="secondary" onClick={() => onNavigate('dress')}>
                <Sparkles className="size-4" />
                搜索收藏集
              </Button>
            </div>
          </div>

          {/* Sticker collage */}
          <div className="relative mx-auto hidden h-[280px] w-full max-w-[380px] lg:block">
            <div className="absolute top-2 left-2 grid grid-cols-2 gap-3">
              {STICKERS.map((sticker, idx) => (
                <div
                  key={sticker.emoji}
                  className={cn(
                    'sticker-stage flex size-[112px] items-center justify-center rounded-3xl bg-gradient-to-br shadow-float ring-1 ring-border/70',
                    sticker.accent,
                    idx % 2 === 0 ? 'translate-y-2' : '-translate-y-2'
                  )}
                  style={{ transform: `rotate(${sticker.rotate})` }}
                >
                  <span className="text-[44px] leading-none drop-shadow-sm">{sticker.emoji}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Quick entries */}
      <section className="space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold tracking-tight">快速入口</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">常用功能一览，点击直接进入</p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {QUICK_ENTRIES.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.page}
                type="button"
                onClick={() => onNavigate(item.page)}
                className="group relative flex cursor-pointer items-center gap-4 overflow-hidden rounded-2xl border border-border/80 bg-card p-4 text-left shadow-card shadow-black/[0.03] transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-float"
              >
                <span
                  className={cn(
                    'flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ring-1 ring-border/50',
                    item.accent
                  )}
                >
                  <Icon className="size-5" />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">{item.title}</span>
                    <span className="rounded-full bg-muted/70 px-1.5 py-0.5 text-[9px] text-muted-foreground">
                      {item.page === 'download' && queueItems.length > 0
                        ? `${queueItems.length} 项`
                        : '进入'}
                    </span>
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                    {item.description}
                  </span>
                </span>

                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-1 -bottom-3 text-[52px] leading-none opacity-10 transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6"
                >
                  {item.emoji}
                </span>
                <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-primary" />
              </button>
            )
          })}
        </div>
      </section>

      {/* Queue preview */}
      {queueItems.length > 0 && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border/80 bg-card p-4 shadow-card shadow-black/[0.03]">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex items-center -space-x-2.5">
              {previewItems.map((item) => {
                const cover = queueItemCover(item)
                return (
                  <div
                    key={item.key}
                    title={queueItemTitle(item)}
                    className="sticker-stage flex size-11 items-center justify-center overflow-hidden rounded-xl border-2 border-card shadow-xs"
                  >
                    {cover ? (
                      <img
                        src={cover}
                        alt={queueItemTitle(item)}
                        referrerPolicy="no-referrer"
                        className="size-full object-cover"
                        draggable={false}
                      />
                    ) : (
                      <Download className="size-4 text-muted-foreground" />
                    )}
                  </div>
                )
              })}
              {extraCount > 0 && (
                <div className="flex size-11 items-center justify-center rounded-xl border-2 border-card bg-muted text-[11px] font-semibold text-muted-foreground tabular-nums">
                  +{extraCount}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold">队列中有 {queueItems.length} 个待下载项</div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                全部下载成功的项目会自动移出队列
              </div>
            </div>
          </div>

          <Button size="sm" variant="secondary" onClick={() => onNavigate('download')}>
            查看队列
            <ArrowRight className="size-3.5" />
          </Button>
        </section>
      )}
    </div>
  )
}
