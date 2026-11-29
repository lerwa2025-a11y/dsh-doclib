/**
 * dsh-notes / 资料库 的数据目录定位。
 *
 * 为什么数据不放插件包里：
 *   插件本体装在 node_modules，卸载或更新时会被整体替换，
 *   数据放那里等于每次升级清空。所以统一落在 $DSH_HOME/dsh-notes/。
 *
 * 目录内容（由各模块各自维护）：
 *   vault.json            库根路径            vault.js
 *   order.json            目录树自定义排序     vault.js
 *   reader-settings.json  阅读偏好            reader-settings.js
 *   ebook-cache/          电子书解包缓存       ebook.js
 *
 * 注：便签（notes.json）已于 2026-11-04 随便签功能整体移除，
 *     本文件仅保留 dataDir()。
 */
import { mkdirSync } from 'node:fs'
import { readdir, unlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const APP_DIR_NAME = 'dsh-notes'

/**
 * DSH 家目录。优先环境变量（DSH 启动时会注入），
 * 回落 ~/.dsh（与 DSH 自身的默认一致）。
 */
function dshHome() {
  const fromEnv = process.env.DSH_HOME
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') return fromEnv.trim()
  return join(homedir(), '.dsh')
}

/**
 * 插件数据目录绝对路径。**每次调用都会确保目录存在**——
 * 因为首次使用时各模块可能直接往里写文件。
 */
export function dataDir() {
  const dir = join(dshHome(), APP_DIR_NAME)
  mkdirSync(dir, { recursive: true })
  return dir
}

/**
 * 启动时清理数据目录内残留的 *.tmp 临时文件（原子写被强杀时可能残留）。
 * 静默忽略单文件删除失败，不影响主流程。
 */
export async function cleanTempFiles() {
  try {
    const dir = dataDir()
    const names = await readdir(dir)
    let removed = 0
    for (const name of names) {
      if (!name.endsWith('.tmp')) continue
      try {
        await unlink(join(dir, name))
        removed += 1
      } catch {
        /* 可能正被占用或已删 */
      }
    }
    return { removed }
  } catch {
    return { removed: 0 }
  }
}
