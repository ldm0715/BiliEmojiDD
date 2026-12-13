import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { PinnedSearchInput, PinnedSearchItem, PinnedSearchNamespace } from '@shared/types'

const MAX_PINNED_PER_NS = 30
const FILENAME = 'pinned_searches.json'

type PinnedMap = Record<PinnedSearchNamespace, PinnedSearchItem[]>

const ALL_NAMESPACES: PinnedSearchNamespace[] = ['emoji_id', 'live_room']

function emptyMap(): PinnedMap {
  return {
    emoji_id: [],
    live_room: []
  }
}

function normalizeItem(raw: unknown): PinnedSearchItem | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const query = typeof obj.query === 'string' ? obj.query.trim() : ''
  if (!query) return null
  const label = typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim() : query
  const coverUrl =
    typeof obj.coverUrl === 'string' && obj.coverUrl.trim() ? obj.coverUrl.trim() : undefined
  const pinnedAt =
    typeof obj.pinnedAt === 'number' && Number.isFinite(obj.pinnedAt) && obj.pinnedAt > 0
      ? obj.pinnedAt
      : Date.now()
  return coverUrl ? { query, label, coverUrl, pinnedAt } : { query, label, pinnedAt }
}

/**
 * 常用固定搜索持久化（按 namespace 分表，支持带名称与封面的快捷直达）
 */
export class PinnedSearchStore {
  readonly filePath: string
  private data: PinnedMap

  constructor(baseDir: string) {
    this.filePath = join(baseDir, FILENAME)
    this.data = this.load()
  }

  private load(): PinnedMap {
    const out = emptyMap()
    if (!existsSync(this.filePath)) return out
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as Record<string, unknown>
      if (!parsed || typeof parsed !== 'object') return out
      for (const ns of ALL_NAMESPACES) {
        const list = parsed[ns]
        if (!Array.isArray(list)) continue
        const seen = new Set<string>()
        const normalized: PinnedSearchItem[] = []
        for (const raw of list) {
          const item = normalizeItem(raw)
          if (!item || seen.has(item.query)) continue
          seen.add(item.query)
          normalized.push(item)
          if (normalized.length >= MAX_PINNED_PER_NS) break
        }
        out[ns] = normalized
      }
    } catch {
      return out
    }
    return out
  }

  private save(): void {
    const part = `${this.filePath}.part`
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      writeFileSync(part, JSON.stringify(this.data, null, 2), 'utf8')
      renameSync(part, this.filePath)
    } catch {
      try {
        if (existsSync(part)) unlinkSync(part)
      } catch {
        // ignore
      }
    }
  }

  list(ns: PinnedSearchNamespace): PinnedSearchItem[] {
    return (this.data[ns] ?? []).map((item) => ({ ...item }))
  }

  pin(ns: PinnedSearchNamespace, input: PinnedSearchInput): PinnedSearchItem[] {
    const query = (input.query ?? '').trim()
    if (!query) return this.list(ns)
    const label = (input.label ?? '').trim() || query
    const coverUrl = input.coverUrl?.trim() || undefined
    const current = this.data[ns] ?? []
    const existing = current.find((item) => item.query === query)
    const nextItem: PinnedSearchItem = coverUrl
      ? { query, label, coverUrl, pinnedAt: existing?.pinnedAt ?? Date.now() }
      : { query, label, pinnedAt: existing?.pinnedAt ?? Date.now() }

    const next = existing
      ? current.map((item) => (item.query === query ? nextItem : item))
      : [nextItem, ...current].slice(0, MAX_PINNED_PER_NS)

    this.data[ns] = next
    this.save()
    return this.list(ns)
  }

  unpin(ns: PinnedSearchNamespace, query: string): PinnedSearchItem[] {
    const trimmed = (query ?? '').trim()
    const current = this.data[ns] ?? []
    const next = current.filter((item) => item.query !== trimmed)
    if (next.length !== current.length) {
      this.data[ns] = next
      this.save()
    }
    return this.list(ns)
  }
}
