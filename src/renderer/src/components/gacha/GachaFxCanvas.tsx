import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react'

interface SparkParticle {
  x: number
  y: number
  px: number
  py: number
  vx: number
  vy: number
  size: number
  color: string
  life: number
  maxLife: number
  gravity: number
  drag: number
  kind: 'streak' | 'star' | 'confetti'
  rot: number
  vrot: number
}

interface GlowBurst {
  x: number
  y: number
  rgb: string
  softHex: string
  life: number
  maxLife: number
  maxRadius: number
  ringRadius: number
  rayCount: number
  seedAngle: number
  intensity: number
}

interface PackPlumeBurst {
  x: number
  y: number
  mouthWidth: number
  rgb: string
  softHex: string
  life: number
  maxLife: number
  plumeHeight: number
  rayCount: number
  raySeeds: Array<{ offset: number; angle: number; width: number; lenScale: number }>
  intensity: number
}

export interface GachaFxController {
  /** 撕口前沿持续喷出细碎星火（传入 viewport 坐标） */
  emitTearSparks: (clientX: number, clientY: number, colors: string[], intensity?: number) => void
  /** 卡包撕开瞬间：从顶部袋口向上扇形喷涌的体积光柱、袋口炽白光缝与喷泉星尘 */
  triggerPackOpenBurst: (
    mouthCenterX: number,
    mouthY: number,
    mouthWidth: number,
    opts: {
      rgb: string
      softHex: string
      colors: string[]
      power: 'normal' | 'rare' | 'epic' | 'legendary'
    }
  ) => void
  /** 翻出隐藏款时的中心体积光爆 + 镜头耀斑 + 拖尾星尘 */
  triggerBurst: (
    clientX: number,
    clientY: number,
    opts: {
      rgb: string
      softHex: string
      colors: string[]
      power: 'normal' | 'rare' | 'epic' | 'legendary'
    }
  ) => void
  clear: () => void
}

/**
 * 高帧率按需 Canvas 2D 光学与粒子渲染器：
 * - 使用 lighter 混合模式绘制袋口喷涌体积光、柔焦光爆、镜头耀斑与拖尾星火
 * - 无活跃特效时立即停止 rAF 循环，空闲 CPU 占用为 0
 */
export function useGachaFx(canvasRef: RefObject<HTMLCanvasElement | null>): GachaFxController {
  const sparksRef = useRef<SparkParticle[]>([])
  const burstsRef = useRef<GlowBurst[]>([])
  const plumesRef = useRef<PackPlumeBurst[]>([])
  const rafRef = useRef<number | null>(null)

  // 页面稳定后在空闲期再预初始化 Canvas 2D 后备缓冲区，避免切页首帧同步分配大尺寸 GPU 纹理
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let warmed = false
    const syncSize = (): void => {
      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const targetW = Math.max(1, Math.round(rect.width * dpr))
      const targetH = Math.max(1, Math.round(rect.height * dpr))
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW
        canvas.height = targetH
      }
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.clearRect(0, 0, targetW, targetH)
      }
      warmed = true
    }
    const timerId = window.setTimeout(syncSize, 320)
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (warmed) syncSize()
          })
        : null
    ro?.observe(canvas)
    return () => {
      window.clearTimeout(timerId)
      ro?.disconnect()
    }
  }, [canvasRef])

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }, [])

  useEffect(() => stopLoop, [stopLoop])

  const tick = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) {
      rafRef.current = null
      return
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      rafRef.current = null
      return
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const rect = canvas.getBoundingClientRect()
    const targetW = Math.max(1, Math.round(rect.width * dpr))
    const targetH = Math.max(1, Math.round(rect.height * dpr))
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, rect.width, rect.height)
    ctx.globalCompositeOperation = 'lighter'

    // 0. 绘制从卡包顶部袋口向上喷涌的体积光束、袋口炽亮光缝与上半球光穹
    const plumes = plumesRef.current
    for (let i = plumes.length - 1; i >= 0; i -= 1) {
      const p = plumes[i]
      p.life += 1
      if (p.life >= p.maxLife) {
        plumes.splice(i, 1)
        continue
      }
      const t = p.life / p.maxLife
      const easeOut = 1 - (1 - t) ** 3
      const fade = t < 0.14 ? t / 0.14 : Math.max(0, 1 - (t - 0.14) / 0.86)
      const halfW = p.mouthWidth * 0.5
      const curHeight = p.plumeHeight * (0.28 + easeOut * 0.88)

      // 0a. 袋口向外倾泻的柔焦扇形光幕（严格从袋口 y 向上展开，下方被袋身截断）
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, rect.width, p.y + 18)
      ctx.clip()

      const topSpread = halfW * (1.85 + easeOut * 1.45)
      const coneGrad = ctx.createLinearGradient(p.x, p.y + 6, p.x, p.y - curHeight)
      coneGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.88 * fade * p.intensity).toFixed(3)})`)
      coneGrad.addColorStop(0.16, `rgba(${p.rgb}, ${(0.56 * fade * p.intensity).toFixed(3)})`)
      coneGrad.addColorStop(0.55, `rgba(${p.rgb}, ${(0.18 * fade * p.intensity).toFixed(3)})`)
      coneGrad.addColorStop(1, `rgba(${p.rgb}, 0)`)
      ctx.fillStyle = coneGrad
      ctx.beginPath()
      ctx.moveTo(p.x - halfW * 0.96, p.y + 4)
      ctx.lineTo(p.x + halfW * 0.96, p.y + 4)
      ctx.lineTo(p.x + topSpread, p.y - curHeight)
      ctx.lineTo(p.x - topSpread, p.y - curHeight)
      ctx.closePath()
      ctx.fill()

      // 0b. 多束从袋口不同位置射出的柔焦体积光羽（定向向上扇形发散）
      for (const seed of p.raySeeds) {
        const originX = p.x + seed.offset * halfW
        const len = curHeight * seed.lenScale
        const endW = seed.width * (1.6 + easeOut * 1.3)
        ctx.save()
        ctx.translate(originX, p.y + 2)
        ctx.rotate(seed.angle * (0.75 + easeOut * 0.35))
        const rGrad = ctx.createLinearGradient(0, 0, 0, -len)
        rGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.52 * fade * p.intensity).toFixed(3)})`)
        rGrad.addColorStop(0.28, `rgba(${p.rgb}, ${(0.32 * fade * p.intensity).toFixed(3)})`)
        rGrad.addColorStop(1, `rgba(${p.rgb}, 0)`)
        ctx.fillStyle = rGrad
        ctx.beginPath()
        ctx.moveTo(-seed.width * 0.22, 0)
        ctx.lineTo(seed.width * 0.22, 0)
        ctx.lineTo(endW, -len)
        ctx.lineTo(-endW, -len)
        ctx.closePath()
        ctx.fill()
        ctx.restore()
      }

      // 0c. 袋口上方扩散的半椭圆柔和光穹
      const domeRx = halfW * (1.35 + easeOut * 1.6)
      const domeRy = curHeight * 0.62
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.scale(1, domeRy / Math.max(1, domeRx))
      const domeGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, domeRx)
      domeGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.82 * fade * p.intensity).toFixed(3)})`)
      domeGrad.addColorStop(0.28, `rgba(${p.rgb}, ${(0.48 * fade * p.intensity).toFixed(3)})`)
      domeGrad.addColorStop(0.65, `rgba(${p.rgb}, ${(0.14 * fade * p.intensity).toFixed(3)})`)
      domeGrad.addColorStop(1, `rgba(${p.rgb}, 0)`)
      ctx.fillStyle = domeGrad
      ctx.beginPath()
      ctx.arc(0, 0, domeRx, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      ctx.restore()

      // 0d. 紧贴袋口横向拉长的炽白光缝（模拟卡包内部强光从撕口瞬间泄出）
      const slitW = halfW * (1.15 + easeOut * 0.65)
      const slitH = Math.max(6, 18 * (1 - t * 0.55))
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.scale(1, slitH / Math.max(1, slitW))
      const slitGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, slitW)
      slitGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.96 * fade * p.intensity).toFixed(3)})`)
      slitGrad.addColorStop(0.42, `rgba(${p.rgb}, ${(0.62 * fade * p.intensity).toFixed(3)})`)
      slitGrad.addColorStop(1, `rgba(${p.rgb}, 0)`)
      ctx.fillStyle = slitGrad
      ctx.beginPath()
      ctx.arc(0, 0, slitW, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    // 1. 绘制柔焦体积光爆、柔和光束与冲击波光环
    const bursts = burstsRef.current
    for (let i = bursts.length - 1; i >= 0; i -= 1) {
      const b = bursts[i]
      b.life += 1
      if (b.life >= b.maxLife) {
        bursts.splice(i, 1)
        continue
      }
      const t = b.life / b.maxLife
      const easeOut = 1 - (1 - t) ** 3
      const fade = t < 0.16 ? t / 0.16 : Math.max(0, 1 - (t - 0.16) / 0.84)

      // 1a. 中心柔焦大光晕（无硬边，自然向四周散开）
      const radius = b.maxRadius * (0.28 + easeOut * 0.92)
      const grad = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, radius)
      grad.addColorStop(0, `rgba(255, 255, 255, ${(0.92 * fade * b.intensity).toFixed(3)})`)
      grad.addColorStop(0.18, `rgba(${b.rgb}, ${(0.68 * fade * b.intensity).toFixed(3)})`)
      grad.addColorStop(0.52, `rgba(${b.rgb}, ${(0.22 * fade * b.intensity).toFixed(3)})`)
      grad.addColorStop(1, `rgba(${b.rgb}, 0)`)
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(b.x, b.y, radius, 0, Math.PI * 2)
      ctx.fill()

      // 1b. 横向电影感镜头耀斑（anamorphic flare）
      const flareW = b.maxRadius * (0.65 + easeOut * 1.15)
      const flareH = Math.max(8, b.maxRadius * 0.11 * (1 - t * 0.6))
      ctx.save()
      ctx.translate(b.x, b.y)
      ctx.scale(1, flareH / flareW)
      const flareGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, flareW)
      flareGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.88 * fade * b.intensity).toFixed(3)})`)
      flareGrad.addColorStop(0.32, `rgba(${b.rgb}, ${(0.45 * fade * b.intensity).toFixed(3)})`)
      flareGrad.addColorStop(1, `rgba(${b.rgb}, 0)`)
      ctx.fillStyle = flareGrad
      ctx.beginPath()
      ctx.arc(0, 0, flareW, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()

      // 1c. 少量柔焦体积光羽（渐变细长锥形，而非硬边条纹）
      if (b.rayCount > 0) {
        const rayLen = b.maxRadius * (0.55 + easeOut * 0.85)
        ctx.save()
        ctx.translate(b.x, b.y)
        ctx.rotate(b.seedAngle + t * 0.22)
        for (let r = 0; r < b.rayCount; r += 1) {
          const ang = (Math.PI * 2 * r) / b.rayCount
          ctx.save()
          ctx.rotate(ang)
          const rGrad = ctx.createLinearGradient(0, 0, rayLen, 0)
          rGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.42 * fade * b.intensity).toFixed(3)})`)
          rGrad.addColorStop(0.35, `rgba(${b.rgb}, ${(0.24 * fade * b.intensity).toFixed(3)})`)
          rGrad.addColorStop(1, `rgba(${b.rgb}, 0)`)
          ctx.fillStyle = rGrad
          ctx.beginPath()
          ctx.moveTo(0, -1.5)
          ctx.lineTo(rayLen, -rayLen * 0.08)
          ctx.lineTo(rayLen, rayLen * 0.08)
          ctx.lineTo(0, 1.5)
          ctx.closePath()
          ctx.fill()
          ctx.restore()
        }
        ctx.restore()
      }

      // 1d. 扩散冲击波光环
      const ringR = b.ringRadius * (0.14 + easeOut * 1.1)
      const ringAlpha = Math.max(0, (1 - t) ** 1.6) * 0.85 * b.intensity
      if (ringAlpha > 0.01) {
        ctx.strokeStyle = `rgba(${b.rgb}, ${ringAlpha.toFixed(3)})`
        ctx.lineWidth = Math.max(1, 3.5 * (1 - t))
        ctx.beginPath()
        ctx.arc(b.x, b.y, ringR, 0, Math.PI * 2)
        ctx.stroke()

        ctx.strokeStyle = `rgba(255, 255, 255, ${(ringAlpha * 0.65).toFixed(3)})`
        ctx.lineWidth = Math.max(0.6, 1.5 * (1 - t))
        ctx.beginPath()
        ctx.arc(b.x, b.y, ringR * 0.96, 0, Math.PI * 2)
        ctx.stroke()
      }
    }

    // 2. 绘制拖尾星火、四角星芒与金箔碎片
    const sparks = sparksRef.current
    for (let i = sparks.length - 1; i >= 0; i -= 1) {
      const p = sparks[i]
      p.life += 1
      if (p.life >= p.maxLife) {
        sparks.splice(i, 1)
        continue
      }
      p.px = p.x
      p.py = p.y
      p.vx *= p.drag
      p.vy = p.vy * p.drag + p.gravity
      p.x += p.vx
      p.y += p.vy
      p.rot += p.vrot

      const t = p.life / p.maxLife
      const alpha = t < 0.12 ? t / 0.12 : Math.max(0, (1 - t) ** 1.35)

      ctx.save()
      ctx.globalAlpha = alpha
      if (p.kind === 'streak') {
        ctx.strokeStyle = p.color
        ctx.lineWidth = p.size * (1 - t * 0.5)
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(p.px, p.py)
        ctx.lineTo(p.x, p.y)
        ctx.stroke()
      } else if (p.kind === 'star') {
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        const s = p.size * (1 - t * 0.3)
        ctx.fillStyle = p.color
        ctx.beginPath()
        ctx.moveTo(0, -s * 1.6)
        ctx.quadraticCurveTo(s * 0.25, -s * 0.25, s * 1.6, 0)
        ctx.quadraticCurveTo(s * 0.25, s * 0.25, 0, s * 1.6)
        ctx.quadraticCurveTo(-s * 0.25, s * 0.25, -s * 1.6, 0)
        ctx.quadraticCurveTo(-s * 0.25, -s * 0.25, 0, -s * 1.6)
        ctx.closePath()
        ctx.fill()
      } else {
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.fillStyle = p.color
        ctx.fillRect(-p.size * 0.75, -p.size * 0.4, p.size * 1.5, p.size * 0.8)
      }
      ctx.restore()
    }

    ctx.globalCompositeOperation = 'source-over'

    if (sparks.length > 0 || bursts.length > 0 || plumes.length > 0) {
      rafRef.current = requestAnimationFrame(tick)
    } else {
      ctx.clearRect(0, 0, rect.width, rect.height)
      rafRef.current = null
    }
  }, [canvasRef])

  const ensureRunning = useCallback(() => {
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(tick)
    }
  }, [tick])

  const emitTearSparks = useCallback(
    (clientX: number, clientY: number, colors: string[], intensity = 1) => {
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
      const canvas = canvasRef.current
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      const cx = clientX - rect.left
      const cy = clientY - rect.top
      const list = sparksRef.current
      if (list.length > 180) {
        list.splice(0, list.length - 140)
      }
      const count = Math.max(3, Math.round(5 * intensity))
      for (let i = 0; i < count; i += 1) {
        // 火花主要朝右上方与上方飞溅，贴合向右撕开拉扯的物理惯性
        const angle = -Math.PI * (0.08 + Math.random() * 0.56)
        const speed = 2.0 + Math.random() * 4.6
        const vx = Math.cos(angle) * speed
        const vy = Math.sin(angle) * speed - 0.9
        list.push({
          x: cx,
          y: cy,
          px: cx,
          py: cy,
          vx,
          vy,
          size: 1.8 + Math.random() * 2.4,
          color: colors[i % colors.length],
          life: 0,
          maxLife: 18 + Math.floor(Math.random() * 14),
          gravity: 0.14,
          drag: 0.94,
          kind: i % 2 === 0 ? 'streak' : 'star',
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 0.25
        })
      }
      ensureRunning()
    },
    [canvasRef, ensureRunning]
  )

  const triggerPackOpenBurst = useCallback(
    (
      mouthCenterX: number,
      mouthY: number,
      mouthWidth: number,
      opts: {
        rgb: string
        softHex: string
        colors: string[]
        power: 'normal' | 'rare' | 'epic' | 'legendary'
      }
    ) => {
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
      const canvas = canvasRef.current
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      const cx = mouthCenterX - rect.left
      const cy = mouthY - rect.top
      const mw = Math.max(160, Math.min(440, mouthWidth || 280))

      const cfg =
        opts.power === 'legendary'
          ? { height: 420, rays: 9, sparks: 74, maxLife: 44, intensity: 1.08 }
          : opts.power === 'epic'
            ? { height: 350, rays: 7, sparks: 54, maxLife: 38, intensity: 0.96 }
            : opts.power === 'rare'
              ? { height: 280, rays: 5, sparks: 36, maxLife: 32, intensity: 0.84 }
              : { height: 220, rays: 4, sparks: 24, maxLife: 28, intensity: 0.72 }

      const raySeeds: PackPlumeBurst['raySeeds'] = []
      for (let i = 0; i < cfg.rays; i += 1) {
        const u = cfg.rays === 1 ? 0 : (i / (cfg.rays - 1)) * 2 - 1 // -1 ~ 1
        raySeeds.push({
          offset: u * 0.78 + (Math.random() - 0.5) * 0.1,
          angle: u * 0.62 + (Math.random() - 0.5) * 0.08,
          width: 14 + (1 - Math.abs(u) * 0.4) * 18,
          lenScale: 0.72 + (1 - Math.abs(u) * 0.35) * 0.35 + Math.random() * 0.14
        })
      }

      plumesRef.current.push({
        x: cx,
        y: cy,
        mouthWidth: mw,
        rgb: opts.rgb,
        softHex: opts.softHex,
        life: 0,
        maxLife: cfg.maxLife,
        plumeHeight: cfg.height,
        rayCount: cfg.rays,
        raySeeds,
        intensity: cfg.intensity
      })

      // 从整条袋口宽度向上喷泉式涌出的拖尾星火与星芒
      const list = sparksRef.current
      if (list.length > 220) {
        list.splice(0, list.length - 150)
      }
      for (let i = 0; i < cfg.sparks; i += 1) {
        const u = Math.random() * 2 - 1
        const spawnX = cx + u * mw * 0.46
        const spawnY = cy + (Math.random() - 0.5) * 6
        // 粒子呈向上扇形喷涌，边缘偏斜、中部直冲上方
        const angle = -Math.PI / 2 + u * 0.72 + (Math.random() - 0.5) * 0.32
        const speed = 3.2 + Math.random() * (opts.power === 'legendary' ? 10.5 : 7.8)
        const kind: SparkParticle['kind'] =
          i % 3 === 0 ? 'streak' : i % 3 === 1 ? 'star' : 'confetti'
        list.push({
          x: spawnX,
          y: spawnY,
          px: spawnX,
          py: spawnY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1.4,
          size: kind === 'star' ? 2.6 + Math.random() * 3.4 : 2.0 + Math.random() * 3.0,
          color: opts.colors[i % opts.colors.length],
          life: 0,
          maxLife: 28 + Math.floor(Math.random() * 26),
          gravity: kind === 'confetti' ? 0.16 : 0.08,
          drag: kind === 'streak' ? 0.94 : 0.96,
          kind,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.28
        })
      }

      ensureRunning()
    },
    [canvasRef, ensureRunning]
  )

  const triggerBurst = useCallback(
    (
      clientX: number,
      clientY: number,
      opts: {
        rgb: string
        softHex: string
        colors: string[]
        power: 'normal' | 'rare' | 'epic' | 'legendary'
      }
    ) => {
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
      const canvas = canvasRef.current
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      const cx = clientX - rect.left
      const cy = clientY - rect.top

      const cfg =
        opts.power === 'legendary'
          ? { maxR: 340, ringR: 270, rays: 10, sparks: 72, maxLife: 42, intensity: 1.05 }
          : opts.power === 'epic'
            ? { maxR: 280, ringR: 220, rays: 8, sparks: 52, maxLife: 36, intensity: 0.95 }
            : opts.power === 'rare'
              ? { maxR: 220, ringR: 175, rays: 6, sparks: 34, maxLife: 30, intensity: 0.82 }
              : { maxR: 175, ringR: 135, rays: 0, sparks: 22, maxLife: 26, intensity: 0.68 }

      burstsRef.current.push({
        x: cx,
        y: cy,
        rgb: opts.rgb,
        softHex: opts.softHex,
        life: 0,
        maxLife: cfg.maxLife,
        maxRadius: cfg.maxR,
        ringRadius: cfg.ringR,
        rayCount: cfg.rays,
        seedAngle: Math.random() * Math.PI,
        intensity: cfg.intensity
      })

      const list = sparksRef.current
      if (list.length > 220) {
        list.splice(0, list.length - 160)
      }
      for (let i = 0; i < cfg.sparks; i += 1) {
        const angle = (Math.PI * 2 * i) / cfg.sparks + (Math.random() - 0.5) * 0.25
        const speed = 2.6 + Math.random() * (opts.power === 'legendary' ? 9.5 : 7.2)
        const kind: SparkParticle['kind'] =
          i % 3 === 0 ? 'streak' : i % 3 === 1 ? 'star' : 'confetti'
        list.push({
          x: cx + (Math.random() - 0.5) * 10,
          y: cy + (Math.random() - 0.5) * 10,
          px: cx,
          py: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1.2,
          size: kind === 'star' ? 2.8 + Math.random() * 3.4 : 2.2 + Math.random() * 3.2,
          color: opts.colors[i % opts.colors.length],
          life: 0,
          maxLife: 28 + Math.floor(Math.random() * 26),
          gravity: kind === 'confetti' ? 0.14 : 0.06,
          drag: kind === 'streak' ? 0.93 : 0.96,
          kind,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.28
        })
      }

      ensureRunning()
    },
    [canvasRef, ensureRunning]
  )

  const clear = useCallback(() => {
    sparksRef.current = []
    burstsRef.current = []
    plumesRef.current = []
    stopLoop()
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    }
  }, [canvasRef, stopLoop])

  return useMemo(
    () => ({ emitTearSparks, triggerPackOpenBurst, triggerBurst, clear }),
    [emitTearSparks, triggerPackOpenBurst, triggerBurst, clear]
  )
}
