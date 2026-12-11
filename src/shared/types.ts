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
