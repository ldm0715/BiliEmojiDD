import { createWriteStream, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'fs'
import { basename, join } from 'path'
import { request as undiciRequest, type Dispatcher } from 'undici'
import type {
  UpdateCheckResult,
  UpdateDownloadProgressEvent,
  UpdateDownloadResult,
  UpdateReleaseEntry
} from '@shared/types'
import { createDispatcher } from './bili/proxy'

export const GITHUB_REPO_OWNER = 'ldm0715'
export const GITHUB_REPO_NAME = 'BiliEmojiDD'
export const GITHUB_RELEASES_LIST_API = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases?per_page=100`
export const GITHUB_RELEASES_PAGE = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases`

const REQUEST_TIMEOUT_MS = 10_000
const DOWNLOAD_HEADERS_TIMEOUT_MS = 30_000
const DOWNLOAD_BODY_TIMEOUT_MS = 120_000
const MAX_REDIRECTS = 6
const PROGRESS_EMIT_INTERVAL_MS = 120

interface ParsedSemver {
  major: number
  minor: number
  patch: number
  prerelease: string[]
}

function parseSemver(raw: string): ParsedSemver | null {
  const cleaned = (raw ?? '').trim().replace(/^v/i, '').split('+')[0]
  if (!cleaned) return null
  const [core, ...preParts] = cleaned.split('-')
  const nums = core.split('.').map((part) => Number(part))
  if (nums.length < 1 || nums.length > 3 || nums.some((n) => !Number.isInteger(n) || n < 0)) {
    return null
  }
  const prerelease = preParts.length > 0 ? preParts.join('-').split('.').filter(Boolean) : []
  return {
    major: nums[0] ?? 0,
    minor: nums[1] ?? 0,
    patch: nums[2] ?? 0,
    prerelease
  }
}

/**
 * 比较两个 SemVer 版本号：返回 1 表示 a > b，-1 表示 a < b，0 表示相等。
 * 遵循 SemVer 2.0 规则（无预发布标签的正式版大于同主次修订号的预发布版）。
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a)
  const pb = parseSemver(b)
  if (!pa || !pb) {
    return a.trim().localeCompare(b.trim())
  }
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1

  if (pa.prerelease.length === 0 && pb.prerelease.length === 0) return 0
  if (pa.prerelease.length === 0) return 1
  if (pb.prerelease.length === 0) return -1

  const len = Math.max(pa.prerelease.length, pb.prerelease.length)
  for (let i = 0; i < len; i += 1) {
    const ia = pa.prerelease[i]
    const ib = pb.prerelease[i]
    if (ia === undefined) return -1
    if (ib === undefined) return 1
    if (ia === ib) continue
    const na = /^\d+$/.test(ia) ? Number(ia) : null
    const nb = /^\d+$/.test(ib) ? Number(ib) : null
    if (na !== null && nb !== null) return na > nb ? 1 : -1
    if (na !== null) return -1
    if (nb !== null) return 1
    return ia > ib ? 1 : -1
  }
  return 0
}

interface GithubReleaseAsset {
  name?: unknown
  browser_download_url?: unknown
  size?: unknown
}

export interface GithubReleaseRecord {
  tag_name?: unknown
  name?: unknown
  html_url?: unknown
  body?: unknown
  published_at?: unknown
  draft?: unknown
  prerelease?: unknown
  assets?: unknown
}

interface PickedAsset {
  downloadUrl: string
  assetName: string | null
  assetSize: number | null
}

function pickDownloadAsset(assets: unknown, fallbackUrl: string): PickedAsset {
  if (!Array.isArray(assets)) {
    return { downloadUrl: fallbackUrl, assetName: null, assetSize: null }
  }
  const valid = assets
    .filter(
      (item): item is { name: string; browser_download_url: string; size?: unknown } =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as GithubReleaseAsset).name === 'string' &&
        typeof (item as GithubReleaseAsset).browser_download_url === 'string'
    )
    .map((item) => ({
      name: item.name,
      browser_download_url: item.browser_download_url,
      size:
        typeof item.size === 'number' && Number.isFinite(item.size) && item.size > 0
          ? item.size
          : null
    }))

  // 优先匹配 Windows 安装包，其次便携 zip
  const setup = valid.find((a) => /setup.*\.exe$/i.test(a.name) || /\.exe$/i.test(a.name))
  if (setup) {
    return {
      downloadUrl: setup.browser_download_url,
      assetName: setup.name,
      assetSize: setup.size
    }
  }
  const zip = valid.find((a) => /win.*\.zip$/i.test(a.name) || /\.zip$/i.test(a.name))
  if (zip) {
    return {
      downloadUrl: zip.browser_download_url,
      assetName: zip.name,
      assetSize: zip.size
    }
  }
  return { downloadUrl: fallbackUrl, assetName: null, assetSize: null }
}

/**
 * 从 GitHub Releases 列表中筛出所有高于当前版本的正式 Release，按版本号降序排列。
 */
export function collectPendingReleases(
  currentVersion: string,
  rawList: GithubReleaseRecord[]
): UpdateReleaseEntry[] {
  const pending: UpdateReleaseEntry[] = []
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue
    if (item.draft === true || item.prerelease === true) continue
    const rawTag = typeof item.tag_name === 'string' ? item.tag_name.trim() : ''
    const version = rawTag.replace(/^v/i, '')
    if (!version || compareSemver(version, currentVersion) <= 0) continue

    const releaseUrl =
      typeof item.html_url === 'string' && item.html_url.startsWith('https://')
        ? item.html_url
        : GITHUB_RELEASES_PAGE
    const name =
      typeof item.name === 'string' && item.name.trim() ? item.name.trim() : `v${version}`
    const notes = typeof item.body === 'string' ? item.body.trim() : ''
    const publishedAt =
      typeof item.published_at === 'string' && item.published_at.trim()
        ? item.published_at.trim()
        : null
    const picked = pickDownloadAsset(item.assets, releaseUrl)

    pending.push({
      version,
      name,
      releaseUrl,
      downloadUrl: picked.downloadUrl,
      assetName: picked.assetName,
      assetSize: picked.assetSize,
      notes,
      publishedAt
    })
  }

  pending.sort((a, b) => compareSemver(b.version, a.version))
  return pending
}

/**
 * 向 GitHub Releases API 查询最近发布列表，收集当前版本之后的所有未更新版本及其变更日志。
 */
export async function checkGithubUpdate(
  currentVersion: string,
  options: { proxy?: string; apiUrl?: string } = {}
): Promise<UpdateCheckResult> {
  const dispatcher = createDispatcher(options.proxy)
  const url = options.apiUrl ?? GITHUB_RELEASES_LIST_API

  try {
    const res = await undiciRequest(url, {
      method: 'GET',
      dispatcher,
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `BiliEmojiDD/${currentVersion}`
      },
      headersTimeout: REQUEST_TIMEOUT_MS,
      bodyTimeout: REQUEST_TIMEOUT_MS
    })

    if (res.statusCode === 404) {
      await res.body.dump().catch(() => undefined)
      return {
        hasUpdate: false,
        currentVersion,
        latestVersion: currentVersion,
        releaseUrl: GITHUB_RELEASES_PAGE,
        downloadUrl: GITHUB_RELEASES_PAGE,
        assetName: null,
        assetSize: null,
        releaseNotes: '',
        publishedAt: null,
        releases: []
      }
    }

    if (res.statusCode < 200 || res.statusCode >= 300) {
      await res.body.dump().catch(() => undefined)
      throw new Error(`GitHub API 返回异常状态码 (${res.statusCode})`)
    }

    const payload = (await res.body.json()) as unknown
    const rawList = Array.isArray(payload) ? (payload as GithubReleaseRecord[]) : []
    const pending = collectPendingReleases(currentVersion, rawList)

    if (pending.length === 0) {
      return {
        hasUpdate: false,
        currentVersion,
        latestVersion: currentVersion,
        releaseUrl: GITHUB_RELEASES_PAGE,
        downloadUrl: GITHUB_RELEASES_PAGE,
        assetName: null,
        assetSize: null,
        releaseNotes: '',
        publishedAt: null,
        releases: []
      }
    }

    const latest = pending[0]
    return {
      hasUpdate: true,
      currentVersion,
      latestVersion: latest.version,
      releaseUrl: latest.releaseUrl,
      downloadUrl: latest.downloadUrl,
      assetName: latest.assetName,
      assetSize: latest.assetSize,
      releaseNotes: latest.notes,
      publishedAt: latest.publishedAt,
      releases: pending
    }
  } finally {
    await dispatcher.close().catch(() => undefined)
  }
}

const ALLOWED_UPDATE_HOST_SUFFIXES = [
  'github.com',
  'githubusercontent.com',
  'githubassets.com'
]

/**
 * 校验更新下载地址域名，只允许 GitHub 官方域名，防止重定向到非受信地址。
 */
export function isAllowedUpdateUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'https:') return false
    const host = parsed.hostname.toLowerCase()
    return ALLOWED_UPDATE_HOST_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    )
  } catch {
    return false
  }
}

function sanitizeInstallerFileName(rawName: string | null | undefined, version: string, url: string): string {
  const fromParam = (rawName ?? '').trim()
  let candidate = fromParam
  if (!candidate) {
    try {
      const parsed = new URL(url)
      candidate = decodeURIComponent(basename(parsed.pathname))
    } catch {
      candidate = ''
    }
  }
  const safe = candidate.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim()
  if (safe && (safe.toLowerCase().endsWith('.exe') || safe.toLowerCase().endsWith('.zip'))) {
    return safe
  }
  const cleanVer = version.replace(/^v/i, '').replace(/[^0-9A-Za-z._-]/g, '') || 'latest'
  return `BiliEmojiDD-Setup-${cleanVer}.exe`
}

export interface DownloadUpdateOptions {
  downloadUrl: string
  version: string
  assetName?: string | null
  destDir: string
  currentVersion: string
  proxy?: string
  dispatcher?: Dispatcher
  signal?: AbortSignal
  /** 允许跳过 GitHub 域名白名单校验（仅用于单元测试本地 mock） */
  allowAnyHost?: boolean
  onProgress?: (event: UpdateDownloadProgressEvent) => void
}

/**
 * 解析 HTTP Content-Range 头（形如 "bytes 100-199/500"），返回 start 与 total。
 */
function parseContentRange(raw: string | string[] | undefined): { start: number; total: number } | null {
  const val = Array.isArray(raw) ? raw[0] : raw
  if (!val) return null
  const match = /^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i.exec(val.trim())
  if (!match) return null
  const start = Number(match[1])
  const total = match[3] === '*' ? 0 : Number(match[3])
  if (!Number.isFinite(start) || !Number.isFinite(total)) return null
  return { start, total }
}

/**
 * 在应用内流式下载更新安装包（支持 HTTP Range 断点续传、GitHub 302 重定向、代理、实时进度与取消）。
 * 写入 .part 临时文件：暂停/中断时保留已下载分片，下次自动携带 Range 从断点续下；完成后原子重命名为目标文件。
 */
export async function downloadUpdateAsset(
  options: DownloadUpdateOptions
): Promise<UpdateDownloadResult> {
  const {
    downloadUrl,
    version,
    assetName,
    destDir,
    currentVersion,
    proxy,
    signal,
    allowAnyHost = false,
    onProgress
  } = options

  if (!allowAnyHost && !isAllowedUpdateUrl(downloadUrl)) {
    throw new Error('更新下载地址不受信任，请前往 GitHub Releases 手动下载')
  }

  mkdirSync(destDir, { recursive: true })
  const fileName = sanitizeInstallerFileName(assetName, version, downloadUrl)
  const targetPath = join(destDir, fileName)
  const partPath = `${targetPath}.part`

  // 已下载完成的同版本安装包直接复用，避免重复拉取
  if (existsSync(targetPath)) {
    try {
      const st = statSync(targetPath)
      if (st.isFile() && st.size > 0) {
        onProgress?.({
          state: 'ready',
          version,
          fileName,
          receivedBytes: st.size,
          totalBytes: st.size,
          speedBytesPerSec: 0,
          filePath: targetPath
        })
        return {
          filePath: targetPath,
          fileName,
          totalBytes: st.size,
          reusedCache: true
        }
      }
    } catch {
      // ignore stat failure and re-download
    }
  }

  // 检测已存在的 .part 临时文件大小，支持 HTTP Range 断点续传
  let existingPartBytes = 0
  if (existsSync(partPath)) {
    try {
      const st = statSync(partPath)
      if (st.isFile() && st.size > 0) {
        existingPartBytes = st.size
      }
    } catch {
      existingPartBytes = 0
    }
  }

  const ownedDispatcher = options.dispatcher ? null : createDispatcher(proxy)
  const dispatcher = options.dispatcher ?? ownedDispatcher!

  const cleanupPart = (): void => {
    try {
      if (existsSync(partPath)) unlinkSync(partPath)
    } catch {
      // ignore cleanup error
    }
  }

  const fetchWithRedirects = async (
    rangeStart: number
  ): Promise<Awaited<ReturnType<typeof undiciRequest>>> => {
    let currentUrl = downloadUrl
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
      if (signal?.aborted) {
        throw new Error('UPDATE_DOWNLOAD_CANCELLED')
      }
      const headers: Record<string, string> = {
        'User-Agent': `BiliEmojiDD/${currentVersion}`,
        Accept: 'application/octet-stream, */*'
      }
      if (rangeStart > 0) {
        headers.Range = `bytes=${rangeStart}-`
      }
      const res = await undiciRequest(currentUrl, {
        method: 'GET',
        dispatcher,
        signal,
        headers,
        headersTimeout: DOWNLOAD_HEADERS_TIMEOUT_MS,
        bodyTimeout: DOWNLOAD_BODY_TIMEOUT_MS
      })

      if (
        res.statusCode === 301 ||
        res.statusCode === 302 ||
        res.statusCode === 303 ||
        res.statusCode === 307 ||
        res.statusCode === 308
      ) {
        const loc = res.headers.location
        const nextLoc = Array.isArray(loc) ? loc[0] : loc
        await res.body.dump().catch(() => undefined)
        if (!nextLoc) {
          throw new Error('更新下载重定向缺少目标地址')
        }
        const resolved = new URL(nextLoc, currentUrl).toString()
        if (!allowAnyHost && !isAllowedUpdateUrl(resolved)) {
          throw new Error('更新下载重定向至非 GitHub 域名，已中止')
        }
        currentUrl = resolved
        continue
      }

      return res
    }
    throw new Error('更新下载重定向次数过多')
  }

  let receivedBytes = existingPartBytes
  let totalBytes = 0

  try {
    let response = await fetchWithRedirects(existingPartBytes)

    // 本地 .part 超过远端文件长度（416）时清空分片并从头重下
    if (response.statusCode === 416 && existingPartBytes > 0) {
      await response.body.dump().catch(() => undefined)
      cleanupPart()
      existingPartBytes = 0
      receivedBytes = 0
      response = await fetchWithRedirects(0)
    }

    if (response.statusCode < 200 || response.statusCode >= 300) {
      await response.body.dump().catch(() => undefined)
      throw new Error(`下载更新失败，服务器返回状态码 (${response.statusCode})`)
    }

    const contentTypeHeader = response.headers['content-type']
    const contentType = Array.isArray(contentTypeHeader)
      ? contentTypeHeader[0]
      : contentTypeHeader ?? ''
    if (contentType.toLowerCase().includes('text/html')) {
      await response.body.dump().catch(() => undefined)
      throw new Error('下载地址返回了网页而非安装包，请前往 GitHub Releases 手动下载')
    }

    const lenHeader = response.headers['content-length']
    const lenRaw = Array.isArray(lenHeader) ? lenHeader[0] : lenHeader
    const contentLength = lenRaw && /^\d+$/.test(lenRaw) ? Number(lenRaw) : 0

    let appendMode = false
    if (response.statusCode === 206 && existingPartBytes > 0) {
      const rangeInfo = parseContentRange(response.headers['content-range'])
      if (!rangeInfo || rangeInfo.start === existingPartBytes) {
        appendMode = true
        receivedBytes = existingPartBytes
        totalBytes =
          rangeInfo && rangeInfo.total > 0
            ? rangeInfo.total
            : contentLength > 0
              ? existingPartBytes + contentLength
              : 0
      } else {
        // 服务端返回起始偏移与本地不匹配，改为全量覆盖，避免文件错位损坏
        await response.body.dump().catch(() => undefined)
        cleanupPart()
        existingPartBytes = 0
        receivedBytes = 0
        response = await fetchWithRedirects(0)
        if (response.statusCode < 200 || response.statusCode >= 300) {
          await response.body.dump().catch(() => undefined)
          throw new Error(`下载更新失败，服务器返回状态码 (${response.statusCode})`)
        }
        const retryLen = response.headers['content-length']
        const retryLenRaw = Array.isArray(retryLen) ? retryLen[0] : retryLen
        totalBytes = retryLenRaw && /^\d+$/.test(retryLenRaw) ? Number(retryLenRaw) : 0
      }
    } else {
      // 服务端忽略 Range 返回 200，从头覆盖写入
      appendMode = false
      receivedBytes = 0
      totalBytes = contentLength
    }

    let lastEmitAt = 0
    let lastSampleAt = Date.now()
    let lastSampleBytes = receivedBytes
    let speedBytesPerSec = 0

    onProgress?.({
      state: 'downloading',
      version,
      fileName,
      receivedBytes,
      totalBytes,
      speedBytesPerSec: 0
    })

    const ws = createWriteStream(partPath, { flags: appendMode ? 'a' : 'w' })
    try {
      for await (const rawChunk of response.body) {
        if (signal?.aborted) {
          throw new Error('UPDATE_DOWNLOAD_CANCELLED')
        }
        const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk)
        if (!ws.write(chunk)) {
          await new Promise<void>((resolve, reject) => {
            ws.once('drain', resolve)
            ws.once('error', reject)
          })
        }
        receivedBytes += chunk.length

        const now = Date.now()
        if (now - lastEmitAt >= PROGRESS_EMIT_INTERVAL_MS) {
          const dt = Math.max(1, now - lastSampleAt)
          if (dt >= 400) {
            speedBytesPerSec = Math.round(((receivedBytes - lastSampleBytes) * 1000) / dt)
            lastSampleAt = now
            lastSampleBytes = receivedBytes
          }
          lastEmitAt = now
          onProgress?.({
            state: 'downloading',
            version,
            fileName,
            receivedBytes,
            totalBytes,
            speedBytesPerSec
          })
        }
      }

      await new Promise<void>((resolve, reject) => {
        ws.end(() => resolve())
        ws.once('error', reject)
      })
    } catch (err) {
      // 暂停或网络中断时保留 .part，确保下次能断点续传
      await new Promise<void>((resolve) => {
        ws.end(() => resolve())
      }).catch(() => {
        ws.destroy()
      })
      throw err
    }

    if (receivedBytes <= 0) {
      cleanupPart()
      throw new Error('下载的安装包为空文件')
    }
    if (totalBytes > 0 && receivedBytes < totalBytes) {
      throw new Error('安装包下载中断，点击继续即可从断点续传')
    }

    renameSync(partPath, targetPath)

    onProgress?.({
      state: 'ready',
      version,
      fileName,
      receivedBytes,
      totalBytes: totalBytes || receivedBytes,
      speedBytesPerSec: 0,
      filePath: targetPath
    })

    return {
      filePath: targetPath,
      fileName,
      totalBytes: totalBytes || receivedBytes,
      reusedCache: false
    }
  } catch (err) {
    const cancelled =
      signal?.aborted ||
      (err instanceof Error &&
        (err.message === 'UPDATE_DOWNLOAD_CANCELLED' || err.name === 'AbortError'))
    if (cancelled) {
      onProgress?.({
        state: 'cancelled',
        version,
        fileName,
        receivedBytes,
        totalBytes,
        speedBytesPerSec: 0
      })
      throw new Error('已暂停更新下载，下次可继续断点续传')
    }
    const msg = err instanceof Error ? err.message : String(err)
    onProgress?.({
      state: 'error',
      version,
      fileName,
      receivedBytes,
      totalBytes,
      speedBytesPerSec: 0,
      errorMessage: msg
    })
    throw err
  } finally {
    if (ownedDispatcher) {
      await ownedDispatcher.close().catch(() => undefined)
    }
  }
}
