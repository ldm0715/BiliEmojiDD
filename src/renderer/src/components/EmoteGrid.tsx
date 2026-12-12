import { useEffect, useMemo, useRef, useState } from 'react'
import { VirtuosoGrid, type VirtuosoGridHandle } from 'react-virtuoso'
import { Check, Copy, ImageOff } from 'lucide-react'
import { toast } from 'sonner'
import { ImageLightbox, type LightboxItem } from '@/components/ImageLightbox'
import { BiliImage } from '@/components/ui/bili-image'
import {
  useGridDensityTransition,
  VIRTUAL_GRID_COMPONENTS,
  VIRTUAL_GRID_INCREASE_VIEWPORT,
  type GridDensityPresets
} from '@/components/ui/virtual-grid'
import type { GridDensity } from '@/types/navigation'
import { biliCachedImageUrl, biliThumbUrl } from '@/lib/biliImage'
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
  resetScrollKey?: string | number
}

const EMOTE_GRID_PRESETS: GridDensityPresets = {
  compact: { minWidth: '98px', gap: '0.5rem' },
  normal: { minWidth: '124px', gap: '0.625rem' },
  large: { minWidth: '160px', gap: '0.75rem' }
}

export function EmoteGrid({
  items,
  density = 'normal',
  emptyText = '暂无表情',
  resetScrollKey
}: EmoteGridProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null)
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const gridRef = useRef<VirtuosoGridHandle | null>(null)
  const gridTransition = useGridDensityTransition(density, EMOTE_GRID_PRESETS)

  useEffect(() => {
    if (resetScrollKey !== undefined) {
      gridRef.current?.scrollTo({ top: 0 })
    }
  }, [resetScrollKey])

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

  const lightboxItems: LightboxItem[] = useMemo(
    () =>
      items.map((it) => {
        const thumbOriginal = it.staticUrl || it.animatedUrl || ''
        return {
          name: it.name,
          url: it.animatedUrl || it.staticUrl,
          staticUrl: it.animatedUrl && it.staticUrl !== it.animatedUrl ? it.staticUrl : undefined,
          thumbUrl: thumbOriginal ? biliThumbUrl(thumbOriginal, 128) : undefined,
          isGif: it.isGif
        }
      }),
    [items]
  )

  if (items.length === 0) {
    return (
      <div className="p-4">
        <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border/80 bg-card/40 py-14 text-center">
          <ImageOff className="size-6 text-muted-foreground/70" />
          <p className="text-xs text-muted-foreground">{emptyText}</p>
        </div>
      </div>
    )
  }

  return (
    <>
      <div ref={gridTransition.ref} style={gridTransition.style} className="h-full">
        <VirtuosoGrid
          ref={gridRef}
          data={items}
          computeItemKey={(_idx, item) => item.key}
          increaseViewportBy={VIRTUAL_GRID_INCREASE_VIEWPORT}
          className="h-full"
          listClassName="virtual-density-grid px-4"
          itemClassName="min-w-0"
          components={VIRTUAL_GRID_COMPONENTS}
          itemContent={(idx, item) => {
          const isHovering = hoveredKey === item.key
          const isCopied = copiedKey === item.key
          const staticOriginal = item.staticUrl || item.animatedUrl || ''
          const showHoverAnim = Boolean(
            isHovering && item.animatedUrl && item.animatedUrl !== staticOriginal
          )

          return (
            <div
              onMouseEnter={() => setHoveredKey(item.key)}
              onMouseLeave={() => setHoveredKey((prev) => (prev === item.key ? null : prev))}
              onClick={() => setLightboxIdx(idx)}
              onContextMenu={(e) => void handleCopy(item, e)}
              title={`${item.name}（点击进画廊预览，右键复制）`}
              className="group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border border-border/75 bg-card transition-[border-color,transform] duration-150 [contain:layout_paint] hover:border-primary/45 active:scale-[0.98]"
            >
              <div
                className={cn(
                  'sticker-stage relative flex aspect-square w-full items-center justify-center overflow-hidden',
                  density === 'compact' ? 'p-2' : 'p-3'
                )}
              >
                {staticOriginal ? (
                  <>
                    <BiliImage
                      src={biliThumbUrl(staticOriginal, 256)}
                      fallbackSrc={staticOriginal}
                      alt={item.name}
                      iconSize="sm"
                      className="max-h-full max-w-full object-contain group-hover:scale-105"
                    />
                    {showHoverAnim && item.animatedUrl && (
                      <HoverAnimatedOverlay
                        src={biliCachedImageUrl(item.animatedUrl)}
                        fallbackSrc={item.animatedUrl}
                        alt={item.name}
                        paddingClass={density === 'compact' ? 'p-2' : 'p-3'}
                      />
                    )}
                  </>
                ) : (
                  <span className="text-[10px] text-muted-foreground">无图片</span>
                )}

                {item.isGif && (
                  <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-primary/90 px-1 py-0.5 text-[9px] leading-none font-bold text-primary-foreground">
                    GIF
                  </span>
                )}

                <button
                  type="button"
                  onClick={(e) => void handleCopy(item, e)}
                  title={isCopied ? '已复制' : '复制到剪贴板'}
                  aria-label={isCopied ? '已复制' : `复制 ${item.name}`}
                  className={cn(
                    'absolute top-1.5 right-1.5 flex size-7 cursor-pointer items-center justify-center rounded-lg border shadow-xs transition-[opacity,transform,background-color,border-color,color,box-shadow] duration-200 ease-out active:scale-95',
                    isCopied
                      ? 'scale-100 border-success/50 bg-card text-success opacity-100 ring-1 ring-success/25'
                      : 'scale-95 border-border bg-card/95 text-muted-foreground opacity-0 hover:border-foreground/20 hover:bg-card hover:text-foreground group-hover:scale-100 group-hover:opacity-100'
                  )}
                >
                  <span className="relative flex size-3.5 items-center justify-center">
                    <Copy
                      className={cn(
                        'absolute size-3.5 transition-[opacity,transform] duration-200 ease-out',
                        isCopied ? 'scale-50 -rotate-45 opacity-0' : 'scale-100 rotate-0 opacity-100'
                      )}
                    />
                    <Check
                      className={cn(
                        'absolute size-3.5 transition-[opacity,transform] duration-200 ease-out',
                        isCopied ? 'scale-100 rotate-0 opacity-100' : 'scale-50 rotate-45 opacity-0'
                      )}
                    />
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-1 border-t border-border/50 px-2.5 py-1.5">
                <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-foreground">
                  {item.name}
                </span>
              </div>
            </div>
          )
        }}
        />
      </div>

      <ImageLightbox items={lightboxItems} index={lightboxIdx} onIndexChange={setLightboxIdx} />
    </>
  )
}

/**
 * 悬停动图叠加层：在底层静态缩略图上方静默加载 GIF，加载完成后再淡入覆盖，避免悬停瞬间闪白或露裂图。
 */
function HoverAnimatedOverlay({
  src,
  fallbackSrc,
  alt,
  paddingClass
}: {
  src: string
  fallbackSrc: string
  alt: string
  paddingClass: string
}) {
  const [activeSrc, setActiveSrc] = useState(src)
  const [triedFallback, setTriedFallback] = useState(false)
  const [ready, setReady] = useState(false)

  return (
    <span
      className={cn(
        'sticker-stage pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity duration-150',
        paddingClass,
        ready ? 'opacity-100' : 'opacity-0'
      )}
    >
      <img
        key={activeSrc}
        src={activeSrc}
        alt={alt}
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={(e) => {
          if (e.currentTarget.naturalWidth > 0) setReady(true)
        }}
        onError={() => {
          if (!triedFallback && fallbackSrc && fallbackSrc !== activeSrc) {
            setTriedFallback(true)
            setActiveSrc(fallbackSrc)
          }
        }}
        className="max-h-full max-w-full scale-105 object-contain"
        draggable={false}
      />
    </span>
  )
}
