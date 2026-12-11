import { motion } from 'motion/react'
import {
  ChevronRight,
  Download,
  Home,
  Settings,
  Smile,
  Sparkles,
  UserRound,
  type LucideIcon
} from 'lucide-react'
import type { AppPage, ConfigSnapshot } from '@shared/types'
import { getCookieLight } from '@/lib/format'
import { cn } from '@/lib/utils'

interface NavItem {
  id: AppPage
  label: string
  hint: string
  icon: LucideIcon
}

const PRIMARY_ITEMS: NavItem[] = [
  { id: 'home', label: '主页', hint: '概览', icon: Home },
  { id: 'emoji', label: '表情包', hint: '全量检索', icon: Smile },
  { id: 'dress', label: '收藏集', hint: '装扮卡片', icon: Sparkles },
  { id: 'download', label: '下载', hint: '批量任务', icon: Download }
]

interface SidebarProps {
  activePage: AppPage
  onSelect: (page: AppPage) => void
  queueCount?: number
  snapshot: ConfigSnapshot | null
}

function NavButton({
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
        'group relative flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 text-[13px] font-medium transition-colors duration-150',
        active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
      )}
    >
      {active && (
        <motion.span
          layoutId="sidebar-active-pill"
          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          className="absolute inset-0 rounded-xl bg-gradient-to-r from-primary/12 via-primary/8 to-brand-blue/8 ring-1 ring-primary/15"
        />
      )}

      <span
        className={cn(
          'relative z-10 flex size-7 shrink-0 items-center justify-center rounded-lg ring-1 transition-all duration-150',
          active
            ? 'bg-card text-primary shadow-xs ring-primary/20'
            : 'bg-muted/50 text-muted-foreground ring-transparent group-hover:bg-muted group-hover:text-foreground'
        )}
      >
        <Icon className="size-4" />
      </span>

      <span className="relative z-10 min-w-0 flex-1 text-left">{item.label}</span>

      {badgeCount !== undefined && badgeCount > 0 && (
        <span className="relative z-10 rounded-full bg-primary px-1.5 py-0.5 text-[10px] leading-none font-semibold text-primary-foreground tabular-nums shadow-xs">
          {badgeCount > 99 ? '99+' : badgeCount}
        </span>
      )}

      {active ? (
        <span className="relative z-10 size-1.5 rounded-full bg-primary" />
      ) : (
        <span className="relative z-10 text-[10px] text-muted-foreground/0 transition-colors group-hover:text-muted-foreground/60">
          {item.hint}
        </span>
      )}
    </button>
  )
}

export function Sidebar({ activePage, onSelect, queueCount = 0, snapshot }: SidebarProps) {
  const light = getCookieLight(snapshot?.cookieState ?? 'no_cookie')
  const account = snapshot?.config.account
  const displayName = account?.name || (snapshot?.config.cookie ? '已填写 Cookie' : '未登录')
  const initial = displayName.slice(0, 1).toUpperCase()

  return (
    <aside className="flex w-[196px] shrink-0 flex-col border-r border-border/60 bg-card/30 p-2.5 backdrop-blur-xl">
      <nav className="flex flex-col gap-1">
        {PRIMARY_ITEMS.map((item) => (
          <NavButton
            key={item.id}
            item={item}
            active={activePage === item.id}
            badgeCount={item.id === 'download' ? queueCount : undefined}
            onClick={() => onSelect(item.id)}
          />
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-1 pt-3">
        <div className="mx-2 mb-1 h-px bg-border/70" />
        <NavButton
          item={{ id: 'setting', label: '设置', hint: '账号与网络', icon: Settings }}
          active={activePage === 'setting'}
          onClick={() => onSelect('setting')}
        />

        <button
          type="button"
          onClick={() => onSelect('setting')}
          className="mt-1 flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-border/70 bg-card/70 p-2.5 text-left shadow-xs transition-colors duration-150 hover:border-primary/25 hover:bg-accent/50"
        >
          <span className="relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-primary/20 to-brand-blue/20 text-xs font-bold text-primary ring-1 ring-border/70">
            {account?.face ? (
              <img
                src={account.face}
                alt={displayName}
                className="size-full object-cover"
                referrerPolicy="no-referrer"
                draggable={false}
              />
            ) : account ? (
              initial
            ) : (
              <UserRound className="size-4 text-muted-foreground" />
            )}
          </span>

          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-semibold text-foreground">
              {displayName}
            </span>
            <span className="mt-0.5 flex items-center gap-1 text-[10px] text-muted-foreground">
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  light.dotStatus === 'online'
                    ? 'bg-success'
                    : light.dotStatus === 'busy'
                      ? 'bg-destructive'
                      : light.dotStatus === 'away'
                        ? 'bg-warning'
                        : 'bg-muted-foreground/50'
                )}
              />
              <span className="truncate">{light.label}</span>
            </span>
          </span>

          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      </div>
    </aside>
  )
}
