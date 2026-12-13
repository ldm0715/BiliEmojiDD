import type { DressCollection, DressCollectionSummary, DressFeedPage } from '@shared/types'
import { BiliClient, type BiliClientOptions } from './client'
import { DressNotFoundError } from './errors'
import { parseDressCollection, parseDressFeedItem, parseDressSummary } from './models'

export const DRESS_SEARCH_URL = 'https://api.bilibili.com/x/garb/v2/mall/home/search'
export const DRESS_FEED_URL = 'https://api.bilibili.com/x/vas/dlc_act/act/list'
export const DRESS_LOTTERY_DETAIL_URL = 'https://api.bilibili.com/x/vas/dlc_act/lottery_home_detail'

export interface DressFetchOptions extends BiliClientOptions {
  client?: BiliClient
}

async function withClient<T>(
  opts: DressFetchOptions,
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
 * 搜索收藏集 / 装扮列表（无结果时抛 DressNotFoundError）
 */
export async function searchDress(
  keyword: string,
  limit = 50,
  opts: DressFetchOptions = {}
): Promise<DressCollectionSummary[]> {
  return withClient(opts, async (client) => {
    const payload = await client.getJson(DRESS_SEARCH_URL, {
      params: { key_word: keyword },
      checkCode: true
    })
    const data = payload.data as Record<string, unknown> | undefined
    const list = data?.list
    if (!Array.isArray(list) || list.length === 0) {
      throw new DressNotFoundError('搜索无结果', { url: DRESS_SEARCH_URL })
    }
    const items = list
      .slice(0, Math.max(1, limit))
      .map(parseDressSummary)
      .filter((item) => Boolean(item.name) && (item.isCollection || item.id !== null || item.itemId !== null))
    if (items.length === 0) {
      throw new DressNotFoundError('搜索无结果', { url: DRESS_SEARCH_URL })
    }
    return items
  })
}

/**
 * 拉取 B 站收藏集广场默认列表（按 site 偏移分页，每页 20 条，免登录）
 */
export async function fetchDressFeed(
  site = 0,
  opts: DressFetchOptions = {}
): Promise<DressFeedPage> {
  const safeSite = Number.isFinite(site) && site >= 0 ? Math.floor(site) : 0
  return withClient(opts, async (client) => {
    const payload = await client.getJson(DRESS_FEED_URL, {
      params: { scene: 1, site: safeSite },
      checkCode: true
    })
    const data = payload.data as Record<string, unknown> | undefined
    const rawList = Array.isArray(data?.list) ? data.list : []
    const items = rawList.map(parseDressFeedItem).filter((item) => item.isCollection)
    const isMore = Boolean(data?.is_more) && rawList.length > 0
    const returnedSite = Number(data?.site)
    const nextSite =
      Number.isFinite(returnedSite) && returnedSite > safeSite
        ? returnedSite
        : safeSite + rawList.length

    return { items, isMore, nextSite }
  })
}

/**
 * 获取指定收藏集详情（包含静态图与动态视频列表）
 */
export async function fetchCertainLottery(
  actId: string | number,
  lotteryId: string | number,
  opts: DressFetchOptions = {}
): Promise<DressCollection> {
  return withClient(opts, async (client) => {
    const payload = await client.getJson(DRESS_LOTTERY_DETAIL_URL, {
      params: { act_id: String(actId), lottery_id: String(lotteryId) },
      checkCode: true
    })
    const data = payload.data as Record<string, unknown> | undefined
    if (!data || !Array.isArray(data.item_list) || data.item_list.length === 0) {
      throw new DressNotFoundError('收藏集不存在或返回为空', {
        url: DRESS_LOTTERY_DETAIL_URL
      })
    }
    return parseDressCollection(data)
  })
}

/**
 * 代理连通性探针：请求无需 Cookie 的收藏集搜索接口；即使无搜索结果也视为网络连通
 */
export async function probeProxy(proxyUrl: string): Promise<{ ok: true; elapsedMs: number }> {
  const started = Date.now()
  try {
    await searchDress('哔哩哔哩', 1, {
      proxy: proxyUrl,
      timeoutMs: 15_000,
      maxRetries: 0
    })
  } catch (err) {
    if (!(err instanceof DressNotFoundError)) {
      throw err
    }
  }
  return { ok: true, elapsedMs: Date.now() - started }
}
