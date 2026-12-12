import type { SyntheticEvent } from 'react'

const STATIC_IMAGE_EXT_RE = /\.(png|jpe?g|webp)$/i
const MEDIA_PROTOCOL_PREFIX = 'bili-media://img?url='

function normalizeHdSlbUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
    const host = parsed.hostname.toLowerCase()
    if (host !== 'hdslb.com' && !host.endsWith('.hdslb.com')) return null
    if (parsed.protocol === 'http:') {
      parsed.protocol = 'https:'
    }
    return parsed.toString()
  } catch {
    return null
  }
}

function isElectronRenderer(): boolean {
  return typeof window !== 'undefined' && 'api' in window
}

/**
 * 将 B 站图床 URL 转为走主进程磁盘 LRU 缓存的 bili-media:// 地址。
 */
export function toMediaProtocolUrl(url: string | null | undefined): string {
  const trimmed = (url ?? '').trim()
  if (!trimmed) return ''
  const normalized = normalizeHdSlbUrl(trimmed)
  if (!normalized) return trimmed
  return `${MEDIA_PROTOCOL_PREFIX}${encodeURIComponent(normalized)}`
}

/**
 * 在 Electron 渲染进程中自动经由 bili-media:// 读取/回写本地磁盘媒体缓存；
 * 保留原图字节（不压缩），适合灯箱主图与 GIF 动图预览。
 */
export function biliCachedImageUrl(url: string | null | undefined): string {
  const trimmed = (url ?? '').trim()
  if (!trimmed) return ''
  return isElectronRenderer() ? toMediaProtocolUrl(trimmed) : trimmed
}

/**
 * 为 B 站 hdslb.com 图床静态图片追加等比 WebP 缩略图后缀（如 @256w.webp），
 * 并在 Electron 环境中经由 bili-media:// 走本地磁盘 LRU 缓存。
 * 非 hdslb.com 域名、带查询参数、已含 @ 处理参数或 GIF 动图均不改后缀。
 */
export function biliThumbUrl(url: string | null | undefined, width: number): string {
  const trimmed = (url ?? '').trim()
  if (!trimmed) return ''

  const safeWidth = Math.max(32, Math.round(width))
  let resized = trimmed
  try {
    const parsed = new URL(trimmed)
    const host = parsed.hostname.toLowerCase()
    if (
      (host === 'hdslb.com' || host.endsWith('.hdslb.com')) &&
      !parsed.search &&
      !parsed.hash &&
      !parsed.pathname.includes('@') &&
      STATIC_IMAGE_EXT_RE.test(parsed.pathname)
    ) {
      parsed.protocol = 'https:'
      parsed.pathname = `${parsed.pathname}@${safeWidth}w.webp`
      resized = parsed.toString()
    }
  } catch {
    return trimmed
  }

  return biliCachedImageUrl(resized)
}

/**
 * 缩略图或本地缓存协议加载失败时的安全兜底：自动回退一次到原始 HTTPS URL，避免裂图。
 */
export function fallbackToOriginalImage(
  e: SyntheticEvent<HTMLImageElement>,
  originalUrl?: string | null
): void {
  const img = e.currentTarget
  if (!originalUrl || img.dataset.fallbackApplied === originalUrl) return
  if (img.src === originalUrl) return
  img.dataset.fallbackApplied = originalUrl
  img.src = originalUrl
}
