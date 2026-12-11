import { session } from 'electron'
import { parseChromiumProxyResult, redactProxy } from './bili'
import type { ConfigStore } from './config'

const PROXY_RESOLVE_TARGET = 'https://api.bilibili.com'

/**
 * 将当前代理配置同步到 Electron 渲染进程默认 Session，
 * 保证图片/头像/视频加载与主进程 API/下载器的代理策略一致
 */
export async function syncSessionProxy(config: ConfigStore): Promise<void> {
  const cfg = config.get()
  const ses = session.defaultSession

  if (cfg.proxyMode === 'off') {
    await ses.setProxy({ mode: 'direct' })
    return
  }

  if (cfg.proxyMode === 'system') {
    await ses.setProxy({ mode: 'system' })
    return
  }

  const customUrl = config.customProxy()
  if (customUrl) {
    await ses.setProxy({ mode: 'fixed_servers', proxyRules: customUrl })
  } else {
    await ses.setProxy({ mode: 'direct' })
  }
}

/**
 * 解析当前实际生效的代理地址（供主进程 undici 请求使用）：
 * - off    -> ""（彻底直连）
 * - custom -> 设置页填写的自定义地址
 * - system -> 实时向 Electron Session 查询系统代理设置
 */
export async function resolveRuntimeProxy(config: ConfigStore): Promise<string> {
  const mode = config.get().proxyMode
  if (mode === 'off') return ''
  if (mode === 'custom') return config.customProxy()

  try {
    const raw = await session.defaultSession.resolveProxy(PROXY_RESOLVE_TARGET)
    return parseChromiumProxyResult(raw)
  } catch {
    return ''
  }
}

export async function resolveRuntimeProxyRedacted(config: ConfigStore): Promise<string> {
  return redactProxy(await resolveRuntimeProxy(config))
}
