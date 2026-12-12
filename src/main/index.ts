import { app, BrowserWindow, nativeTheme, protocol, screen, session, shell } from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'
import { IPC_CHANNELS } from '@shared/ipc'
import { registerAppIpc } from './ipc'
import { AppCacheManager } from './services/appCache'
import { ConfigStore } from './services/config'
import { CookieStatusManager } from './services/cookieStatus'
import {
  MEDIA_PROTOCOL_SCHEME,
  registerMediaCacheProtocol
} from './services/mediaCacheProtocol'
import { resolveRuntimeProxy, syncSessionProxy } from './services/proxyRuntime'
import { SearchHistoryStore } from './services/searchHistory'
import {
  DEFAULT_WINDOW_METRICS,
  WindowStateStore,
  type WindowState
} from './services/windowState'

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

function createWindow(config: ConfigStore, windowStateStore: WindowStateStore): BrowserWindow {
  closeFlow.force = false
  closeFlow.pending = false

  const theme = config.get().theme
  const useDark =
    theme === 'dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors)

  const workAreas = screen.getAllDisplays().map((d) => d.workArea)
  const initialState = windowStateStore.load(workAreas)

  const win = new BrowserWindow({
    width: initialState.width,
    height: initialState.height,
    x: initialState.x,
    y: initialState.y,
    minWidth: DEFAULT_WINDOW_METRICS.minWidth,
    minHeight: DEFAULT_WINDOW_METRICS.minHeight,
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
    if (bounds.width >= DEFAULT_WINDOW_METRICS.minWidth && bounds.height >= DEFAULT_WINDOW_METRICS.minHeight) {
      lastNormalBounds = {
        width: bounds.width,
        height: bounds.height,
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
    windowStateStore.save({
      ...lastNormalBounds,
      maximized: win.isMaximized()
    })
  }

  const schedulePersist = (): void => {
    captureNormalBounds()
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null
      persistWindowState()
    }, 300)
  }

  win.once('ready-to-show', () => {
    if (initialState.maximized) {
      win.maximize()
    }
    win.show()
  })

  win.on('resize', schedulePersist)
  win.on('move', schedulePersist)

  win.on('maximize', () => {
    win.webContents.send(IPC_CHANNELS.WINDOW_MAXIMIZED_CHANGED, true)
    persistWindowState()
  })

  win.on('unmaximize', () => {
    win.webContents.send(IPC_CHANNELS.WINDOW_MAXIMIZED_CHANGED, false)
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

  // 渲染进程崩溃时不再阻塞关闭流程
  win.webContents.on('render-process-gone', () => {
    closeFlow.force = true
    closeFlow.pending = false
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
    const cache = new AppCacheManager(config)
    const cookieStatus = new CookieStatusManager(config, {
      resolveProxy: () => resolveRuntimeProxy(config)
    })
    const history = new SearchHistoryStore(config.baseDir)
    const windowStateStore = new WindowStateStore(config.baseDir)

    // 启动时同步代理模式到渲染进程默认 Session（默认 off = 直连）
    void syncSessionProxy(config)
    // 注册本地磁盘 LRU 图片缓存协议 bili-media://
    registerMediaCacheProtocol(cache)

    registerAppIpc(
      () => mainWindow,
      { config, cache, cookieStatus, history },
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
