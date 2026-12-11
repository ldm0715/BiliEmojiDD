import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, Copy, ImageOff } from 'lucide-react'
import { toast } from 'sonner'
import { ImageLightbox, type LightboxItem } from '@/components/ImageLightbox'
import { EASE_OUT } from '@/components/smoothui/lib/animation'
import type { GridDensity } from '@/types/navigation'
import { errorMessage } from '@/lib/format'
import { cn } from '@/lib/utils'

export interface EmoteTile {
  key: string
  name: string
  staticUrl: string
  animatedUrl?: string | null
  isGif: boolean
}

interface EmoteGridProps {
  items: EmoteTile[]
  density?: GridDensity
  emptyText?: string
}

const GRID_CLASS: Record<GridDensity, string> = {
  compact: 'grid-cols-[repeat(auto-fill,minmax(98px,1fr))] gap-2',
  normal: 'grid-cols-[repeat(auto-fill,minmax(124px,1fr))] gap-2.5',
  large: 'grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3'
}

export function EmoteGrid({ items, density = 'normal', emptyText = '暂无表情' }: EmoteGridProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null)
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  useEffect(() => {
    if (!copiedKey) return
    const timer = window.setTimeout(() => setCopiedKey(null), 1500)
    return () => window.clearTimeout(timer)
  }, [copiedKey])

  const handleCopy = async (item: EmoteTile, e?: React.MouseEvent): Promise<void> => {
    e?.preventDefault()
    e?.stopPropagation()
    const targetUrl = item.animatedUrl || item.staticUrl
    if (!targetUrl) return
    const fallbackStaticUrl =
      item.animatedUrl && item.staticUrl && item.staticUrl !== item.animatedUrl
        ? item.staticUrl
        : undefined
    try {
      const res = await window.api.copyImageToClipboard(targetUrl, fallbackStaticUrl)
      if (res.copied) {
        setCopiedKey(item.key)
        toast.success(res.animated ? `已复制动图「${item.name}」` : `已复制「${item.name}」`)
      } else {
        toast.warning('图片解码失败，未写入剪贴板')
      }
    } catch (err) {
      toast.error(errorMessage(err, '复制图片失败'))
    }
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border/80 bg-card/40 py-14 text-center">
        <ImageOff className="size-6 text-muted-foreground/70" />
        <p className="text-xs text-muted-foreground">{emptyText}</p>
      </div>
    )
  }

  const lightboxItems: LightboxItem[] = items.map((it) => ({
    name: it.name,
    url: it.animatedUrl || it.staticUrl,
    staticUrl: it.animatedUrl && it.staticUrl !== it.animatedUrl ? it.staticUrl : undefined,
    thumbUrl: it.staticUrl || it.animatedUrl || undefined,
    isGif: it.isGif
  }))

  return (
    <>
      <motion.div layout className={cn('relative grid', GRID_CLASS[density])}>
        <AnimatePresence mode="popLayout" initial={false}>
          {items.map((item, idx) => {
            const isHovering = hoveredKey === item.key
            const displaySrc =
              isHovering && item.animatedUrl
                ? item.animatedUrl
                : item.staticUrl || item.animatedUrl || ''

            return (
              <motion.div
                key={item.key}
                layout="position"
                initial={{ opacity: 0, y: 10, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.86, transition: { duration: 0.15, ease: EASE_OUT } }}
                transition={{
                  layout: { type: 'spring', stiffness: 360, damping: 32 },
                  opacity: {
                    duration: 0.2,
                    delay: Math.min(idx, 16) * 0.012,
                    ease: EASE_OUT
                  },
                  y: {
                    duration: 0.22,
                    delay: Math.min(idx, 16) * 0.012,
                    ease: EASE_OUT
                  },
                  scale: {
                    duration: 0.2,
                    delay: Math.min(idx, 16) * 0.012,
                    ease: EASE_OUT
                  }
                }}
                onMouseEnter={() => setHoveredKey(item.key)}
                onMouseLeave={() => setHoveredKey((prev) => (prev === item.key ? null : prev))}
                onClick={() => setLightboxIdx(idx)}
                onContextMenu={(e) => void handleCopy(item, e)}
                title={`${item.name}（点击进画廊预览，右键复制）`}
                className="group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border border-border/75 bg-card transition-[border-color,box-shadow] duration-150 hover:border-primary/40 hover:shadow-card active:scale-[0.98]"
              >
              <div
                className={cn(
                  'sticker-stage relative flex aspect-square w-full items-center justify-center overflow-hidden',
                  density === 'compact' ? 'p-2' : 'p-3'
                )}
              >
                {displaySrc ? (
                  <img
                    src={displaySrc}
                    alt={item.name}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="max-h-full max-w-full object-contain drop-shadow-xs transition-transform duration-150 group-hover:scale-105"
                    draggable={false}
                  />
                ) : (
                  <span className="text-[10px] text-muted-foreground">无图片</span>
                )}

                {item.isGif && (
                  <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-primary/90 px-1 py-0.5 text-[9px] leading-none font-bold text-primary-foreground shadow-2xs">
                    GIF
                  </span>
                )}

                <button
                  type="button"
                  onClick={(e) => void handleCopy(item, e)}
                  title={copiedKey === item.key ? '已复制' : '复制到剪贴板'}
                  className={cn(
                    'absolute top-1.5 right-1.5 flex size-6.5 cursor-pointer items-center justify-center rounded-lg border shadow-xs backdrop-blur-md transition-all duration-150',
                    copiedKey === item.key
                      ? 'border-success/50 bg-success/20 text-success opacity-100'
                      : 'border-border/70 bg-background/85 text-muted-foreground opacity-0 hover:text-foreground group-hover:opacity-100'
                  )}
                >
                  {copiedKey === item.key ? (
                    <Check className="size-3.5" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                </button>
              </div>

              <div className="flex items-center gap-1 border-t border-border/50 px-2.5 py-1.5">
                <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-foreground">
                  {item.name}
                </span>
              </div>
            </motion.div>
          )
        })}
        </AnimatePresence>
      </motion.div>

      <ImageLightbox items={lightboxItems} index={lightboxIdx} onIndexChange={setLightboxIdx} />
    </>
  )
}
