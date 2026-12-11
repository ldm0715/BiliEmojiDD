import type { CookieState } from '@shared/types'

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let idx = 0
  let value = bytes
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024
    idx += 1
  }
  return `${value >= 100 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`
}

export interface CookieLightInfo {
  label: string
  dotStatus: 'online' | 'offline' | 'busy' | 'away'
  badgeVariant: 'success' | 'warning' | 'destructive' | 'secondary'
  pulse: boolean
}

export function getCookieLight(state: CookieState): CookieLightInfo {
  switch (state) {
    case 'valid':
      return {
        label: 'Cookie 有效',
        dotStatus: 'online',
        badgeVariant: 'success',
        pulse: true
      }
    case 'invalid':
      return {
        label: 'Cookie 已失效',
        dotStatus: 'busy',
        badgeVariant: 'destructive',
        pulse: false
      }
    case 'checking':
      return {
        label: '正在检测 Cookie…',
        dotStatus: 'away',
        badgeVariant: 'secondary',
        pulse: false
      }
    case 'unknown':
      return {
        label: 'Cookie 已配置（未验证）',
        dotStatus: 'offline',
        badgeVariant: 'secondary',
        pulse: false
      }
    case 'no_cookie':
    default:
      return {
        label: '未配置 Cookie',
        dotStatus: 'away',
        badgeVariant: 'warning',
        pulse: false
      }
  }
}

export function errorMessage(err: unknown, fallback = '操作失败'): string {
  if (err instanceof Error && err.message) return err.message
  if (typeof err === 'string' && err) return err
  return fallback
}
