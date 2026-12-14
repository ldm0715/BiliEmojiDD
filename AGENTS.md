# AGENTS.md

本项目为 BiliEmojiDD（Electron 45 + React 19 + Vite + Tailwind CSS v4 + Motion + react-virtuoso）。以下规则总结自历史线上崩溃与高频回归，改动代码时必须遵守。

## 1. 组件与导入规范

- **优先使用现有组件库**：新增基础 UI 时优先选用 `@/components/ui`（含已接入的 SmoothUI 基础组件），确认无法满足交互或视觉需求后再自研或替换。
- **统一入口**：渲染层业务代码一律从 `@/components/ui` 导入基础组件，从 `@/lib/motion` 导入动效常量（`EASE_OUT`、`spring` 等），禁止在业务页面/组件中直接 import `@/components/smoothui/*`。
- **SmoothUI 边界**：`src/renderer/src/components/smoothui/` 是 `@smoothui` registry 的源码拷贝，内部保留自身依赖（`@/components/smoothui/lib/animation`）；对外只通过 `@/components/ui/index.ts` 和 `@/lib/motion.ts` 暴露。
- **不盲目迁移自研组件**：`ui/button.tsx`、`ui/card-checkbox.tsx`、`ui/segmented.tsx` 等已按桌面紧凑尺寸定制，不要用 SmoothUI 默认组件替换。

## 2. Electron 主进程与原生稳定性

- **禁止高并发调用 `fs/promises.opendir`**：Electron 45 下并发 `opendir` 会在 `node::fs_dir::DirHandle::New` 触发主进程空指针崩溃（`0xC0000005`）。检查目录非空或列举文件统一用 `readdir`。
- **`bili-media://` 必须使用 `protocol.registerBufferProtocol`**：不要改回 `protocol.handle` 流式返回 `Response`——在 Windows 虚拟列表快速滚动取消请求时会触发 `NodeStreamLoader` UAF 崩溃（`electron/electron#55988`）。
- **主进程 I/O 全异步**：缓存索引、LRU 淘汰、下载状态检查禁止在主进程同步扫描大量文件；CDN 媒体下载请求不要附带用户 Cookie。
- **CSP 保留 `bili-media:`**：`index.html` 的 `img-src` 必须允许 `bili-media:`，否则渲染层图片会绕过本地磁盘 LRU 缓存。

## 3. react-virtuoso 虚拟列表红线

- **大数据量列表/网格必须虚拟化**：需要一次性渲染大量卡片或列表项（如网格、详情侧边栏、下载队列）时，优先使用 `react-virtuoso` 及共享配置（`VIRTUAL_GRID_COMPONENTS`、`VIRTUAL_LIST_COMPONENTS`、`VIRTUAL_SIDEBAR_COMPONENTS`），避免首帧全量挂载导致卡顿。
- **禁止在 `VirtuosoGrid` 上使用 `restoreStateFrom`**：切换 Tab 时会导致 `react-virtuoso` 死锁白屏。滚动位置恢复统一通过 `tabScrollTopRef` + `readyStateChanged`（带超时兜底释放）处理。
- **拦截 `AnimatePresence` 退场页面的滚动事件**：切 Tab 时旧页面的 `onScroll` / `readyStateChanged` 和新页面挂载瞬间的 `scrollTop = 0` 会污染已保存的滚动位置，必须用 `active` 标记和恢复锁（`restoringViewKeyRef`）过滤。
- **水平 padding 放在 `listClassName`，不要放在 scroller `className`**：`VirtuosoGrid` 内部 viewport 为绝对定位 `width: 100%`，在 scroller 上加 `px-4` 会导致最右列被裁切 16px。
- **防止 `visibleRange` 递归溢出**：不要在 `VirtuosoGrid` 上同时混用单向 `overscan` 和 `increaseViewportBy`，且 `increaseViewportBy` 统一使用共享常量（`VIRTUAL_GRID_INCREASE_VIEWPORT`），不要传内联新对象。
- **虚拟化列表内谨慎使用动效**：侧边栏虚拟列表不要在行内滥用 `layoutId`；长列表行组件（如 `ShredderRow`）在 `idle` 态渲染原生 `div`，不要挂载 Framer Motion 实例。

## 4. KeepAlive、动画与渲染性能

- **`KeepAlivePane` 显隐方式**：使用绝对定位叠放 + `inert={!active}`（不要用 `aria-hidden`，会触发 Chromium 焦点警告；不要用 `display: none`，会导致切回页面时 `VirtuosoGrid` 全量重排）。
- **3D 合成层（`preserve-3d`）性能禁区**：在抽卡包/卡面等 `preserve-3d` 容器内，禁止使用大半径 `filter: drop-shadow`、`backdrop-blur`、`mask-image` 或每帧改变半径的 `filter: blur()`；改用 `box-shadow`、纯色层或固定尺寸径向渐变 + `transform: scale()`。
- **重型弹窗延迟挂载**：包含 30+ 卡片的弹窗网格，打开后延迟约 2 帧或等弹簧入场动画基本完成再挂载重内容，并配合 `content-visibility` 隔离，避免弹窗打开卡顿。
- **缩略图宽度对齐**：侧边栏、详情头部、视频列表的缩略图请求宽度应与主网格一致（表情 256px、装扮 400px），确保命中内存/磁盘缓存。
- **需要 `preventDefault()` 的滚轮事件**：不要用 React 合成 `onWheel`（默认 passive），通过 callback ref 注册原生 `wheel` 监听并传 `{ passive: false }`，同时忽略 `deltaY === 0` 的横向触控板事件。
- **全屏过渡期间锁交互**：类似液态主题切换等 DOM 克隆过渡动画期间，必须挂载交互遮罩并将 `#root` 置为 `inert`，加超时兜底清理。

## 5. B 站接口解析与缓存

- **价格单位**：`dlc_act` 收藏集接口返回的 `sale_price` / `lottery` 价格单位是**千分之一元**（除以 `1000`，不是 `100`）。
- **过滤脏数据**：解析装扮列表/搜索结果时，必须过滤 `act_id <= 0`、`lottery_id <= 0` 或名称为空的占位条目。
- **解析逻辑变更必须升级缓存版本号**：修改磁盘缓存的数据结构或字段换算（如价格修正）时，同步递增对应缓存 key 版本（如 `v2`），避免旧缓存残留。

## 6. 验证与构建

- 代码改动后至少运行：
  - `pnpm run typecheck`
  - `pnpm run test`
- 打包注意：`electron-builder` 26.x 中 `zip` 的 `artifactName` 配在 `win.artifactName` 下，`dist:win` 保留 `--publish never`。
