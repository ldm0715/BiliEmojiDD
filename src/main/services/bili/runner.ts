import { existsSync, readdirSync } from 'fs'
import { mkdir, opendir } from 'fs/promises'
import { dirname, join, resolve } from 'path'
import type { Dispatcher } from 'undici'
import type {
  DownloadBatchReport,
  DownloadItemResult,
  DownloadProgressEvent,
  DressCollectionSummary,
  DressDownloadMode,
  EmotePackage,
  ItemOutcome,
  LiveEmotePack
} from '@shared/types'
import { BiliClient } from './client'
import { Downloader, type DownloadTask } from './downloader'
import { fetchCertainLottery } from './dress'
import { fetchCertainEmoji } from './emoji'
import { liveEmoteExpectedExt, liveEmoteFileExt } from './live'
import {
  collectionFolderName,
  liveFolderName,
  packageFolderName,
  sanitizeFilename
} from './sanitize'

export interface BatchDownloadOptions {
  destDir: string
  gif?: boolean
  dressMode?: DressDownloadMode
  overwrite?: boolean
  maxWorkers?: number
  cookie?: string
  proxy?: string
  dispatcher?: Dispatcher
  onProgress?: (event: DownloadProgressEvent) => void
}

export interface MixedBatchInput {
  packageIds?: number[]
  packageGifMap?: Record<number, boolean>
  collections?: DressCollectionSummary[]
  livePacks?: LiveEmotePack[]
}

/**
 * 判断目标下载目录是否已存在且非空
 */
export function downloadedExists(folderPath: string): boolean {
  if (!existsSync(folderPath)) return false
  try {
    return readdirSync(folderPath).length > 0
  } catch {
    return false
  }
}

/**
 * 异步判断目标下载目录是否已存在且非空：仅探测首条目录项后立即关闭句柄，避免阻塞主进程事件循环。
 */
export async function downloadedExistsAsync(folderPath: string): Promise<boolean> {
  try {
    const dir = await opendir(folderPath)
    try {
      const first = await dir.read()
      return first !== null
    } finally {
      await dir.close()
    }
  } catch {
    return false
  }
}

export function packageDownloadDir(destDir: string, pkg: Pick<EmotePackage, 'id' | 'text'>): string {
  return join(destDir, packageFolderName(pkg))
}

export function collectionDownloadDir(destDir: string, name: string): string {
  return join(destDir, collectionFolderName(name))
}

export function liveDownloadDir(
  destDir: string,
  pack: Pick<LiveEmotePack, 'roomId' | 'roomName'>
): string {
  return join(destDir, liveFolderName(pack))
}

function summarizeReport(
  results: DownloadItemResult[],
  elapsedMs: number,
  folderOwners: Map<string, string>,
  preflightOutcomes: Map<string, ItemOutcome>
): DownloadBatchReport {
  const counts = new Map<string, { total: number; failed: number }>()
  for (const [key, out] of preflightOutcomes.entries()) {
    counts.set(key, { total: out.total, failed: out.failed })
  }

  let ok = 0
  let skipped = 0
  let failed = 0
  for (const r of results) {
    if (r.status === 'success') ok += 1
    else if (r.status === 'skipped') skipped += 1
    else failed += 1

    const ownerKey = folderOwners.get(resolve(dirname(r.target)))
    if (ownerKey) {
      const entry = counts.get(ownerKey) ?? { total: 0, failed: 0 }
      entry.total += 1
      if (r.status === 'failed') entry.failed += 1
      counts.set(ownerKey, entry)
    }
  }

  const outcomes: Record<string, ItemOutcome> = {}
  for (const [key, c] of counts.entries()) {
    outcomes[key] = {
      total: c.total,
      failed: c.failed,
      allOk: c.total > 0 && c.failed === 0
    }
  }

  return { results, elapsedMs, ok, skipped, failed, outcomes }
}

function makeFailedPreflight(destDir: string, label: string, err: unknown): DownloadItemResult {
  return {
    url: '',
    target: join(destDir, label),
    status: 'failed',
    attempts: 1,
    errorMessage: err instanceof Error ? err.message : String(err)
  }
}

/**
 * 统一混合批量下载（支持表情包 + 收藏集 + 直播间表情同批执行，逐项容错不中断）
 */
export async function downloadMixedBatch(
  input: MixedBatchInput,
  opts: BatchDownloadOptions
): Promise<DownloadBatchReport> {
  const started = Date.now()
  const packageIds = input.packageIds ?? []
  const collections = input.collections ?? []
  const livePacks = input.livePacks ?? []
  const dressMode = opts.dressMode ?? 'both'

  await mkdir(opts.destDir, { recursive: true })

  const tasks: DownloadTask[] = []
  const preflightFailures: DownloadItemResult[] = []
  const folderOwners = new Map<string, string>()
  const preflightOutcomes = new Map<string, ItemOutcome>()

  const prepareTotal = packageIds.length + collections.length + livePacks.length
  let prepared = 0

  const apiClient = new BiliClient({
    cookie: opts.cookie,
    proxy: opts.proxy,
    dispatcher: opts.dispatcher
  })

  try {
    // 1. 表情包
    for (const id of packageIds) {
      const ownerKey = `pkg:${id}`
      prepared += 1
      opts.onProgress?.({ done: prepared, total: prepareTotal, result: null, phase: 'prepare' })
      try {
        const pkg = await fetchCertainEmoji(id, { client: apiClient })
        const useGif = input.packageGifMap?.[id] ?? opts.gif ?? pkg.hasGif
        const folder = packageDownloadDir(opts.destDir, pkg)
        folderOwners.set(resolve(folder), ownerKey)

        let added = 0
        for (const em of pkg.emote) {
          let url: string | null = null
          let ext = '.png'
          if (useGif && em.gifUrl) {
            url = em.gifUrl
            ext = '.gif'
          } else if (em.url) {
            url = em.url
            ext = '.png'
          }
          if (!url || !url.startsWith('http')) continue

          const fileName = `${sanitizeFilename(em.text).slice(0, 60)}${ext}`
          tasks.push({
            url,
            target: join(folder, fileName),
            expectedExt: ext,
            overwrite: opts.overwrite,
            cookie: opts.cookie
          })
          added += 1
        }
        if (added === 0) {
          preflightOutcomes.set(ownerKey, { total: 0, failed: 0, allOk: false })
        }
      } catch (err) {
        preflightFailures.push(makeFailedPreflight(opts.destDir, `package-${id}`, err))
        preflightOutcomes.set(ownerKey, { total: 1, failed: 1, allOk: false })
      }
    }

    // 2. 收藏集
    for (const summary of collections) {
      const ownerKey = `coll:${summary.key}`
      prepared += 1
      opts.onProgress?.({ done: prepared, total: prepareTotal, result: null, phase: 'prepare' })
      try {
        if (!summary.dlcActId || !summary.dlcLotteryId) {
          throw new Error(`「${summary.name || summary.key}」不是可下载的收藏集`)
        }
        const coll = await fetchCertainLottery(summary.dlcActId, summary.dlcLotteryId, {
          client: apiClient
        })
        const folder = collectionDownloadDir(opts.destDir, summary.name || coll.name)
        folderOwners.set(resolve(folder), ownerKey)

        let added = 0
        for (const item of coll.itemList) {
          const baseName = sanitizeFilename(item.cardName || 'unknown').slice(0, 60)
          if ((dressMode === 'image' || dressMode === 'both') && item.cardImgDownload) {
            tasks.push({
              url: item.cardImgDownload,
              target: join(folder, `${baseName}.png`),
              expectedExt: '.png',
              overwrite: opts.overwrite,
              cookie: opts.cookie
            })
            added += 1
          }
          if (dressMode === 'video' || dressMode === 'both') {
            const firstVideo = item.videoList[0]
            if (firstVideo) {
              tasks.push({
                url: firstVideo,
                target: join(folder, `${baseName}.mp4`),
                expectedExt: '.mp4',
                overwrite: opts.overwrite,
                cookie: opts.cookie
              })
              added += 1
            }
          }
        }
        if (added === 0) {
          preflightOutcomes.set(ownerKey, { total: 0, failed: 0, allOk: false })
        }
      } catch (err) {
        preflightFailures.push(
          makeFailedPreflight(opts.destDir, summary.name || summary.key, err)
        )
        preflightOutcomes.set(ownerKey, { total: 1, failed: 1, allOk: false })
      }
    }

    // 3. 直播间专属表情（零额外详情请求）
    for (const pack of livePacks) {
      const ownerKey = `live:${pack.roomId}`
      prepared += 1
      opts.onProgress?.({ done: prepared, total: prepareTotal, result: null, phase: 'prepare' })
      const folder = liveDownloadDir(opts.destDir, pack)
      folderOwners.set(resolve(folder), ownerKey)

      let added = 0
      for (const em of pack.emotes) {
        if (!em.url || !em.url.startsWith('http')) continue
        const ext = liveEmoteFileExt(em.url)
        const baseName = sanitizeFilename(em.text || em.unique || 'emote').slice(0, 60)
        tasks.push({
          url: em.url,
          target: join(folder, `${baseName}${ext}`),
          expectedExt: liveEmoteExpectedExt(em.url),
          overwrite: opts.overwrite,
          cookie: opts.cookie
        })
        added += 1
      }
      if (added === 0) {
        preflightOutcomes.set(ownerKey, { total: 0, failed: 0, allOk: false })
      }
    }
  } finally {
    await apiClient.close()
  }

  const downloader = new Downloader({
    maxWorkers: opts.maxWorkers,
    proxy: opts.proxy,
    dispatcher: opts.dispatcher,
    onProgress: (done, total, result) => {
      opts.onProgress?.({ done, total, result, phase: 'download' })
    }
  })

  try {
    const { results } = await downloader.downloadMany(tasks)
    const allResults = [...preflightFailures, ...results]
    return summarizeReport(allResults, Date.now() - started, folderOwners, preflightOutcomes)
  } finally {
    await downloader.close()
  }
}

export async function downloadPackageBatch(
  packageIds: number[],
  opts: BatchDownloadOptions
): Promise<DownloadBatchReport> {
  return downloadMixedBatch({ packageIds }, opts)
}

export async function downloadCollectionBatch(
  collections: DressCollectionSummary[],
  opts: BatchDownloadOptions
): Promise<DownloadBatchReport> {
  return downloadMixedBatch({ collections }, opts)
}

export async function downloadLiveBatch(
  livePacks: LiveEmotePack[],
  opts: BatchDownloadOptions
): Promise<DownloadBatchReport> {
  return downloadMixedBatch({ livePacks }, opts)
}
