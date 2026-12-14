import { createHash } from 'crypto'
import { existsSync, readdirSync, rmSync, statSync } from 'fs'
import { join } from 'path'
import type {
  CacheStats,
  DressCollection,
  DressCollectionSummary,
  DressFeedPage,
  DressGachaPool,
  DressHotPage,
  DressHotRankType,
  EmotePackage,
  FollowedLiveAnchor
} from '@shared/types'
import type { ConfigStore } from './config'
import { DiskCache } from './diskCache'

const HOUR_MS = 60 * 60 * 1000
const VIDEO_DEADLINE_SAFETY_SEC = 300
export const TTL_DRESS_SEARCH_MS = 6 * HOUR_MS
export const TTL_EMOJI_PACKAGE_MS = 24 * HOUR_MS
export const TTL_DRESS_COLLECTION_MS = 24 * HOUR_MS
export const TTL_ALL_PACKAGES_MS = 24 * HOUR_MS
export const TTL_FOLLOWED_LIVE_MS = 30 * 60 * 1000
export const TTL_MY_DRESS_MS = 30 * 60 * 1000
export const TTL_DRESS_HOT_MS = 30 * 60 * 1000

/**
 * 检查收藏集缓存中的动态视频签名 URL（带 deadline 参数）是否已过期或临近过期
 */
export function hasExpiredDressVideoUrl(
  coll: DressCollection,
  nowSec: number = Math.floor(Date.now() / 1000)
): boolean {
  for (const item of coll.itemList) {
    for (const rawUrl of item.videoList) {
      try {
        const deadlineParam = new URL(rawUrl).searchParams.get('deadline')
        if (!deadlineParam) continue
        const deadline = Number(deadlineParam)
        if (Number.isFinite(deadline) && deadline - nowSec <= VIDEO_DEADLINE_SAFETY_SEC) {
          return true
        }
      } catch {
        continue
      }
    }
  }
  return false
}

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
  private readonly legacyImagesDir: string
  private readonly config: ConfigStore

  constructor(config: ConfigStore) {
    this.config = config
    const cacheRoot = join(config.baseDir, 'cache')
    this.legacyImagesDir = join(cacheRoot, 'images')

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
      evictDebounceMs: 3000,
      maxBytes: () => this.config.get().cacheLimitMb * MB
    })
  }

  getAllPackages(cookie: string): EmotePackage[] | null {
    const fp = cookieFingerprint(cookie)
    if (!fp) return null
    return this.apiStore.getJson<EmotePackage[]>(`emoji:all:${fp}`, TTL_ALL_PACKAGES_MS)
  }

  async getAllPackagesAsync(cookie: string): Promise<EmotePackage[] | null> {
    const fp = cookieFingerprint(cookie)
    if (!fp) return null
    return this.apiStore.getJsonAsync<EmotePackage[]>(`emoji:all:${fp}`, TTL_ALL_PACKAGES_MS)
  }

  putAllPackages(cookie: string, packages: EmotePackage[]): void {
    const fp = cookieFingerprint(cookie)
    if (!fp) return
    this.apiStore.putJson(`emoji:all:${fp}`, packages)
  }

  async putAllPackagesAsync(cookie: string, packages: EmotePackage[]): Promise<void> {
    const fp = cookieFingerprint(cookie)
    if (!fp) return
    await this.apiStore.putJsonAsync(`emoji:all:${fp}`, packages)
  }

  async getFollowedLiveAnchorsAsync(cookie: string): Promise<FollowedLiveAnchor[] | null> {
    const fp = cookieFingerprint(cookie)
    if (!fp) return null
    return this.apiStore.getJsonAsync<FollowedLiveAnchor[]>(
      `live:following:v2:${fp}`,
      TTL_FOLLOWED_LIVE_MS
    )
  }

  async putFollowedLiveAnchorsAsync(
    cookie: string,
    anchors: FollowedLiveAnchor[]
  ): Promise<void> {
    const fp = cookieFingerprint(cookie)
    if (!fp) return
    await this.apiStore.putJsonAsync(`live:following:v2:${fp}`, anchors)
  }

  getEmojiPackage(packageId: number): EmotePackage | null {
    return this.apiStore.getJson<EmotePackage>(`emoji:pkg:${packageId}`, TTL_EMOJI_PACKAGE_MS)
  }

  async getEmojiPackageAsync(packageId: number): Promise<EmotePackage | null> {
    return this.apiStore.getJsonAsync<EmotePackage>(`emoji:pkg:${packageId}`, TTL_EMOJI_PACKAGE_MS)
  }

  putEmojiPackage(packageId: number, pkg: EmotePackage): void {
    this.apiStore.putJson(`emoji:pkg:${packageId}`, pkg)
  }

  async putEmojiPackageAsync(packageId: number, pkg: EmotePackage): Promise<void> {
    await this.apiStore.putJsonAsync(`emoji:pkg:${packageId}`, pkg)
  }

  getDressSearch(limit: number, keyword: string): DressCollectionSummary[] | null {
    return this.apiStore.getJson<DressCollectionSummary[]>(
      `dress:search:${limit}:${keyword}`,
      TTL_DRESS_SEARCH_MS
    )
  }

  async getDressSearchAsync(
    limit: number,
    keyword: string
  ): Promise<DressCollectionSummary[] | null> {
    return this.apiStore.getJsonAsync<DressCollectionSummary[]>(
      `dress:search:${limit}:${keyword}`,
      TTL_DRESS_SEARCH_MS
    )
  }

  putDressSearch(limit: number, keyword: string, list: DressCollectionSummary[]): void {
    this.apiStore.putJson(`dress:search:${limit}:${keyword}`, list)
  }

  async putDressSearchAsync(
    limit: number,
    keyword: string,
    list: DressCollectionSummary[]
  ): Promise<void> {
    await this.apiStore.putJsonAsync(`dress:search:${limit}:${keyword}`, list)
  }

  async getDressFeedAsync(site: number): Promise<DressFeedPage | null> {
    return this.apiStore.getJsonAsync<DressFeedPage>(`dress:feed:v2:${site}`, TTL_DRESS_SEARCH_MS)
  }

  async putDressFeedAsync(site: number, page: DressFeedPage): Promise<void> {
    await this.apiStore.putJsonAsync(`dress:feed:v2:${site}`, page)
  }

  async getDressHotRankAsync(type: DressHotRankType, page: number): Promise<DressHotPage | null> {
    return this.apiStore.getJsonAsync<DressHotPage>(`dress:hot:${type}:${page}`, TTL_DRESS_HOT_MS)
  }

  async putDressHotRankAsync(
    type: DressHotRankType,
    page: number,
    data: DressHotPage
  ): Promise<void> {
    await this.apiStore.putJsonAsync(`dress:hot:${type}:${page}`, data)
  }

  async getMyDressCollectionsAsync(cookie: string): Promise<DressCollectionSummary[] | null> {
    const fp = cookieFingerprint(cookie)
    if (!fp) return null
    return this.apiStore.getJsonAsync<DressCollectionSummary[]>(
      `dress:mine:v2:${fp}`,
      TTL_MY_DRESS_MS
    )
  }

  async putMyDressCollectionsAsync(
    cookie: string,
    items: DressCollectionSummary[]
  ): Promise<void> {
    const fp = cookieFingerprint(cookie)
    if (!fp) return
    await this.apiStore.putJsonAsync(`dress:mine:v2:${fp}`, items)
  }

  private dressCollectionKey(actId: string, lotteryId: string, cookie?: string): string {
    const fp = cookie ? cookieFingerprint(cookie) : ''
    return fp ? `dress:coll:v3:${fp}:${actId}:${lotteryId}` : `dress:coll:v3:anon:${actId}:${lotteryId}`
  }

  getDressCollection(actId: string, lotteryId: string, cookie?: string): DressCollection | null {
    const cached = this.apiStore.getJson<DressCollection>(
      this.dressCollectionKey(actId, lotteryId, cookie),
      TTL_DRESS_COLLECTION_MS
    )
    if (!cached || hasExpiredDressVideoUrl(cached)) {
      return null
    }
    return cached
  }

  async getDressCollectionAsync(
    actId: string,
    lotteryId: string,
    cookie?: string
  ): Promise<DressCollection | null> {
    const cached = await this.apiStore.getJsonAsync<DressCollection>(
      this.dressCollectionKey(actId, lotteryId, cookie),
      TTL_DRESS_COLLECTION_MS
    )
    if (!cached || hasExpiredDressVideoUrl(cached)) {
      return null
    }
    return cached
  }

  putDressCollection(
    actId: string,
    lotteryId: string,
    coll: DressCollection,
    cookie?: string
  ): void {
    this.apiStore.putJson(this.dressCollectionKey(actId, lotteryId, cookie), coll)
  }

  async putDressCollectionAsync(
    actId: string,
    lotteryId: string,
    coll: DressCollection,
    cookie?: string
  ): Promise<void> {
    await this.apiStore.putJsonAsync(this.dressCollectionKey(actId, lotteryId, cookie), coll)
  }

  async getDressGachaPoolAsync(actId: string, lotteryId: string): Promise<DressGachaPool | null> {
    return this.apiStore.getJsonAsync<DressGachaPool>(
      `dress:gacha:v1:${actId}:${lotteryId}`,
      TTL_DRESS_SEARCH_MS
    )
  }

  async putDressGachaPoolAsync(
    actId: string,
    lotteryId: string,
    pool: DressGachaPool
  ): Promise<void> {
    await this.apiStore.putJsonAsync(`dress:gacha:v1:${actId}:${lotteryId}`, pool)
  }

  private legacyImagesStats(): { bytes: number; count: number } {
    const walk = (dir: string): { bytes: number; count: number } => {
      if (!existsSync(dir)) return { bytes: 0, count: 0 }
      let bytes = 0
      let count = 0
      try {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          const full = join(dir, entry.name)
          try {
            if (entry.isDirectory()) {
              const sub = walk(full)
              bytes += sub.bytes
              count += sub.count
            } else if (entry.isFile()) {
              bytes += statSync(full).size
              count += 1
            }
          } catch {
            // ignore
          }
        }
      } catch {
        // ignore
      }
      return { bytes, count }
    }
    return walk(this.legacyImagesDir)
  }

  stats(): CacheStats {
    const api = this.apiStore.stats()
    const media = this.mediaStore.stats()
    const legacy = this.legacyImagesStats()
    const mediaBytes = media.bytes + legacy.bytes
    return {
      apiBytes: api.bytes,
      mediaBytes,
      totalBytes: api.bytes + mediaBytes,
      fileCount: api.count + media.count + legacy.count,
      limitMb: this.config.get().cacheLimitMb
    }
  }

  async statsAsync(): Promise<CacheStats> {
    const [api, media] = await Promise.all([
      this.apiStore.statsAsync(),
      this.mediaStore.statsAsync()
    ])
    const legacy = this.legacyImagesStats()
    const mediaBytes = media.bytes + legacy.bytes
    return {
      apiBytes: api.bytes,
      mediaBytes,
      totalBytes: api.bytes + mediaBytes,
      fileCount: api.count + media.count + legacy.count,
      limitMb: this.config.get().cacheLimitMb
    }
  }

  clearAll(): CacheStats {
    this.apiStore.clear()
    this.mediaStore.clear()
    try {
      if (existsSync(this.legacyImagesDir)) {
        rmSync(this.legacyImagesDir, { recursive: true, force: true })
      }
    } catch {
      // ignore
    }
    return this.stats()
  }
}
