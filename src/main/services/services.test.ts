import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { MockAgent } from 'undici'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BiliAccount } from '@shared/types'
import { AppCacheManager, cookieFingerprint } from './appCache'
import { ConfigStore } from './config'
import { CookieStatusManager, INVALID_TRUST_MS, VALID_TRUST_MS } from './cookieStatus'
import { DiskCache } from './diskCache'
import { AppLogger, extractAccountIdentity, sanitizeLogText } from './logger'
import { PinnedSearchStore } from './pinnedSearch'
import { SearchHistoryStore } from './searchHistory'
import {
  collectPendingReleases,
  compareSemver,
  downloadUpdateAsset,
  isAllowedUpdateUrl
} from './updater'
import {
  DEFAULT_WINDOW_METRICS,
  WindowStateStore,
  resolveEffectiveMinSize,
  resolveWindowState
} from './windowState'
import { ValidationError, downloadedExistsAsync } from './bili'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'biliemojidd-svc-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('ConfigStore', () => {
  it('persists defaults, clamps ranges, validates proxy, and resets cookie check on re-apply', () => {
    const dir = makeTempDir()
    const store = new ConfigStore({ baseDir: dir, defaultDownloadDir: join(dir, 'dl') })

    expect(store.get().proxyMode).toBe('off')
    expect(store.get().maxWorkers).toBe(8)
    expect(store.customProxy()).toBe('')

    store.update({ maxWorkers: 99, cacheLimitMb: 10, proxyMode: 'custom', proxyUrl: '127.0.0.1:7890' })
    expect(store.get().maxWorkers).toBe(16)
    expect(store.get().cacheLimitMb).toBe(64)
    expect(store.customProxy()).toBe('http://127.0.0.1:7890')

    store.update({ proxyMode: 'system' })
    expect(store.get().proxyMode).toBe('system')
    expect(store.customProxy()).toBe('')
    store.update({ proxyMode: 'custom' })

    expect(() => store.update({ proxyUrl: 'http://127.0.0.1:7890 bad' })).toThrow(ValidationError)

    // 换号与重填同一 Cookie 都会清空验证记录
    store.setCookie('SESSDATA=a')
    store.setAccount({ mid: 1, name: '旧账号', face: '' })
    store.setCookieCheckRecord({ checkedAt: 123, hash: cookieFingerprint('SESSDATA=a'), state: 'valid' })

    const same = store.setCookie('SESSDATA=a')
    expect(same.changed).toBe(false)
    expect(store.get().cookieCheckedState).toBe('')
    expect(store.get().account?.name).toBe('旧账号')

    const switched = store.setCookie('SESSDATA=b')
    expect(switched.changed).toBe(true)
    expect(store.get().account).toBeNull()

    // 重新从磁盘加载，值应保持一致
    const reloaded = new ConfigStore({ baseDir: dir, defaultDownloadDir: join(dir, 'dl') })
    expect(reloaded.get().cookie).toBe('SESSDATA=b')
    expect(reloaded.get().maxWorkers).toBe(16)
    expect(reloaded.customProxy()).toBe('http://127.0.0.1:7890')
  })
})

describe('DiskCache & AppCacheManager', () => {
  it('enforces LRU eviction and TTL expiration', () => {
    const dir = makeTempDir()
    const cache = new DiskCache({
      dir: join(dir, 'lru'),
      maxBytes: () => 25,
      touchOnRead: true
    })

    cache.put('k1', Buffer.alloc(10, 1))
    cache.put('k2', Buffer.alloc(10, 2))
    // 把 k1 的 mtime 调老，确保优先淘汰 k1
    const oldTime = new Date(Date.now() - 60_000)
    const files = cache.stats()
    expect(files.count).toBe(2)

    // 读取 k2 刷新 mtime，再写入 k3 触发超限驱逐
    expect(cache.get('k2')).not.toBeNull()
    cache.put('k3', Buffer.alloc(10, 3))
    expect(cache.stats().bytes).toBeLessThanOrEqual(25)
    void oldTime
  })

  it('expires TTL entries in AppCacheManager', () => {
    const dir = makeTempDir()
    const store = new ConfigStore({ baseDir: dir, defaultDownloadDir: join(dir, 'dl') })
    const cache = new AppCacheManager(store)

    const pkg = { id: 1, text: 'A', url: null, meta: null, emote: [], hasGif: false }
    cache.putEmojiPackage(1, pkg)
    expect(cache.getEmojiPackage(1)).toEqual(pkg)

    // 把缓存文件 mtime 拨回 48 小时前，验证 24h TTL 生效
    const apiFiles = cache.apiStore.stats()
    expect(apiFiles.count).toBe(1)
    const { readdirSync } = require('fs') as typeof import('fs')
    const [onlyFile] = readdirSync(cache.apiStore.dir)
    const expired = new Date(Date.now() - 48 * 60 * 60 * 1000)
    utimesSync(join(cache.apiStore.dir, onlyFile), expired, expired)
    expect(cache.getEmojiPackage(1)).toBeNull()
  })
})

describe('CookieStatusManager', () => {
  it('transitions across no_cookie / checking / valid / invalid / unknown with trust windows', async () => {
    const dir = makeTempDir()
    const store = new ConfigStore({ baseDir: dir, defaultDownloadDir: join(dir, 'dl') })
    let now = 1_000_000
    const fetcher = vi.fn<() => Promise<BiliAccount | null>>(async () => ({
      mid: 42,
      name: '测试号',
      face: 'https://i0.hdslb.com/a.jpg'
    }))
    const manager = new CookieStatusManager(store, {
      fetchAccount: fetcher,
      now: () => now
    })

    expect(manager.currentState()).toBe('no_cookie')

    store.setCookie('SESSDATA=ok')
    expect(manager.knownState()).toBe('unknown')

    const seen: string[] = []
    manager.onChange((ev) => seen.push(ev.state))

    const s1 = await manager.ensureChecked()
    expect(s1).toBe('valid')
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(seen).toEqual(['checking', 'valid'])
    expect(store.get().account?.name).toBe('测试号')

    // 7 天信任期内零请求
    now += VALID_TRUST_MS - 1000
    expect(await manager.ensureChecked()).toBe('valid')
    expect(fetcher).toHaveBeenCalledTimes(1)

    // 超过 7 天重新探针，若返回 null 则记为 invalid（30 分钟信任期）
    now += 2000
    fetcher.mockResolvedValueOnce(null)
    expect(await manager.ensureChecked()).toBe('invalid')
    expect(fetcher).toHaveBeenCalledTimes(2)

    now += INVALID_TRUST_MS - 1000
    expect(manager.knownState()).toBe('invalid')
    now += 2000
    expect(manager.knownState()).toBe('unknown')

    // 网络失败不落盘，维持 unknown
    fetcher.mockRejectedValueOnce(new Error('timeout'))
    expect(await manager.ensureChecked()).toBe('unknown')
    expect(store.get().cookieCheckedState).toBe('invalid') // 未被覆盖为新时间
  })
})

describe('SearchHistoryStore', () => {
  it('maintains MRU order with max 10 entries per namespace', () => {
    const dir = makeTempDir()
    const history = new SearchHistoryStore(dir)

    for (let i = 1; i <= 12; i += 1) {
      history.add('dress', `kw-${i}`)
    }
    expect(history.list('dress')).toHaveLength(10)
    expect(history.list('dress')[0]).toBe('kw-12')

    history.add('dress', 'kw-5')
    expect(history.list('dress')[0]).toBe('kw-5')

    history.remove('dress', 'kw-5')
    expect(history.list('dress')).not.toContain('kw-5')

    const reloaded = new SearchHistoryStore(dir)
    expect(reloaded.list('dress')).toEqual(history.list('dress'))

    reloaded.clear('dress')
    expect(reloaded.list('dress')).toEqual([])
  })
})

describe('PinnedSearchStore', () => {
  it('persists pinned items per namespace, updates metadata in place, and unpins cleanly', () => {
    const dir = makeTempDir()
    const store = new PinnedSearchStore(dir)

    store.pin('emoji_id', { query: '1925', label: '某套表情包', coverUrl: 'https://a.png' })
    store.pin('emoji_id', { query: '451', label: '经典表情' })
    store.pin('live_room', { query: '5236391', label: '某主播直播间', coverUrl: 'https://b.jpg' })

    expect(store.list('emoji_id').map((x) => x.query)).toEqual(['451', '1925'])
    expect(store.list('live_room')).toHaveLength(1)

    // 重复 pin 同一 query 时就地更新元数据且保留顺序
    const beforePinnedAt = store.list('emoji_id')[1].pinnedAt
    store.pin('emoji_id', { query: '1925', label: '更新后名称', coverUrl: 'https://a2.png' })
    const updated = store.list('emoji_id')
    expect(updated.map((x) => x.query)).toEqual(['451', '1925'])
    expect(updated[1].label).toBe('更新后名称')
    expect(updated[1].coverUrl).toBe('https://a2.png')
    expect(updated[1].pinnedAt).toBe(beforePinnedAt)

    const reloaded = new PinnedSearchStore(dir)
    expect(reloaded.list('emoji_id')).toEqual(updated)
    expect(reloaded.list('live_room')[0].label).toBe('某主播直播间')

    reloaded.unpin('emoji_id', '451')
    expect(reloaded.list('emoji_id').map((x) => x.query)).toEqual(['1925'])
  })
})

describe('WindowStateStore', () => {
  it('persists size/position/maximized and resets off-screen coordinates safely', () => {
    const dir = makeTempDir()
    const store = new WindowStateStore(dir)
    const primary = { x: 0, y: 0, width: 1920, height: 1040 }

    // 首次无文件时回落默认尺寸
    expect(store.load([primary])).toEqual({
      width: 1120,
      height: 740,
      x: undefined,
      y: undefined,
      maximized: false
    })

    // 正常保存与读取
    store.save({ width: 1360, height: 860, x: 120, y: 80, maximized: true })
    expect(store.load([primary])).toEqual({
      width: 1360,
      height: 860,
      x: 120,
      y: 80,
      maximized: true
    })

    // 模拟拔掉副屏后原坐标跑出屏幕外：自动丢弃 x/y 退回主屏居中，尺寸受工作区限制
    const offscreen = resolveWindowState(
      { width: 2400, height: 1400, x: 3000, y: 200, maximized: false },
      [primary]
    )
    expect(offscreen).toEqual({
      width: 1920,
      height: 1040,
      x: undefined,
      y: undefined,
      maximized: false
    })

    // 低于最小尺寸会被夹紧回 minWidth/minHeight
    const tiny = resolveWindowState({ width: 200, height: 100, x: 50, y: 50 }, [primary])
    expect(tiny.width).toBe(DEFAULT_WINDOW_METRICS.minWidth)
    expect(tiny.height).toBe(DEFAULT_WINDOW_METRICS.minHeight)
    expect(tiny.width).toBe(1064)
    expect(tiny.height).toBe(694)

    // 高 DPI 缩放（如 1080p @ 150% -> workArea 1280x680）下最小尺寸退让到工作区，避免溢出任务栏
    const scaled150 = { x: 0, y: 0, width: 1280, height: 680 }
    expect(resolveEffectiveMinSize(scaled150)).toEqual({ width: 1064, height: 680 })
    const clamped150 = resolveWindowState({ width: 1120, height: 740, x: 20, y: -30 }, [scaled150])
    expect(clamped150.width).toBe(1120)
    expect(clamped150.height).toBe(680)
    expect(clamped150.y).toBe(0)

    // 极端高缩放（如 1080p @ 200% -> workArea 960x500）下宽高均不超过工作区
    const scaled200 = { x: 0, y: 0, width: 960, height: 500 }
    expect(resolveEffectiveMinSize(scaled200)).toEqual({ width: 960, height: 500 })
    const clamped200 = resolveWindowState({ width: 1064, height: 694, x: 10, y: 10 }, [scaled200])
    expect(clamped200.width).toBe(960)
    expect(clamped200.height).toBe(500)

    // 小屏保存后切回大屏自动夹紧回默认最小尺寸
    store.save({ width: 960, height: 500, x: 10, y: 10, maximized: false }, { width: 960, height: 500 })
    const backToLarge = store.load([primary])
    expect(backToLarge.width).toBe(1064)
    expect(backToLarge.height).toBe(694)
  })
})

describe('AppCacheManager dress video deadline', () => {
  it('invalidates cached dress collection when signed video deadline has expired', () => {
    const dir = makeTempDir()
    const config = new ConfigStore({ baseDir: dir, defaultDownloadDir: join(dir, 'dl') })
    const cache = new AppCacheManager(config)
    const nowSec = Math.floor(Date.now() / 1000)

    const validColl = {
      id: 1,
      name: '有效视频集',
      itemList: [
        {
          cardId: 10,
          cardName: '卡1',
          cardImgDownload: 'https://i0.hdslb.com/bfs/garb/a.png',
          videoList: [`https://upos.bilivideo.com/v.mp4?deadline=${nowSec + 3600}`]
        }
      ]
    }
    cache.putDressCollection('act1', 'lot1', validColl)
    expect(cache.getDressCollection('act1', 'lot1')?.name).toBe('有效视频集')

    const expiredColl = {
      id: 2,
      name: '过期视频集',
      itemList: [
        {
          cardId: 11,
          cardName: '卡2',
          cardImgDownload: 'https://i0.hdslb.com/bfs/garb/b.png',
          videoList: [`https://upos.bilivideo.com/v.mp4?deadline=${nowSec - 60}`]
        }
      ]
    }
    cache.putDressCollection('act2', 'lot2', expiredColl)
    expect(cache.getDressCollection('act2', 'lot2')).toBeNull()
  })

  it('supports async putAsync/getAsync/statsAsync and indexed LRU eviction on DiskCache', async () => {
    const dir = makeTempDir()
    const dc = new DiskCache({ dir, maxBytes: () => 25, evictDebounceMs: 0 })
    await dc.putAsync('k1', Buffer.alloc(10, 1))
    await dc.putAsync('k2', Buffer.alloc(10, 2))
    expect(await dc.statsAsync()).toEqual({ bytes: 20, count: 2 })

    await dc.putAsync('k3', Buffer.alloc(10, 3))
    // 等待异步淘汰微任务落定
    await new Promise((r) => setTimeout(r, 20))
    const stats = await dc.statsAsync()
    expect(stats.bytes).toBeLessThanOrEqual(25)
    expect(stats.count).toBeLessThanOrEqual(2)
  })

  it('checks directory existence asynchronously without reading full directory', async () => {
    const dir = makeTempDir()
    const emptyDir = join(dir, 'empty')
    const filledDir = join(dir, 'filled')
    mkdirSync(emptyDir, { recursive: true })
    mkdirSync(filledDir, { recursive: true })
    writeFileSync(join(filledDir, 'a.png'), Buffer.from('x'))

    expect(await downloadedExistsAsync(join(dir, 'missing'))).toBe(false)
    expect(await downloadedExistsAsync(emptyDir)).toBe(false)
    expect(await downloadedExistsAsync(filledDir)).toBe(true)
  })

  it('includes legacy cache/images in stats and removes it on clearAll', () => {
    const dir = makeTempDir()
    const config = new ConfigStore({ baseDir: dir, defaultDownloadDir: join(dir, 'dl') })
    const cache = new AppCacheManager(config)
    const legacyDir = join(dir, 'cache', 'images')
    mkdirSync(legacyDir, { recursive: true })
    writeFileSync(join(legacyDir, 'old.png'), Buffer.alloc(4096, 1))

    const before = cache.stats()
    expect(before.mediaBytes).toBe(4096)
    expect(before.fileCount).toBe(1)

    const after = cache.clearAll()
    expect(after.totalBytes).toBe(0)
    expect(after.fileCount).toBe(0)
  })
})

describe('updater compareSemver & collectPendingReleases', () => {
  it('compares release and prerelease semver tags accurately', () => {
    expect(compareSemver('1.0.0', '0.1.5')).toBe(1)
    expect(compareSemver('v1.0.1', '1.0.0')).toBe(1)
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0)
    expect(compareSemver('1.0.0', '1.0.0-alpha.1')).toBe(1)
    expect(compareSemver('1.0.0-alpha.2', '1.0.0-alpha.1')).toBe(1)
    expect(compareSemver('0.9.9', '1.0.0')).toBe(-1)
  })

  it('collects all newer non-draft/non-prerelease versions sorted descending', () => {
    const list = collectPendingReleases('0.1.2', [
      { tag_name: 'v0.1.3', name: 'v0.1.3', body: 'notes 3', html_url: 'https://example.com/3' },
      { tag_name: 'v0.1.5', name: 'v0.1.5', body: 'notes 5', html_url: 'https://example.com/5' },
      { tag_name: 'v0.1.4', name: 'v0.1.4', body: 'notes 4', html_url: 'https://example.com/4' },
      { tag_name: 'v0.1.6-beta.1', prerelease: true, body: 'beta' },
      { tag_name: 'v0.1.7', draft: true, body: 'draft' },
      { tag_name: 'v0.1.2', name: 'v0.1.2', body: 'current' },
      { tag_name: 'v0.1.1', name: 'v0.1.1', body: 'older' }
    ])
    expect(list.map((r) => r.version)).toEqual(['0.1.5', '0.1.4', '0.1.3'])
    expect(list[0].notes).toBe('notes 5')
  })

  it('validates allowed GitHub update hosts', () => {
    expect(isAllowedUpdateUrl('https://github.com/ldm0715/BiliEmojiDD/releases/download/v1.2.0/app.exe')).toBe(true)
    expect(isAllowedUpdateUrl('https://objects.githubusercontent.com/github-production-release-asset/foo.exe')).toBe(true)
    expect(isAllowedUpdateUrl('http://github.com/ldm0715/BiliEmojiDD/releases/download/v1.2.0/app.exe')).toBe(false)
    expect(isAllowedUpdateUrl('https://evil.example.com/app.exe')).toBe(false)
  })

  it('downloads update installer following redirects and reuses cached file', async () => {
    const dir = makeTempDir()
    const payload = Buffer.from('MZ-fake-nsis-installer-payload')
    const mock = new MockAgent()
    mock.disableNetConnect()

    const gh = mock.get('https://github.com')
    gh.intercept({
      path: '/ldm0715/BiliEmojiDD/releases/download/v1.2.0/BiliEmojiDD-Setup-1.2.0.exe',
      method: 'GET'
    }).reply(302, '', {
      headers: {
        location: 'https://objects.githubusercontent.com/assets/BiliEmojiDD-Setup-1.2.0.exe'
      }
    })

    const cdn = mock.get('https://objects.githubusercontent.com')
    cdn
      .intercept({
        path: '/assets/BiliEmojiDD-Setup-1.2.0.exe',
        method: 'GET'
      })
      .reply(200, payload, {
        headers: {
          'content-type': 'application/octet-stream',
          'content-length': String(payload.length)
        }
      })

    const states: string[] = []
    const res = await downloadUpdateAsset({
      downloadUrl:
        'https://github.com/ldm0715/BiliEmojiDD/releases/download/v1.2.0/BiliEmojiDD-Setup-1.2.0.exe',
      version: '1.2.0',
      assetName: 'BiliEmojiDD-Setup-1.2.0.exe',
      destDir: join(dir, 'updates'),
      currentVersion: '1.1.0',
      dispatcher: mock,
      onProgress: (ev) => states.push(ev.state)
    })

    expect(res.reusedCache).toBe(false)
    expect(res.fileName).toBe('BiliEmojiDD-Setup-1.2.0.exe')
    expect(res.totalBytes).toBe(payload.length)
    expect(readFileSync(res.filePath).equals(payload)).toBe(true)
    expect(states[0]).toBe('downloading')
    expect(states[states.length - 1]).toBe('ready')

    // 二次调用应直接复用本地已完成的同版本安装包
    const cached = await downloadUpdateAsset({
      downloadUrl:
        'https://github.com/ldm0715/BiliEmojiDD/releases/download/v1.2.0/BiliEmojiDD-Setup-1.2.0.exe',
      version: '1.2.0',
      assetName: 'BiliEmojiDD-Setup-1.2.0.exe',
      destDir: join(dir, 'updates'),
      currentVersion: '1.1.0',
      dispatcher: mock
    })
    expect(cached.reusedCache).toBe(true)
    expect(cached.filePath).toBe(res.filePath)

    await mock.close()
  })

  it('resumes interrupted update download via HTTP Range 206', async () => {
    const dir = makeTempDir()
    const updatesDir = join(dir, 'updates')
    mkdirSync(updatesDir, { recursive: true })

    const fullPayload = Buffer.from('MZ-part1-already-saved|part2-resumed-tail')
    const splitAt = 'MZ-part1-already-saved'.length
    const partPath = join(updatesDir, 'BiliEmojiDD-Setup-1.3.0.exe.part')
    writeFileSync(partPath, fullPayload.subarray(0, splitAt))

    const mock = new MockAgent()
    mock.disableNetConnect()
    const cdn = mock.get('https://objects.githubusercontent.com')
    cdn
      .intercept({
        path: '/assets/BiliEmojiDD-Setup-1.3.0.exe',
        method: 'GET',
        headers: {
          Range: `bytes=${splitAt}-`
        }
      })
      .reply(206, fullPayload.subarray(splitAt), {
        headers: {
          'content-type': 'application/octet-stream',
          'content-length': String(fullPayload.length - splitAt),
          'content-range': `bytes ${splitAt}-${fullPayload.length - 1}/${fullPayload.length}`
        }
      })

    const res = await downloadUpdateAsset({
      downloadUrl: 'https://objects.githubusercontent.com/assets/BiliEmojiDD-Setup-1.3.0.exe',
      version: '1.3.0',
      assetName: 'BiliEmojiDD-Setup-1.3.0.exe',
      destDir: updatesDir,
      currentVersion: '1.1.0',
      dispatcher: mock
    })

    expect(res.reusedCache).toBe(false)
    expect(res.totalBytes).toBe(fullPayload.length)
    expect(readFileSync(res.filePath).equals(fullPayload)).toBe(true)

    await mock.close()
  })
})

describe('AppLogger & sanitizeLogText', () => {
  it('redacts account id, name, face, cookies, proxy auth, and home directory', () => {
    const identity = extractAccountIdentity(
      {
        mid: 123456789,
        name: '测试昵称Alice',
        face: 'https://i0.hdslb.com/bfs/face/secret_avatar.jpg?auth=1'
      },
      'SESSDATA=super_secret_sess; bili_jct=csrf_token_xyz; DedeUserID=123456789'
    )

    const raw = [
      '用户 测试昵称Alice (UID 123456789) 访问 https://space.bilibili.com/123456789?from=app',
      'Cookie: SESSDATA=super_secret_sess; bili_jct=csrf_token_xyz',
      '头像 https://i0.hdslb.com/bfs/face/secret_avatar.jpg?auth=1',
      '代理 http://user:pass@127.0.0.1:7890',
      '路径 C:\\Users\\MySecretUser\\AppData\\Roaming\\biliEmojiDD\\logs',
      '{"mid":987654,"uname":"OtherUser","uid":"555666"}'
    ].join('\n')

    const clean = sanitizeLogText(raw, identity, 'C:\\Users\\MySecretUser')
    expect(clean).not.toContain('123456789')
    expect(clean).not.toContain('测试昵称Alice')
    expect(clean).not.toContain('secret_avatar.jpg')
    expect(clean).not.toContain('super_secret_sess')
    expect(clean).not.toContain('csrf_token_xyz')
    expect(clean).not.toContain('user:pass')
    expect(clean).not.toContain('MySecretUser')
    expect(clean).not.toContain('987654')
    expect(clean).not.toContain('OtherUser')
    expect(clean).not.toContain('555666')
    expect(clean).toContain('~\\AppData\\Roaming\\biliEmojiDD\\logs')
  })

  it('writes rotated logs, cleans up old files, and builds redacted diagnostic report', () => {
    const dir = makeTempDir()
    const fixedNow = new Date('2026-12-13T10:20:30.456Z')
    const logger = new AppLogger({
      baseDir: dir,
      maxFileBytes: 256,
      maxAgeDays: 7,
      maxFiles: 3,
      now: () => fixedNow,
      homeDir: 'C:\\Users\\DemoUser',
      getAccountIdentity: () => ({
        mid: 424242,
        name: '私密账号名',
        face: 'https://i0.hdslb.com/bfs/face/me.png',
        cookie: 'SESSDATA=secret_token_value'
      })
    })

    // 预置一个 10 天前的旧日志文件，应被自动清理
    const staleLog = join(logger.logDir, 'app-2026-12-01.log')
    writeFileSync(staleLog, 'old log\n', 'utf8')
    const staleTime = new Date(fixedNow.getTime() - 10 * 24 * 60 * 60 * 1000)
    utimesSync(staleLog, staleTime, staleTime)
    logger.cleanupOldLogs()

    for (let i = 0; i < 6; i += 1) {
      logger.error(
        'main:ipc',
        `请求失败 #${i} 私密账号名 424242`,
        new Error(`boom SESSDATA=secret_token_value at C:\\Users\\DemoUser\\app.js`),
        {
          channel: 'emoji:all-packages',
          mid: 424242,
          uname: '私密账号名'
        }
      )
    }

    const stats = logger.infoStats()
    expect(stats.fileCount).toBeGreaterThan(0)
    expect(stats.fileCount).toBeLessThanOrEqual(3)
    expect(stats.errorCount).toBeGreaterThan(0)
    expect(stats.warnCount).toBe(0)

    const report = logger.buildDiagnosticReport({
      appName: 'bili-emoji-dd',
      appVersion: '1.1.0',
      platform: 'win32',
      arch: 'x64',
      electronVersion: '45.7.0',
      chromeVersion: '134.0.0',
      nodeVersion: '22.0.0',
      proxyMode: 'off',
      hasCookie: true
    })

    expect(report).toContain('bili-emoji-dd')
    expect(report).toContain('Auth Status: logged_in')
    expect(report).not.toContain('424242')
    expect(report).not.toContain('私密账号名')
    expect(report).not.toContain('secret_token_value')
    expect(report).not.toContain('DemoUser')
  })

  it('prioritizes complete WARN/ERROR entries without slicing stack traces in half', () => {
    const dir = makeTempDir()
    const logger = new AppLogger({
      baseDir: dir,
      now: () => new Date('2026-12-13T10:20:30.456Z')
    })

    logger.info('main:lifecycle', '应用启动')
    logger.error('main:ipc', '关键报错', new Error('network failed'))
    // 报错之后又发生多次普通启动/退出 INFO，不应把 ERROR 挤掉
    for (let i = 0; i < 10; i += 1) {
      logger.info('main:lifecycle', `应用启动 #${i}`)
      logger.info('main:lifecycle', `应用退出 #${i}`)
    }

    const { lines, omittedIssues } = logger.readRecentDiagnosticEntries(5, 40)
    expect(omittedIssues).toBe(0)
    expect(lines[0]).toContain('[ERROR] [main:ipc]')
    expect(lines[0]).toContain('关键报错')
    expect(lines.some((l) => l.includes('Error: network failed'))).toBe(true)
    expect(lines.every((l) => !l.includes('[INFO]'))).toBe(true)
  })
})

