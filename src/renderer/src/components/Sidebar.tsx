import { motion } from 'motion/react'
import { Download, Home, Settings, Smile, Sparkles, type LucideIcon } from 'lucide-react'
import type { AppPage } from '@shared/types'
import { cn } from '@/lib/utils'

interface NavItem {
  id: AppPage
  label: string
  icon: LucideIcon
}

const PRIMARY_ITEMS: NavItem[] = [
  { id: 'home', label: '主页', icon: Home },
  { id: 'emoji', label: '表情包', icon: Smile },
  { id: 'dress', label: '收藏集', icon: Sparkles },
  { id: 'download', label: '下载', icon: Download }
]

const BOTTOM_ITEMS: NavItem[] = [{ id: 'setting', label: '设置', icon: Settings }]

interface SidebarProps {
  activePage: AppPage
  onSelect: (page: AppPage) => void
  queueCount?: number
}

function SidebarButton({
  item,
  active,
  badgeCount,
  onClick
}: {
  item: NavItem
  active: boolean
  badgeCount?: number
  onClick: () => void
}) {
  const Icon = item.icon

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'relative flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
        active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
      )}
    >
      {active && (
        <motion.span
          layoutId="sidebar-active-pill"
          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          className="absolute inset-0 rounded-lg bg-accent"
        />
      )}
      <span className="relative z-10 flex items-center gap-2.5">
        <Icon className={cn('size-4 shrink-0', active && 'text-primary')} />
        <span>{item.label}</span>
      </span>
      {badgeCount !== undefined && badgeCount > 0 && (
        <span className="relative z-10 rounded-full bg-primary px-1.5 py-0.5 text-[10px] leading-none font-semibold text-primary-foreground tabular-nums">
          {badgeCount > 99 ? '99+' : badgeCount}
        </span>
      )}
    </button>
  )
}

export function Sidebar({ activePage, onSelect, queueCount = 0 }: SidebarProps) {
  return (
    <aside className="flex w-44 shrink-0 flex-col justify-between border-r bg-background/60 p-2.5">
      <nav className="flex flex-col gap-1">
        {PRIMARY_ITEMS.map((item) => (
          <SidebarButton
            key={item.id}
            item={item}
            active={activePage === item.id}
            badgeCount={item.id === 'download' ? queueCount : undefined}
            onClick={() => onSelect(item.id)}
          />
        ))}
      </nav>

      <nav className="flex flex-col gap-1 border-t pt-2.5">
        {BOTTOM_ITEMS.map((item) => (
          <SidebarButton
            key={item.id}
            item={item}
            active={activePage === item.id}
            onClick={() => onSelect(item.id)}
          />
        ))}
      </nav>
    </aside>
  )
}
