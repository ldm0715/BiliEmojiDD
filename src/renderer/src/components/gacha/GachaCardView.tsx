import { memo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { ChevronRight, Sparkles } from 'lucide-react'
import { BiliImage } from '@/components/ui/bili-image'
import { biliThumbUrl } from '@/lib/biliImage'
import { getGachaRarityTheme, type GachaDrawItem } from '@/lib/gacha'
import { cn } from '@/lib/utils'

/**
 * 直接写入 CSS 变量驱动 3D 倾角、镜面高光与全息光栅视差，pointermove 零 React 重渲染
 */
function applyTilt(el: HTMLElement | null, e: PointerEvent, maxDeg = 12): void {
  if (!el) return
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return
  const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
  const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
  const ry = (px - 0.5) * maxDeg * 2
  const rx = (0.5 - py) * maxDeg * 2
  const bgX = 20 + px * 60
  const bgY = 20 + py * 60
  const grainX = (px - 0.5) * 14
  const grainY = (py - 0.5) * 14
  el.dataset.tilting = 'true'
  el.style.setProperty('--rx', `${rx.toFixed(2)}deg`)
  el.style.setProperty('--ry', `${ry.toFixed(2)}deg`)
  el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`)
  el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`)
  el.style.setProperty('--bg-x', `${bgX.toFixed(1)}%`)
  el.style.setProperty('--bg-y', `${bgY.toFixed(1)}%`)
  el.style.setProperty('--grain-x', `${grainX.toFixed(1)}px`)
  el.style.setProperty('--grain-y', `${grainY.toFixed(1)}px`)
  el.style.setProperty('--holo-op', '1')
}

function resetTilt(el: HTMLElement | null): void {
  if (!el) return
  el.dataset.tilting = 'false'
  el.style.setProperty('--rx', '0deg')
  el.style.setProperty('--ry', '0deg')
  el.style.setProperty('--mx', '50%')
  el.style.setProperty('--my', '35%')
  el.style.setProperty('--bg-x', '50%')
  el.style.setProperty('--bg-y', '50%')
  el.style.setProperty('--grain-x', '0px')
  el.style.setProperty('--grain-y', '0px')
  el.style.setProperty('--holo-op', '0')
}

interface GachaFlipCardProps {
  item: GachaDrawItem
  index: number
  total: number
  flipped: boolean
  large?: boolean
  onFlip: (index: number, rect: DOMRect) => void
  onInspect: (item: GachaDrawItem) => void
}

export const GachaFlipCard = memo(function GachaFlipCard({
  item,
  index,
  total,
  flipped,
  large = false,
  onFlip,
  onInspect
}: GachaFlipCardProps) {
  const tiltRef = useRef<HTMLDivElement | null>(null)
  const theme = getGachaRarityTheme(item.card.scarcity)

  const col = total > 1 ? index % 5 : 0
  const row = total > 1 ? Math.floor(index / 5) : 0
  const dealX = total > 1 ? (2 - col) * 44 : 0
  const dealY = total > 1 ? (row === 0 ? 48 : -24) : 56
  const dealRot = total > 1 ? (col - 2) * 7 : 0
  const dealStyle = {
    '--deal-x': `${dealX}px`,
    '--deal-y': `${dealY}px`,
    '--deal-rot': `${dealRot}deg`,
    '--deal-delay': `${index * 42}ms`
  } as CSSProperties

  const handleClick = (): void => {
    if (!flipped) {
      const rect = tiltRef.current?.getBoundingClientRect()
      if (rect) onFlip(index, rect)
      return
    }
    onInspect(item)
  }

  return (
    <div
      style={dealStyle}
      className={cn(
        'gacha-deal-enter gacha-perspective relative select-none',
        large ? 'w-[clamp(240px,44vh,460px)] max-w-full' : 'w-full'
      )}
    >
      <div
        ref={tiltRef}
        onClick={handleClick}
        onPointerMove={(e) => {
          applyTilt(tiltRef.current, e, flipped ? (large ? 14 : 11) : 8)
        }}
        onPointerLeave={() => resetTilt(tiltRef.current)}
        className="gacha-tilt-shell group relative aspect-[3/4] w-full cursor-pointer"
      >
        <div
          style={{
            transform: flipped ? 'rotateY(0deg)' : 'rotateY(180deg)',
            boxShadow: flipped && item.card.scarcity >= 30 ? theme.auraShadow : undefined
          }}
          className="gacha-card-inner gacha-card-elevation relative size-full rounded-[14px]"
        >
          {/* 正面：全出血实体收藏卡（金属箔边 + 镀膜镜面反射 + 嵌入式铭牌） */}
          <div
            style={{ background: theme.frameGradient }}
            className="gacha-card-face absolute inset-0 overflow-hidden rounded-[14px] p-[2.5px]"
          >
            <div className="relative size-full overflow-hidden rounded-[11.5px] bg-neutral-950">
              <BiliImage
                src={biliThumbUrl(item.card.cardImg, large ? 720 : 440)}
                fallbackSrc={item.card.cardImg}
                alt={item.card.cardName}
                iconSize="md"
                loading="eager"
                className="size-full object-cover"
              />

              {/* 按稀有度叠加不同的实体镀膜与光栅工艺 */}
              {theme.foilTier === 'metallic' && (
                <div className="gacha-foil-metallic pointer-events-none absolute inset-0 z-10" />
              )}
              {theme.foilTier === 'holo' && (
                <>
                  <div className="gacha-foil-holo pointer-events-none absolute inset-0 z-10" />
                  <div className="gacha-card-sparkle-grain pointer-events-none absolute inset-0 z-10" />
                </>
              )}
              {theme.foilTier === 'prismatic' && (
                <>
                  <div className="gacha-foil-prismatic pointer-events-none absolute inset-0 z-10" />
                  <div className="gacha-card-sparkle-grain pointer-events-none absolute inset-0 z-10" />
                </>
              )}

              {/* 通用实体塑封镜面高光 */}
              <div className="gacha-card-glare pointer-events-none absolute inset-0 z-10" />

              {/* 卡片内倒角高光框，增强实体厚卡边缘质感 */}
              <div
                className="pointer-events-none absolute inset-0 z-20 rounded-[11.5px]"
                style={{
                  boxShadow:
                    'inset 0 1px 0 rgba(255,255,255,0.42), inset 0 -1px 0 rgba(0,0,0,0.5), inset 0 0 0 1px rgba(255,255,255,0.14)'
                }}
              />

              {/* 顶部稀有度印章与 NEW 标 */}
              <div className="pointer-events-none absolute top-2 right-2 left-2 z-20 flex items-start justify-between gap-1">
                {item.card.scarcity >= 20 ? (
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] leading-none shadow-sm ring-1 ring-white/30 backdrop-blur-xs',
                      theme.badgeClass
                    )}
                  >
                    {item.card.scarcity >= 30 && <Sparkles className="size-2.5" />}
                    {theme.shortLabel}
                  </span>
                ) : (
                  <span />
                )}

                {item.isNew && (
                  <span className="rounded-full bg-emerald-500/95 px-1.5 py-0.5 text-[9px] leading-none font-bold tracking-wide text-white shadow-sm ring-1 ring-white/30">
                    NEW
                  </span>
                )}
              </div>

              {/* 卡面内嵌式底部渐隐铭牌：不截断卡面，融入实体卡视觉 */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/82 via-black/38 to-transparent px-2.5 pt-8 pb-2">
                <div className="flex items-end justify-between gap-1.5">
                  <span
                    title={item.card.cardName}
                    className={cn(
                      'truncate font-medium tracking-[0.01em] text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]',
                      large ? 'text-xs' : 'text-[11px]'
                    )}
                  >
                    {item.card.cardName}
                  </span>
                  <span className="shrink-0 font-mono text-[9px] font-semibold tracking-wider text-white/65">
                    {theme.tierCode}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 背面：精雕几何压纹实体卡背 + 稀有度内敛辉光 */}
          <div
            style={{
              background: theme.frameGradient,
              boxShadow: item.card.scarcity >= 20 ? theme.auraShadow : undefined
            }}
            className="gacha-card-face gacha-card-back absolute inset-0 overflow-hidden rounded-[14px] p-[2.5px] transition-transform duration-150 group-hover:scale-[1.015]"
          >
            <div className="relative flex size-full flex-col items-center justify-center overflow-hidden rounded-[11.5px] bg-gradient-to-br from-[#181920] via-[#121319] to-[#0a0b0f] text-white">
              {/* 细密交叉暗纹 */}
              <div
                className="pointer-events-none absolute inset-0 opacity-[0.075]"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(45deg, #fff 0 1px, transparent 1px 11px), repeating-linear-gradient(-45deg, #fff 0 1px, transparent 1px 11px)'
                }}
              />
              {/* 稀有度中心漫射光 */}
              <div
                className="pointer-events-none absolute inset-0 opacity-45"
                style={{
                  background: `radial-gradient(circle at 50% 46%, rgba(${theme.glowRgb}, 0.58), transparent 68%)`
                }}
              />
              {/* 内嵌烫金/烫银几何饰框 */}
              <div
                className="pointer-events-none absolute inset-2.5 rounded-[8px] border"
                style={{ borderColor: `rgba(${theme.glowRgb}, 0.34)` }}
              />
              <div
                className="pointer-events-none absolute inset-3.5 rounded-[6px] border border-dashed"
                style={{ borderColor: `rgba(${theme.glowRgb}, 0.18)` }}
              />

              {/* 居中实体徽章 */}
              <div
                className="relative flex size-12 items-center justify-center rounded-full border bg-black/35 shadow-inner backdrop-blur-xs"
                style={{
                  borderColor: `rgba(${theme.glowRgb}, 0.48)`,
                  boxShadow: `0 0 20px rgba(${theme.glowRgb}, 0.25)`
                }}
              >
                <Sparkles className="size-5" style={{ color: theme.glowSoftHex }} />
              </div>

              {/* 仅在悬停时克制浮现提示，平时保持纯粹实体卡背 */}
              <span className="relative mt-2.5 text-[10px] font-medium tracking-[0.18em] text-white/55 transition-opacity duration-200 group-hover:text-white/90">
                FLIP
              </span>

              {/* 卡背同样带塑封反光 */}
              <div className="gacha-card-glare pointer-events-none absolute inset-0" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
})

export interface GachaPackMouthRect {
  centerX: number
  y: number
  width: number
}

interface GachaBoosterPackProps {
  coverUrl: string | null
  title: string
  priceYuan: number | null
  cardCount?: number
  thickPack?: boolean
  tearing: boolean
  bursting: boolean
  tearProgress: number
  pullCount: number
  maxScarcity: number
  onStartTearDrag: (
    progress: number,
    clientX: number,
    clientY: number,
    mouth?: GachaPackMouthRect
  ) => void
  onQuickOpen: (mouth: GachaPackMouthRect) => void
}

// 锯齿撕口（240 x 12）：更细密真实的铝箔撕裂齿形
const JAGGED_TOP =
  '0,0 240,0 240,5 234,10 228,4 222,11 216,5 210,10 204,4 198,11 192,5 186,10 180,4 174,11 168,5 162,10 156,4 150,11 144,5 138,10 132,4 126,11 120,5 114,10 108,4 102,11 96,5 90,10 84,4 78,11 72,5 66,10 60,4 54,11 48,5 42,10 36,4 30,11 24,5 18,10 12,4 6,11 0,5'

const JAGGED_BOTTOM =
  '0,12 240,12 240,5 234,10 228,4 222,11 216,5 210,10 204,4 198,11 192,5 186,10 180,4 174,11 168,5 162,10 156,4 150,11 144,5 138,10 132,4 126,11 120,5 114,10 108,4 102,11 96,5 90,10 84,4 78,11 72,5 66,10 60,4 54,11 48,5 42,10 36,4 30,11 24,5 18,10 12,4 6,11 0,5'

// 3D 厚度叠层参数：收在袋身轮廓内，仅在 3D 倾斜时自然露出厚实侧壁，避免正面平视时在封口处产生台阶错位
const THICK_DEPTH_LAYERS = [
  { z: -3.5, insetX: 0.5, opacity: 0.96 },
  { z: -7, insetX: 1, opacity: 0.92 },
  { z: -10.5, insetX: 1.5, opacity: 0.88 },
  { z: -14, insetX: 2, opacity: 0.82 },
  { z: -17.5, insetX: 2.5, opacity: 0.72 }
] as const

const THIN_DEPTH_LAYERS = [
  { z: -2.5, insetX: 0.5, opacity: 0.9 },
  { z: -5, insetX: 1, opacity: 0.76 }
] as const

/**
 * 实体铝箔卡包：
 * - 枕形曲面明暗 + 上下热封收腰 + 3D 侧壁厚度叠层，十连厚包呈现饱满鼓胀体积与四角张力折痕
 * - 真实手撕物理方向：按住顶部左侧 V 形撕口向右拖拽，已撕开段绕撕裂前沿向右翻折露出银箔内衬，
 *   并随手指垂直提拉产生弹性形变与锯齿阻尼微震；撕断瞬间顺着向右惯性向右上弹飞
 */
export const GachaBoosterPack = memo(function GachaBoosterPack({
  coverUrl,
  title,
  priceYuan,
  cardCount,
  thickPack,
  tearing,
  bursting,
  tearProgress,
  pullCount,
  maxScarcity,
  onStartTearDrag,
  onQuickOpen
}: GachaBoosterPackProps) {
  const packTiltRef = useRef<HTMLDivElement | null>(null)
  const sealRef = useRef<HTMLDivElement | null>(null)
  const draggingRef = useRef(false)
  const dragMovedRef = useRef(false)
  const dragStartXRef = useRef(0)
  const dragStartYRef = useRef(0)
  const [isDragging, setIsDragging] = useState(false)
  const [pullY, setPullY] = useState(0)

  const theme = getGachaRarityTheme(maxScarcity)
  const p = bursting ? 1 : Math.max(0, Math.min(1, tearProgress))
  const isActiveTear = tearing || bursting
  const isThick = thickPack ?? pullCount >= 10
  const pct = (p * 100).toFixed(2)
  const depthLayers = isThick ? THICK_DEPTH_LAYERS : THIN_DEPTH_LAYERS
  const backStackCount = pullCount >= 10 ? 6 : 0

  // 真实手撕物理参数：
  // 1. 袋身受向右拉力时向右轻微偏转 + 沿锯齿逐格撕裂的微幅阻尼震动
  const notchJitter = tearing && !bursting && p > 0.03 ? Math.sin(p * Math.PI * 16) * 0.45 : 0
  const bodyPullRotate = tearing && !bursting ? p * 2.2 + notchJitter : 0
  const bodyPullX = tearing && !bursting ? p * 4.5 : 0

  // 2. 翻折箔条：从左向右撕开时，已撕开的左侧段（宽 p）以撕裂前沿 (x=p, y=100%) 为固定折点向右翻折，
  //    折角死死连在未撕封口切口处（不做 Y 轴位移避免悬空断开），仅通过旋转与斜切响应手指提拉
  const peelTiltDeg = Math.max(-32, Math.min(8, -10 - p * 12 + pullY * 0.25))
  const peelSkewDeg = Math.max(-10, Math.min(14, 4 + p * 6))

  const readMouthRect = (): GachaPackMouthRect => {
    const rect = sealRef.current?.getBoundingClientRect()
    if (rect && rect.width > 0) {
      return {
        centerX: rect.left + rect.width / 2,
        y: rect.bottom,
        width: rect.width
      }
    }
    return {
      centerX: window.innerWidth / 2,
      y: window.innerHeight * 0.36,
      width: 280
    }
  }

  const triggerQuick = (): void => {
    onQuickOpen(readMouthRect())
  }

  const updateDrag = (clientX: number, clientY: number): void => {
    const el = sealRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return
    // 从左侧起撕区（前 22%）按下时撕口紧跟手指绝对位置；从偏右处按下时按相对右滑距离推进，避免一按就瞬间撕掉大半
    const startOffset = dragStartXRef.current - rect.left
    const ratio =
      startOffset <= rect.width * 0.22
        ? Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
        : Math.max(0, Math.min(1, (clientX - dragStartXRef.current) / (rect.width * 0.85)))
    const dy = Math.max(-46, Math.min(24, clientY - dragStartYRef.current))
    setPullY(dy)
    const tipX = rect.left + rect.width * ratio
    const tipY = rect.bottom
    onStartTearDrag(ratio, tipX, tipY, {
      centerX: rect.left + rect.width / 2,
      y: rect.bottom,
      width: rect.width
    })
  }

  return (
    <div className="gacha-perspective relative flex flex-col items-center select-none">
      {/* 仅在顶部袋口处泄出的柔和环境反光（用纯径向软渐变模拟柔光，零 filter: blur 重绘开销） */}
      {isActiveTear && p > 0.04 && (
        <div
          className="pointer-events-none absolute top-[18px] left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full will-change-transform"
          style={{
            width: '480px',
            height: '320px',
            opacity: bursting ? 0.92 : p * 0.65,
            transform: `scale(${(0.5 + p * 0.5).toFixed(3)})`,
            background: `radial-gradient(ellipse 68% 66% at 50% 62%, rgba(255, 255, 255, 0.45) 0%, rgba(${theme.glowRgb}, 0.34) 28%, rgba(${theme.glowRgb}, 0.1) 56%, transparent 78%)`
          }}
        />
      )}

      <div
        ref={packTiltRef}
        onPointerMove={(e) => {
          if (!isActiveTear) applyTilt(packTiltRef.current, e, isThick ? 13 : 10)
        }}
        onPointerLeave={() => resetTilt(packTiltRef.current)}
        className={cn(
          'gacha-tilt-shell relative z-10 w-[clamp(248px,39vh,396px)] transition-[filter] duration-300',
          isThick
            ? 'drop-shadow-[0_30px_46px_rgba(0,0,0,0.58)]'
            : 'drop-shadow-[0_22px_34px_rgba(0,0,0,0.42)]'
        )}
      >
        {/* 统一受拉刚体容器：袋身与未撕封口共同承受向右拉力偏转，确保未撕区严丝合缝绝不分离 */}
        <div
          style={
            !bursting
              ? {
                  transform: `translate3d(${bodyPullX.toFixed(1)}px, 0, 0) rotate(${bodyPullRotate.toFixed(2)}deg)`,
                  transformOrigin: '50% 82%'
                }
              : undefined
          }
          className={cn(
            'relative',
            !isDragging && !bursting && 'transition-transform duration-240 ease-[cubic-bezier(0.22,1,0.36,1)]'
          )}
        >
        {/* 3D 物理厚度叠层：仅在非撕包/非爆发态展示，避免袋身受拉旋转时与背面叠层分离穿帮 */}
        {!isActiveTear && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-[4px] bottom-[4px] z-0"
            style={{ transformStyle: 'preserve-3d' }}
          >
            {depthLayers.map((layer) => (
              <div
                key={layer.z}
                className="gacha-pack-depth-layer absolute inset-y-0 rounded-[15px] transition-all duration-300"
                style={{
                  left: `${layer.insetX}px`,
                  right: `${layer.insetX}px`,
                  opacity: layer.opacity,
                  transform: `translateZ(${layer.z}px)`
                }}
              />
            ))}
          </div>
        )}

        {/* 撕开后从袋口露出的实体卡堆：使用完整的 3:4 竖卡比例，避免袋身下沉时底部露出一截扁平方块 */}
        {isActiveTear && p > 0.08 && (
          <div
            style={
              bursting
                ? undefined
                : {
                    clipPath: `inset(0 ${(100 - p * 100).toFixed(2)}% 0 0)`,
                    transform: `translate3d(0, ${(18 - p * 16).toFixed(1)}px, 0)`
                  }
            }
            className={cn(
              'pointer-events-none absolute inset-x-3.5 top-8 z-10 aspect-[3/4]',
              !isDragging && !bursting && 'transition-transform duration-240 ease-out',
              bursting && 'gacha-inner-cards-rise'
            )}
          >
            {/* 十连后排厚卡叠：完整竖卡背叠，顶部轻微错位体现厚卡堆 */}
            {Array.from({ length: backStackCount }).map((_, idx) => {
              const depth = backStackCount - idx
              const insetPx = depth * 1.4
              const topPx = -depth * 2
              return (
                <div
                  key={depth}
                  style={{
                    left: `${insetPx}px`,
                    right: `${insetPx}px`,
                    top: `${topPx}px`,
                    bottom: `${depth * 2}px`
                  }}
                  className="absolute rounded-xl border border-white/25 bg-gradient-to-b from-neutral-700 via-neutral-800 to-neutral-900 shadow-sm"
                />
              )
            })}
            {/* 最前排完整实体卡背 */}
            <div
              className="relative size-full overflow-hidden rounded-xl border border-white/45 bg-gradient-to-br from-[#1b1f2c] via-[#131620] to-[#0b0d14] shadow-2xl"
              style={{ boxShadow: `0 -4px 24px rgba(${theme.glowRgb}, 0.42)` }}
            >
              <div
                className="pointer-events-none absolute inset-0 opacity-[0.07]"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(45deg, #fff 0 1px, transparent 1px 11px), repeating-linear-gradient(-45deg, #fff 0 1px, transparent 1px 11px)'
                }}
              />
              <div
                className="absolute inset-0 opacity-75"
                style={{
                  background: `radial-gradient(ellipse at 50% 18%, rgba(255,255,255,0.72) 0%, rgba(${theme.glowRgb}, 0.52) 34%, transparent 74%)`
                }}
              />
              <div className="pointer-events-none absolute inset-2.5 rounded-lg border border-white/15" />
              <div className="relative flex size-full flex-col items-center justify-center text-white/85">
                <div className="flex size-12 items-center justify-center rounded-full border border-white/20 bg-white/8 backdrop-blur-xs">
                  <Sparkles className="size-6" style={{ color: theme.glowSoftHex }} />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 顶部铝箔封口：左侧已撕段绕撕裂前沿向右翻折，露出银箔内衬；右侧未撕段紧贴袋身 */}
        <div
          ref={sealRef}
          onPointerDown={(e) => {
            if (!tearing || bursting) return
            e.currentTarget.setPointerCapture(e.pointerId)
            draggingRef.current = true
            dragMovedRef.current = false
            dragStartXRef.current = e.clientX
            dragStartYRef.current = e.clientY
            setIsDragging(true)
            setPullY(0)
          }}
          onPointerMove={(e) => {
            if (!tearing || bursting || !draggingRef.current) return
            if (Math.abs(e.clientX - dragStartXRef.current) > 4) {
              dragMovedRef.current = true
              updateDrag(e.clientX, e.clientY)
            }
          }}
          onPointerUp={(e) => {
            if (!tearing || bursting || !draggingRef.current) return
            draggingRef.current = false
            setIsDragging(false)
            setPullY(0)
            try {
              e.currentTarget.releasePointerCapture(e.pointerId)
            } catch {
              // ignore
            }
            if (!dragMovedRef.current) {
              triggerQuick()
            } else if (p < 0.94) {
              onStartTearDrag(0, 0, 0)
            }
          }}
          onPointerCancel={() => {
            draggingRef.current = false
            setIsDragging(false)
            setPullY(0)
          }}
          className={cn(
            'relative z-30 h-[50px] w-full',
            tearing && !bursting && 'cursor-grab active:cursor-grabbing'
          )}
        >
          {/* 未撕开的右侧封口（紧贴袋身） */}
          {!bursting && p < 0.99 && (
            <div
              style={{
                clipPath: `inset(0 0 0 ${pct}%)`
              }}
              className="absolute inset-0 overflow-hidden rounded-t-[14px] border border-b-0 border-white/25 bg-gradient-to-b from-[#2f3138] via-[#23252b] to-[#1a1c21] shadow-md"
            >
              {/* 热封压纹顶边 */}
              <div className="gacha-foil-crimp h-4 w-full" />
              {/* 铝箔曲面明暗 */}
              <div className="gacha-pouch-shading pointer-events-none absolute inset-0 opacity-75" />

              <div className="relative flex h-[30px] items-center justify-between px-3 text-[10px] font-medium text-white/90">
                <span className="inline-flex items-center gap-1 truncate tracking-wide">
                  {tearing ? (
                    <>
                      <span>按住向右撕开</span>
                      <ChevronRight className="size-3 text-white/80" />
                    </>
                  ) : (
                    <span className="font-mono text-[9px] tracking-[0.16em] text-white/75">
                      BILIBILI COLLECTION PACK
                    </span>
                  )}
                </span>
                {tearing ? (
                  <span className="shrink-0 rounded bg-white/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white ring-1 ring-white/15">
                    {pullCount >= 10 ? '10连厚包' : '1连'}
                  </span>
                ) : isThick ? (
                  <span className="shrink-0 rounded bg-white/16 px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-white/95 ring-1 ring-white/25">
                    10 CARDS
                  </span>
                ) : null}
                {/* 引导扫光 */}
                {tearing && p < 0.05 && (
                  <div className="gacha-guide-shimmer pointer-events-none absolute inset-y-0 left-0 w-20 bg-gradient-to-r from-transparent via-white/30 to-transparent" />
                )}
              </div>
            </div>
          )}

          {/* 已撕开的左侧封口：绕撕裂前沿 (x=p, y=100%) 原地向右翻折（Peel-back），折角紧连未撕封口 */}
          {isActiveTear && p > 0.015 && (
            <div
              style={
                bursting
                  ? {
                      left: '94%',
                      width: '94%'
                    }
                  : {
                      left: `${pct}%`,
                      width: `${pct}%`,
                      transformOrigin: '0% 100%',
                      transform: `translate3d(-1px, 0, 0) rotate(${peelTiltDeg.toFixed(1)}deg) skewX(${peelSkewDeg.toFixed(1)}deg)`
                    }
              }
              className={cn(
                'pointer-events-none absolute top-0 bottom-0 z-40 overflow-hidden rounded-tr-[14px] rounded-tl-[4px] border border-white/45 shadow-[0_12px_24px_rgba(0,0,0,0.48)]',
                !isDragging && !bursting && 'transition-transform duration-220 ease-out',
                bursting && 'gacha-strip-fly'
              )}
            >
              {/* 铝箔内衬银白金属反射面 */}
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'linear-gradient(100deg, #8e94a0 0%, #e5e8ef 18%, #ffffff 36%, #b8becb 58%, #eef1f7 78%, #8f96a3 100%)'
                }}
              />
              {/* 折痕处深色压影，凸显真实弯折曲面 */}
              <div
                className="absolute inset-y-0 left-0 w-5"
                style={{
                  background:
                    'linear-gradient(90deg, rgba(0,0,0,0.42) 0%, rgba(255,255,255,0.35) 38%, transparent 100%)'
                }}
              />
              {/* 背面隐约可见的热封压槽反压痕 */}
              <div className="gacha-foil-crimp h-4 w-full opacity-45 mix-blend-multiply" />
              {/* 翻折后的锯齿边缘 */}
              <svg
                viewBox="0 0 240 12"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-x-0 -bottom-px h-2.5 w-full"
              >
                <polygon points={JAGGED_TOP} fill="rgba(15,23,42,0.22)" />
              </svg>
            </div>
          )}

          {/* 左右侧 V 形撕口缺口：左侧撕口一旦开始撕开即裂开消失，避免悬空在空白处 */}
          {!bursting && p <= 0.02 && (
            <svg
              viewBox="0 0 8 10"
              className="pointer-events-none absolute -bottom-[5px] left-0 z-40 h-2.5 w-2"
            >
              <polygon
                points="0,0 7,5 0,10"
                fill="rgba(10,12,16,0.88)"
                stroke="rgba(255,255,255,0.38)"
                strokeWidth="0.9"
              />
            </svg>
          )}
          {!bursting && p < 0.96 && (
            <svg
              viewBox="0 0 8 10"
              className="pointer-events-none absolute right-0 -bottom-[5px] z-40 h-2.5 w-2"
            >
              <polygon
                points="8,0 1,5 8,10"
                fill="rgba(10,12,16,0.88)"
                stroke="rgba(255,255,255,0.38)"
                strokeWidth="0.9"
              />
            </svg>
          )}

          {/* 从已撕开的袋口向上涌出的柔和光晕（固定尺寸 + 纯径向软渐变，避免拖动时每帧重算大面积 blur 滤镜） */}
          {isActiveTear && p > 0.04 && (
            <div
              className="pointer-events-none absolute bottom-0 left-0 z-20 origin-bottom-left will-change-transform"
              style={{
                width: '100%',
                height: '180px',
                opacity: bursting ? 0.92 : Math.min(0.84, 0.22 + p * 0.64),
                transform: `scale(${p.toFixed(3)}, ${(0.35 + p * 0.65).toFixed(3)})`,
                background: `radial-gradient(ellipse 66% 84% at 50% 100%, rgba(255,255,255,0.88) 0%, rgba(${theme.glowRgb}, 0.48) 32%, rgba(${theme.glowRgb}, 0.12) 62%, transparent 84%)`
              }}
            />
          )}

          {/* 撕裂前沿的炽白裂口光 + 已撕开袋口的柔和内光 */}
          {tearing && !bursting && p > 0.02 && (
            <>
              <div
                className="pointer-events-none absolute bottom-0 left-0 z-30 -translate-y-1/2"
                style={{ width: `${pct}%`, height: '12px' }}
              >
                <div
                  className="size-full rounded-full blur-sm"
                  style={{
                    background: `linear-gradient(90deg, rgba(${theme.glowRgb}, 0.45), rgba(255,255,255,0.92) 86%, #ffffff)`
                  }}
                />
              </div>
              {/* 紧贴撕裂点的炽亮焦点 */}
              <div
                className="pointer-events-none absolute bottom-0 z-40 size-4 -translate-x-1/2 translate-y-1/2 rounded-full blur-[3px]"
                style={{
                  left: `${pct}%`,
                  background: `radial-gradient(circle, #ffffff 0%, rgba(${theme.glowRgb}, 0.9) 55%, transparent 100%)`
                }}
              />
            </>
          )}

          {/* 待撕状态虚线引导 + 左侧撕口呼吸亮点 */}
          {tearing && !bursting && p < 0.04 && (
            <>
              <div className="pointer-events-none absolute inset-x-3 bottom-0 z-40 border-t border-dashed border-white/55" />
              <span
                className="pointer-events-none absolute bottom-0 left-2 z-40 size-2 -translate-y-1/2 animate-pulse rounded-full bg-white shadow-[0_0_8px_#fff]"
              />
            </>
          )}
        </div>

        {/* 卡包主体：实体铝箔袋身（与未撕封口共享外层受拉旋转，保持严丝合缝） */}
        <div
          onClick={() => {
            if (tearing && !bursting) triggerQuick()
          }}
          className={cn(
            'relative z-20 overflow-hidden rounded-b-[15px] border border-t-0 border-white/25 bg-[#15171c] shadow-2xl',
            tearing && !bursting && 'cursor-pointer',
            bursting && 'gacha-pack-drop'
          )}
        >
          {/* 撕开后袋口锯齿金属毛边 + 袋内暗影 */}
          {isActiveTear && p > 0.02 && (
            <>
              <svg
                viewBox="0 0 240 12"
                preserveAspectRatio="none"
                style={{ clipPath: `inset(0 ${(100 - p * 100).toFixed(2)}% 0 0)` }}
                className="pointer-events-none absolute inset-x-0 top-0 z-30 h-2.5 w-full"
              >
                <polygon points={JAGGED_BOTTOM} fill="rgba(226,232,240,0.34)" />
              </svg>
              <div
                className="pointer-events-none absolute inset-x-0 top-0 z-20"
                style={{
                  clipPath: `inset(0 ${(100 - p * 100).toFixed(2)}% 0 0)`,
                  height: `${40 + p * 92}px`,
                  opacity: 0.28 + p * 0.65,
                  background: `linear-gradient(180deg, rgba(255,255,255,0.85) 0%, rgba(${theme.glowRgb}, 0.5) 28%, transparent 100%)`
                }}
              />
            </>
          )}

          {/* 封面主视觉区域 */}
          <div className="relative aspect-[3/4] w-full overflow-hidden">
            {coverUrl ? (
              <BiliImage
                src={biliThumbUrl(coverUrl, 540)}
                fallbackSrc={coverUrl}
                alt={title}
                iconSize="lg"
                loading="eager"
                className="size-full object-cover"
              />
            ) : (
              <div className="flex size-full items-center justify-center bg-neutral-800 text-xs text-white/60">
                无封面
              </div>
            )}

            {/* 实体铝箔袋枕形曲面光影（左右压边收暗 + 中央柱面隆起 + 上下热封收腰） */}
            <div className="gacha-pouch-shading pointer-events-none absolute inset-0 z-10" />
            {/* 十连厚包专属：强椭球鼓肚受光与收腰反差 */}
            <div
              className={cn(
                'gacha-pouch-bulge-thick pointer-events-none absolute inset-0 z-10 transition-opacity duration-300',
                isThick ? 'opacity-100' : 'opacity-0'
              )}
            />
            {/* 铝箔四角被卡片顶角撑出的张力斜向褶皱 */}
            <div
              className={cn(
                'gacha-pouch-creases pointer-events-none absolute inset-0 z-10 transition-opacity duration-300',
                isThick ? 'opacity-95' : 'opacity-35'
              )}
            />
            {/* 随 3D 倾角滑动的金属镜面高光带 */}
            <div className="gacha-pouch-glare pointer-events-none absolute inset-0 z-10" />
            {/* 细微印刷内框 */}
            <div className="pointer-events-none absolute inset-2.5 z-10 rounded-[8px] border border-white/18" />

            {/* 底部印刷风格铭牌 */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/92 via-black/55 to-transparent px-4 pt-12 pb-3.5 text-white">
              <div className="line-clamp-2 text-[13px] leading-snug font-semibold tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
                {title}
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[10px] text-white/75">
                <span className="font-mono">
                  {priceYuan !== null ? `¥${priceYuan} / 抽` : '收藏集模拟卡包'}
                </span>
                <span className="rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[9px] tracking-wide text-white/90 backdrop-blur-xs">
                  {cardCount ? `共 ${cardCount} 款 · 含隐藏` : '含隐藏款'}
                </span>
              </div>
            </div>
          </div>

          {/* 底部热封压纹边 */}
          <div className="gacha-foil-crimp h-3.5 w-full" />
        </div>
        </div>
      </div>
    </div>
  )
})
