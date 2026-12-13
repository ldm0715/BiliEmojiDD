import { memo, useRef, type CSSProperties, type PointerEvent } from 'react'
import { ChevronRight, Sparkles } from 'lucide-react'
import { BiliImage } from '@/components/ui/bili-image'
import { biliThumbUrl } from '@/lib/biliImage'
import { getGachaRarityTheme, type GachaDrawItem } from '@/lib/gacha'
import { cn } from '@/lib/utils'

/**
 * 直接写入 CSS 变量驱动 3D 倾角与全息高光，mousemove 零 React 重渲染
 */
function applyTilt(el: HTMLElement | null, e: PointerEvent, maxDeg = 12): void {
  if (!el) return
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return
  const px = (e.clientX - rect.left) / rect.width
  const py = (e.clientY - rect.top) / rect.height
  const ry = (px - 0.5) * maxDeg * 2
  const rx = (0.5 - py) * maxDeg * 2
  el.dataset.tilting = 'true'
  el.style.setProperty('--rx', `${rx.toFixed(2)}deg`)
  el.style.setProperty('--ry', `${ry.toFixed(2)}deg`)
  el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`)
  el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`)
  el.style.setProperty('--holo-op', '1')
}

function resetTilt(el: HTMLElement | null): void {
  if (!el) return
  el.dataset.tilting = 'false'
  el.style.setProperty('--rx', '0deg')
  el.style.setProperty('--ry', '0deg')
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
          if (flipped) applyTilt(tiltRef.current, e, large ? 13 : 10)
        }}
        onPointerLeave={() => resetTilt(tiltRef.current)}
        className="gacha-tilt-shell group relative aspect-[3/4] w-full cursor-pointer"
      >
        <div
          style={{
            transform: flipped ? 'rotateY(0deg)' : 'rotateY(180deg)',
            boxShadow: flipped && item.card.scarcity >= 30 ? theme.auraShadow : undefined
          }}
          className="gacha-card-inner relative size-full rounded-xl"
        >
          {/* 正面：卡面 + 全息折射层 */}
          <div
            className={cn(
              'gacha-card-face absolute inset-0 flex flex-col overflow-hidden rounded-xl border bg-card',
              theme.borderClass
            )}
          >
            <div className="relative min-h-0 flex-1 overflow-hidden bg-muted/40">
              <BiliImage
                src={biliThumbUrl(item.card.cardImg, large ? 640 : 400)}
                fallbackSrc={item.card.cardImg}
                alt={item.card.cardName}
                iconSize="md"
                loading="eager"
                className="size-full object-cover"
              />
              {theme.isHolo && (
                <div className="gacha-holo-sheen pointer-events-none absolute inset-0 z-10" />
              )}

              <div className="pointer-events-none absolute top-1.5 left-1.5 z-20 flex items-center gap-1">
                {item.card.scarcity >= 20 && (
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-[10px] leading-none shadow-xs',
                      theme.badgeClass
                    )}
                  >
                    {theme.shortLabel}
                  </span>
                )}
              </div>

              {item.isNew && (
                <span className="pointer-events-none absolute top-1.5 right-1.5 z-20 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[9px] leading-none font-bold text-white shadow-xs">
                  NEW
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-between gap-1 border-t border-border/50 bg-card/95 px-2 py-1.5">
              <span
                title={item.card.cardName}
                className="truncate text-[11px] font-medium text-foreground"
              >
                {item.card.cardName}
              </span>
            </div>
          </div>

          {/* 背面：暗纹卡背 + 边缘稀有度柔光 */}
          <div
            style={{
              boxShadow: item.card.scarcity >= 20 ? theme.auraShadow : undefined
            }}
            className={cn(
              'gacha-card-face gacha-card-back absolute inset-0 flex flex-col items-center justify-center overflow-hidden rounded-xl border bg-gradient-to-br from-neutral-900 via-neutral-800 to-neutral-950 p-3 text-white transition-transform duration-150 group-hover:scale-[1.02]',
              theme.borderClass
            )}
          >
            {/* 细密菱形暗纹 */}
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.07]"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(45deg, #fff 0 1px, transparent 1px 10px), repeating-linear-gradient(-45deg, #fff 0 1px, transparent 1px 10px)'
              }}
            />
            <div
              className="pointer-events-none absolute inset-0 opacity-35"
              style={{
                background: `radial-gradient(circle at 50% 38%, rgba(${theme.glowRgb}, 0.7), transparent 68%)`
              }}
            />
            <div className="relative flex size-10 items-center justify-center rounded-full border border-white/15 bg-white/8 backdrop-blur-xs">
              <Sparkles className="size-5" style={{ color: theme.glowSoftHex }} />
            </div>
            <span className="relative mt-2 text-[10px] font-medium tracking-wider text-white/75">
              点击翻开
            </span>
          </div>
        </div>
      </div>
    </div>
  )
})

interface GachaBoosterPackProps {
  coverUrl: string | null
  title: string
  priceYuan: number | null
  tearing: boolean
  bursting: boolean
  tearProgress: number
  pullCount: number
  maxScarcity: number
  onStartTearDrag: (progress: number, clientX: number, clientY: number) => void
  onQuickOpen: (originX: number, originY: number) => void
}

// 锯齿撕口（240 x 12）
const JAGGED_TOP =
  '0,0 240,0 240,5 232,11 224,4 216,11 208,5 200,11 192,4 184,11 176,5 168,11 160,4 152,11 144,5 136,11 128,4 120,11 112,5 104,11 96,4 88,11 80,5 72,11 64,4 56,11 48,5 40,11 32,4 24,11 16,5 8,11 0,5'

const JAGGED_BOTTOM =
  '0,12 240,12 240,5 232,11 224,4 216,11 208,5 200,11 192,4 184,11 176,5 168,11 160,4 152,11 144,5 136,11 128,4 120,11 112,5 104,11 96,4 88,11 80,5 72,11 64,4 56,11 48,5 40,11 32,4 24,11 16,5 8,11 0,5'

/**
 * 实体金属箔纸卡包：
 * - 顶部 V 形撕口 + 热封压纹，按住向右划开时左侧箔条沿锯齿口渐进掀卷、露出内部发光卡牌顶边
 * - 撕裂前沿实时把屏幕坐标传给 Canvas 粒子引擎喷射星火；撕断瞬间触发柔焦体积光爆与卡堆上浮
 */
export const GachaBoosterPack = memo(function GachaBoosterPack({
  coverUrl,
  title,
  priceYuan,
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

  const theme = getGachaRarityTheme(maxScarcity)
  const p = bursting ? 1 : Math.max(0, Math.min(1, tearProgress))
  const isActiveTear = tearing || bursting
  const pct = (p * 100).toFixed(2)

  // 撕裂进行时袋身轻微受拉微偏，增加手撕阻尼质感
  const bodyPullRotate = tearing && !bursting ? (p * 2.4).toFixed(2) : '0'
  const peelAngle = -Math.min(34, p * 38)
  const peelLiftY = -p * 22
  const peelShiftX = -p * 14

  const triggerQuick = (): void => {
    const rect = sealRef.current?.getBoundingClientRect()
    if (rect) {
      onQuickOpen(rect.left + rect.width / 2, rect.bottom)
    } else {
      onQuickOpen(window.innerWidth / 2, window.innerHeight / 2)
    }
  }

  const updateDrag = (clientX: number): void => {
    const el = sealRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    const tipX = rect.left + rect.width * ratio
    const tipY = rect.bottom
    onStartTearDrag(ratio, tipX, tipY)
  }

  return (
    <div className="gacha-perspective relative flex flex-col items-center select-none">
      {/* 柔和的环境背光（仅用多层径向柔光，绝无硬边条纹） */}
      {isActiveTear && (
        <div
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-opacity duration-200"
          style={{
            width: `${340 + p * 260}px`,
            height: `${340 + p * 260}px`,
            opacity: bursting ? 0.95 : 0.16 + p * 0.65,
            background: `radial-gradient(circle, rgba(${theme.glowRgb}, 0.42) 0%, rgba(${theme.glowRgb}, 0.16) 38%, transparent 72%)`,
            filter: 'blur(26px)'
          }}
        />
      )}

      <div
        ref={packTiltRef}
        onPointerMove={(e) => {
          if (!isActiveTear) applyTilt(packTiltRef.current, e, 10)
        }}
        onPointerLeave={() => resetTilt(packTiltRef.current)}
        className="gacha-tilt-shell relative z-10 w-[clamp(240px,38vh,400px)]"
      >
        {/* 撕开后从袋口露出的内部卡牌栈（视觉上明确“里面装着卡”） */}
        {isActiveTear && p > 0.08 && (
          <div
            style={
              bursting
                ? undefined
                : {
                    clipPath: `inset(0 ${(100 - p * 100).toFixed(2)}% 0 0)`,
                    transform: `translate3d(0, ${(14 - p * 22).toFixed(1)}px, 0)`
                  }
            }
            className={cn(
              'pointer-events-none absolute inset-x-3 top-6 z-10 h-28 overflow-hidden rounded-t-xl border border-white/35 bg-gradient-to-b from-neutral-800 via-neutral-900 to-neutral-950 shadow-lg',
              bursting && 'gacha-inner-cards-rise'
            )}
          >
            <div
              className="absolute inset-0 opacity-75"
              style={{
                background: `radial-gradient(ellipse at 50% 0%, #ffffff 0%, rgba(${theme.glowRgb}, 0.85) 35%, transparent 78%)`
              }}
            />
            <div className="relative flex h-full flex-col items-center justify-start pt-4 text-white/80">
              <Sparkles className="size-5" style={{ color: theme.glowSoftHex }} />
            </div>
          </div>
        )}

        {/* 顶部箔纸封口：左侧已撕段向上翻折，右侧未撕段紧贴袋身 */}
        <div
          ref={sealRef}
          onPointerDown={(e) => {
            if (!tearing || bursting) return
            e.currentTarget.setPointerCapture(e.pointerId)
            draggingRef.current = true
            dragMovedRef.current = false
            dragStartXRef.current = e.clientX
          }}
          onPointerMove={(e) => {
            if (!tearing || bursting || !draggingRef.current) return
            if (Math.abs(e.clientX - dragStartXRef.current) > 5) {
              dragMovedRef.current = true
              updateDrag(e.clientX)
            }
          }}
          onPointerUp={(e) => {
            if (!tearing || bursting || !draggingRef.current) return
            draggingRef.current = false
            try {
              e.currentTarget.releasePointerCapture(e.pointerId)
            } catch {
              // ignore
            }
            if (!dragMovedRef.current) {
              triggerQuick()
            } else if (p < 0.78) {
              onStartTearDrag(0, 0, 0)
            }
          }}
          className={cn(
            'relative z-30 h-[46px] w-full',
            tearing && !bursting && 'cursor-grab active:cursor-grabbing'
          )}
        >
          {/* 未撕开的右侧封口 */}
          {!bursting && p < 0.99 && (
            <div
              style={{ clipPath: `inset(0 0 0 ${pct}%)` }}
              className="absolute inset-0 overflow-hidden rounded-t-2xl border border-b-0 border-white/25 bg-gradient-to-r from-neutral-800 via-neutral-700 to-neutral-800 shadow-md"
            >
              <div className="gacha-foil-crimp h-3.5 w-full opacity-90" />
              <div className="relative flex items-center justify-between px-3 py-1.5 text-[10px] font-medium text-white/90">
                <span className="inline-flex items-center gap-0.5 truncate">
                  {tearing ? (
                    <>
                      <span>按住向右撕开</span>
                      <ChevronRight className="size-3 text-white/80" />
                    </>
                  ) : (
                    'BILIBILI 收藏集卡包'
                  )}
                </span>
                {tearing && (
                  <span className="shrink-0 rounded bg-white/15 px-1.5 py-0.5 font-mono text-[9px] text-white">
                    {pullCount}连
                  </span>
                )}
                {/* 引导扫光 */}
                {tearing && p < 0.05 && (
                  <div className="gacha-guide-shimmer pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                )}
              </div>
              <svg
                viewBox="0 0 240 12"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-x-0 -bottom-px h-2.5 w-full"
              >
                <polygon points={JAGGED_TOP} fill="rgba(255,255,255,0.12)" />
              </svg>
            </div>
          )}

          {/* 已撕开的左侧封口：带银箔反光向上翻卷，撕断瞬间向左上弹飞 */}
          {isActiveTear && p > 0.01 && (
            <div
              style={
                bursting
                  ? undefined
                  : {
                      clipPath: `inset(0 ${(100 - p * 100).toFixed(2)}% 0 0)`,
                      transformOrigin: `${pct}% 100%`,
                      transform: `translate3d(${peelShiftX.toFixed(1)}px, ${peelLiftY.toFixed(1)}px, 0) rotate(${peelAngle.toFixed(1)}deg)`
                    }
              }
              className={cn(
                'pointer-events-none absolute inset-0 overflow-hidden rounded-t-2xl border border-white/30 bg-gradient-to-r from-neutral-700 via-neutral-600 to-neutral-800 shadow-xl',
                bursting && 'gacha-strip-fly'
              )}
            >
              <div className="gacha-foil-crimp h-3.5 w-full opacity-90" />
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'linear-gradient(125deg, rgba(255,255,255,0.34) 0%, transparent 48%, rgba(0,0,0,0.28) 100%)'
                }}
              />
              <svg
                viewBox="0 0 240 12"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-x-0 -bottom-px h-2.5 w-full"
              >
                <polygon points={JAGGED_TOP} fill="rgba(255,255,255,0.28)" />
              </svg>
            </div>
          )}

          {/* 左右侧 V 形实体撕口缺口 */}
          {!bursting && (
            <>
              <span className="pointer-events-none absolute -bottom-1 -left-1 z-40 size-2 rotate-45 bg-background" />
              <span className="pointer-events-none absolute -right-1 -bottom-1 z-40 size-2 rotate-45 bg-background" />
            </>
          )}

          {/* 撕裂进行中的柔焦裂口光（仅在 tearing 阶段紧贴裂口，bursting 时交给 Canvas 全屏光爆，避免悬浮白条） */}
          {tearing && !bursting && p > 0.02 && (
            <div
              className="pointer-events-none absolute bottom-0 left-0 z-40 -translate-y-1/2"
              style={{ width: `${pct}%`, height: '14px' }}
            >
              <div
                className="size-full rounded-full blur-sm"
                style={{
                  background: `linear-gradient(90deg, rgba(${theme.glowRgb}, 0.5), rgba(255,255,255,0.95) 88%, #ffffff)`
                }}
              />
            </div>
          )}

          {/* 虚线引导 */}
          {tearing && !bursting && p < 0.04 && (
            <div className="pointer-events-none absolute inset-x-2.5 bottom-0 z-40 border-t border-dashed border-white/50" />
          )}
        </div>

        {/* 卡包主体 */}
        <div
          onClick={() => {
            if (tearing && !bursting) triggerQuick()
          }}
          style={
            !bursting
              ? {
                  transform: `rotate(${bodyPullRotate}deg)`,
                  transformOrigin: '50% 80%'
                }
              : undefined
          }
          className={cn(
            'relative z-20 overflow-hidden rounded-b-2xl border border-t-0 border-white/20 bg-neutral-900 shadow-2xl transition-transform duration-75',
            tearing && !bursting && 'cursor-pointer',
            bursting && 'gacha-pack-drop'
          )}
        >
          {isActiveTear && p > 0.02 && (
            <svg
              viewBox="0 0 240 12"
              preserveAspectRatio="none"
              style={{ clipPath: `inset(0 ${(100 - p * 100).toFixed(2)}% 0 0)` }}
              className="pointer-events-none absolute inset-x-0 top-0 z-30 h-2.5 w-full"
            >
              <polygon points={JAGGED_BOTTOM} fill="rgba(255,255,255,0.22)" />
            </svg>
          )}

          {/* 包口内部向下漫射的柔光 */}
          {isActiveTear && p > 0.03 && (
            <div
              className="pointer-events-none absolute inset-x-0 top-0 z-20"
              style={{
                height: `${44 + p * 96}px`,
                opacity: 0.3 + p * 0.65,
                background: `linear-gradient(180deg, rgba(255,255,255,0.82) 0%, rgba(${theme.glowRgb}, 0.5) 30%, transparent 100%)`
              }}
            />
          )}

          <div className="relative aspect-[3/4] w-full overflow-hidden">
            {coverUrl ? (
              <BiliImage
                src={biliThumbUrl(coverUrl, 500)}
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

            <div className="gacha-holo-sheen pointer-events-none absolute inset-0" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent p-3.5 pt-10 text-white">
              <div className="line-clamp-2 text-xs leading-snug font-semibold">{title}</div>
              <div className="mt-1 flex items-center justify-between text-[10px] text-white/75">
                <span>{priceYuan !== null ? `¥${priceYuan} / 抽` : '收藏集模拟卡包'}</span>
                <span>含隐藏款</span>
              </div>
            </div>
          </div>

          <div className="gacha-foil-crimp h-3 w-full bg-neutral-800 opacity-90" />
        </div>
      </div>
    </div>
  )
})
