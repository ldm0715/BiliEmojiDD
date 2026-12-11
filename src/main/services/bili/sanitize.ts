import type { EmotePackage, LiveEmotePack } from '@shared/types'

// Windows 非法字符与常见中文标点
const INVALID_CHARS_RE = /[<>:"/\\|?*，。！？]/g

// NTFS 不允许的控制字符
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/g

const WINDOWS_RESERVED = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  ...Array.from({ length: 9 }, (_, i) => `COM${i + 1}`),
  ...Array.from({ length: 9 }, (_, i) => `LPT${i + 1}`)
])

/**
 * 清洗文件名：替换非法字符与控制字符，去掉尾部点/空格，规避 Windows 保留设备名
 */
export function sanitizeFilename(name: string, replacement = '_'): string {
  const original = (name ?? '').trim()
  let cleaned = original.replace(CONTROL_CHARS_RE, replacement).replace(INVALID_CHARS_RE, replacement)
  cleaned = cleaned.replace(/[. ]+$/, '')

  if (!cleaned || cleaned.split('').every((ch) => ch === replacement)) {
    return 'unnamed'
  }

  const stem = cleaned.split('.')[0].toUpperCase()
  if (WINDOWS_RESERVED.has(stem)) {
    return `_${cleaned}`
  }
  return cleaned
}

/**
 * 表情包下载目录名（含包 ID 防同名覆盖）
 */
export function packageFolderName(pkg: Pick<EmotePackage, 'id' | 'text'>): string {
  return `${sanitizeFilename(pkg.text).slice(0, 60)} [${pkg.id}]`
}

/**
 * 收藏集下载目录名
 */
export function collectionFolderName(name: string): string {
  return sanitizeFilename(name).slice(0, 60)
}

/**
 * 直播间专属表情下载目录名（含房间号）
 */
export function liveFolderName(pack: Pick<LiveEmotePack, 'roomId' | 'roomName'>): string {
  const display = pack.roomName || `直播间 ${pack.roomId}`
  return `${sanitizeFilename(display).slice(0, 60)} [${pack.roomId}]`
}
