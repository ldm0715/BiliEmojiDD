import { contextBridge, ipcRenderer } from 'electron'
import { IPC_CHANNELS, type ElectronAPI } from '@shared/ipc'
import type {
  CookieStateEvent,
  DownloadProgressEvent,
  IpcResult,
  SerializedAppError,
  UpdateDownloadProgressEvent
} from '@shared/types'

class RendererIpcError extends Error {
  readonly code: SerializedAppError['code']
  readonly statusCode?: number
  readonly apiCode?: number
  readonly url?: string

  constructor(err: SerializedAppError) {
    super(err.message)
    this.name = 'RendererIpcError'
    this.code = err.code
    this.statusCode = err.statusCode
    this.apiCode = err.apiCode
    this.url = err.url
  }
}

async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  const res = (await ipcRenderer.invoke(channel, ...args)) as IpcResult<T>
  if (!res.ok) {
    throw new RendererIpcError(res.error)
  }
  return res.data
}

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: T): void => {
    listener(payload)
  }
  ipcRenderer.on(channel, handler)
  return () => {
    ipcRenderer.removeListener(channel, handler)
  }
}

const api: ElectronAPI = {
  // 应用与窗口
  getAppInfo: () => invoke(IPC_CHANNELS.APP_INFO),
  checkUpdate: () => invoke(IPC_CHANNELS.APP_CHECK_UPDATE),
  downloadUpdate: (downloadUrl, version, assetName) =>
    invoke(IPC_CHANNELS.APP_DOWNLOAD_UPDATE, downloadUrl, version, assetName),
  cancelUpdateDownload: () => invoke(IPC_CHANNELS.APP_CANCEL_UPDATE_DOWNLOAD),
  installUpdate: (filePath) => invoke(IPC_CHANNELS.APP_INSTALL_UPDATE, filePath),
  onUpdateDownloadProgress: (listener) =>
    subscribe<UpdateDownloadProgressEvent>(IPC_CHANNELS.APP_UPDATE_DOWNLOAD_PROGRESS, listener),
  windowMinimize: () => invoke(IPC_CHANNELS.WINDOW_MINIMIZE),
  windowToggleMaximize: () => invoke(IPC_CHANNELS.WINDOW_TOGGLE_MAXIMIZE),
  windowClose: () => invoke(IPC_CHANNELS.WINDOW_CLOSE),
  windowForceClose: () => invoke(IPC_CHANNELS.WINDOW_FORCE_CLOSE),
  windowCancelClose: () => invoke(IPC_CHANNELS.WINDOW_CLOSE_CANCELLED),
  onWindowCloseRequested: (listener) =>
    subscribe<undefined>(IPC_CHANNELS.WINDOW_CLOSE_REQUESTED, () => listener()),
  windowIsMaximized: () => invoke(IPC_CHANNELS.WINDOW_IS_MAXIMIZED),
  onWindowMaximizedChange: (listener) =>
    subscribe<boolean>(IPC_CHANNELS.WINDOW_MAXIMIZED_CHANGED, listener),
  openExternal: (url) => invoke(IPC_CHANNELS.SHELL_OPEN_EXTERNAL, url),
  openPath: (targetPath) => invoke(IPC_CHANNELS.SHELL_OPEN_PATH, targetPath),
  selectDirectory: (defaultPath) => invoke(IPC_CHANNELS.DIALOG_SELECT_DIR, defaultPath),

  // 配置与代理
  getConfig: () => invoke(IPC_CHANNELS.CONFIG_GET),
  updateConfig: (patch) => invoke(IPC_CHANNELS.CONFIG_UPDATE, patch),
  applyCookie: (cookie) => invoke(IPC_CHANNELS.CONFIG_APPLY_COOKIE, cookie),
  logout: () => invoke(IPC_CHANNELS.CONFIG_LOGOUT),
  probeProxy: (proxyUrl) => invoke(IPC_CHANNELS.CONFIG_PROBE_PROXY, proxyUrl),

  // Cookie 状态机
  getCookieState: () => invoke(IPC_CHANNELS.COOKIE_STATE),
  ensureCookieChecked: () => invoke(IPC_CHANNELS.COOKIE_ENSURE_CHECKED),
  verifyCookie: () => invoke(IPC_CHANNELS.COOKIE_VERIFY),
  onCookieStateChange: (listener) =>
    subscribe<CookieStateEvent>(IPC_CHANNELS.COOKIE_STATE_CHANGED, listener),

  // 扫码登录
  generateQrCode: () => invoke(IPC_CHANNELS.LOGIN_QR_GENERATE),
  pollQrCode: (key) => invoke(IPC_CHANNELS.LOGIN_QR_POLL, key),
  fetchAccount: (cookie) => invoke(IPC_CHANNELS.LOGIN_FETCH_ACCOUNT, cookie),

  // B 站数据查询
  getAllEmojiPackages: (forceRefresh) => invoke(IPC_CHANNELS.EMOJI_ALL_PACKAGES, forceRefresh),
  getCertainEmoji: (packageId, forceRefresh) =>
    invoke(IPC_CHANNELS.EMOJI_CERTAIN, packageId, forceRefresh),
  getLiveEmotes: (roomId) => invoke(IPC_CHANNELS.EMOJI_LIVE, roomId),
  getFollowedLiveAnchors: (forceRefresh) =>
    invoke(IPC_CHANNELS.EMOJI_LIVE_FOLLOWING, forceRefresh),
  resolveLiveInput: (input) => invoke(IPC_CHANNELS.EMOJI_LIVE_RESOLVE, input),
  searchDress: (keyword, limit, forceRefresh) =>
    invoke(IPC_CHANNELS.DRESS_SEARCH, keyword, limit, forceRefresh),
  getDressFeed: (site, forceRefresh) => invoke(IPC_CHANNELS.DRESS_FEED, site, forceRefresh),
  getDressHotRank: (type, page, forceRefresh) =>
    invoke(IPC_CHANNELS.DRESS_HOT, type, page, forceRefresh),
  getMyDressCollections: (forceRefresh) => invoke(IPC_CHANNELS.DRESS_MINE, forceRefresh),
  getDressDetail: (actId, lotteryId, forceRefresh) =>
    invoke(IPC_CHANNELS.DRESS_DETAIL, actId, lotteryId, forceRefresh),
  getDressGachaPool: (actId, lotteryId, forceRefresh) =>
    invoke(IPC_CHANNELS.DRESS_GACHA_POOL, actId, lotteryId, forceRefresh),

  // 下载
  downloadMixedBatch: (req) => invoke(IPC_CHANNELS.DOWNLOAD_MIXED_BATCH, req),
  checkDownloaded: (items, destDir) => invoke(IPC_CHANNELS.DOWNLOAD_CHECK_EXISTS, items, destDir),
  openDownloadedDir: (item, destDir) =>
    invoke(IPC_CHANNELS.DOWNLOAD_OPEN_ITEM_DIR, item, destDir),
  onDownloadProgress: (listener) =>
    subscribe<DownloadProgressEvent>(IPC_CHANNELS.DOWNLOAD_PROGRESS, listener),

  // 缓存、搜索历史与剪贴板
  getCacheStats: () => invoke(IPC_CHANNELS.CACHE_STATS),
  clearCache: () => invoke(IPC_CHANNELS.CACHE_CLEAR),
  listSearchHistory: (ns) => invoke(IPC_CHANNELS.HISTORY_LIST, ns),
  addSearchHistory: (ns, query) => invoke(IPC_CHANNELS.HISTORY_ADD, ns, query),
  removeSearchHistory: (ns, query) => invoke(IPC_CHANNELS.HISTORY_REMOVE, ns, query),
  clearSearchHistory: (ns) => invoke(IPC_CHANNELS.HISTORY_CLEAR, ns),
  listPinnedSearches: (ns) => invoke(IPC_CHANNELS.PINNED_LIST, ns),
  pinSearch: (ns, item) => invoke(IPC_CHANNELS.PINNED_ADD, ns, item),
  unpinSearch: (ns, query) => invoke(IPC_CHANNELS.PINNED_REMOVE, ns, query),
  copyImageToClipboard: (url, fallbackStaticUrl) =>
    invoke(IPC_CHANNELS.CLIPBOARD_COPY_IMAGE, url, fallbackStaticUrl),

  // 日志与诊断
  getLogInfo: () => invoke(IPC_CHANNELS.LOG_INFO),
  openLogDir: () => invoke(IPC_CHANNELS.LOG_OPEN_DIR),
  buildDiagnosticReport: () => invoke(IPC_CHANNELS.LOG_BUILD_DIAGNOSTIC),
  reportRendererError: (report) => invoke(IPC_CHANNELS.LOG_REPORT_RENDERER_ERROR, report)
}

contextBridge.exposeInMainWorld('api', api)
