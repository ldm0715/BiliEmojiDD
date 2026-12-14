import type { AppPage, DressCollectionSummary } from '@shared/types'

export type GridDensity = 'compact' | 'normal' | 'large'

export type DressTab = 'plaza' | 'hot' | 'mine'

export type NavigationIntentPayload =
  | { page: 'emoji'; tab: 'all'; query?: string }
  | { page: 'emoji'; tab: 'id'; query?: string }
  | { page: 'emoji'; tab: 'live'; query?: string }
  | { page: 'dress'; tab?: DressTab; query?: string }
  | { page: 'gacha'; summary: DressCollectionSummary }

export type NavigationIntent = NavigationIntentPayload & { id: number }

export type PageMetaMap = Record<AppPage, { title: string; subtitle: string }>
