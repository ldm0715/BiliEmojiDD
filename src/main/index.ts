import { app, BrowserWindow, nativeTheme, session, shell } from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'
import { IPC_CHANNELS } from '@shared/ipc'
import { registerAppIpc } from './ipc'
import { AppCacheManager } from './services/appCache'
import { ConfigStore } from './services/config'
import { CookieStatusManager } from './services/cookieStatus'
import { resolveRuntimeProxy, syncSessionProxy } from './services/proxyRuntime'
import { SearchHistoryStore } from './services/searchHistory'

let mainWindow: BrowserWindow | null = null

function resolveAppIcon(): string | undefined {
  const candidates = [
    join(app.getAppPath(), 'static', 'logo.ico'),
    join(process.resourcesPath, 'static', 'logo.ico')
  ]
  return candidates.find((p) => existsSync(p))
}

function createWindow(config: ConfigStore): BrowserWindow {
  const theme = config.get().theme
  const useDark =
    theme === 'dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors)

  const win = new BrowserWindow({
    width: 1120,
    height: 740,
    minWidth: 860,
    minHeight: 600,
    show: false,
    frame: false,
    autoHideMenuBar: true,
    icon: resolveAppIcon(),
    backgroundColor: useDark ? '#0a0a0a' : '#ffffff',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  win.once('ready-to-show', () => {
    win.show()
  })

  win.on('maximize', () => {
    win.webContents.send(IPC_CHANNELS.WINDOW_MAXIMIZED_CHANGED, true)
  })

  win.on('unmaximize', () => {
    win.webContents.send(IPC_CHANNELS.WINDOW_MAXIMIZED_CHANGED, false)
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

    // 启动时同步代理模式到渲染进程默认 Session（默认 off = 直连）
    void syncSessionProxy(config)

    registerAppIpc(() => mainWindow, { config, cache, cookieStatus, history })
    mainWindow = createWindow(config)

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createWindow(config)
      }
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}
