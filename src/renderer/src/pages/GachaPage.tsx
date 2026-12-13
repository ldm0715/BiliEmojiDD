import { memo, useEffect, useRef, useState } from 'react'
import type { DressCollectionSummary } from '@shared/types'
import { DressGachaPanel } from '@/components/gacha/DressGachaPanel'
import type { NavigationIntent } from '@/types/navigation'

interface GachaPageProps {
  active: boolean
  intent: NavigationIntent | null
  onIntentConsumed: (id: number) => void
}

/**
 * 独立主导航页：收藏集模拟抽卡
 * 自动拉取热榜/广场第 1 页作为快捷选池列表，也支持从收藏集详情页通过 NavigationIntent 一键带入卡池
 */
export const GachaPage = memo(function GachaPage({
  active,
  intent,
  onIntentConsumed
}: GachaPageProps) {
  const [selectedSummary, setSelectedSummary] = useState<DressCollectionSummary | null>(null)
  const [quickPools, setQuickPools] = useState<DressCollectionSummary[]>([])
  const loadedQuickRef = useRef(false)

  // 响应从收藏集详情页点「模拟抽卡」跳转过来的意图
  useEffect(() => {
    if (!intent || intent.page !== 'gacha') return
    setSelectedSummary(intent.summary)
    onIntentConsumed(intent.id)
  }, [intent, onIntentConsumed])

  // 首次进入页面时拉取热榜 + 广场第 1 页作为推荐卡池（均有本地磁盘缓存）
  useEffect(() => {
    if (!active || loadedQuickRef.current) return
    loadedQuickRef.current = true
    void Promise.all([
      window.api.getDressHotRank('daily', 1).catch(() => null),
      window.api.getDressFeed(0).catch(() => null)
    ]).then(([hot, feed]) => {
      const merged: DressCollectionSummary[] = []
      const seen = new Set<string>()
      for (const item of [...(hot?.items ?? []), ...(feed?.items ?? [])]) {
        if (!item.isCollection || !item.dlcActId || !item.dlcLotteryId) continue
        if (seen.has(item.key)) continue
        seen.add(item.key)
        merged.push(item)
        if (merged.length >= 36) break
      }
      setQuickPools(merged)
    })
  }, [active])

  return (
    <DressGachaPanel
      active={active}
      selectedSummary={selectedSummary}
      quickPools={quickPools}
      onSelectSummary={setSelectedSummary}
    />
  )
})
