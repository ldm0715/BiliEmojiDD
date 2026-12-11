import type { AppPage } from '@shared/types'
import { ArrowRight, Download, Settings, Smile, Sparkles } from 'lucide-react'

interface HomePageProps {
  onNavigate: (page: AppPage) => void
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
    description: '扫码登录 B 站账号、配置下载目录、并发数、代理与更新源',
    icon: Settings
  }
]

export function HomePage({ onNavigate }: HomePageProps) {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <section className="rounded-2xl border bg-card p-6">
        <div className="flex flex-col gap-2">
          <span className="w-fit rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
            Electron + React + SmoothUI 脚手架就绪
          </span>
          <h1 className="text-2xl font-bold tracking-tight">B 站表情包与收藏集下载器</h1>
          <p className="text-sm text-muted-foreground">
            已脱离 PySide6 / QFluentWidgets，进入纯 Web GPU 合成架构。后续将按模块迁移 B 站接口、并发下载器、动图剪贴板与设置页。
          </p>
        </div>
      </section>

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
