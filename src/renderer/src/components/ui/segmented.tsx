import { useId, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { cn } from '@/lib/utils'

export interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
  count?: number
}

interface SegmentedProps<T extends string> {
  value: T
  options: ReadonlyArray<SegmentedOption<T>>
  onValueChange: (value: T) => void
  className?: string
  size?: 'xs' | 'sm'
  ariaLabel?: string
  disabled?: boolean
}

export function Segmented<T extends string>({
  value,
  options,
  onValueChange,
  className,
  size = 'sm',
  ariaLabel,
  disabled = false
}: SegmentedProps<T>) {
  const layoutId = useId()

  return (
    <div
      aria-label={ariaLabel}
      className={cn(
        'inline-flex w-fit items-center gap-0.5 rounded-full border border-border/70 bg-muted/60 p-1',
        disabled && 'pointer-events-none opacity-50',
        className
      )}
      role="tablist"
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            aria-selected={active}
            className={cn(
              'relative inline-flex cursor-pointer items-center gap-1.5 rounded-full font-medium whitespace-nowrap transition-colors duration-150',
              size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-2.5 py-1 text-[11px]',
              active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
            role="tab"
            type="button"
            onClick={() => onValueChange(option.value)}
          >
            {active && (
              <motion.span
                layoutId={`segmented-active-${layoutId}`}
                className="absolute inset-0 rounded-full bg-card shadow-xs ring-1 ring-border/80"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {option.label}
              {option.count !== undefined && (
                <span
                  className={cn(
                    'text-[10px] tabular-nums',
                    active ? 'text-muted-foreground' : 'opacity-60'
                  )}
                >
                  {option.count}
                </span>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}
