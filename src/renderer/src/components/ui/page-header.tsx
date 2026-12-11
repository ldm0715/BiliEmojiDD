import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface PageHeaderProps {
  title: string
  eyebrow?: string
  icon?: ReactNode
  actions?: ReactNode
  className?: string
}

export function PageHeader({ title, eyebrow, icon, actions, className }: PageHeaderProps) {
  return (
    <header className={cn('flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="flex min-w-0 items-start gap-3.5">
        {icon && (
          <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/18 to-brand-blue/12 text-primary shadow-xs ring-1 ring-primary/15">
            {icon}
          </div>
        )}
        <div className="min-w-0 space-y-1">
          {eyebrow && (
            <div className="text-[10px] font-semibold tracking-[0.18em] text-muted-foreground uppercase">
              {eyebrow}
            </div>
          )}
          <h1 className="text-[26px] leading-tight font-bold tracking-tight text-foreground">
            {title}
          </h1>
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}
