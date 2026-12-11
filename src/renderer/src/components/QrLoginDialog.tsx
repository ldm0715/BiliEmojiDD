import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { CheckCircle2, Loader2, RefreshCw, Smartphone } from 'lucide-react'
import { toast } from 'sonner'
import type { QrLoginState } from '@shared/types'
import Dialog from '@/components/smoothui/dialog'
import SmoothButton from '@/components/smoothui/smooth-button'
import { errorMessage } from '@/lib/format'

interface QrLoginDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: (cookie: string) => Promise<void> | void
}

const POLL_INTERVAL_SECONDS = 2

export function QrLoginDialog({ open, onOpenChange, onSuccess }: QrLoginDialogProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('')
  const [qrKey, setQrKey] = useState<string>('')
  const [state, setState] = useState<QrLoginState | 'loading' | 'error'>('loading')
  const [remainSec, setRemainSec] = useState<number>(180)
  const [hint, setHint] = useState<string>('正在申请登录二维码…')

  const closedRef = useRef(true)
  const pollingRef = useRef(false)
  const tickCountRef = useRef(0)

  const loadQr = useCallback(async () => {
    setState('loading')
    setQrDataUrl('')
    setQrKey('')
    setHint('正在申请登录二维码…')
    tickCountRef.current = 0
    pollingRef.current = false

    try {
      const info = await window.api.generateQrCode()
      if (closedRef.current) return
      const dataUrl = await QRCode.toDataURL(info.url, {
        width: 240,
        margin: 4,
        color: { dark: '#000000', light: '#ffffff' }
      })
      if (closedRef.current) return
      setQrDataUrl(dataUrl)
      setQrKey(info.key)
      setRemainSec(info.ttlSeconds)
      setState('waiting')
      setHint('请使用哔哩哔哩手机端扫一扫登录')
    } catch (err) {
      if (closedRef.current) return
      setState('error')
      setHint(errorMessage(err, '申请二维码失败'))
    }
  }, [])

  // 打开时申请二维码，关闭时立起 closed 守卫
  useEffect(() => {
    if (open) {
      closedRef.current = false
      void loadQr()
    } else {
      closedRef.current = true
      pollingRef.current = false
    }
    return () => {
      closedRef.current = true
      pollingRef.current = false
    }
  }, [open, loadQr])

  // 每秒倒计时 + 每 2 秒轮询扫码状态（带并发守卫）
  useEffect(() => {
    if (!open || !qrKey) return
    if (state !== 'waiting' && state !== 'scanned') return

    const timer = window.setInterval(() => {
      if (closedRef.current) return

      setRemainSec((prev) => {
        if (prev <= 1) {
          setState('expired')
          setHint('二维码已过期，请点击刷新重新获取')
          return 0
        }
        return prev - 1
      })

      tickCountRef.current += 1
      if (tickCountRef.current % POLL_INTERVAL_SECONDS !== 0) return
      if (pollingRef.current) return

      pollingRef.current = true
      void window.api
        .pollQrCode(qrKey)
        .then(async (res) => {
          if (closedRef.current) return
          if (res.state === 'waiting') {
            setState('waiting')
            setHint('请使用哔哩哔哩手机端扫一扫登录')
          } else if (res.state === 'scanned') {
            setState('scanned')
            setHint('已扫描，请在手机端点击「确认登录」')
          } else if (res.state === 'expired') {
            setState('expired')
            setHint('二维码已过期，请点击刷新重新获取')
          } else if (res.state === 'confirmed') {
            setState('confirmed')
            setHint('登录成功，正在保存 Cookie…')
            try {
              await onSuccess(res.cookie)
              toast.success('B 站扫码登录成功')
              onOpenChange(false)
            } catch (err) {
              toast.error(errorMessage(err, '保存 Cookie 失败'))
            }
          }
        })
        .catch(() => {
          if (closedRef.current) return
          // 轮询偶发波动只在弹窗内提示，不刷全局 toast
          setHint('网络不稳，正在重试…')
        })
        .finally(() => {
          pollingRef.current = false
        })
    }, 1000)

    return () => {
      window.clearInterval(timer)
    }
  }, [open, qrKey, state, onSuccess, onOpenChange])

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="扫码登录 B 站"
      description="仅用于本地获取 Cookie，凭证只保存在本机配置中"
      className="sm:max-w-sm"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <SmoothButton
            size="sm"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            取消
          </SmoothButton>
          <SmoothButton
            size="sm"
            variant="solid"
            color="accent"
            loading={state === 'loading'}
            onClick={() => void loadQr()}
          >
            <RefreshCw className="size-3.5" />
            刷新二维码
          </SmoothButton>
        </div>
      }
    >
      <div className="flex flex-col items-center gap-4 py-2">
        <div className="relative flex size-56 items-center justify-center overflow-hidden rounded-xl border bg-white p-2 shadow-xs">
          {state === 'loading' && (
            <div className="flex flex-col items-center gap-2 text-neutral-500">
              <Loader2 className="size-7 animate-spin" />
              <span className="text-xs">加载中…</span>
            </div>
          )}

          {qrDataUrl && state !== 'loading' && (
            <img
              src={qrDataUrl}
              alt="B站登录二维码"
              className="size-full object-contain"
              draggable={false}
            />
          )}

          {state === 'scanned' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 text-white backdrop-blur-xs">
              <Smartphone className="size-8 text-emerald-400" />
              <span className="text-xs font-medium">已扫描，请在手机确认</span>
            </div>
          )}

          {state === 'confirmed' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 text-white backdrop-blur-xs">
              <CheckCircle2 className="size-8 text-emerald-400" />
              <span className="text-xs font-medium">登录成功</span>
            </div>
          )}

          {(state === 'expired' || state === 'error') && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/75 px-4 text-center text-white backdrop-blur-xs">
              <span className="text-xs font-medium">
                {state === 'expired' ? '二维码已过期' : '获取失败'}
              </span>
              <SmoothButton size="xs" variant="solid" color="accent" onClick={() => void loadQr()}>
                重新获取
              </SmoothButton>
            </div>
          )}
        </div>

        <div className="space-y-1 text-center">
          <p className="text-sm font-medium text-foreground">{hint}</p>
          {(state === 'waiting' || state === 'scanned') && (
            <p className="text-xs text-muted-foreground tabular-nums">
              二维码将在 {remainSec} 秒后过期
            </p>
          )}
        </div>
      </div>
    </Dialog>
  )
}
