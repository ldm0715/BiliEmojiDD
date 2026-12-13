import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type {
  AppConfig,
  AppConfigPatch,
  BiliAccount,
  PersistedCookieCheckState,
  ProxyMode,
  ThemeMode
} from '@shared/types'
import { normalizeProxy, redactProxy, validateProxy } from './bili'

const CONFIG_FILENAME = 'config.json'

const VALID_THEMES = new Set<ThemeMode>(['system', 'light', 'dark'])
const VALID_PROXY_MODES = new Set<ProxyMode>(['off', 'system', 'custom'])
const VALID_CHECK_STATES = new Set<PersistedCookieCheckState>(['valid', 'invalid', ''])

export interface ConfigStoreOptions {
  baseDir?: string
  defaultDownloadDir?: string
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback
  const n = Math.trunc(val)
  return Math.max(min, Math.min(max, n))
}

function strictBool(val: unknown, fallback: boolean): boolean {
  return typeof val === 'boolean' ? val : fallback
}

function parseAccount(raw: unknown): BiliAccount | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const obj = raw as Record<string, unknown>
  const name = typeof obj.name === 'string' ? obj.name.trim() : ''
  if (!name) return null
  const mid = typeof obj.mid === 'number' && Number.isInteger(obj.mid) ? obj.mid : 0
  const face = typeof obj.face === 'string' ? obj.face.trim() : ''
  return { mid, name, face }
}

function defaultBaseDir(): string {
  const appData = process.env.APPDATA
  if (appData) {
    return join(appData, 'biliEmojiDD')
  }
  return join(app.getPath('appData'), 'biliEmojiDD')
}

function defaultDownloadPath(): string {
  try {
    return join(app.getPath('downloads'), 'biliEmojiDD')
  } catch {
    return join(defaultBaseDir(), 'downloads')
  }
}

function atomicWriteJson(filePath: string, data: unknown): void {
  mkdirSync(dirname(filePath), { recursive: true })
  const part = `${filePath}.part`
  try {
    writeFileSync(part, JSON.stringify(data, null, 2), 'utf8')
    renameSync(part, filePath)
  } catch (err) {
    try {
      if (existsSync(part)) unlinkSync(part)
    } catch {
      // ignore cleanup error
    }
    throw err
  }
}

/**
 * 应用配置存储：持久化到 %APPDATA%/biliEmojiDD/config.json，每次修改即时原子落盘
 */
export class ConfigStore {
  readonly baseDir: string
  readonly filePath: string
  private readonly defaultDownloadDir: string
  private state: AppConfig

  constructor(options: ConfigStoreOptions = {}) {
    this.baseDir = options.baseDir ?? defaultBaseDir()
    this.filePath = join(this.baseDir, CONFIG_FILENAME)
    this.defaultDownloadDir = options.defaultDownloadDir ?? defaultDownloadPath()
    this.state = this.loadFromDisk()
  }

  private defaults(): AppConfig {
    return {
      theme: 'system',
      downloadDir: this.defaultDownloadDir,
      maxWorkers: 8,
      cacheLimitMb: 512,
      proxyMode: 'off',
      proxyUrl: '',
      cookie: '',
      account: null,
      cookieCheckedAt: 0,
      cookieCheckedHash: '',
      cookieCheckedState: '',
      autoCheckUpdate: true,
      ignoredUpdateVersion: '',
      confirmOnClose: true
    }
  }

  private sanitize(raw: Record<string, unknown>): AppConfig {
    const def = this.defaults()
    const theme = VALID_THEMES.has(raw.theme as ThemeMode) ? (raw.theme as ThemeMode) : def.theme
    const downloadDir =
      typeof raw.downloadDir === 'string' && raw.downloadDir.trim()
        ? raw.downloadDir.trim()
        : def.downloadDir
    const proxyUrl = typeof raw.proxyUrl === 'string' ? raw.proxyUrl.trim() : ''
    const checkedState = VALID_CHECK_STATES.has(raw.cookieCheckedState as PersistedCookieCheckState)
      ? (raw.cookieCheckedState as PersistedCookieCheckState)
      : ''

    let proxyMode: ProxyMode = def.proxyMode
    if (VALID_PROXY_MODES.has(raw.proxyMode as ProxyMode)) {
      proxyMode = raw.proxyMode as ProxyMode
    } else if (raw.proxyEnabled === true) {
      // 兼容旧配置中的布尔开关
      proxyMode = 'custom'
    }

    return {
      theme,
      downloadDir,
      maxWorkers: clampInt(raw.maxWorkers, 1, 16, def.maxWorkers),
      cacheLimitMb: clampInt(raw.cacheLimitMb, 64, 8192, def.cacheLimitMb),
      proxyMode,
      proxyUrl,
      cookie: typeof raw.cookie === 'string' ? raw.cookie.trim() : '',
      account: parseAccount(raw.account),
      cookieCheckedAt:
        typeof raw.cookieCheckedAt === 'number' && Number.isFinite(raw.cookieCheckedAt)
          ? raw.cookieCheckedAt
          : 0,
      cookieCheckedHash: typeof raw.cookieCheckedHash === 'string' ? raw.cookieCheckedHash : '',
      cookieCheckedState: checkedState,
      autoCheckUpdate: strictBool(raw.autoCheckUpdate, def.autoCheckUpdate),
      ignoredUpdateVersion:
        typeof raw.ignoredUpdateVersion === 'string'
          ? raw.ignoredUpdateVersion.trim().replace(/^v/i, '')
          : '',
      confirmOnClose: strictBool(raw.confirmOnClose, def.confirmOnClose)
    }
  }

  private loadFromDisk(): AppConfig {
    const def = this.defaults()
    if (!existsSync(this.filePath)) {
      this.persist(def)
      return def
    }
    try {
      const content = readFileSync(this.filePath, 'utf8')
      const parsed = JSON.parse(content) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        this.persist(def)
        return def
      }
      const sanitized = this.sanitize(parsed as Record<string, unknown>)
      // 若磁盘文件缺键或存在已修正字段，顺手回写补齐
      if (JSON.stringify(parsed) !== JSON.stringify(sanitized)) {
        this.persist(sanitized)
      }
      return sanitized
    } catch {
      this.persist(def)
      return def
    }
  }

  private persist(next: AppConfig): void {
    try {
      atomicWriteJson(this.filePath, next)
    } catch {
      // 配置目录偶发不可写时不阻断主流程
    }
  }

  get(): AppConfig {
    return {
      ...this.state,
      account: this.state.account ? { ...this.state.account } : null
    }
  }

  /**
   * 返回自定义模式下校验通过的代理地址；其他模式或地址为空时返回空串
   */
  customProxy(): string {
    if (this.state.proxyMode !== 'custom') return ''
    const trimmed = this.state.proxyUrl.trim()
    if (!trimmed) return ''
    try {
      return validateProxy(trimmed)
    } catch {
      return ''
    }
  }

  customProxyRedacted(): string {
    return redactProxy(this.customProxy())
  }

  update(patch: AppConfigPatch): AppConfig {
    const next: AppConfig = { ...this.state }

    if (patch.theme !== undefined && VALID_THEMES.has(patch.theme)) {
      next.theme = patch.theme
    }
    if (patch.downloadDir !== undefined && patch.downloadDir.trim()) {
      next.downloadDir = patch.downloadDir.trim()
    }
    if (patch.maxWorkers !== undefined) {
      next.maxWorkers = clampInt(patch.maxWorkers, 1, 16, next.maxWorkers)
    }
    if (patch.cacheLimitMb !== undefined) {
      next.cacheLimitMb = clampInt(patch.cacheLimitMb, 64, 8192, next.cacheLimitMb)
    }
    if (patch.proxyMode !== undefined && VALID_PROXY_MODES.has(patch.proxyMode)) {
      next.proxyMode = patch.proxyMode
    }
    if (patch.proxyUrl !== undefined) {
      const trimmed = patch.proxyUrl.trim()
      if (trimmed) {
        // 地址含空格或非法协议时直接抛出 ValidationError，不写坏配置
        validateProxy(trimmed)
        next.proxyUrl = normalizeProxy(trimmed)
      } else {
        next.proxyUrl = ''
      }
    }
    if (patch.autoCheckUpdate !== undefined) {
      next.autoCheckUpdate = Boolean(patch.autoCheckUpdate)
    }
    if (patch.ignoredUpdateVersion !== undefined) {
      next.ignoredUpdateVersion = String(patch.ignoredUpdateVersion).trim().replace(/^v/i, '')
    }
    if (patch.confirmOnClose !== undefined) {
      next.confirmOnClose = Boolean(patch.confirmOnClose)
    }

    this.state = next
    this.persist(next)
    return this.get()
  }

  setCookie(cookie: string): { config: AppConfig; changed: boolean } {
    const trimmed = (cookie ?? '').trim()
    const changed = trimmed !== this.state.cookie
    const next: AppConfig = {
      ...this.state,
      cookie: trimmed,
      // 换号或清空时立即清除旧账号展示，避免新账号信息返回前残留旧昵称
      account: changed || !trimmed ? null : this.state.account,
      // 无论是否重填同一 Cookie，一律清掉验证记录以重新校验
      cookieCheckedAt: 0,
      cookieCheckedHash: '',
      cookieCheckedState: ''
    }
    this.state = next
    this.persist(next)
    return { config: this.get(), changed }
  }

  setAccount(account: BiliAccount | null): AppConfig {
    const next: AppConfig = {
      ...this.state,
      account: account ? { ...account } : null
    }
    this.state = next
    this.persist(next)
    return this.get()
  }

  setCookieCheckRecord(record: {
    checkedAt: number
    hash: string
    state: PersistedCookieCheckState
  }): void {
    const next: AppConfig = {
      ...this.state,
      cookieCheckedAt: record.checkedAt,
      cookieCheckedHash: record.hash,
      cookieCheckedState: record.state
    }
    this.state = next
    this.persist(next)
  }

  clearCookieCheckRecord(): void {
    if (
      this.state.cookieCheckedAt === 0 &&
      this.state.cookieCheckedHash === '' &&
      this.state.cookieCheckedState === ''
    ) {
      return
    }
    this.setCookieCheckRecord({ checkedAt: 0, hash: '', state: '' })
  }
}
