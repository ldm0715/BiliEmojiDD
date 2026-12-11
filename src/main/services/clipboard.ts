import { ClipboardItem, clipboard, nativeImage } from 'electron'
import { createHash } from 'crypto'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'fs'
import { join } from 'path'
import type { CopyImageResult } from '@shared/types'
import { BiliClient, sniffFormat } from './bili'
import type { AppCacheManager } from './appCache'
import type { ConfigStore } from './config'

const KEEP_CLIPBOARD_FILES = 32

/**
 * 构造 Windows CF_HDROP 二进制载荷（DROPFILES 头 + UTF-16LE 双空终止路径列表）
 */
export function buildWindowsDropFilesBuffer(filePaths: string[]): Buffer {
  // DROPFILES 结构体固定 20 字节：pFiles(4) + pt.x(4) + pt.y(4) + fNC(4) + fWide(4)
  const header = Buffer.alloc(20)
  header.writeUInt32LE(20, 0)
  header.writeInt32LE(0, 4)
  header.writeInt32LE(0, 8)
  header.writeUInt32LE(0, 12)
  header.writeUInt32LE(1, 16) // fWide = TRUE (UTF-16LE)

  const body = Buffer.from(`${filePaths.join('\0')}\0\0`, 'utf16le')
  return Buffer.concat([header, body])
}

function pruneClipboardFiles(dir: string, keep: number): void {
  try {
    if (!existsSync(dir)) return
    const files = readdirSync(dir)
      .filter((name) => !name.endsWith('.part'))
      .map((name) => {
        const full = join(dir, name)
        try {
          const st = statSync(full)
          return st.isFile() ? { path: full, mtimeMs: st.mtimeMs } : null
        } catch {
          return null
        }
      })
      .filter((item): item is { path: string; mtimeMs: number } => item !== null)

    if (files.length <= keep) return
    files.sort((a, b) => a.mtimeMs - b.mtimeMs)
    const toRemove = files.length - keep
    for (let i = 0; i < toRemove; i += 1) {
      try {
        unlinkSync(files[i].path)
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }
}

function persistClipboardFile(dir: string, data: Buffer, ext: string): string | null {
  const hash = createHash('sha1').update(data).digest('hex')
  const target = join(dir, `${hash}${ext}`)
  const part = `${target}.${process.pid}.part`
  try {
    mkdirSync(dir, { recursive: true })
    if (!existsSync(target)) {
      writeFileSync(part, data)
      renameSync(part, target)
    }
    pruneClipboardFiles(dir, KEEP_CLIPBOARD_FILES)
    return target
  } catch {
    try {
      if (existsSync(part)) unlinkSync(part)
    } catch {
      // ignore
    }
    return null
  }
}

/**
 * 复制图片到系统剪贴板：
 * - 先读 mediaStore 缓存，未命中时通过主进程代理配置拉取并回写缓存
 * - 静态图写入位图；GIF / WebP 动图同时写入位图 + Windows CF_HDROP 文件路径，
 *   让微信/QQ/浏览器等目标程序可粘贴完整动画
 * - 剪贴板落盘目录位于 %APPDATA%/biliEmojiDD/clipboard/，独立于 cache/ 且应用退出不清理
 */
export async function copyImageUrlToClipboard(
  url: string,
  config: ConfigStore,
  cache: AppCacheManager,
  proxyUrl?: string
): Promise<CopyImageResult> {
  const trimmedUrl = (url ?? '').trim()
  if (!trimmedUrl) {
    return { copied: false, animated: false }
  }

  let data = cache.mediaStore.get(trimmedUrl)
  if (!data) {
    const client = new BiliClient({
      proxy: (proxyUrl ?? config.customProxy()) || undefined,
      timeoutMs: 15_000
    })
    try {
      data = await client.getBytes(trimmedUrl)
      if (data.length > 0) {
        cache.mediaStore.put(trimmedUrl, data)
      }
    } finally {
      await client.close()
    }
  }

  if (!data || data.length === 0) {
    return { copied: false, animated: false }
  }

  const format = sniffFormat(data)
  const isAnimated = format === '.gif' || format === '.webp'
  const img = nativeImage.createFromBuffer(data)

  // 解码失败时完全不碰剪贴板，避免冲掉用户上一条复制内容
  if (img.isEmpty() && !isAnimated) {
    return { copied: false, animated: false }
  }

  const entries: Record<string, Blob> = {}
  if (!img.isEmpty()) {
    const pngBytes = img.toPNG()
    if (pngBytes.length > 0) {
      entries['image/png'] = new Blob([new Uint8Array(pngBytes)], { type: 'image/png' })
    }
  }

  let filePath: string | undefined
  if (isAnimated && format) {
    const clipDir = join(config.baseDir, 'clipboard')
    const saved = persistClipboardFile(clipDir, data, format)
    if (saved) {
      filePath = saved
      if (process.platform === 'win32') {
        const dropBuf = buildWindowsDropFilesBuffer([saved])
        entries['electron application/osclipboard;format="CF_HDROP"'] = new Blob(
          [new Uint8Array(dropBuf)],
          { type: 'application/octet-stream' }
        )
      }
    }
  }

  if (Object.keys(entries).length === 0) {
    return { copied: false, animated: isAnimated }
  }

  await clipboard.write([new ClipboardItem(entries)])

  return {
    copied: true,
    animated: isAnimated,
    filePath
  }
}
