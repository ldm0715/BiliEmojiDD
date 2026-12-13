import { net, protocol } from 'electron'
import type { AppCacheManager } from './appCache'
import { sniffFormat } from './bili'

export const MEDIA_PROTOCOL_SCHEME = 'bili-media'

const MAX_CACHEABLE_BYTES = 25 * 1024 * 1024
const FETCH_TIMEOUT_MS = 15_000
const HOT_MEM_MAX_BYTES = 32 * 1024 * 1024
const HOT_MEM_MAX_ITEM_BYTES = 512 * 1024

interface HotCacheEntry {
  buf: Buffer
  contentType: string
}

/**
 * 轻量主进程热点缩略图内存 LRU：
 * 虚拟列表来回滚动、详情与网格切换、页面间来回切换时直接内存命中，零磁盘 I/O。
 */
class HotMediaMemoryCache {
  private readonly map = new Map<string, HotCacheEntry>()
  private totalBytes = 0

  get(key: string): HotCacheEntry | undefined {
    const hit = this.map.get(key)
    if (!hit) return undefined
    this.map.delete(key)
    this.map.set(key, hit)
    return hit
  }

  set(key: string, entry: HotCacheEntry): void {
    const size = entry.buf.length
    if (size <= 0 || size > HOT_MEM_MAX_ITEM_BYTES) return
    const existing = this.map.get(key)
    if (existing) {
      this.totalBytes -= existing.buf.length
      this.map.delete(key)
    }
    this.map.set(key, entry)
    this.totalBytes += size
    while (this.totalBytes > HOT_MEM_MAX_BYTES && this.map.size > 0) {
      const oldestKey = this.map.keys().next().value as string | undefined
      if (!oldestKey) break
      const oldest = this.map.get(oldestKey)
      this.map.delete(oldestKey)
      if (oldest) this.totalBytes -= oldest.buf.length
    }
  }

  clear(): void {
    this.map.clear()
    this.totalBytes = 0
  }
}

const hotMemCache = new HotMediaMemoryCache()

export function clearHotMediaMemoryCache(): void {
  hotMemCache.clear()
}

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

type ProtocolCallback = (response: Electron.ProtocolResponse) => void

function sendImage(callback: ProtocolCallback, buf: Buffer, contentType: string): void {
  callback({
    statusCode: 200,
    mimeType: contentType,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=31536000, immutable'
    },
    data: buf
  })
}

function sendText(callback: ProtocolCallback, statusCode: number, text: string): void {
  callback({
    statusCode,
    mimeType: 'text/plain',
    data: Buffer.from(text)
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

  const handleRequest = async (requestUrl: string, callback: ProtocolCallback): Promise<void> => {
    let rawTarget: string | null = null
    try {
      rawTarget = new URL(requestUrl).searchParams.get('url')
    } catch {
      sendText(callback, 400, 'Bad media request')
      return
    }

    const targetUrl = resolveAllowedMediaUrl(rawTarget)
    if (!targetUrl) {
      sendText(callback, 403, 'Forbidden media host')
      return
    }

    const memHit = hotMemCache.get(targetUrl)
    if (memHit) {
      sendImage(callback, memHit.buf, memHit.contentType)
      return
    }

    const cached = await cache.mediaStore.getAsync(targetUrl)
    if (cached && cached.length > 0) {
      const contentType = detectMime(cached)
      hotMemCache.set(targetUrl, { buf: cached, contentType })
      sendImage(callback, cached, contentType)
      return
    }

    const fetched = await fetchAndCache(targetUrl)
    if (fetched.status === 200 && fetched.buf) {
      const contentType = fetched.contentType ?? detectMime(fetched.buf)
      hotMemCache.set(targetUrl, { buf: fetched.buf, contentType })
      sendImage(callback, fetched.buf, contentType)
      return
    }
    sendText(callback, fetched.status || 502, 'Upstream media fetch failed')
  }

  // 使用 Buffer 协议而非 protocol.handle：后者在 Windows 上请求被取消时
  // NodeStreamLoader 可能读取已释放的内存导致主进程 0xC0000005 崩溃（electron/electron#55988）
  protocol.registerBufferProtocol(MEDIA_PROTOCOL_SCHEME, (request, callback) => {
    handleRequest(request.url, callback).catch(() => {
      sendText(callback, 500, 'Media protocol error')
    })
  })
}
