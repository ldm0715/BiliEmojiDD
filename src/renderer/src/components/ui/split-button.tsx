import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface SplitButtonOption {
  key: string
  label: string
  description?: string
  icon?: ReactNode
  disabled?: boolean
  onSelect: () => void
}

interface SplitButtonProps {
  label: ReactNode
  icon?: ReactNode
  onPrimaryClick: () => void
  options: SplitButtonOption[]
  disabled?: boolean
  loading?: boolean
  className?: string
}

/**
 * 桌面级拆分主按钮：将主动作与同族次动作收拢到一个按钮组中，
 * 避免工具栏平铺大量重复下载按钮。
 */
export function SplitButton({
  label,
  icon,
  onPrimaryClick,
  options,
  disabled = false,
  loading = false,
  className
}: SplitButtonProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent): void => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const enabledOptions = options.filter((o) => !o.disabled)
  const isDisabled = disabled || loading

  return (
    <div ref={rootRef} className={cn('relative inline-flex items-stretch', className)}>
      <button
        type="button"
        disabled={isDisabled}
        onClick={onPrimaryClick}
        className={cn(
          'relative inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 bg-primary px-3 text-xs font-medium whitespace-nowrap text-primary-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors hover:bg-primary/90 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-45',
          enabledOptions.length > 0 ? 'rounded-l-lg' : 'rounded-lg'
        )}
      >
        <span className={cn('inline-flex items-center gap-1.5', loading && 'opacity-0')}>
          {icon}
          {label}
        </span>
        {loading && <Loader2 className="absolute size-3.5 animate-spin" />}
      </button>

      {enabledOptions.length > 0 && (
        <button
          type="button"
          disabled={isDisabled}
          aria-expanded={open}
          aria-haspopup="menu"
          title="更多下载选项"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex h-8 w-7 cursor-pointer items-center justify-center rounded-r-lg border-l border-white/20 bg-primary text-primary-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,0.2)] transition-colors hover:bg-primary/85 disabled:pointer-events-none disabled:opacity-45"
        >
          <ChevronDown
            className={cn('size-3.5 transition-transform duration-150', open && 'rotate-180')}
          />
        </button>
      )}

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.12 }}
            className="absolute top-full right-0 z-40 mt-1.5 min-w-[176px] overflow-hidden rounded-xl border border-border/85 bg-popover/98 p-1 shadow-float backdrop-blur-xl"
          >
            {options.map((opt) => (
              <button
                key={opt.key}
                type="button"
                role="menuitem"
                disabled={opt.disabled}
                onClick={() => {
                  setOpen(false)
                  opt.onSelect()
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-foreground transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40"
              >
                {opt.icon && <span className="text-muted-foreground">{opt.icon}</span>}
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{opt.label}</span>
                  {opt.description && (
                    <span className="block text-[10px] text-muted-foreground">
                      {opt.description}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
