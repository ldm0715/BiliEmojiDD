import { net, protocol } from 'electron'
import type { AppCacheManager } from './appCache'
import { sniffFormat } from './bili'

export const MEDIA_PROTOCOL_SCHEME = 'bili-media'

const MAX_CACHEABLE_BYTES = 25 * 1024 * 1024
const FETCH_TIMEOUT_MS = 15_000

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp'
}

/**
 * 校验并归一化允许走本地媒体缓存协议的 B 站图床地址，防止任意外链代理。
 */
export function resolveAllowedMediaUrl(rawUrl: string | null | undefined): string | null {
  const trimmed = (rawUrl ?? '').trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null
    }
    const host = parsed.hostname.toLowerCase()
    if (host !== 'hdslb.com' && !host.endsWith('.hdslb.com')) {
      return null
    }
    if (parsed.protocol === 'http:') {
      parsed.protocol = 'https:'
    }
    return parsed.toString()
  } catch {
    return null
  }
}

function detectMime(buf: Buffer, fallbackHeader?: string | null): string {
  const ext = sniffFormat(buf)
  if (ext && MIME_BY_EXT[ext]) return MIME_BY_EXT[ext]
  if (fallbackHeader && fallbackHeader.startsWith('image/')) return fallbackHeader
  return 'application/octet-stream'
}

function buildImageResponse(buf: Buffer, contentType: string): Response {
  return new Response(new Uint8Array(buf), {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(buf.length),
      'Cache-Control': 'public, max-age=31536000, immutable'
    }
  })
}

interface FetchMediaResult {
  status: number
  buf?: Buffer
  contentType?: string
}

/**
 * 注册 bili-media:// 协议：
 * - 命中 AppCacheManager.mediaStore 时直接从本地磁盘异步返回，0 网络耗时
 * - 未命中时合并同 URL 并发请求，经 Electron defaultSession（自动走当前代理与 HTTP/2 连接池）拉取并异步回写 LRU 缓存
 */
export function registerMediaCacheProtocol(cache: AppCacheManager): void {
  const inflight = new Map<string, Promise<FetchMediaResult>>()

  const fetchAndCache = (targetUrl: string): Promise<FetchMediaResult> => {
    const existing = inflight.get(targetUrl)
    if (existing) return existing

    const task = (async (): Promise<FetchMediaResult> => {
      try {
        const res = await net.fetch(targetUrl, {
          headers: {
            Referer: 'https://www.bilibili.com/'
          },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
        })
        if (!res.ok) {
          return { status: res.status }
        }
        const ab = await res.arrayBuffer()
        const buf = Buffer.from(ab)
        if (buf.length === 0) {
          return { status: 502 }
        }
        const contentType = detectMime(buf, res.headers.get('content-type'))
        if (buf.length <= MAX_CACHEABLE_BYTES) {
          void cache.mediaStore.putAsync(targetUrl, buf)
        }
        return { status: 200, buf, contentType }
      } catch {
        return { status: 502 }
      } finally {
        inflight.delete(targetUrl)
      }
    })()

    inflight.set(targetUrl, task)
    return task
  }

  protocol.handle(MEDIA_PROTOCOL_SCHEME, async (request) => {
    let rawTarget: string | null = null
    try {
      rawTarget = new URL(request.url).searchParams.get('url')
    } catch {
      return new Response('Bad media request', { status: 400 })
    }

    const targetUrl = resolveAllowedMediaUrl(rawTarget)
    if (!targetUrl) {
      return new Response('Forbidden media host', { status: 403 })
    }

    const cached = await cache.mediaStore.getAsync(targetUrl)
    if (cached && cached.length > 0) {
      return buildImageResponse(cached, detectMime(cached))
    }

    const fetched = await fetchAndCache(targetUrl)
    if (fetched.status === 200 && fetched.buf) {
      return buildImageResponse(fetched.buf, fetched.contentType ?? detectMime(fetched.buf))
    }
    return new Response('Upstream media fetch failed', { status: fetched.status || 502 })
  })
}
