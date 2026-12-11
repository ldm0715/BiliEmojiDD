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

  const setMode = useCallback((next: ThemeMode, origin?: ThemeTransitionOrigin) => {
    const nextDark = resolveDark(next)
    const currentDark = document.documentElement.classList.contains('dark')
    localStorage.setItem(STORAGE_KEY, next)
    void window.api.updateConfig({ theme: next }).catch(() => undefined)

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> }
    }

    // 实际明暗没有变化、或系统开启减少动效时直接更新
    if (nextDark === currentDark || reducedMotion || !doc.startViewTransition) {
      setModeState(next)
      setIsDark(nextDark)
      applyDarkClass(nextDark)
      return
    }

    const x = origin?.x ?? window.innerWidth - 132
    const y = origin?.y ?? 22
    const maxRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    )

    const transition = doc.startViewTransition(() => {
      flushSync(() => {
        setModeState(next)
        setIsDark(nextDark)
      })
      applyDarkClass(nextDark)
    })

    void transition.ready.then(() => {
      const clipPath = [
        `circle(0px at ${x}px ${y}px)`,
        `circle(${maxRadius}px at ${x}px ${y}px)`
      ]
      // 亮→暗：旧亮色画面向按钮中心收起；暗→亮：新亮色画面从按钮中心展开
      document.documentElement.animate(
        {
          clipPath: nextDark ? [...clipPath].reverse() : clipPath
        },
        {
          duration: 440,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'both',
          pseudoElement: nextDark
            ? '::view-transition-old(root)'
            : '::view-transition-new(root)'
        }
      )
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
