import { request as undiciRequest } from 'undici'
import type { UpdateCheckResult, UpdateReleaseEntry } from '@shared/types'
import { createDispatcher } from './bili/proxy'

export const GITHUB_REPO_OWNER = 'ldm0715'
export const GITHUB_REPO_NAME = 'BiliEmojiDD'
export const GITHUB_RELEASES_LIST_API = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases?per_page=100`
export const GITHUB_RELEASES_PAGE = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases`

const REQUEST_TIMEOUT_MS = 10_000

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

function pickDownloadUrl(assets: unknown, fallbackUrl: string): string {
  if (!Array.isArray(assets)) return fallbackUrl
  const valid = assets.filter(
    (item): item is { name: string; browser_download_url: string } =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as GithubReleaseAsset).name === 'string' &&
      typeof (item as GithubReleaseAsset).browser_download_url === 'string'
  )
  // 优先匹配 Windows 安装包，其次便携 zip
  const setup = valid.find((a) => /setup.*\.exe$/i.test(a.name) || /\.exe$/i.test(a.name))
  if (setup) return setup.browser_download_url
  const zip = valid.find((a) => /win.*\.zip$/i.test(a.name) || /\.zip$/i.test(a.name))
  if (zip) return zip.browser_download_url
  return fallbackUrl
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

    pending.push({
      version,
      name,
      releaseUrl,
      downloadUrl: pickDownloadUrl(item.assets, releaseUrl),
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
      releaseNotes: latest.notes,
      publishedAt: latest.publishedAt,
      releases: pending
    }
  } finally {
    await dispatcher.close().catch(() => undefined)
  }
}
