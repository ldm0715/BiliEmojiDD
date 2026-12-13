import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  EyeOff,
  FolderOpen,
  RotateCcw,
  Sparkles,
  X
} from 'lucide-react'
import { toast } from 'sonner'
import type { UpdateCheckResult, UpdateDownloadProgressEvent } from '@shared/types'
import Badge from '@/components/smoothui/badge'
import Dialog from '@/components/smoothui/dialog'
import { EASE_OUT } from '@/components/smoothui/lib/animation'
import Progress from '@/components/smoothui/progress'
import { Button } from '@/components/ui/button'
import { errorMessage, formatBytes } from '@/lib/format'
import { cn } from '@/lib/utils'

interface UpdateDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  update: UpdateCheckResult | null
  ignoredVersion?: string
  onSkipVersion?: (version: string) => Promise<void> | void
}

const DEFAULT_EXPANDED_COUNT = 2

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
 * 发现新版本弹窗：以时间线汇总展示当前版本之后所有尚未更新的 Release 变更日志，
 * 支持最新 2 个版本默认展开、历史中间版本按需折叠、顶部全部展开/收起以及跳过当前版本。
 */
export function UpdateDialog({
  open,
  onOpenChange,
  update,
  ignoredVersion,
  onSkipVersion
}: UpdateDialogProps) {
  const releases = useMemo(() => {
    if (!update) return []
    return update.releases.length > 0
      ? update.releases
      : [
          {
            version: update.latestVersion,
            name: `v${update.latestVersion}`,
            releaseUrl: update.releaseUrl,
            downloadUrl: update.downloadUrl,
            assetName: update.assetName ?? null,
            assetSize: update.assetSize ?? null,
            notes: update.releaseNotes,
            publishedAt: update.publishedAt
          }
        ]
  }, [update])

  const [expandedVersions, setExpandedVersions] = useState<Set<string>>(new Set())
  const [skipping, setSkipping] = useState(false)
  const [downloadProgress, setDownloadProgress] = useState<UpdateDownloadProgressEvent | null>(null)
  const [installing, setInstalling] = useState(false)

  // 每次打开弹窗或检测到新版本集合时，重置为仅展开最新 2 个版本
  useEffect(() => {
    if (!open || releases.length === 0) return
    setExpandedVersions(
      new Set(releases.slice(0, DEFAULT_EXPANDED_COUNT).map((rel) => rel.version))
    )
  }, [open, releases])

  // 订阅主进程推送的更新下载进度事件
  useEffect(() => {
    return window.api.onUpdateDownloadProgress((event) => {
      setDownloadProgress(event)
    })
  }, [])

  // 切换到其他目标版本时清空旧的下载状态
  useEffect(() => {
    if (!update) return
    setDownloadProgress((prev) => (prev && prev.version === update.latestVersion ? prev : null))
  }, [update?.latestVersion])

  if (!update) return null

  const canInAppDownload = Boolean(update.assetName && update.downloadUrl)
  const isExeInstaller = Boolean(
    (downloadProgress?.fileName ?? update.assetName ?? '').toLowerCase().endsWith('.exe')
  )
  const isDownloading = downloadProgress?.state === 'downloading'
  const isPaused = downloadProgress?.state === 'cancelled' && (downloadProgress.receivedBytes ?? 0) > 0
  const isReady = downloadProgress?.state === 'ready' && Boolean(downloadProgress.filePath)
  const isError = downloadProgress?.state === 'error'
  const progressPercent =
    downloadProgress && downloadProgress.totalBytes > 0
      ? Math.min(100, Math.round((downloadProgress.receivedBytes / downloadProgress.totalBytes) * 100))
      : null

  const allExpanded =
    releases.length > 0 && releases.every((rel) => expandedVersions.has(rel.version))
  const isAlreadySkipped = Boolean(
    ignoredVersion && ignoredVersion.replace(/^v/i, '') === update.latestVersion
  )

  const toggleRelease = (version: string): void => {
    setExpandedVersions((prev) => {
      const next = new Set(prev)
      if (next.has(version)) next.delete(version)
      else next.add(version)
      return next
    })
  }

  const handleToggleAll = (): void => {
    if (allExpanded) {
      setExpandedVersions(new Set(releases.slice(0, 1).map((rel) => rel.version)))
    } else {
      setExpandedVersions(new Set(releases.map((rel) => rel.version)))
    }
  }

  const handleOpenExternal = async (url: string, label: string): Promise<void> => {
    try {
      await window.api.openExternal(url)
    } catch (err) {
      toast.error(errorMessage(err, `打开${label}失败`))
    }
  }

  const handleStartDownload = async (): Promise<void> => {
    if (!canInAppDownload) {
      await handleOpenExternal(update.downloadUrl, '下载链接')
      return
    }
    setDownloadProgress({
      state: 'downloading',
      version: update.latestVersion,
      fileName: update.assetName ?? `BiliEmojiDD-Setup-${update.latestVersion}.exe`,
      receivedBytes: 0,
      totalBytes: update.assetSize ?? 0,
      speedBytesPerSec: 0
    })
    try {
      const res = await window.api.downloadUpdate(
        update.downloadUrl,
        update.latestVersion,
        update.assetName
      )
      setDownloadProgress({
        state: 'ready',
        version: update.latestVersion,
        fileName: res.fileName,
        receivedBytes: res.totalBytes,
        totalBytes: res.totalBytes,
        speedBytesPerSec: 0,
        filePath: res.filePath
      })
      toast.success(
        res.reusedCache ? '检测到已下载的安装包，可直接安装' : '安装包下载完成，点击即可安装'
      )
    } catch (err) {
      const msg = errorMessage(err, '下载更新失败')
      if (msg.includes('暂停') || msg.includes('取消')) {
        toast.info('已暂停下载，再次点击可断点续传')
        return
      }
      toast.error(msg)
    }
  }

  const handleCancelDownload = async (): Promise<void> => {
    try {
      await window.api.cancelUpdateDownload()
    } catch {
      // ignore
    }
  }

  const handleInstallNow = async (): Promise<void> => {
    const filePath = downloadProgress?.filePath
    if (!filePath) return
    setInstalling(true)
    try {
      await window.api.installUpdate(filePath)
      if (!isExeInstaller) {
        toast.success('已在资源管理器中定位压缩包，请解压覆盖使用')
      }
    } catch (err) {
      toast.error(errorMessage(err, '启动安装程序失败'))
    } finally {
      setInstalling(false)
    }
  }

  const handleSkip = async (): Promise<void> => {
    if (!onSkipVersion) return
    setSkipping(true)
    try {
      await onSkipVersion(update.latestVersion)
      onOpenChange(false)
    } catch (err) {
      toast.error(errorMessage(err, '设置跳过版本失败'))
    } finally {
      setSkipping(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="发现新版本"
      description={
        releases.length > 1
          ? `距离当前版本已累计 ${releases.length} 个新版本，按时间线汇总全部未更新内容`
          : '已检测到新的正式发布版本'
      }
      className="sm:max-w-xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void handleOpenExternal(update.releaseUrl, '发布页')}
            >
              <ExternalLink className="size-3.5" />
              GitHub Releases
            </Button>
            {onSkipVersion && !isAlreadySkipped && (
              <Button
                size="sm"
                variant="ghost"
                loading={skipping}
                onClick={() => void handleSkip()}
                title="不再自动弹窗提醒此版本，后续可在设置页手动检查更新"
              >
                <EyeOff className="size-3.5" />
                跳过 v{update.latestVersion}
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isDownloading ? (
              <Button size="sm" variant="secondary" onClick={() => void handleCancelDownload()}>
                <X className="size-3.5" />
                暂停下载
              </Button>
            ) : (
              <Button size="sm" variant="secondary" onClick={() => onOpenChange(false)}>
                稍后提醒
              </Button>
            )}

            {isReady ? (
              <Button
                size="sm"
                variant="primary"
                loading={installing}
                onClick={() => void handleInstallNow()}
              >
                {isExeInstaller ? (
                  <>
                    <CheckCircle2 className="size-3.5" />
                    立即安装并重启
                  </>
                ) : (
                  <>
                    <FolderOpen className="size-3.5" />
                    打开安装包目录
                  </>
                )}
              </Button>
            ) : isError ? (
              <Button size="sm" variant="primary" onClick={() => void handleStartDownload()}>
                <RotateCcw className="size-3.5" />
                继续下载
              </Button>
            ) : (
              <Button
                size="sm"
                variant="primary"
                loading={isDownloading}
                onClick={() => void handleStartDownload()}
              >
                <Download className="size-3.5" />
                {isDownloading
                  ? progressPercent !== null
                    ? `下载中 ${progressPercent}%`
                    : '下载中…'
                  : isPaused
                    ? '继续下载'
                    : canInAppDownload
                      ? `立即下载 v${update.latestVersion}`
                      : `前往下载 v${update.latestVersion}`}
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        {/* 版本对比条 + 全部展开/收起 */}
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
            {isAlreadySkipped && (
              <Badge variant="secondary" size="sm">
                已跳过自动提醒
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <span className="text-[11px] text-muted-foreground tabular-nums">
              共 {releases.length} 个版本更新
            </span>
            {releases.length > 1 && (
              <button
                type="button"
                onClick={handleToggleAll}
                className="cursor-pointer text-[11px] font-medium text-primary underline-offset-2 hover:underline"
              >
                {allExpanded ? '收起历史版本' : '展开全部'}
              </button>
            )}
          </div>
        </div>

        {/* 应用内下载进度条 / 暂停 / 就绪 / 错误提示 */}
        {(isDownloading || isPaused || isReady || isError) && downloadProgress && (
          <div
            className={cn(
              'space-y-2 rounded-xl border px-3.5 py-2.5 text-xs',
              isError
                ? 'border-destructive/35 bg-destructive/5'
                : isReady
                  ? 'border-success/35 bg-success/5'
                  : isPaused
                    ? 'border-border bg-muted/40'
                    : 'border-primary/25 bg-primary/5'
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="truncate font-medium text-foreground">
                {isReady
                  ? `已就绪：${downloadProgress.fileName}`
                  : isError
                    ? '应用内下载中断'
                    : isPaused
                      ? `已暂停：${downloadProgress.fileName}`
                      : `正在下载 ${downloadProgress.fileName}`}
              </span>
              <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                {isReady
                  ? formatBytes(downloadProgress.totalBytes)
                  : isError
                    ? downloadProgress.receivedBytes > 0
                      ? `已保留 ${formatBytes(downloadProgress.receivedBytes)}，可断点续传`
                      : '可重试或点击左侧前往 GitHub'
                    : downloadProgress.totalBytes > 0
                      ? `${formatBytes(downloadProgress.receivedBytes)} / ${formatBytes(downloadProgress.totalBytes)}${
                          isDownloading && downloadProgress.speedBytesPerSec > 0
                            ? ` · ${formatBytes(downloadProgress.speedBytesPerSec)}/s`
                            : ''
                        }`
                      : formatBytes(downloadProgress.receivedBytes)}
              </span>
            </div>
            {(isDownloading || isPaused) && (
              <Progress
                aria-label="更新下载进度"
                size="sm"
                value={progressPercent}
              />
            )}
            {isError && downloadProgress.errorMessage && (
              <p className="text-[11px] text-destructive">{downloadProgress.errorMessage}</p>
            )}
          </div>
        )}

        {/* 累计未更新版本时间线（可独立滚动） */}
        <div className="max-h-[360px] overflow-y-auto pr-1">
          <div className="relative pl-6">
            {/* 时间线竖轴：与节点圆点共用 left=10px 中心轴 */}
            {releases.length > 1 && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-[20px] bottom-[20px] left-[10px] w-px -translate-x-1/2 bg-border/80"
              />
            )}

            <div className="space-y-2.5">
              {releases.map((rel, idx) => {
                const dateText = formatReleaseDate(rel.publishedAt)
                const isExpanded = expandedVersions.has(rel.version)
                const isLatest = idx === 0
                const showTitle =
                  Boolean(rel.name) &&
                  rel.name !== `v${rel.version}` &&
                  rel.name !== rel.version

                return (
                  <div key={rel.version} className="relative">
                    {/* 时间线节点圆点：置于卡片边框外，避免 1px 边框偏移 */}
                    <span
                      aria-hidden="true"
                      className={cn(
                        'pointer-events-none absolute top-[15px] -left-[14px] size-2.5 -translate-x-1/2 rounded-full ring-2 ring-background',
                        isLatest ? 'bg-primary' : 'bg-muted-foreground/45'
                      )}
                    />

                    <section
                      className={cn(
                        'overflow-hidden rounded-xl border transition-colors',
                        isLatest
                          ? 'border-primary/30 bg-card/95'
                          : 'border-border/70 bg-card/75'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => toggleRelease(rel.version)}
                        aria-expanded={isExpanded}
                        className="flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/30"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="shrink-0 font-mono text-xs font-semibold text-foreground tabular-nums">
                            v{rel.version}
                          </span>
                          {isLatest && (
                            <Badge variant="success" size="sm">
                              最新
                            </Badge>
                          )}
                          {showTitle && (
                            <span className="truncate text-xs text-muted-foreground">
                              {rel.name}
                            </span>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          {dateText && (
                            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-muted-foreground tabular-nums">
                              <Calendar className="size-3" />
                              {dateText}
                            </span>
                          )}
                          <motion.span
                            animate={{ rotate: isExpanded ? 180 : 0 }}
                            transition={{ duration: 0.18, ease: EASE_OUT }}
                            className="inline-flex items-center text-muted-foreground"
                          >
                            <ChevronDown className="size-3.5" />
                          </motion.span>
                        </div>
                      </button>

                      <AnimatePresence initial={false}>
                        {isExpanded && (
                          <motion.div
                            key="notes"
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.18, ease: EASE_OUT }}
                            className="overflow-hidden"
                          >
                            <div className="border-t border-border/50 px-3.5 pt-2.5 pb-3.5">
                              <ReleaseNotesBody notes={rel.notes} />
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </section>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  )
}
