import type { BiliAccount, CookieState, CookieStateEvent } from '@shared/types'
import { fetchAccount as defaultFetchAccount } from './bili'
import { cookieFingerprint } from './appCache'
import type { ConfigStore } from './config'

export const VALID_TRUST_MS = 7 * 24 * 60 * 60 * 1000
export const INVALID_TRUST_MS = 30 * 60 * 1000

type AccountFetcher = (cookie: string, proxy: string) => Promise<BiliAccount | null>
type ProxyResolver = () => Promise<string>
type StateListener = (event: CookieStateEvent) => void

export interface CookieStatusOptions {
  fetchAccount?: AccountFetcher
  resolveProxy?: ProxyResolver
  now?: () => number
}

/**
 * Cookie 五态状态机（no_cookie / checking / valid / invalid / unknown）：
 * - valid 信任期 7 天，invalid 信任期 30 分钟，网络失败不落盘
 * - 只有 nav 探针能写出 invalid；其余业务接口吃到 AuthRequired 仅调用 invalidate()
 */
export class CookieStatusManager {
  private readonly config: ConfigStore
  private readonly accountFetcher: AccountFetcher
  private readonly resolveProxy: ProxyResolver
  private readonly now: () => number
  private readonly listeners = new Set<StateListener>()
  private inflight: Promise<CookieState> | null = null

  constructor(config: ConfigStore, options: CookieStatusOptions = {}) {
    this.config = config
    this.accountFetcher =
      options.fetchAccount ??
      ((cookie, proxy) => defaultFetchAccount(cookie, { proxy: proxy || undefined }))
    this.resolveProxy = options.resolveProxy ?? (async () => this.config.customProxy())
    this.now = options.now ?? (() => Date.now())
  }

  onChange(listener: StateListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private emit(state: CookieState): void {
    const event: CookieStateEvent = {
      state,
      account: this.config.get().account
    }
    for (const listener of this.listeners) {
      try {
        listener(event)
      } catch {
        // ignore listener failure
      }
    }
  }

  /**
   * 仅基于本地记录与指纹推算当前已知状态（零网络请求）
   */
  knownState(): CookieState {
    const cfg = this.config.get()
    if (!cfg.cookie) return 'no_cookie'

    const fp = cookieFingerprint(cfg.cookie)
    if (!cfg.cookieCheckedState || cfg.cookieCheckedHash !== fp || cfg.cookieCheckedAt <= 0) {
      return 'unknown'
    }

    const age = this.now() - cfg.cookieCheckedAt
    if (age < 0) return 'unknown'

    if (cfg.cookieCheckedState === 'valid') {
      return age <= VALID_TRUST_MS ? 'valid' : 'unknown'
    }
    if (cfg.cookieCheckedState === 'invalid') {
      return age <= INVALID_TRUST_MS ? 'invalid' : 'unknown'
    }
    return 'unknown'
  }

  /**
   * 界面展示状态：探针运行中恒返回 checking
   */
  currentState(): CookieState {
    if (this.inflight) return 'checking'
    return this.knownState()
  }

  /**
   * 记录来自 nav 或验证接口的结论；必须核对发起时的 Cookie 快照仍与当前配置一致
   */
  note(state: 'valid' | 'invalid', cookieSnapshot: string): void {
    const currentCookie = this.config.get().cookie
    if (!currentCookie || currentCookie !== cookieSnapshot.trim()) {
      return
    }
    this.config.setCookieCheckRecord({
      checkedAt: this.now(),
      hash: cookieFingerprint(currentCookie),
      state
    })
    this.emit(this.currentState())
  }

  /**
   * 作废本地记录（业务接口遇到 -101 或用户重新填写 Cookie 时调用，不直接判红）
   */
  invalidate(): void {
    this.config.clearCookieCheckRecord()
    this.emit(this.currentState())
  }

  /**
   * 按需触发 nav 探针：若本地状态新鲜则直接返回并广播，仅在 unknown 时发请求
   */
  async ensureChecked(): Promise<CookieState> {
    if (this.inflight) {
      return this.inflight
    }

    const known = this.knownState()
    if (known !== 'unknown') {
      this.emit(known)
      return known
    }

    const cookieSnapshot = this.config.get().cookie

    const run = (async (): Promise<CookieState> => {
      this.emit('checking')
      try {
        const proxySnapshot = await this.resolveProxy()
        const account = await this.accountFetcher(cookieSnapshot, proxySnapshot)
        // 核对期间 Cookie 没有被替换或退出登录
        if (this.config.get().cookie !== cookieSnapshot) {
          return this.knownState()
        }
        if (account) {
          this.config.setAccount(account)
          this.config.setCookieCheckRecord({
            checkedAt: this.now(),
            hash: cookieFingerprint(cookieSnapshot),
            state: 'valid'
          })
          return 'valid'
        }
        this.config.setCookieCheckRecord({
          checkedAt: this.now(),
          hash: cookieFingerprint(cookieSnapshot),
          state: 'invalid'
        })
        return 'invalid'
      } catch {
        // 网络错误或风控超时不落盘，保持 unknown
        return this.knownState()
      }
    })()

    this.inflight = run
    try {
      const result = await run
      this.inflight = null
      this.emit(result)
      return result
    } finally {
      if (this.inflight === run) {
        this.inflight = null
      }
    }
  }
}
