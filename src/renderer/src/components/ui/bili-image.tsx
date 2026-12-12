import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { ImageOff, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface BiliImageProps {
  /** 主加载地址（缩略图或 bili-media:// 缓存地址） */
  src: string
  /** 主地址失败时的静默回退地址（如原始 HTTPS URL），重试期间不显示裂图 */
  fallbackSrc?: string | null
  alt: string
  /** 外层容器类名，默认占满父容器并居中 */
  containerClassName?: string
  /** <img> 元素类名 */
  className?: string
  /** <img> 内联样式（例如灯箱缩放与平移 transform） */
  style?: CSSProperties
  loading?: 'lazy' | 'eager'
  /** 加载中与失败状态图标尺寸 */
  iconSize?: 'xs' | 'sm' | 'md' | 'lg'
  /** 固定暗色舞台配色（用于灯箱等暗底场景） */
  dark?: boolean
  /** 真正加载失败时的可选文字说明 */
  errorLabel?: string
  /** 图片解码加载完成回调 */
  onLoad?: (img: HTMLImageElement) => void
}

const ICON_SIZE_CLASS: Record<NonNullable<BiliImageProps['iconSize']>, string> = {
  xs: 'size-3',
  sm: 'size-4',
  md: 'size-5',
  lg: 'size-7'
}

/**
 * 统一图片加载组件：
 * - 加载中隐藏原生 <img>，延迟 100ms 展示轻量加载图标（本地缓存秒出时不频闪）
 * - 主地址失败时静默切换 fallbackSrc 重试，期间保持加载态不露裂图
 * - 仅在最终确实失败时卸载原生 <img> 并展示自定义裂图图标，彻底杜绝默认浏览器裂图与 alt 闪烁
 */
export function BiliImage({
  src,
  fallbackSrc,
  alt,
  containerClassName,
  className,
  style,
  loading = 'lazy',
  iconSize = 'md',
  dark = false,
  errorLabel,
  onLoad
}: BiliImageProps) {
  const primary = src.trim()
  const fallback = fallbackSrc?.trim() || ''

  const [activeSrc, setActiveSrc] = useState(primary)
  const [triedFallback, setTriedFallback] = useState(false)
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>(
    primary ? 'loading' : 'error'
  )
  const imgRef = useRef<HTMLImageElement | null>(null)
  const onLoadRef = useRef(onLoad)
  onLoadRef.current = onLoad

  // src 变更时重置状态链；同步检查内存缓存命中以做到零闪烁
  useLayoutEffect(() => {
    setActiveSrc(primary)
    setTriedFallback(false)
    if (!primary) {
      setStatus('error')
      return
    }
    const img = imgRef.current
    if (img && img.getAttribute('src') === primary && img.complete && img.naturalWidth > 0) {
      setStatus('loaded')
      onLoadRef.current?.(img)
    } else {
      setStatus('loading')
    }
  }, [primary])

  // activeSrc 切到 fallback 后同步检查一次缓存命中
  useLayoutEffect(() => {
    if (!activeSrc) return
    const img = imgRef.current
    if (img && img.getAttribute('src') === activeSrc && img.complete && img.naturalWidth > 0) {
      setStatus('loaded')
      onLoadRef.current?.(img)
    }
  }, [activeSrc])

  const handleLoad = (e: React.SyntheticEvent<HTMLImageElement>): void => {
    const img = e.currentTarget
    if (img.naturalWidth === 0) {
      handleError()
      return
    }
    setStatus('loaded')
    onLoadRef.current?.(img)
  }

  const handleError = (): void => {
    if (!triedFallback && fallback && fallback !== activeSrc) {
      setTriedFallback(true)
      setActiveSrc(fallback)
      setStatus('loading')
      return
    }
    setStatus('error')
  }

  const iconCls = ICON_SIZE_CLASS[iconSize]

  return (
    <span
      className={cn(
        'relative flex size-full items-center justify-center',
        containerClassName
      )}
    >
      {status !== 'error' && activeSrc && (
        <img
          key={activeSrc}
          ref={imgRef}
          src={activeSrc}
          alt={alt}
          loading={loading}
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={handleLoad}
          onError={handleError}
          style={style}
          className={cn(
            'transition-[opacity,transform] duration-150 ease-out',
            className,
            status === 'loaded' ? 'opacity-100' : 'opacity-0'
          )}
          draggable={false}
        />
      )}

      {status === 'loading' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 animate-[bili-fade-in_150ms_ease-out_100ms_forwards]"
        >
          <Loader2
            className={cn(
              iconCls,
              'animate-spin',
              dark ? 'text-white/45' : 'text-muted-foreground/50'
            )}
          />
        </span>
      )}

      {status === 'error' && (
        <span
          title="图片加载失败"
          className={cn(
            'pointer-events-none flex flex-col items-center justify-center gap-1.5 select-none',
            dark ? 'text-white/45' : 'text-muted-foreground/55'
          )}
        >
          <ImageOff className={iconCls} />
          {errorLabel && <span className="text-xs">{errorLabel}</span>}
        </span>
      )}
    </span>
  )
}
