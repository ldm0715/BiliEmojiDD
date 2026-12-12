import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface WindowState {
  width: number
  height: number
  x?: number
  y?: number
  maximized: boolean
}

export interface WindowStateDefaults {
  width: number
  height: number
  minWidth: number
  minHeight: number
}

export const DEFAULT_WINDOW_METRICS: WindowStateDefaults = {
  width: 1120,
  height: 740,
  minWidth: 1064,
  minHeight: 694
}

export interface WindowMinSize {
  width: number
  height: number
}

const FILENAME = 'window_state.json'
const MIN_VISIBLE_X = 80
const MIN_VISIBLE_Y = 40

function isFiniteInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function overlapArea(a: Rect, b: Rect): { w: number; h: number } {
  const x1 = Math.max(a.x, b.x)
  const y1 = Math.max(a.y, b.y)
  const x2 = Math.min(a.x + a.width, b.x + b.width)
  const y2 = Math.min(a.y + a.height, b.y + b.height)
  return {
    w: Math.max(0, x2 - x1),
    h: Math.max(0, y2 - y1)
  }
}

/**
 * 计算当前屏幕工作区下生效的最小窗口尺寸：
 * - 常规屏幕保持默认最小尺寸（1064 x 694）
 * - 高 DPI 缩放或小屏工作区小于默认最小尺寸时自动退让到工作区上限，避免窗口溢出屏幕或被任务栏遮挡
 */
export function resolveEffectiveMinSize(
  workArea: Rect | null | undefined,
  defaults: WindowStateDefaults = DEFAULT_WINDOW_METRICS
): WindowMinSize {
  if (!workArea || !isFiniteInt(workArea.width) || !isFiniteInt(workArea.height)) {
    return { width: defaults.minWidth, height: defaults.minHeight }
  }
  const areaW = Math.max(1, Math.trunc(workArea.width))
  const areaH = Math.max(1, Math.trunc(workArea.height))
  return {
    width: Math.min(defaults.minWidth, areaW),
    height: Math.min(defaults.minHeight, areaH)
  }
}

/**
 * 为指定窗口矩形匹配目标屏幕工作区；未命中或未传坐标时回落主屏。
 */
export function findTargetWorkArea(
  rect: Pick<WindowState, 'width' | 'height' | 'x' | 'y'>,
  workAreas: Rect[]
): Rect | undefined {
  if (workAreas.length === 0) return undefined
  if (rect.x !== undefined && rect.y !== undefined) {
    const candidate: Rect = { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
    const matched = workAreas.find((area) => {
      const ov = overlapArea(candidate, area)
      return ov.w >= MIN_VISIBLE_X && ov.h >= MIN_VISIBLE_Y
    })
    if (matched) return matched
  }
  return workAreas[0]
}

/**
 * 校验并收敛窗口尺寸与坐标：
 * - 尺寸收敛在当前屏幕生效最小宽高与工作区宽高之间
 * - 若传入屏幕工作区列表，确保至少有一块足够可见的区域落在某块屏幕上（防止外接屏拔掉后窗口跑出屏幕外）
 * - 坐标超出所有屏幕时丢弃 x/y，让系统居中显示
 */
export function resolveWindowState(
  raw: Partial<WindowState> | null | undefined,
  workAreas: Rect[],
  defaults: WindowStateDefaults = DEFAULT_WINDOW_METRICS
): WindowState {
  let width = isFiniteInt(raw?.width) ? Math.trunc(raw.width) : defaults.width
  let height = isFiniteInt(raw?.height) ? Math.trunc(raw.height) : defaults.height

  const maximized = raw?.maximized === true
  let x = isFiniteInt(raw?.x) ? Math.trunc(raw.x) : undefined
  let y = isFiniteInt(raw?.y) ? Math.trunc(raw.y) : undefined

  if (workAreas.length > 0) {
    let targetArea = workAreas[0]
    let matched: Rect | undefined

    if (x !== undefined && y !== undefined) {
      const probeW = Math.max(1, width)
      const probeH = Math.max(1, height)
      const candidate: Rect = { x, y, width: probeW, height: probeH }
      matched = workAreas.find((area) => {
        const ov = overlapArea(candidate, area)
        return ov.w >= MIN_VISIBLE_X && ov.h >= MIN_VISIBLE_Y
      })
      if (matched) {
        targetArea = matched
      } else {
        // 原位置已不在任何可用屏幕上（如外接显示器断开），退回主屏居中
        x = undefined
        y = undefined
      }
    }

    const effMin = resolveEffectiveMinSize(targetArea, defaults)
    width = Math.max(effMin.width, Math.min(width, Math.trunc(targetArea.width)))
    height = Math.max(effMin.height, Math.min(height, Math.trunc(targetArea.height)))

    if (matched && x !== undefined && y !== undefined) {
      // 无边框窗口标题栏在顶部，防止缩放或最小尺寸变化后上沿跑出工作区导致无法拖动
      if (y < matched.y) {
        y = matched.y
      }
      const maxY = matched.y + matched.height - Math.min(MIN_VISIBLE_Y, height)
      if (y > maxY) {
        y = Math.max(matched.y, matched.y + matched.height - height)
      }
      const minX = matched.x - width + Math.min(MIN_VISIBLE_X, width)
      const maxX = matched.x + matched.width - Math.min(MIN_VISIBLE_X, width)
      if (x < minX) {
        x = matched.x
      } else if (x > maxX) {
        x = Math.max(matched.x, matched.x + matched.width - width)
      }
    }
  } else {
    width = Math.max(defaults.minWidth, width)
    height = Math.max(defaults.minHeight, height)
  }

  return { width, height, x, y, maximized }
}

/**
 * 窗口状态持久化（存 %APPDATA%/biliEmojiDD/window_state.json，原子落盘）
 */
export class WindowStateStore {
  readonly filePath: string
  private readonly defaults: WindowStateDefaults

  constructor(baseDir: string, defaults: WindowStateDefaults = DEFAULT_WINDOW_METRICS) {
    this.filePath = join(baseDir, FILENAME)
    this.defaults = defaults
  }

  load(workAreas: Rect[] = []): WindowState {
    if (!existsSync(this.filePath)) {
      return resolveWindowState(null, workAreas, this.defaults)
    }
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return resolveWindowState(null, workAreas, this.defaults)
      }
      return resolveWindowState(parsed as Partial<WindowState>, workAreas, this.defaults)
    } catch {
      return resolveWindowState(null, workAreas, this.defaults)
    }
  }

  save(state: WindowState, minSize?: WindowMinSize): void {
    const minW = minSize ? Math.max(1, Math.trunc(minSize.width)) : this.defaults.minWidth
    const minH = minSize ? Math.max(1, Math.trunc(minSize.height)) : this.defaults.minHeight
    const normalized: WindowState = {
      width: Math.max(minW, Math.trunc(state.width)),
      height: Math.max(minH, Math.trunc(state.height)),
      x: isFiniteInt(state.x) ? Math.trunc(state.x) : undefined,
      y: isFiniteInt(state.y) ? Math.trunc(state.y) : undefined,
      maximized: Boolean(state.maximized)
    }

    const part = `${this.filePath}.part`
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      writeFileSync(part, JSON.stringify(normalized, null, 2), 'utf8')
      renameSync(part, this.filePath)
    } catch {
      try {
        if (existsSync(part)) unlinkSync(part)
      } catch {
        // ignore cleanup error
      }
    }
  }
}
