import { Agent, ProxyAgent, Socks5ProxyAgent, type Dispatcher } from 'undici'
import { ValidationError } from './errors'

export const PROXY_PLACEHOLDER = 'http://127.0.0.1:7890'

const SUPPORTED_HTTP_SCHEMES = new Set(['http:', 'https:'])
const SUPPORTED_SOCKS_SCHEMES = new Set(['socks5:', 'socks5h:'])

/**
 * 规范化代理地址：去首尾空白，无 scheme 时默认补 http://；空串原样返回
 */
export function normalizeProxy(text: string): string {
  const trimmed = (text ?? '').trim()
  if (!trimmed) return ''
  return trimmed.includes('://') ? trimmed : `http://${trimmed}`
}

/**
 * 校验代理地址是否合法（拒绝内部空格与不支持的协议）
 */
export function validateProxy(text: string): string {
  const normalized = normalizeProxy(text)
  if (!normalized) return ''
  if (/\s/.test(normalized)) {
    throw new ValidationError('代理地址不能包含空格')
  }
  let parsed: URL
  try {
    parsed = new URL(normalized)
  } catch {
    throw new ValidationError('代理地址格式无效')
  }
  if (!SUPPORTED_HTTP_SCHEMES.has(parsed.protocol) && !SUPPORTED_SOCKS_SCHEMES.has(parsed.protocol)) {
    throw new ValidationError(`不支持的代理协议：${parsed.protocol}（仅支持 http/https/socks5/socks5h）`)
  }
  if (!parsed.hostname) {
    throw new ValidationError('代理地址缺少主机名')
  }
  return normalized
}

/**
 * 密码打码（按最后一个 @ 切分认证段，兼容密码中含 @ 的情况）
 */
export function redactProxy(text: string): string {
  const address = normalizeProxy(text)
  if (!address) return ''
  const sepIdx = address.indexOf('://')
  if (sepIdx === -1) return address
  const scheme = address.slice(0, sepIdx)
  const rest = address.slice(sepIdx + 3)
  const atIdx = rest.lastIndexOf('@')
  if (atIdx === -1) return address
  const auth = rest.slice(0, atIdx)
  const host = rest.slice(atIdx + 1)
  const colonIdx = auth.indexOf(':')
  if (colonIdx === -1) {
    return `${scheme}://${auth}@${host}`
  }
  const username = auth.slice(0, colonIdx)
  return `${scheme}://${username}:***@${host}`
}

/**
 * 解析 Chromium session.resolveProxy() 返回的 PAC 风格字符串
 * 例如："PROXY 127.0.0.1:7890; DIRECT" -> "http://127.0.0.1:7890"
 *       "SOCKS5 127.0.0.1:7891"       -> "socks5://127.0.0.1:7891"
 *       "DIRECT"                      -> ""
 */
export function parseChromiumProxyResult(pacResult: string): string {
  const parts = (pacResult ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)

  for (const entry of parts) {
    if (/^DIRECT$/i.test(entry)) {
      return ''
    }
    const match = /^([A-Z0-9]+)\s+(\S+)$/i.exec(entry)
    if (!match) continue
    const kind = match[1].toUpperCase()
    const target = match[2]

    if (kind === 'PROXY' || kind === 'HTTP') {
      return target.includes('://') ? target : `http://${target}`
    }
    if (kind === 'HTTPS') {
      return target.includes('://') ? target : `https://${target}`
    }
    if (kind === 'SOCKS5' || kind === 'SOCKS' || kind === 'SOCKS4') {
      return target.includes('://') ? target : `socks5://${target}`
    }
  }
  return ''
}

/**
 * 构造 undici Dispatcher：
 * - 空地址返回直连 Agent（不读环境变量与系统代理）
 * - http/https 返回 ProxyAgent
 * - socks5/socks5h 返回 Socks5ProxyAgent
 */
export function createDispatcher(proxyUrl?: string): Dispatcher {
  const normalized = validateProxy(proxyUrl ?? '')
  if (!normalized) {
    return new Agent()
  }
  const parsed = new URL(normalized)
  if (SUPPORTED_HTTP_SCHEMES.has(parsed.protocol)) {
    return new ProxyAgent(normalized)
  }
  // undici Socks5ProxyAgent 仅认 socks5:// 协议头
  const socksUri = normalized.replace(/^socks5h:\/\//i, 'socks5://')
  return new Socks5ProxyAgent(socksUri)
}
