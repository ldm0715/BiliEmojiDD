import { useId } from 'react'
import { motion } from 'motion/react'
import { Grid2x2, Grid3x3, LayoutGrid } from 'lucide-react'
import { spring } from '@/components/smoothui/lib/animation'
import type { GridDensity } from '@/types/navigation'
import { cn } from '@/lib/utils'

interface DensityToggleProps {
  value: GridDensity
  onChange: (next: GridDensity) => void
  className?: string
}

const ITEMS: Array<{ value: GridDensity; label: string; icon: typeof Grid3x3 }> = [
  { value: 'compact', label: '紧凑网格', icon: Grid3x3 },
  { value: 'normal', label: '标准网格', icon: LayoutGrid },
  { value: 'large', label: '大图网格', icon: Grid2x2 }
]

/**
 * 网格视图密度切换器：带滑动高亮底板，适配不同分辨率桌面屏幕。
 */
export function DensityToggle({ value, onChange, className }: DensityToggleProps) {
  const id = useId()

  return (
    <div
      role="group"
      aria-label="网格密度"
      className={cn(
        'inline-flex h-8 items-center rounded-lg border border-border/75 bg-muted/45 p-0.5',
        className
      )}
    >
      {ITEMS.map((item) => {
        const Icon = item.icon
        const active = item.value === value
        return (
          <button
            key={item.value}
            type="button"
            title={item.label}
            aria-pressed={active}
            onClick={() => onChange(item.value)}
            className={cn(
              'relative flex size-6.5 cursor-pointer items-center justify-center rounded-md transition-colors',
              active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {active && (
              <motion.span
                layoutId={`density-pill-${id}`}
                transition={spring.moderate}
                className="absolute inset-0 rounded-md bg-card shadow-2xs ring-1 ring-border/70"
              />
            )}
            <Icon className="relative z-10 size-3.5" />
          </button>
        )
      })}
    </div>
  )
}
