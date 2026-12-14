import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it } from 'vitest'
import { MockAgent } from 'undici'
import {
  AuthRequiredError,
  BiliClient,
  Downloader,
  DressNotFoundError,
  EmojiNotFoundError,
  ValidationError,
  collectionFolderName,
  downloadMixedBatch,
  extractCookieFromCrossDomain,
  extractCookieFromSetHeaders,
  fetchAccount,
  fetchAllPackages,
  fetchCertainEmoji,
  fetchCertainLottery,
  fetchDressFeed,
  fetchDressGachaPool,
  fetchDressHotRank,
  fetchMyDressCollections,
  fetchFollowedLiveAnchors,
  fetchLiveEmotes,
  generateQrCode,
  joinCookieFields,
  liveEmoteExpectedExt,
  liveEmoteFileExt,
  liveEmoteIsGif,
  liveFolderName,
  normalizeHdSlbUrl,
  normalizeProxy,
  packageFolderName,
  parseChromiumProxyResult,
  parseDressSummary,
  parseLiveEmoticons,
  parseLiveInput,
  parsePollState,
  pollQrCode,
  redactProxy,
  resolveLiveInput,
  sanitizeFilename,
  sanitizeUrl,
  searchDress,
  sniffFormat,
  validateProxy
} from './index'

const PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('fake-png-body')
])
const GIF_BYTES = Buffer.concat([Buffer.from('GIF89a', 'ascii'), Buffer.from('fake-gif')])
const WEBP_BYTES = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.from('VP8 ')
])
const MP4_BYTES = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18]),
  Buffer.from('ftypisom', 'ascii'),
  Buffer.from([0x00, 0x00, 0x02, 0x00])
])

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'biliemojidd-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('sanitize & errors', () => {
  it('cleans invalid Windows chars, control chars, trailing dots, and reserved names', () => {
    expect(sanitizeFilename('hello:world/test?*，。！？')).toBe('hello_world_test______')
    expect(sanitizeFilename('  foo.bar...  ')).toBe('foo.bar')
    expect(sanitizeFilename('***')).toBe('unnamed')
    expect(sanitizeFilename('CON')).toBe('_CON')
    expect(sanitizeFilename('com1.txt')).toBe('_com1.txt')
  })

  it('builds consistent folder names', () => {
    expect(packageFolderName({ id: 123, text: '测试:表情' })).toBe('测试_表情 [123]')
    expect(collectionFolderName('收藏集/第一期')).toBe('收藏集_第一期')
    expect(liveFolderName({ roomId: '5236391', roomName: '主播A' })).toBe('主播A [5236391]')
  })

  it('sanitizes url query and fragment', () => {
    expect(sanitizeUrl('https://api.bilibili.com/x/test?key=secret#frag')).toBe(
      'https://api.bilibili.com/x/test'
    )
  })
})

describe('proxy utilities', () => {
  it('normalizes, validates, and redacts proxy addresses (including @ in password)', () => {
    expect(normalizeProxy('127.0.0.1:7890')).toBe('http://127.0.0.1:7890')
    expect(validateProxy('socks5://127.0.0.1:7891')).toBe('socks5://127.0.0.1:7891')
    expect(validateProxy('')).toBe('')
    expect(() => validateProxy('http://127.0.0.1:7890 extra')).toThrow(ValidationError)
    expect(() => validateProxy('ftp://127.0.0.1:21')).toThrow(ValidationError)
    expect(redactProxy('http://user:p@ss@word@127.0.0.1:8080')).toBe(
      'http://user:***@127.0.0.1:8080'
    )
    expect(parseChromiumProxyResult('PROXY 127.0.0.1:7890; DIRECT')).toBe('http://127.0.0.1:7890')
    expect(parseChromiumProxyResult('SOCKS5 127.0.0.1:7891')).toBe('socks5://127.0.0.1:7891')
    expect(parseChromiumProxyResult('DIRECT')).toBe('')
  })
})

describe('models & format sniffing', () => {
  it('normalizes hdslb http urls to https only', () => {
    expect(normalizeHdSlbUrl('http://i0.hdslb.com/bfs/emote/a.png')).toBe(
      'https://i0.hdslb.com/bfs/emote/a.png'
    )
    expect(normalizeHdSlbUrl('http://example.com/a.png')).toBe('http://example.com/a.png')
  })

  it('identifies dlc_act collections vs ip dressings from raw properties', () => {
    const coll = parseDressSummary({
      item_id: '1001',
      part_id: '0',
      name: '某收藏集',
      properties: {
        type: 'dlc_act',
        dlc_act_id: '1001',
        dlc_lottery_id: '2002',
        image_cover: 'http://i0.hdslb.com/cover.jpg',
        sale_bp_forever_raw: '2800'
      }
    })
    expect(coll.isCollection).toBe(true)
    expect(coll.categoryName).toBe('收藏集')
    expect(coll.key).toBe('dlc:1001:2002')
    expect(coll.salePriceYuan).toBe(28)
    expect(coll.imageCover).toBe('https://i0.hdslb.com/cover.jpg')

    const ipDress = parseDressSummary({
      item_id: '999',
      part_id: 6,
      name: '普通装扮',
      properties: { type: 'ip' }
    })
    expect(ipDress.isCollection).toBe(false)
    expect(ipDress.categoryName).toBe('装扮')
    expect(ipDress.key).toBe('item:999')
  })

  it('sniffs PNG, GIF, WEBP, MP4 magic headers', () => {
    expect(sniffFormat(PNG_BYTES)).toBe('.png')
    expect(sniffFormat(GIF_BYTES)).toBe('.gif')
    expect(sniffFormat(WEBP_BYTES)).toBe('.webp')
    expect(sniffFormat(MP4_BYTES)).toBe('.mp4')
    expect(sniffFormat(Buffer.from('not-media'))).toBeNull()
  })
})

describe('login helpers & API', () => {
  it('parses poll states and extracts cookies without URL-decoding crossDomain query', () => {
    expect(parsePollState({ code: 86101 })).toBe('waiting')
    expect(parsePollState({ code: 86090 })).toBe('scanned')
    expect(parsePollState({ code: 0 })).toBe('confirmed')
    expect(parsePollState({ code: 86038 })).toBe('expired')
    expect(parsePollState({ code: 99999 })).toBe('expired')
    expect(parsePollState({})).toBe('expired')

    const fromHeaders = extractCookieFromSetHeaders([
      'SESSDATA=abc%2C123; Path=/; HttpOnly',
      'bili_jct=jctval; Path=/',
      'DedeUserID=42; Path=/',
      'unknown=ignored'
    ])
    expect(joinCookieFields(fromHeaders)).toBe('SESSDATA=abc%2C123; bili_jct=jctval; DedeUserID=42')

    const fromQuery = extractCookieFromCrossDomain({
      url: 'https://passport.biligame.com/x/passport-login/web/crossDomain?DedeUserID=42&SESSDATA=raw%2Cval&sid=s1'
    })
    expect(joinCookieFields(fromQuery)).toBe('SESSDATA=raw%2Cval; DedeUserID=42; sid=s1')
  })

  it('generates QR, polls login, and fetches account via mocked HTTP', async () => {
    const mock = new MockAgent()
    mock.disableNetConnect()

    const passport = mock.get('https://passport.bilibili.com')
    passport
      .intercept({ path: '/x/passport-login/web/qrcode/generate', method: 'GET' })
      .reply(200, {
        code: 0,
        data: { url: 'https://passport.bilibili.com/h5-app/passport/login/scan?navhide=1', qrcode_key: 'k123' }
      })

    passport
      .intercept({ path: '/x/passport-login/web/qrcode/poll?qrcode_key=k123', method: 'GET' })
      .reply(
        200,
        { code: 0, data: { code: 0, url: '' } },
        {
          headers: {
            'content-type': 'application/json',
            'set-cookie': 'SESSDATA=sess%2C1; Path=/'
          }
        }
      )

    const api = mock.get('https://api.bilibili.com')
    api
      .intercept({ path: '/x/web-interface/nav', method: 'GET' })
      .reply(200, {
        code: 0,
        data: { isLogin: true, mid: 10086, uname: '测试UP', face: 'http://i0.hdslb.com/face.jpg' }
      })

    const qr = await generateQrCode({ dispatcher: mock })
    expect(qr.key).toBe('k123')
    expect(qr.ttlSeconds).toBe(180)

    const polled = await pollQrCode('k123', { dispatcher: mock })
    expect(polled).toEqual({ state: 'confirmed', cookie: 'SESSDATA=sess%2C1' })

    const account = await fetchAccount('SESSDATA=sess%2C1', { dispatcher: mock })
    expect(account).toEqual({
      mid: 10086,
      name: '测试UP',
      face: 'https://i0.hdslb.com/face.jpg'
    })

    await mock.close()
  })
})

describe('emoji, dress, live APIs', () => {
  it('fetches emoji packages and handles auth / not-found errors', async () => {
    await expect(fetchAllPackages({ cookie: '' })).rejects.toBeInstanceOf(AuthRequiredError)

    const mock = new MockAgent()
    mock.disableNetConnect()
    const api = mock.get('https://api.bilibili.com')

    api
      .intercept({ path: '/x/emote/package?business=REPLY&ids=404', method: 'GET' })
      .reply(200, { code: 0, data: { packages: [] } })

    api
      .intercept({ path: '/x/emote/package?business=REPLY&ids=77', method: 'GET' })
      .reply(200, {
        code: 0,
        data: {
          packages: [
            {
              id: 77,
              text: '小电视',
              url: 'http://i0.hdslb.com/cover.png',
              emote: [{ id: 1, text: '[笑]', url: 'http://i0.hdslb.com/1.png', gif_url: 'http://i0.hdslb.com/1.gif' }]
            }
          ]
        }
      })

    api
      .intercept({ path: '/x/garb/v2/mall/home/search?key_word=none', method: 'GET' })
      .reply(200, { code: 0, data: { list: [] } })

    await expect(fetchCertainEmoji(404, { dispatcher: mock })).rejects.toBeInstanceOf(
      EmojiNotFoundError
    )
    const pkg = await fetchCertainEmoji(77, { dispatcher: mock })
    expect(pkg.hasGif).toBe(true)
    expect(pkg.emote[0].gifUrl).toBe('https://i0.hdslb.com/1.gif')

    await expect(searchDress('none', 10, { dispatcher: mock })).rejects.toBeInstanceOf(
      DressNotFoundError
    )

    api
      .intercept({ path: '/x/vas/dlc_act/act/list?scene=1&site=0', method: 'GET' })
      .reply(200, {
        code: 0,
        data: {
          is_more: true,
          site: 20,
          list: [
            {
              act_id: 112882,
              lottery_id: 112883,
              act_name: '某期收藏集',
              act_pic: 'http://i0.hdslb.com/bfs/garb/demo.jpg',
              sale_price: 9900
            },
            {
              act_id: 0,
              lottery_id: 0,
              act_name: '',
              act_pic: '',
              sale_price: 0
            },
            {
              act_id: 112884,
              lottery_id: 0,
              act_name: '缺 lottery_id 的脏项',
              act_pic: '',
              sale_price: 0
            }
          ]
        }
      })

    const feed = await fetchDressFeed(0, { dispatcher: mock })
    expect(feed.isMore).toBe(true)
    expect(feed.nextSite).toBe(20)
    expect(feed.items).toHaveLength(1)
    expect(feed.items[0]).toMatchObject({
      key: 'dlc:112882:112883',
      name: '某期收藏集',
      dlcActId: '112882',
      dlcLotteryId: '112883',
      imageCover: 'https://i0.hdslb.com/bfs/garb/demo.jpg',
      salePriceYuan: 9.9,
      isCollection: true,
      categoryName: '收藏集'
    })

    await mock.close()
  })

  it('fetches hot rank pages without cookie, preserves rank, and filters non-collection suits', async () => {
    const mock = new MockAgent()
    mock.disableNetConnect()
    mock
      .get('https://api.bilibili.com')
      .intercept({
        path: '/x/garb/mall_v2/hot',
        query: { type: 'monthly', pn: '2' }
      })
      .reply(200, {
        code: 0,
        data: {
          has_more: true,
          list: [
            {
              goods_type: 1,
              item_id: 433144701,
              sub_item_id: 4331447011,
              name: '普通装扮项',
              cover: 'http://i0.hdslb.com/bfs/garb/suit.jpg',
              price: 2500,
              sale_count_desc: '已售9千+份'
            },
            {
              goods_type: 4,
              item_id: 115462,
              sub_item_id: 115463,
              name: '热榜收藏集',
              cover: 'http://i0.hdslb.com/bfs/garb/hot.jpg',
              price: 990,
              sale_count_desc: '已售5万+份'
            }
          ]
        }
      })

    const page = await fetchDressHotRank('monthly', 2, { dispatcher: mock })
    expect(page.hasMore).toBe(true)
    expect(page.nextPage).toBe(3)
    expect(page.items).toHaveLength(1)
    expect(page.items[0]).toMatchObject({
      key: 'dlc:115462:115463',
      name: '热榜收藏集',
      dlcActId: '115462',
      dlcLotteryId: '115463',
      imageCover: 'https://i0.hdslb.com/bfs/garb/hot.jpg',
      salePriceYuan: 9.9,
      rank: 22,
      saleCountDesc: '已售5万+份',
      isCollection: true
    })

    await mock.close()
  })

  it('builds gacha pool using official holding_rate and falls back to tier weights when asset_bag fails', async () => {
    const mock = new MockAgent()
    mock.disableNetConnect()
    const pool = mock.get('https://api.bilibili.com')

    pool
      .intercept({
        path: '/x/vas/dlc_act/lottery_home_detail',
        query: { act_id: '107', lottery_id: '11' }
      })
      .reply(200, {
        code: 0,
        data: {
          id: 11,
          name: '江湖入怀',
          item_list: [
            {
              card_info: {
                card_type_id: 1,
                card_name: '大隐藏卡',
                card_img_download: 'http://i0.hdslb.com/bfs/garb/a.png',
                card_scarcity: 40,
                video_list: []
              }
            },
            {
              card_info: {
                card_type_id: 2,
                card_name: '普通卡',
                card_img_download: 'http://i0.hdslb.com/bfs/garb/b.png',
                card_scarcity: 10,
                video_list: []
              }
            }
          ]
        }
      })

    pool
      .intercept({
        path: '/x/vas/dlc_act/asset_bag',
        query: { act_id: '107', lottery_id: '11' }
      })
      .reply(200, {
        code: 0,
        data: {
          item_list: [
            { card_item: { card_type_id: 1, card_name: '大隐藏卡', holding_rate: 10 } },
            { card_item: { card_type_id: 2, card_name: '普通卡', holding_rate: 990 } }
          ]
        }
      })

    const gacha = await fetchDressGachaPool(107, 11, { dispatcher: mock })
    expect(gacha.ratesSource).toBe('official')
    expect(gacha.cards).toHaveLength(2)
    expect(gacha.cards[0].probability).toBeCloseTo(0.01, 5)
    expect(gacha.cards[1].probability).toBeCloseTo(0.99, 5)

    // asset_bag 失败时回退到标准稀有度权重
    pool
      .intercept({
        path: '/x/vas/dlc_act/lottery_home_detail',
        query: { act_id: '107', lottery_id: '12' }
      })
      .reply(200, {
        code: 0,
        data: {
          id: 12,
          name: '回退测试',
          item_list: [
            {
              card_info: {
                card_type_id: 1,
                card_name: '大隐藏卡',
                card_img_download: 'http://i0.hdslb.com/bfs/garb/a.png',
                card_scarcity: 40,
                video_list: []
              }
            },
            {
              card_info: {
                card_type_id: 2,
                card_name: '普通卡',
                card_img_download: 'http://i0.hdslb.com/bfs/garb/b.png',
                card_scarcity: 10,
                video_list: []
              }
            }
          ]
        }
      })

    pool
      .intercept({
        path: '/x/vas/dlc_act/asset_bag',
        query: { act_id: '107', lottery_id: '12' }
      })
      .reply(500, { code: -500 })

    const fallback = await fetchDressGachaPool(107, 12, { dispatcher: mock, maxRetries: 0 })
    expect(fallback.ratesSource).toBe('fallback')
    expect(fallback.cards[0].probability).toBeCloseTo(50 / 8550, 5)
    expect(fallback.cards[1].probability).toBeCloseTo(8500 / 8550, 5)

    await mock.close()
  })

  it('fetches owned collections, filters unowned lotteries, and falls back when all owned counts are 0', async () => {
    await expect(fetchMyDressCollections()).rejects.toBeInstanceOf(AuthRequiredError)

    const mock = new MockAgent()
    mock.disableNetConnect()
    const pool = mock.get('https://api.bilibili.com')

    pool
      .intercept({
        path: '/x/vas/smelt/my_decompose/info',
        query: { scene: '1' }
      })
      .reply(200, {
        code: 0,
        data: {
          list: [
            { act_id: 100868, act_name: '装扮小姐姐收藏集', card_num: 5 },
            { act_id: 270, act_name: '2233·鎏金日', card_num: 1 }
          ]
        }
      })

    pool
      .intercept({
        path: '/x/vas/dlc_act/act/basic',
        query: { act_id: '100868' }
      })
      .reply(200, {
        code: 0,
        data: {
          act_title: '装扮小姐姐收藏集',
          act_square_img: 'http://i0.hdslb.com/bfs/act.jpg',
          lottery_list: [
            {
              lottery_id: 100869,
              lottery_name: '生日庆典',
              lottery_square_img: 'http://i0.hdslb.com/bfs/lot1.jpg',
              item_owned_cnt: 2,
              item_total_cnt: 8,
              price: 9900
            },
            {
              lottery_id: 103604,
              lottery_name: '百变衣橱',
              lottery_square_img: 'http://i0.hdslb.com/bfs/lot2.jpg',
              item_owned_cnt: 0,
              item_total_cnt: 8,
              price: 9900
            }
          ]
        }
      })

    pool
      .intercept({
        path: '/x/vas/dlc_act/act/basic',
        query: { act_id: '270' }
      })
      .reply(200, {
        code: 0,
        data: {
          act_title: '2233·鎏金日',
          act_square_img: 'http://i0.hdslb.com/bfs/act270.jpg',
          lottery_list: [
            {
              lottery_id: 240,
              lottery_name: '2023最美的夜',
              lottery_square_img: '',
              item_owned_cnt: 0,
              item_total_cnt: 23,
              price: 0
            }
          ]
        }
      })

    const mine = await fetchMyDressCollections({
      cookie: 'SESSDATA=demo',
      dispatcher: mock
    })
    expect(mine).toHaveLength(2)
    expect(mine[0]).toMatchObject({
      key: 'dlc:100868:100869',
      name: '装扮小姐姐收藏集 · 生日庆典',
      imageCover: 'https://i0.hdslb.com/bfs/lot1.jpg',
      salePriceYuan: 9.9,
      ownedCount: 2,
      totalCount: 8,
      cardNum: 5,
      isCollection: true
    })
    expect(mine[1]).toMatchObject({
      key: 'dlc:270:240',
      name: '2233·鎏金日 · 2023最美的夜',
      imageCover: 'https://i0.hdslb.com/bfs/act270.jpg',
      salePriceYuan: null,
      ownedCount: 0,
      totalCount: 23,
      cardNum: 1,
      isCollection: true
    })

    await mock.close()
  })

  it('filters live room exclusive emoticons strictly by room_<id>_ prefix', async () => {
    const payload = {
      code: 0,
      data: {
        data: [
          {
            emoticons: [
              {
                emoji: '本房间动图',
                url: 'http://i0.hdslb.com/a.webp',
                emoticon_unique: 'room_5236_1',
                is_dynamic: 0
              },
              {
                emoji: '假动图静态PNG',
                url: 'http://i0.hdslb.com/b.png',
                emoticon_unique: 'room_5236_2',
                is_dynamic: 1
              },
              {
                emoji: '撞前缀房间',
                url: 'http://i0.hdslb.com/c.png',
                emoticon_unique: 'room_52361_1'
              },
              {
                emoji: '重复去重',
                url: 'http://i0.hdslb.com/a.webp',
                emoticon_unique: 'room_5236_1'
              }
            ]
          }
        ]
      }
    }

    const list = parseLiveEmoticons(payload, '5236')
    expect(list).toHaveLength(2)
    expect(list[0]).toMatchObject({ text: '本房间动图', isGif: true, url: 'https://i0.hdslb.com/a.webp' })
    expect(list[1]).toMatchObject({ text: '假动图静态PNG', isGif: false })
    expect(liveEmoteIsGif('https://i0.hdslb.com/x.apng')).toBe(false)
    expect(liveEmoteFileExt('https://i0.hdslb.com/x.apng')).toBe('.apng')
    expect(liveEmoteExpectedExt('https://i0.hdslb.com/x.apng')).toBeUndefined()

    const mock = new MockAgent()
    mock.disableNetConnect()
    const live = mock.get('https://api.live.bilibili.com')
    live
      .intercept({
        path: '/xlive/web-ucenter/v2/emoticon/GetEmoticons?platform=pc&room_id=5236',
        method: 'GET'
      })
      .reply(200, payload)
    live
      .intercept({ path: '/room/v1/Room/get_info?room_id=5236', method: 'GET' })
      .reply(200, { code: 0, data: { uid: 999 } })
    live
      .intercept({ path: '/live_user/v1/Master/info?uid=999', method: 'GET' })
      .reply(200, { code: 0, data: { info: { uname: '某主播', face: 'http://i0.hdslb.com/f.jpg' } } })

    const pack = await fetchLiveEmotes('5236', { cookie: 'SESSDATA=ok', dispatcher: mock })
    expect(pack.roomName).toBe('某主播')
    expect(pack.anchorFace).toBe('https://i0.hdslb.com/f.jpg')
    expect(pack.emotes).toHaveLength(2)

    await mock.close()
  })

  it('parses live URLs/UIDs, resolves room by UID, and loads followed live anchors', async () => {
    expect(parseLiveInput('5236391')).toEqual({
      kind: 'room',
      roomId: '5236391',
      source: 'room_id'
    })
    expect(parseLiveInput('https://live.bilibili.com/5236391?from=search')).toEqual({
      kind: 'room',
      roomId: '5236391',
      source: 'room_url'
    })
    expect(parseLiveInput('https://live.bilibili.com/blanc/5236391')).toEqual({
      kind: 'room',
      roomId: '5236391',
      source: 'room_url'
    })
    expect(parseLiveInput('https://space.bilibili.com/322892/dynamic')).toEqual({
      kind: 'uid',
      uid: 322892,
      source: 'space_url'
    })
    expect(parseLiveInput('uid:322892')).toEqual({
      kind: 'uid',
      uid: 322892,
      source: 'uid'
    })
    expect(parseLiveInput('某个UP主')).toEqual({
      kind: 'keyword',
      keyword: '某个UP主'
    })

    const mock = new MockAgent()
    mock.disableNetConnect()
    const live = mock.get('https://api.live.bilibili.com')
    live
      .intercept({ path: '/room/v1/Room/getRoomInfoOld?mid=322892', method: 'GET' })
      .reply(200, { code: 0, data: { roomStatus: 1, roomid: 5441 } })
    live
      .intercept({
        path: '/xlive/web-ucenter/user/following?page=1&page_size=29&ignoreRecord=1&hit_ab=true',
        method: 'GET'
      })
      .reply(200, {
        code: 0,
        data: {
          totalPage: 1,
          list: [
            {
              roomid: 5441,
              uid: 322892,
              uname: '测试主播A',
              face: 'http://i0.hdslb.com/a.jpg',
              title: '开播标题',
              live_status: 1
            },
            {
              roomid: 0,
              uid: 100,
              uname: '无直播间用户',
              face: '',
              title: '',
              live_status: 0
            }
          ]
        }
      })

    const resolved = await resolveLiveInput('https://space.bilibili.com/322892', {
      dispatcher: mock
    })
    expect(resolved).toEqual({ roomId: '5441', source: 'space_url', uid: 322892 })

    const anchors = await fetchFollowedLiveAnchors({ cookie: 'SESSDATA=ok', dispatcher: mock })
    expect(anchors).toEqual([
      {
        roomId: '5441',
        uid: 322892,
        uname: '测试主播A',
        face: 'https://i0.hdslb.com/a.jpg',
        title: '开播标题',
        liveStatus: 1
      }
    ])

    await mock.close()
  })
})

describe('Downloader & downloadMixedBatch', () => {
  it('validates magic headers, rejects HTML, skips existing files, and writes atomically', async () => {
    const dir = makeTempDir()
    const mock = new MockAgent()
    mock.disableNetConnect()
    const cdn = mock.get('https://cdn.example.com')

    cdn.intercept({ path: '/ok.png', method: 'GET' }).reply(200, PNG_BYTES)
    cdn.intercept({ path: '/html.png', method: 'GET' }).reply(200, '<!DOCTYPE html><html>404</html>')
    cdn.intercept({ path: '/wrong.png', method: 'GET' }).reply(200, GIF_BYTES)

    const existingFile = join(dir, 'already.png')
    writeFileSync(existingFile, PNG_BYTES)

    const downloader = new Downloader({ maxWorkers: 2, retries: 0, dispatcher: mock })
    const { results } = await downloader.downloadMany([
      { url: 'https://cdn.example.com/ok.png', target: join(dir, 'ok.png'), expectedExt: '.png' },
      { url: 'https://cdn.example.com/skip.png', target: existingFile, expectedExt: '.png' },
      { url: 'https://cdn.example.com/html.png', target: join(dir, 'html.png'), expectedExt: '.png' },
      { url: 'https://cdn.example.com/wrong.png', target: join(dir, 'wrong.png'), expectedExt: '.png' }
    ])

    expect(results.map((r) => r.status)).toEqual(['success', 'skipped', 'failed', 'failed'])
    expect(readFileSync(join(dir, 'ok.png')).equals(PNG_BYTES)).toBe(true)

    await downloader.close()
    await mock.close()
  })

  it('downloads mixed batch (package + collection + live) and computes per-item outcomes', async () => {
    const dir = makeTempDir()
    const mock = new MockAgent()
    mock.disableNetConnect()

    const api = mock.get('https://api.bilibili.com')
    api
      .intercept({ path: '/x/emote/package?business=REPLY&ids=10', method: 'GET' })
      .reply(200, {
        code: 0,
        data: {
          packages: [
            {
              id: 10,
              text: '表情包A',
              emote: [{ id: 1, text: '开心', url: 'https://cdn.example.com/e1.png' }]
            }
          ]
        }
      })
    api
      .intercept({ path: '/x/vas/dlc_act/lottery_home_detail?act_id=1&lottery_id=2', method: 'GET' })
      .reply(200, {
        code: 0,
        data: {
          id: 2,
          name: '收藏集B',
          item_list: [
            {
              card_info: {
                card_id: 100,
                card_name: '卡片1',
                card_img_download: 'https://cdn.example.com/c1.png',
                video_list: ['https://cdn.example.com/v1.mp4']
              }
            }
          ]
        }
      })

    const cdn = mock.get('https://cdn.example.com')
    cdn.intercept({ path: '/e1.png', method: 'GET' }).reply(200, PNG_BYTES)
    cdn.intercept({ path: '/c1.png', method: 'GET' }).reply(200, PNG_BYTES)
    cdn.intercept({ path: '/v1.mp4', method: 'GET' }).reply(200, MP4_BYTES)
    cdn.intercept({ path: '/l1.webp', method: 'GET' }).reply(200, WEBP_BYTES)

    const collSummary = parseDressSummary({
      name: '收藏集B',
      properties: { type: 'dlc_act', dlc_act_id: '1', dlc_lottery_id: '2' }
    })

    const report = await downloadMixedBatch(
      {
        packageIds: [10],
        collections: [collSummary],
        livePacks: [
          {
            roomId: '888',
            roomName: '直播间C',
            anchorFace: '',
            emotes: [{ text: '打call', url: 'https://cdn.example.com/l1.webp', unique: 'room_888_1', isGif: true }]
          }
        ]
      },
      {
        destDir: dir,
        dressMode: 'both',
        maxWorkers: 4,
        dispatcher: mock
      }
    )

    expect(report.ok).toBe(4)
    expect(report.failed).toBe(0)
    expect(report.outcomes['pkg:10']).toEqual({ total: 1, failed: 0, allOk: true })
    expect(report.outcomes['coll:dlc:1:2']).toEqual({ total: 2, failed: 0, allOk: true })
    expect(report.outcomes['live:888']).toEqual({ total: 1, failed: 0, allOk: true })

    await mock.close()
  })

  it('respects per-package gif preference in packageGifMap during mixed batch download', async () => {
    const dir = makeTempDir()
    const mock = new MockAgent()
    mock.disableNetConnect()

    const api = mock.get('https://api.bilibili.com')
    api
      .intercept({ path: '/x/emote/package?business=REPLY&ids=20', method: 'GET' })
      .reply(200, {
        code: 0,
        data: {
          packages: [
            {
              id: 20,
              text: '动图包A',
              emote: [
                {
                  id: 1,
                  text: '跳跳',
                  url: 'https://cdn.example.com/a.png',
                  gif_url: 'https://cdn.example.com/a.gif'
                }
              ]
            }
          ]
        }
      })
    api
      .intercept({ path: '/x/emote/package?business=REPLY&ids=21', method: 'GET' })
      .reply(200, {
        code: 0,
        data: {
          packages: [
            {
              id: 21,
              text: '动图包B',
              emote: [
                {
                  id: 2,
                  text: '跑跑',
                  url: 'https://cdn.example.com/b.png',
                  gif_url: 'https://cdn.example.com/b.gif'
                }
              ]
            }
          ]
        }
      })

    const cdn = mock.get('https://cdn.example.com')
    cdn.intercept({ path: '/a.png', method: 'GET' }).reply(200, PNG_BYTES)
    cdn.intercept({ path: '/b.gif', method: 'GET' }).reply(200, GIF_BYTES)

    const report = await downloadMixedBatch(
      {
        packageIds: [20, 21],
        packageGifMap: { 20: false, 21: true }
      },
      {
        destDir: dir,
        maxWorkers: 2,
        dispatcher: mock
      }
    )

    expect(report.ok).toBe(2)
    expect(report.failed).toBe(0)
    expect(report.results.map((r) => r.url).sort()).toEqual([
      'https://cdn.example.com/a.png',
      'https://cdn.example.com/b.gif'
    ])

    await mock.close()
  })

  it('supports fetchCertainLottery directly via shared BiliClient', async () => {
    const mock = new MockAgent()
    mock.disableNetConnect()
    const api = mock.get('https://api.bilibili.com')
    api
      .intercept({ path: '/x/vas/dlc_act/lottery_home_detail?act_id=5&lottery_id=6', method: 'GET' })
      .reply(200, {
        code: 0,
        data: { id: 6, name: '单测集', item_list: [{ card_info: { card_name: '图', card_img_download: 'http://i0.hdslb.com/x.png' } }] }
      })

    const client = new BiliClient({ dispatcher: mock })
    const coll = await fetchCertainLottery(5, 6, { client })
    expect(coll.name).toBe('单测集')
    expect(coll.itemList[0].cardImgDownload).toBe('https://i0.hdslb.com/x.png')
    await client.close()
    await mock.close()
  })
})
