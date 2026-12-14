import { useCallback, useEffect, useState } from 'react'
import { Toaster, toast } from 'sonner'
import type { AppInfo, AppPage, ConfigSnapshot, UpdateCheckResult } from '@shared/types'
import { useDownloadQueue } from '@/hooks/useDownloadQueue'
import { useTheme } from '@/hooks/useTheme'
import Checkbox from '@/components/smoothui/checkbox'
import Dialog from '@/components/smoothui/dialog'
import { Button } from '@/components/ui/button'
import { CommandPalette } from '@/components/CommandPalette'
import {
  Sidebar,
  SIDEBAR_COLLAPSED_WIDTH,
  SIDEBAR_EXPANDED_WIDTH
} from '@/components/Sidebar'
import { TitleBar } from '@/components/TitleBar'
import { UpdateDialog } from '@/components/UpdateDialog'
import { HomePage } from '@/pages/HomePage'
import { EmojiPage } from '@/pages/EmojiPage'
import { DressPage } from '@/pages/DressPage'
import { GachaPage } from '@/pages/GachaPage'
import { DownloadPage } from '@/pages/DownloadPage'
import { SettingPage } from '@/pages/SettingPage'
import type { NavigationIntent, NavigationIntentPayload } from '@/types/navigation'
import { cn } from '@/lib/utils'

function KeepAlivePane({
  active,
  scrollable = false,
  children
}: {
  active: boolean
  scrollable?: boolean
  children: React.ReactNode
}) {
  return (
    <div
      inert={!active}
      className={cn(
        'absolute inset-0 h-full',
        scrollable ? 'overflow-y-auto' : 'overflow-hidden',
        active
          ? 'visible z-10 opacity-100 transition-opacity duration-120 ease-out motion-reduce:transition-none'
          : 'invisible pointer-events-none z-0 opacity-0 [contain:strict]'
      )}
    >
      {children}
    </div>
  )
}

const SIDEBAR_STORAGE_KEY = 'biliemojidd.sidebar.collapsed'

export function App() {
  const [page, setPage] = useState<AppPage>('home')
  const [visitedPages, setVisitedPages] = useState<Set<AppPage>>(() => new Set(['home']))
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1'
    } catch {
      return false
    }
  })
  const [commandOpen, setCommandOpen] = useState(false)
  const [intent, setIntent] = useState<NavigationIntent | null>(null)
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null)
  const [configSnapshot, setConfigSnapshot] = useState<ConfigSnapshot | null>(null)
  const [closePromptOpen, setClosePromptOpen] = useState(false)
  const [rememberClose, setRememberClose] = useState(false)
  const [closing, setClosing] = useState(false)
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null)
  const [updateDialogOpen, setUpdateDialogOpen] = useState(false)

  const handleOpenUpdateDialog = useCallback((res: UpdateCheckResult) => {
    setUpdateInfo(res)
    setUpdateDialogOpen(true)
  }, [])

  const { mode, isDark, setMode, toggle } = useTheme()
  const queue = useDownloadQueue()

  const navigate = useCallback((next: AppPage) => {
    setVisitedPages((prev) => {
      if (prev.has(next)) return prev
      const copy = new Set(prev)
      copy.add(next)
      return copy
    })
    setPage(next)
  }, [])

  const dispatchIntent = useCallback(
    (raw: NavigationIntentPayload) => {
      const nextIntent: NavigationIntent = { ...raw, id: Date.now() + Math.random() }
      navigate(nextIntent.page)
      setIntent(nextIntent)
    },
    [navigate]
  )

  const consumeIntent = useCallback((id: number) => {
    setIntent((prev) => (prev && prev.id === id ? null : prev))
  }, [])

  const handleGoSetting = useCallback(() => {
    navigate('setting')
  }, [navigate])

  const handleOpenCommand = useCallback(() => {
    setCommandOpen(true)
  }, [])

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0')
      } catch {
        // ignore storage error
      }
      return next
    })
  }, [])

  const reloadConfig = useCallback(async (): Promise<ConfigSnapshot | null> => {
    try {
      const snap = await window.api.getConfig()
      setConfigSnapshot(snap)
      return snap
    } catch {
      return null
    }
  }, [])

  const handleSkipUpdateVersion = useCallback(async (version: string): Promise<void> => {
    const next = await window.api.updateConfig({ ignoredUpdateVersion: version })
    setConfigSnapshot(next)
    toast.success(`已跳过 v${version} 的自动弹窗提醒`)
  }, [])

  const handleCloseDialogOpenChange = useCallback((open: boolean) => {
    setClosePromptOpen(open)
    if (!open) {
      setRememberClose(false)
      void window.api.windowCancelClose().catch(() => undefined)
    }
  }, [])

  const handleConfirmClose = useCallback(async () => {
    setClosing(true)
    try {
      if (rememberClose) {
        const next = await window.api.updateConfig({ confirmOnClose: false })
        setConfigSnapshot(next)
      }
      setClosePromptOpen(false)
      await window.api.windowForceClose()
    } catch {
      setClosing(false)
      setClosePromptOpen(false)
      setRememberClose(false)
      void window.api.windowCancelClose().catch(() => undefined)
    }
  }, [rememberClose])

  // 全局快捷键：Ctrl+K 命令面板，Alt+1..5 切换工作区
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault()
        setCommandOpen((v) => !v)
        return
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const map: Record<string, AppPage> = {
          '1': 'home',
          '2': 'emoji',
          '3': 'dress',
          '4': 'gacha',
          '5': 'download',
          '6': 'setting'
        }
        const target = map[e.key]
        if (target) {
          e.preventDefault()
          navigate(target)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [navigate])

  useEffect(() => {
    let cancelled = false
    let updateTimer: number | null = null

    void window.api.getAppInfo().then((info) => {
      if (!cancelled) setAppInfo(info)
    })
    void reloadConfig().then((snap) => {
      if (cancelled) return
      void window.api.ensureCookieChecked().catch(() => undefined)
      // 启用启动自动检查更新时，延迟 1.8 秒静默查询一次，发现新版本后弹出更新详情框
      if (snap?.config.autoCheckUpdate) {
        updateTimer = window.setTimeout(() => {
          updateTimer = null
          void window.api
            .checkUpdate()
            .then((res) => {
              if (cancelled || !res.hasUpdate) return
              setUpdateInfo(res)
              // 仅抑制已跳过版本的启动自动弹窗，设置页手动检查更新仍可查看
              const skipped = (snap.config.ignoredUpdateVersion ?? '').trim().replace(/^v/i, '')
              if (skipped && skipped === res.latestVersion) return
              setUpdateDialogOpen(true)
            })
            .catch(() => undefined)
        }, 1800)
      }
    })

    const unsubCookie = window.api.onCookieStateChange((ev) => {
      setConfigSnapshot((prev) =>
        prev
          ? {
              ...prev,
              cookieState: ev.state,
              config: { ...prev.config, account: ev.account }
            }
          : prev
      )
    })

    const unsubClose = window.api.onWindowCloseRequested(() => {
      setRememberClose(false)
      setClosePromptOpen(true)
    })

    return () => {
      cancelled = true
      if (updateTimer !== null) window.clearTimeout(updateTimer)
      unsubCookie()
      unsubClose()
    }
  }, [reloadConfig])

  return (
    <div className="app-canvas relative flex h-screen w-screen overflow-hidden text-foreground">
      {/* 全高可折叠桌面侧边栏：展开时固定为 204px，折叠时固定为 60px；侧栏本体使用纯 GPU 浮层展开/收起，右侧主容器仅切一次宽度避免逐帧触发布局重排与虚拟列表重测 */}
      <div
        style={{
          width: sidebarCollapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_EXPANDED_WIDTH
        }}
        className="relative z-30 h-full shrink-0"
      >
        <div
          style={{
            width: SIDEBAR_EXPANDED_WIDTH,
            clipPath: sidebarCollapsed
              ? `inset(0 ${SIDEBAR_EXPANDED_WIDTH - SIDEBAR_COLLAPSED_WIDTH}px 0 0)`
              : 'inset(0 0 0 0)'
          }}
          className="absolute inset-y-0 left-0 h-full overflow-hidden border-r border-border/70 bg-surface transition-[clip-path] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        >
          <Sidebar
            activePage={page}
            onSelect={navigate}
            queueCount={queue.items.length}
            snapshot={configSnapshot}
            collapsed={sidebarCollapsed}
            onToggleCollapse={toggleSidebar}
            version={appInfo?.version}
          />
          <span
            aria-hidden="true"
            style={{
              transform: `translate3d(${sidebarCollapsed ? SIDEBAR_COLLAPSED_WIDTH - 1 : SIDEBAR_EXPANDED_WIDTH - 1}px, 0, 0)`
            }}
            className="pointer-events-none absolute inset-y-0 left-0 w-px bg-border/70 transition-transform duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          />
        </div>
      </div>

      {/* 右侧主容器：右边缘始终贴紧窗口，宽度仅随折叠状态切换一次 */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TitleBar
          activePage={page}
          isDark={isDark}
          onToggleTheme={toggle}
          onOpenCommand={handleOpenCommand}
        />

        <main className="relative min-h-0 flex-1 overflow-hidden">
          {visitedPages.has('home') && (
            <KeepAlivePane active={page === 'home'} scrollable>
              <HomePage
                active={page === 'home'}
                onNavigate={navigate}
                onIntent={dispatchIntent}
                snapshot={configSnapshot}
                queueItems={queue.items}
              />
            </KeepAlivePane>
          )}

          {visitedPages.has('emoji') && (
            <KeepAlivePane active={page === 'emoji'}>
              <EmojiPage
                active={page === 'emoji'}
                snapshot={configSnapshot}
                queue={queue}
                onGoSetting={handleGoSetting}
                intent={intent}
                onIntentConsumed={consumeIntent}
              />
            </KeepAlivePane>
          )}

          {visitedPages.has('dress') && (
            <KeepAlivePane active={page === 'dress'}>
              <DressPage
                active={page === 'dress'}
                snapshot={configSnapshot}
                queue={queue}
                onGoSetting={handleGoSetting}
                onOpenGacha={(summary) => dispatchIntent({ page: 'gacha', summary })}
                intent={intent}
                onIntentConsumed={consumeIntent}
              />
            </KeepAlivePane>
          )}

          {visitedPages.has('gacha') && (
            <KeepAlivePane active={page === 'gacha'}>
              <GachaPage
                active={page === 'gacha'}
                intent={intent}
                onIntentConsumed={consumeIntent}
              />
            </KeepAlivePane>
          )}

          {visitedPages.has('download') && (
            <KeepAlivePane active={page === 'download'}>
              <DownloadPage snapshot={configSnapshot} queue={queue} />
            </KeepAlivePane>
          )}

          {visitedPages.has('setting') && (
            <KeepAlivePane active={page === 'setting'} scrollable>
              <SettingPage
                active={page === 'setting'}
                themeMode={mode}
                onThemeModeChange={setMode}
                snapshot={configSnapshot}
                onSnapshotChange={setConfigSnapshot}
                appInfo={appInfo}
                updateInfo={updateInfo}
                onUpdateFound={handleOpenUpdateDialog}
              />
            </KeepAlivePane>
          )}
        </main>
      </div>

      <CommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        onNavigate={navigate}
        onIntent={dispatchIntent}
        isDark={isDark}
        onToggleTheme={toggle}
        downloadDir={configSnapshot?.config.downloadDir}
        queueCount={queue.items.length}
      />

      <Toaster
        theme={isDark ? 'dark' : 'light'}
        position="bottom-center"
        richColors
        closeButton
        offset={16}
        style={
          {
            '--toast-content-offset': `${(sidebarCollapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_EXPANDED_WIDTH) / 2}px`
          } as React.CSSProperties
        }
      />

      <UpdateDialog
        open={updateDialogOpen}
        onOpenChange={setUpdateDialogOpen}
        update={updateInfo}
        ignoredVersion={configSnapshot?.config.ignoredUpdateVersion}
        onSkipVersion={handleSkipUpdateVersion}
      />

      <Dialog
        open={closePromptOpen}
        onOpenChange={handleCloseDialogOpenChange}
        title="退出 BiliEmojiDD？"
        description="退出后正在进行的下载任务会被中断。"
        className="sm:max-w-md"
        footer={
          <div className="flex w-full items-center justify-end gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => handleCloseDialogOpenChange(false)}
            >
              取消
            </Button>
            <Button
              size="sm"
              variant="primary"
              loading={closing}
              onClick={() => void handleConfirmClose()}
            >
              退出应用
            </Button>
          </div>
        }
      >
        <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border/70 bg-muted/30 px-3 py-2.5 text-xs text-foreground">
          <Checkbox checked={rememberClose} onCheckedChange={setRememberClose} />
          <span>记住我的选择，下次点击关闭直接退出</span>
        </label>
      </Dialog>
    </div>
  )
}
