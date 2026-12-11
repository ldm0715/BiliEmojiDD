import { fetch, type Dispatcher, type Response } from 'undici'
import {
  AuthRequiredError,
  BiliAPIError,
  NetworkError,
  NotFoundError,
  sanitizeUrl
} from './errors'
import { createDispatcher } from './proxy'

export const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

export const BILI_REFERER = 'https://www.bilibili.com/'

const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504])

export interface BiliClientOptions {
  cookie?: string
  proxy?: string
  timeoutMs?: number
  maxRetries?: number
  retryBackoffMs?: number
  userAgent?: string
  referer?: string
  dispatcher?: Dispatcher
}

export interface RequestOptions {
  params?: Record<string, string | number | undefined | null>
  cookie?: string
  headers?: Record<string, string>
  timeoutMs?: number
  maxRetries?: number
}

export interface JsonResponse {
  status: number
  headers: Response['headers']
  setCookies: string[]
  data: Record<string, unknown>
}

function buildUrl(baseUrl: string, params?: RequestOptions['params']): string {
  if (!params) return baseUrl
  const url = new URL(baseUrl)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      url.searchParams.set(key, String(value))
    }
  }
  return url.toString()
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError')
}

export class BiliClient {
  readonly cookie: string
  readonly timeoutMs: number
  readonly maxRetries: number
  readonly retryBackoffMs: number
  readonly userAgent: string
  readonly referer?: string
  private readonly dispatcher: Dispatcher
  private readonly ownsDispatcher: boolean

  constructor(options: BiliClientOptions = {}) {
    this.cookie = (options.cookie ?? '').trim()
    this.timeoutMs = options.timeoutMs ?? 15_000
    this.maxRetries = options.maxRetries ?? 3
    this.retryBackoffMs = options.retryBackoffMs ?? 500
    this.userAgent = options.userAgent ?? DEFAULT_USER_AGENT
    this.referer = options.referer
    if (options.dispatcher) {
      this.dispatcher = options.dispatcher
      this.ownsDispatcher = false
    } else {
      this.dispatcher = createDispatcher(options.proxy)
      this.ownsDispatcher = true
    }
  }

  private resolveHeaders(opts: RequestOptions): Record<string, string> {
    const headers: Record<string, string> = {
      'User-Agent': this.userAgent,
      ...opts.headers
    }
    if (this.referer && !headers['Referer']) {
      headers['Referer'] = this.referer
    }
    const cookie = (opts.cookie ?? this.cookie).trim()
    if (cookie) {
      headers['Cookie'] = cookie
    }
    return headers
  }

  /**
   * 底层 GET 请求（带超时与指数退避重试）
   */
  async getResponse(url: string, opts: RequestOptions = {}): Promise<Response> {
    const targetUrl = buildUrl(url, opts.params)
    const timeoutMs = opts.timeoutMs ?? this.timeoutMs
    const maxRetries = opts.maxRetries ?? this.maxRetries
    const headers = this.resolveHeaders(opts)

    let attempt = 0
    while (true) {
      attempt += 1
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)

      try {
        const resp = await fetch(targetUrl, {
          method: 'GET',
          headers,
          dispatcher: this.dispatcher,
          signal: controller.signal
        })
        clearTimeout(timer)

        if (RETRYABLE_STATUS.has(resp.status) && attempt <= maxRetries) {
          // 消费掉 body 以便复用连接
          await resp.body?.cancel().catch(() => undefined)
          await sleep(this.retryBackoffMs * 2 ** (attempt - 1))
          continue
        }

        return resp
      } catch (err) {
        clearTimeout(timer)
        if (attempt <= maxRetries) {
          await sleep(this.retryBackoffMs * 2 ** (attempt - 1))
          continue
        }
        const reason = isAbortError(err)
          ? `请求超时 (${timeoutMs}ms)`
          : err instanceof Error
            ? err.message
            : String(err)
        throw new NetworkError(`网络错误：${reason}`, {
          url: targetUrl,
          cause: err
        })
      }
    }
  }

  /**
   * GET 并解析 JSON，同时保留状态码与 Set-Cookie 响应头
   */
  async getJsonRaw(url: string, opts: RequestOptions = {}): Promise<JsonResponse> {
    const resp = await this.getResponse(url, opts)
    if (!resp.ok) {
      await resp.body?.cancel().catch(() => undefined)
      throw new NetworkError(`HTTP ${resp.status}`, {
        statusCode: resp.status,
        url
      })
    }

    let parsed: unknown
    try {
      parsed = await resp.json()
    } catch (err) {
      throw new NetworkError('响应不是合法 JSON', {
        statusCode: resp.status,
        url,
        cause: err
      })
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new NetworkError('响应 JSON 结构异常', {
        statusCode: resp.status,
        url
      })
    }

    const setCookies =
      typeof resp.headers.getSetCookie === 'function' ? resp.headers.getSetCookie() : []

    return {
      status: resp.status,
      headers: resp.headers,
      setCookies,
      data: parsed as Record<string, unknown>
    }
  }

  /**
   * GET JSON 并按需校验 B 站通用 code 信封
   */
  async getJson(
    url: string,
    opts: RequestOptions & { checkCode?: boolean } = {}
  ): Promise<Record<string, unknown>> {
    const { checkCode = true, ...reqOpts } = opts
    const { status, data } = await this.getJsonRaw(url, reqOpts)

    if (checkCode) {
      const code = data.code
      if (code !== 0) {
        const apiCode = typeof code === 'number' ? code : undefined
        const msg =
          (typeof data.message === 'string' && data.message) ||
          (typeof data.msg === 'string' && data.msg) ||
          `API code=${String(code)}`

        if (apiCode === -101) {
          throw new AuthRequiredError(msg, { statusCode: status, apiCode, url })
        }
        if (apiCode === -404) {
          throw new NotFoundError(msg, { statusCode: status, apiCode, url })
        }
        throw new BiliAPIError(msg, { statusCode: status, apiCode, url })
      }
    }

    return data
  }

  /**
   * GET 原始二进制字节
   */
  async getBytes(url: string, opts: RequestOptions = {}): Promise<Buffer> {
    const resp = await this.getResponse(url, opts)
    if (!resp.ok) {
      await resp.body?.cancel().catch(() => undefined)
      throw new NetworkError(`HTTP ${resp.status}`, {
        statusCode: resp.status,
        url: sanitizeUrl(url)
      })
    }
    const buf = await resp.arrayBuffer()
    return Buffer.from(buf)
  }

  async close(): Promise<void> {
    if (this.ownsDispatcher) {
      await this.dispatcher.close().catch(() => undefined)
    }
  }
}
