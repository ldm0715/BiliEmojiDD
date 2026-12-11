import { useCallback, useEffect, useState } from 'react'
import type { ThemeMode } from '@shared/types'

const STORAGE_KEY = 'biliemojidd.theme'

function resolveDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true
  if (mode === 'light') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function useTheme() {
  const [mode, setModeState] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      return saved
    }
    return 'system'
  })

  const [isDark, setIsDark] = useState<boolean>(() => resolveDark(mode))

  useEffect(() => {
    const apply = (nextMode: ThemeMode): void => {
      const dark = resolveDark(nextMode)
      setIsDark(dark)
      document.documentElement.classList.toggle('dark', dark)
    }

    apply(mode)

    if (mode !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (): void => apply('system')
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [mode])

  const setMode = useCallback((next: ThemeMode) => {
    localStorage.setItem(STORAGE_KEY, next)
    setModeState(next)
  }, [])

  const toggle = useCallback(() => {
    setMode(isDark ? 'light' : 'dark')
  }, [isDark, setMode])

  return { mode, isDark, setMode, toggle }
}
