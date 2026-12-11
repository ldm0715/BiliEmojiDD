import { createHash } from 'crypto'
import { join } from 'path'
import type {
  CacheStats,
  DressCollection,
  DressCollectionSummary,
  EmotePackage
} from '@shared/types'
import type { ConfigStore } from './config'
import { DiskCache } from './diskCache'

const HOUR_MS = 60 * 60 * 1000
export const TTL_DRESS_SEARCH_MS = 6 * HOUR_MS
export const TTL_EMOJI_PACKAGE_MS = 24 * HOUR_MS
export const TTL_DRESS_COLLECTION_MS = 24 * HOUR_MS
export const TTL_ALL_PACKAGES_MS = 24 * HOUR_MS

const MB = 1024 * 1024

/**
 * 计算 Cookie 指纹（与 Cookie 状态机共享同一口径）
 */
export function cookieFingerprint(cookie: string): string {
  const trimmed = (cookie ?? '').trim()
  if (!trimmed) return ''
  return createHash('sha256').update(trimmed).digest('hex').slice(0, 16)
}

/**
 * 应用缓存中心：
 * - apiStore：接口 JSON 响应缓存（TTL，独立封顶 8~64 MB，不挤占媒体缓存配额）
 * - mediaStore：图片等二进制缓存（LRU，容量按设置项动态生效）
 */
export class AppCacheManager {
  readonly apiStore: DiskCache
  readonly mediaStore: DiskCache
  private readonly config: ConfigStore

  constructor(config: ConfigStore) {
    this.config = config
    const cacheRoot = join(config.baseDir, 'cache')

    this.apiStore = new DiskCache({
      dir: join(cacheRoot, 'api'),
      touchOnRead: false,
      maxBytes: () => {
        const limitBytes = this.config.get().cacheLimitMb * MB
        return Math.max(8 * MB, Math.min(64 * MB, Math.floor(limitBytes / 8)))
      }
    })

    this.mediaStore = new DiskCache({
      dir: join(cacheRoot, 'media'),
      touchOnRead: true,
      maxBytes: () => this.config.get().cacheLimitMb * MB
    })
  }

  getAllPackages(cookie: string): EmotePackage[] | null {
    const fp = cookieFingerprint(cookie)
    if (!fp) return null
    return this.apiStore.getJson<EmotePackage[]>(`emoji:all:${fp}`, TTL_ALL_PACKAGES_MS)
  }

  putAllPackages(cookie: string, packages: EmotePackage[]): void {
    const fp = cookieFingerprint(cookie)
    if (!fp) return
    this.apiStore.putJson(`emoji:all:${fp}`, packages)
  }

  getEmojiPackage(packageId: number): EmotePackage | null {
    return this.apiStore.getJson<EmotePackage>(`emoji:pkg:${packageId}`, TTL_EMOJI_PACKAGE_MS)
  }

  putEmojiPackage(packageId: number, pkg: EmotePackage): void {
    this.apiStore.putJson(`emoji:pkg:${packageId}`, pkg)
  }

  getDressSearch(limit: number, keyword: string): DressCollectionSummary[] | null {
    return this.apiStore.getJson<DressCollectionSummary[]>(
      `dress:search:${limit}:${keyword}`,
      TTL_DRESS_SEARCH_MS
    )
  }

  putDressSearch(limit: number, keyword: string, list: DressCollectionSummary[]): void {
    this.apiStore.putJson(`dress:search:${limit}:${keyword}`, list)
  }

  getDressCollection(actId: string, lotteryId: string): DressCollection | null {
    return this.apiStore.getJson<DressCollection>(
      `dress:coll:${actId}:${lotteryId}`,
      TTL_DRESS_COLLECTION_MS
    )
  }

  putDressCollection(actId: string, lotteryId: string, coll: DressCollection): void {
    this.apiStore.putJson(`dress:coll:${actId}:${lotteryId}`, coll)
  }

  stats(): CacheStats {
    const api = this.apiStore.stats()
    const media = this.mediaStore.stats()
    return {
      apiBytes: api.bytes,
      mediaBytes: media.bytes,
      totalBytes: api.bytes + media.bytes,
      fileCount: api.count + media.count,
      limitMb: this.config.get().cacheLimitMb
    }
  }

  clearAll(): CacheStats {
    this.apiStore.clear()
    this.mediaStore.clear()
    return this.stats()
  }
}
