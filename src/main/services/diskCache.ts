import { createHash } from 'crypto'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  utimesSync,
  writeFileSync
} from 'fs'
import { mkdir, readdir, readFile, rename, stat, unlink, utimes, writeFile } from 'fs/promises'
import { join } from 'path'

export interface DiskCacheOptions {
  dir: string
  /** 返回当前允许的最大字节数（动态读取设置项） */
  maxBytes: () => number
  /** 读命中时是否刷新 mtime 以维护 LRU；按 TTL 过期的接口缓存设为 false */
  touchOnRead?: boolean
  /** 异步写入时的 LRU 淘汰节流窗口（毫秒），避免高并发图片写入反复全量扫描目录 */
  evictDebounceMs?: number
}

const TOUCH_THROTTLE_MS = 60_000
const EVICT_BATCH_WRITES = 24

function keyToFilename(key: string): string {
  return createHash('sha256').update(key).digest('hex')
}

/**
 * 通用磁盘缓存：
 * - 无索引文件，直接用 sha256(key) 命名，mtime 充当 LRU / TTL 时间戳
 * - 写入采用 .part + rename 原子落盘
 * - 所有 I/O 异常静默兜底，绝不带崩主流程
 */
export class DiskCache {
  readonly dir: string
  private readonly getMaxBytes: () => number
  private readonly touchOnRead: boolean
  private readonly evictDebounceMs: number
  private evictTimer: NodeJS.Timeout | null = null
  private evicting = false
  private writesSinceEvict = 0

  constructor(options: DiskCacheOptions) {
    this.dir = options.dir
    this.getMaxBytes = options.maxBytes
    this.touchOnRead = options.touchOnRead ?? true
    this.evictDebounceMs = options.evictDebounceMs ?? 0
  }

  private pathFor(key: string): string {
    return join(this.dir, keyToFilename(key))
  }

  get(key: string, maxAgeMs?: number): Buffer | null {
    const filePath = this.pathFor(key)
    try {
      if (!existsSync(filePath)) return null
      const st = statSync(filePath)
      if (!st.isFile()) return null

      if (maxAgeMs !== undefined && Date.now() - st.mtimeMs > maxAgeMs) {
        this.remove(key)
        return null
      }

      const data = readFileSync(filePath)
      if (this.touchOnRead) {
        const now = new Date()
        try {
          utimesSync(filePath, now, now)
        } catch {
          // 忽略刷新 mtime 失败
        }
      }
      return data
    } catch {
      return null
    }
  }

  async getAsync(key: string, maxAgeMs?: number): Promise<Buffer | null> {
    const filePath = this.pathFor(key)
    try {
      const st = await stat(filePath)
      if (!st.isFile()) return null

      const nowMs = Date.now()
      if (maxAgeMs !== undefined && nowMs - st.mtimeMs > maxAgeMs) {
        await unlink(filePath).catch(() => undefined)
        return null
      }

      const data = await readFile(filePath)
      if (this.touchOnRead && nowMs - st.mtimeMs > TOUCH_THROTTLE_MS) {
        const now = new Date(nowMs)
        void utimes(filePath, now, now).catch(() => undefined)
      }
      return data
    } catch {
      return null
    }
  }

  async putAsync(key: string, data: Buffer): Promise<void> {
    const filePath = this.pathFor(key)
    const rand = Math.random().toString(36).slice(2, 8)
    const partPath = `${filePath}.${process.pid}.${Date.now()}.${rand}.part`
    try {
      await mkdir(this.dir, { recursive: true })
      await writeFile(partPath, data)
      await rename(partPath, filePath)
      this.scheduleAsyncEvict()
    } catch {
      await unlink(partPath).catch(() => undefined)
    }
  }

  private scheduleAsyncEvict(): void {
    if (this.evictDebounceMs <= 0) {
      void this.evictIfNeededAsync()
      return
    }
    this.writesSinceEvict += 1
    if (this.writesSinceEvict >= EVICT_BATCH_WRITES) {
      this.writesSinceEvict = 0
      if (this.evictTimer) {
        clearTimeout(this.evictTimer)
        this.evictTimer = null
      }
      void this.evictIfNeededAsync()
      return
    }
    if (this.evictTimer) return
    this.evictTimer = setTimeout(() => {
      this.evictTimer = null
      this.writesSinceEvict = 0
      void this.evictIfNeededAsync()
    }, this.evictDebounceMs)
  }

  private async evictIfNeededAsync(): Promise<void> {
    if (this.evicting) return
    const limit = this.getMaxBytes()
    if (limit <= 0) return

    this.evicting = true
    try {
      const names = await readdir(this.dir)
      const entries: Array<{ path: string; size: number; mtimeMs: number }> = []
      let total = 0

      for (const name of names) {
        if (name.endsWith('.part')) continue
        const fullPath = join(this.dir, name)
        try {
          const st = await stat(fullPath)
          if (st.isFile()) {
            total += st.size
            entries.push({ path: fullPath, size: st.size, mtimeMs: st.mtimeMs })
          }
        } catch {
          // ignore
        }
      }

      if (total <= limit) return

      const target = Math.floor(limit * 0.9)
      entries.sort((a, b) => a.mtimeMs - b.mtimeMs)
      for (const entry of entries) {
        if (total <= target) break
        try {
          await unlink(entry.path)
          total -= entry.size
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    } finally {
      this.evicting = false
    }
  }

  getJson<T>(key: string, maxAgeMs?: number): T | null {
    const buf = this.get(key, maxAgeMs)
    if (!buf) return null
    try {
      return JSON.parse(buf.toString('utf8')) as T
    } catch {
      this.remove(key)
      return null
    }
  }

  put(key: string, data: Buffer): void {
    const filePath = this.pathFor(key)
    const partPath = `${filePath}.${process.pid}.${Date.now()}.part`
    try {
      mkdirSync(this.dir, { recursive: true })
      writeFileSync(partPath, data)
      renameSync(partPath, filePath)
      this.evictIfNeeded()
    } catch {
      try {
        if (existsSync(partPath)) unlinkSync(partPath)
      } catch {
        // ignore
      }
    }
  }

  putJson(key: string, value: unknown): void {
    try {
      const buf = Buffer.from(JSON.stringify(value), 'utf8')
      this.put(key, buf)
    } catch {
      // ignore
    }
  }

  remove(key: string): void {
    const filePath = this.pathFor(key)
    try {
      if (existsSync(filePath)) unlinkSync(filePath)
    } catch {
      // ignore
    }
  }

  clear(): void {
    try {
      if (!existsSync(this.dir)) return
      for (const name of readdirSync(this.dir)) {
        try {
          unlinkSync(join(this.dir, name))
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }

  stats(): { bytes: number; count: number } {
    try {
      if (!existsSync(this.dir)) return { bytes: 0, count: 0 }
      let bytes = 0
      let count = 0
      for (const name of readdirSync(this.dir)) {
        if (name.endsWith('.part')) continue
        try {
          const st = statSync(join(this.dir, name))
          if (st.isFile()) {
            bytes += st.size
            count += 1
          }
        } catch {
          // ignore
        }
      }
      return { bytes, count }
    } catch {
      return { bytes: 0, count: 0 }
    }
  }

  private evictIfNeeded(): void {
    const limit = this.getMaxBytes()
    if (limit <= 0) return

    try {
      if (!existsSync(this.dir)) return
      const entries: Array<{ path: string; size: number; mtimeMs: number }> = []
      let total = 0

      for (const name of readdirSync(this.dir)) {
        if (name.endsWith('.part')) continue
        const fullPath = join(this.dir, name)
        try {
          const st = statSync(fullPath)
          if (st.isFile()) {
            total += st.size
            entries.push({ path: fullPath, size: st.size, mtimeMs: st.mtimeMs })
          }
        } catch {
          // ignore
        }
      }

      if (total <= limit) return

      // 淘汰到上限的 90%，减少高频写入时的反复驱逐
      const target = Math.floor(limit * 0.9)
      entries.sort((a, b) => a.mtimeMs - b.mtimeMs)
      for (const entry of entries) {
        if (total <= target) break
        try {
          unlinkSync(entry.path)
          total -= entry.size
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }
}
