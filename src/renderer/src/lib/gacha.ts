import type { DressCollectionSummary, DressGachaCard } from '@shared/types'

export interface GachaHistoryEntry {
  id: string
  /** 本池第几抽（从 1 开始） */
  pullNo: number
  cardKey: string
  cardId: number | null
  cardName: string
  cardImg: string
  scarcity: number
  probability: number
  isNew: boolean
  at: number
}

export interface GachaPoolStats {
  totalPulls: number
  /** 按稀有度统计：10 普通 / 20 稀有 / 30 小隐藏 / 40 大隐藏 */
  byScarcity: Record<number, number>
  /** 按卡唯一键（cardId 或 cardName）记录已抽到的次数 */
  cardCounts: Record<string, number>
  /** 按时间倒序保存最近 500 条抽卡明细 */
  history: GachaHistoryEntry[]
  updatedAt: number
}

export interface GachaStoreData {
  pools: Record<string, GachaPoolStats>
}

export interface GachaDrawItem {
  drawId: string
  pullNo: number
  card: DressGachaCard
  cardKey: string
  isNew: boolean
}

const STORAGE_KEY = 'biliEmojiDD:gacha-stats:v2'
const LEGACY_STORAGE_KEY = 'biliEmojiDD:gacha-stats:v1'
const LAST_POOL_STORAGE_KEY = 'biliEmojiDD:gacha-last-pool:v1'
const MAX_HISTORY_PER_POOL = 500

/**
 * 读取上次选中的模拟抽卡卡池摘要，重开应用后自动恢复
 */
export function loadLastGachaPool(): DressCollectionSummary | null {
  try {
    const raw = window.localStorage.getItem(LAST_POOL_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<DressCollectionSummary> | null
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.key !== 'string' ||
      !parsed.key ||
      typeof parsed.name !== 'string' ||
      !parsed.name ||
      typeof parsed.dlcActId !== 'string' ||
      !parsed.dlcActId ||
      typeof parsed.dlcLotteryId !== 'string' ||
      !parsed.dlcLotteryId
    ) {
      return null
    }
    return {
      key: parsed.key,
      id: typeof parsed.id === 'number' && Number.isFinite(parsed.id) ? parsed.id : null,
      itemId: typeof parsed.itemId === 'string' ? parsed.itemId : null,
      partId: typeof parsed.partId === 'number' && Number.isFinite(parsed.partId) ? parsed.partId : 0,
      name: parsed.name,
      imageCover: typeof parsed.imageCover === 'string' ? parsed.imageCover : null,
      dlcActId: parsed.dlcActId,
      dlcLotteryId: parsed.dlcLotteryId,
      salePriceYuan:
        typeof parsed.salePriceYuan === 'number' && Number.isFinite(parsed.salePriceYuan)
          ? parsed.salePriceYuan
          : null,
      itemType: typeof parsed.itemType === 'string' ? parsed.itemType : 'dlc_act',
      isCollection: true,
      categoryName: typeof parsed.categoryName === 'string' ? parsed.categoryName : '收藏集'
    }
  } catch {
    return null
  }
}

export function saveLastGachaPool(summary: DressCollectionSummary | null): void {
  try {
    if (!summary) {
      window.localStorage.removeItem(LAST_POOL_STORAGE_KEY)
      return
    }
    window.localStorage.setItem(LAST_POOL_STORAGE_KEY, JSON.stringify(summary))
  } catch {
    // ignore quota error
  }
}

export function gachaCardKey(card: Pick<DressGachaCard, 'cardId' | 'cardName'>): string {
  return card.cardId !== null ? `id:${card.cardId}` : `name:${card.cardName}`
}

export function emptyPoolStats(): GachaPoolStats {
  return {
    totalPulls: 0,
    byScarcity: { 10: 0, 20: 0, 30: 0, 40: 0 },
    cardCounts: {},
    history: [],
    updatedAt: 0
  }
}

function normalizePoolStats(raw: unknown): GachaPoolStats {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyPoolStats()
  const obj = raw as Partial<GachaPoolStats>
  const byScarcity = obj.byScarcity && typeof obj.byScarcity === 'object' ? obj.byScarcity : {}
  const cardCounts = obj.cardCounts && typeof obj.cardCounts === 'object' ? obj.cardCounts : {}
  const rawHistory = Array.isArray(obj.history) ? obj.history.slice(0, MAX_HISTORY_PER_POOL) : []
  // 清洗旧版本可能残留的长 videoUrl 字段，减小序列化体积
  const history: GachaHistoryEntry[] = rawHistory.map((item) => ({
    id: item.id,
    pullNo: item.pullNo,
    cardKey: item.cardKey,
    cardId: item.cardId,
    cardName: item.cardName,
    cardImg: item.cardImg,
    scarcity: item.scarcity,
    probability: item.probability,
    isNew: item.isNew,
    at: item.at
  }))
  return {
    totalPulls:
      typeof obj.totalPulls === 'number' && Number.isFinite(obj.totalPulls)
        ? Math.max(0, Math.trunc(obj.totalPulls))
        : 0,
    byScarcity: {
      10: Number(byScarcity[10]) || 0,
      20: Number(byScarcity[20]) || 0,
      30: Number(byScarcity[30]) || 0,
      40: Number(byScarcity[40]) || 0
    },
    cardCounts: { ...cardCounts },
    history,
    updatedAt: typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : 0
  }
}

export function loadGachaStore(): GachaStoreData {
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_STORAGE_KEY)
    if (!raw) return { pools: {} }
    const parsed = JSON.parse(raw) as Partial<GachaStoreData>
    const rawPools = parsed && typeof parsed.pools === 'object' && parsed.pools ? parsed.pools : {}
    const pools: Record<string, GachaPoolStats> = {}
    for (const [k, v] of Object.entries(rawPools)) {
      pools[k] = normalizePoolStats(v)
    }
    return { pools }
  } catch {
    return { pools: {} }
  }
}

let pendingStoreToSave: GachaStoreData | null = null
let saveTimer: number | null = null
let beforeUnloadBound = false

export function saveGachaStore(store: GachaStoreData): void {
  pendingStoreToSave = null
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer)
    saveTimer = null
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch {
    // ignore quota error
  }
}

export function flushSaveGachaStore(): void {
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer)
    saveTimer = null
  }
  if (!pendingStoreToSave) return
  const data = pendingStoreToSave
  pendingStoreToSave = null
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch {
    // ignore quota error
  }
}

/**
 * 防抖落盘：连续翻牌或连抽时合并为一次 JSON.stringify + localStorage.setItem，避免阻塞主线程
 */
export function scheduleSaveGachaStore(store: GachaStoreData, delayMs = 400): void {
  pendingStoreToSave = store
  if (!beforeUnloadBound && typeof window !== 'undefined') {
    beforeUnloadBound = true
    window.addEventListener('beforeunload', flushSaveGachaStore)
  }
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer)
  }
  saveTimer = window.setTimeout(() => {
    flushSaveGachaStore()
  }, delayMs)
}

/**
 * 按真实权重加权随机抽卡（支持单抽 / 十连），同时生成带抽数编号的明细记录
 */
export function drawGachaCards(
  cards: ReadonlyArray<DressGachaCard>,
  count: number,
  prevStats: GachaPoolStats,
  rng: () => number = Math.random
): { items: GachaDrawItem[]; nextStats: GachaPoolStats } {
  if (cards.length === 0 || count <= 0) {
    return { items: [], nextStats: prevStats }
  }

  const cumulative: number[] = []
  let total = 0
  for (const card of cards) {
    const w = Number.isFinite(card.weight) && card.weight > 0 ? card.weight : 1
    total += w
    cumulative.push(total)
  }

  const nextCounts: Record<string, number> = { ...prevStats.cardCounts }
  const nextByScarcity: Record<number, number> = {
    10: prevStats.byScarcity[10] ?? 0,
    20: prevStats.byScarcity[20] ?? 0,
    30: prevStats.byScarcity[30] ?? 0,
    40: prevStats.byScarcity[40] ?? 0
  }
  const items: GachaDrawItem[] = []
  const newHistory: GachaHistoryEntry[] = []
  const now = Date.now()
  const batchStamp = now.toString(36)

  for (let i = 0; i < count; i += 1) {
    const roll = rng() * total
    let picked = cards[cards.length - 1]
    for (let j = 0; j < cumulative.length; j += 1) {
      if (roll < cumulative[j]) {
        picked = cards[j]
        break
      }
    }
    const key = gachaCardKey(picked)
    const prev = nextCounts[key] ?? 0
    const isNew = prev === 0
    nextCounts[key] = prev + 1
    nextByScarcity[picked.scarcity] = (nextByScarcity[picked.scarcity] ?? 0) + 1
    const pullNo = prevStats.totalPulls + i + 1
    const drawId = `${batchStamp}-${pullNo}-${Math.trunc(rng() * 1e6)}`

    items.push({
      drawId,
      pullNo,
      card: picked,
      cardKey: key,
      isNew
    })
    newHistory.unshift({
      id: drawId,
      pullNo,
      cardKey: key,
      cardId: picked.cardId,
      cardName: picked.cardName,
      cardImg: picked.cardImg,
      scarcity: picked.scarcity,
      probability: picked.probability,
      isNew,
      at: now
    })
  }

  const mergedHistory = [...newHistory, ...prevStats.history].slice(0, MAX_HISTORY_PER_POOL)
  return {
    items,
    nextStats: {
      totalPulls: prevStats.totalPulls + count,
      byScarcity: nextByScarcity,
      cardCounts: nextCounts,
      history: mergedHistory,
      updatedAt: now
    }
  }
}

export interface GachaRarityTheme {
  label: string
  shortLabel: string
  tierCode: 'N' | 'SR' | 'SSR' | 'UR'
  foilTier: 'gloss' | 'metallic' | 'holo' | 'prismatic'
  glowHex: string
  glowSoftHex: string
  glowRgb: string
  particleColors: string[]
  badgeClass: string
  borderClass: string
  frameGradient: string
  auraShadow: string
  isHolo: boolean
}

export function getGachaRarityTheme(scarcity: number): GachaRarityTheme {
  if (scarcity === 40) {
    return {
      label: '大隐藏',
      shortLabel: '大隐藏',
      tierCode: 'UR',
      foilTier: 'prismatic',
      glowHex: '#f59e0b',
      glowSoftHex: '#fef08a',
      glowRgb: '245, 158, 11',
      particleColors: ['#ffffff', '#fef08a', '#fbbf24', '#f59e0b', '#fb7185'],
      badgeClass: 'bg-gradient-to-r from-amber-500 to-yellow-400 text-neutral-950 font-bold',
      borderClass: 'border-amber-400/90',
      frameGradient:
        'linear-gradient(135deg, #fef08a 0%, #f59e0b 28%, #fde047 52%, #d97706 76%, #fef9c3 100%)',
      auraShadow: '0 0 28px rgba(245, 158, 11, 0.52), 0 0 56px rgba(251, 191, 36, 0.24)',
      isHolo: true
    }
  }
  if (scarcity === 30) {
    return {
      label: '小隐藏',
      shortLabel: '小隐藏',
      tierCode: 'SSR',
      foilTier: 'holo',
      glowHex: '#d946ef',
      glowSoftHex: '#f5d0fe',
      glowRgb: '217, 70, 239',
      particleColors: ['#ffffff', '#f5d0fe', '#e879f9', '#d946ef', '#a855f7'],
      badgeClass: 'bg-gradient-to-r from-fuchsia-500 to-pink-500 text-white font-semibold',
      borderClass: 'border-fuchsia-400/85',
      frameGradient:
        'linear-gradient(135deg, #f5d0fe 0%, #d946ef 30%, #f472b6 55%, #9333ea 80%, #fae8ff 100%)',
      auraShadow: '0 0 24px rgba(217, 70, 239, 0.45), 0 0 46px rgba(232, 121, 249, 0.2)',
      isHolo: true
    }
  }
  if (scarcity === 20) {
    return {
      label: '稀有',
      shortLabel: '稀有',
      tierCode: 'SR',
      foilTier: 'metallic',
      glowHex: '#0ea5e9',
      glowSoftHex: '#bae6fd',
      glowRgb: '14, 165, 233',
      particleColors: ['#ffffff', '#bae6fd', '#38bdf8', '#0ea5e9'],
      badgeClass: 'bg-sky-500 text-white font-semibold',
      borderClass: 'border-sky-400/75',
      frameGradient:
        'linear-gradient(135deg, #e0f2fe 0%, #38bdf8 32%, #7dd3fc 56%, #0284c7 82%, #bae6fd 100%)',
      auraShadow: '0 0 18px rgba(14, 165, 233, 0.32)',
      isHolo: false
    }
  }
  return {
    label: '普通',
    shortLabel: '普通',
    tierCode: 'N',
    foilTier: 'gloss',
    glowHex: '#94a3b8',
    glowSoftHex: '#f1f5f9',
    glowRgb: '148, 163, 184',
    particleColors: ['#ffffff', '#f1f5f9', '#cbd5e1', '#94a3b8'],
    badgeClass: 'bg-neutral-700/85 text-white font-medium',
    borderClass: 'border-border/80',
    frameGradient:
      'linear-gradient(145deg, rgba(255,255,255,0.65) 0%, rgba(203,213,225,0.55) 45%, rgba(148,163,184,0.65) 100%)',
    auraShadow: 'none',
    isHolo: false
  }
}

export function formatProbability(prob: number): string {
  const pct = prob * 100
  if (pct >= 10) return `${pct.toFixed(1)}%`
  if (pct >= 1) return `${pct.toFixed(2)}%`
  return `${pct.toFixed(3)}%`
}
