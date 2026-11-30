/**
 * Cordis 子插件入口（dsh-doclib/tools）：
 * 在各助手预设作用域（agent.ctx）下注册工作台专用读写工具，
 * 替代通用的 tool-fs / tool-fs-search / tool-pwsh / tool-bash。
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import { createDoclibToolSpecs } from './tools-core.js'

export const name = 'doclib-tools'
export const inject = ['tools']

export function apply(ctx, config = {}) {
  const specs = createDoclibToolSpecs({
    writeArea: config && typeof config.writeArea === 'string' ? config.writeArea : undefined,
    writeAreas: config && Array.isArray(config.writeAreas) ? config.writeAreas : undefined,
  })
  for (const spec of specs) {
    ctx.tools.register(defineTool(spec))
  }
}
