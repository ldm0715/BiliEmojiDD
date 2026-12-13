import { useCallback, useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import type { ThemeMode } from '@shared/types'
import {
  cancelLiquidThemeTransition,
  isLiquidThemeTransitionActive,
  runLiquidThemeTransition,
  supportsLiquidThemeClip
} from '@/lib/liquidThemeTransition'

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
  document.getElementById('root')?.classList.remove('dark')
  document.documentElement.classList.toggle('dark', dark)
}

function resolvePourOrigin(origin?: ThemeTransitionOrigin): ThemeTransitionOrigin {
  const vw = window.innerWidth || 1064
  const vh = window.innerHeight || 694
  if (origin && Number.isFinite(origin.x) && Number.isFinite(origin.y)) {
    return {
      x: Math.max(16, Math.min(vw - 16, origin.x)),
      y: Math.max(8, Math.min(vh - 40, origin.y))
    }
  }
  const toggleBtn = document.querySelector<HTMLElement>('[data-theme-toggle="true"]')
  if (toggleBtn) {
    const rect = toggleBtn.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      return {
        x: rect.left + rect.width / 2,
        y: rect.bottom - 2
      }
    }
  }
  return { x: Math.max(16, vw - 132), y: 36 }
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

  useEffect(() => {
    return () => {
      cancelLiquidThemeTransition(false)
    }
  }, [])

  const setMode = useCallback((next: ThemeMode, origin?: ThemeTransitionOrigin) => {
    // 主题过渡动画进行中忽略重复切换请求，避免界面状态撕裂
    if (isLiquidThemeTransitionActive()) {
      return
    }
    const nextDark = resolveDark(next)
    const currentDark = document.documentElement.classList.contains('dark')
    localStorage.setItem(STORAGE_KEY, next)
    void window.api.updateConfig({ theme: next }).catch(() => undefined)

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (nextDark === currentDark || reducedMotion || !supportsLiquidThemeClip()) {
      cancelLiquidThemeTransition(false)
      setModeState(next)
      setIsDark(nextDark)
      applyDarkClass(nextDark)
      return
    }

    const pourOrigin = resolvePourOrigin(origin)

    runLiquidThemeTransition({
      targetDark: nextDark,
      origin: pourOrigin,
      onCommit: () => {
        flushSync(() => {
          setModeState(next)
          setIsDark(nextDark)
        })
        applyDarkClass(nextDark)
      }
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
