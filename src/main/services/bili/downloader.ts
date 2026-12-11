import { existsSync } from 'fs'
import { mkdir, rename, unlink, writeFile } from 'fs/promises'
import { dirname, extname } from 'path'
import type { Dispatcher } from 'undici'
import type { DownloadItemResult } from '@shared/types'
import { BiliClient } from './client'
import { DownloadError, NetworkError } from './errors'

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const GIF87_MAGIC = Buffer.from('GIF87a', 'ascii')
const GIF89_MAGIC = Buffer.from('GIF89a', 'ascii')
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff])
const RIFF_MAGIC = Buffer.from('RIFF', 'ascii')
const WEBP_MAGIC = Buffer.from('WEBP', 'ascii')
const FTYP_MAGIC = Buffer.from('ftyp', 'ascii')

export const KNOWN_FORMATS = new Set(['.png', '.gif', '.jpg', '.jpeg', '.webp', '.mp4'])

function startsWithMagic(data: Buffer, magic: Buffer): boolean {
  return data.length >= magic.length && data.subarray(0, magic.length).equals(magic)
}

function isWebp(data: Buffer): boolean {
  return (
    data.length >= 12 &&
    data.subarray(0, 4).equals(RIFF_MAGIC) &&
    data.subarray(8, 12).equals(WEBP_MAGIC)
  )
}

function isMp4(data: Buffer): boolean {
  if (data.length < 12) return false
  const boxSize = data.readUInt32BE(0)
  if (boxSize < 8 || boxSize > 64) return false
  return data.subarray(4, 8).equals(FTYP_MAGIC)
}

/**
 * 根据文件头魔数识别媒体扩展名；无法识别时返回 null
 */
export function sniffFormat(data: Buffer): string | null {
  if (startsWithMagic(data, PNG_MAGIC)) return '.png'
  if (startsWithMagic(data, GIF87_MAGIC) || startsWithMagic(data, GIF89_MAGIC)) return '.gif'
  if (startsWithMagic(data, JPEG_MAGIC)) return '.jpg'
  if (isWebp(data)) return '.webp'
  if (isMp4(data)) return '.mp4'
  return null
}

function isHtmlPayload(data: Buffer): boolean {
  const sample = data.subarray(0, 128).toString('utf8').trimStart().toLowerCase()
  return sample.startsWith('<!doctype') || sample.startsWith('<html')
}

function replaceExt(filePath: string, newExt: string): string {
  const current = extname(filePath)
  return current ? `${filePath.slice(0, -current.length)}${newExt}` : `${filePath}${newExt}`
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export interface DownloadTask {
  url: string
  target: string
  expectedExt?: string
  overwrite?: boolean
  cookie?: string
  headers?: Record<string, string>
}

export interface DownloaderOptions {
  maxWorkers?: number
  timeoutMs?: number
  retries?: number
  backoffMs?: number
  proxy?: string
  userAgent?: string
  dispatcher?: Dispatcher
  onProgress?: (done: number, total: number, result: DownloadItemResult) => void
}

export interface DownloadManyOutput {
  results: DownloadItemResult[]
  elapsedMs: number
}

export class Downloader {
  readonly maxWorkers: number
  readonly timeoutMs: number
  readonly retries: number
  readonly backoffMs: number
  private readonly client: BiliClient
  private readonly onProgress?: DownloaderOptions['onProgress']

  constructor(options: DownloaderOptions = {}) {
    this.maxWorkers = Math.max(1, Math.min(32, options.maxWorkers ?? 8))
    this.timeoutMs = options.timeoutMs ?? 20_000
    this.retries = options.retries ?? 3
    this.backoffMs = options.backoffMs ?? 500
    this.onProgress = options.onProgress
    // 下载器自己在 download() 中按文件级重试，因此底层 client 的重试置为 0 避免叠加
    this.client = new BiliClient({
      proxy: options.proxy,
      timeoutMs: this.timeoutMs,
      maxRetries: 0,
      userAgent: options.userAgent,
      dispatcher: options.dispatcher
    })
  }

  private async fetchChecked(task: DownloadTask): Promise<Buffer> {
    const data = await this.client.getBytes(task.url, {
      cookie: task.cookie,
      headers: task.headers,
      timeoutMs: this.timeoutMs,
      maxRetries: 0
    })
    if (data.length === 0) {
      throw new DownloadError('响应为空', { url: task.url })
    }
    if (isHtmlPayload(data)) {
      throw new DownloadError('收到 HTML 页面（疑似 404/403）', { url: task.url })
    }
    return data
  }

  private resolveTarget(task: DownloadTask, data: Buffer, expected: string | undefined): string {
    if (expected || extname(task.target)) {
      return task.target
    }
    const actual = sniffFormat(data)
    return actual ? replaceExt(task.target, actual) : task.target
  }

  private async atomicWrite(target: string, data: Buffer): Promise<void> {
    await mkdir(dirname(target), { recursive: true })
    const partPath = `${target}.part`
    try {
      await writeFile(partPath, data)
      await rename(partPath, target)
    } catch (err) {
      await unlink(partPath).catch(() => undefined)
      throw err
    }
  }

  /**
   * 单文件下载：跳过已存在 -> 下载 -> 三层校验 -> 原子落盘；失败收进 FAILED 结果不裸抛
   */
  async download(task: DownloadTask): Promise<DownloadItemResult> {
    if (!task.overwrite && existsSync(task.target)) {
      return {
        url: task.url,
        target: task.target,
        status: 'skipped',
        attempts: 0
      }
    }

    const targetExt = extname(task.target).toLowerCase()
    const expected =
      task.expectedExt ?? (KNOWN_FORMATS.has(targetExt) ? targetExt : undefined)

    let attempts = 0
    while (true) {
      attempts += 1
      try {
        const data = await this.fetchChecked(task)
        const actual = sniffFormat(data)
        if (expected) {
          // 统一将 .jpeg 与 .jpg 视作等价格式
          const normExpected = expected === '.jpeg' ? '.jpg' : expected
          if (actual !== null && actual !== normExpected) {
            throw new DownloadError(`内容格式 ${actual} 与目标扩展名 ${expected} 不匹配`, {
              url: task.url
            })
          }
          if (actual === null && KNOWN_FORMATS.has(expected)) {
            throw new DownloadError(`无法识别为 ${expected} 格式`, { url: task.url })
          }
        }

        const resolvedTarget = this.resolveTarget(task, data, expected)
        await this.atomicWrite(resolvedTarget, data)
        return {
          url: task.url,
          target: resolvedTarget,
          status: 'success',
          sizeBytes: data.length,
          attempts
        }
      } catch (err) {
        const retryable = err instanceof DownloadError || err instanceof NetworkError
        if (!retryable || attempts > this.retries) {
          return {
            url: task.url,
            target: task.target,
            status: 'failed',
            attempts,
            errorMessage: err instanceof Error ? err.message : String(err)
          }
        }
        await sleep(this.backoffMs * 2 ** (attempts - 1))
      }
    }
  }

  /**
   * 有界并发批量下载
   */
  async downloadMany(tasks: DownloadTask[]): Promise<DownloadManyOutput> {
    const started = Date.now()
    const total = tasks.length
    if (total === 0) {
      return { results: [], elapsedMs: 0 }
    }

    const results = new Array<DownloadItemResult>(total)
    let nextIdx = 0
    let done = 0

    const worker = async (): Promise<void> => {
      while (true) {
        const current = nextIdx
        nextIdx += 1
        if (current >= total) return

        const task = tasks[current]
        let res: DownloadItemResult
        try {
          res = await this.download(task)
        } catch (err) {
          res = {
            url: task.url,
            target: task.target,
            status: 'failed',
            attempts: 1,
            errorMessage: err instanceof Error ? err.message : String(err)
          }
        }
        results[current] = res
        done += 1
        this.onProgress?.(done, total, res)
      }
    }

    const workerCount = Math.min(this.maxWorkers, total)
    await Promise.all(Array.from({ length: workerCount }, () => worker()))

    return {
      results,
      elapsedMs: Date.now() - started
    }
  }

  async close(): Promise<void> {
    await this.client.close()
  }
}
