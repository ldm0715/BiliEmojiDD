export type AppPage = 'home' | 'emoji' | 'dress' | 'download' | 'setting'

export type ThemeMode = 'system' | 'light' | 'dark'

export interface AppInfo {
  name: string
  version: string
  platform: NodeJS.Platform
  electronVersion: string
  chromeVersion: string
  nodeVersion: string
}

// ---- B 站业务领域模型 ----

export type BiliBusiness = 'reply' | 'dynamic'

export type BiliErrorCode =
  | 'AUTH_REQUIRED'
  | 'EMOJI_NOT_FOUND'
  | 'DRESS_NOT_FOUND'
  | 'NOT_FOUND'
  | 'API_ERROR'
  | 'NETWORK_ERROR'
  | 'DOWNLOAD_ERROR'
  | 'VALIDATION_ERROR'
  | 'LOGIN_ERROR'
  | 'LIVE_ERROR'

export interface Emote {
  id: number
  text: string
  url: string | null
  gifUrl: string | null
  meta: Record<string, unknown> | null
}

export interface EmotePackageMeta {
  labelText: string | null
  size: number | null
}

export interface EmotePackage {
  id: number
  text: string
  url: string | null
  meta: EmotePackageMeta | null
  emote: Emote[]
  /** 包元数据标记了 labelText 或包含至少一个 gifUrl */
  hasGif: boolean
}

export interface DressCollectionSummary {
  /** 用于队列去重的稳定主键（按 dlc:act:lot / item:id / id:id / name:name 分层） */
  key: string
  id: number | null
  itemId: string | null
  partId: number | null
  name: string
  imageCover: string | null
  dlcActId: string | null
  dlcLotteryId: string | null
  /** 永久售价（元），无价格时为 null */
  salePriceYuan: number | null
  /** 原始 properties.type（dlc_act / ip 等） */
  itemType: string | null
  isCollection: boolean
  categoryName: '收藏集' | '装扮'
}

export interface DressItem {
  cardId: number | null
  cardName: string
  cardImgDownload: string | null
  videoList: string[]
}

export interface DressCollection {
  id: number | null
  name: string
  itemList: DressItem[]
}

export interface LiveEmote {
  text: string
  url: string
  unique: string
  isGif: boolean
}

export interface LiveEmotePack {
  roomId: string
  roomName: string
  anchorFace: string
  emotes: LiveEmote[]
}

// ---- 扫码登录与账号 ----

export type QrLoginState = 'waiting' | 'scanned' | 'confirmed' | 'expired'

export interface QrCodeInfo {
  /** 二维码原始内容 URL */
  url: string
  key: string
  ttlSeconds: number
}

export interface QrPollResult {
  state: QrLoginState
  cookie: string
}

export interface BiliAccount {
  mid: number
  name: string
  face: string
}

// ---- 下载任务与结果 ----

export type DownloadStatus = 'success' | 'skipped' | 'failed'

export type DressDownloadMode = 'image' | 'video' | 'both'

export interface DownloadItemResult {
  url: string
  target: string
  status: DownloadStatus
  sizeBytes?: number
  attempts: number
  errorMessage?: string
}

export interface DownloadProgressEvent {
  done: number
  total: number
  result: DownloadItemResult | null
  phase?: string
}

export interface ItemOutcome {
  total: number
  failed: number
  allOk: boolean
}

export interface DownloadBatchReport {
  results: DownloadItemResult[]
  elapsedMs: number
  ok: number
  skipped: number
  failed: number
  outcomes: Record<string, ItemOutcome>
}
