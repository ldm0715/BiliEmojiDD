export function DownloadPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">下载</h1>
        <p className="text-sm text-muted-foreground">
          待接入：统一队列、并发下载进度推送与成功项自动清理。
        </p>
      </header>
      <div className="rounded-xl border border-dashed bg-card/50 p-10 text-center text-sm text-muted-foreground">
        当前下载队列为空
      </div>
    </div>
  )
}
