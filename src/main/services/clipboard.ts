import { ClipboardItem, clipboard, nativeImage } from 'electron'
import { createHash } from 'crypto'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  utimesSync,
  writeFileSync
} from 'fs'
import { join } from 'path'
import { pathToFileURL } from 'url'
import type { CopyImageResult } from '@shared/types'
import { BiliClient, sniffFormat } from './bili'
import type { AppCacheManager } from './appCache'
import type { ConfigStore } from './config'

const KEEP_CLIPBOARD_FILES = 32

const ANIMATED_MIME_BY_EXT: Record<string, string> = {
  '.gif': 'image/gif',
  '.webp': 'image/webp'
}

/**
 * 按 mtime 淘汰剪贴板临时目录中超出上限的历史文件，保留最近使用的若干条。
 */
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

/**
 * 将动图原始字节原子落盘到剪贴板载荷目录；复用已有文件时刷新 mtime 防止被误淘汰。
 */
export function persistClipboardFile(dir: string, data: Buffer, ext: string): string | null {
  const hash = createHash('sha1').update(data).digest('hex')
  const target = join(dir, `${hash}${ext}`)
  const part = `${target}.${process.pid}.part`
  try {
    mkdirSync(dir, { recursive: true })
    if (!existsSync(target)) {
      writeFileSync(part, data)
      renameSync(part, target)
    }
    try {
      const now = new Date()
      utimesSync(target, now, now)
    } catch {
      // ignore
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

async function fetchMediaBytes(
  url: string,
  config: ConfigStore,
  cache: AppCacheManager,
  proxyUrl?: string
): Promise<Buffer | null> {
  const cached = cache.mediaStore.get(url)
  if (cached && cached.length > 0) return cached

  const client = new BiliClient({
    proxy: (proxyUrl ?? config.customProxy()) || undefined,
    timeoutMs: 15_000
  })
  try {
    const data = await client.getBytes(url)
    if (data.length > 0) {
      cache.mediaStore.put(url, data)
      return data
    }
    return null
  } finally {
    await client.close()
  }
}

/**
 * 复制图片到系统剪贴板：
 * - 先读 mediaStore 缓存，未命中时通过主进程代理配置拉取并回写缓存
 * - 静态图写入 image/png 位图
 * - GIF / WebP 动图：
 *   1. 将原始文件落盘至 %APPDATA%/biliEmojiDD/clipboard/，通过 Electron 45 原生支持的
 *      text/uri-list 映射为操作系统原生文件引用格式（Windows CF_HDROP / macOS NSFilenamesPboardType），
 *      使微信、QQ、资源管理器、浏览器等可直接粘贴完整动图
 *   2. 同时附带原始 image/gif 或 image/webp 自定义格式供支持的程序读取
 *   3. 若 nativeImage 无法解码 GIF/WebP（Electron nativeImage 仅支持 PNG/JPEG），且提供了
 *      fallbackStaticUrl，则拉取静态图补充 image/png 位图作为仅接受位图目标的兜底
 */
export async function copyImageUrlToClipboard(
  url: string,
  config: ConfigStore,
  cache: AppCacheManager,
  proxyUrl?: string,
  fallbackStaticUrl?: string
): Promise<CopyImageResult> {
  const trimmedUrl = (url ?? '').trim()
  if (!trimmedUrl) {
    return { copied: false, animated: false }
  }

  const data = await fetchMediaBytes(trimmedUrl, config, cache, proxyUrl)
  if (!data || data.length === 0) {
    return { copied: false, animated: false }
  }

  const format = sniffFormat(data)
  const isAnimated = format === '.gif' || format === '.webp'
  let img = nativeImage.createFromBuffer(data)

  // Electron 的 nativeImage 不支持解码 GIF/WebP；有配套静态图地址时补充静态位图兜底
  const trimmedFallback = (fallbackStaticUrl ?? '').trim()
  if (img.isEmpty() && isAnimated && trimmedFallback && trimmedFallback !== trimmedUrl) {
    try {
      const staticData = await fetchMediaBytes(trimmedFallback, config, cache, proxyUrl)
      if (staticData && staticData.length > 0) {
        img = nativeImage.createFromBuffer(staticData)
      }
    } catch {
      // 静态图拉取失败不影响动图文件通道写入
    }
  }

  // 非动图且位图解码失败时不碰剪贴板，避免冲掉用户上一条复制内容
  if (img.isEmpty() && !isAnimated) {
    return { copied: false, animated: false }
  }

  const entries: Record<string, string | Blob> = {}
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
      entries['text/uri-list'] = pathToFileURL(saved).href
    }
    const rawMime = ANIMATED_MIME_BY_EXT[format]
    if (rawMime) {
      entries[`electron application/osclipboard;format="${rawMime}"`] = new Blob(
        [new Uint8Array(data)],
        { type: rawMime }
      )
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
