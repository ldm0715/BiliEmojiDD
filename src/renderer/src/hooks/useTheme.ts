import { useCallback, useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import type { ThemeMode } from '@shared/types'

const STORAGE_KEY = 'biliemojidd.theme'

export interface ThemeTransitionOrigin {
  x: number
  y: number
}

function resolveDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true
  if (mode === 'light') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

function applyDarkClass(dark: boolean): void {
  document.documentElement.classList.toggle('dark', dark)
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

  // 启动时从主进程持久化配置同步主题
  useEffect(() => {
    void window.api
      .getConfig()
      .then((snap) => {
        const persisted = snap.config.theme
        localStorage.setItem(STORAGE_KEY, persisted)
        setModeState(persisted)
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    const apply = (nextMode: ThemeMode): void => {
      const dark = resolveDark(nextMode)
      setIsDark(dark)
      applyDarkClass(dark)
    }

    apply(mode)

    if (mode !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (): void => apply('system')
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [mode])

  const setMode = useCallback((next: ThemeMode, _origin?: ThemeTransitionOrigin) => {
    const nextDark = resolveDark(next)
    const currentDark = document.documentElement.classList.contains('dark')
    localStorage.setItem(STORAGE_KEY, next)
    void window.api.updateConfig({ theme: next }).catch(() => undefined)

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => unknown
    }

    if (nextDark === currentDark || reducedMotion || !doc.startViewTransition) {
      setModeState(next)
      setIsDark(nextDark)
      applyDarkClass(nextDark)
      return
    }

    // 交由 CSS ::view-transition-new(root) 纯 GPU 合成淡入，避免首帧闪烁与光栅化卡顿
    doc.startViewTransition(() => {
      flushSync(() => {
        setModeState(next)
        setIsDark(nextDark)
      })
      applyDarkClass(nextDark)
    })
  }, [])

  const toggle = useCallback(
    (origin?: ThemeTransitionOrigin) => {
      setMode(isDark ? 'light' : 'dark', origin)
    },
    [isDark, setMode]
  )

  return { mode, isDark, setMode, toggle }
}
