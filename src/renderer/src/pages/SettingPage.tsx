import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe,
  HardDrive,
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Star,
  Sun,
  Trash2,
  User
} from 'lucide-react'
import { toast } from 'sonner'
import type {
  AppInfo,
  CacheStats,
  ConfigSnapshot,
  LogInfo,
  ProxyMode,
  ThemeMode,
  UpdateCheckResult
} from '@shared/types'
import appLogo from '@/assets/logo.svg'
import { AvatarFallback, AvatarImage, AvatarRoot } from '@/components/smoothui/avatar'
import Badge, { StatusDot } from '@/components/smoothui/badge'
import Dialog from '@/components/smoothui/dialog'
import Input from '@/components/smoothui/input'
import Switch from '@/components/smoothui/switch'
import { ManualCookieDialog } from '@/components/ManualCookieDialog'
import { QrLoginDialog } from '@/components/QrLoginDialog'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import { Surface } from '@/components/ui/surface'
import type { ThemeTransitionOrigin } from '@/hooks/useTheme'
import { errorMessage, formatBytes, getCookieLight } from '@/lib/format'

interface SettingPageProps {
  active: boolean
  themeMode: ThemeMode
  onThemeModeChange: (mode: ThemeMode, origin?: ThemeTransitionOrigin) => void
  snapshot: ConfigSnapshot | null
  onSnapshotChange: (next: ConfigSnapshot) => void
  appInfo: AppInfo | null
  updateInfo?: UpdateCheckResult | null
  onUpdateFound?: (res: UpdateCheckResult) => void
}

const GITHUB_REPO_URL = 'https://github.com/ldm0715/BiliEmojiDD'

function ElectronIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12.0111 0c-.85 0-1.5392.6891-1.5392 1.5392 0 .8501.6891 1.5393 1.5392 1.5393.595 0 1.11-.338 1.3662-.832 2.2208 1.2675 3.847 5.4728 3.847 10.3623 0 2.0715-.2891 4.056-.825 5.7685a.3215.3215 0 0 0 .2107.403.322.322 0 0 0 .4033-.2111c.5558-1.7763.8542-3.8251.8542-5.9604 0-5.1927-1.7717-9.686-4.3206-11.0027.001-.0223.0035-.0443.0035-.0669 0-.85-.6891-1.5392-1.5393-1.5392zm0 .6432a.896.896 0 1 1 0 1.792.896.896 0 1 1 0-1.792zm-5.486 4.3052c-2.067.0074-3.6473.6646-4.3885 1.9485-.7375 1.2774-.5267 2.971.5113 4.7813a.3217.3217 0 0 0 .558-.32C2.271 9.7274 2.089 8.266 2.6938 7.2185c.821-1.422 3.033-1.9552 5.9321-1.4271a.3216.3216 0 0 0 .1153-.6329c-.784-.1428-1.5271-.2125-2.216-.21zm11.0522.0176a.3216.3216 0 0 0-.0084.6432c1.8337.0239 3.1556.5956 3.7502 1.6256.8192 1.419.1798 3.5947-1.7182 5.837a.322.322 0 0 0 .0377.4535.3215.3215 0 0 0 .4532-.0377c2.0535-2.426 2.7708-4.8661 1.7845-6.5744-.7257-1.257-2.26-1.9207-4.299-1.9472zm-2.6984.2924a.3225.3225 0 0 0-.0647.0072c-1.8568.3979-3.8333 1.1755-5.7314 2.2714-4.5699 2.6384-7.5924 6.4948-7.3601 9.3717-.4726.2628-.7928.7664-.7928 1.3455 0 .85.6892 1.5392 1.5393 1.5392.85 0 1.5392-.6891 1.5392-1.5392 0-.8501-.6891-1.5393-1.5392-1.5393-.038 0-.0754.003-.1128.0057-.1002-2.5597 2.7434-6.1412 7.048-8.6265 1.8413-1.063 3.7551-1.8163 5.5445-2.1997a.3217.3217 0 0 0-.07-.636zm-2.8787 6.2364a1.1192 1.1192 0 0 0-.2243.0255c-.6012.1301-.983.7225-.8533 1.3238.1302.6012.7226.9832 1.3238.8533.6012-.1302.9832-.7226.8533-1.3238-.1139-.526-.5816-.8844-1.0995-.8788zM4.532 13.341a.321.321 0 0 0-.2318.0835.3214.3214 0 0 0-.0214.4542c1.2682 1.3936 2.9157 2.701 4.7946 3.7857 4.4146 2.5489 9.1056 3.2849 11.5608 1.8392a1.53 1.53 0 0 0 .8966.2899c.8501 0 1.5392-.6891 1.5392-1.5392 0-.8501-.689-1.5393-1.5392-1.5393-.85 0-1.5392.6892-1.5392 1.5393 0 .276.0737.5344.201.7584-2.2448 1.214-6.631.5002-10.7976-1.9054-1.8228-1.0524-3.418-2.3181-4.6404-3.6614a.3206.3206 0 0 0-.2226-.1049zm-2.0628 4.0172a.896.896 0 1 1 0 1.792.896.896 0 1 1 0-1.792zm19.0616 0a.896.896 0 1 1 0 1.792.891.891 0 0 1-.5864-.2194c-.0025-.004-.0039-.0083-.0066-.0123a.3195.3195 0 0 0-.0957-.0914.896.896 0 0 1 .6887-1.4689zm-14.0045 1.368a.3215.3215 0 0 0-.3207.4296C8.2793 22.154 10.036 24 12.0111 24c1.4406 0 2.7735-.9822 3.8128-2.711a.3215.3215 0 0 0-.11-.4413.3219.3219 0 0 0-.4415.11c-.934 1.5537-2.0812 2.399-3.2613 2.399-1.6407 0-3.2075-1.6465-4.2-4.4179a.3216.3216 0 0 0-.2848-.2126z" />
    </svg>
  )
}

function TailwindIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12.001 4.8c-3.2 0-5.2 1.6-6 4.8 1.2-1.6 2.6-2.2 4.2-1.8.913.228 1.565.89 2.288 1.624C13.666 10.618 15.027 12 18.001 12c3.2 0 5.2-1.6 6-4.8-1.2 1.6-2.6 2.2-4.2 1.8-.913-.228-1.565-.89-2.288-1.624C16.337 6.182 14.976 4.8 12.001 4.8zm-6 7.2c-3.2 0-5.2 1.6-6 4.8 1.2-1.6 2.6-2.2 4.2-1.8.913.228 1.565.89 2.288 1.624 1.177 1.194 2.538 2.576 5.512 2.576 3.2 0 5.2-1.6 6-4.8-1.2 1.6-2.6 2.2-4.2 1.8-.913-.228-1.565-.89-2.288-1.624C10.337 13.382 8.976 12 6.001 12z" />
    </svg>
  )
}

function SmoothUiIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 443 597" fill="none" aria-hidden="true" className={className}>
      <path
        fill="currentColor"
        d="M209.511 81.9998C100.987 81.9998 13.0107 169.976 13.0107 278.5H406.011C406.011 169.976 318.035 81.9998 209.511 81.9998Z"
      />
      <path
        fill="currentColor"
        d="M31.0107 279.07C37.7797 279.924 88.001 279.07 88.001 279.07L211.001 279.07C211.001 279.07 281.395 279.102 326.501 279.07C351.033 279.052 340.501 279 389.319 279C388.843 284.983 387.765 291.019 386.954 296.974L382.314 331.242L369.406 431.749C366.068 458.502 363.366 485.334 359.909 512.07C358.404 523.711 357.483 536.169 354.621 547.539C353.444 550.459 352.034 553.106 350.13 555.612C331.041 580.737 284.184 588.95 254.396 593.075C239.067 595.309 223.592 596.385 208.102 596.296C173.519 595.829 109.775 586.855 81.9698 565.58C75.7968 560.856 70.0768 555.028 67.6848 547.463C65.4648 540.44 65.0338 532.242 64.0218 524.955L57.9317 481.252L31.0107 279.07Z"
      />
      <rect fill="currentColor" height="76" rx="10" width="420" y="251" />
      <path
        fill="currentColor"
        d="M335.493 11.8972C335.898 12.0719 336.283 12.2729 336.652 12.4924L433.04 54.1314C438.11 56.3216 440.444 62.2072 438.254 67.2772L430.322 85.6372C428.132 90.707 422.247 93.0417 417.177 90.8515L328.776 52.6628L290.686 140.835C288.496 145.905 282.61 148.24 277.54 146.049L259.18 138.118C254.11 135.928 251.776 130.042 253.966 124.972L303.987 9.18003C306.178 4.11004 312.063 1.77552 317.133 3.96573L335.493 11.8972Z"
      />
      <path
        className="stroke-background"
        d="M150 432 Q221.5 494 293 432"
        fill="none"
        strokeLinecap="round"
        strokeWidth="30"
      />
      <rect className="fill-background" height="157" rx="18" width="50" x="118" y="222" />
      <rect className="fill-background" height="157" rx="18" width="50" x="252" y="222" />
    </svg>
  )
}

const TECH_STACK_TAGS = [
  {
    label: 'Electron',
    icon: ElectronIcon,
    iconClassName: 'text-[#2B7C88] dark:text-[#9FEAF9]'
  },
  {
    label: 'Tailwind CSS',
    icon: TailwindIcon,
    iconClassName: 'text-[#06B6D4] dark:text-[#38BDF8]'
  },
  {
    label: 'SmoothUI',
    icon: SmoothUiIcon,
    iconClassName: 'text-foreground'
  }
] as const

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string; icon: typeof Monitor }> = [
  { value: 'system', label: '跟随系统', icon: Monitor },
  { value: 'light', label: '浅色', icon: Sun },
  { value: 'dark', label: '深色', icon: Moon }
]

const PROXY_MODE_OPTIONS: Array<{ value: ProxyMode; label: string }> = [
  { value: 'off', label: '直连' },
  { value: 'system', label: '跟随系统' },
  { value: 'custom', label: '自定义' }
]

const CLOSE_BEHAVIOR_OPTIONS: Array<{ value: 'ask' | 'exit'; label: string }> = [
  { value: 'ask', label: '每次询问' },
  { value: 'exit', label: '直接退出' }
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
    <Surface className="overflow-hidden">
      <div className="border-b border-border/70 bg-muted/25 px-5 py-3.5">
        <h2 className="text-[13px] font-semibold tracking-tight">{title}</h2>
        {description && <p className="mt-0.5 text-[11px] text-muted-foreground">{description}</p>}
      </div>
      <div className="divide-y divide-border/60">{children}</div>
    </Surface>
  )
}

function RowIcon({ icon: Icon }: { icon: typeof User }) {
  return (
    <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-muted/60 text-muted-foreground ring-1 ring-border/50">
      <Icon className="size-4" />
    </div>
  )
}

function SettingRow({
  icon,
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
        {icon && <RowIcon icon={icon} />}
        <div className="min-w-0 space-y-0.5">
          <div className="text-[13px] font-medium text-foreground">{title}</div>
          {subtitle && (
            <div className="break-all text-[11px] leading-relaxed text-muted-foreground">
              {subtitle}
            </div>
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
  appInfo,
  updateInfo,
  onUpdateFound
}: SettingPageProps) {
  const [qrOpen, setQrOpen] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)
  const [logoutOpen, setLogoutOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [probing, setProbing] = useState(false)
  const [clearingCache, setClearingCache] = useState(false)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [copyingDiagnostic, setCopyingDiagnostic] = useState(false)
  const [localUpdateResult, setLocalUpdateResult] = useState<UpdateCheckResult | null>(null)
  const [cacheStats, setCacheStats] = useState<CacheStats | null>(null)
  const [logInfo, setLogInfo] = useState<LogInfo | null>(null)

  const updateResult = localUpdateResult ?? updateInfo ?? null

  const [proxyDraft, setProxyDraft] = useState('')
  const [workersDraft, setWorkersDraft] = useState('8')
  const [cacheLimitDraft, setCacheLimitDraft] = useState('512')

  const refreshCacheStats = useCallback(async () => {
    try {
      const [stats, logs] = await Promise.all([
        window.api.getCacheStats(),
        window.api.getLogInfo().catch(() => null)
      ])
      setCacheStats(stats)
      if (logs) setLogInfo(logs)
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

  const handleConfirmLogout = async (): Promise<void> => {
    setLoggingOut(true)
    try {
      const next = await window.api.logout()
      onSnapshotChange(next)
      setLogoutOpen(false)
      toast.success('已退出当前 B 站账号')
    } catch (err) {
      toast.error(errorMessage(err, '退出登录失败'))
    } finally {
      setLoggingOut(false)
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

  const handleCloseBehaviorChange = async (value: 'ask' | 'exit'): Promise<void> => {
    try {
      const next = await window.api.updateConfig({ confirmOnClose: value === 'ask' })
      onSnapshotChange(next)
    } catch (err) {
      toast.error(errorMessage(err, '保存关闭行为失败'))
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

  const handleOpenRepo = async (): Promise<void> => {
    try {
      await window.api.openExternal(GITHUB_REPO_URL)
    } catch (err) {
      toast.error(errorMessage(err, '打开 GitHub 仓库失败'))
    }
  }

  const handleCheckUpdate = async (): Promise<void> => {
    setCheckingUpdate(true)
    try {
      const res = await window.api.checkUpdate()
      setLocalUpdateResult(res)
      if (res.hasUpdate) {
        onUpdateFound?.(res)
      } else {
        toast.success(`当前已是最新版本 (v${res.currentVersion})`)
      }
    } catch (err) {
      toast.error(`检查更新失败：${errorMessage(err)}`)
    } finally {
      setCheckingUpdate(false)
    }
  }

  const handleAutoCheckUpdateChange = async (checked: boolean): Promise<void> => {
    try {
      const next = await window.api.updateConfig({ autoCheckUpdate: checked })
      onSnapshotChange(next)
    } catch (err) {
      toast.error(errorMessage(err, '保存自动更新设置失败'))
    }
  }

  const handleOpenLogDir = async (): Promise<void> => {
    try {
      await window.api.openLogDir()
    } catch (err) {
      toast.error(errorMessage(err, '打开日志目录失败'))
    }
  }

  const handleCopyDiagnostic = async (): Promise<void> => {
    setCopyingDiagnostic(true)
    try {
      const report = await window.api.buildDiagnosticReport()
      await navigator.clipboard.writeText(report)
      toast.success('已复制脱敏诊断日志到剪贴板，可直接粘贴到 Issue')
    } catch (err) {
      toast.error(errorMessage(err, '复制诊断日志失败'))
    } finally {
      setCopyingDiagnostic(false)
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

  const cacheLimitMb = cfg?.cacheLimitMb ?? 512
  const cacheLimitBytes = cacheLimitMb * 1024 * 1024
  const cacheUsagePct =
    cacheStats && cacheLimitBytes > 0
      ? Math.min(100, Math.round((cacheStats.totalBytes / cacheLimitBytes) * 100))
      : null

  return (
    <div className="page-container max-w-[920px]">
      {/* 产品英雄展示 */}
      <Surface className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(420px_180px_at_0%_0%,color-mix(in_oklab,var(--primary)_10%,transparent),transparent_70%),radial-gradient(360px_180px_at_100%_0%,color-mix(in_oklab,var(--brand-secondary)_11%,transparent),transparent_70%)]"
        />
        <div className="relative flex flex-col gap-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex size-14 shrink-0 items-center justify-center">
                <img
                  src={appLogo}
                  alt="BiliEmojiDD"
                  draggable={false}
                  className="size-14 object-contain drop-shadow-[0_6px_14px_color-mix(in_oklab,var(--primary)_32%,transparent)]"
                />
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base font-bold tracking-tight text-foreground">
                    BiliEmojiDD
                  </h1>
                  <Badge variant="default" size="sm" className="font-mono tabular-nums">
                    v{appInfo?.version ?? '1.0.0'}
                  </Badge>
                  <Badge variant="secondary" size="sm">
                    AGPL-3.0
                  </Badge>
                  {updateResult?.hasUpdate && (
                    <Badge variant="success" size="sm" className="font-mono tabular-nums">
                      可更新 v{updateResult.latestVersion}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  B 站表情包与收藏集桌面下载器，支持动图预览、批量并发落盘与一键复制
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {updateResult?.hasUpdate ? (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => onUpdateFound?.(updateResult)}
                >
                  <Download className="size-3.5" />
                  查看更新 v{updateResult.latestVersion}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={checkingUpdate}
                  onClick={() => void handleCheckUpdate()}
                >
                  <RefreshCw className="size-3.5" />
                  检查更新
                </Button>
              )}

              <Button
                size="sm"
                variant="secondary"
                onClick={() => void handleOpenRepo()}
                title={GITHUB_REPO_URL}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                  className="size-4"
                >
                  <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
                </svg>
                GitHub 仓库
                <ExternalLink className="size-3 text-muted-foreground" />
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {TECH_STACK_TAGS.map(({ label, icon: Icon, iconClassName }) => (
                <span
                  key={label}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-muted/45 px-2 py-0.5 text-[11px] font-medium text-foreground/85"
                >
                  <Icon className={`size-3.5 shrink-0 ${iconClassName}`} />
                  {label}
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-muted-foreground tabular-nums">
              <span>Electron {appInfo?.electronVersion ?? '-'}</span>
              <span className="opacity-40">·</span>
              <span>Chromium {appInfo?.chromeVersion ?? '-'}</span>
              <span className="opacity-40">·</span>
              <span>Node {appInfo?.nodeVersion ?? '-'}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleOpenRepo()}
            title={GITHUB_REPO_URL}
            className="group -mx-5 -mb-5 flex cursor-pointer items-center justify-between gap-3 border-t border-border/60 bg-muted/30 px-5 py-2.5 text-left transition-colors hover:bg-primary/[0.04]"
          >
            <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground transition-colors group-hover:text-foreground">
              <Star className="size-3.5 shrink-0 text-muted-foreground/80 transition-all duration-200 group-hover:scale-110 group-hover:fill-primary/25 group-hover:text-primary" />
              <span className="truncate">
                觉得 BiliEmojiDD 好用？欢迎去 GitHub 点个 Star 支持开源维护
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground transition-colors group-hover:text-primary">
              <span>支持项目</span>
              <ExternalLink className="size-3 transition-transform duration-150 group-hover:translate-x-0.5" />
            </span>
          </button>
        </div>
      </Surface>

      {/* 账号 */}
      <Surface className="relative overflow-hidden">
        <div className="relative p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3.5">
              {cfg?.account?.face ? (
                <AvatarRoot
                  size="lg"
                  className="ring-2 ring-primary/20 ring-offset-2 ring-offset-card"
                >
                  <AvatarImage
                    src={cfg.account.face}
                    alt={cfg.account.name}
                    referrerPolicy="no-referrer"
                  />
                  <AvatarFallback>{cfg.account.name.slice(0, 1)}</AvatarFallback>
                </AvatarRoot>
              ) : (
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary/15 to-brand-blue/15 text-muted-foreground ring-1 ring-border/70">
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
                  <Badge variant={cookieLight.badgeVariant} size="sm">
                    <StatusDot status={cookieLight.dotStatus} size="sm" pulse={cookieLight.pulse} />
                    {cookieLight.label}
                  </Badge>
                  {cfg?.account?.mid ? (
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      UID {cfg.account.mid}
                    </span>
                  ) : null}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {cfg?.cookie
                    ? '凭证仅保存在本地 %APPDATA%/biliEmojiDD/config.json'
                    : '扫码登录，或使用手动粘贴 Cookie'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {cfg?.cookie ? (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={verifying}
                    onClick={() => void handleVerifyCookie()}
                  >
                    <ShieldCheck className="size-4" />
                    验证登录状态
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => setLogoutOpen(true)}>
                    <LogOut className="size-4" />
                    退出登录
                  </Button>
                </>
              ) : (
                <>
                  <Button size="sm" variant="primary" onClick={() => setQrOpen(true)}>
                    <QrCode className="size-4" />
                    扫码登录
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setManualOpen(true)}>
                    <KeyRound className="size-4" />
                    手动填写
                  </Button>
                </>
              )}
            </div>
          </div>

          <div className="mt-4 grid gap-2 border-t border-border/60 pt-4 text-[11px] text-muted-foreground sm:grid-cols-3">
            <div className="rounded-xl bg-muted/40 px-3 py-2">
              <span className="block text-[10px] text-muted-foreground">可拉取</span>
              <span className="mt-0.5 block font-medium text-foreground">
                {cfg?.cookie ? '全部表情包 · 直播间表情' : '按 ID 查询 · 收藏集搜索'}
              </span>
            </div>
            <div className="rounded-xl bg-muted/40 px-3 py-2">
              <span className="block text-[10px] text-muted-foreground">并发下载</span>
              <span className="mt-0.5 block font-medium text-foreground">
                {cfg?.maxWorkers ?? 8} 个文件同时进行
              </span>
            </div>
            <div className="rounded-xl bg-muted/40 px-3 py-2">
              <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                <span>缓存占用</span>
                {cacheUsagePct !== null && (
                  <span className="font-mono tabular-nums">{cacheUsagePct}%</span>
                )}
              </div>
              <span className="mt-0.5 block font-medium text-foreground tabular-nums">
                {cacheStats
                  ? `${formatBytes(cacheStats.totalBytes)} / ${cacheLimitMb} MB`
                  : `${cacheLimitMb} MB 上限`}
              </span>
              {cacheUsagePct !== null && (
                <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-border/70">
                  <div
                    style={{ width: `${cacheUsagePct}%` }}
                    className={
                      cacheUsagePct >= 85
                        ? 'h-full rounded-full bg-warning transition-[width] duration-300'
                        : 'h-full rounded-full bg-primary transition-[width] duration-300'
                    }
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </Surface>

      {/* 下载与代理 */}
      <SectionCard title="下载与网络">
        <SettingRow
          icon={FolderOpen}
          title="默认下载目录"
          subtitle={cfg?.downloadDir ?? '加载中…'}
        >
          <Button size="sm" variant="secondary" onClick={() => void handlePickDownloadDir()}>
            更改目录
          </Button>
          {cfg?.downloadDir && (
            <Button size="sm" variant="ghost" onClick={() => void handleOpenDownloadDir()}>
              打开
            </Button>
          )}
        </SettingRow>

        <div className="space-y-2.5 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <RowIcon icon={CheckCircle2} />
              <div className="min-w-0 space-y-0.5">
                <div className="text-[13px] font-medium">下载并发数</div>
                <div className="break-all text-[11px] text-muted-foreground">
                  同时下载的文件数量（1 - 16，推荐 6 - 8）
                </div>
              </div>
            </div>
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
              className="h-8 w-20 px-2.5 text-center text-xs font-medium tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
          </div>

          {Number(workersDraft) > 8 && (
            <div className="ml-11 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/8 px-3 py-2 text-[11px] leading-snug text-amber-700 dark:text-amber-300">
              <AlertTriangle className="size-3.5 shrink-0" />
              <span>并发高于 8 可能触发 B 站 CDN 限流（429 / 超时）或代理断流，建议保持 6–8。</span>
            </div>
          )}
        </div>

        <div className="space-y-3 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <RowIcon icon={Globe} />
              <div className="min-w-0 space-y-0.5">
                <div className="text-[13px] font-medium">网络代理</div>
                <div className="break-all text-[11px] text-muted-foreground">{proxySubtitle}</div>
              </div>
            </div>

            <Segmented
              ariaLabel="代理模式"
              options={PROXY_MODE_OPTIONS}
              value={proxyMode}
              onValueChange={(mode) => void handleProxyModeChange(mode)}
            />
          </div>

          {proxyMode === 'system' && (
            <div className="flex items-center justify-end pl-11">
              <Button
                size="sm"
                variant="secondary"
                loading={probing}
                onClick={() => void handleProbeProxy()}
              >
                测试系统代理连通性
              </Button>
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
              <Button
                size="sm"
                variant="secondary"
                loading={probing}
                onClick={() => void handleProbeProxy()}
              >
                测试连通性
              </Button>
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
          <div className="flex h-8 items-center overflow-hidden rounded-lg border border-border bg-card shadow-xs transition-[border-color,box-shadow] hover:border-foreground/20 focus-within:border-primary/50 focus-within:ring-[3px] focus-within:ring-primary/15">
            <input
              type="number"
              min={64}
              max={8192}
              value={cacheLimitDraft}
              onChange={(e) => setCacheLimitDraft(e.target.value)}
              onBlur={() => void handleCommitCacheLimit()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleCommitCacheLimit()
              }}
              className="h-full w-16 bg-transparent px-2.5 text-center text-xs font-medium text-foreground tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <span className="flex h-full items-center border-l border-border/70 bg-muted/40 px-2 text-[11px] font-medium text-muted-foreground select-none">
              MB
            </span>
          </div>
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
          <Button
            size="sm"
            variant="secondary"
            loading={clearingCache}
            onClick={() => void handleClearCache()}
          >
            立即清理
          </Button>
        </SettingRow>
      </SectionCard>

      {/* 窗口与更新 */}
      <SectionCard title="窗口与更新">
        <SettingRow
          title="关闭窗口时"
          subtitle="点击标题栏关闭按钮或按 Alt+F4 时的行为"
        >
          <Segmented
            ariaLabel="关闭窗口行为"
            options={CLOSE_BEHAVIOR_OPTIONS}
            value={cfg?.confirmOnClose === false ? 'exit' : 'ask'}
            onValueChange={(value) => void handleCloseBehaviorChange(value)}
          />
        </SettingRow>

        <SettingRow
          title="启动时自动检查更新"
          subtitle="开启后每次启动应用会在后台静默查询 GitHub Releases 新版本"
        >
          <Switch
            aria-label="启动时自动检查更新"
            checked={cfg?.autoCheckUpdate ?? true}
            onCheckedChange={(checked) => void handleAutoCheckUpdateChange(checked)}
          />
        </SettingRow>
      </SectionCard>

      {/* 故障排查与日志 */}
      <SectionCard
        title="日志与诊断"
        description="仅记录启动/退出与异常错误，已自动清除账号 ID、昵称、Cookie 等隐私信息"
      >
        <SettingRow
          icon={FileText}
          title="运行与诊断日志"
          subtitle={
            logInfo
              ? logInfo.fileCount > 0
                ? logInfo.errorCount > 0 || logInfo.warnCount > 0
                  ? `记录到 ${logInfo.errorCount} 条错误、${logInfo.warnCount} 条警告 · ${logInfo.fileCount} 个文件（${formatBytes(logInfo.totalBytes)}，保留 7 天）`
                  : `运行正常，暂无异常记录 · ${logInfo.fileCount} 个文件（${formatBytes(logInfo.totalBytes)}，保留 7 天）`
                : '暂无日志文件，遇到异常时会自动记录'
              : '正在读取日志信息…'
          }
        >
          <Button
            size="sm"
            variant="secondary"
            loading={copyingDiagnostic}
            onClick={() => void handleCopyDiagnostic()}
          >
            <Copy className="size-3.5" />
            复制诊断信息
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void handleOpenLogDir()}>
            <FolderOpen className="size-3.5" />
            打开日志目录
          </Button>
        </SettingRow>
      </SectionCard>

      {/* 外观 */}
      <SectionCard title="外观">
        <SettingRow title="应用主题" subtitle="浅色与深色模式无缝切换，支持跟随系统">
          <Segmented
            ariaLabel="应用主题"
            options={THEME_OPTIONS.map((opt) => {
              const Icon = opt.icon
              return {
                value: opt.value,
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <Icon className="size-3.5" />
                    {opt.label}
                  </span>
                )
              }
            })}
            value={themeMode}
            onValueChange={(next) => {
              onThemeModeChange(next)
            }}
          />
        </SettingRow>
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
      <Dialog
        open={logoutOpen}
        onOpenChange={(next) => {
          if (!loggingOut) setLogoutOpen(next)
        }}
        title="确认退出当前 B 站账号？"
        description={
          cfg?.account?.name
            ? `将清除本地保存的「${cfg.account.name}」登录凭证，退出后无法拉取全部表情包、直播间表情与已关注主播。`
            : '将清除本地保存的登录 Cookie，退出后无法拉取全部表情包、直播间表情与已关注主播。'
        }
        className="sm:max-w-md"
        footer={
          <div className="flex w-full items-center justify-end gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={loggingOut}
              onClick={() => setLogoutOpen(false)}
            >
              取消
            </Button>
            <Button
              size="sm"
              variant="danger"
              loading={loggingOut}
              onClick={() => void handleConfirmLogout()}
            >
              <LogOut className="size-3.5" />
              确认退出
            </Button>
          </div>
        }
      >
        <p className="rounded-xl border border-border/70 bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
          已下载到本地的表情包、收藏集以及固定的常用搜索项不会被删除，下次重新扫码或填写 Cookie 即可恢复。
        </p>
      </Dialog>
    </div>
  )
}
