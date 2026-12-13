import { extname } from 'path'
import type {
  FollowedLiveAnchor,
  LiveEmote,
  LiveEmotePack,
  ResolvedLiveTarget
} from '@shared/types'
import { BILI_REFERER, BiliClient, type BiliClientOptions } from './client'
import { AuthRequiredError, LiveEmojiError } from './errors'
import { normalizeHdSlbUrl } from './models'

export const LIVE_EMOTICON_URL =
  'https://api.live.bilibili.com/xlive/web-ucenter/v2/emoticon/GetEmoticons'
export const LIVE_ROOM_INFO_URL = 'https://api.live.bilibili.com/room/v1/Room/get_info'
export const LIVE_ANCHOR_INFO_URL = 'https://api.live.bilibili.com/live_user/v1/Master/info'
export const LIVE_FOLLOWING_URL = 'https://api.live.bilibili.com/xlive/web-ucenter/user/following'
export const LIVE_ROOM_BY_UID_URL = 'https://api.live.bilibili.com/room/v1/Room/getRoomInfoOld'

export const LIVE_PLATFORM = 'pc'

const AUTH_API_CODE = -101
const FOLLOWING_PAGE_SIZE = 29
const FOLLOWING_SAFETY_MAX_PAGES = 200
const KNOWN_IMAGE_EXTS = new Set(['.gif', '.png', '.webp', '.jpg', '.jpeg'])
const ANIMATABLE_EXTS = new Set(['.gif', '.webp'])

export interface LiveFetchOptions extends BiliClientOptions {
  client?: BiliClient
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function urlPathExt(url: string): string {
  if (!url) return ''
  try {
    return extname(new URL(url).pathname).toLowerCase()
  } catch {
    return extname(url.split('?')[0]).toLowerCase()
  }
}

/**
 * 仅按 URL 后缀白名单判断直播间表情是否可能为动图（不依赖接口的 is_dynamic 字段）
 */
export function liveEmoteIsGif(url: string): boolean {
  return ANIMATABLE_EXTS.has(urlPathExt(url))
}

/**
 * 直播间表情下载文件后缀（保留原 URL 后缀，无后缀时默认 .png）
 */
export function liveEmoteFileExt(url: string): string {
  return urlPathExt(url) || '.png'
}

/**
 * 传给下载器的格式校验期望；不在常见图片后缀集合内时返回 undefined 以按内容嗅探
 */
export function liveEmoteExpectedExt(url: string): string | undefined {
  const ext = urlPathExt(url)
  return KNOWN_IMAGE_EXTS.has(ext) ? ext : undefined
}

export function liveRoomPrefix(roomId: string | number): string {
  return `room_${String(roomId).trim()}_`
}

function collectEmoticonDicts(node: unknown, out: Record<string, unknown>[]): void {
  if (Array.isArray(node)) {
    for (const item of node) {
      collectEmoticonDicts(item, out)
    }
    return
  }
  if (!isRecord(node)) return

  for (const [key, value] of Object.entries(node)) {
    if (key === 'emoticons' && Array.isArray(value)) {
      for (const em of value) {
        if (isRecord(em)) {
          out.push(em)
        }
      }
    } else {
      collectEmoticonDicts(value, out)
    }
  }
}

/**
 * 从 GetEmoticons 响应体中深度遍历提取属于当前房间的专属表情并按 emoticon_unique 去重
 */
export function parseLiveEmoticons(
  payload: Record<string, unknown>,
  roomId: string | number
): LiveEmote[] {
  const prefix = liveRoomPrefix(roomId)
  const rawItems: Record<string, unknown>[] = []
  collectEmoticonDicts(payload.data, rawItems)

  const seen = new Set<string>()
  const result: LiveEmote[] = []
  for (const raw of rawItems) {
    const unique = typeof raw.emoticon_unique === 'string' ? raw.emoticon_unique : ''
    if (!unique.startsWith(prefix) || seen.has(unique)) {
      continue
    }
    const rawUrl = typeof raw.url === 'string' ? raw.url : ''
    const url = normalizeHdSlbUrl(rawUrl)
    if (!url) continue

    seen.add(unique)
    result.push({
      text: typeof raw.emoji === 'string' ? raw.emoji : '',
      url,
      unique,
      isGif: liveEmoteIsGif(url)
    })
  }
  return result
}

async function fetchAnchorInfo(
  client: BiliClient,
  roomId: string
): Promise<{ roomName: string; anchorFace: string }> {
  try {
    const { data: roomPayload } = await client.getJsonRaw(LIVE_ROOM_INFO_URL, {
      params: { room_id: roomId }
    })
    if (roomPayload.code !== 0 || !isRecord(roomPayload.data)) {
      return { roomName: '', anchorFace: '' }
    }
    const uid = roomPayload.data.uid
    if (!uid) {
      return { roomName: '', anchorFace: '' }
    }

    const { data: masterPayload } = await client.getJsonRaw(LIVE_ANCHOR_INFO_URL, {
      params: { uid: String(uid) }
    })
    if (masterPayload.code !== 0 || !isRecord(masterPayload.data)) {
      return { roomName: '', anchorFace: '' }
    }
    const info = isRecord(masterPayload.data.info) ? masterPayload.data.info : {}
    const uname = typeof info.uname === 'string' ? info.uname : ''
    const face = typeof info.face === 'string' ? normalizeHdSlbUrl(info.face) : ''
    return { roomName: uname, anchorFace: face }
  } catch {
    // 主播信息仅用于展示，失败时静默降级
    return { roomName: '', anchorFace: '' }
  }
}

/**
 * 拉取指定直播间的专属表情包（需要 Cookie；主播信息获取失败静默降级）
 */
export async function fetchLiveEmotes(
  roomId: string | number,
  opts: LiveFetchOptions = {}
): Promise<LiveEmotePack> {
  const normalizedRoomId = String(roomId).trim()
  if (!normalizedRoomId) {
    throw new LiveEmojiError('房间号不能为空', { url: LIVE_EMOTICON_URL })
  }

  const run = async (client: BiliClient): Promise<LiveEmotePack> => {
    const { data: payload } = await client.getJsonRaw(LIVE_EMOTICON_URL, {
      params: { platform: LIVE_PLATFORM, room_id: normalizedRoomId }
    })
    const code = payload.code
    if (code === AUTH_API_CODE) {
      throw new AuthRequiredError('直播间表情需要登录后获取', {
        apiCode: AUTH_API_CODE,
        url: LIVE_EMOTICON_URL
      })
    }
    if (code !== 0) {
      const reason =
        (typeof payload.message === 'string' && payload.message) ||
        (typeof payload.msg === 'string' && payload.msg) ||
        '未知错误'
      throw new LiveEmojiError(`获取直播间表情失败：${reason}（code=${String(code)}）`, {
        apiCode: typeof code === 'number' ? code : undefined,
        url: LIVE_EMOTICON_URL
      })
    }

    const emotes = parseLiveEmoticons(payload, normalizedRoomId)
    const { roomName, anchorFace } = await fetchAnchorInfo(client, normalizedRoomId)
    return {
      roomId: normalizedRoomId,
      roomName: roomName || `直播间 ${normalizedRoomId}`,
      anchorFace,
      emotes
    }
  }

  if (opts.client) {
    return run(opts.client)
  }
  const client = new BiliClient({
    ...opts,
    timeoutMs: opts.timeoutMs ?? 10_000,
    referer: opts.referer ?? BILI_REFERER
  })
  try {
    return await run(client)
  } finally {
    await client.close()
  }
}

export type ParsedLiveInput =
  | { kind: 'room'; roomId: string; source: 'room_id' | 'room_url' }
  | { kind: 'uid'; uid: number; source: 'uid' | 'space_url' }
  | { kind: 'keyword'; keyword: string }

/**
 * 解析直播间输入框内容：
 * - 纯数字 -> 房间号
 * - live.bilibili.com/<id>（含 h5/blanc 等路径）-> 房间号
 * - space.bilibili.com/<uid> 或 m.bilibili.com/space/<uid> -> UID
 * - uid:123 / mid:123 -> UID
 * - 其余文本 -> UP 主名称关键词
 */
export function parseLiveInput(rawInput: string): ParsedLiveInput {
  const trimmed = (rawInput ?? '').trim()
  if (!trimmed) {
    return { kind: 'keyword', keyword: '' }
  }

  if (/^\d+$/.test(trimmed)) {
    return { kind: 'room', roomId: trimmed, source: 'room_id' }
  }

  const uidPrefixMatch = trimmed.match(/^(?:uid|mid)\s*[:：=]?\s*(\d+)$/i)
  if (uidPrefixMatch) {
    const uid = Number(uidPrefixMatch[1])
    if (Number.isSafeInteger(uid) && uid > 0) {
      return { kind: 'uid', uid, source: 'uid' }
    }
  }

  // 允许粘贴带文字前缀的分享串，先提取 URL 片段
  const urlMatch = trimmed.match(
    /(?:https?:\/\/)?(?:live|space|m)\.bilibili\.com\/[^\s]+/i
  )
  if (urlMatch) {
    const rawUrl = urlMatch[0].startsWith('http') ? urlMatch[0] : `https://${urlMatch[0]}`
    try {
      const parsed = new URL(rawUrl)
      const host = parsed.hostname.toLowerCase()
      const segments = parsed.pathname.split('/').filter(Boolean)

      if (host === 'live.bilibili.com') {
        const roomSeg = segments.find((seg) => /^\d+$/.test(seg))
        if (roomSeg) {
          return { kind: 'room', roomId: roomSeg, source: 'room_url' }
        }
      } else if (host === 'space.bilibili.com') {
        const uidSeg = segments.find((seg) => /^\d+$/.test(seg))
        if (uidSeg) {
          const uid = Number(uidSeg)
          if (Number.isSafeInteger(uid) && uid > 0) {
            return { kind: 'uid', uid, source: 'space_url' }
          }
        }
      } else if (host === 'm.bilibili.com' && segments[0]?.toLowerCase() === 'space') {
        const uidSeg = segments[1]
        if (uidSeg && /^\d+$/.test(uidSeg)) {
          const uid = Number(uidSeg)
          if (Number.isSafeInteger(uid) && uid > 0) {
            return { kind: 'uid', uid, source: 'space_url' }
          }
        }
      }
    } catch {
      // 解析失败回落关键词
    }
  }

  return { kind: 'keyword', keyword: trimmed }
}

/**
 * 通过 UP 主 UID 换取对应直播间房间号（走直播域公开接口，无需 WBI 签名）
 */
export async function resolveRoomIdByUid(
  uid: number,
  opts: LiveFetchOptions = {}
): Promise<string> {
  if (!Number.isSafeInteger(uid) || uid <= 0) {
    throw new LiveEmojiError('无效的 UP 主 UID', { url: LIVE_ROOM_BY_UID_URL })
  }

  const run = async (client: BiliClient): Promise<string> => {
    const { data: payload } = await client.getJsonRaw(LIVE_ROOM_BY_UID_URL, {
      params: { mid: uid }
    })
    if (payload.code !== 0 || !isRecord(payload.data)) {
      const reason =
        (typeof payload.message === 'string' && payload.message) ||
        (typeof payload.msg === 'string' && payload.msg) ||
        '查询失败'
      throw new LiveEmojiError(`查询 UID ${uid} 对应直播间失败：${reason}`, {
        apiCode: typeof payload.code === 'number' ? payload.code : undefined,
        url: LIVE_ROOM_BY_UID_URL
      })
    }
    const roomStatus = Number(payload.data.roomStatus ?? 0)
    const roomId = Number(payload.data.roomid ?? 0)
    if (roomStatus !== 1 || !Number.isSafeInteger(roomId) || roomId <= 0) {
      throw new LiveEmojiError(`UID ${uid} 尚未开通直播间`, { url: LIVE_ROOM_BY_UID_URL })
    }
    return String(roomId)
  }

  if (opts.client) {
    return run(opts.client)
  }
  const client = new BiliClient({
    ...opts,
    timeoutMs: opts.timeoutMs ?? 10_000,
    referer: opts.referer ?? BILI_REFERER
  })
  try {
    return await run(client)
  } finally {
    await client.close()
  }
}

/**
 * 将房间号、直播间链接、空间链接或 uid:<id> 统一解析为真实直播间房间号
 */
export async function resolveLiveInput(
  rawInput: string,
  opts: LiveFetchOptions = {}
): Promise<ResolvedLiveTarget> {
  const parsed = parseLiveInput(rawInput)
  if (parsed.kind === 'room') {
    return { roomId: parsed.roomId, source: parsed.source }
  }
  if (parsed.kind === 'uid') {
    const roomId = await resolveRoomIdByUid(parsed.uid, opts)
    return { roomId, source: parsed.source, uid: parsed.uid }
  }
  throw new LiveEmojiError(
    '请输入房间号、直播间/UP主空间链接（如 space.bilibili.com/UID）或从已关注主播中选择',
    { url: LIVE_ROOM_BY_UID_URL }
  )
}

/**
 * 拉取当前登录账号关注的全量有直播间的 UP 主列表（走直播域接口，不经过主站搜索风控）
 */
export async function fetchFollowedLiveAnchors(
  opts: LiveFetchOptions = {}
): Promise<FollowedLiveAnchor[]> {
  const run = async (client: BiliClient): Promise<FollowedLiveAnchor[]> => {
    const anchors: FollowedLiveAnchor[] = []
    const seenRooms = new Set<string>()
    let totalPage = 1

    for (let page = 1; page <= totalPage && page <= FOLLOWING_SAFETY_MAX_PAGES; page += 1) {
      const { data: payload } = await client.getJsonRaw(LIVE_FOLLOWING_URL, {
        params: {
          page,
          page_size: FOLLOWING_PAGE_SIZE,
          ignoreRecord: 1,
          hit_ab: 'true'
        }
      })

      const code = payload.code
      if (code === AUTH_API_CODE) {
        throw new AuthRequiredError('获取已关注主播需要登录 Cookie', {
          apiCode: AUTH_API_CODE,
          url: LIVE_FOLLOWING_URL
        })
      }
      if (code !== 0 || !isRecord(payload.data)) {
        const reason =
          (typeof payload.message === 'string' && payload.message) ||
          (typeof payload.msg === 'string' && payload.msg) ||
          '未知错误'
        throw new LiveEmojiError(`获取已关注主播失败：${reason}`, {
          apiCode: typeof code === 'number' ? code : undefined,
          url: LIVE_FOLLOWING_URL
        })
      }

      const declaredPages = Number(payload.data.totalPage ?? 0)
      if (Number.isFinite(declaredPages) && declaredPages > 0) {
        totalPage = Math.min(declaredPages, FOLLOWING_SAFETY_MAX_PAGES)
      }

      const rawList = Array.isArray(payload.data.list) ? payload.data.list : []
      if (rawList.length === 0) break

      let addedThisPage = 0
      for (const raw of rawList) {
        if (!isRecord(raw)) continue
        const roomNum = Number(raw.roomid ?? raw.room_id ?? 0)
        if (!Number.isSafeInteger(roomNum) || roomNum <= 0) continue
        const roomId = String(roomNum)
        if (seenRooms.has(roomId)) continue
        seenRooms.add(roomId)

        const uid = Number(raw.uid ?? 0)
        const uname = typeof raw.uname === 'string' ? raw.uname.trim() : ''
        const face = typeof raw.face === 'string' ? normalizeHdSlbUrl(raw.face) : ''
        const title = typeof raw.title === 'string' ? raw.title.trim() : ''
        const liveStatus = Number(raw.live_status ?? 0)

        anchors.push({
          roomId,
          uid: Number.isSafeInteger(uid) ? uid : 0,
          uname: uname || `直播间 ${roomId}`,
          face,
          title,
          liveStatus: Number.isFinite(liveStatus) ? liveStatus : 0
        })
        addedThisPage += 1
      }

      if (addedThisPage === 0 && page > 1) {
        break
      }
      if (declaredPages <= 0 && rawList.length < FOLLOWING_PAGE_SIZE) {
        break
      }
    }

    return anchors
  }

  if (opts.client) {
    return run(opts.client)
  }
  const client = new BiliClient({
    ...opts,
    timeoutMs: opts.timeoutMs ?? 10_000,
    referer: opts.referer ?? 'https://live.bilibili.com/'
  })
  try {
    return await run(client)
  } finally {
    await client.close()
  }
}
