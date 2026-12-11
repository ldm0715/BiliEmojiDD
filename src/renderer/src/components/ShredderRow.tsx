import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { EASE_OUT } from '@/components/smoothui/lib/animation'

interface ShredderRowProps {
  shredding: boolean
  children: ReactNode
}

// 9 条竖向纸条的固定运动参数（角度、横向漂移、下落距离、错峰延迟）
const STRIPS = [
  { left: 0, right: 88.8, dx: -16, dy: 58, rot: -14, delay: 0.02 },
  { left: 11.1, right: 77.7, dx: -10, dy: 72, rot: 9, delay: 0.05 },
  { left: 22.2, right: 66.6, dx: -6, dy: 64, rot: -11, delay: 0.03 },
  { left: 33.3, right: 55.5, dx: -2, dy: 78, rot: 13, delay: 0.07 },
  { left: 44.4, right: 44.4, dx: 2, dy: 68, rot: -8, delay: 0.04 },
  { left: 55.5, right: 33.3, dx: 6, dy: 76, rot: 12, delay: 0.08 },
  { left: 66.6, right: 22.2, dx: 10, dy: 62, rot: -13, delay: 0.05 },
  { left: 77.7, right: 11.1, dx: 13, dy: 74, rot: 10, delay: 0.09 },
  { left: 88.8, right: 0, dx: 18, dy: 60, rot: -15, delay: 0.06 }
] as const

/**
 * 下载完成碎纸清除行：
 * 触发 shredding 后，当前行被切分为 9 条竖向纸条错峰旋转坠落消散，
 * 同时伴随绿色完成扫光与行高平滑收起。
 */
export function ShredderRow({ shredding, children }: ShredderRowProps) {
  const reduced = useReducedMotion()

  if (!shredding) {
    return (
      <motion.div
        layout
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, x: -24, height: 0, transition: { duration: 0.2, ease: EASE_OUT } }}
        transition={{ duration: 0.18, ease: EASE_OUT }}
        className="relative"
      >
        {children}
      </motion.div>
    )
  }

  if (reduced) {
    return (
      <motion.div
        initial={{ opacity: 1 }}
        animate={{ opacity: 0, height: 0 }}
        transition={{ duration: 0.25 }}
        className="overflow-hidden"
      >
        {children}
      </motion.div>
    )
  }

  return (
    <motion.div
      initial={{ height: 'auto', opacity: 1 }}
      animate={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.24, delay: 0.42, ease: EASE_OUT }}
      className="pointer-events-none relative overflow-visible"
    >
      {/* 占位本体：保持高度直到纸条散落完毕 */}
      <div className="invisible">{children}</div>

      {/* 完成瞬间顶部扫过的切割绿光 */}
      <motion.div
        aria-hidden="true"
        initial={{ scaleX: 0, opacity: 0.95 }}
        animate={{ scaleX: 1, opacity: 0 }}
        transition={{ duration: 0.26, ease: EASE_OUT }}
        className="absolute inset-x-0 top-0 z-20 h-0.5 origin-left bg-gradient-to-r from-emerald-400 via-primary to-brand-blue"
      />

      {/* 9 条竖向碎纸条错峰坠落 */}
      {STRIPS.map((strip, idx) => (
        <motion.div
          key={idx}
          aria-hidden="true"
          style={{
            clipPath: `inset(0 ${strip.right}% 0 ${strip.left}%)`
          }}
          initial={{ x: 0, y: 0, rotate: 0, opacity: 1, scale: 1 }}
          animate={{
            x: strip.dx,
            y: strip.dy,
            rotate: strip.rot,
            opacity: 0,
            scale: 0.92
          }}
          transition={{
            duration: 0.46,
            delay: strip.delay,
            ease: [0.32, 0, 0.67, 0]
          }}
          className="absolute inset-0 z-10 origin-top bg-card/95"
        >
          {children}
        </motion.div>
      ))}
    </motion.div>
  )
}
