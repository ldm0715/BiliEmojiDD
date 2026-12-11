import { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Toaster } from 'sonner'
import type { AppInfo, AppPage, ConfigSnapshot } from '@shared/types'
import { useTheme } from '@/hooks/useTheme'
import { Sidebar } from '@/components/Sidebar'
import { TitleBar } from '@/components/TitleBar'
import { HomePage } from '@/pages/HomePage'
import { EmojiPage } from '@/pages/EmojiPage'
import { DressPage } from '@/pages/DressPage'
import { DownloadPage } from '@/pages/DownloadPage'
import { SettingPage } from '@/pages/SettingPage'

export function App() {
  const [page, setPage] = useState<AppPage>('home')
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null)
  const [configSnapshot, setConfigSnapshot] = useState<ConfigSnapshot | null>(null)
  const { mode, isDark, setMode, toggle } = useTheme()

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

  const renderPage = () => {
    switch (page) {
      case 'home':
        return <HomePage onNavigate={setPage} snapshot={configSnapshot} />
      case 'emoji':
        return <EmojiPage />
      case 'dress':
        return <DressPage />
      case 'download':
        return <DownloadPage />
      case 'setting':
        return (
          <SettingPage
            themeMode={mode}
            onThemeModeChange={setMode}
            snapshot={configSnapshot}
            onSnapshotChange={setConfigSnapshot}
            appInfo={appInfo}
          />
        )
    }
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground">
      <TitleBar isDark={isDark} onToggleTheme={toggle} version={appInfo?.version} />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar activePage={page} onSelect={setPage} />

        <main className="min-w-0 flex-1 overflow-y-auto px-8 py-6">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={page}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14, ease: 'easeOut' }}
            >
              {renderPage()}
            </motion.div>
          </AnimatePresence>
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
