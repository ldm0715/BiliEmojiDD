import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** 统一的内容面：圆角、发丝边框与轻阴影，避免页面里各写一套卡片样式。 */
export function Surface({ className, ...props }: ComponentProps<'section'>) {
  return (
    <section
      className={cn(
        'rounded-2xl border border-border/80 bg-card shadow-card shadow-black/[0.03]',
        className
      )}
      {...props}
    />
  )
}

interface EmptyStateProps {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
  className?: string
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-card/45 px-6 py-14 text-center',
        className
      )}
    >
      {icon && (
        <div className="flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/12 to-brand-blue/10 text-muted-foreground ring-1 ring-border/60">
          {icon}
        </div>
      )}
      <div className="space-y-1">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        {description && (
          <p className="mx-auto max-w-md text-xs leading-relaxed text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {action}
    </div>
  )
}
