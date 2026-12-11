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
  minWidth: 860,
  minHeight: 600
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
 * 校验并收敛窗口尺寸与坐标：
 * - 尺寸不低于最小宽高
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
  width = Math.max(defaults.minWidth, width)
  height = Math.max(defaults.minHeight, height)

  const maximized = raw?.maximized === true
  let x = isFiniteInt(raw?.x) ? Math.trunc(raw.x) : undefined
  let y = isFiniteInt(raw?.y) ? Math.trunc(raw.y) : undefined

  if (workAreas.length > 0) {
    if (x !== undefined && y !== undefined) {
      const candidate: Rect = { x, y, width, height }
      const matched = workAreas.find((area) => {
        const ov = overlapArea(candidate, area)
        return ov.w >= MIN_VISIBLE_X && ov.h >= MIN_VISIBLE_Y
      })
      if (matched) {
        width = Math.max(defaults.minWidth, Math.min(width, matched.width))
        height = Math.max(defaults.minHeight, Math.min(height, matched.height))
      } else {
        // 原位置已不在任何可用屏幕上（如外接显示器断开），退回主屏居中
        x = undefined
        y = undefined
        const primary = workAreas[0]
        width = Math.max(defaults.minWidth, Math.min(width, primary.width))
        height = Math.max(defaults.minHeight, Math.min(height, primary.height))
      }
    } else {
      const primary = workAreas[0]
      width = Math.max(defaults.minWidth, Math.min(width, primary.width))
      height = Math.max(defaults.minHeight, Math.min(height, primary.height))
    }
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

  save(state: WindowState): void {
    const normalized: WindowState = {
      width: Math.max(this.defaults.minWidth, Math.trunc(state.width)),
      height: Math.max(this.defaults.minHeight, Math.trunc(state.height)),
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
