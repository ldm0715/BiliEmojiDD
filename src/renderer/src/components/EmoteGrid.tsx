import { useEffect, useState } from 'react'
import { Check, Copy, ImageOff } from 'lucide-react'
import { toast } from 'sonner'
import Badge from '@/components/smoothui/badge'
import { ImageLightbox, type LightboxItem } from '@/components/ImageLightbox'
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
  emptyText?: string
}

export function EmoteGrid({ items, emptyText = '暂无表情' }: EmoteGridProps) {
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
      <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-card/40 py-14 text-center">
        <ImageOff className="size-6 text-muted-foreground/70" />
        <p className="text-xs text-muted-foreground">{emptyText}</p>
      </div>
    )
  }

  const lightboxItems: LightboxItem[] = items.map((it) => ({
    name: it.name,
    url: it.animatedUrl || it.staticUrl,
    staticUrl: it.animatedUrl && it.staticUrl !== it.animatedUrl ? it.staticUrl : undefined,
    isGif: it.isGif
  }))

  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3">
        {items.map((item, idx) => {
          const isHovering = hoveredKey === item.key
          const displaySrc =
            isHovering && item.animatedUrl
              ? item.animatedUrl
              : item.staticUrl || item.animatedUrl || ''

          return (
            <div
              key={item.key}
              onMouseEnter={() => setHoveredKey(item.key)}
              onMouseLeave={() => setHoveredKey((prev) => (prev === item.key ? null : prev))}
              onClick={() => setLightboxIdx(idx)}
              onContextMenu={(e) => void handleCopy(item, e)}
              title={`${item.name}（点击查看大图，右键复制）`}
              className="group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card shadow-black/[0.03] transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-float"
            >
              <div className="sticker-stage relative flex aspect-square w-full items-center justify-center overflow-hidden p-3">
                {displaySrc ? (
                  <img
                    src={displaySrc}
                    alt={item.name}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="max-h-full max-w-full object-contain drop-shadow-sm transition-transform duration-200 group-hover:scale-105"
                    draggable={false}
                  />
                ) : (
                  <span className="text-xs text-muted-foreground">无图片</span>
                )}

                {item.isGif && (
                  <Badge
                    variant="default"
                    size="sm"
                    className="pointer-events-none absolute bottom-1.5 left-1.5 shadow-xs"
                  >
                    GIF
                  </Badge>
                )}

                <button
                  type="button"
                  onClick={(e) => void handleCopy(item, e)}
                  title={copiedKey === item.key ? '已复制' : '复制到剪贴板'}
                  className={cn(
                    'absolute top-1.5 right-1.5 flex size-7 cursor-pointer items-center justify-center rounded-lg border shadow-xs backdrop-blur transition-all duration-150',
                    copiedKey === item.key
                      ? 'border-success/40 bg-success/15 text-success opacity-100'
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

              <div className="flex items-center gap-1.5 border-t border-border/60 px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-foreground">
                  {item.name}
                </span>
                {item.isGif && <span className="size-1.5 shrink-0 rounded-full bg-primary" />}
              </div>
            </div>
          )
        })}
      </div>

      <ImageLightbox items={lightboxItems} index={lightboxIdx} onIndexChange={setLightboxIdx} />
    </>
  )
}
