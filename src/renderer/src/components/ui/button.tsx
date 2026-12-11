import { cva, type VariantProps } from 'class-variance-authority'
import { Loader2 } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl font-medium outline-none transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 motion-reduce:transition-none [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    defaultVariants: {
      variant: 'secondary',
      size: 'md'
    },
    variants: {
      size: {
        xs: 'h-7 gap-1 rounded-lg px-2.5 text-[11px] [&_svg]:size-3.5',
        sm: 'h-8 gap-1.5 rounded-lg px-3 text-xs [&_svg]:size-4',
        md: 'h-9 gap-2 rounded-xl px-4 text-sm [&_svg]:size-4',
        lg: 'h-10 gap-2 rounded-xl px-5 text-sm [&_svg]:size-4',
        icon: 'size-8 rounded-lg [&_svg]:size-4',
        'icon-sm': 'size-7 rounded-lg [&_svg]:size-3.5',
        'icon-lg': 'size-10 rounded-xl [&_svg]:size-5'
      },
      variant: {
        primary:
          'bg-primary text-primary-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,0.2)] hover:bg-primary/90',
        secondary:
          'border border-border bg-card text-foreground shadow-xs hover:border-foreground/20 hover:bg-muted/60',
        soft: 'bg-primary/10 text-primary hover:bg-primary/15',
        blue: 'bg-blue/10 text-blue-ink hover:bg-blue/15',
        ghost: 'text-muted-foreground hover:bg-muted hover:text-foreground',
        danger: 'bg-destructive/10 text-destructive hover:bg-destructive/15',
        link: 'h-auto p-0 text-primary underline-offset-4 hover:underline'
      }
    }
  }
)

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants> & {
    loading?: boolean
    children?: ReactNode
  }

export function Button({
  className,
  variant,
  size,
  loading = false,
  disabled,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      type={type}
      {...props}
    >
      <span
        className={cn(
          'inline-flex items-center justify-center gap-[inherit] transition-opacity duration-150',
          loading && 'opacity-0'
        )}
      >
        {children}
      </span>
      {loading && <Loader2 aria-hidden="true" className="absolute size-4 animate-spin" />}
    </button>
  )
}

export { buttonVariants }
