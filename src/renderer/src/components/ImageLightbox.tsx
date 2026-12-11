import { useEffect } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronLeft, ChevronRight, Copy, X } from 'lucide-react'
import { toast } from 'sonner'
import { errorMessage } from '@/lib/format'

export interface LightboxItem {
  name: string
  url: string
  isGif?: boolean
}

interface ImageLightboxProps {
  items: LightboxItem[]
  index: number | null
  onIndexChange: (next: number | null) => void
  allowCopy?: boolean
}

export function ImageLightbox({
  items,
  index,
  onIndexChange,
  allowCopy = true
}: ImageLightboxProps) {
  const isOpen = index !== null && index >= 0 && index < items.length
  const current = isOpen ? items[index] : null

  useEffect(() => {
    if (!isOpen || index === null) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        onIndexChange(null)
      } else if (e.key === 'ArrowLeft' && index > 0) {
        onIndexChange(index - 1)
      } else if (e.key === 'ArrowRight' && index < items.length - 1) {
        onIndexChange(index + 1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, index, items.length, onIndexChange])

  const handleCopy = async (): Promise<void> => {
    if (!current) return
    try {
      const res = await window.api.copyImageToClipboard(current.url)
      if (res.copied) {
        toast.success(res.animated ? '已复制动图到剪贴板' : '已复制图片到剪贴板')
      } else {
        toast.warning('图片解码失败，未写入剪贴板')
      }
    } catch (err) {
      toast.error(errorMessage(err, '复制图片失败'))
    }
  }

  return (
    <AnimatePresence>
      {isOpen && current && index !== null && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={() => onIndexChange(null)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/80 p-6 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[82vh] max-w-[82vw] flex-col items-center gap-4"
          >
            <button
              type="button"
              onClick={() => onIndexChange(null)}
              title="关闭 (Esc)"
              className="absolute -top-3 -right-3 z-10 flex size-9 items-center justify-center rounded-full bg-neutral-900/90 text-white shadow-md ring-1 ring-white/20 transition-colors hover:bg-neutral-800"
            >
              <X className="size-4" />
            </button>

            <div className="flex max-h-[68vh] min-h-[240px] min-w-[260px] items-center justify-center overflow-hidden rounded-2xl bg-neutral-900/60 p-4 ring-1 ring-white/10">
              <img
                key={current.url}
                src={current.url}
                alt={current.name}
                referrerPolicy="no-referrer"
                className="max-h-[62vh] max-w-[74vw] rounded-lg object-contain select-none"
                draggable={false}
              />
            </div>

            <div className="flex items-center gap-3 rounded-full bg-neutral-900/90 px-4 py-2 text-white shadow-lg ring-1 ring-white/15">
              <button
                type="button"
                disabled={index <= 0}
                onClick={() => onIndexChange(index - 1)}
                title="上一张 (←)"
                className="flex size-8 items-center justify-center rounded-full transition-colors hover:bg-white/15 disabled:opacity-35"
              >
                <ChevronLeft className="size-4" />
              </button>

              <div className="flex max-w-[40vw] items-center gap-2 text-sm">
                <span className="truncate font-medium">{current.name}</span>
                {current.isGif && (
                  <span className="rounded bg-primary/80 px-1.5 py-0.5 text-[10px] font-semibold">
                    GIF
                  </span>
                )}
                <span className="shrink-0 text-xs text-white/65 tabular-nums">
                  {index + 1} / {items.length}
                </span>
              </div>

              <button
                type="button"
                disabled={index >= items.length - 1}
                onClick={() => onIndexChange(index + 1)}
                title="下一张 (→)"
                className="flex size-8 items-center justify-center rounded-full transition-colors hover:bg-white/15 disabled:opacity-35"
              >
                <ChevronRight className="size-4" />
              </button>

              {allowCopy && (
                <>
                  <div className="h-4 w-px bg-white/20" />
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    title="复制到剪贴板"
                    className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors hover:bg-white/15"
                  >
                    <Copy className="size-3.5" />
                    复制
                  </button>
                </>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
