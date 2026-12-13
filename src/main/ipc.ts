import { app, BrowserWindow, dialog, ipcMain, session, shell } from 'electron'
import { spawn } from 'child_process'
import { existsSync } from 'fs'
import { join, resolve } from 'path'
import { IPC_CHANNELS } from '@shared/ipc'
import type {
  AppConfigPatch,
  AppInfo,
  ConfigSnapshot,
  DownloadedCheckItem,
  IpcResult,
  LogInfo,
  DressHotRankType,
  MixedBatchRequest,
  PinnedSearchInput,
  PinnedSearchNamespace,
  RendererErrorReport,
  SearchHistoryNamespace,
  SerializedAppError
} from '@shared/types'
import {
  AuthRequiredError,
  BiliError,
  collectionDownloadDir,
  downloadedExists,
  downloadedExistsAsync,
  downloadMixedBatch,
  fetchAccount,
  fetchAllPackages,
  fetchCertainEmoji,
  fetchCertainLottery,
  fetchDressFeed,
  fetchDressGachaPool,
  fetchDressHotRank,
  fetchFollowedLiveAnchors,
  fetchLiveEmotes,
  fetchMyDressCollections,
  generateQrCode,
  liveDownloadDir,
  packageDownloadDir,
  pollQrCode,
  probeProxy,
  redactProxy,
  resolveLiveInput,
  searchDress,
  validateProxy
} from './services/bili'
import type { AppCacheManager } from './services/appCache'
import { copyImageUrlToClipboard } from './services/clipboard'
import type { ConfigStore } from './services/config'
import type { CookieStatusManager } from './services/cookieStatus'
import type { AppLogger } from './services/logger'
import { clearHotMediaMemoryCache } from './services/mediaCacheProtocol'
import {
  resolveRuntimeProxy,
  resolveRuntimeProxyRedacted,
  syncSessionProxy
} from './services/proxyRuntime'
import type { PinnedSearchStore } from './services/pinnedSearch'
import type { SearchHistoryStore } from './services/searchHistory'
import { checkGithubUpdate, downloadUpdateAsset } from './services/updater'

export interface MainServiceContainer {
  config: ConfigStore
  cache: AppCacheManager
  cookieStatus: CookieStatusManager
  history: SearchHistoryStore
  pinned: PinnedSearchStore
  logger: AppLogger
}

export interface WindowControlHooks {
  forceClose: () => void
  cancelClose: () => void
}

function serializeError(err: unknown): SerializedAppError {
  if (err instanceof BiliError) {
    return {
      code: err.code,
      message: err.message,
      statusCode: err.statusCode,
      apiCode: err.apiCode,
      url: err.url || undefined
    }
  }
  if (err instanceof Error) {
    return {
      code: 'INTERNAL_ERROR',
      message: err.message
    }
  }
  return {
    code: 'INTERNAL_ERROR',
    message: String(err)
  }
}

function createHandleSafe(logger: AppLogger) {
  return function handleSafe<TArgs extends unknown[], TResult>(
    channel: string,
    handler: (...args: TArgs) => Promise<TResult> | TResult
  ): void {
    ipcMain.handle(channel, async (_event, ...args: unknown[]): Promise<IpcResult<TResult>> => {
      try {
        const data = await handler(...(args as TArgs))
        return { ok: true, data }
      } catch (err) {
        const serialized = serializeError(err)
        if (serialized.code === 'VALIDATION_ERROR') {
          logger.warn('main:ipc', serialized.message, {
            channel,
            code: serialized.code
          })
        } else {
          logger.error('main:ipc', 'IPC 调用失败', err, {
            channel,
            code: serialized.code
          })
        }
        return { ok: false, error: serialized }
      }
    })
  }
}

async function buildConfigSnapshot(services: MainServiceContainer): Promise<ConfigSnapshot> {
  return {
    config: services.config.get(),
    effectiveProxyRedacted: await resolveRuntimeProxyRedacted(services.config),
    cookieState: services.cookieStatus.currentState()
  }
}

function resolveDownloadedItemDir(base: string, item: DownloadedCheckItem): string | null {
  if (item.kind === 'pkg' && item.id !== undefined && item.text !== undefined) {
    const dir = packageDownloadDir(base, { id: item.id, text: item.text })
    return downloadedExists(dir) ? dir : null
  }
  if (item.kind === 'coll') {
    if (item.name) {
      const mainDir = collectionDownloadDir(base, item.name)
      if (downloadedExists(mainDir)) return mainDir
    }
    if (item.altName) {
      const altDir = collectionDownloadDir(base, item.altName)
      if (downloadedExists(altDir)) return altDir
    }
    return null
  }
  if (item.kind === 'live' && item.roomId) {
    const dir = liveDownloadDir(base, { roomId: item.roomId, roomName: item.roomName ?? '' })
    return downloadedExists(dir) ? dir : null
  }
  return null
}

async function resolveDownloadedItemDirAsync(
  base: string,
  item: DownloadedCheckItem
): Promise<string | null> {
  if (item.kind === 'pkg' && item.id !== undefined && item.text !== undefined) {
    const dir = packageDownloadDir(base, { id: item.id, text: item.text })
    return (await downloadedExistsAsync(dir)) ? dir : null
  }
  if (item.kind === 'coll') {
    if (item.name) {
      const mainDir = collectionDownloadDir(base, item.name)
      if (await downloadedExistsAsync(mainDir)) return mainDir
    }
    if (item.altName) {
      const altDir = collectionDownloadDir(base, item.altName)
      if (await downloadedExistsAsync(altDir)) return altDir
    }
    return null
  }
  if (item.kind === 'live' && item.roomId) {
    const dir = liveDownloadDir(base, { roomId: item.roomId, roomName: item.roomName ?? '' })
    return (await downloadedExistsAsync(dir)) ? dir : null
  }
  return null
}

/**
 * 注册应用全部 IPC 通道（基础窗口控制 + 配置/登录/查询/下载/缓存/剪贴板）
 */
export function registerAppIpc(
  getMainWindow: () => BrowserWindow | null,
  services: MainServiceContainer,
  windowControls?: WindowControlHooks
): void {
  const { config, cache, cookieStatus, history, logger } = services
  const handleSafe = createHandleSafe(logger)

  // Cookie 状态变化时推送到主窗口渲染进程
  cookieStatus.onChange((event) => {
    const win = getMainWindow()
    if (win && !win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.COOKIE_STATE_CHANGED, event)
    }
  })

  // ---- 应用与窗口 ----

  handleSafe(IPC_CHANNELS.APP_INFO, (): AppInfo => {
    return {
      name: app.getName(),
      version: app.getVersion(),
      platform: process.platform,
      electronVersion: process.versions.electron,
      chromeVersion: process.versions.chrome,
      nodeVersion: process.versions.node
    }
  })

  handleSafe(IPC_CHANNELS.APP_CHECK_UPDATE, async () => {
    const proxy = (await resolveRuntimeProxy(config)) || undefined
    return checkGithubUpdate(app.getVersion(), { proxy })
  })

  const updateDownloadDir = join(config.baseDir, 'updates')
  let activeUpdateAbort: AbortController | null = null

  handleSafe(
    IPC_CHANNELS.APP_DOWNLOAD_UPDATE,
    async (downloadUrl: string, version: string, assetName?: string | null) => {
      if (activeUpdateAbort) {
        activeUpdateAbort.abort()
        activeUpdateAbort = null
      }
      const controller = new AbortController()
      activeUpdateAbort = controller
      const proxy = (await resolveRuntimeProxy(config)) || undefined

      try {
        return await downloadUpdateAsset({
          downloadUrl,
          version,
          assetName,
          destDir: updateDownloadDir,
          currentVersion: app.getVersion(),
          proxy,
          signal: controller.signal,
          onProgress: (event) => {
            const win = getMainWindow()
            if (win && !win.isDestroyed()) {
              win.webContents.send(IPC_CHANNELS.APP_UPDATE_DOWNLOAD_PROGRESS, event)
            }
          }
        })
      } finally {
        if (activeUpdateAbort === controller) {
          activeUpdateAbort = null
        }
      }
    }
  )

  handleSafe(IPC_CHANNELS.APP_CANCEL_UPDATE_DOWNLOAD, () => {
    if (activeUpdateAbort) {
      activeUpdateAbort.abort()
      activeUpdateAbort = null
    }
  })

  handleSafe(IPC_CHANNELS.APP_INSTALL_UPDATE, async (filePath: string) => {
    const trimmed = (filePath ?? '').trim()
    if (!trimmed) {
      throw new Error('安装包路径为空')
    }
    const resolvedTarget = resolve(trimmed)
    const resolvedBase = resolve(updateDownloadDir)
    const basePrefix = resolvedBase.endsWith('\\') || resolvedBase.endsWith('/')
      ? resolvedBase
      : `${resolvedBase}${process.platform === 'win32' ? '\\' : '/'}`
    if (!resolvedTarget.toLowerCase().startsWith(basePrefix.toLowerCase())) {
      throw new Error('仅允许启动应用更新目录内的安装包')
    }
    if (!existsSync(resolvedTarget)) {
      throw new Error('安装包不存在或已被移除，请重新下载')
    }

    if (resolvedTarget.toLowerCase().endsWith('.exe')) {
      const child = spawn(resolvedTarget, [], {
        detached: true,
        stdio: 'ignore'
      })
      child.unref()
      logger.info('main:updater', '已启动更新安装程序，准备退出当前应用')
      // 延迟退出确保 IPC 响应先返回渲染进程，并跳过关闭确认弹窗
      setTimeout(() => {
        windowControls?.forceClose()
        app.quit()
      }, 250)
      return
    }

    // 便携 zip 包无法直接静默覆盖，打开资源管理器定位文件供用户解压
    shell.showItemInFolder(resolvedTarget)
  })

  handleSafe(IPC_CHANNELS.WINDOW_MINIMIZE, () => {
    getMainWindow()?.minimize()
  })

  handleSafe(IPC_CHANNELS.WINDOW_TOGGLE_MAXIMIZE, (): boolean => {
    const win = getMainWindow()
    if (!win) return false
    if (win.isMaximized()) {
      win.unmaximize()
      return false
    }
    win.maximize()
    return true
  })

  handleSafe(IPC_CHANNELS.WINDOW_CLOSE, () => {
    getMainWindow()?.close()
  })

  handleSafe(IPC_CHANNELS.WINDOW_FORCE_CLOSE, () => {
    windowControls?.forceClose()
  })

  handleSafe(IPC_CHANNELS.WINDOW_CLOSE_CANCELLED, () => {
    windowControls?.cancelClose()
  })

  handleSafe(IPC_CHANNELS.WINDOW_IS_MAXIMIZED, (): boolean => {
    return getMainWindow()?.isMaximized() ?? false
  })

  handleSafe(IPC_CHANNELS.SHELL_OPEN_EXTERNAL, async (url: string) => {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error(`Unsupported protocol: ${parsed.protocol}`)
    }
    await shell.openExternal(parsed.toString())
  })

  handleSafe(IPC_CHANNELS.SHELL_OPEN_PATH, async (targetPath: string) => {
    const trimmed = (targetPath ?? '').trim()
    if (!trimmed) {
      throw new Error('目标路径为空')
    }
    if (!existsSync(trimmed)) {
      throw new Error(`目录不存在：${trimmed}`)
    }
    const errMsg = await shell.openPath(trimmed)
    if (errMsg) {
      throw new Error(`无法打开路径：${errMsg}`)
    }
  })

  handleSafe(IPC_CHANNELS.DIALOG_SELECT_DIR, async (defaultPath?: string) => {
    const win = getMainWindow()
    const options: Electron.OpenDialogOptions = {
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: defaultPath || config.get().downloadDir
    }
    const res = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    if (res.canceled || res.filePaths.length === 0) return null
    return res.filePaths[0]
  })

  // ---- 配置与代理 ----

  handleSafe(IPC_CHANNELS.CONFIG_GET, () => buildConfigSnapshot(services))

  handleSafe(IPC_CHANNELS.CONFIG_UPDATE, async (patch: AppConfigPatch) => {
    config.update(patch)
    if (patch.proxyMode !== undefined || patch.proxyUrl !== undefined) {
      await syncSessionProxy(config)
    }
    return buildConfigSnapshot(services)
  })

  handleSafe(IPC_CHANNELS.CONFIG_APPLY_COOKIE, async (cookie: string) => {
    config.setCookie(cookie)
    cookieStatus.invalidate()
    const trimmed = config.get().cookie
    if (trimmed) {
      // 后台异步触发 nav 探针，立即返回最新配置快照
      void cookieStatus.ensureChecked()
    }
    return buildConfigSnapshot(services)
  })

  handleSafe(IPC_CHANNELS.CONFIG_LOGOUT, () => {
    config.setCookie('')
    cookieStatus.invalidate()
    return buildConfigSnapshot(services)
  })

  handleSafe(IPC_CHANNELS.CONFIG_PROBE_PROXY, async (proxyUrl?: string) => {
    const targetProxy =
      proxyUrl !== undefined && proxyUrl.trim()
        ? validateProxy(proxyUrl)
        : await resolveRuntimeProxy(config)
    const { elapsedMs } = await probeProxy(targetProxy)
    return {
      ok: true as const,
      elapsedMs,
      redactedProxy: redactProxy(targetProxy)
    }
  })

  // ---- Cookie 状态机 ----

  handleSafe(IPC_CHANNELS.COOKIE_STATE, () => cookieStatus.currentState())

  handleSafe(IPC_CHANNELS.COOKIE_ENSURE_CHECKED, () => cookieStatus.ensureChecked())

  handleSafe(IPC_CHANNELS.COOKIE_VERIFY, async () => {
    const cookieSnapshot = config.get().cookie
    const proxy = (await resolveRuntimeProxy(config)) || undefined
    try {
      const packages = await fetchAllPackages({ cookie: cookieSnapshot, proxy })
      cache.putAllPackages(cookieSnapshot, packages)
      cookieStatus.note('valid', cookieSnapshot)
      // 顺手静默拉一次账号信息补齐展示
      void fetchAccount(cookieSnapshot, { proxy })
        .then((acc) => {
          if (acc && config.get().cookie === cookieSnapshot) {
            config.setAccount(acc)
            cookieStatus.note('valid', cookieSnapshot)
          }
        })
        .catch(() => undefined)
      return { valid: true, packageCount: packages.length }
    } catch (err) {
      if (err instanceof AuthRequiredError) {
        cookieStatus.invalidate()
      }
      throw err
    }
  })

  // ---- 扫码登录 ----

  handleSafe(IPC_CHANNELS.LOGIN_QR_GENERATE, async () => {
    const proxy = (await resolveRuntimeProxy(config)) || undefined
    return generateQrCode({ proxy })
  })

  handleSafe(IPC_CHANNELS.LOGIN_QR_POLL, async (key: string) => {
    const proxy = (await resolveRuntimeProxy(config)) || undefined
    return pollQrCode(key, { proxy })
  })

  handleSafe(IPC_CHANNELS.LOGIN_FETCH_ACCOUNT, async (cookie?: string) => {
    const targetCookie = (cookie ?? config.get().cookie).trim()
    const proxy = (await resolveRuntimeProxy(config)) || undefined
    return fetchAccount(targetCookie, { proxy })
  })

  // ---- B 站数据查询（带磁盘 TTL 缓存） ----

  handleSafe(IPC_CHANNELS.EMOJI_ALL_PACKAGES, async (forceRefresh = false) => {
    const cookieSnapshot = config.get().cookie
    if (!cookieSnapshot) {
      throw new AuthRequiredError('未提供 Cookie，无法拉取全部表情包')
    }
    if (!forceRefresh) {
      const cached = await cache.getAllPackagesAsync(cookieSnapshot)
      if (cached) {
        return { packages: cached, fromCache: true }
      }
    }
    const proxy = (await resolveRuntimeProxy(config)) || undefined
    try {
      const packages = await fetchAllPackages({ cookie: cookieSnapshot, proxy })
      void cache.putAllPackagesAsync(cookieSnapshot, packages)
      return { packages, fromCache: false }
    } catch (err) {
      if (err instanceof AuthRequiredError) {
        cookieStatus.invalidate()
      }
      throw err
    }
  })

  handleSafe(IPC_CHANNELS.EMOJI_CERTAIN, async (packageId: number, forceRefresh = false) => {
    if (!forceRefresh) {
      const cached = await cache.getEmojiPackageAsync(packageId)
      if (cached) return cached
    }
    const proxy = (await resolveRuntimeProxy(config)) || undefined
    const pkg = await fetchCertainEmoji(packageId, {
      cookie: config.get().cookie || undefined,
      proxy
    })
    void cache.putEmojiPackageAsync(packageId, pkg)
    return pkg
  })

  handleSafe(IPC_CHANNELS.EMOJI_LIVE, async (roomId: string) => {
    const cookieSnapshot = config.get().cookie
    const proxy = (await resolveRuntimeProxy(config)) || undefined
    try {
      return await fetchLiveEmotes(roomId, { cookie: cookieSnapshot, proxy })
    } catch (err) {
      if (err instanceof AuthRequiredError) {
        cookieStatus.invalidate()
      }
      throw err
    }
  })

  handleSafe(IPC_CHANNELS.EMOJI_LIVE_FOLLOWING, async (forceRefresh = false) => {
    const cookieSnapshot = config.get().cookie
    if (!cookieSnapshot) {
      throw new AuthRequiredError('获取已关注主播需要登录 Cookie')
    }
    if (!forceRefresh) {
      const cached = await cache.getFollowedLiveAnchorsAsync(cookieSnapshot)
      if (cached) {
        return { anchors: cached, fromCache: true }
      }
    }
    const proxy = (await resolveRuntimeProxy(config)) || undefined
    try {
      const anchors = await fetchFollowedLiveAnchors({ cookie: cookieSnapshot, proxy })
      void cache.putFollowedLiveAnchorsAsync(cookieSnapshot, anchors)
      return { anchors, fromCache: false }
    } catch (err) {
      if (err instanceof AuthRequiredError) {
        cookieStatus.invalidate()
      }
      throw err
    }
  })

  handleSafe(IPC_CHANNELS.EMOJI_LIVE_RESOLVE, async (rawInput: string) => {
    const proxy = (await resolveRuntimeProxy(config)) || undefined
    return resolveLiveInput(rawInput, {
      cookie: config.get().cookie || undefined,
      proxy
    })
  })

  handleSafe(
    IPC_CHANNELS.DRESS_SEARCH,
    async (keyword: string, limit: number = 50, forceRefresh: boolean = false) => {
      const normalizedKeyword = (keyword ?? '').trim()
      if (!forceRefresh) {
        const cached = await cache.getDressSearchAsync(limit, normalizedKeyword)
        if (cached) return cached
      }
      const proxy = (await resolveRuntimeProxy(config)) || undefined
      const list = await searchDress(normalizedKeyword, limit, {
        cookie: config.get().cookie || undefined,
        proxy
      })
      void cache.putDressSearchAsync(limit, normalizedKeyword, list)
      return list
    }
  )

  handleSafe(
    IPC_CHANNELS.DRESS_FEED,
    async (site: number = 0, forceRefresh: boolean = false) => {
      const safeSite = Number.isFinite(site) && site >= 0 ? Math.floor(site) : 0
      if (!forceRefresh) {
        const cached = await cache.getDressFeedAsync(safeSite)
        if (cached) return cached
      }
      const proxy = (await resolveRuntimeProxy(config)) || undefined
      const page = await fetchDressFeed(safeSite, {
        cookie: config.get().cookie || undefined,
        proxy
      })
      void cache.putDressFeedAsync(safeSite, page)
      return page
    }
  )

  handleSafe(
    IPC_CHANNELS.DRESS_HOT,
    async (
      type: DressHotRankType = 'daily',
      page: number = 1,
      forceRefresh: boolean = false
    ) => {
      const safeType: DressHotRankType =
        type === 'daily' || type === 'weekly' || type === 'monthly' ? type : 'daily'
      const safePage = Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1
      if (!forceRefresh) {
        const cached = await cache.getDressHotRankAsync(safeType, safePage)
        if (cached) return cached
      }
      const proxy = (await resolveRuntimeProxy(config)) || undefined
      const res = await fetchDressHotRank(safeType, safePage, { proxy })
      void cache.putDressHotRankAsync(safeType, safePage, res)
      return res
    }
  )

  handleSafe(IPC_CHANNELS.DRESS_MINE, async (forceRefresh: boolean = false) => {
    const cookieSnapshot = config.get().cookie
    if (!cookieSnapshot) {
      throw new AuthRequiredError('获取我的收藏集需要登录 Cookie')
    }
    if (!forceRefresh) {
      const cached = await cache.getMyDressCollectionsAsync(cookieSnapshot)
      if (cached) {
        return { items: cached, fromCache: true }
      }
    }
    const proxy = (await resolveRuntimeProxy(config)) || undefined
    try {
      const items = await fetchMyDressCollections({ cookie: cookieSnapshot, proxy })
      void cache.putMyDressCollectionsAsync(cookieSnapshot, items)
      return { items, fromCache: false }
    } catch (err) {
      if (err instanceof AuthRequiredError) {
        cookieStatus.invalidate()
      }
      throw err
    }
  })

  handleSafe(
    IPC_CHANNELS.DRESS_DETAIL,
    async (actId: string, lotteryId: string, forceRefresh: boolean = false) => {
      const cookieSnapshot = config.get().cookie || undefined
      if (!forceRefresh) {
        const cached = await cache.getDressCollectionAsync(actId, lotteryId, cookieSnapshot)
        if (cached) return cached
      }
      const proxy = (await resolveRuntimeProxy(config)) || undefined
      const coll = await fetchCertainLottery(actId, lotteryId, {
        cookie: cookieSnapshot,
        proxy
      })
      void cache.putDressCollectionAsync(actId, lotteryId, coll, cookieSnapshot)
      return coll
    }
  )

  handleSafe(
    IPC_CHANNELS.DRESS_GACHA_POOL,
    async (actId: string, lotteryId: string, forceRefresh: boolean = false) => {
      if (!forceRefresh) {
        const cached = await cache.getDressGachaPoolAsync(actId, lotteryId)
        if (cached) return cached
      }
      const proxy = (await resolveRuntimeProxy(config)) || undefined
      const pool = await fetchDressGachaPool(actId, lotteryId, { proxy })
      void cache.putDressGachaPoolAsync(actId, lotteryId, pool)
      return pool
    }
  )

  // ---- 下载与本地已下载检测 ----

  handleSafe(IPC_CHANNELS.DOWNLOAD_MIXED_BATCH, async (req: MixedBatchRequest) => {
    const cfg = config.get()
    const destDir = req.destDir?.trim() || cfg.downloadDir
    const proxy = (await resolveRuntimeProxy(config)) || undefined

    const report = await downloadMixedBatch(
      {
        packageIds: req.packageIds,
        packageGifMap: req.packageGifMap,
        collections: req.collections,
        livePacks: req.livePacks
      },
      {
        destDir,
        gif: req.gif,
        dressMode: req.dressMode,
        overwrite: req.overwrite,
        maxWorkers: req.maxWorkers ?? cfg.maxWorkers,
        cookie: cfg.cookie || undefined,
        proxy,
        onProgress: (event) => {
          const win = getMainWindow()
          if (win && !win.isDestroyed()) {
            win.webContents.send(IPC_CHANNELS.DOWNLOAD_PROGRESS, event)
          }
        }
      }
    )

    if (report.failed > 0) {
      logger.warn('main:download', '批量下载存在失败项', {
        ok: report.ok,
        skipped: report.skipped,
        failed: report.failed,
        elapsedMs: report.elapsedMs
      })
      const failedSamples = report.results.filter((item) => item.status === 'failed').slice(0, 10)
      for (const sample of failedSamples) {
        logger.warn('main:download', sample.errorMessage || '下载失败', {
          url: sample.url || undefined,
          attempts: sample.attempts
        })
      }
    }

    return report
  })

  handleSafe(
    IPC_CHANNELS.DOWNLOAD_CHECK_EXISTS,
    async (items: DownloadedCheckItem[], destDir?: string): Promise<boolean[]> => {
      const base = destDir?.trim() || config.get().downloadDir
      return Promise.all(items.map(async (item) => (await resolveDownloadedItemDirAsync(base, item)) !== null))
    }
  )

  handleSafe(
    IPC_CHANNELS.DOWNLOAD_OPEN_ITEM_DIR,
    async (item: DownloadedCheckItem, destDir?: string) => {
      const base = destDir?.trim() || config.get().downloadDir
      const targetDir = resolveDownloadedItemDir(base, item)
      if (!targetDir) {
        throw new Error('目标文件夹不存在，可能已被移动或删除')
      }
      const errMsg = await shell.openPath(targetDir)
      if (errMsg) {
        throw new Error(`无法打开目录：${errMsg}`)
      }
    }
  )

  // ---- 缓存、搜索历史与剪贴板 ----

  handleSafe(IPC_CHANNELS.CACHE_STATS, () => cache.statsAsync())

  handleSafe(IPC_CHANNELS.CACHE_CLEAR, async () => {
    clearHotMediaMemoryCache()
    const stats = cache.clearAll()
    await session.defaultSession.clearCache().catch(() => undefined)
    return stats
  })

  handleSafe(IPC_CHANNELS.HISTORY_LIST, (ns: SearchHistoryNamespace) => history.list(ns))

  handleSafe(IPC_CHANNELS.HISTORY_ADD, (ns: SearchHistoryNamespace, query: string) =>
    history.add(ns, query)
  )

  handleSafe(IPC_CHANNELS.HISTORY_REMOVE, (ns: SearchHistoryNamespace, query: string) =>
    history.remove(ns, query)
  )

  handleSafe(IPC_CHANNELS.HISTORY_CLEAR, (ns: SearchHistoryNamespace) => history.clear(ns))

  handleSafe(IPC_CHANNELS.PINNED_LIST, (ns: PinnedSearchNamespace) => services.pinned.list(ns))

  handleSafe(
    IPC_CHANNELS.PINNED_ADD,
    (ns: PinnedSearchNamespace, item: PinnedSearchInput) => services.pinned.pin(ns, item)
  )

  handleSafe(IPC_CHANNELS.PINNED_REMOVE, (ns: PinnedSearchNamespace, query: string) =>
    services.pinned.unpin(ns, query)
  )

  handleSafe(
    IPC_CHANNELS.CLIPBOARD_COPY_IMAGE,
    async (url: string, fallbackStaticUrl?: string) => {
      const proxy = await resolveRuntimeProxy(config)
      return copyImageUrlToClipboard(url, config, cache, proxy, fallbackStaticUrl)
    }
  )

  // ---- 日志与诊断 ----

  handleSafe(IPC_CHANNELS.LOG_INFO, (): LogInfo => logger.infoStats())

  handleSafe(IPC_CHANNELS.LOG_OPEN_DIR, async () => {
    const errMsg = await shell.openPath(logger.logDir)
    if (errMsg) {
      throw new Error(`无法打开日志目录：${errMsg}`)
    }
  })

  handleSafe(IPC_CHANNELS.LOG_BUILD_DIAGNOSTIC, (): string => {
    const cfg = config.get()
    return logger.buildDiagnosticReport({
      appName: app.getName(),
      appVersion: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      electronVersion: process.versions.electron,
      chromeVersion: process.versions.chrome,
      nodeVersion: process.versions.node,
      proxyMode: cfg.proxyMode,
      hasCookie: Boolean(cfg.cookie)
    })
  })

  handleSafe(IPC_CHANNELS.LOG_REPORT_RENDERER_ERROR, (report: RendererErrorReport) => {
    const stack = [report.stack, report.componentStack].filter(Boolean).join('\n')
    const syntheticErr = stack ? Object.assign(new Error(report.message || '渲染进程异常'), { stack }) : undefined
    if (syntheticErr) {
      logger.error(`renderer:${report.source}`, '', syntheticErr)
    } else {
      logger.error(`renderer:${report.source}`, report.message || '渲染进程异常')
    }
  })
}
