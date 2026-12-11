import { useState } from 'react'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import Badge from '@/components/smoothui/badge'
import { ImageLightbox, type LightboxItem } from '@/components/ImageLightbox'
import { errorMessage } from '@/lib/format'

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

  const handleCopy = async (item: EmoteTile, e?: React.MouseEvent): Promise<void> => {
    e?.preventDefault()
    e?.stopPropagation()
    const targetUrl = item.animatedUrl || item.staticUrl
    if (!targetUrl) return
    try {
      const res = await window.api.copyImageToClipboard(targetUrl)
      if (res.copied) {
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
      <div className="rounded-xl border border-dashed bg-card/50 py-12 text-center text-sm text-muted-foreground">
        {emptyText}
      </div>
    )
  }

  const lightboxItems: LightboxItem[] = items.map((it) => ({
    name: it.name,
    url: it.animatedUrl || it.staticUrl,
    isGif: it.isGif
  }))

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
        {items.map((item, idx) => {
          const isHovering = hoveredKey === item.key
          const displaySrc =
            isHovering && item.animatedUrl ? item.animatedUrl : item.staticUrl || item.animatedUrl || ''

          return (
            <div
              key={item.key}
              onMouseEnter={() => setHoveredKey(item.key)}
              onMouseLeave={() => setHoveredKey((prev) => (prev === item.key ? null : prev))}
              onClick={() => setLightboxIdx(idx)}
              onContextMenu={(e) => void handleCopy(item, e)}
              title={`${item.name}（点击查看大图，右键复制）`}
              className="group relative flex cursor-pointer flex-col items-center gap-2 rounded-xl border bg-card p-3 transition-all hover:border-primary/40 hover:bg-accent/40 hover:shadow-xs"
            >
              <div className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg bg-muted/40 p-2">
                {displaySrc ? (
                  <img
                    src={displaySrc}
                    alt={item.name}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="max-h-full max-w-full object-contain transition-transform duration-150 group-hover:scale-105"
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
                  title="复制到剪贴板"
                  className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-md bg-background/85 text-muted-foreground opacity-0 shadow-xs ring-1 ring-border backdrop-blur-xs transition-opacity hover:text-foreground group-hover:opacity-100"
                >
                  <Copy className="size-3.5" />
                </button>
              </div>

              <span className="w-full truncate text-center text-xs text-foreground">
                {item.name}
              </span>
            </div>
          )
        })}
      </div>

      <ImageLightbox items={lightboxItems} index={lightboxIdx} onIndexChange={setLightboxIdx} />
    </>
  )
}
