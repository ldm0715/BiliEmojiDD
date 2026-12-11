import { useCallback, useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { Toaster } from 'sonner'
import type { AppInfo, AppPage, ConfigSnapshot } from '@shared/types'
import { useDownloadQueue } from '@/hooks/useDownloadQueue'
import { useTheme } from '@/hooks/useTheme'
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
  children
}: {
  active: boolean
  children: React.ReactNode
}) {
  return (
    <motion.div
      aria-hidden={!active}
      initial={false}
      animate={active ? { opacity: 1, y: 0 } : { opacity: 0, y: 4 }}
      transition={{ duration: 0.14, ease: 'easeOut' }}
      className={cn(
        'h-full overflow-y-auto px-8 py-6',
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
    return () => {
      unsubCookie()
    }
  }, [reloadConfig])

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground">
      <TitleBar isDark={isDark} onToggleTheme={toggle} version={appInfo?.version} />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar
          activePage={page}
          onSelect={navigate}
          queueCount={queue.items.length}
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
            <KeepAlivePane active={page === 'emoji'}>
              <EmojiPage
                snapshot={configSnapshot}
                queue={queue}
                onGoSetting={() => navigate('setting')}
              />
            </KeepAlivePane>
          )}

          {visitedPages.has('dress') && (
            <KeepAlivePane active={page === 'dress'}>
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
      />
    </div>
  )
}
