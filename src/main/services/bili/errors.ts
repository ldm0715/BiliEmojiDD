import type { BiliErrorCode } from '@shared/types'

/**
 * 去除 URL 中的 query 与 fragment，避免敏感参数进入日志或异常消息
 */
export function sanitizeUrl(url: string): string {
  if (!url) return ''
  try {
    const parsed = new URL(url)
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}`
  } catch {
    return url.split('?')[0].split('#')[0]
  }
}

export interface BiliErrorOptions {
  code?: BiliErrorCode
  statusCode?: number
  apiCode?: number
  url?: string
  cause?: unknown
}

export class BiliError extends Error {
  readonly code: BiliErrorCode
  readonly statusCode?: number
  readonly apiCode?: number
  readonly url: string

  constructor(message: string, options: BiliErrorOptions = {}) {
    super(message, { cause: options.cause })
    this.name = new.target.name
    this.code = options.code ?? 'API_ERROR'
    this.statusCode = options.statusCode
    this.apiCode = options.apiCode
    this.url = options.url ? sanitizeUrl(options.url) : ''
  }
}

export class BiliAPIError extends BiliError {
  constructor(message: string, options: BiliErrorOptions = {}) {
    super(message, { ...options, code: options.code ?? 'API_ERROR' })
  }
}

export class AuthRequiredError extends BiliAPIError {
  constructor(message = '需要登录或 Cookie 已失效', options: BiliErrorOptions = {}) {
    super(message, { ...options, code: 'AUTH_REQUIRED' })
  }
}

export class NotFoundError extends BiliAPIError {
  constructor(message = '资源不存在', options: BiliErrorOptions = {}) {
    super(message, { ...options, code: options.code ?? 'NOT_FOUND' })
  }
}

export class EmojiNotFoundError extends NotFoundError {
  constructor(message = '表情包不存在或返回为空', options: BiliErrorOptions = {}) {
    super(message, { ...options, code: 'EMOJI_NOT_FOUND' })
  }
}

export class DressNotFoundError extends NotFoundError {
  constructor(message = '收藏集不存在或返回为空', options: BiliErrorOptions = {}) {
    super(message, { ...options, code: 'DRESS_NOT_FOUND' })
  }
}

export class NetworkError extends BiliError {
  constructor(message: string, options: BiliErrorOptions = {}) {
    super(message, { ...options, code: 'NETWORK_ERROR' })
  }
}

export class DownloadError extends BiliError {
  constructor(message: string, options: BiliErrorOptions = {}) {
    super(message, { ...options, code: 'DOWNLOAD_ERROR' })
  }
}

export class ValidationError extends BiliError {
  constructor(message: string, options: BiliErrorOptions = {}) {
    super(message, { ...options, code: 'VALIDATION_ERROR' })
  }
}

export class LoginError extends BiliError {
  constructor(message: string, options: BiliErrorOptions = {}) {
    super(message, { ...options, code: 'LOGIN_ERROR' })
  }
}

export class LiveEmojiError extends BiliError {
  constructor(message: string, options: BiliErrorOptions = {}) {
    super(message, { ...options, code: 'LIVE_ERROR' })
  }
}
