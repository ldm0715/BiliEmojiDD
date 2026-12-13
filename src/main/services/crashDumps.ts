import { existsSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'fs'
import { readFile } from 'fs/promises'
import { join } from 'path'
import type { LogFields } from './logger'

const MDMP_SIGNATURE = 0x504d444d
const STREAM_MODULE_LIST = 4
const STREAM_EXCEPTION = 6
const MODULE_ENTRY_SIZE = 108
const EXCEPTION_ACCESS_VIOLATION = 0xc0000005
const MAX_PARSE_BYTES = 512 * 1024 * 1024
const DEFAULT_KEEP_FILES = 5
const DEFAULT_MAX_AGE_DAYS = 7
const STATE_FILE_NAME = 'crash_reported.json'

export interface MinidumpSummary {
  /** 崩溃进程类型，如 browser / gpu-process / utility */
  processType?: string
  /** 崩溃时的 Electron 版本 */
  version?: string
  exceptionCode?: number
  /** 访问违例的操作类型 */
  accessType?: 'read' | 'write' | 'execute'
  accessAddress?: bigint
  exceptionAddress?: bigint
  /** 崩溃地址所在模块的文件名（不含路径） */
  moduleName?: string
  moduleOffset?: bigint
}

interface CrashLogger {
  error(scope: string, message: string, err?: unknown, fields?: LogFields): void
  warn(scope: string, message: string, fields?: LogFields): void
}

export interface CrashDumpOptions {
  dumpRoot: string
  stateDir: string
  logger: CrashLogger
  keepFiles?: number
  maxAgeDays?: number
  now?: () => number
}

interface DumpFile {
  name: string
  path: string
  mtimeMs: number
}

function hex(value: number | bigint): string {
  return `0x${value.toString(16)}`
}

/**
 * 读取 Crashpad 写入的字符串注解：键为带长度前缀的 UTF-8 字符串，按 4 字节对齐后紧跟带长度前缀的值。
 */
function findAnnotation(buf: Buffer, key: string, validate: (v: string) => boolean): string | undefined {
  const keyBytes = Buffer.from(key, 'utf8')
  const pattern = Buffer.alloc(4 + keyBytes.length + 1)
  pattern.writeUInt32LE(keyBytes.length, 0)
  keyBytes.copy(pattern, 4)
  let from = 0
  while (from < buf.length) {
    const idx = buf.indexOf(pattern, from)
    if (idx < 0) return undefined
    from = idx + 1
    const valueAt = (idx + pattern.length + 3) & ~3
    if (valueAt + 4 > buf.length) continue
    const len = buf.readUInt32LE(valueAt)
    if (len === 0 || len > 64 || valueAt + 4 + len > buf.length) continue
    const value = buf.toString('utf8', valueAt + 4, valueAt + 4 + len)
    if (validate(value)) return value
  }
  return undefined
}

function readModuleName(buf: Buffer, rva: number): string | undefined {
  if (rva + 4 > buf.length) return undefined
  const len = buf.readUInt32LE(rva)
  if (rva + 4 + len > buf.length) return undefined
  const full = buf.toString('utf16le', rva + 4, rva + 4 + len)
  const parts = full.split(/[\\/]/)
  return parts[parts.length - 1] || undefined
}

/**
 * 解析 minidump 的异常记录、崩溃模块与进程注解，仅返回不含隐私的摘要信息。
 */
export function parseMinidumpSummary(buf: Buffer): MinidumpSummary | null {
  if (buf.length < 32 || buf.readUInt32LE(0) !== MDMP_SIGNATURE) return null
  const streamCount = buf.readUInt32LE(8)
  const dirRva = buf.readUInt32LE(12)
  const summary: MinidumpSummary = {}
  let moduleList: { rva: number; size: number } | null = null

  for (let i = 0; i < streamCount; i += 1) {
    const at = dirRva + i * 12
    if (at + 12 > buf.length) break
    const type = buf.readUInt32LE(at)
    const size = buf.readUInt32LE(at + 4)
    const rva = buf.readUInt32LE(at + 8)
    if (rva + size > buf.length) continue

    if (type === STREAM_EXCEPTION && size >= 56) {
      summary.exceptionCode = buf.readUInt32LE(rva + 8)
      summary.exceptionAddress = buf.readBigUInt64LE(rva + 24)
      const paramCount = buf.readUInt32LE(rva + 32)
      if (summary.exceptionCode === EXCEPTION_ACCESS_VIOLATION && paramCount >= 2) {
        const op = buf.readBigUInt64LE(rva + 40)
        summary.accessType = op === 1n ? 'write' : op === 8n ? 'execute' : 'read'
        summary.accessAddress = buf.readBigUInt64LE(rva + 48)
      }
    } else if (type === STREAM_MODULE_LIST && size >= 4) {
      moduleList = { rva, size }
    }
  }

  if (moduleList && summary.exceptionAddress !== undefined) {
    const count = buf.readUInt32LE(moduleList.rva)
    for (let i = 0; i < count; i += 1) {
      const at = moduleList.rva + 4 + i * MODULE_ENTRY_SIZE
      if (at + MODULE_ENTRY_SIZE > buf.length) break
      const base = buf.readBigUInt64LE(at)
      const size = BigInt(buf.readUInt32LE(at + 8))
      if (summary.exceptionAddress >= base && summary.exceptionAddress < base + size) {
        summary.moduleName = readModuleName(buf, buf.readUInt32LE(at + 20))
        summary.moduleOffset = summary.exceptionAddress - base
        break
      }
    }
  }

  summary.processType = findAnnotation(buf, 'ptype', (v) => /^[a-z][a-z0-9-]*$/.test(v))
  summary.version = findAnnotation(buf, 'ver', (v) => /^\d+\.\d+\.\d+/.test(v))
  return summary
}

/**
 * 将摘要转换为日志字段，地址统一为十六进制字符串。
 */
export function summaryToFields(summary: MinidumpSummary): LogFields {
  const fields: LogFields = {}
  if (summary.processType) fields.ptype = summary.processType
  if (summary.exceptionCode !== undefined) fields.code = hex(summary.exceptionCode)
  if (summary.accessType) fields.access = summary.accessType
  if (summary.accessAddress !== undefined) fields.addr = hex(summary.accessAddress)
  if (summary.moduleName) fields.module = summary.moduleName
  if (summary.moduleOffset !== undefined) fields.offset = hex(summary.moduleOffset)
  if (summary.version) fields.electron = summary.version
  return fields
}

function listDumpFiles(root: string): DumpFile[] {
  const found: DumpFile[] = []
  const walk = (dir: string): void => {
    let names: string[]
    try {
      names = readdirSync(dir)
    } catch {
      return
    }
    for (const name of names) {
      const full = join(dir, name)
      try {
        const st = statSync(full)
        if (st.isDirectory()) walk(full)
        else if (name.endsWith('.dmp')) found.push({ name, path: full, mtimeMs: st.mtimeMs })
      } catch {
        // ignore
      }
    }
  }
  if (existsSync(root)) walk(root)
  return found.sort((a, b) => b.mtimeMs - a.mtimeMs)
}

function loadReported(stateFile: string): Set<string> {
  try {
    const parsed = JSON.parse(readFileSync(stateFile, 'utf8'))
    return new Set(Array.isArray(parsed) ? parsed.filter((n) => typeof n === 'string') : [])
  } catch {
    return new Set()
  }
}

/**
 * 处理上次运行遗留的崩溃转储：
 * - 对未上报过的 dump 解析摘要并写入 ERROR 日志，每个 dump 只上报一次
 * - 仅保留最近若干个且未过期的 dump，其余删除
 */
export async function processCrashDumps(options: CrashDumpOptions): Promise<void> {
  const keep = options.keepFiles ?? DEFAULT_KEEP_FILES
  const maxAgeMs = (options.maxAgeDays ?? DEFAULT_MAX_AGE_DAYS) * 24 * 3600 * 1000
  const now = options.now?.() ?? Date.now()
  const stateFile = join(options.stateDir, STATE_FILE_NAME)
  const reported = loadReported(stateFile)
  const dumps = listDumpFiles(options.dumpRoot)

  const kept: DumpFile[] = []
  dumps.forEach((dump, index) => {
    if (index >= keep || now - dump.mtimeMs > maxAgeMs) {
      try {
        unlinkSync(dump.path)
      } catch {
        // ignore
      }
    } else {
      kept.push(dump)
    }
  })

  for (const dump of kept) {
    if (reported.has(dump.name)) continue
    const base: LogFields = { dump: dump.name, at: new Date(dump.mtimeMs).toISOString() }
    try {
      const st = statSync(dump.path)
      const summary =
        st.size <= MAX_PARSE_BYTES ? parseMinidumpSummary(await readFile(dump.path)) : null
      if (summary) {
        options.logger.error('main:crash', '上次运行发生原生崩溃', undefined, {
          ...base,
          ...summaryToFields(summary)
        })
      } else {
        options.logger.warn('main:crash', '检测到无法解析的崩溃转储', base)
      }
    } catch {
      options.logger.warn('main:crash', '读取崩溃转储失败', base)
    }
    reported.add(dump.name)
  }

  const keptNames = new Set(kept.map((d) => d.name))
  try {
    writeFileSync(stateFile, JSON.stringify([...reported].filter((n) => keptNames.has(n))), 'utf8')
  } catch {
    // ignore
  }
}
