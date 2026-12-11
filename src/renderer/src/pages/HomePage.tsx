import type { AppPage, ConfigSnapshot } from '@shared/types'
import { ArrowRight, Download, Settings, Smile, Sparkles } from 'lucide-react'
import Badge, { StatusDot } from '@/components/smoothui/badge'
import SmoothButton from '@/components/smoothui/smooth-button'
import { queueItemCover, queueItemTitle, type QueueItem } from '@/hooks/useDownloadQueue'
import { getCookieLight } from '@/lib/format'

interface HomePageProps {
  onNavigate: (page: AppPage) => void
  snapshot: ConfigSnapshot | null
  queueItems: QueueItem[]
}

const QUICK_ENTRIES: Array<{
  page: AppPage
  title: string
  description: string
  icon: typeof Smile
}> = [
  {
    page: 'emoji',
    title: '表情包',
    description: '浏览全量表情包、按 ID 精确查询、拉取直播间专属表情',
    icon: Smile
  },
  {
    page: 'dress',
    title: '收藏集',
    description: '搜索 B 站收藏集与装扮，支持静态卡片与动态视频预览',
    icon: Sparkles
  },
  {
    page: 'download',
    title: '下载队列',
    description: '统一管理待下载的表情包、收藏集与直播间表情，批量并发落盘',
    icon: Download
  },
  {
    page: 'setting',
    title: '设置',
    description: '扫码登录 B 站账号、配置下载目录、并发数、三档代理与缓存',
    icon: Settings
  }
]

export function HomePage({ onNavigate, snapshot, queueItems }: HomePageProps) {
  const light = getCookieLight(snapshot?.cookieState ?? 'no_cookie')
  const accountName = snapshot?.config.account?.name
  const previewItems = queueItems.slice(0, 4)
  const extraCount = Math.max(0, queueItems.length - previewItems.length)

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 pb-8">
      <section className="rounded-2xl border bg-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={light.badgeVariant} size="md">
                <StatusDot status={light.dotStatus} size="sm" pulse={light.pulse} />
                {light.label}
              </Badge>
              {accountName && (
                <span className="text-xs text-muted-foreground">当前账号：{accountName}</span>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight">B 站表情包与收藏集下载器</h1>
            <p className="text-sm text-muted-foreground">
              支持全量表情包检索、按包 ID 查询、直播间专属表情、收藏集静动态卡片下载与动图剪贴板复制。
            </p>
          </div>

          <SmoothButton
            size="sm"
            variant="solid"
            color="accent"
            onClick={() => onNavigate(snapshot?.config.cookie ? 'emoji' : 'setting')}
          >
            {snapshot?.config.cookie ? '前往表情包' : '去登录账号'}
          </SmoothButton>
        </div>
      </section>

      {/* 下载队列摘要条 */}
      {queueItems.length > 0 && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex items-center -space-x-2">
              {previewItems.map((item) => {
                const cover = queueItemCover(item)
                return (
                  <div
                    key={item.key}
                    title={queueItemTitle(item)}
                    className="flex size-10 items-center justify-center overflow-hidden rounded-lg border-2 border-card bg-muted"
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
                <div className="flex size-10 items-center justify-center rounded-lg border-2 border-card bg-muted text-xs font-semibold text-muted-foreground">
                  +{extraCount}
                </div>
              )}
            </div>

            <div className="space-y-0.5">
              <div className="text-sm font-semibold">下载队列中有 {queueItems.length} 个待下载项</div>
              <div className="text-xs text-muted-foreground">
                点击右侧前往下载页一键批量下载
              </div>
            </div>
          </div>

          <SmoothButton size="sm" variant="outline" onClick={() => onNavigate('download')}>
            查看队列
          </SmoothButton>
        </section>
      )}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {QUICK_ENTRIES.map((item) => {
          const Icon = item.icon
          return (
            <button
              key={item.page}
              type="button"
              onClick={() => onNavigate(item.page)}
              className="group flex flex-col justify-between gap-4 rounded-xl border bg-card p-5 text-left transition-colors hover:border-primary/40 hover:bg-accent/40"
            >
              <div className="flex items-start justify-between">
                <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="size-5" />
                </div>
                <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-foreground" />
              </div>
              <div className="space-y-1">
                <h2 className="font-semibold">{item.title}</h2>
                <p className="text-xs leading-relaxed text-muted-foreground">{item.description}</p>
              </div>
            </button>
          )
        })}
      </section>
    </div>
  )
}
