import type { BiliAccount, QrCodeInfo, QrLoginState, QrPollResult } from '@shared/types'
import { BILI_REFERER, BiliClient, type BiliClientOptions } from './client'
import { LoginError } from './errors'
import { normalizeHdSlbUrl } from './models'

export const QRCODE_GENERATE_URL =
  'https://passport.bilibili.com/x/passport-login/web/qrcode/generate'
export const QRCODE_POLL_URL = 'https://passport.bilibili.com/x/passport-login/web/qrcode/poll'
export const NAV_URL = 'https://api.bilibili.com/x/web-interface/nav'

export const QRCODE_TTL_SECONDS = 180

const COOKIE_FIELDS = ['SESSDATA', 'bili_jct', 'DedeUserID', 'DedeUserID__ckMd5', 'sid'] as const

const STATE_BY_CODE: Record<number, QrLoginState> = {
  0: 'confirmed',
  86038: 'expired',
  86090: 'scanned',
  86101: 'waiting'
}

export interface LoginOptions extends BiliClientOptions {
  client?: BiliClient
}

async function withLoginClient<T>(
  opts: LoginOptions,
  fn: (client: BiliClient) => Promise<T>
): Promise<T> {
  if (opts.client) {
    return fn(opts.client)
  }
  const client = new BiliClient({
    ...opts,
    timeoutMs: opts.timeoutMs ?? 10_000,
    referer: opts.referer ?? BILI_REFERER
  })
  try {
    return await fn(client)
  } finally {
    await client.close()
  }
}

/**
 * 将 poll 响应的 data.code 映射为扫码状态；未知码或缺失一律按 expired 处理
 */
export function parsePollState(data: Record<string, unknown>): QrLoginState {
  const code = data.code
  if (typeof code === 'number' && code in STATE_BY_CODE) {
    return STATE_BY_CODE[code]
  }
  return 'expired'
}

/**
 * 主路径：从响应的 Set-Cookie 头提取已知认证字段
 */
export function extractCookieFromSetHeaders(setCookies: string[]): Record<string, string> {
  const found: Record<string, string> = {}
  const allowed = new Set<string>(COOKIE_FIELDS)
  for (const header of setCookies) {
    const firstPart = header.split(';', 1)[0]?.trim()
    if (!firstPart) continue
    const eqIdx = firstPart.indexOf('=')
    if (eqIdx <= 0) continue
    const name = firstPart.slice(0, eqIdx).trim()
    const value = firstPart.slice(eqIdx + 1).trim()
    if (allowed.has(name) && value) {
      found[name] = value
    }
  }
  return found
}

/**
 * 兜底路径：从登录成功响应的 crossDomain URL query 提取 Cookie（刻意不做 URL 解码）
 */
export function extractCookieFromCrossDomain(data: Record<string, unknown>): Record<string, string> {
  const rawUrl = typeof data.url === 'string' ? data.url : ''
  const qIdx = rawUrl.indexOf('?')
  if (qIdx === -1) return {}
  const query = rawUrl.slice(qIdx + 1).split('#', 1)[0]
  if (!query) return {}

  const rawMap: Record<string, string> = {}
  for (const pair of query.split('&')) {
    const eqIdx = pair.indexOf('=')
    if (eqIdx <= 0) continue
    const name = pair.slice(0, eqIdx)
    const value = pair.slice(eqIdx + 1)
    if (value) {
      rawMap[name] = value
    }
  }

  const found: Record<string, string> = {}
  for (const field of COOKIE_FIELDS) {
    if (rawMap[field]) {
      found[field] = rawMap[field]
    }
  }
  return found
}

/**
 * 按固定字段顺序拼接为 Cookie 请求头字符串
 */
export function joinCookieFields(fields: Record<string, string>): string {
  const parts: string[] = []
  for (const name of COOKIE_FIELDS) {
    const val = fields[name]
    if (val) {
      parts.push(`${name}=${val}`)
    }
  }
  return parts.join('; ')
}

/**
 * 申请 Web 端登录二维码（有效期 180 秒）
 */
export async function generateQrCode(opts: LoginOptions = {}): Promise<QrCodeInfo> {
  return withLoginClient(opts, async (client) => {
    const { data: payload } = await client.getJsonRaw(QRCODE_GENERATE_URL)
    if (payload.code !== 0) {
      const msg = typeof payload.message === 'string' && payload.message ? payload.message : '未知错误'
      throw new LoginError(`申请二维码失败：${msg}`, { url: QRCODE_GENERATE_URL })
    }
    const data = (payload.data ?? {}) as Record<string, unknown>
    const url = typeof data.url === 'string' ? data.url : ''
    const key = typeof data.qrcode_key === 'string' ? data.qrcode_key : ''
    if (!url || !key) {
      throw new LoginError('申请二维码失败：接口没有返回二维码内容', { url: QRCODE_GENERATE_URL })
    }
    return {
      url,
      key,
      ttlSeconds: QRCODE_TTL_SECONDS
    }
  })
}

/**
 * 轮询一次扫码状态；仅 confirmed 时返回非空 cookie
 */
export async function pollQrCode(key: string, opts: LoginOptions = {}): Promise<QrPollResult> {
  if (!key.trim()) {
    throw new LoginError('二维码密钥为空', { url: QRCODE_POLL_URL })
  }
  return withLoginClient(opts, async (client) => {
    const { data: payload, setCookies } = await client.getJsonRaw(QRCODE_POLL_URL, {
      params: { qrcode_key: key }
    })
    const data = (payload.data ?? {}) as Record<string, unknown>
    const state = parsePollState(data)
    if (state !== 'confirmed') {
      return { state, cookie: '' }
    }

    const fromHeaders = extractCookieFromSetHeaders(setCookies)
    const fields =
      Object.keys(fromHeaders).length > 0 ? fromHeaders : extractCookieFromCrossDomain(data)
    const cookie = joinCookieFields(fields)
    if (!cookie) {
      throw new LoginError('登录成功，但未能从响应中提取 Cookie', { url: QRCODE_POLL_URL })
    }
    return { state, cookie }
  })
}

/**
 * 通过 /x/web-interface/nav 获取当前 Cookie 对应的账号信息；未登录返回 null
 */
export async function fetchAccount(
  cookie: string,
  opts: LoginOptions = {}
): Promise<BiliAccount | null> {
  const trimmed = (cookie ?? '').trim()
  if (!trimmed) return null

  return withLoginClient(opts, async (client) => {
    const { data: payload } = await client.getJsonRaw(NAV_URL, { cookie: trimmed })
    const data = (payload.data ?? {}) as Record<string, unknown>
    if (!data.isLogin) {
      return null
    }
    const name = typeof data.uname === 'string' ? data.uname.trim() : ''
    if (!name) {
      return null
    }
    const mid = typeof data.mid === 'number' && Number.isInteger(data.mid) ? data.mid : 0
    const face = typeof data.face === 'string' ? normalizeHdSlbUrl(data.face.trim()) : ''
    return { mid, name, face }
  })
}
