import { useLayoutEffect, useMemo, useRef, type CSSProperties } from 'react'
import type { GridComponents } from 'react-virtuoso'
import type { GridDensity } from '@/types/navigation'

function SpacerTop() {
  return <div className="h-4" />
}

function SpacerBottom() {
  return <div className="h-4" />
}

function SpacerBottomDock() {
  return <div className="h-20" />
}

function SidebarSpacer() {
  return <div className="h-2.5" />
}

/**
 * 详情分栏左侧快速切换列表的虚拟化留白组件（保持模块级稳定引用）。
 */
export const VIRTUAL_SIDEBAR_COMPONENTS = {
  Header: SidebarSpacer,
  Footer: SidebarSpacer
}

/**
 * 标准虚拟列表上下留白组件（保持模块级稳定引用，避免 Virtuoso 重复重建）。
 */
export const VIRTUAL_LIST_COMPONENTS = {
  Header: SpacerTop,
  Footer: SpacerBottom
}

/**
 * 上下视口预渲染缓冲区（像素）。
 * 仅使用对称的 increaseViewportBy，不与单向 overscan 混用，
 * 避免列表触底或数据量较小时触发 react-virtuoso 内部 visibleRange 乒乓死循环。
 */
export const VIRTUAL_GRID_INCREASE_VIEWPORT = 320

/**
 * 标准虚拟网格上下留白组件（保持模块级稳定引用，避免 VirtuosoGrid 重复重建）。
 */
export const VIRTUAL_GRID_COMPONENTS: GridComponents = {
  Header: SpacerTop,
  Footer: SpacerBottom
}

/**
 * 带底部悬浮 SelectionDock 时的虚拟网格留白组件，避免末行卡片被遮挡。
 */
export const VIRTUAL_GRID_DOCK_COMPONENTS: GridComponents = {
  Header: SpacerTop,
  Footer: SpacerBottomDock
}

export interface GridDensityPreset {
  minWidth: string
  gap: string
  stagePadding?: string
}

export type GridDensityPresets = Record<GridDensity, GridDensityPreset>

/**
 * 网格密度切换时的 FLIP 挤压/舒展重排过渡：
 * 通过在容器上直接更新 --grid-min / --grid-gap CSS 变量，让新列数在同一 React 提交帧内同步生效
 * （绕开 react-virtuoso 对 listClassName 的延迟 store 派发），再在 useLayoutEffect 中对视口内卡片
 * 的内层节点施加 GPU 位移与缩放动画，不卸载虚拟列表、不干扰项尺寸测量且支持快速连点打断。
 */
export function useGridDensityTransition(
  density: GridDensity,
  presets: GridDensityPresets,
  enabled = true
): {
  ref: (node: HTMLDivElement | null) => void
  style: CSSProperties
} {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const prevDensityRef = useRef(density)
  const oldRectsRef = useRef<Map<string, DOMRect> | null>(null)

  // 用 callback ref 避免 AnimatePresence 旧页卸载时把已挂好的新页 ref 覆盖成 null
  const setContainerRef = useMemo(
    () => (node: HTMLDivElement | null) => {
      if (node !== null) {
        containerRef.current = node
      }
    },
    []
  )

  const preset = presets[density]
  const style = useMemo(
    () =>
      ({
        '--grid-min': preset.minWidth,
        '--grid-gap': preset.gap,
        ...(preset.stagePadding ? { '--grid-stage-pad': preset.stagePadding } : null)
      }) as CSSProperties,
    [preset.minWidth, preset.gap, preset.stagePadding]
  )

  if (prevDensityRef.current !== density) {
    const el = enabled ? containerRef.current : null
    if (el) {
      const containerRect = el.getBoundingClientRect()
      if (containerRect.width > 0 && containerRect.height > 0) {
        const rects = new Map<string, DOMRect>()
        const items = el.querySelectorAll<HTMLElement>('[data-index]')
        for (const item of items) {
          const idx = item.dataset.index
          const card = item.firstElementChild as HTMLElement | null
          if (!idx || !card) continue
          const rect = card.getBoundingClientRect()
          if (rect.width > 0 && rect.height > 0) {
            rects.set(idx, rect)
          }
        }
        oldRectsRef.current = rects
      } else {
        oldRectsRef.current = null
      }
    } else {
      oldRectsRef.current = null
    }
  }

  useLayoutEffect(() => {
    if (prevDensityRef.current === density) return
    prevDensityRef.current = density

    const oldRects = oldRectsRef.current
    oldRectsRef.current = null

    if (!enabled) return
    const el = containerRef.current
    if (!el || !oldRects || oldRects.size === 0) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

    const containerRect = el.getBoundingClientRect()
    if (containerRect.width === 0 || containerRect.height === 0) return

    const buffer = 80
    const viewTop = containerRect.top - buffer
    const viewBottom = containerRect.bottom + buffer
    const maxDeltaX = containerRect.width * 1.5
    const maxDeltaY = containerRect.height * 1.5
    const running: Animation[] = []

    const items = el.querySelectorAll<HTMLElement>('[data-index]')
    for (const item of items) {
      const idx = item.dataset.index
      const card = item.firstElementChild as HTMLElement | null
      if (!idx || !card || typeof card.animate !== 'function') continue

      const newRect = item.getBoundingClientRect()
      if (newRect.width <= 0 || newRect.height <= 0) continue
      if (newRect.bottom < viewTop || newRect.top > viewBottom) continue

      const oldRect = oldRects.get(idx)
      if (oldRect) {
        const dx = oldRect.left - newRect.left
        const dy = oldRect.top - newRect.top
        const sx = oldRect.width / newRect.width
        const sy = oldRect.height / newRect.height

        if (
          Math.abs(dx) > maxDeltaX ||
          Math.abs(dy) > maxDeltaY ||
          (Math.abs(dx) < 0.5 &&
            Math.abs(dy) < 0.5 &&
            Math.abs(sx - 1) < 0.01 &&
            Math.abs(sy - 1) < 0.01)
        ) {
          continue
        }

        running.push(
          card.animate(
            [
              {
                transformOrigin: '0 0',
                transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`
              },
              {
                transformOrigin: '0 0',
                transform: 'translate3d(0, 0, 0) scale(1, 1)'
              }
            ],
            {
              duration: 280,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)'
            }
          )
        )
      } else {
        running.push(
          card.animate(
            [
              { opacity: 0, transform: 'scale(0.92)' },
              { opacity: 1, transform: 'scale(1)' }
            ],
            {
              duration: 220,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)'
            }
          )
        )
      }
    }

    return () => {
      for (const anim of running) {
        anim.cancel()
      }
    }
  }, [density, enabled])

  return { ref: setContainerRef, style }
}
