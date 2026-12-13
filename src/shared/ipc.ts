import type {
  AppConfigPatch,
  AppInfo,
  BiliAccount,
  CacheStats,
  ConfigSnapshot,
  CookieState,
  CookieStateEvent,
  CopyImageResult,
  DownloadBatchReport,
  DownloadedCheckItem,
  DownloadProgressEvent,
  DressCollection,
  DressCollectionSummary,
  DressFeedPage,
  DressGachaPool,
  DressHotPage,
  DressHotRankType,
  EmotePackage,
  FollowedLiveAnchor,
  LiveEmotePack,
  LogInfo,
  MixedBatchRequest,
  PinnedSearchInput,
  PinnedSearchItem,
  PinnedSearchNamespace,
  QrCodeInfo,
  QrPollResult,
  RendererErrorReport,
  ResolvedLiveTarget,
  SearchHistoryNamespace,
  UpdateCheckResult,
  UpdateDownloadProgressEvent,
  UpdateDownloadResult
} from './types'

export const IPC_CHANNELS = {
  // 应用与窗口
  APP_INFO: 'app:info',
  APP_CHECK_UPDATE: 'app:check-update',
  APP_DOWNLOAD_UPDATE: 'app:download-update',
  APP_CANCEL_UPDATE_DOWNLOAD: 'app:cancel-update-download',
  APP_INSTALL_UPDATE: 'app:install-update',
  APP_UPDATE_DOWNLOAD_PROGRESS: 'app:update-download-progress',
  WINDOW_MINIMIZE: 'window:minimize',
  WINDOW_TOGGLE_MAXIMIZE: 'window:toggle-maximize',
  WINDOW_CLOSE: 'window:close',
  WINDOW_CLOSE_REQUESTED: 'window:close-requested',
  WINDOW_FORCE_CLOSE: 'window:force-close',
  WINDOW_CLOSE_CANCELLED: 'window:close-cancelled',
  WINDOW_IS_MAXIMIZED: 'window:is-maximized',
  WINDOW_MAXIMIZED_CHANGED: 'window:maximized-changed',
  SHELL_OPEN_EXTERNAL: 'shell:open-external',
  SHELL_OPEN_PATH: 'shell:open-path',
  DIALOG_SELECT_DIR: 'dialog:select-dir',

  // 配置与代理
  CONFIG_GET: 'config:get',
  CONFIG_UPDATE: 'config:update',
  CONFIG_APPLY_COOKIE: 'config:apply-cookie',
  CONFIG_LOGOUT: 'config:logout',
  CONFIG_PROBE_PROXY: 'config:probe-proxy',

  // Cookie 状态机
  COOKIE_STATE: 'cookie:state',
  COOKIE_ENSURE_CHECKED: 'cookie:ensure-checked',
  COOKIE_VERIFY: 'cookie:verify',
  COOKIE_STATE_CHANGED: 'cookie:state-changed',

  // 扫码登录
  LOGIN_QR_GENERATE: 'login:qr-generate',
  LOGIN_QR_POLL: 'login:qr-poll',
  LOGIN_FETCH_ACCOUNT: 'login:fetch-account',

  // B 站数据查询
  EMOJI_ALL_PACKAGES: 'emoji:all-packages',
  EMOJI_CERTAIN: 'emoji:certain',
  EMOJI_LIVE: 'emoji:live',
  EMOJI_LIVE_FOLLOWING: 'emoji:live-following',
  EMOJI_LIVE_RESOLVE: 'emoji:live-resolve',
  DRESS_SEARCH: 'dress:search',
  DRESS_FEED: 'dress:feed',
  DRESS_HOT: 'dress:hot',
  DRESS_MINE: 'dress:mine',
  DRESS_DETAIL: 'dress:detail',
  DRESS_GACHA_POOL: 'dress:gacha-pool',

  // 下载与本地目录检测
  DOWNLOAD_MIXED_BATCH: 'download:mixed-batch',
  DOWNLOAD_CHECK_EXISTS: 'download:check-exists',
  DOWNLOAD_OPEN_ITEM_DIR: 'download:open-item-dir',
  DOWNLOAD_PROGRESS: 'download:progress',

  // 缓存、搜索历史与剪贴板
  CACHE_STATS: 'cache:stats',
  CACHE_CLEAR: 'cache:clear',
  HISTORY_LIST: 'history:list',
  HISTORY_ADD: 'history:add',
  HISTORY_REMOVE: 'history:remove',
  HISTORY_CLEAR: 'history:clear',
  PINNED_LIST: 'pinned:list',
  PINNED_ADD: 'pinned:add',
  PINNED_REMOVE: 'pinned:remove',
  CLIPBOARD_COPY_IMAGE: 'clipboard:copy-image',

  // 日志与诊断
  LOG_INFO: 'log:info',
  LOG_OPEN_DIR: 'log:open-dir',
  LOG_BUILD_DIAGNOSTIC: 'log:build-diagnostic',
  LOG_REPORT_RENDERER_ERROR: 'log:report-renderer-error'
} as const

export interface ElectronAPI {
  // 应用与窗口
  getAppInfo: () => Promise<AppInfo>
  checkUpdate: () => Promise<UpdateCheckResult>
  downloadUpdate: (downloadUrl: string, version: string, assetName?: string | null) => Promise<UpdateDownloadResult>
  cancelUpdateDownload: () => Promise<void>
  installUpdate: (filePath: string) => Promise<void>
  onUpdateDownloadProgress: (listener: (event: UpdateDownloadProgressEvent) => void) => () => void
  windowMinimize: () => Promise<void>
  windowToggleMaximize: () => Promise<boolean>
  windowClose: () => Promise<void>
  windowForceClose: () => Promise<void>
  windowCancelClose: () => Promise<void>
  onWindowCloseRequested: (listener: () => void) => () => void
  windowIsMaximized: () => Promise<boolean>
  onWindowMaximizedChange: (listener: (maximized: boolean) => void) => () => void
  openExternal: (url: string) => Promise<void>
  openPath: (targetPath: string) => Promise<void>
  selectDirectory: (defaultPath?: string) => Promise<string | null>

  // 配置与代理
  getConfig: () => Promise<ConfigSnapshot>
  updateConfig: (patch: AppConfigPatch) => Promise<ConfigSnapshot>
  applyCookie: (cookie: string) => Promise<ConfigSnapshot>
  logout: () => Promise<ConfigSnapshot>
  probeProxy: (
    proxyUrl?: string
  ) => Promise<{ ok: true; elapsedMs: number; redactedProxy: string }>

  // Cookie 状态机
  getCookieState: () => Promise<CookieState>
  ensureCookieChecked: () => Promise<CookieState>
  verifyCookie: () => Promise<{ valid: boolean; packageCount: number }>
  onCookieStateChange: (listener: (event: CookieStateEvent) => void) => () => void

  // 扫码登录
  generateQrCode: () => Promise<QrCodeInfo>
  pollQrCode: (key: string) => Promise<QrPollResult>
  fetchAccount: (cookie?: string) => Promise<BiliAccount | null>

  // B 站数据查询
  getAllEmojiPackages: (forceRefresh?: boolean) => Promise<{
    packages: EmotePackage[]
    fromCache: boolean
  }>
  getCertainEmoji: (packageId: number, forceRefresh?: boolean) => Promise<EmotePackage>
  getLiveEmotes: (roomId: string) => Promise<LiveEmotePack>
  getFollowedLiveAnchors: (forceRefresh?: boolean) => Promise<{
    anchors: FollowedLiveAnchor[]
    fromCache: boolean
  }>
  resolveLiveInput: (input: string) => Promise<ResolvedLiveTarget>
  searchDress: (
    keyword: string,
    limit?: number,
    forceRefresh?: boolean
  ) => Promise<DressCollectionSummary[]>
  getDressFeed: (site?: number, forceRefresh?: boolean) => Promise<DressFeedPage>
  getDressHotRank: (
    type?: DressHotRankType,
    page?: number,
    forceRefresh?: boolean
  ) => Promise<DressHotPage>
  getMyDressCollections: (forceRefresh?: boolean) => Promise<{
    items: DressCollectionSummary[]
    fromCache: boolean
  }>
  getDressDetail: (
    actId: string,
    lotteryId: string,
    forceRefresh?: boolean
  ) => Promise<DressCollection>
  getDressGachaPool: (
    actId: string,
    lotteryId: string,
    forceRefresh?: boolean
  ) => Promise<DressGachaPool>

  // 下载
  downloadMixedBatch: (req: MixedBatchRequest) => Promise<DownloadBatchReport>
  checkDownloaded: (items: DownloadedCheckItem[], destDir?: string) => Promise<boolean[]>
  openDownloadedDir: (item: DownloadedCheckItem, destDir?: string) => Promise<void>
  onDownloadProgress: (listener: (event: DownloadProgressEvent) => void) => () => void

  // 缓存、搜索历史与剪贴板
  getCacheStats: () => Promise<CacheStats>
  clearCache: () => Promise<CacheStats>
  listSearchHistory: (ns: SearchHistoryNamespace) => Promise<string[]>
  addSearchHistory: (ns: SearchHistoryNamespace, query: string) => Promise<string[]>
  removeSearchHistory: (ns: SearchHistoryNamespace, query: string) => Promise<string[]>
  clearSearchHistory: (ns: SearchHistoryNamespace) => Promise<string[]>
  listPinnedSearches: (ns: PinnedSearchNamespace) => Promise<PinnedSearchItem[]>
  pinSearch: (ns: PinnedSearchNamespace, item: PinnedSearchInput) => Promise<PinnedSearchItem[]>
  unpinSearch: (ns: PinnedSearchNamespace, query: string) => Promise<PinnedSearchItem[]>
  copyImageToClipboard: (url: string, fallbackStaticUrl?: string) => Promise<CopyImageResult>

  // 日志与诊断
  getLogInfo: () => Promise<LogInfo>
  openLogDir: () => Promise<void>
  buildDiagnosticReport: () => Promise<string>
  reportRendererError: (report: RendererErrorReport) => Promise<void>
}
