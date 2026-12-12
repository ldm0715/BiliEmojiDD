import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { EASE_OUT, spring } from '@/components/smoothui/lib/animation'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Grid2x2,
  Maximize2,
  Moon,
  Pause,
  Play,
  Sun,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react'
import { toast } from 'sonner'
import { BiliImage } from '@/components/ui/bili-image'
import { biliCachedImageUrl } from '@/lib/biliImage'
import { errorMessage } from '@/lib/format'
import { cn } from '@/lib/utils'

export interface LightboxItem {
  name: string
  url: string
  staticUrl?: string
  thumbUrl?: string
  isGif?: boolean
}

interface ImageLightboxProps {
  items: LightboxItem[]
  index: number | null
  onIndexChange: (next: number | null) => void
  allowCopy?: boolean
}

type BackdropMode = 'checker' | 'dark' | 'light'

const MIN_ZOOM = 0.5
const MAX_ZOOM = 4

/**
 * 桌面级画廊看图器：
 * - 顶部信息与控制栏（名称、像素尺寸、背景底色切换、缩放、动静帧切换、复制）
 * - 主舞台支持滚轮缩放、双击复位、放大拖拽平移与左右快速切换
 * - 底部胶片缩略图轨（Filmstrip）总览全包素材并自动居中跟随
 */
export function ImageLightbox({
  items,
  index,
  onIndexChange,
  allowCopy = true
}: ImageLightboxProps) {
  const isOpen = index !== null && index >= 0 && index < items.length
  const current = isOpen ? items[index] : null

  const [copied, setCopied] = useState(false)
  const [backdrop, setBackdrop] = useState<BackdropMode>('checker')
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [showStaticFrame, setShowStaticFrame] = useState(false)
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null)
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null)

  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null)
  const filmstripRef = useRef<HTMLDivElement | null>(null)
  const thumbRefs = useRef<Array<HTMLButtonElement | null>>([])
  const prevIndexRef = useRef<number | null>(null)

  const slideDir =
    index !== null && prevIndexRef.current !== null && index !== prevIndexRef.current
      ? index > prevIndexRef.current
        ? 1
        : -1
      : 0

  useEffect(() => {
    prevIndexRef.current = index
  }, [index])

  const resetView = useCallback(() => {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }, [])

  // 切图时重置缩放、平移、静帧开关和实测尺寸
  useEffect(() => {
    setCopied(false)
    resetView()
    setShowStaticFrame(false)
    setNaturalSize(null)
  }, [current?.url, resetView])

  // 胶片轨自动平滑居中到当前项
  useEffect(() => {
    if (!isOpen || index === null) return
    const target = thumbRefs.current[index]
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
    }
  }, [isOpen, index])

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1500)
    return () => window.clearTimeout(timer)
  }, [copied])

  const handleCopy = useCallback(async () => {
    if (!current) return
    try {
      const res = await window.api.copyImageToClipboard(current.url, current.staticUrl)
      if (res.copied) {
        setCopied(true)
        toast.success(res.animated ? '已复制动图到剪贴板' : '已复制图片到剪贴板')
      } else {
        toast.warning('图片解码失败，未写入剪贴板')
      }
    } catch (err) {
      toast.error(errorMessage(err, '复制图片失败'))
    }
  }, [current])

  const adjustZoom = useCallback((delta: number) => {
    setZoom((prev) => {
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((prev + delta).toFixed(2))))
      if (next <= 1) setPan({ x: 0, y: 0 })
      return next
    })
  }, [])

  // 键盘快捷键
  useEffect(() => {
    if (!isOpen || index === null) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onIndexChange(null)
      } else if (e.key === 'ArrowLeft' && index > 0) {
        e.preventDefault()
        onIndexChange(index - 1)
      } else if (e.key === 'ArrowRight' && index < items.length - 1) {
        e.preventDefault()
        onIndexChange(index + 1)
      } else if (e.key === 'Home' && items.length > 0) {
        e.preventDefault()
        onIndexChange(0)
      } else if (e.key === 'End' && items.length > 0) {
        e.preventDefault()
        onIndexChange(items.length - 1)
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault()
        adjustZoom(0.25)
      } else if (e.key === '-') {
        e.preventDefault()
        adjustZoom(-0.25)
      } else if (e.key === '0') {
        e.preventDefault()
        resetView()
      } else if ((e.key === 'c' || e.key === 'C') && !e.ctrlKey && !e.metaKey && allowCopy) {
        e.preventDefault()
        void handleCopy()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [isOpen, index, items.length, onIndexChange, adjustZoom, resetView, allowCopy, handleCopy])

  // 主舞台滚轮缩放：React 的 onWheel 默认以 passive 注册，需原生非 passive 监听才能 preventDefault
  useEffect(() => {
    if (!isOpen || !stageEl) return
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault()
      if (e.deltaY === 0) return
      adjustZoom(e.deltaY < 0 ? 0.2 : -0.2)
    }
    stageEl.addEventListener('wheel', onWheel, { passive: false })
    return () => stageEl.removeEventListener('wheel', onWheel)
  }, [isOpen, stageEl, adjustZoom])

  const handlePointerDown = (e: React.PointerEvent): void => {
    if (zoom <= 1) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(true)
    dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y }
  }

  const handlePointerMove = (e: React.PointerEvent): void => {
    if (!dragging || !dragStartRef.current) return
    setPan({
      x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y)
    })
  }

  const handlePointerUp = (): void => {
    setDragging(false)
    dragStartRef.current = null
  }

  const canToggleStatic = Boolean(current?.isGif && current?.staticUrl && current.staticUrl !== current.url)
  const displayUrl = canToggleStatic && showStaticFrame ? current!.staticUrl! : current?.url ?? ''

  const stageBgClass =
    backdrop === 'checker'
      ? 'lightbox-checker-dark'
      : backdrop === 'light'
        ? 'bg-neutral-100'
        : 'bg-neutral-950'

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {isOpen && current && index !== null && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: EASE_OUT }}
          className="app-no-drag fixed inset-0 z-[100] flex flex-col bg-neutral-950/95 text-white"
          onClick={() => onIndexChange(null)}
        >
          {/* 顶部工具栏：三列对称网格，锁定中央控制区位置不受左侧标题/尺寸变化影响 */}
          <motion.header
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={spring.moderate}
            onClick={(e) => e.stopPropagation()}
            className="app-no-drag relative z-20 grid h-13 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4 border-b border-white/10 bg-black/40 px-4"
          >
            {/* 左侧文件信息 */}
            <div className="flex max-w-full min-w-0 items-center gap-2.5 justify-self-start">
              <span className="max-w-[260px] truncate text-sm font-medium text-white">
                {current.name}
              </span>
              {current.isGif && (
                <span className="shrink-0 rounded-md bg-primary px-1.5 py-0.5 text-[10px] font-semibold tracking-wide">
                  GIF
                </span>
              )}
              {naturalSize && (
                <span className="hidden shrink-0 rounded-md bg-white/8 px-2 py-0.5 font-mono text-[11px] text-white/65 tabular-nums sm:inline">
                  {naturalSize.w} × {naturalSize.h}
                </span>
              )}
              <span className="shrink-0 text-xs text-white/50 tabular-nums">
                {index + 1} / {items.length}
              </span>
            </div>

            {/* 中央画布与缩放控制：固定居中且尺寸恒定，切图或缩放时不左右抽动 */}
            <div className="flex items-center gap-1.5 justify-self-center">
              {/* 背景底色切换（方便看清黑字/白字透明表情） */}
              <div
                role="group"
                aria-label="预览底色"
                className="flex items-center rounded-lg border border-white/10 bg-white/6 p-0.5"
              >
                {(
                  [
                    { mode: 'checker', label: '棋盘透明底', icon: Grid2x2 },
                    { mode: 'light', label: '浅色底', icon: Sun },
                    { mode: 'dark', label: '深色底', icon: Moon }
                  ] as const
                ).map(({ mode, label, icon: Icon }) => (
                  <button
                    key={mode}
                    type="button"
                    title={label}
                    onClick={() => setBackdrop(mode)}
                    className={cn(
                      'flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors',
                      backdrop === mode
                        ? 'bg-white/18 text-white'
                        : 'text-white/55 hover:text-white'
                    )}
                  >
                    <Icon className="size-3.5" />
                  </button>
                ))}
              </div>

              {/* 缩放控制 */}
              <div className="flex items-center rounded-lg border border-white/10 bg-white/6 p-0.5">
                <button
                  type="button"
                  title="缩小 (-)"
                  disabled={zoom <= MIN_ZOOM}
                  onClick={() => adjustZoom(-0.25)}
                  className="flex size-7 cursor-pointer items-center justify-center rounded-md text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-30"
                >
                  <ZoomOut className="size-3.5" />
                </button>
                <button
                  type="button"
                  title="重置缩放 (0)"
                  onClick={resetView}
                  className="w-[48px] cursor-pointer rounded-md px-1.5 py-1 text-center font-mono text-[11px] text-white/85 tabular-nums transition-colors hover:bg-white/10"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  title="放大 (+)"
                  disabled={zoom >= MAX_ZOOM}
                  onClick={() => adjustZoom(0.25)}
                  className="flex size-7 cursor-pointer items-center justify-center rounded-md text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-30"
                >
                  <ZoomIn className="size-3.5" />
                </button>
                <button
                  type="button"
                  title="适应窗口 (0)"
                  disabled={zoom === 1}
                  onClick={resetView}
                  className="flex size-7 cursor-pointer items-center justify-center rounded-md text-white/70 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-25"
                >
                  <Maximize2 className="size-3.5" />
                </button>
              </div>
            </div>

            {/* 右侧静帧切换、复制与关闭 */}
            <div className="flex items-center gap-1.5 justify-self-end">
              {canToggleStatic && (
                <button
                  type="button"
                  onClick={() => setShowStaticFrame((v) => !v)}
                  title={showStaticFrame ? '切换回动图播放' : '暂停查看静态帧'}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/6 px-2.5 text-xs text-white/85 transition-colors hover:bg-white/14"
                >
                  {showStaticFrame ? (
                    <>
                      <Play className="size-3.5" />
                      播放动图
                    </>
                  ) : (
                    <>
                      <Pause className="size-3.5" />
                      静态帧
                    </>
                  )}
                </button>
              )}
              {allowCopy && (
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  title="复制到剪贴板 (C)"
                  className={cn(
                    'inline-flex h-8 min-w-[76px] cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-[background-color,color,transform,box-shadow] duration-200 ease-out active:scale-95',
                    copied
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-primary text-primary-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,0.2)] hover:bg-primary/90'
                  )}
                >
                  <span className="relative flex size-3.5 items-center justify-center">
                    <Copy
                      className={cn(
                        'absolute size-3.5 transition-[opacity,transform] duration-200 ease-out',
                        copied ? 'scale-50 -rotate-45 opacity-0' : 'scale-100 rotate-0 opacity-100'
                      )}
                    />
                    <Check
                      className={cn(
                        'absolute size-3.5 transition-[opacity,transform] duration-200 ease-out',
                        copied ? 'scale-100 rotate-0 opacity-100' : 'scale-50 rotate-45 opacity-0'
                      )}
                    />
                  </span>
                  <span>{copied ? '已复制' : '复制'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onIndexChange(null)}
                title="关闭 (Esc)"
                className="flex size-8 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/6 text-white/80 transition-colors hover:bg-white/15 hover:text-white"
              >
                <X className="size-4" />
              </button>
            </div>
          </motion.header>

          {/* 中央主舞台 */}
          <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-6">
            {/* 左侧切图热区按钮 */}
            {items.length > 1 && (
              <button
                type="button"
                disabled={index <= 0}
                onClick={(e) => {
                  e.stopPropagation()
                  if (index > 0) onIndexChange(index - 1)
                }}
                title="上一张 (←)"
                className="absolute left-4 z-10 flex size-11 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/65 text-white shadow-lg transition-all hover:scale-105 hover:bg-black/85 disabled:pointer-events-none disabled:opacity-20"
              >
                <ChevronLeft className="size-5" />
              </button>
            )}

            {/* 图像画布容器 */}
            <motion.div
              ref={setStageEl}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={spring.slow}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={() => (zoom === 1 ? setZoom(2) : resetView())}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={cn(
                'relative flex h-full w-full max-w-[82vw] items-center justify-center overflow-hidden rounded-2xl ring-1 ring-white/12 transition-colors duration-200 select-none',
                stageBgClass,
                zoom > 1 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
              )}
            >
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div
                  key={displayUrl}
                  initial={{ opacity: 0, x: slideDir * 28, scale: 0.96 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, x: -slideDir * 28, scale: 0.96 }}
                  transition={spring.moderate}
                  className="flex size-full items-center justify-center p-4"
                >
                  <BiliImage
                    src={biliCachedImageUrl(displayUrl)}
                    fallbackSrc={displayUrl}
                    alt={current.name}
                    loading="eager"
                    iconSize="lg"
                    dark={backdrop !== 'light'}
                    errorLabel="图片加载失败"
                    onLoad={(img) => {
                      setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight })
                    }}
                    style={{
                      transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`
                    }}
                    className={cn(
                      'max-h-full max-w-full object-contain',
                      dragging && 'transition-none'
                    )}
                  />
                </motion.div>
              </AnimatePresence>

              {/* 底部极轻操作提示 */}
              <div className="pointer-events-none absolute right-3 bottom-2.5 rounded-md bg-black/60 px-2 py-0.5 text-[10px] text-white/65">
                滚轮缩放 · 双击放大 · ←/→ 切换{allowCopy ? ' · C 复制' : ''}
              </div>
            </motion.div>

            {/* 右侧切图热区按钮 */}
            {items.length > 1 && (
              <button
                type="button"
                disabled={index >= items.length - 1}
                onClick={(e) => {
                  e.stopPropagation()
                  if (index < items.length - 1) onIndexChange(index + 1)
                }}
                title="下一张 (→)"
                className="absolute right-4 z-10 flex size-11 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/65 text-white shadow-lg transition-all hover:scale-105 hover:bg-black/85 disabled:pointer-events-none disabled:opacity-20"
              >
                <ChevronRight className="size-5" />
              </button>
            )}
          </div>

          {/* 底部胶片缩略图轨：数量较少时整体居中，溢出时可横向滚动 */}
          {items.length > 1 && (
            <motion.footer
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={spring.moderate}
              onClick={(e) => e.stopPropagation()}
              className="app-no-drag shrink-0 border-t border-white/10 bg-black/45 px-4 py-2.5"
            >
              <div
                ref={filmstripRef}
                onWheel={(e) => {
                  if (filmstripRef.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                    filmstripRef.current.scrollLeft += e.deltaY
                  }
                }}
                className="no-scrollbar flex w-full overflow-x-auto py-0.5"
              >
                <div className="mx-auto flex w-max items-center gap-2 px-1">
                  {items.map((item, idx) => {
                    const active = idx === index
                    const thumb = item.thumbUrl || item.staticUrl || item.url
                    return (
                      <button
                        key={`${item.name}-${idx}`}
                        ref={(el) => {
                          thumbRefs.current[idx] = el
                        }}
                        type="button"
                        title={item.name}
                        onClick={() => onIndexChange(idx)}
                        className={cn(
                          'lightbox-checker-dark relative flex size-14 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border transition-all duration-150',
                          active
                            ? 'scale-105 border-primary ring-2 ring-primary/60'
                            : 'border-white/12 opacity-60 hover:border-white/35 hover:opacity-100'
                        )}
                      >
                        <BiliImage
                          src={thumb}
                          fallbackSrc={item.staticUrl || item.url}
                          alt={item.name}
                          iconSize="xs"
                          dark
                          containerClassName="p-1"
                          className="max-h-full max-w-full object-contain"
                        />
                        {item.isGif && (
                          <span className="pointer-events-none absolute right-0.5 bottom-0.5 rounded bg-primary/90 px-1 text-[8px] font-bold text-white">
                            GIF
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            </motion.footer>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
