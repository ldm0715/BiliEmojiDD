import { describe, expect, it } from 'vitest'
import { biliThumbUrl, toMediaProtocolUrl } from './biliImage'

describe('biliThumbUrl', () => {
  it('appends @width webp suffix for hdslb static images and upgrades http', () => {
    expect(
      biliThumbUrl('https://i0.hdslb.com/bfs/emote/abc123.png', 256)
    ).toBe('https://i0.hdslb.com/bfs/emote/abc123.png@256w.webp')

    expect(
      biliThumbUrl('http://i1.hdslb.com/bfs/garb/card.jpg', 400)
    ).toBe('https://i1.hdslb.com/bfs/garb/card.jpg@400w.webp')
  })

  it('preserves gifs, already-resized urls, signed query urls, and non-hdslb hosts', () => {
    const gif = 'https://i0.hdslb.com/bfs/emote/anim.gif'
    expect(biliThumbUrl(gif, 256)).toBe(gif)

    const resized = 'https://i0.hdslb.com/bfs/emote/abc.png@128w.webp'
    expect(biliThumbUrl(resized, 256)).toBe(resized)

    const signed = 'https://i0.hdslb.com/bfs/emote/abc.png?sign=123'
    expect(biliThumbUrl(signed, 256)).toBe(signed)

    const thirdParty = 'https://example.com/pic.png'
    expect(biliThumbUrl(thirdParty, 256)).toBe(thirdParty)
  })

  it('handles empty or invalid urls safely', () => {
    expect(biliThumbUrl('', 256)).toBe('')
    expect(biliThumbUrl(null, 256)).toBe('')
    expect(biliThumbUrl('not-a-url', 256)).toBe('not-a-url')
  })
})

describe('toMediaProtocolUrl', () => {
  it('wraps hdslb urls in bili-media protocol and upgrades http', () => {
    expect(toMediaProtocolUrl('http://i0.hdslb.com/bfs/emote/a.png')).toBe(
      `bili-media://img?url=${encodeURIComponent('https://i0.hdslb.com/bfs/emote/a.png')}`
    )
    expect(toMediaProtocolUrl('https://i2.hdslb.com/bfs/emote/b.gif')).toBe(
      `bili-media://img?url=${encodeURIComponent('https://i2.hdslb.com/bfs/emote/b.gif')}`
    )
  })

  it('leaves non-hdslb or empty urls untouched', () => {
    expect(toMediaProtocolUrl('https://example.com/a.png')).toBe('https://example.com/a.png')
    expect(toMediaProtocolUrl('')).toBe('')
  })
})
