import { useCallback, useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { Toaster } from 'sonner'
import type { AppInfo, AppPage, ConfigSnapshot } from '@shared/types'
import { useDownloadQueue } from '@/hooks/useDownloadQueue'
import { useTheme } from '@/hooks/useTheme'
import Checkbox from '@/components/smoothui/checkbox'
import Dialog from '@/components/smoothui/dialog'
import { EASE_OUT } from '@/components/smoothui/lib/animation'
import { Button } from '@/components/ui/button'
import { CommandPalette } from '@/components/CommandPalette'
import { Sidebar } from '@/components/Sidebar'
import { TitleBar } from '@/components/TitleBar'
import { HomePage } from '@/pages/HomePage'
import { EmojiPage } from '@/pages/EmojiPage'
import { DressPage } from '@/pages/DressPage'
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
    <motion.div
      inert={!active}
      initial={false}
      animate={active ? { opacity: 1, y: 0 } : { opacity: 0, y: 6 }}
      transition={{ duration: 0.16, ease: EASE_OUT }}
      className={cn(
        'absolute inset-0 h-full',
        scrollable ? 'overflow-y-auto' : 'overflow-hidden',
        active ? 'visible z-10' : 'invisible pointer-events-none z-0'
      )}
    >
      {children}
    </motion.div>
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

  const reloadConfig = useCallback(async () => {
    try {
      const snap = await window.api.getConfig()
      setConfigSnapshot(snap)
    } catch {
      // ignore
    }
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
          '4': 'download',
          '5': 'setting'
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
    void window.api.getAppInfo().then(setAppInfo)
    void reloadConfig().then(() => {
      void window.api.ensureCookieChecked().catch(() => undefined)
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
      unsubCookie()
      unsubClose()
    }
  }, [reloadConfig])

  return (
    <div className="app-canvas flex h-screen w-screen overflow-hidden text-foreground">
      {/* 全高可折叠桌面侧边栏 */}
      <Sidebar
        activePage={page}
        onSelect={navigate}
        queueCount={queue.items.length}
        snapshot={configSnapshot}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebar}
        version={appInfo?.version}
      />

      {/* 右侧主容器：融合式顶栏 + 满屏独立工作区 */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TitleBar
          activePage={page}
          isDark={isDark}
          onToggleTheme={toggle}
          onOpenCommand={() => setCommandOpen(true)}
        />

        <main className="relative min-h-0 flex-1 overflow-hidden">
          {visitedPages.has('home') && (
            <KeepAlivePane active={page === 'home'} scrollable>
              <HomePage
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
        position="bottom-right"
        richColors
        closeButton
        offset={16}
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
