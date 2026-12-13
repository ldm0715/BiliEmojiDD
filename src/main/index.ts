import {
  app,
  BrowserWindow,
  crashReporter,
  nativeTheme,
  protocol,
  screen,
  session,
  shell
} from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'
import { IPC_CHANNELS } from '@shared/ipc'
import { registerAppIpc } from './ipc'
import { AppCacheManager } from './services/appCache'
import { ConfigStore } from './services/config'
import { CookieStatusManager } from './services/cookieStatus'
import { processCrashDumps } from './services/crashDumps'
import { AppLogger, extractAccountIdentity } from './services/logger'
import {
  MEDIA_PROTOCOL_SCHEME,
  registerMediaCacheProtocol
} from './services/mediaCacheProtocol'
import { resolveRuntimeProxy, syncSessionProxy } from './services/proxyRuntime'
import { PinnedSearchStore } from './services/pinnedSearch'
import { SearchHistoryStore } from './services/searchHistory'
import {
  DEFAULT_WINDOW_METRICS,
  WindowStateStore,
  findTargetWorkArea,
  resolveEffectiveMinSize,
  resolveWindowState,
  type Rect,
  type WindowMinSize,
  type WindowState
} from './services/windowState'

// 本地记录原生崩溃 minidump，不上传，用于定位 0xC0000005 等 JS 层无法捕获的崩溃
crashReporter.start({ uploadToServer: false })

protocol.registerSchemesAsPrivileged([
  {
    scheme: MEDIA_PROTOCOL_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true
    }
  }
])

let mainWindow: BrowserWindow | null = null
let appLogger: AppLogger | null = null

// 关闭流程状态：force 表示本次关闭跳过确认；pending 表示确认框已弹出，避免重复触发
const closeFlow = {
  force: false,
  pending: false
}

function resolveAppIcon(): string | undefined {
  const candidates = [
    join(app.getAppPath(), 'static', 'logo.ico'),
    join(process.resourcesPath, 'static', 'logo.ico')
  ]
  return candidates.find((p) => existsSync(p))
}

const DPI_BOUNDS_TOLERANCE = 4
const ZOOM_SHORTCUT_KEYS = new Set(['=', '+', '-', '_', '0'])
const ZOOM_SHORTCUT_CODES = new Set([
  'Equal',
  'Minus',
  'Digit0',
  'NumpadAdd',
  'NumpadSubtract',
  'Numpad0'
])

/**
 * 返回主屏优先的工作区列表，确保回落居中时始终使用主显示器。
 */
function getOrderedWorkAreas(): Rect[] {
  const primary = screen.getPrimaryDisplay()
  const others = screen.getAllDisplays().filter((d) => d.id !== primary.id)
  return [primary.workArea, ...others.map((d) => d.workArea)]
}

function createWindow(config: ConfigStore, windowStateStore: WindowStateStore): BrowserWindow {
  closeFlow.force = false
  closeFlow.pending = false

  const theme = config.get().theme
  const useDark =
    theme === 'dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors)

  const workAreas = getOrderedWorkAreas()
  const initialState = windowStateStore.load(workAreas)
  const initialWorkArea = findTargetWorkArea(initialState, workAreas)
  let currentMinSize: WindowMinSize = resolveEffectiveMinSize(
    initialWorkArea,
    DEFAULT_WINDOW_METRICS
  )

  const win = new BrowserWindow({
    width: initialState.width,
    height: initialState.height,
    x: initialState.x,
    y: initialState.y,
    minWidth: currentMinSize.width,
    minHeight: currentMinSize.height,
    show: false,
    frame: false,
    autoHideMenuBar: true,
    icon: resolveAppIcon(),
    backgroundColor: useDark ? '#0d0e12' : '#f7f7f9',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  // 记录最近一次正常（非最小化/非最大化）窗口几何，确保最大化状态下关闭也能保留还原尺寸
  let lastNormalBounds: Pick<WindowState, 'width' | 'height' | 'x' | 'y'> = {
    width: initialState.width,
    height: initialState.height,
    x: initialState.x,
    y: initialState.y
  }
  let saveTimer: NodeJS.Timeout | null = null

  const captureNormalBounds = (): void => {
    if (win.isDestroyed() || win.isMinimized()) return
    const bounds = win.isMaximized() ? win.getNormalBounds() : win.getBounds()
    // 非 100% DPI 缩放下 Electron 的 getBounds 可能存在 1-2px 舍入误差，留容差防止丢弃最小尺寸时的窗口状态
    if (
      bounds.width >= currentMinSize.width - DPI_BOUNDS_TOLERANCE &&
      bounds.height >= currentMinSize.height - DPI_BOUNDS_TOLERANCE
    ) {
      lastNormalBounds = {
        width: Math.max(currentMinSize.width, bounds.width),
        height: Math.max(currentMinSize.height, bounds.height),
        x: bounds.x,
        y: bounds.y
      }
    }
  }

  const persistWindowState = (): void => {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    if (win.isDestroyed()) return
    captureNormalBounds()
    windowStateStore.save(
      {
        ...lastNormalBounds,
        maximized: win.isMaximized()
      },
      currentMinSize
    )
  }

  const schedulePersist = (): void => {
    captureNormalBounds()
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null
      persistWindowState()
    }, 300)
  }

  // 根据窗口当前所在显示器的工作区动态同步最小尺寸，防止切换 DPI 缩放或跨屏后窗口溢出屏幕
  const syncWindowConstraints = (clampOverflow: boolean): void => {
    if (win.isDestroyed() || win.isMinimized()) return
    const refBounds = win.isMaximized() ? win.getNormalBounds() : win.getBounds()
    const display = screen.getDisplayMatching(refBounds)
    const nextMin = resolveEffectiveMinSize(display.workArea, DEFAULT_WINDOW_METRICS)
    if (nextMin.width !== currentMinSize.width || nextMin.height !== currentMinSize.height) {
      currentMinSize = nextMin
      win.setMinimumSize(nextMin.width, nextMin.height)
    }

    if (clampOverflow && !win.isMaximized()) {
      const latestWorkAreas = getOrderedWorkAreas()
      const clamped = resolveWindowState(
        { ...refBounds, maximized: false },
        latestWorkAreas,
        DEFAULT_WINDOW_METRICS
      )
      const targetArea = findTargetWorkArea(clamped, latestWorkAreas) ?? display.workArea
      const targetX =
        clamped.x ?? Math.round(targetArea.x + Math.max(0, (targetArea.width - clamped.width) / 2))
      const targetY =
        clamped.y ?? Math.round(targetArea.y + Math.max(0, (targetArea.height - clamped.height) / 2))
      if (
        clamped.width !== refBounds.width ||
        clamped.height !== refBounds.height ||
        targetX !== refBounds.x ||
        targetY !== refBounds.y
      ) {
        win.setBounds({
          x: targetX,
          y: targetY,
          width: clamped.width,
          height: clamped.height
        })
      }
      schedulePersist()
    }
  }

  const handleDisplayChanged = (): void => {
    syncWindowConstraints(true)
  }

  screen.on('display-metrics-changed', handleDisplayChanged)
  screen.on('display-added', handleDisplayChanged)
  screen.on('display-removed', handleDisplayChanged)

  // 锁定应用界面缩放比例为 100%，避免误触 Chromium 页面缩放导致最小尺寸下布局错位
  const resetPageZoom = (): void => {
    if (win.isDestroyed() || win.webContents.isDestroyed()) return
    win.webContents.setZoomFactor(1)
    void win.webContents.setVisualZoomLevelLimits(1, 1).catch(() => undefined)
  }

  win.webContents.on('did-finish-load', resetPageZoom)
  win.webContents.on('zoom-changed', resetPageZoom)
  win.webContents.on('before-input-event', (event, input) => {
    if (
      input.type === 'keyDown' &&
      (input.control || input.meta) &&
      !input.alt &&
      (ZOOM_SHORTCUT_KEYS.has(input.key) || ZOOM_SHORTCUT_CODES.has(input.code))
    ) {
      event.preventDefault()
    }
  })

  win.once('ready-to-show', () => {
    resetPageZoom()
    if (initialState.maximized) {
      win.maximize()
    }
    win.show()
  })

  win.on('resize', schedulePersist)
  win.on('move', schedulePersist)
  win.on('moved', () => {
    syncWindowConstraints(false)
    schedulePersist()
  })

  win.on('maximize', () => {
    win.webContents.send(IPC_CHANNELS.WINDOW_MAXIMIZED_CHANGED, true)
    persistWindowState()
  })

  win.on('unmaximize', () => {
    win.webContents.send(IPC_CHANNELS.WINDOW_MAXIMIZED_CHANGED, false)
    syncWindowConstraints(false)
    persistWindowState()
  })

  win.on('close', (event) => {
    persistWindowState()

    if (closeFlow.force || !config.get().confirmOnClose) return

    event.preventDefault()
    if (closeFlow.pending || win.webContents.isDestroyed()) return
    closeFlow.pending = true
    win.webContents.send(IPC_CHANNELS.WINDOW_CLOSE_REQUESTED)
  })

  win.on('closed', () => {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    screen.removeListener('display-metrics-changed', handleDisplayChanged)
    screen.removeListener('display-added', handleDisplayChanged)
    screen.removeListener('display-removed', handleDisplayChanged)
    if (mainWindow === win) {
      mainWindow = null
    }
  })

  // 渲染进程崩溃时记录日志并解除关闭确认阻塞
  win.webContents.on('render-process-gone', (_event, details) => {
    appLogger?.error('main:window', '渲染进程异常退出', undefined, {
      reason: details.reason,
      exitCode: details.exitCode
    })
    closeFlow.force = true
    closeFlow.pending = false
  })

  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    appLogger?.error('main:window', '页面加载失败', undefined, {
      errorCode,
      errorDescription,
      url: validatedURL
    })
  })

  // 禁止在应用窗口内直接打开外部链接，统一交给系统浏览器
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

const singleInstanceLock = app.requestSingleInstanceLock()

// 系统退出或应用主动退出时跳过关闭确认
app.on('before-quit', () => {
  closeFlow.force = true
  appLogger?.info('main:lifecycle', '应用退出')
})

process.on('uncaughtException', (err) => {
  appLogger?.error('main:process', '未捕获主进程异常', err)
})

process.on('unhandledRejection', (reason) => {
  appLogger?.error('main:process', '未处理 Promise 拒绝', reason)
})

if (!singleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) {
      mainWindow.restore()
    }
    mainWindow.focus()
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('com.gcnanmu.biliemojidd')

    // 为渲染进程加载的 B 站图片/视频 CDN 资源统一处理 Referer，避免 localhost 触发 403 防盗链
    session.defaultSession.webRequest.onBeforeSendHeaders(
      {
        urls: [
          'https://*.hdslb.com/*',
          'http://*.hdslb.com/*',
          'https://*.bilivideo.com/*',
          'http://*.bilivideo.com/*'
        ]
      },
      (details, callback) => {
        const headers = { ...details.requestHeaders }
        headers['Referer'] = 'https://www.bilibili.com/'
        callback({ requestHeaders: headers })
      }
    )

    const config = new ConfigStore()
    const logger = new AppLogger({
      baseDir: config.baseDir,
      getAccountIdentity: () => {
        const current = config.get()
        return extractAccountIdentity(current.account, current.cookie)
      }
    })
    appLogger = logger

    const bootCfg = config.get()
    logger.info('main:lifecycle', '应用启动', {
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      electron: process.versions.electron,
      proxyMode: bootCfg.proxyMode,
      auth: bootCfg.cookie ? 'logged_in' : 'anonymous'
    })
    void processCrashDumps({
      dumpRoot: app.getPath('crashDumps'),
      stateDir: config.baseDir,
      logger
    }).catch(() => undefined)
    app.on('child-process-gone', (_event, details) => {
      if (details.reason === 'clean-exit') return
      logger.error('main:crash', '子进程异常退出', undefined, {
        type: details.type,
        reason: details.reason,
        exitCode: details.exitCode,
        name: details.name ?? ''
      })
    })

    const cache = new AppCacheManager(config)
    const cookieStatus = new CookieStatusManager(config, {
      resolveProxy: () => resolveRuntimeProxy(config)
    })
    const history = new SearchHistoryStore(config.baseDir)
    const pinned = new PinnedSearchStore(config.baseDir)
    const windowStateStore = new WindowStateStore(config.baseDir)

    // 启动时同步代理模式到渲染进程默认 Session（默认 off = 直连）
    void syncSessionProxy(config).catch((err) => {
      logger.warn('main:proxy', err instanceof Error ? err.message : String(err))
    })
    // 注册本地磁盘 LRU 图片缓存协议 bili-media://
    registerMediaCacheProtocol(cache)

    registerAppIpc(
      () => mainWindow,
      { config, cache, cookieStatus, history, pinned, logger },
      {
        forceClose: () => {
          closeFlow.force = true
          closeFlow.pending = false
          mainWindow?.close()
        },
        cancelClose: () => {
          closeFlow.pending = false
        }
      }
    )
    mainWindow = createWindow(config, windowStateStore)

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createWindow(config, windowStateStore)
      }
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}
