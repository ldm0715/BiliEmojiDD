import { Fragment, type ReactNode } from 'react'
import { ArrowRight, Calendar, Download, ExternalLink, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import type { UpdateCheckResult } from '@shared/types'
import Badge from '@/components/smoothui/badge'
import Dialog from '@/components/smoothui/dialog'
import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/format'

interface UpdateDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  update: UpdateCheckResult | null
}

function formatReleaseDate(iso: string | null): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * 轻量内联 Markdown 渲染（支持加粗、行内代码与链接），避免引入重型 Markdown 解析依赖。
 */
function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = []
  const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)]+\))/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  let keyIdx = 0

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(<Fragment key={keyIdx++}>{text.slice(lastIndex, match.index)}</Fragment>)
    }
    const token = match[0]
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={keyIdx++} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>
      )
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={keyIdx++}
          className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground"
        >
          {token.slice(1, -1)}
        </code>
      )
    } else {
      const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/.exec(token)
      if (linkMatch) {
        const [, label, href] = linkMatch
        nodes.push(
          <button
            key={keyIdx++}
            type="button"
            onClick={() => void window.api.openExternal(href).catch(() => undefined)}
            className="cursor-pointer text-primary underline-offset-2 hover:underline"
          >
            {label}
          </button>
        )
      } else {
        nodes.push(<Fragment key={keyIdx++}>{token}</Fragment>)
      }
    }
    lastIndex = match.index + token.length
  }

  if (lastIndex < text.length) {
    nodes.push(<Fragment key={keyIdx++}>{text.slice(lastIndex)}</Fragment>)
  }
  return nodes
}

/**
 * 将 GitHub Release Notes 文本渲染为结构化段落、标题与列表。
 */
function ReleaseNotesBody({ notes }: { notes: string }) {
  const trimmed = notes.trim()
  if (!trimmed) {
    return <p className="text-xs text-muted-foreground">该版本未填写更新说明。</p>
  }

  const lines = trimmed.split(/\r?\n/)
  const blocks: ReactNode[] = []
  let listItems: string[] = []
  let keyIdx = 0

  const flushList = (): void => {
    if (listItems.length === 0) return
    const items = listItems
    listItems = []
    blocks.push(
      <ul key={`ul-${keyIdx++}`} className="space-y-1 pl-4 text-xs leading-relaxed text-foreground/90">
        {items.map((item, idx) => (
          <li key={idx} className="list-disc marker:text-primary/70">
            {renderInline(item)}
          </li>
        ))}
      </ul>
    )
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) {
      flushList()
      continue
    }
    const headingMatch = /^#{1,4}\s+(.+)$/.exec(line)
    if (headingMatch) {
      flushList()
      blocks.push(
        <div
          key={`h-${keyIdx++}`}
          className="pt-1.5 text-xs font-semibold tracking-tight text-foreground first:pt-0"
        >
          {renderInline(headingMatch[1])}
        </div>
      )
      continue
    }
    const bulletMatch = /^[-*+]\s+(.+)$/.exec(line)
    if (bulletMatch) {
      listItems.push(bulletMatch[1])
      continue
    }
    flushList()
    blocks.push(
      <p key={`p-${keyIdx++}`} className="text-xs leading-relaxed text-muted-foreground">
        {renderInline(line)}
      </p>
    )
  }
  flushList()

  return <div className="space-y-1.5">{blocks}</div>
}

/**
 * 发现新版本弹窗：汇总展示当前版本之后所有尚未更新的 Release 变更日志，支持一键直链下载或前往 Release 页。
 */
export function UpdateDialog({ open, onOpenChange, update }: UpdateDialogProps) {
  if (!update) return null

  const releases =
    update.releases.length > 0
      ? update.releases
      : [
          {
            version: update.latestVersion,
            name: `v${update.latestVersion}`,
            releaseUrl: update.releaseUrl,
            downloadUrl: update.downloadUrl,
            notes: update.releaseNotes,
            publishedAt: update.publishedAt
          }
        ]

  const handleOpenExternal = async (url: string, label: string): Promise<void> => {
    try {
      await window.api.openExternal(url)
    } catch (err) {
      toast.error(errorMessage(err, `打开${label}失败`))
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="发现新版本"
      description={
        releases.length > 1
          ? `距离当前版本已累计 ${releases.length} 个新版本，以下汇总全部未更新内容`
          : '已检测到新的正式发布版本'
      }
      className="sm:max-w-xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void handleOpenExternal(update.releaseUrl, '发布页')}
          >
            <ExternalLink className="size-3.5" />
            前往 GitHub Releases
          </Button>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => onOpenChange(false)}>
              稍后提醒
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => void handleOpenExternal(update.downloadUrl, '下载链接')}
            >
              <Download className="size-3.5" />
              立即下载 v{update.latestVersion}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        {/* 版本对比条 */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/75 bg-muted/35 px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs">
            <Sparkles className="size-4 text-primary" />
            <span className="font-mono text-muted-foreground tabular-nums">
              v{update.currentVersion}
            </span>
            <ArrowRight className="size-3.5 text-muted-foreground/70" />
            <Badge variant="default" size="sm" className="font-mono tabular-nums">
              v{update.latestVersion}
            </Badge>
          </div>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            共 {releases.length} 个版本更新
          </span>
        </div>

        {/* 累计未更新版本变更日志（可独立滚动） */}
        <div className="max-h-[340px] space-y-2.5 overflow-y-auto pr-1">
          {releases.map((rel, idx) => {
            const dateText = formatReleaseDate(rel.publishedAt)
            return (
              <section
                key={rel.version}
                className="rounded-xl border border-border/70 bg-card/80 p-3.5"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
                      v{rel.version}
                    </span>
                    {idx === 0 && (
                      <Badge variant="success" size="sm">
                        最新
                      </Badge>
                    )}
                    {rel.name && rel.name !== `v${rel.version}` && rel.name !== rel.version && (
                      <span className="truncate text-xs text-muted-foreground">{rel.name}</span>
                    )}
                  </div>
                  {dateText && (
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-muted-foreground tabular-nums">
                      <Calendar className="size-3" />
                      {dateText}
                    </span>
                  )}
                </div>

                <ReleaseNotesBody notes={rel.notes} />
              </section>
            )
          })}
        </div>
      </div>
    </Dialog>
  )
}
