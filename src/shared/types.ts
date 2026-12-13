export type AppPage = 'home' | 'emoji' | 'dress' | 'gacha' | 'download' | 'setting'

export type ThemeMode = 'system' | 'light' | 'dark'

export type ProxyMode = 'off' | 'system' | 'custom'

export interface AppInfo {
  name: string
  version: string
  platform: NodeJS.Platform
  electronVersion: string
  chromeVersion: string
  nodeVersion: string
}

export interface UpdateReleaseEntry {
  version: string
  name: string
  releaseUrl: string
  downloadUrl: string
  /** 可直接下载安装包的文件名（为空表示仅找到发布页链接，无直接安装包） */
  assetName: string | null
  /** 安装包字节数（若 GitHub API 返回） */
  assetSize: number | null
  notes: string
  publishedAt: string | null
}

export interface UpdateCheckResult {
  hasUpdate: boolean
  currentVersion: string
  latestVersion: string
  releaseUrl: string
  downloadUrl: string
  assetName: string | null
  assetSize: number | null
  releaseNotes: string
  publishedAt: string | null
  /** 按版本号降序排列的全部未更新版本记录（高于当前版本的所有正式 Release） */
  releases: UpdateReleaseEntry[]
}

export type UpdateDownloadState = 'idle' | 'downloading' | 'ready' | 'error' | 'cancelled'

export interface UpdateDownloadProgressEvent {
  state: UpdateDownloadState
  version: string
  fileName: string
  receivedBytes: number
  totalBytes: number
  speedBytesPerSec: number
  filePath?: string
  errorMessage?: string
}

export interface UpdateDownloadResult {
  filePath: string
  fileName: string
  totalBytes: number
  reusedCache: boolean
}

// ---- 应用配置、缓存、历史与状态 ----

export type CookieState = 'no_cookie' | 'checking' | 'valid' | 'invalid' | 'unknown'

export type PersistedCookieCheckState = 'valid' | 'invalid' | ''

export type SearchHistoryNamespace = 'dress' | 'emoji_id' | 'emoji_filter' | 'live_room'

export type PinnedSearchNamespace = 'emoji_id' | 'live_room'

export interface PinnedSearchItem {
  query: string
  label: string
  coverUrl?: string
  pinnedAt: number
}

export interface PinnedSearchInput {
  query: string
  label: string
  coverUrl?: string
}

export interface AppConfig {
  theme: ThemeMode
  downloadDir: string
  maxWorkers: number
  cacheLimitMb: number
  proxyMode: ProxyMode
  proxyUrl: string
  cookie: string
  account: BiliAccount | null
  cookieCheckedAt: number
  cookieCheckedHash: string
  cookieCheckedState: PersistedCookieCheckState
  autoCheckUpdate: boolean
  /** 跳过自动更新弹窗提醒的版本号（空串表示不跳过；手动检查更新仍可见） */
  ignoredUpdateVersion: string
  /** 关闭窗口时是否弹出确认框；false 表示直接退出 */
  confirmOnClose: boolean
}

export type AppConfigPatch = Partial<
  Pick<
    AppConfig,
    | 'theme'
    | 'downloadDir'
    | 'maxWorkers'
    | 'cacheLimitMb'
    | 'proxyMode'
    | 'proxyUrl'
    | 'autoCheckUpdate'
    | 'ignoredUpdateVersion'
    | 'confirmOnClose'
  >
>

export interface ConfigSnapshot {
  config: AppConfig
  /** 当前实际生效的代理地址（已打码，直连时为空串） */
  effectiveProxyRedacted: string
  cookieState: CookieState
}

export interface CacheStats {
  apiBytes: number
  mediaBytes: number
  totalBytes: number
  fileCount: number
  limitMb: number
}

export interface CookieStateEvent {
  state: CookieState
  account: BiliAccount | null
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
  | 'INTERNAL_ERROR'

export interface SerializedAppError {
  code: BiliErrorCode
  message: string
  statusCode?: number
  apiCode?: number
  url?: string
}

export type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: SerializedAppError }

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
  /** 已购收藏集持有进度（仅「我的收藏集」接口返回） */
  ownedCount?: number | null
  totalCount?: number | null
  /** 该活动下用户持有的卡片总数（含重复卡） */
  cardNum?: number | null
  /** 热榜原始排名（1 - 100，仅热榜接口返回） */
  rank?: number | null
  /** 热榜销量文案（如「已售5万+份」） */
  saleCountDesc?: string | null
}

export type DressHotRankType = 'daily' | 'weekly' | 'monthly'

export interface DressHotPage {
  items: DressCollectionSummary[]
  hasMore: boolean
  nextPage: number
}

export interface DressGachaCard {
  cardId: number | null
  cardName: string
  cardImg: string
  videoUrl: string | null
  /** 卡片稀有度：10 普通 / 20 稀有 / 30 小隐藏 / 40 大隐藏 */
  scarcity: number
  /** 万分比权重（来自官方 asset_bag.holding_rate 或稀有度回退权重） */
  weight: number
  /** 归一化后的精确单抽概率（0 ~ 1） */
  probability: number
}

export interface DressGachaPool {
  actId: string
  lotteryId: string
  name: string
  cards: DressGachaCard[]
  ratesSource: 'official' | 'fallback'
}

export interface DressItem {
  cardId: number | null
  cardName: string
  cardImgDownload: string | null
  videoList: string[]
  /** 当前登录账号持有该卡片的数量；未登录或接口未返回时为 null */
  ownCount?: number | null
  /** 卡片稀有度：10 普通 / 20 稀有 / 30 小隐藏 / 40 大隐藏 */
  cardScarcity?: number | null
}

export interface DressCollection {
  id: number | null
  name: string
  itemList: DressItem[]
}

export interface DressFeedPage {
  items: DressCollectionSummary[]
  isMore: boolean
  nextSite: number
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

export interface FollowedLiveAnchor {
  roomId: string
  uid: number
  uname: string
  face: string
  title: string
  /** 0 未开播 / 1 直播中 / 2 轮播 */
  liveStatus: number
}

export interface ResolvedLiveTarget {
  roomId: string
  source: 'room_id' | 'room_url' | 'uid' | 'space_url'
  uid?: number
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

export interface MixedBatchRequest {
  packageIds?: number[]
  /** 按包 ID 覆盖是否下载 GIF；未指定的包回退到 gif 字段，再回退到包自身 hasGif */
  packageGifMap?: Record<number, boolean>
  collections?: DressCollectionSummary[]
  livePacks?: LiveEmotePack[]
  destDir?: string
  gif?: boolean
  dressMode?: DressDownloadMode
  overwrite?: boolean
  maxWorkers?: number
}

export interface DownloadedCheckItem {
  kind: 'pkg' | 'coll' | 'live'
  id?: number
  text?: string
  name?: string
  altName?: string
  roomId?: string
  roomName?: string
}

export interface CopyImageResult {
  copied: boolean
  animated: boolean
  filePath?: string
}

// ---- 全局日志与诊断 ----

export type LogLevel = 'info' | 'warn' | 'error'

export interface RendererErrorReport {
  source: 'window.error' | 'unhandledrejection' | 'react.boundary'
  message: string
  stack?: string
  componentStack?: string
}

export interface LogInfo {
  dir: string
  fileCount: number
  totalBytes: number
  latestFile: string | null
  errorCount: number
  warnCount: number
}
