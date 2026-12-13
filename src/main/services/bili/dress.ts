import type {
  DressCollection,
  DressCollectionSummary,
  DressFeedPage,
  DressHotPage,
  DressHotRankType
} from '@shared/types'
import { BiliClient, type BiliClientOptions } from './client'
import { AuthRequiredError, DressNotFoundError } from './errors'
import {
  parseDressCollection,
  parseDressFeedItem,
  parseDressHotItem,
  parseDressSummary,
  parseMyDressLotteryItem
} from './models'

export const DRESS_SEARCH_URL = 'https://api.bilibili.com/x/garb/v2/mall/home/search'
export const DRESS_FEED_URL = 'https://api.bilibili.com/x/vas/dlc_act/act/list'
export const DRESS_HOT_URL = 'https://api.bilibili.com/x/garb/mall_v2/hot'
export const DRESS_MY_DECOMPOSE_URL = 'https://api.bilibili.com/x/vas/smelt/my_decompose/info'
export const DRESS_ACT_BASIC_URL = 'https://api.bilibili.com/x/vas/dlc_act/act/basic'
export const DRESS_LOTTERY_DETAIL_URL = 'https://api.bilibili.com/x/vas/dlc_act/lottery_home_detail'

const MY_DRESS_CONCURRENCY = 4
const HOT_PAGE_SIZE = 20
const VALID_HOT_TYPES = new Set<DressHotRankType>(['daily', 'weekly', 'monthly'])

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
 * 拉取 B 站收藏集热榜（日榜 / 周榜 / 月榜，每页 20 条，共前 100 名，免登录）
 */
export async function fetchDressHotRank(
  type: DressHotRankType = 'daily',
  page = 1,
  opts: DressFetchOptions = {}
): Promise<DressHotPage> {
  const safeType: DressHotRankType = VALID_HOT_TYPES.has(type) ? type : 'daily'
  const safePage = Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1
  return withClient(opts, async (client) => {
    const payload = await client.getJson(DRESS_HOT_URL, {
      params: { type: safeType, pn: safePage },
      checkCode: true
    })
    const data = payload.data as Record<string, unknown> | undefined
    const rawList = Array.isArray(data?.list) ? data.list : []
    const baseRank = (safePage - 1) * HOT_PAGE_SIZE
    const items = rawList
      .map((entry, idx) => parseDressHotItem(entry, baseRank + idx + 1))
      .filter((item): item is DressCollectionSummary => Boolean(item && item.isCollection))
    const hasMore = Boolean(data?.has_more) && rawList.length > 0

    return {
      items,
      hasMore,
      nextPage: safePage + 1
    }
  })
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return []
  const results = new Array<R>(items.length)
  let nextIndex = 0
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const idx = nextIndex++
      results[idx] = await mapper(items[idx])
    }
  })
  await Promise.all(workers)
  return results
}

/**
 * 拉取当前登录账号持有卡片的收藏集列表（需要登录 Cookie）：
 * 1. 调用 my_decompose/info 获取持有卡片的 act_id 列表
 * 2. 限并发拉取各活动 act/basic 展开卡池（lottery_id）与封面
 * 3. 若某活动下存在 item_owned_cnt > 0 的卡池，仅保留已持有卡池；若全部为 0（赠卡/特殊卡）则回退保留全部卡池
 */
export async function fetchMyDressCollections(
  opts: DressFetchOptions = {}
): Promise<DressCollectionSummary[]> {
  const effectiveCookie = (opts.cookie ?? opts.client?.cookie ?? '').trim()
  if (!effectiveCookie) {
    throw new AuthRequiredError('未提供 Cookie，无法拉取我的收藏集', {
      url: DRESS_MY_DECOMPOSE_URL
    })
  }

  return withClient(opts, async (client) => {
    const reqOpts = { cookie: effectiveCookie, checkCode: true }
    const payload = await client.getJson(DRESS_MY_DECOMPOSE_URL, {
      ...reqOpts,
      params: { scene: 1 }
    })
    const data = payload.data as Record<string, unknown> | undefined
    const rawList = Array.isArray(data?.list) ? data.list : []
    if (rawList.length === 0) return []

    const acts: Array<{ actId: number; actName: string; cardNum: number | null }> = []
    const seenActIds = new Set<number>()
    for (const entry of rawList) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
      const obj = entry as Record<string, unknown>
      const actId =
        typeof obj.act_id === 'number' && Number.isInteger(obj.act_id) && obj.act_id > 0
          ? obj.act_id
          : null
      if (actId === null || seenActIds.has(actId)) continue
      seenActIds.add(actId)
      const actName = typeof obj.act_name === 'string' ? obj.act_name.trim() : ''
      const cardNum =
        typeof obj.card_num === 'number' && Number.isFinite(obj.card_num) ? obj.card_num : null
      acts.push({ actId, actName, cardNum })
    }

    const groups = await mapWithConcurrency(acts, MY_DRESS_CONCURRENCY, async (act) => {
      try {
        const basicPayload = await client.getJson(DRESS_ACT_BASIC_URL, {
          ...reqOpts,
          params: { act_id: act.actId }
        })
        const basicData = basicPayload.data as Record<string, unknown> | undefined
        if (!basicData) return []
        const actTitle =
          (typeof basicData.act_title === 'string' && basicData.act_title.trim()) || act.actName
        const actSquareImg =
          typeof basicData.act_square_img === 'string' && basicData.act_square_img.trim()
            ? basicData.act_square_img.trim()
            : null
        const rawLotteries = Array.isArray(basicData.lottery_list) ? basicData.lottery_list : []
        const parsed = rawLotteries
          .map((lot) =>
            parseMyDressLotteryItem(
              { actId: act.actId, actTitle, actSquareImg, cardNum: act.cardNum },
              lot
            )
          )
          .filter((item): item is DressCollectionSummary => item !== null)
        if (parsed.length === 0) return []

        const ownedOnly = parsed.filter((item) => (item.ownedCount ?? 0) > 0)
        return ownedOnly.length > 0 ? ownedOnly : parsed
      } catch (err) {
        if (err instanceof AuthRequiredError) {
          throw err
        }
        return []
      }
    })

    const deduped: DressCollectionSummary[] = []
    const seenKeys = new Set<string>()
    for (const item of groups.flat()) {
      if (seenKeys.has(item.key)) continue
      seenKeys.add(item.key)
      deduped.push(item)
    }
    return deduped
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
