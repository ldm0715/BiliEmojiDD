import type { ThemeTransitionOrigin } from '@/hooks/useTheme'

const SVG_NS = 'http://www.w3.org/2000/svg'
const CLIP_SVG_ID = 'bili-liquid-theme-defs'
const CLIP_PATH_ID = 'bili-liquid-theme-clip'
const SHEEN_SVG_ID = 'bili-liquid-theme-sheen'
const SHIELD_ID = 'bili-liquid-theme-shield'
const LAYER_ATTR = 'data-liquid-theme-layer'

const BLOCKED_EVENTS = [
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'click',
  'dblclick',
  'contextmenu',
  'wheel',
  'touchstart',
  'touchmove',
  'keydown',
  'keyup',
  'keypress'
] as const

interface Droplet {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  life: number
  maxLife: number
  kind: 'splash' | 'stream'
}

interface ActiveLiquidSession {
  cancel: (commit: boolean) => void
}

let activeSession: ActiveLiquidSession | null = null

/**
 * 判断当前运行环境是否支持基于 SVG clipPath 的液体主题揭示。
 */
export function supportsLiquidThemeClip(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  if (typeof window.CSS?.supports !== 'function') return false
  return (
    window.CSS.supports('clip-path', 'url(#test)') ||
    window.CSS.supports('-webkit-clip-path', 'url(#test)')
  )
}

/**
 * 在禁用全局 CSS transition 的保护窗口内执行主题类名切换并强制同步样式，
 * 避免带 transition-colors 的按钮/卡片在揭示层撤除瞬间从旧主题色闪回再渐变。
 */
function runWithoutTransitions(fn: () => void): void {
  const root = document.documentElement
  root.classList.add('theme-no-transition')
  fn()
  void root.offsetHeight
  requestAnimationFrame(() => {
    root.classList.remove('theme-no-transition')
  })
}
/**
 * 判断当前是否正处于液体主题切换动画期间。
 */
export function isLiquidThemeTransitionActive(): boolean {
  return activeSession !== null
}

/**
 * 中止当前正在运行的液体切换会话；commit=true 时立刻落盘最终主题。
 */
export function cancelLiquidThemeTransition(commit = true): void {
  activeSession?.cancel(commit)
}

/**
 * 创建全屏透明交互护盾，防止主题过渡期间鼠标点击、悬停或拖拽穿透到底层真实 DOM。
 */
function createInteractionShield(): HTMLDivElement {
  const shield = document.createElement('div')
  shield.id = SHIELD_ID
  shield.setAttribute(LAYER_ATTR, 'true')
  shield.setAttribute('aria-hidden', 'true')
  shield.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:10000',
    'pointer-events:auto',
    'background:transparent',
    'user-select:none',
    '-webkit-user-select:none',
    'cursor:default'
  ].join(';')
  document.body.appendChild(shield)
  return shield
}

/**
 * 克隆当前界面作为新主题揭示层，并同步滚动位置、表单值、无障碍隔离与重复 ID 清理。
 * 说明：克隆的静态 DOM 快照会完整重绘新主题的 CSS 变量（背景、卡片、文字、边框、SVG），
 * 但正在播放的 <video> / <canvas> / WebGL / Shadow DOM 不会在克隆层中重新解码或运行脚本，
 * <video> 会在过渡期保持暂停首帧或背景占位，切换结束后立即切回真实 DOM。
 */
function buildRevealLayer(sourceRoot: HTMLElement, targetDark: boolean): HTMLDivElement {
  const host = document.createElement('div')
  host.setAttribute(LAYER_ATTR, 'true')
  host.setAttribute('aria-hidden', 'true')
  host.setAttribute('inert', '')
  host.className = targetDark ? 'dark theme-no-transition' : 'theme-no-transition'
  host.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:9998',
    'pointer-events:none',
    'overflow:hidden',
    'contain:strict',
    'opacity:0',
    `clip-path:url(#${CLIP_PATH_ID})`,
    `-webkit-clip-path:url(#${CLIP_PATH_ID})`,
    'will-change:clip-path'
  ].join(';')

  const clone = sourceRoot.cloneNode(true) as HTMLElement
  clone.removeAttribute('id')
  clone.classList.remove('dark')
  clone.style.height = '100%'
  clone.style.width = '100%'

  // 清除克隆树内的重复 id 与焦点能力，避免破坏 label/aria 引用或被 Tab 聚焦
  clone.querySelectorAll<HTMLElement>('[id]').forEach((el) => el.removeAttribute('id'))
  clone
    .querySelectorAll<HTMLElement>('a,button,input,textarea,select,[tabindex]')
    .forEach((el) => el.setAttribute('tabindex', '-1'))
  // 克隆层图片强制 eager 命中 Blink 内存缓存，避免切层首帧闪白
  clone.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
    img.loading = 'eager'
  })
  // 防止克隆层里的视频自动出声播放
  clone.querySelectorAll<HTMLVideoElement>('video').forEach((v) => {
    v.muted = true
    v.autoplay = false
    try {
      v.pause()
    } catch {
      // ignore
    }
  })

  host.appendChild(clone)
  document.body.appendChild(host)

  // 同步原树与克隆树的滚动位置与表单输入值，保证两层像素级严格对齐
  const srcAll = sourceRoot.querySelectorAll<HTMLElement>('*')
  const dstAll = clone.querySelectorAll<HTMLElement>('*')
  const count = Math.min(srcAll.length, dstAll.length)
  for (let i = 0; i < count; i += 1) {
    const src = srcAll[i]
    const dst = dstAll[i]
    if (src.scrollTop !== 0) dst.scrollTop = src.scrollTop
    if (src.scrollLeft !== 0) dst.scrollLeft = src.scrollLeft
    if (src instanceof HTMLInputElement && dst instanceof HTMLInputElement) {
      dst.value = src.value
      dst.checked = src.checked
    } else if (src instanceof HTMLTextAreaElement && dst instanceof HTMLTextAreaElement) {
      dst.value = src.value
    } else if (src instanceof HTMLSelectElement && dst instanceof HTMLSelectElement) {
      dst.value = src.value
    }
  }

  return host
}

function createClipDefsSvg(): {
  svg: SVGSVGElement
  wavePath: SVGPathElement
  streamPath: SVGPathElement
  dropsPath: SVGPathElement
} {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.id = CLIP_SVG_ID
  svg.setAttribute(LAYER_ATTR, 'true')
  svg.setAttribute('aria-hidden', 'true')
  svg.style.cssText =
    'position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;z-index:-1;'

  const defs = document.createElementNS(SVG_NS, 'defs')
  const clipPath = document.createElementNS(SVG_NS, 'clipPath')
  clipPath.id = CLIP_PATH_ID
  clipPath.setAttribute('clipPathUnits', 'userSpaceOnUse')

  const wavePath = document.createElementNS(SVG_NS, 'path')
  const streamPath = document.createElementNS(SVG_NS, 'path')
  const dropsPath = document.createElementNS(SVG_NS, 'path')
  wavePath.setAttribute('d', 'M0,0 Z')
  streamPath.setAttribute('d', 'M0,0 Z')
  dropsPath.setAttribute('d', 'M0,0 Z')

  clipPath.append(wavePath, streamPath, dropsPath)
  defs.appendChild(clipPath)
  svg.appendChild(defs)
  document.body.appendChild(svg)

  return { svg, wavePath, streamPath, dropsPath }
}

/**
 * 极轻表面高光层：只画一条 1.5px 的液面折射细线和液柱边缘微光，不遮挡真实新主题内容。
 */
function createSheenOverlaySvg(
  width: number,
  height: number,
  targetDark: boolean
): {
  svg: SVGSVGElement
  crestPath: SVGPathElement
  streamRimPath: SVGPathElement
  dropRimPath: SVGPathElement
} {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.id = SHEEN_SVG_ID
  svg.setAttribute(LAYER_ATTR, 'true')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
  svg.style.cssText =
    'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9999;overflow:visible;'

  const rimColor = targetDark
    ? 'oklch(0.76 0.12 230 / 0.42)'
    : 'oklch(0.71 0.155 5 / 0.34)'
  const streamRimColor = targetDark
    ? 'oklch(0.76 0.12 230 / 0.35)'
    : 'oklch(0.71 0.155 5 / 0.3)'

  const crestPath = document.createElementNS(SVG_NS, 'path')
  crestPath.setAttribute('fill', 'none')
  crestPath.setAttribute('stroke', rimColor)
  crestPath.setAttribute('stroke-width', '2')
  crestPath.setAttribute('stroke-linecap', 'round')

  const streamRimPath = document.createElementNS(SVG_NS, 'path')
  streamRimPath.setAttribute('fill', 'none')
  streamRimPath.setAttribute('stroke', streamRimColor)
  streamRimPath.setAttribute('stroke-width', '1.25')

  const dropRimPath = document.createElementNS(SVG_NS, 'path')
  dropRimPath.setAttribute('fill', 'none')
  dropRimPath.setAttribute('stroke', rimColor)
  dropRimPath.setAttribute('stroke-width', '1.25')

  svg.append(streamRimPath, crestPath, dropRimPath)
  document.body.appendChild(svg)

  return { svg, crestPath, streamRimPath, dropRimPath }
}

/**
 * 基于物理浅水波（1D 弹簧阻尼波列）+ 重力自由落体液柱 + 弹道飞溅液滴的液体主题切换引擎。
 *
 * 物理过程：
 * 1. 液柱从按钮正下方以重力加速度 g 向下延伸，随下落速度变细（体积守恒颈缩）并带轻微自然摆动；
 * 2. 液柱撞击底部/当前液面时，在入水点持续施加向下冲量，激起向两侧传播的真实浅水波纹与多颗弹道水滴飞溅；
 * 3. 随着注水推进，平均水位按 S 型自然匀速上升（总时长 ~1450ms，有从容蓄满感），入水点附近保持凹陷与震荡；
 * 4. 接近顶边时水柱自然收细断流并产生 2-3 颗尾滴，液面越过屏幕顶边后平稳提交真实主题并销毁所有临时节点。
 */
export function runLiquidThemeTransition(options: {
  targetDark: boolean
  origin: ThemeTransitionOrigin
  onCommit: () => void
}): void {
  const { targetDark, origin, onCommit } = options

  // 若已有进行中的动画，先提交并清理干净再启动新过渡
  if (activeSession) {
    activeSession.cancel(true)
  }

  const rootEl = document.getElementById('root')
  if (!rootEl || !supportsLiquidThemeClip()) {
    onCommit()
    return
  }

  const vw = Math.max(320, window.innerWidth)
  const vh = Math.max(240, window.innerHeight)
  const spoutX = Math.max(24, Math.min(vw - 24, origin.x))
  const spoutY = Math.max(4, Math.min(vh - 60, origin.y))

  // 1D 浅水波弹簧阻尼网格（点数适中，既平滑又能在单帧内 <0.3ms 完成积分）
  const COLS = 56
  const dx = vw / COLS
  const h = new Float32Array(COLS + 1) // 各点相对平均水位的竖向偏移（向下为正）
  const v = new Float32Array(COLS + 1) // 各点竖向速度
  const nextA = new Float32Array(COLS + 1)

  const TENSION = 155 // 恢复弹力（决定波速与频率）
  const DAMPING = 2.6 // 液体粘滞阻尼
  const SPREAD = 210 // 相邻节点耦合扩散强度
  const GRAVITY = 2600 // 重力加速度 (px/s^2)

  // 时间轴参数（单位：秒）
  const FALL_DIST = Math.max(80, vh - spoutY)
  const FALL_DURATION = Math.min(0.32, Math.max(0.19, Math.sqrt((2 * FALL_DIST) / (GRAVITY * 1.4))))
  const FILL_DURATION = 1.18 // 蓄水上升阶段时长（从容有注满感）
  const SETTLE_DURATION = 0.16 // 顶部收尾
  const TOTAL_DURATION = FALL_DURATION + FILL_DURATION + SETTLE_DURATION

  const droplets: Droplet[] = []
  let splashAccum = 0
  let streamDropAccum = 0
  let impacted = false
  let tailDropsSpawned = false

  // 深色切浅色时，<html> 上的 .dark 会被揭示层继承导致新层仍呈深色；
  // 在禁用 transition 的保护下临时把 .dark 下移到底层 #root，避免起始瞬间出现样式过渡闪烁。
  let movedDarkToRoot = false
  if (!targetDark && document.documentElement.classList.contains('dark')) {
    runWithoutTransitions(() => {
      rootEl.classList.add('dark')
      document.documentElement.classList.remove('dark')
    })
    movedDarkToRoot = true
  }

  // 创建 SVG clipPath、新主题揭示层、极轻高光描边层以及全屏交互锁护盾
  const { svg: defsSvg, wavePath, streamPath, dropsPath } = createClipDefsSvg()
  const revealHost = buildRevealLayer(rootEl, targetDark)
  const {
    svg: sheenSvg,
    crestPath,
    streamRimPath,
    dropRimPath
  } = createSheenOverlaySvg(vw, vh, targetDark)
  const interactionShield = createInteractionShield()

  // 过渡期间锁定底层交互：阻断键盘/滚轮/指针事件并令 #root 临时 inert
  const hadInert = rootEl.hasAttribute('inert')
  rootEl.setAttribute('inert', '')
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur()
  }

  const blockInteraction = (event: Event): void => {
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  for (const eventName of BLOCKED_EVENTS) {
    window.addEventListener(eventName, blockInteraction, { capture: true, passive: false })
  }

  let rafId = 0
  let safetyTimer: ReturnType<typeof setTimeout> | null = null
  let finished = false
  let revealed = false
  let startTime = 0
  let lastTime = 0

  const cleanupDom = (): void => {
    if (rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
    if (safetyTimer !== null) {
      clearTimeout(safetyTimer)
      safetyTimer = null
    }
    for (const eventName of BLOCKED_EVENTS) {
      window.removeEventListener(eventName, blockInteraction, { capture: true })
    }
    if (!hadInert) {
      rootEl.removeAttribute('inert')
    }
    window.removeEventListener('resize', handleInterrupt)
    document.removeEventListener('visibilitychange', handleVisibility)
    interactionShield.remove()
    revealHost.remove()
    defsSvg.remove()
    sheenSvg.remove()
  }

  const finish = (commit: boolean): void => {
    if (finished) return
    finished = true
    if (activeSession?.cancel === cancel) {
      activeSession = null
    }
    if (commit) {
      // 禁用 transition 后同步提交底层真实主题并强制样式到位，再撤除揭示层，彻底消灭组件闪回旧色
      runWithoutTransitions(() => {
        if (movedDarkToRoot) {
          rootEl.classList.remove('dark')
          movedDarkToRoot = false
        }
        onCommit()
      })
      cleanupDom()
    } else {
      runWithoutTransitions(() => {
        if (movedDarkToRoot) {
          rootEl.classList.remove('dark')
          document.documentElement.classList.add('dark')
          movedDarkToRoot = false
        }
      })
      cleanupDom()
    }
  }

  const cancel = (commit: boolean): void => {
    finish(commit)
  }

  const handleInterrupt = (): void => {
    // 窗口尺寸变化时直接完成主题切换，避免两层尺寸错位
    finish(true)
  }

  const handleVisibility = (): void => {
    if (document.hidden) {
      finish(true)
    }
  }

  window.addEventListener('resize', handleInterrupt)
  document.addEventListener('visibilitychange', handleVisibility)

  // 兜底定时器：确保即使 rAF 被极端情况挂起也不会永久锁死交互
  safetyTimer = setTimeout(() => {
    finish(true)
  }, Math.ceil(TOTAL_DURATION * 1000) + 600)

  activeSession = { cancel }

  const spawnSplashBurst = (cx: number, cy: number, count: number, power: number): void => {
    for (let i = 0; i < count; i += 1) {
      const side = i % 2 === 0 ? 1 : -1
      const spread = 0.25 + Math.random() * 0.85
      const vx = side * (95 + Math.random() * 240) * power * spread
      const vy = -(260 + Math.random() * 340) * power
      droplets.push({
        x: cx + (Math.random() - 0.5) * 14,
        y: cy - 2 - Math.random() * 6,
        vx,
        vy,
        r: 2.2 + Math.random() * 4.4,
        life: 0,
        maxLife: 0.42 + Math.random() * 0.34,
        kind: 'splash'
      })
    }
  }

  const spawnStreamBead = (cx: number, cy: number, vy: number, r: number): void => {
    droplets.push({
      x: cx + (Math.random() - 0.5) * 6,
      y: cy,
      vx: (Math.random() - 0.5) * 26,
      vy,
      r,
      life: 0,
      maxLife: 0.75,
      kind: 'stream'
    })
  }

  const stepWave = (dt: number, impactX: number, pouring: boolean, impactStrength: number): void => {
    const subSteps = 3
    const subDt = dt / subSteps
    const impactIdx = Math.max(0, Math.min(COLS, Math.round(impactX / dx)))

    for (let s = 0; s < subSteps; s += 1) {
      // 在液柱落点注入持续的向下冲击与两侧涌浪
      if (pouring && impactStrength > 0) {
        const push = impactStrength * subDt
        v[impactIdx] += push
        if (impactIdx > 0) v[impactIdx - 1] += push * 0.55
        if (impactIdx < COLS) v[impactIdx + 1] += push * 0.55
        if (impactIdx > 1) v[impactIdx - 2] -= push * 0.32
        if (impactIdx < COLS - 1) v[impactIdx + 2] -= push * 0.32
      }

      for (let i = 0; i <= COLS; i += 1) {
        const left = i > 0 ? h[i - 1] : h[i]
        const right = i < COLS ? h[i + 1] : h[i]
        const laplacian = left + right - 2 * h[i]
        nextA[i] = -TENSION * h[i] - DAMPING * v[i] + SPREAD * laplacian
      }

      for (let i = 0; i <= COLS; i += 1) {
        v[i] += nextA[i] * subDt
        h[i] += v[i] * subDt
        // 钳制极端振幅，保持画面优雅自然
        if (h[i] > 56) {
          h[i] = 56
          v[i] *= 0.4
        } else if (h[i] < -56) {
          h[i] = -56
          v[i] *= 0.4
        }
      }
    }
  }

  const buildWavePaths = (baseY: number, elapsed: number): { fillD: string; crestD: string } => {
    const ptsX = new Float32Array(COLS + 1)
    const ptsY = new Float32Array(COLS + 1)

    // 叠加轻微低频整杯晃动（Sloshing），让杯内液体有整体摇曳感
    const sloshAmp = Math.max(0, Math.min(1, (vh - baseY) / 140)) * 9
    const sloshTilt = Math.sin(elapsed * 5.2) * sloshAmp

    for (let i = 0; i <= COLS; i += 1) {
      const x = i * dx
      const norm = i / COLS - 0.5
      const gentleRipple =
        Math.sin(i * 0.42 - elapsed * 6.8) * 2.2 + Math.cos(i * 0.25 + elapsed * 4.4) * 1.6
      ptsX[i] = x
      ptsY[i] = baseY + h[i] + norm * sloshTilt + gentleRipple
    }

    let crestD = `M${ptsX[0].toFixed(1)},${ptsY[0].toFixed(1)}`
    for (let i = 0; i < COLS; i += 1) {
      const midX = (ptsX[i] + ptsX[i + 1]) * 0.5
      const midY = (ptsY[i] + ptsY[i + 1]) * 0.5
      crestD += ` Q${ptsX[i].toFixed(1)},${ptsY[i].toFixed(1)} ${midX.toFixed(1)},${midY.toFixed(1)}`
    }
    crestD += ` L${ptsX[COLS].toFixed(1)},${ptsY[COLS].toFixed(1)}`

    const fillD = `${crestD} L${vw},${vh + 40} L0,${vh + 40} Z`
    return { fillD, crestD }
  }

  const buildStreamPath = (
    topY: number,
    bottomY: number,
    elapsed: number,
    flowScale: number
  ): string => {
    const len = bottomY - topY
    if (len < 6 || flowScale <= 0.04) return ''

    const SEGMENTS = 18
    const leftPts: Array<[number, number]> = []
    const rightPts: Array<[number, number]> = []

    for (let i = 0; i <= SEGMENTS; i += 1) {
      const t = i / SEGMENTS
      const y = topY + len * t
      // 重力加速导致液柱越往下越细（连续性方程 v*A = const），末端入水前微微收口
      const neck = 1 / Math.sqrt(1 + t * 2.8)
      const wobble =
        Math.sin(t * 7.2 - elapsed * 13.5) * (1.2 + t * 4.2) +
        Math.cos(t * 11 - elapsed * 9.2) * (t * 1.6)
      // 液柱表面毛细脉动（Rayleigh-Plateau 不稳定性雏形）
      const pulse = 1 + Math.sin(t * 16 - elapsed * 22) * 0.14
      const halfW = Math.max(1.2, (8.2 * neck * pulse + (1 - t) * 2.6) * flowScale)
      const cx = spoutX + wobble * flowScale
      leftPts.push([cx - halfW, y])
      rightPts.push([cx + halfW, y])
    }

    let d = `M${leftPts[0][0].toFixed(1)},${leftPts[0][1].toFixed(1)}`
    for (let i = 1; i <= SEGMENTS; i += 1) {
      d += ` L${leftPts[i][0].toFixed(1)},${leftPts[i][1].toFixed(1)}`
    }
    // 液柱尖端半圆弧
    const tipL = leftPts[SEGMENTS]
    const tipR = rightPts[SEGMENTS]
    const tipMidX = (tipL[0] + tipR[0]) * 0.5
    const tipRVal = Math.max(1.5, (tipR[0] - tipL[0]) * 0.5)
    d += ` Q${tipMidX.toFixed(1)},${(tipL[1] + tipRVal * 1.4).toFixed(1)} ${tipR[0].toFixed(1)},${tipR[1].toFixed(1)}`

    for (let i = SEGMENTS - 1; i >= 0; i -= 1) {
      d += ` L${rightPts[i][0].toFixed(1)},${rightPts[i][1].toFixed(1)}`
    }
    d += ' Z'
    return d
  }

  const buildDropletsPath = (): string => {
    if (droplets.length === 0) return ''
    let d = ''
    for (const drop of droplets) {
      const progress = drop.life / drop.maxLife
      const fadeScale = progress > 0.7 ? Math.max(0, 1 - (progress - 0.7) / 0.3) : 1
      const r = drop.r * fadeScale
      if (r < 0.8) continue
      // 按速度方向轻微拉长形成水滴感
      const speed = Math.hypot(drop.vx, drop.vy)
      const stretch = Math.min(1.85, 1 + speed / 1200)
      const rx = r / Math.sqrt(stretch)
      const ry = r * stretch
      const x = drop.x
      const y = drop.y
      d += `M${(x - rx).toFixed(1)},${y.toFixed(1)} a${rx.toFixed(1)},${ry.toFixed(1)} 0 1,0 ${(rx * 2).toFixed(1)},0 a${rx.toFixed(1)},${ry.toFixed(1)} 0 1,0 ${(-rx * 2).toFixed(1)},0 `
    }
    return d
  }

  const tick = (now: number): void => {
    if (finished) return
    if (startTime === 0) {
      startTime = now
      lastTime = now
    }

    const dt = Math.min(0.032, Math.max(0.001, (now - lastTime) / 1000))
    lastTime = now
    const elapsed = (now - startTime) / 1000

    // 1. 计算液柱下落前锋与平均液面高度
    const fallRatio = Math.min(1, elapsed / FALL_DURATION)
    // 重力自由落体曲线（s = 0.5 * g * t^2 归一化）
    const fallEase = fallRatio * fallRatio
    const streamTipY = spoutY + FALL_DIST * fallEase

    const fillElapsed = Math.max(0, elapsed - FALL_DURATION)
    const fillRatio = Math.min(1, fillElapsed / FILL_DURATION)
    // 平滑 S 型注水曲线：起步略慢（底部积水），中段稳定上涨，顶部柔和漫过
    const fillEase =
      fillRatio < 0.5
        ? 2 * fillRatio * fillRatio
        : 1 - Math.pow(-2 * fillRatio + 2, 2) / 2
    // 目标从 vh + 14 上涨到 -68（确保波谷也完全越过顶边）
    const baseLevelY = impacted ? vh + 6 - (vh + 76) * fillEase : vh + 24

    // 2. 液柱撞击底部瞬间：强冲量 + 大水花飞溅
    if (!impacted && elapsed >= FALL_DURATION) {
      impacted = true
      const impactIdx = Math.max(0, Math.min(COLS, Math.round(spoutX / dx)))
      v[impactIdx] += 1350
      if (impactIdx > 0) v[impactIdx - 1] += 760
      if (impactIdx < COLS) v[impactIdx + 1] += 760
      if (impactIdx > 2) v[impactIdx - 2] -= 540
      if (impactIdx < COLS - 2) v[impactIdx + 2] -= 540
      spawnSplashBurst(spoutX, vh - 4, 14, 1.05)
    }

    // 3. 液柱断流收尾（水位升至按钮附近时停止倾倒并落出尾滴）
    const streamBottomY = impacted ? Math.min(vh, Math.max(spoutY, baseLevelY + 12)) : streamTipY
    const stopPourProgress = Math.max(0, Math.min(1, (fillRatio - 0.82) / 0.14))
    const flowScale = impacted ? Math.max(0, 1 - stopPourProgress) : Math.min(1, elapsed / 0.06)
    const pouring = impacted && flowScale > 0.08 && streamBottomY > spoutY + 8

    if (!tailDropsSpawned && fillRatio >= 0.86) {
      tailDropsSpawned = true
      spawnStreamBead(spoutX, spoutY + 10, 120, 4.2)
      spawnStreamBead(spoutX + 2, spoutY + 26, 220, 3.2)
    }

    // 4. 液柱下落与持续注入期间定期生成分离液滴与入水飞溅
    if (!impacted && elapsed > 0.04) {
      streamDropAccum += dt
      if (streamDropAccum >= 0.055) {
        streamDropAccum = 0
        spawnStreamBead(spoutX, streamTipY - 12, 340 + fallRatio * 420, 2.6 + Math.random() * 2.2)
      }
    } else if (pouring) {
      splashAccum += dt
      if (splashAccum >= 0.052) {
        splashAccum = 0
        const surfaceY = baseLevelY + h[Math.max(0, Math.min(COLS, Math.round(spoutX / dx)))]
        spawnSplashBurst(spoutX, surfaceY, 2 + (Math.random() > 0.5 ? 1 : 0), 0.72 * flowScale)
      }
    }

    // 5. 推进物理浅水波模拟
    if (impacted) {
      const impactStrength = pouring
        ? (680 + Math.sin(elapsed * 19) * 260) * flowScale
        : 0
      stepWave(dt, spoutX, pouring, impactStrength)
    }

    // 6. 推进液滴弹道物理（重力下落 + 落回液面激起小涟漪）
    for (let i = droplets.length - 1; i >= 0; i -= 1) {
      const drop = droplets[i]
      drop.life += dt
      drop.vy += GRAVITY * 0.78 * dt
      drop.x += drop.vx * dt
      drop.y += drop.vy * dt

      const col = Math.max(0, Math.min(COLS, Math.round(drop.x / dx)))
      const localSurface = baseLevelY + h[col]

      if (drop.life >= drop.maxLife || drop.x < -30 || drop.x > vw + 30) {
        droplets.splice(i, 1)
        continue
      }

      // 液滴落回液面时注入微小涟漪并融合消失
      if (impacted && drop.vy > 0 && drop.y >= localSurface + 2) {
        v[col] += Math.min(340, drop.vy * 0.28 + drop.r * 24)
        droplets.splice(i, 1)
      }
    }

    // 7. 单帧仅更新 3 条 clipPath + 3 条高光 path 属性，零 React 重渲染与零布局读取
    const currentStreamD = buildStreamPath(spoutY, streamBottomY, elapsed, flowScale)
    const currentDropsD = buildDropletsPath()

    streamPath.setAttribute('d', currentStreamD)
    dropsPath.setAttribute('d', currentDropsD)
    streamRimPath.setAttribute('d', currentStreamD)
    dropRimPath.setAttribute('d', currentDropsD)

    if (impacted) {
      const { fillD, crestD } = buildWavePaths(baseLevelY, elapsed)
      wavePath.setAttribute('d', fillD)
      crestPath.setAttribute('d', crestD)
    } else {
      wavePath.setAttribute('d', 'M0,0 Z')
      crestPath.setAttribute('d', '')
    }

    if (!revealed) {
      revealed = true
      revealHost.style.opacity = '1'
    }

    if (elapsed >= TOTAL_DURATION) {
      finish(true)
      return
    }

    rafId = requestAnimationFrame(tick)
  }

  rafId = requestAnimationFrame(tick)
}
