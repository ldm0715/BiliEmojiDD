import { useEffect, useState } from 'react'
import Dialog from '@/components/smoothui/dialog'
import { Button } from '@/components/ui/button'

interface ManualCookieDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialValue?: string
  onSave: (cookie: string) => Promise<void> | void
}

export function ManualCookieDialog({
  open,
  onOpenChange,
  initialValue = '',
  onSave
}: ManualCookieDialogProps) {
  const [value, setValue] = useState(initialValue)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setValue(initialValue)
      setSaving(false)
    }
  }, [open, initialValue])

  const trimmed = value.trim()

  const handleSave = async (): Promise<void> => {
    if (!trimmed) return
    setSaving(true)
    try {
      await onSave(trimmed)
      onOpenChange(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="手动填写 Cookie"
      description="从浏览器开发者工具复制 bilibili.com 请求头中的完整 Cookie（需包含 SESSDATA）"
      className="sm:max-w-lg"
      footer={
        <div className="flex w-full items-center justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={!trimmed}
            loading={saving}
            onClick={() => void handleSave()}
          >
            保存 Cookie
          </Button>
        </div>
      }
    >
      <div className="space-y-2">
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="SESSDATA=...; bili_jct=...; DedeUserID=..."
          rows={4}
          className="w-full resize-none rounded-xl border border-border bg-card p-3 font-mono text-xs text-foreground shadow-xs outline-none placeholder:text-muted-foreground/55 hover:border-foreground/20 focus-visible:border-primary/50 focus-visible:ring-[3px] focus-visible:ring-primary/15"
        />
        <p className="text-xs text-muted-foreground">
          保存后会立即在后台检测账号状态，并允许拉取「全部表情包」与「直播间专属表情」。
        </p>
      </div>
    </Dialog>
  )
}
