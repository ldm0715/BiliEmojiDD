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
}

function SidebarButton({
  item,
  active,
  onClick
}: {
  item: NavItem
  active: boolean
  onClick: () => void
}) {
  const Icon = item.icon

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'relative flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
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
      <Icon className={cn('relative z-10 size-4 shrink-0', active && 'text-primary')} />
      <span className="relative z-10">{item.label}</span>
    </button>
  )
}

export function Sidebar({ activePage, onSelect }: SidebarProps) {
  return (
    <aside className="flex w-44 shrink-0 flex-col justify-between border-r bg-background/60 p-2.5">
      <nav className="flex flex-col gap-1">
        {PRIMARY_ITEMS.map((item) => (
          <SidebarButton
            key={item.id}
            item={item}
            active={activePage === item.id}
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
