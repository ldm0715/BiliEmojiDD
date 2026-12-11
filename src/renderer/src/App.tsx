import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { AppInfo, AppPage } from '@shared/types'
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
  const { mode, isDark, setMode, toggle } = useTheme()

  useEffect(() => {
    void window.api.getAppInfo().then(setAppInfo)
  }, [])

  const renderPage = () => {
    switch (page) {
      case 'home':
        return <HomePage onNavigate={setPage} />
      case 'emoji':
        return <EmojiPage />
      case 'dress':
        return <DressPage />
      case 'download':
        return <DownloadPage />
      case 'setting':
        return <SettingPage themeMode={mode} onThemeModeChange={setMode} />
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
    </div>
  )
}
