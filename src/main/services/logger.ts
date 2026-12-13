import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync
} from 'fs'
import { homedir } from 'os'
import { join } from 'path'
import type { BiliAccount, LogInfo, LogLevel } from '@shared/types'
import { BiliError, redactProxy, sanitizeUrl } from './bili'

const DEFAULT_MAX_FILE_BYTES = 2 * 1024 * 1024
const DEFAULT_MAX_AGE_DAYS = 7
const DEFAULT_MAX_FILES = 5
const MAX_MESSAGE_CHARS = 1000
const MAX_STACK_CHARS = 4000
const LOG_FILE_PREFIX = 'app-'
const LOG_FILE_RE = /^app-\d{4}-\d{2}-\d{2}(?:\.\d+)?\.log$/

export interface AccountIdentitySnapshot {
  mid?: number | null
  name?: string | null
  face?: string | null
  cookie?: string | null
}

export interface LoggerOptions {
  baseDir: string
  maxFileBytes?: number
  maxAgeDays?: number
  maxFiles?: number
  now?: () => Date
  homeDir?: string
  /** 动态提供当前账号信息，用于在落盘前强制清除账号 ID、昵称、头像与 Cookie */
  getAccountIdentity?: () => AccountIdentitySnapshot | null | undefined
}

export type LogFields = Record<string, string | number | boolean | null | undefined>

const REDACTED_KEYS = new Set([
  'cookie',
  'cookies',
  'sessdata',
  'bili_jct',
  'dedeuserid',
  'dedeuserid__ckmd5',
  'sid',
  'buvid3',
  'buvid4',
  'authorization',
  'token',
  'account',
  'mid',
  'uid',
  'uname',
  'username',
  'nickname',
  'face',
  'avatar'
])

const COOKIE_TOKEN_RE =
  /\b(SESSDATA|bili_jct|DedeUserID(?:__ckMd5)?|sid|buvid3|buvid4|ac_time_value|refresh_token)\s*=\s*([^;\s,"'&]+)/gi
const HEADER_SECRET_RE = /\b(Cookie|Set-Cookie|Authorization)\s*:\s*([^\r\n]+)/gi
const ACCOUNT_KV_RE =
  /("(?:mid|uid|uname|username|nickname|account_name|face)"\s*:\s*)(?:"[^"]*"|\d+)|(\b(?:mid|uid|uname|DedeUserID)\s*[=:]\s*)([^\s,;&"'}\]]+)/gi
const PROXY_AUTH_RE = /([a-z][a-z0-9+.-]*:\/\/)([^/\s:@]+):([^/\s@]+)@/gi
const SPACE_URL_RE = /(https?:\/\/space\.bilibili\.com\/)\d+/gi
const HTTP_URL_RE = /https?:\/\/[^\s"'<>)\]]+/gi

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function pad3(n: number): string {
  return String(n).padStart(3, '0')
}

function formatDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

function formatTimestamp(date: Date): string {
  return `${formatDateKey(date)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}.${pad3(date.getMilliseconds())}`
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text
  return `${text.slice(0, maxChars)}...(truncated)`
}

function replaceAllCaseInsensitive(text: string, needle: string, replacement: string): string {
  if (!needle) return text
  return text.replace(new RegExp(escapeRegExp(needle), 'gi'), replacement)
}

function extractCookieValues(rawCookie: string): string[] {
  const out: string[] = []
  for (const part of rawCookie.split(';')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    const val = part.slice(idx + 1).trim()
    if (val.length >= 6) {
      out.push(val)
    }
  }
  return out
}

/**
 * 对任意日志文本做脱敏处理：
 * 1. 移除当前登录账号的 UID / 昵称 / 头像 URL / Cookie 原始值
 * 2. 移除常见 B 站 Cookie 字段、请求头凭证、账号键值与 space.bilibili.com/<uid>
 * 3. 脱敏代理账密与 URL query/fragment
 * 4. 隐藏系统用户主目录路径（避免暴露操作系统用户名）
 */
export function sanitizeLogText(
  raw: string,
  identity?: AccountIdentitySnapshot | null,
  homeDirPath?: string
): string {
  if (!raw) return ''
  let text = raw

  if (identity) {
    if (identity.cookie) {
      const trimmedCookie = identity.cookie.trim()
      if (trimmedCookie.length >= 6) {
        text = text.split(trimmedCookie).join('[REDACTED_COOKIE]')
      }
      for (const val of extractCookieValues(trimmedCookie)) {
        text = text.split(val).join('[REDACTED_COOKIE]')
      }
    }
    if (identity.face) {
      const trimmedFace = identity.face.trim()
      if (trimmedFace) {
        text = text.split(trimmedFace).join('[REDACTED_ACCOUNT]')
        const cleanFace = sanitizeUrl(trimmedFace)
        if (cleanFace) {
          text = text.split(cleanFace).join('[REDACTED_ACCOUNT]')
        }
      }
    }
    if (identity.name) {
      const trimmedName = identity.name.trim()
      if (trimmedName.length >= 2) {
        text = text.split(trimmedName).join('[REDACTED_ACCOUNT]')
      }
    }
    if (typeof identity.mid === 'number' && Number.isInteger(identity.mid) && identity.mid > 0) {
      const midStr = String(identity.mid)
      text = text.replace(new RegExp(`(?<!\\d)${escapeRegExp(midStr)}(?!\\d)`, 'g'), '[REDACTED_UID]')
    }
  }

  text = text.replace(HEADER_SECRET_RE, '$1: [REDACTED]')
  text = text.replace(COOKIE_TOKEN_RE, '$1=[REDACTED]')
  text = text.replace(
    ACCOUNT_KV_RE,
    (_m, jsonPrefix: string | undefined, kvPrefix: string | undefined) => {
      if (jsonPrefix) return `${jsonPrefix}"[REDACTED_ACCOUNT]"`
      if (kvPrefix) return `${kvPrefix}[REDACTED_ACCOUNT]`
      return '[REDACTED_ACCOUNT]'
    }
  )
  text = text.replace(PROXY_AUTH_RE, '$1***:***@')
  text = text.replace(SPACE_URL_RE, '$1[REDACTED_UID]')
  text = text.replace(HTTP_URL_RE, (matched) => {
    const redacted = redactProxy(matched)
    return sanitizeUrl(redacted)
  })

  if (homeDirPath) {
    const normalizedHome = homeDirPath.replace(/[\\/]+$/, '')
    if (normalizedHome) {
      text = replaceAllCaseInsensitive(text, normalizedHome, '~')
      const slashHome = normalizedHome.replace(/\\/g, '/')
      if (slashHome !== normalizedHome) {
        text = replaceAllCaseInsensitive(text, slashHome, '~')
      }
    }
  }

  return text
}

function formatFieldValue(
  key: string,
  val: string | number | boolean,
  identity?: AccountIdentitySnapshot | null,
  homeDirPath?: string
): string {
  const lowerKey = key.toLowerCase()
  if (REDACTED_KEYS.has(lowerKey)) {
    return '[REDACTED]'
  }
  if (typeof val === 'number' || typeof val === 'boolean') {
    return String(val)
  }
  const clean = sanitizeLogText(val, identity, homeDirPath).replace(/\r?\n/g, ' ').trim()
  if (!clean) return '""'
  if (/[\s"=]/.test(clean)) {
    return JSON.stringify(clean)
  }
  return clean
}

export function extractAccountIdentity(
  account: BiliAccount | null | undefined,
  cookie?: string
): AccountIdentitySnapshot {
  return {
    mid: account?.mid ?? null,
    name: account?.name ?? null,
    face: account?.face ?? null,
    cookie: cookie ?? null
  }
}

export interface ParsedLogEntry {
  level: LogLevel
  lines: string[]
}

const LOG_ENTRY_HEAD_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3} \[(INFO|WARN|ERROR)\] /

function parseLogEntries(content: string): ParsedLogEntry[] {
  const entries: ParsedLogEntry[] = []
  let current: ParsedLogEntry | null = null

  for (const rawLine of content.split(/\r?\n/)) {
    if (!rawLine) continue
    const match = LOG_ENTRY_HEAD_RE.exec(rawLine)
    if (match) {
      const level = match[1].toLowerCase() as LogLevel
      current = { level, lines: [rawLine] }
      entries.push(current)
    } else if (current) {
      current.lines.push(rawLine)
    }
  }
  return entries
}

function selectRecentEntries(
  entries: ParsedLogEntry[],
  maxEntries: number,
  maxLines: number
): { selected: ParsedLogEntry[]; omittedCount: number } {
  const picked: ParsedLogEntry[] = []
  let usedLines = 0

  // 从最新一条往前挑，保证整条（头行 + 堆栈）不被腰斩
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    if (picked.length >= maxEntries) break
    const entry = entries[i]
    if (picked.length > 0 && usedLines + entry.lines.length > maxLines) {
      break
    }
    picked.push(entry)
    usedLines += entry.lines.length
  }

  picked.reverse()
  return {
    selected: picked,
    omittedCount: Math.max(0, entries.length - picked.length)
  }
}

export interface DiagnosticSummaryOptions {
  appName: string
  appVersion: string
  platform: string
  arch: string
  electronVersion: string
  chromeVersion: string
  nodeVersion: string
  proxyMode: string
  hasCookie: boolean
  maxEntries?: number
  maxLines?: number
}

/**
 * 全局轻量日志服务：
 * - 写入 %APPDATA%/biliEmojiDD/logs/app-YYYY-MM-DD.log
 * - 按体积自动切分，启动时按天数与数量自动清理旧日志
 * - 强制执行账号与凭证脱敏，禁止将用户 ID、昵称、头像、Cookie 落盘
 */
export class AppLogger {
  readonly logDir: string
  private readonly maxFileBytes: number
  private readonly maxAgeDays: number
  private readonly maxFiles: number
  private readonly now: () => Date
  private readonly homeDirPath: string
  private readonly getAccountIdentity?: () => AccountIdentitySnapshot | null | undefined

  constructor(options: LoggerOptions) {
    this.logDir = join(options.baseDir, 'logs')
    this.maxFileBytes = options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES
    this.maxAgeDays = options.maxAgeDays ?? DEFAULT_MAX_AGE_DAYS
    this.maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES
    this.now = options.now ?? (() => new Date())
    this.homeDirPath = options.homeDir ?? homedir()
    this.getAccountIdentity = options.getAccountIdentity

    this.ensureDir()
    this.cleanupOldLogs()
  }

  private ensureDir(): void {
    try {
      mkdirSync(this.logDir, { recursive: true })
    } catch {
      // 日志目录创建失败时静默降级，不阻塞主流程
    }
  }

  private currentIdentity(): AccountIdentitySnapshot | null {
    try {
      return this.getAccountIdentity?.() ?? null
    } catch {
      return null
    }
  }

  private resolveLogFile(date: Date): string {
    return join(this.logDir, `${LOG_FILE_PREFIX}${formatDateKey(date)}.log`)
  }

  private rotateIfNeeded(filePath: string): boolean {
    try {
      if (!existsSync(filePath)) return false
      const size = statSync(filePath).size
      if (size < this.maxFileBytes) return false

      // 寻找下一个可用序号，避免覆盖已有切分文件
      const base = filePath.slice(0, -'.log'.length)
      let idx = 1
      while (existsSync(`${base}.${idx}.log`) && idx < 20) {
        idx += 1
      }
      renameSync(filePath, `${base}.${idx}.log`)
      return true
    } catch {
      // 忽略轮转失败
      return false
    }
  }

  cleanupOldLogs(): void {
    try {
      if (!existsSync(this.logDir)) return
      const nowMs = this.now().getTime()
      const maxAgeMs = this.maxAgeDays * 24 * 60 * 60 * 1000

      const entries = readdirSync(this.logDir)
        .filter((name) => LOG_FILE_RE.test(name))
        .map((name) => {
          const fullPath = join(this.logDir, name)
          try {
            const st = statSync(fullPath)
            return { name, fullPath, mtimeMs: st.mtimeMs, size: st.size }
          } catch {
            return null
          }
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .sort((a, b) => b.mtimeMs - a.mtimeMs)

      entries.forEach((entry, index) => {
        const expired = nowMs - entry.mtimeMs > maxAgeMs
        const overflow = index >= this.maxFiles
        if (expired || overflow) {
          try {
            unlinkSync(entry.fullPath)
          } catch {
            // ignore unlink error
          }
        }
      })
    } catch {
      // ignore cleanup failure
    }
  }

  private writeEntry(
    level: LogLevel,
    scope: string,
    message: string,
    fields?: LogFields,
    stack?: string
  ): void {
    try {
      this.ensureDir()
      const date = this.now()
      const identity = this.currentIdentity()
      const safeMsg = truncateText(
        sanitizeLogText(message, identity, this.homeDirPath).replace(/\r?\n/g, ' ').trim(),
        MAX_MESSAGE_CHARS
      )

      const parts: string[] = [
        formatTimestamp(date),
        `[${level.toUpperCase()}]`,
        `[${scope}]`
      ]

      if (fields) {
        for (const [key, val] of Object.entries(fields)) {
          if (val === undefined || val === null || val === '') continue
          parts.push(`${key}=${formatFieldValue(key, val, identity, this.homeDirPath)}`)
        }
      }

      if (safeMsg) {
        parts.push(`msg=${JSON.stringify(safeMsg)}`)
      }

      let line = `${parts.join(' ')}\n`
      if (stack) {
        const safeStack = truncateText(
          sanitizeLogText(stack, identity, this.homeDirPath).trim(),
          MAX_STACK_CHARS
        )
        if (safeStack) {
          const indented = safeStack
            .split(/\r?\n/)
            .map((l) => `  ${l}`)
            .join('\n')
          line += `${indented}\n`
        }
      }

      const filePath = this.resolveLogFile(date)
      const rotated = this.rotateIfNeeded(filePath)
      appendFileSync(filePath, line, 'utf8')
      if (rotated) {
        this.cleanupOldLogs()
      }
    } catch {
      // 日志写入永远不能导致业务异常
    }
  }

  info(scope: string, message: string, fields?: LogFields): void {
    this.writeEntry('info', scope, message, fields)
  }

  warn(scope: string, message: string, fields?: LogFields): void {
    this.writeEntry('warn', scope, message, fields)
  }

  error(scope: string, message: string, err?: unknown, fields?: LogFields): void {
    const merged: LogFields = { ...fields }
    let stack: string | undefined
    let detailMsg = message

    if (err instanceof BiliError) {
      merged.code = merged.code ?? err.code
      if (err.statusCode !== undefined) merged.statusCode = err.statusCode
      if (err.apiCode !== undefined) merged.apiCode = err.apiCode
      if (err.url) merged.url = err.url
      detailMsg = detailMsg ? `${detailMsg}: ${err.message}` : err.message
      stack = err.stack
    } else if (err instanceof Error) {
      merged.errName = merged.errName ?? err.name
      detailMsg = detailMsg ? `${detailMsg}: ${err.message}` : err.message
      stack = err.stack
    } else if (err !== undefined && err !== null) {
      detailMsg = detailMsg ? `${detailMsg}: ${String(err)}` : String(err)
    }

    this.writeEntry('error', scope, detailMsg, merged, stack)
  }

  infoStats(): LogInfo {
    try {
      if (!existsSync(this.logDir)) {
        return {
          dir: this.logDir,
          fileCount: 0,
          totalBytes: 0,
          latestFile: null,
          errorCount: 0,
          warnCount: 0
        }
      }
      const files = readdirSync(this.logDir)
        .filter((name) => LOG_FILE_RE.test(name))
        .map((name) => {
          const fullPath = join(this.logDir, name)
          try {
            const st = statSync(fullPath)
            return { fullPath, mtimeMs: st.mtimeMs, size: st.size }
          } catch {
            return null
          }
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .sort((a, b) => b.mtimeMs - a.mtimeMs)

      let totalBytes = 0
      let errorCount = 0
      let warnCount = 0
      for (const file of files) {
        totalBytes += file.size
        try {
          const content = readFileSync(file.fullPath, 'utf8')
          for (const line of content.split(/\r?\n/)) {
            if (line.includes(' [ERROR] ')) errorCount += 1
            else if (line.includes(' [WARN] ')) warnCount += 1
          }
        } catch {
          // ignore unreadable log file
        }
      }

      return {
        dir: this.logDir,
        fileCount: files.length,
        totalBytes,
        latestFile: files[0]?.fullPath ?? null,
        errorCount,
        warnCount
      }
    } catch {
      return {
        dir: this.logDir,
        fileCount: 0,
        totalBytes: 0,
        latestFile: null,
        errorCount: 0,
        warnCount: 0
      }
    }
  }

  /**
   * 按完整日志条目读取最近日志（头行 + 堆栈作为整体，不从堆栈中间截断）：
   * - 存在 WARN/ERROR 时，优先提取最近的异常条目
   * - 无异常时，返回最近的 INFO 启动/退出记录
   */
  readRecentDiagnosticEntries(
    maxEntries = 15,
    maxLines = 100
  ): { lines: string[]; omittedIssues: number } {
    try {
      if (!existsSync(this.logDir)) return { lines: [], omittedIssues: 0 }
      const files = readdirSync(this.logDir)
        .filter((name) => LOG_FILE_RE.test(name))
        .map((name) => {
          const fullPath = join(this.logDir, name)
          try {
            return { fullPath, mtimeMs: statSync(fullPath).mtimeMs }
          } catch {
            return null
          }
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .sort((a, b) => b.mtimeMs - a.mtimeMs)
        .slice(0, 2)

      const allEntries: ParsedLogEntry[] = []
      // 从旧到新拼接最近两份文件，保持时间顺序
      for (const file of files.reverse()) {
        const content = readFileSync(file.fullPath, 'utf8')
        allEntries.push(...parseLogEntries(content))
      }

      if (allEntries.length === 0) return { lines: [], omittedIssues: 0 }

      const issueEntries = allEntries.filter((e) => e.level === 'error' || e.level === 'warn')
      if (issueEntries.length > 0) {
        const { selected, omittedCount } = selectRecentEntries(issueEntries, maxEntries, maxLines)
        return {
          lines: selected.flatMap((e) => e.lines),
          omittedIssues: omittedCount
        }
      }

      const { selected } = selectRecentEntries(allEntries, Math.min(maxEntries, 5), maxLines)
      return {
        lines: selected.flatMap((e) => e.lines),
        omittedIssues: 0
      }
    } catch {
      return { lines: [], omittedIssues: 0 }
    }
  }

  /**
   * 生成可直接粘贴到 GitHub Issue 的脱敏诊断报告（不含任何账号 ID、昵称或 Cookie）。
   */
  buildDiagnosticReport(options: DiagnosticSummaryOptions): string {
    const { lines, omittedIssues } = this.readRecentDiagnosticEntries(
      options.maxEntries ?? 15,
      options.maxLines ?? 100
    )
    const identity = this.currentIdentity()
    const sanitizedLines = lines.map((line) =>
      sanitizeLogText(line, identity, this.homeDirPath)
    )

    const header = [
      `### ${options.appName} 诊断信息`,
      `- Version: v${options.appVersion}`,
      `- OS: ${options.platform} (${options.arch})`,
      `- Runtime: Electron ${options.electronVersion} / Chromium ${options.chromeVersion} / Node ${options.nodeVersion}`,
      `- Proxy Mode: ${options.proxyMode}`,
      `- Auth Status: ${options.hasCookie ? 'logged_in' : 'anonymous'}`
    ].join('\n')

    const bodyParts: string[] = []
    if (omittedIssues > 0) {
      bodyParts.push(
        `... (省略更早的 ${omittedIssues} 条异常记录，如需完整排查请附带日志目录中的 .log 文件)`
      )
    }
    if (sanitizedLines.length > 0) {
      bodyParts.push(...sanitizedLines)
    } else {
      bodyParts.push('(暂无异常或运行日志)')
    }

    return `${header}\n\n\`\`\`log\n${bodyParts.join('\n')}\n\`\`\``
  }
}
