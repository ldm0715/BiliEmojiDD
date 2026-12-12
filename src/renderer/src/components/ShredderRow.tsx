import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { EASE_OUT } from '@/components/smoothui/lib/animation'

export type QueueRowAnimState = 'idle' | 'removing' | 'shredding'

interface ShredderRowProps {
  animState: QueueRowAnimState
  /** 批量完成时的错峰延迟（秒） */
  shredDelay?: number
  children: ReactNode
}

/**
 * 下载队列任务行容器：
 * - idle 常态下使用原生 div，不挂载 Framer Motion 实例，保持长列表虚拟滚动流畅
 * - removing 手动移除时播放左滑淡出 GPU 动效
 * - shredding 下载完成时播放绿色完成扫光与右滑淡出 GPU 动效
 */
export function ShredderRow({ animState, shredDelay = 0, children }: ShredderRowProps) {
  const reduced = useReducedMotion()

  if (animState === 'idle') {
    return <div className="relative [contain:layout_paint]">{children}</div>
  }

  if (reduced) {
    return (
      <div className="pointer-events-none relative opacity-0 transition-opacity duration-150">
        {children}
      </div>
    )
  }

  if (animState === 'removing') {
    return (
      <motion.div
        initial={{ opacity: 1, x: 0 }}
        animate={{ opacity: 0, x: -24 }}
        transition={{ duration: 0.18, ease: EASE_OUT }}
        className="pointer-events-none relative overflow-hidden will-change-[transform,opacity]"
      >
        {children}
      </motion.div>
    )
  }

  return (
    <motion.div
      initial={{ opacity: 1, x: 0 }}
      animate={{ opacity: 0, x: 24 }}
      transition={{ duration: 0.22, delay: shredDelay + 0.14, ease: EASE_OUT }}
      className="pointer-events-none relative overflow-hidden will-change-[transform,opacity]"
    >
      {children}

      {/* 完成底色轻闪 */}
      <motion.div
        aria-hidden="true"
        initial={{ opacity: 0 }}
        animate={{ opacity: [0, 0.18, 0] }}
        transition={{ duration: 0.3, delay: shredDelay, ease: EASE_OUT }}
        className="pointer-events-none absolute inset-0 bg-emerald-500"
      />
      {/* 顶部完成扫光条（纯 scaleX GPU 合成） */}
      <motion.div
        aria-hidden="true"
        initial={{ scaleX: 0, opacity: 0.95 }}
        animate={{ scaleX: 1, opacity: 0 }}
        transition={{ duration: 0.24, delay: shredDelay, ease: EASE_OUT }}
        className="pointer-events-none absolute inset-x-0 top-0 z-10 h-0.5 origin-left bg-gradient-to-r from-emerald-400 via-primary to-brand-blue will-change-transform"
      />
    </motion.div>
  )
}
