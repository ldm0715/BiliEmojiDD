import type { BiliBusiness, EmotePackage } from '@shared/types'
import { BiliClient, type BiliClientOptions } from './client'
import { AuthRequiredError, BiliAPIError, EmojiNotFoundError } from './errors'
import { parseEmotePackage } from './models'

export const EMOJI_PANEL_URL = 'https://api.bilibili.com/x/emote/setting/panel'
export const EMOJI_PACKAGE_URL = 'https://api.bilibili.com/x/emote/package'

export interface EmojiFetchOptions extends BiliClientOptions {
  business?: BiliBusiness
  client?: BiliClient
}

async function withClient<T>(
  opts: EmojiFetchOptions,
  fn: (client: BiliClient) => Promise<T>
): Promise<T> {
  if (opts.client) {
    return fn(opts.client)
  }
  const client = new BiliClient(opts)
  try {
    return await fn(client)
  } finally {
    await client.close()
  }
}

/**
 * 按包 ID 获取单个表情包（包含完整 emote 列表，无需登录）
 */
export async function fetchCertainEmoji(
  packageId: number,
  opts: EmojiFetchOptions = {}
): Promise<EmotePackage> {
  const business = (opts.business ?? 'reply').toUpperCase()
  return withClient(opts, async (client) => {
    const payload = await client.getJson(EMOJI_PACKAGE_URL, {
      params: { business, ids: packageId },
      checkCode: true
    })
    const data = payload.data as Record<string, unknown> | undefined
    const packages = data?.packages
    if (!Array.isArray(packages) || packages.length === 0) {
      throw new EmojiNotFoundError(`表情包 ${packageId} 不存在或返回为空`, {
        url: EMOJI_PACKAGE_URL
      })
    }
    return parseEmotePackage(packages[0])
  })
}

/**
 * 拉取全部表情包元信息（需要登录 Cookie；不含完整 emote，进入详情需另调 fetchCertainEmoji）
 */
export async function fetchAllPackages(opts: EmojiFetchOptions = {}): Promise<EmotePackage[]> {
  const effectiveCookie = (opts.cookie ?? opts.client?.cookie ?? '').trim()
  if (!effectiveCookie) {
    throw new AuthRequiredError('未提供 Cookie，无法拉取全部表情包', {
      url: EMOJI_PANEL_URL
    })
  }

  const business = (opts.business ?? 'reply').toLowerCase()
  return withClient(opts, async (client) => {
    const payload = await client.getJson(EMOJI_PANEL_URL, {
      params: { business },
      cookie: effectiveCookie,
      checkCode: true
    })
    const data = payload.data as Record<string, unknown> | undefined
    const allPkgs = data?.all_packages
    if (!Array.isArray(allPkgs) || allPkgs.length === 0) {
      throw new BiliAPIError('表情包面板返回为空', { url: EMOJI_PANEL_URL })
    }
    return allPkgs.map(parseEmotePackage)
  })
}
