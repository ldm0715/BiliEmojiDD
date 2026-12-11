import { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  FolderOpen,
  Globe,
  HardDrive,
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  QrCode,
  ShieldCheck,
  Sun,
  Trash2,
  User
} from 'lucide-react'
import { toast } from 'sonner'
import type { AppInfo, CacheStats, ConfigSnapshot, ProxyMode, ThemeMode } from '@shared/types'
import { AvatarFallback, AvatarImage, AvatarRoot } from '@/components/smoothui/avatar'
import Badge, { StatusDot } from '@/components/smoothui/badge'
import Input from '@/components/smoothui/input'
import Separator from '@/components/smoothui/separator'
import SmoothButton from '@/components/smoothui/smooth-button'
import { ManualCookieDialog } from '@/components/ManualCookieDialog'
import { QrLoginDialog } from '@/components/QrLoginDialog'
import { errorMessage, formatBytes, getCookieLight } from '@/lib/format'
import { cn } from '@/lib/utils'

interface SettingPageProps {
  active: boolean
  themeMode: ThemeMode
  onThemeModeChange: (mode: ThemeMode) => void
  snapshot: ConfigSnapshot | null
  onSnapshotChange: (next: ConfigSnapshot) => void
  appInfo: AppInfo | null
}

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string; icon: typeof Monitor }> = [
  { value: 'system', label: '跟随系统', icon: Monitor },
  { value: 'light', label: '浅色', icon: Sun },
  { value: 'dark', label: '深色', icon: Moon }
]

const PROXY_MODE_OPTIONS: Array<{ value: ProxyMode; label: string }> = [
  { value: 'off', label: '直连（关）' },
  { value: 'system', label: '跟随系统' },
  { value: 'custom', label: '自定义' }
]

function SectionCard({
  title,
  description,
  children
}: {
  title: string
  description?: string
  children: React.ReactNode
}) {
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <div className="border-b bg-muted/30 px-5 py-3.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      </div>
      <div className="divide-y divide-border/70">{children}</div>
    </section>
  )
}

function SettingRow({
  icon: Icon,
  title,
  subtitle,
  children
}: {
  icon?: typeof User
  title: string
  subtitle?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {Icon && (
          <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <Icon className="size-4" />
          </div>
        )}
        <div className="min-w-0 space-y-0.5">
          <div className="text-sm font-medium text-foreground">{title}</div>
          {subtitle && (
            <div className="break-all text-xs leading-relaxed text-muted-foreground">{subtitle}</div>
          )}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

export function SettingPage({
  active,
  themeMode,
  onThemeModeChange,
  snapshot,
  onSnapshotChange,
  appInfo
}: SettingPageProps) {
  const [qrOpen, setQrOpen] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [probing, setProbing] = useState(false)
  const [clearingCache, setClearingCache] = useState(false)
  const [cacheStats, setCacheStats] = useState<CacheStats | null>(null)

  const [proxyDraft, setProxyDraft] = useState('')
  const [workersDraft, setWorkersDraft] = useState('8')
  const [cacheLimitDraft, setCacheLimitDraft] = useState('512')

  const refreshCacheStats = useCallback(async () => {
    try {
      const stats = await window.api.getCacheStats()
      setCacheStats(stats)
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    if (active) {
      void refreshCacheStats()
    }
  }, [active, refreshCacheStats])

  useEffect(() => {
    if (!snapshot) return
    setProxyDraft(snapshot.config.proxyUrl)
    setWorkersDraft(String(snapshot.config.maxWorkers))
    setCacheLimitDraft(String(snapshot.config.cacheLimitMb))
  }, [snapshot])

  const cfg = snapshot?.config
  const cookieLight = getCookieLight(snapshot?.cookieState ?? 'no_cookie')

  const handleApplyCookie = async (cookie: string): Promise<void> => {
    const next = await window.api.applyCookie(cookie)
    onSnapshotChange(next)
  }

  const handleLogout = async (): Promise<void> => {
    try {
      const next = await window.api.logout()
      onSnapshotChange(next)
      toast.success('已退出当前 B 站账号')
    } catch (err) {
      toast.error(errorMessage(err, '退出登录失败'))
    }
  }

  const handleVerifyCookie = async (): Promise<void> => {
    if (!cfg?.cookie) {
      toast.warning('请先登录或填写 Cookie')
      return
    }
    setVerifying(true)
    try {
      const res = await window.api.verifyCookie()
      const fresh = await window.api.getConfig()
      onSnapshotChange(fresh)
      toast.success(`Cookie 有效，可访问 ${res.packageCount} 个表情包`)
    } catch (err) {
      const fresh = await window.api.getConfig().catch(() => null)
      if (fresh) onSnapshotChange(fresh)
      toast.error(errorMessage(err, 'Cookie 验证失败'))
    } finally {
      setVerifying(false)
    }
  }

  const handleOpenDownloadDir = async (): Promise<void> => {
    if (!cfg?.downloadDir) return
    try {
      await window.api.openPath(cfg.downloadDir)
    } catch (err) {
      toast.error(errorMessage(err, '打开目录失败'))
    }
  }

  const handlePickDownloadDir = async (): Promise<void> => {
    try {
      const picked = await window.api.selectDirectory(cfg?.downloadDir)
      if (!picked) return
      const next = await window.api.updateConfig({ downloadDir: picked })
      onSnapshotChange(next)
      toast.success('下载目录已更新')
    } catch (err) {
      toast.error(errorMessage(err, '选择下载目录失败'))
    }
  }

  const handleCommitWorkers = async (): Promise<void> => {
    const num = Number(workersDraft)
    if (!Number.isFinite(num)) {
      if (cfg) setWorkersDraft(String(cfg.maxWorkers))
      return
    }
    try {
      const next = await window.api.updateConfig({ maxWorkers: Math.trunc(num) })
      onSnapshotChange(next)
      setWorkersDraft(String(next.config.maxWorkers))
    } catch (err) {
      toast.error(errorMessage(err, '保存并发线程数失败'))
    }
  }

  const handleCommitCacheLimit = async (): Promise<void> => {
    const num = Number(cacheLimitDraft)
    if (!Number.isFinite(num)) {
      if (cfg) setCacheLimitDraft(String(cfg.cacheLimitMb))
      return
    }
    try {
      const next = await window.api.updateConfig({ cacheLimitMb: Math.trunc(num) })
      onSnapshotChange(next)
      setCacheLimitDraft(String(next.config.cacheLimitMb))
      void refreshCacheStats()
    } catch (err) {
      toast.error(errorMessage(err, '保存缓存上限失败'))
    }
  }

  const handleProxyModeChange = async (mode: ProxyMode): Promise<void> => {
    try {
      const next = await window.api.updateConfig({ proxyMode: mode })
      onSnapshotChange(next)
    } catch (err) {
      toast.error(errorMessage(err, '切换代理模式失败'))
    }
  }

  const handleCommitProxyUrl = async (silent = true): Promise<boolean> => {
    const trimmed = proxyDraft.trim()
    if (/\s/.test(trimmed)) {
      if (!silent) toast.error('代理地址不能包含空格')
      return false
    }
    try {
      const next = await window.api.updateConfig({ proxyUrl: trimmed })
      onSnapshotChange(next)
      setProxyDraft(next.config.proxyUrl)
      return true
    } catch (err) {
      if (!silent) toast.error(errorMessage(err, '代理地址格式无效'))
      return false
    }
  }

  const handleProbeProxy = async (): Promise<void> => {
    const mode = cfg?.proxyMode ?? 'off'
    if (mode === 'off') return

    let targetArg: string | undefined
    if (mode === 'custom') {
      const trimmed = proxyDraft.trim()
      if (!trimmed) {
        toast.warning('请先填写代理地址，例如 http://127.0.0.1:7890')
        return
      }
      const saved = await handleCommitProxyUrl(false)
      if (!saved) return
      targetArg = trimmed
    }

    setProbing(true)
    try {
      const res = await window.api.probeProxy(targetArg)
      const label = res.redactedProxy || '直连（未检测到系统代理）'
      toast.success(`网络连通正常（${label} · ${res.elapsedMs} ms）`)
    } catch (err) {
      toast.error(`代理测试失败：${errorMessage(err)}`, { duration: 8000 })
    } finally {
      setProbing(false)
    }
  }

  const handleClearCache = async (): Promise<void> => {
    setClearingCache(true)
    try {
      const stats = await window.api.clearCache()
      setCacheStats(stats)
      toast.success('已清理本地接口与媒体缓存')
    } catch (err) {
      toast.error(errorMessage(err, '清理缓存失败'))
    } finally {
      setClearingCache(false)
    }
  }

  const proxyMode = cfg?.proxyMode ?? 'off'

  const proxySubtitle = (() => {
    if (proxyMode === 'off') {
      return '已关闭：所有请求直连，不受系统代理与环境变量影响'
    }
    if (proxyMode === 'system') {
      return snapshot?.effectiveProxyRedacted
        ? `跟随系统代理（当前检测到：${snapshot.effectiveProxyRedacted}）`
        : '跟随系统代理（当前系统未开启代理，走直连）'
    }
    if (snapshot?.effectiveProxyRedacted) {
      return `自定义代理生效中：${snapshot.effectiveProxyRedacted}`
    }
    return '自定义模式但地址为空，当前仍为直连'
  })()

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 pb-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">设置</h1>
        <p className="text-sm text-muted-foreground">所有设置项修改后即时生效，无需手动点击保存。</p>
      </header>

      {/* 账号 */}
      <SectionCard
        title="B 站账号"
        description="登录后可拉取「全部表情包」和「直播间专属表情」；匿名状态仍支持按 ID 查询与收藏集搜索。"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3.5">
            {cfg?.account?.face ? (
              <AvatarRoot size="lg">
                <AvatarImage
                  src={cfg.account.face}
                  alt={cfg.account.name}
                  referrerPolicy="no-referrer"
                />
                <AvatarFallback>{cfg.account.name.slice(0, 1)}</AvatarFallback>
              </AvatarRoot>
            ) : (
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <User className="size-5" />
              </div>
            )}

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-semibold">
                  {cfg?.account?.name
                    ? cfg.account.name
                    : cfg?.cookie
                      ? '已填写 Cookie'
                      : '未登录'}
                </span>
                {cfg?.account?.mid ? (
                  <span className="text-xs text-muted-foreground">UID {cfg.account.mid}</span>
                ) : null}
                <Badge variant={cookieLight.badgeVariant} size="md">
                  <StatusDot status={cookieLight.dotStatus} size="sm" pulse={cookieLight.pulse} />
                  {cookieLight.label}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {cfg?.cookie
                  ? '凭证仅保存在本地 %APPDATA%/biliEmojiDD/config.json'
                  : '点击右侧扫码登录，或使用手动粘贴 Cookie'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SmoothButton size="sm" variant="solid" color="accent" onClick={() => setQrOpen(true)}>
              <QrCode className="size-4" />
              扫码登录
            </SmoothButton>

            <SmoothButton size="sm" variant="outline" onClick={() => setManualOpen(true)}>
              <KeyRound className="size-4" />
              手动填写
            </SmoothButton>

            {cfg?.cookie && (
              <>
                <SmoothButton
                  size="sm"
                  variant="outline"
                  loading={verifying}
                  onClick={() => void handleVerifyCookie()}
                >
                  <ShieldCheck className="size-4" />
                  验证
                </SmoothButton>
                <SmoothButton
                  size="sm"
                  variant="ghost"
                  color="destructive"
                  onClick={() => void handleLogout()}
                >
                  <LogOut className="size-4" />
                  退出
                </SmoothButton>
              </>
            )}
          </div>
        </div>
      </SectionCard>

      {/* 下载与代理 */}
      <SectionCard title="下载与网络">
        <SettingRow
          icon={FolderOpen}
          title="默认下载目录"
          subtitle={cfg?.downloadDir ?? '加载中…'}
        >
          <SmoothButton size="sm" variant="outline" onClick={() => void handlePickDownloadDir()}>
            更改目录
          </SmoothButton>
          {cfg?.downloadDir && (
            <SmoothButton size="sm" variant="ghost" onClick={() => void handleOpenDownloadDir()}>
              打开
            </SmoothButton>
          )}
        </SettingRow>

        <SettingRow
          icon={CheckCircle2}
          title="下载并发数"
          subtitle="同时下载的文件数量（1 - 16，推荐 6 - 8）"
        >
          <Input
            type="number"
            min={1}
            max={16}
            value={workersDraft}
            onChange={(e) => setWorkersDraft(e.target.value)}
            onBlur={() => void handleCommitWorkers()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleCommitWorkers()
            }}
            className="w-24 text-center tabular-nums"
          />
        </SettingRow>

        <div className="space-y-3 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <Globe className="size-4" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="text-sm font-medium">网络代理</div>
                <div className="break-all text-xs text-muted-foreground">{proxySubtitle}</div>
              </div>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
              {PROXY_MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => void handleProxyModeChange(opt.value)}
                  className={cn(
                    'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                    proxyMode === opt.value
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {proxyMode === 'system' && (
            <div className="flex items-center justify-end pl-11">
              <SmoothButton
                size="sm"
                variant="outline"
                loading={probing}
                onClick={() => void handleProbeProxy()}
              >
                测试系统代理连通性
              </SmoothButton>
            </div>
          )}

          {proxyMode === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 pl-11">
              <Input
                value={proxyDraft}
                onChange={(e) => setProxyDraft(e.target.value)}
                onBlur={() => void handleCommitProxyUrl(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleCommitProxyUrl(false)
                }}
                placeholder="http://127.0.0.1:7890 或 socks5://127.0.0.1:7891"
                className="min-w-[220px] flex-1 font-mono text-xs"
              />
              <SmoothButton
                size="sm"
                variant="outline"
                loading={probing}
                onClick={() => void handleProbeProxy()}
              >
                测试连通性
              </SmoothButton>
            </div>
          )}
        </div>
      </SectionCard>

      {/* 缓存 */}
      <SectionCard title="缓存管理">
        <SettingRow
          icon={HardDrive}
          title="磁盘缓存容量上限 (MB)"
          subtitle="范围 64 - 8192 MB，超限时按 LRU 自动清理；剪贴板动图缓存独立存放不受影响"
        >
          <Input
            type="number"
            min={64}
            max={8192}
            value={cacheLimitDraft}
            onChange={(e) => setCacheLimitDraft(e.target.value)}
            onBlur={() => void handleCommitCacheLimit()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleCommitCacheLimit()
            }}
            className="w-28 text-center tabular-nums"
          />
        </SettingRow>

        <SettingRow
          icon={Trash2}
          title="清理本地缓存"
          subtitle={
            cacheStats
              ? `当前占用 ${formatBytes(cacheStats.totalBytes)}（接口 ${formatBytes(cacheStats.apiBytes)} + 媒体 ${formatBytes(cacheStats.mediaBytes)} · ${cacheStats.fileCount} 个文件）`
              : '正在统计缓存大小…'
          }
        >
          <SmoothButton
            size="sm"
            variant="outline"
            color="destructive"
            loading={clearingCache}
            onClick={() => void handleClearCache()}
          >
            立即清理
          </SmoothButton>
        </SettingRow>
      </SectionCard>

      {/* 外观与关于 */}
      <SectionCard title="外观与关于">
        <SettingRow title="应用主题" subtitle="使用 CSS 变量瞬时切换浅色与深色模式">
          <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
            {THEME_OPTIONS.map((opt) => {
              const Icon = opt.icon
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onThemeModeChange(opt.value)}
                  className={cn(
                    'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                    themeMode === opt.value
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Icon className="size-3.5" />
                  {opt.label}
                </button>
              )
            })}
          </div>
        </SettingRow>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-foreground">BiliEmojiDD</span>
            <Badge variant="secondary" size="sm">
              v{appInfo?.version ?? '0.2.0'}
            </Badge>
            <Separator orientation="vertical" className="h-3" />
            <span>Electron {appInfo?.electronVersion ?? '-'}</span>
            <Separator orientation="vertical" className="h-3" />
            <span>Chromium {appInfo?.chromeVersion ?? '-'}</span>
          </div>
          <span>React + Tailwind v4 + SmoothUI</span>
        </div>
      </SectionCard>

      <QrLoginDialog open={qrOpen} onOpenChange={setQrOpen} onSuccess={handleApplyCookie} />
      <ManualCookieDialog
        open={manualOpen}
        onOpenChange={setManualOpen}
        initialValue={cfg?.cookie ?? ''}
        onSave={async (cookie) => {
          await handleApplyCookie(cookie)
          toast.success('Cookie 已保存，正在后台校验有效性')
        }}
      />
    </div>
  )
}
