import type {
  DressCollection,
  DressCollectionSummary,
  DressItem,
  Emote,
  EmotePackage,
  EmotePackageMeta
} from '@shared/types'
import { ValidationError } from './errors'

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function optionalStr(obj: Record<string, unknown>, key: string): string | null {
  const val = obj[key]
  return typeof val === 'string' && val.length > 0 ? val : null
}

function optionalInt(obj: Record<string, unknown>, key: string): number | null {
  const val = obj[key]
  if (typeof val === 'number' && Number.isInteger(val)) return val
  if (typeof val === 'string' && /^\d+$/.test(val)) return Number(val)
  return null
}

function optionalIdStr(obj: Record<string, unknown>, key: string): string | null {
  const val = obj[key]
  if (typeof val === 'string' && val.trim().length > 0) return val.trim()
  if (typeof val === 'number' && Number.isFinite(val)) return String(val)
  return null
}

/**
 * 解析正整数 ID 字符串（排除 0 / 负数等服务端占位脏数据）
 */
function optionalPositiveIdStr(obj: Record<string, unknown>, key: string): string | null {
  const raw = optionalIdStr(obj, key)
  if (!raw) return null
  if (/^\d+$/.test(raw) && Number(raw) <= 0) return null
  if (/^-\d+$/.test(raw)) return null
  return raw
}

/**
 * 将 http://*.hdslb.com 归一化为 https://，仅处理 B 站 CDN 地址
 */
export function normalizeHdSlbUrl(url: string): string {
  const trimmed = (url ?? '').trim()
  if (!trimmed.startsWith('http://')) return trimmed
  try {
    const parsed = new URL(trimmed)
    const host = parsed.hostname.toLowerCase()
    if (host === 'hdslb.com' || host.endsWith('.hdslb.com')) {
      return `https://${trimmed.slice('http://'.length)}`
    }
  } catch {
    return trimmed
  }
  return trimmed
}

function normalizeOptionalUrl(url: string | null): string | null {
  return url ? normalizeHdSlbUrl(url) : null
}

export function parseEmote(raw: unknown): Emote {
  if (!isRecord(raw)) {
    throw new ValidationError('表情项结构异常')
  }
  const id = optionalInt(raw, 'id')
  const text = raw.text
  if (id === null) {
    throw new ValidationError('表情缺少必填字段 id')
  }
  if (typeof text !== 'string') {
    throw new ValidationError('表情缺少必填字段 text')
  }

  return {
    id,
    text,
    url: normalizeOptionalUrl(optionalStr(raw, 'url')),
    gifUrl: normalizeOptionalUrl(optionalStr(raw, 'gif_url')),
    meta: isRecord(raw.meta) ? raw.meta : null
  }
}

export function parseEmotePackageMeta(raw: unknown): EmotePackageMeta | null {
  if (!isRecord(raw)) return null
  return {
    labelText: optionalStr(raw, 'label_text'),
    size: optionalInt(raw, 'size')
  }
}

export function parseEmotePackage(raw: unknown): EmotePackage {
  if (!isRecord(raw)) {
    throw new ValidationError('表情包结构异常')
  }
  const id = optionalInt(raw, 'id')
  const text = raw.text
  if (id === null) {
    throw new ValidationError('表情包缺少必填字段 id')
  }
  if (typeof text !== 'string') {
    throw new ValidationError('表情包缺少必填字段 text')
  }

  const meta = parseEmotePackageMeta(raw.meta)
  const emoteList = Array.isArray(raw.emote) ? raw.emote.map(parseEmote) : []
  const hasGif = Boolean(meta?.labelText) || emoteList.some((em) => Boolean(em.gifUrl))

  return {
    id,
    text,
    url: normalizeOptionalUrl(optionalStr(raw, 'url')),
    meta,
    emote: emoteList,
    hasGif
  }
}

/**
 * 计算收藏集/装扮的稳定去重键：
 * 同一 dlc 活动下多期 lottery 共用 item_id，因此优先用 dlc:{act}:{lot}
 */
export function buildDressSummaryKey(fields: {
  dlcActId: string | null
  dlcLotteryId: string | null
  itemId: string | null
  id: number | null
  name: string
}): string {
  if (fields.dlcActId && fields.dlcLotteryId) {
    return `dlc:${fields.dlcActId}:${fields.dlcLotteryId}`
  }
  if (fields.itemId) {
    return `item:${fields.itemId}`
  }
  if (fields.id !== null) {
    return `id:${fields.id}`
  }
  return `name:${fields.name}`
}

export function parseDressSummary(raw: unknown): DressCollectionSummary {
  if (!isRecord(raw)) {
    throw new ValidationError('收藏集搜索项结构异常')
  }
  const props = isRecord(raw.properties) ? raw.properties : {}
  const id = optionalInt(raw, 'id')
  const itemId = optionalIdStr(raw, 'item_id')
  const partId = optionalInt(raw, 'part_id')
  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  const imageCover = normalizeOptionalUrl(optionalStr(props, 'image_cover'))
  const dlcActId = optionalPositiveIdStr(props, 'dlc_act_id')
  const dlcLotteryId = optionalPositiveIdStr(props, 'dlc_lottery_id')
  const itemType = optionalStr(props, 'type')

  const priceRaw = optionalStr(props, 'sale_bp_forever_raw')
  let salePriceYuan: number | null = null
  if (priceRaw !== null) {
    const num = Number(priceRaw)
    if (Number.isFinite(num)) {
      salePriceYuan = num / 100
    }
  }

  const hasDlcIds = Boolean(dlcActId && dlcLotteryId)
  let isCollection = false
  if (itemType === 'dlc_act') {
    isCollection = hasDlcIds
  } else if (itemType === 'ip') {
    isCollection = false
  } else {
    isCollection = partId === 0 && hasDlcIds
  }

  return {
    key: buildDressSummaryKey({ dlcActId, dlcLotteryId, itemId, id, name }),
    id,
    itemId,
    partId,
    name,
    imageCover,
    dlcActId,
    dlcLotteryId,
    salePriceYuan,
    itemType,
    isCollection,
    categoryName: isCollection ? '收藏集' : '装扮'
  }
}

/**
 * 解析收藏集广场列表（dlc_act/act/list）单项为统一的 DressCollectionSummary
 */
export function parseDressFeedItem(raw: unknown): DressCollectionSummary {
  if (!isRecord(raw)) {
    throw new ValidationError('收藏集广场项结构异常')
  }
  const actIdNum = optionalInt(raw, 'act_id')
  const dlcActId = optionalPositiveIdStr(raw, 'act_id')
  const dlcLotteryId = optionalPositiveIdStr(raw, 'lottery_id')
  const name = typeof raw.act_name === 'string' ? raw.act_name.trim() : ''
  const imageCover = normalizeOptionalUrl(optionalStr(raw, 'act_pic'))
  const rawPrice = optionalInt(raw, 'sale_price')
  const salePriceYuan = rawPrice !== null ? rawPrice / 100 : null
  const isCollection = Boolean(dlcActId && dlcLotteryId && name)

  return {
    key: buildDressSummaryKey({
      dlcActId,
      dlcLotteryId,
      itemId: null,
      id: actIdNum,
      name
    }),
    id: actIdNum,
    itemId: null,
    partId: 0,
    name,
    imageCover,
    dlcActId,
    dlcLotteryId,
    salePriceYuan,
    itemType: 'dlc_act',
    isCollection,
    categoryName: '收藏集'
  }
}

/**
 * 解析我的收藏集（act/basic 下的单个 lottery）为统一的 DressCollectionSummary
 */
export function parseMyDressLotteryItem(
  actRaw: {
    actId: number
    actTitle: string
    actSquareImg: string | null
    cardNum: number | null
  },
  lotteryRaw: unknown
): DressCollectionSummary | null {
  if (!isRecord(lotteryRaw)) return null
  const dlcActId = actRaw.actId > 0 ? String(actRaw.actId) : null
  const dlcLotteryId = optionalPositiveIdStr(lotteryRaw, 'lottery_id')
  if (!dlcActId || !dlcLotteryId) return null

  const lotteryName = typeof lotteryRaw.lottery_name === 'string' ? lotteryRaw.lottery_name.trim() : ''
  const actTitle = actRaw.actTitle.trim()
  let name = actTitle || lotteryName
  if (actTitle && lotteryName && lotteryName !== actTitle) {
    name = `${actTitle} · ${lotteryName}`
  }
  if (!name) return null

  const imageCover = normalizeOptionalUrl(
    optionalStr(lotteryRaw, 'lottery_square_img') ??
      optionalStr(lotteryRaw, 'lottery_image') ??
      actRaw.actSquareImg
  )
  const rawPrice = optionalInt(lotteryRaw, 'price')
  const salePriceYuan = rawPrice !== null && rawPrice > 0 ? rawPrice / 100 : null
  const ownedCount = optionalInt(lotteryRaw, 'item_owned_cnt')
  const totalCount = optionalInt(lotteryRaw, 'item_total_cnt')

  return {
    key: buildDressSummaryKey({
      dlcActId,
      dlcLotteryId,
      itemId: null,
      id: actRaw.actId,
      name
    }),
    id: actRaw.actId,
    itemId: null,
    partId: 0,
    name,
    imageCover,
    dlcActId,
    dlcLotteryId,
    salePriceYuan,
    itemType: 'dlc_act',
    isCollection: true,
    categoryName: '收藏集',
    ownedCount,
    totalCount,
    cardNum: actRaw.cardNum
  }
}

export function parseDressItem(raw: unknown): DressItem {
  if (!isRecord(raw)) {
    throw new ValidationError('收藏集单项结构异常')
  }
  const ci = isRecord(raw.card_info) ? raw.card_info : {}
  const rawVideos = Array.isArray(ci.video_list) ? ci.video_list : []
  const videoList = rawVideos
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => normalizeHdSlbUrl(v))

  return {
    cardId: optionalInt(ci, 'card_id') ?? optionalInt(ci, 'card_type_id'),
    cardName: typeof ci.card_name === 'string' ? ci.card_name : '',
    cardImgDownload: normalizeOptionalUrl(optionalStr(ci, 'card_img_download')),
    videoList,
    ownCount: optionalInt(ci, 'own_count')
  }
}

export function parseDressCollection(raw: unknown): DressCollection {
  if (!isRecord(raw)) {
    throw new ValidationError('收藏集详情结构异常')
  }
  const items = Array.isArray(raw.item_list) ? raw.item_list.map(parseDressItem) : []
  return {
    id: optionalInt(raw, 'id'),
    name: typeof raw.name === 'string' ? raw.name : '',
    itemList: items
  }
}
