import { useCallback, useMemo, useState } from 'react'
import type { DressCollectionSummary, EmotePackage, LiveEmotePack } from '@shared/types'

export type QueueItem =
  | {
      key: string
      kind: 'pkg'
      pkg: EmotePackage
      gif?: boolean
      imageCount?: number
      videoCount?: number
    }
  | {
      key: string
      kind: 'coll'
      summary: DressCollectionSummary
      imageCount?: number
      videoCount?: number
    }
  | {
      key: string
      kind: 'live'
      pack: LiveEmotePack
      imageCount: number
      videoCount: number
    }

export function packageQueueKey(pkgId: number): string {
  return `pkg:${pkgId}`
}

export function collectionQueueKey(summary: Pick<DressCollectionSummary, 'key'>): string {
  return `coll:${summary.key}`
}

export function liveQueueKey(roomId: string): string {
  return `live:${roomId}`
}

export function queueItemCover(item: QueueItem): string | null {
  if (item.kind === 'pkg') {
    return item.pkg.url || item.pkg.emote[0]?.url || null
  }
  if (item.kind === 'coll') {
    return item.summary.imageCover
  }
  return item.pack.anchorFace || item.pack.emotes[0]?.url || null
}

export function queueItemTitle(item: QueueItem): string {
  if (item.kind === 'pkg') return item.pkg.text
  if (item.kind === 'coll') return item.summary.name || item.summary.key
  return item.pack.roomName || `直播间 ${item.pack.roomId}`
}

export function queueItemKindLabel(item: QueueItem): string {
  if (item.kind === 'pkg') return '表情包'
  if (item.kind === 'coll') return '收藏集'
  return '直播间'
}

export interface DownloadQueueActions {
  items: QueueItem[]
  contains: (key: string) => boolean
  addPackage: (pkg: EmotePackage, gif?: boolean) => boolean
  addPackages: (pkgs: EmotePackage[]) => number
  addCollection: (
    summary: DressCollectionSummary,
    meta?: { imageCount?: number; videoCount?: number }
  ) => boolean
  addCollections: (summaries: DressCollectionSummary[]) => number
  addLivePack: (pack: LiveEmotePack) => boolean
  updateItemMeta: (key: string, meta: { imageCount: number; videoCount: number }) => void
  updatePackageGif: (key: string, gif: boolean) => void
  removeByKeys: (keys: Iterable<string>) => void
  clear: () => void
}

function buildPackageItem(pkg: EmotePackage, gif?: boolean): QueueItem {
  const downloadable = pkg.emote.filter((em) => Boolean(em.gifUrl || em.url)).length
  return {
    key: packageQueueKey(pkg.id),
    kind: 'pkg',
    pkg,
    gif,
    imageCount: pkg.emote.length > 0 ? downloadable : undefined,
    videoCount: pkg.emote.length > 0 ? 0 : undefined
  }
}

function buildCollectionItem(
  summary: DressCollectionSummary,
  meta?: { imageCount?: number; videoCount?: number }
): QueueItem {
  return {
    key: collectionQueueKey(summary),
    kind: 'coll',
    summary,
    imageCount: meta?.imageCount,
    videoCount: meta?.videoCount
  }
}

function buildLiveItem(pack: LiveEmotePack): QueueItem {
  return {
    key: liveQueueKey(pack.roomId),
    kind: 'live',
    pack,
    imageCount: pack.emotes.length,
    videoCount: 0
  }
}

export function useDownloadQueue(): DownloadQueueActions {
  const [items, setItems] = useState<QueueItem[]>([])
  const keySet = useMemo(() => new Set(items.map((item) => item.key)), [items])

  const contains = useCallback((key: string) => keySet.has(key), [keySet])

  const addManyInternal = useCallback((candidates: QueueItem[]): number => {
    let added = 0
    setItems((prev) => {
      const existing = new Set(prev.map((it) => it.key))
      const toAppend: QueueItem[] = []
      for (const candidate of candidates) {
        if (existing.has(candidate.key)) continue
        existing.add(candidate.key)
        toAppend.push(candidate)
      }
      added = toAppend.length
      return toAppend.length > 0 ? [...prev, ...toAppend] : prev
    })
    return added
  }, [])

  const addPackage = useCallback(
    (pkg: EmotePackage, gif?: boolean) => addManyInternal([buildPackageItem(pkg, gif)]) > 0,
    [addManyInternal]
  )

  const addPackages = useCallback(
    (pkgs: EmotePackage[]) => addManyInternal(pkgs.map((p) => buildPackageItem(p))),
    [addManyInternal]
  )

  const addCollection = useCallback(
    (summary: DressCollectionSummary, meta?: { imageCount?: number; videoCount?: number }) =>
      addManyInternal([buildCollectionItem(summary, meta)]) > 0,
    [addManyInternal]
  )

  const addCollections = useCallback(
    (summaries: DressCollectionSummary[]) =>
      addManyInternal(summaries.map((s) => buildCollectionItem(s))),
    [addManyInternal]
  )

  const addLivePack = useCallback(
    (pack: LiveEmotePack) => addManyInternal([buildLiveItem(pack)]) > 0,
    [addManyInternal]
  )

  const updateItemMeta = useCallback(
    (key: string, meta: { imageCount: number; videoCount: number }) => {
      setItems((prev) =>
        prev.map((item) =>
          item.key === key
            ? { ...item, imageCount: meta.imageCount, videoCount: meta.videoCount }
            : item
        )
      )
    },
    []
  )

  const updatePackageGif = useCallback((key: string, gif: boolean) => {
    setItems((prev) =>
      prev.map((item) => (item.key === key && item.kind === 'pkg' ? { ...item, gif } : item))
    )
  }, [])

  const removeByKeys = useCallback((keys: Iterable<string>) => {
    const keySet = new Set(keys)
    if (keySet.size === 0) return
    setItems((prev) => prev.filter((item) => !keySet.has(item.key)))
  }, [])

  const clear = useCallback(() => {
    setItems([])
  }, [])

  return useMemo(
    () => ({
      items,
      contains,
      addPackage,
      addPackages,
      addCollection,
      addCollections,
      addLivePack,
      updateItemMeta,
      updatePackageGif,
      removeByKeys,
      clear
    }),
    [
      items,
      contains,
      addPackage,
      addPackages,
      addCollection,
      addCollections,
      addLivePack,
      updateItemMeta,
      updatePackageGif,
      removeByKeys,
      clear
    ]
  )
}
