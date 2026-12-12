import { motion } from 'motion/react'
import {
  Download,
  Home,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Smile,
  Sparkles,
  UserRound,
  type LucideIcon
} from 'lucide-react'
import type { AppPage, ConfigSnapshot } from '@shared/types'
import { biliThumbUrl, fallbackToOriginalImage } from '@/lib/biliImage'
import { getCookieLight } from '@/lib/format'
import { cn } from '@/lib/utils'

interface NavItem {
  id: AppPage
  label: string
  shortcut: string
  icon: LucideIcon
}

const PRIMARY_ITEMS: NavItem[] = [
  { id: 'home', label: '工作台', shortcut: '1', icon: Home },
  { id: 'emoji', label: '表情包', shortcut: '2', icon: Smile },
  { id: 'dress', label: '收藏集', shortcut: '3', icon: Sparkles },
  { id: 'download', label: '下载队列', shortcut: '4', icon: Download }
]

interface SidebarProps {
  activePage: AppPage
  onSelect: (page: AppPage) => void
  queueCount?: number
  snapshot: ConfigSnapshot | null
  collapsed: boolean
  onToggleCollapse: () => void
  version?: string
}

function NavButton({
  item,
  active,
  collapsed,
  badgeCount,
  onClick
}: {
  item: NavItem
  active: boolean
  collapsed: boolean
  badgeCount?: number
  onClick: () => void
}) {
  const Icon = item.icon

  return (
    <button
      type="button"
      onClick={onClick}
      title={collapsed ? `${item.label}${badgeCount ? ` (${badgeCount})` : ''}` : undefined}
      className={cn(
        'group relative flex h-9 w-full cursor-pointer items-center rounded-xl text-[13px] font-medium transition-colors duration-150',
        collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5',
        active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
      )}
    >
      {active && (
        <motion.span
          layoutId="sidebar-active-pill"
          transition={{ type: 'spring', stiffness: 460, damping: 36 }}
          className="absolute inset-0 rounded-xl bg-primary/10 ring-1 ring-primary/18"
        />
      )}

      <span
        className={cn(
          'relative z-10 flex shrink-0 items-center justify-center transition-colors',
          active ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground'
        )}
      >
        <Icon className="size-[17px]" strokeWidth={active ? 2.2 : 1.9} />
      </span>

      {!collapsed && (
        <>
          <span className="relative z-10 min-w-0 flex-1 truncate text-left">{item.label}</span>
          {badgeCount !== undefined && badgeCount > 0 ? (
            <span className="relative z-10 rounded-full bg-primary px-1.5 py-0.5 text-[10px] leading-none font-semibold text-primary-foreground tabular-nums">
              {badgeCount > 99 ? '99+' : badgeCount}
            </span>
          ) : (
            <kbd className="relative z-10 hidden font-mono text-[10px] text-muted-foreground/0 transition-colors group-hover:text-muted-foreground/60 sm:inline">
              Alt+{item.shortcut}
            </kbd>
          )}
        </>
      )}

      {collapsed && badgeCount !== undefined && badgeCount > 0 && (
        <span className="absolute top-1 right-1.5 z-10 flex min-w-[15px] items-center justify-center rounded-full bg-primary px-1 text-[9px] leading-[15px] font-bold text-primary-foreground tabular-nums">
          {badgeCount > 9 ? '9+' : badgeCount}
        </span>
      )}
    </button>
  )
}

/**
 * 全高可折叠桌面侧边导航栏：集成品牌区、主导航、队列状态与账号入口。
 */
export function Sidebar({
  activePage,
  onSelect,
  queueCount = 0,
  snapshot,
  collapsed,
  onToggleCollapse,
  version
}: SidebarProps) {
  const light = getCookieLight(snapshot?.cookieState ?? 'no_cookie')
  const account = snapshot?.config.account
  const displayName = account?.name || (snapshot?.config.cookie ? '已填写 Cookie' : '未登录')
  const initial = displayName.slice(0, 1).toUpperCase()

  return (
    <aside
      className={cn(
        'flex shrink-0 flex-col border-r border-border/70 bg-surface transition-[width] duration-200 ease-out',
        collapsed ? 'w-[60px]' : 'w-[204px]'
      )}
    >
      {/* 顶部品牌区：名称与版本分两行，避免横向挤压 */}
      <div
        className={cn(
          'app-drag flex h-11 shrink-0 items-center border-b border-border/60',
          collapsed ? 'justify-center px-2' : 'justify-between gap-2 px-3'
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <div className="relative flex size-6.5 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-brand-secondary text-white shadow-[0_3px_10px_-3px_var(--primary)]">
            <Smile className="size-3.5" strokeWidth={2.4} />
          </div>
          {!collapsed && (
            <div className="min-w-0 leading-tight">
              <div className="truncate text-[13px] font-bold tracking-tight text-foreground">
                BiliEmojiDD
              </div>
              {version && (
                <div className="truncate text-[10px] text-muted-foreground/75 tabular-nums">
                  v{version}
                </div>
              )}
            </div>
          )}
        </div>

        {!collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="折叠侧边栏"
            className="app-no-drag flex size-6.5 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <PanelLeftClose className="size-3.5" />
          </button>
        )}
      </div>

      {/* 主导航 */}
      <nav className="flex flex-1 flex-col gap-1 p-2">
        {collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="展开侧边栏"
            className="mb-1 flex h-8 w-full cursor-pointer items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <PanelLeftOpen className="size-4" />
          </button>
        )}

        {PRIMARY_ITEMS.map((item) => (
          <NavButton
            key={item.id}
            item={item}
            active={activePage === item.id}
            collapsed={collapsed}
            badgeCount={item.id === 'download' ? queueCount : undefined}
            onClick={() => onSelect(item.id)}
          />
        ))}
      </nav>

      {/* 底部：设置与账号状态 */}
      <div className="flex flex-col gap-1.5 border-t border-border/60 p-2">
        <NavButton
          item={{ id: 'setting', label: '偏好设置', shortcut: '5', icon: Settings }}
          active={activePage === 'setting'}
          collapsed={collapsed}
          onClick={() => onSelect('setting')}
        />

        <button
          type="button"
          onClick={() => onSelect('setting')}
          title={collapsed ? `${displayName} · ${light.label}` : '管理 B 站账号与登录'}
          className={cn(
            'flex w-full cursor-pointer items-center rounded-xl border border-border/70 bg-card/75 text-left transition-colors duration-150 hover:border-primary/30 hover:bg-card',
            collapsed ? 'justify-center p-1.5' : 'gap-2.5 px-2.5 py-2'
          )}
        >
          <span className="relative flex size-8 shrink-0">
            <span className="flex size-full items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-primary/20 to-brand-blue/20 text-[11px] font-bold text-primary ring-1 ring-border/70">
              {account?.face ? (
                <img
                  src={biliThumbUrl(account.face, 128)}
                  alt={displayName}
                  decoding="async"
                  className="size-full object-cover"
                  referrerPolicy="no-referrer"
                  onError={(e) => fallbackToOriginalImage(e, account.face)}
                  draggable={false}
                />
              ) : account ? (
                initial
              ) : (
                <UserRound className="size-3.5 text-muted-foreground" />
              )}
            </span>
            <span
              title={light.label}
              className={cn(
                'absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-card',
                light.dotStatus === 'online'
                  ? 'bg-success'
                  : light.dotStatus === 'busy'
                    ? 'bg-destructive'
                    : light.dotStatus === 'away'
                      ? 'bg-warning'
                      : 'bg-muted-foreground/60'
              )}
            />
          </span>

          {!collapsed && (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-semibold text-foreground">
                {displayName}
              </span>
              {snapshot?.cookieState === 'invalid' ? (
                <span className="block truncate text-[10px] text-destructive">登录已失效</span>
              ) : snapshot?.cookieState === 'checking' ? (
                <span className="block truncate text-[10px] text-muted-foreground">正在检测…</span>
              ) : !snapshot?.config.cookie ? (
                <span className="block truncate text-[10px] text-muted-foreground">点击登录</span>
              ) : account?.mid ? (
                <span className="block truncate font-mono text-[10px] text-muted-foreground/80">
                  UID {account.mid}
                </span>
              ) : null}
            </span>
          )}
        </button>
      </div>
    </aside>
  )
}
