import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import type { SearchHistoryNamespace } from '@shared/types'

const MAX_ITEMS_PER_NS = 10
const FILENAME = 'search_history.json'

type HistoryMap = Record<SearchHistoryNamespace, string[]>

const ALL_NAMESPACES: SearchHistoryNamespace[] = ['dress', 'emoji_id', 'emoji_filter', 'live_room']

function emptyMap(): HistoryMap {
  return {
    dress: [],
    emoji_id: [],
    emoji_filter: [],
    live_room: []
  }
}

/**
 * 搜索历史持久化（按 namespace 分表，每表保留最多 10 条 MRU）
 */
export class SearchHistoryStore {
  readonly filePath: string
  private data: HistoryMap

  constructor(baseDir: string) {
    this.filePath = join(baseDir, FILENAME)
    this.data = this.load()
  }

  private load(): HistoryMap {
    const out = emptyMap()
    if (!existsSync(this.filePath)) return out
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as Record<string, unknown>
      if (!parsed || typeof parsed !== 'object') return out
      for (const ns of ALL_NAMESPACES) {
        const list = parsed[ns]
        if (Array.isArray(list)) {
          out[ns] = list
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .slice(0, MAX_ITEMS_PER_NS)
        }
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

  list(ns: SearchHistoryNamespace): string[] {
    return [...(this.data[ns] ?? [])]
  }

  add(ns: SearchHistoryNamespace, query: string): string[] {
    const trimmed = (query ?? '').trim()
    if (!trimmed) return this.list(ns)
    const current = this.data[ns] ?? []
    const next = [trimmed, ...current.filter((item) => item !== trimmed)].slice(0, MAX_ITEMS_PER_NS)
    this.data[ns] = next
    this.save()
    return [...next]
  }

  remove(ns: SearchHistoryNamespace, query: string): string[] {
    const current = this.data[ns] ?? []
    const next = current.filter((item) => item !== query)
    this.data[ns] = next
    this.save()
    return [...next]
  }

  clear(ns: SearchHistoryNamespace): string[] {
    this.data[ns] = []
    this.save()
    return []
  }
}
