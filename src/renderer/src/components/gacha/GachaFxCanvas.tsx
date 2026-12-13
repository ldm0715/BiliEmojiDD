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

export interface GachaFxController {
  /** 撕口前沿持续喷出细碎星火（传入 viewport 坐标） */
  emitTearSparks: (clientX: number, clientY: number, colors: string[], intensity?: number) => void
  /** 撕开瞬间 / 翻出隐藏款时的体积光爆 + 镜头耀斑 + 拖尾星尘 */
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
 * - 使用 lighter 混合模式绘制柔焦体积光、镜头耀斑、光环冲击波与拖尾星火
 * - 无活跃特效时立即停止 rAF 循环，空闲 CPU 占用为 0
 */
export function useGachaFx(canvasRef: RefObject<HTMLCanvasElement | null>): GachaFxController {
  const sparksRef = useRef<SparkParticle[]>([])
  const burstsRef = useRef<GlowBurst[]>([])
  const rafRef = useRef<number | null>(null)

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

    if (sparks.length > 0 || bursts.length > 0) {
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
        // 火花主要朝左上方和上方飞溅，贴合向右撕开的力学方向
        const angle = -Math.PI * (0.2 + Math.random() * 0.75)
        const speed = 1.8 + Math.random() * 4.4
        const vx = Math.cos(angle) * speed
        const vy = Math.sin(angle) * speed - 0.8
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
    stopLoop()
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    }
  }, [canvasRef, stopLoop])

  return useMemo(
    () => ({ emitTearSparks, triggerBurst, clear }),
    [emitTearSparks, triggerBurst, clear]
  )
}
