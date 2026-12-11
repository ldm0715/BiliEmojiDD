import { useCallback, useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { Toaster } from 'sonner'
import type { AppInfo, AppPage, ConfigSnapshot } from '@shared/types'
import { useDownloadQueue } from '@/hooks/useDownloadQueue'
import { useTheme } from '@/hooks/useTheme'
import Checkbox from '@/components/smoothui/checkbox'
import Dialog from '@/components/smoothui/dialog'
import { Button } from '@/components/ui/button'
import { Sidebar } from '@/components/Sidebar'
import { TitleBar } from '@/components/TitleBar'
import { HomePage } from '@/pages/HomePage'
import { EmojiPage } from '@/pages/EmojiPage'
import { DressPage } from '@/pages/DressPage'
import { DownloadPage } from '@/pages/DownloadPage'
import { SettingPage } from '@/pages/SettingPage'
import { cn } from '@/lib/utils'

function KeepAlivePane({
  active,
  scrollable = true,
  children
}: {
  active: boolean
  scrollable?: boolean
  children: React.ReactNode
}) {
  return (
    <motion.div
      aria-hidden={!active}
      initial={false}
      animate={active ? { opacity: 1, y: 0 } : { opacity: 0, y: 4 }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
      className={cn(
        'h-full',
        scrollable ? 'overflow-y-auto' : 'overflow-hidden',
        active ? 'block' : 'hidden'
      )}
    >
      {children}
    </motion.div>
  )
}

export function App() {
  const [page, setPage] = useState<AppPage>('home')
  // 记录已经访问过的页面，按需首次挂载后常驻以保留搜索/分页/详情状态
  const [visitedPages, setVisitedPages] = useState<Set<AppPage>>(() => new Set(['home']))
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

  useEffect(() => {
    void window.api.getAppInfo().then(setAppInfo)
    void reloadConfig().then(() => {
      // 启动时按需触发一次 Cookie 状态检查（本地记录新鲜时零网络请求）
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
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground">
      <TitleBar isDark={isDark} onToggleTheme={toggle} version={appInfo?.version} />

      <div className="app-canvas flex min-h-0 flex-1 overflow-hidden">
        <Sidebar
          activePage={page}
          onSelect={navigate}
          queueCount={queue.items.length}
          snapshot={configSnapshot}
        />

        <main className="min-w-0 flex-1 overflow-hidden">
          {visitedPages.has('home') && (
            <KeepAlivePane active={page === 'home'}>
              <HomePage
                onNavigate={navigate}
                snapshot={configSnapshot}
                queueItems={queue.items}
              />
            </KeepAlivePane>
          )}

          {visitedPages.has('emoji') && (
            <KeepAlivePane active={page === 'emoji'} scrollable={false}>
              <EmojiPage
                snapshot={configSnapshot}
                queue={queue}
                onGoSetting={() => navigate('setting')}
              />
            </KeepAlivePane>
          )}

          {visitedPages.has('dress') && (
            <KeepAlivePane active={page === 'dress'} scrollable={false}>
              <DressPage
                active={page === 'dress'}
                snapshot={configSnapshot}
                queue={queue}
              />
            </KeepAlivePane>
          )}

          {visitedPages.has('download') && (
            <KeepAlivePane active={page === 'download'}>
              <DownloadPage snapshot={configSnapshot} queue={queue} />
            </KeepAlivePane>
          )}

          {visitedPages.has('setting') && (
            <KeepAlivePane active={page === 'setting'}>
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
