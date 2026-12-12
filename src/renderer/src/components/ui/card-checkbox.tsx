import { memo } from 'react'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'

interface CardCheckboxProps {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  'aria-label': string
  className?: string
}

/**
 * 虚拟网格卡片专用极轻勾选框：
 * 纯原生 button + CSS 过渡，避免每张卡片挂载 Base UI 状态机、matchMedia 监听与 Framer Motion AnimatePresence。
 */
export const CardCheckbox = memo(function CardCheckbox({
  checked,
  onCheckedChange,
  'aria-label': ariaLabel,
  className
}: CardCheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'inline-flex size-[18px] shrink-0 cursor-pointer items-center justify-center rounded-md border shadow-sm transition-colors duration-120 outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
        checked
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-white/85 bg-white/95 text-transparent hover:border-primary/70',
        className
      )}
    >
      <Check
        aria-hidden="true"
        strokeWidth={3}
        className={cn(
          'size-3 transition-transform duration-120',
          checked ? 'scale-100 opacity-100' : 'scale-50 opacity-0'
        )}
      />
    </button>
  )
})
