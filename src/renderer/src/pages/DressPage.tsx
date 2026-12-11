export function DressPage() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">收藏集</h1>
        <p className="text-sm text-muted-foreground">
          待接入：收藏集关键词搜索、静态图网格预览与原生 HTML5 动态视频播放。
        </p>
      </header>
      <div className="rounded-xl border border-dashed bg-card/50 p-10 text-center text-sm text-muted-foreground">
        下一步接入重写后的 TypeScript B 站收藏集服务
      </div>
    </div>
  )
}
