import { memo } from 'react'
import { motion } from 'motion/react'
import {
  Dices,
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
import appLogo from '@/assets/logo.svg'
import { BiliImage } from '@/components/ui/bili-image'
import { biliThumbUrl } from '@/lib/biliImage'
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
  { id: 'gacha', label: '抽卡模拟', shortcut: '4', icon: Dices },
  { id: 'download', label: '下载队列', shortcut: '5', icon: Download }
]

export const SIDEBAR_EXPANDED_WIDTH = 204
export const SIDEBAR_COLLAPSED_WIDTH = 60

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
        'group relative flex h-9 cursor-pointer items-center rounded-xl px-2.5 text-[13px] font-medium transition-[width,color] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)]',
        collapsed ? 'w-[44px]' : 'w-full',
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
          'relative z-10 flex w-6 shrink-0 items-center justify-center transition-colors',
          active ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground'
        )}
      >
        <Icon className="size-[17px]" strokeWidth={active ? 2.2 : 1.9} />
      </span>

      <span
        aria-hidden={collapsed}
        className={cn(
          'relative z-10 ml-2.5 flex min-w-0 flex-1 items-center gap-2 overflow-hidden whitespace-nowrap transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
          collapsed ? 'pointer-events-none -translate-x-1.5 opacity-0' : 'translate-x-0 opacity-100'
        )}
      >
        <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
        {badgeCount !== undefined && badgeCount > 0 ? (
          <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] leading-none font-semibold text-primary-foreground tabular-nums">
            {badgeCount > 99 ? '99+' : badgeCount}
          </span>
        ) : (
          <kbd className="hidden font-mono text-[10px] text-muted-foreground/0 transition-colors group-hover:text-muted-foreground/60 sm:inline">
            Alt+{item.shortcut}
          </kbd>
        )}
      </span>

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
 * 采用外层宽度裁切 + 内层定宽固定排版，配合 App 层的纯 GPU 位移实现零重排顺滑折叠。
 */
export const Sidebar = memo(function Sidebar({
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
      style={{ width: SIDEBAR_EXPANDED_WIDTH }}
      className="flex h-full shrink-0 flex-col overflow-hidden bg-surface select-none"
    >
      {/* 顶部品牌区：左侧图标锚定在 60px 折叠宽度内居中，文字随折叠淡出 */}
      <div className="app-drag flex h-11 shrink-0 items-center border-b border-border/60 pr-2.5 pl-4">
        <img
          src={appLogo}
          alt="BiliEmojiDD"
          draggable={false}
          className="size-7 shrink-0 object-contain drop-shadow-[0_2px_6px_color-mix(in_oklab,var(--primary)_35%,transparent)]"
        />
        <div
          aria-hidden={collapsed}
          className={cn(
            'ml-2.5 flex min-w-0 flex-1 items-center justify-between gap-2 overflow-hidden whitespace-nowrap transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
            collapsed ? 'pointer-events-none -translate-x-1.5 opacity-0' : 'translate-x-0 opacity-100'
          )}
        >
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

          <button
            type="button"
            tabIndex={collapsed ? -1 : 0}
            onClick={onToggleCollapse}
            title="折叠侧边栏"
            className="app-no-drag flex size-6.5 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <PanelLeftClose className="size-3.5" />
          </button>
        </div>
      </div>

      {/* 主导航 */}
      <nav className="flex flex-1 flex-col gap-1 p-2">
        {collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="展开侧边栏"
            className="mb-1 flex h-8 w-[44px] cursor-pointer items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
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
          item={{ id: 'setting', label: '偏好设置', shortcut: '6', icon: Settings }}
          active={activePage === 'setting'}
          collapsed={collapsed}
          onClick={() => onSelect('setting')}
        />

        <button
          type="button"
          onClick={() => onSelect('setting')}
          title={collapsed ? `${displayName} · ${light.label}` : '管理 B 站账号与登录'}
          className={cn(
            'flex cursor-pointer items-center rounded-xl border border-border/70 bg-card/75 px-1.5 py-1.5 text-left transition-[width,background-color,border-color] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-primary/30 hover:bg-card',
            collapsed ? 'w-[44px]' : 'w-full'
          )}
        >
          <span className="relative flex size-8 shrink-0">
            <span className="flex size-full items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-primary/20 to-brand-blue/20 text-[11px] font-bold text-primary ring-1 ring-border/70">
              {account?.face ? (
                <BiliImage
                  src={biliThumbUrl(account.face, 128)}
                  fallbackSrc={account.face}
                  alt={displayName}
                  iconSize="xs"
                  loading="eager"
                  className="size-full object-cover"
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

          <span
            aria-hidden={collapsed}
            className={cn(
              'ml-2.5 min-w-0 flex-1 overflow-hidden whitespace-nowrap transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
              collapsed ? 'pointer-events-none -translate-x-1.5 opacity-0' : 'translate-x-0 opacity-100'
            )}
          >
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
        </button>
      </div>
    </aside>
  )
})
