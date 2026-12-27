/**
 * 工作台专用读写工具的核心实现（零外部依赖，便于独立单测）。
 *
 * 安全边界：
 *   1. 只允许访问当前绑定库根（getRoot()）下的三大板块：素材 / 文案 / 写作。
 *   2. 读（list / search / read / snapshots）覆盖全部三大板块，方便助手参考素材与跨区查阅。
 *   3. 写（write / mkdir / rename / delete / snapshot_restore）硬锁定在预设指定的 writeAreas
 *      （如文案助手为 ['文案', '素材']，写作助手为 ['写作']），越界直接抛错拒绝。
 *   4. AI 覆盖已有文件前，强制调用 snapshotFile() 拍一张即时快照（不受 5 分钟自动快照冷却限制），
 *      确保每次 AI 改稿都能在「历史版本 ▾」里一键恢复，且恢复前还会再拍一份实现反悔可逆。
 */
import { mkdir, readFile, stat } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, relative, resolve } from 'node:path'
import { isEbookName } from './ebook.js'
import { exportSpeechToVault, readPublicSpeechSettings } from './speech-host.js'
import { LIBRARY_NAMES, SCRATCH_DIR, ensureLibraries, ensureScratchDirs, insideLibraries, insideScratch, listLibraries, requireInside, requireInsideScratch, scratchAreaOf } from './libraries.js'
import { isMaterialGroupName } from './material-groups.js'
import {
  deleteToTrash,
  listSnapshots,
  listTree,
  makeDir,
  moveEntry,
  readText,
  renameEntry,
  restoreSnapshot,
  safeResolve,
  searchTree,
  snapshotFile,
  writeText,
} from './vault.js'

const VALID_WRITE_AREAS = new Set(['素材', '写作'])
const TEXT_MAX_BYTES = 5 * 1024 * 1024

function normalizeSlash(p) {
  return String(p || '').replaceAll('\\', '/').replace(/\/+/g, '/').replace(/^\/+|\/+$/g, '')
}

function isWinDrivePath(p) {
  return /^[A-Za-z]:[\\/]/.test(String(p || ''))
}

function resolveWriteAreas(options = {}) {
  const list = Array.isArray(options.writeAreas)
    ? options.writeAreas
    : (typeof options.writeArea === 'string' && options.writeArea.trim() !== '' ? [options.writeArea] : [])
  const clean = [...new Set(list.map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean))]
  if (clean.length === 0 || clean.some((x) => !VALID_WRITE_AREAS.has(x))) {
    throw new Error(`dsh-doclib/tools 需要合法的 writeAreas（「素材」/「写作」），当前收到：${JSON.stringify(list)}`)
  }
  return clean
}

/**
 * 把模型传入的路径统一成库内相对路径（`/` 分隔）。
 * 若传入了绝对路径且在库根之外，直接拒绝。
 */
export function normalizeToolPath(root, rawPath, options = {}) {
  const allowRoot = Boolean(options.allowRoot)
  const raw = typeof rawPath === 'string' ? rawPath.trim() : ''
  if (raw === '' || raw === '.' || raw === './' || raw === '/') {
    if (allowRoot) return ''
    throw new Error('路径不能为空')
  }

  let rel = raw
  if (isAbsolute(raw) || isWinDrivePath(raw)) {
    const absRoot = resolve(root)
    const absTarget = resolve(raw)
    const sameCase = process.platform === 'win32' || isWinDrivePath(raw) || isWinDrivePath(root)
    const r = sameCase ? absRoot.toLowerCase() : absRoot
    const t = sameCase ? absTarget.toLowerCase() : absTarget
    if (t === r) {
      if (allowRoot) return ''
      throw new Error('不能直接操作库根目录')
    }
    const prefix = r.endsWith('/') || r.endsWith('\\') ? r : r + (isWinDrivePath(root) ? '\\' : '/')
    if (!t.startsWith(prefix)) {
      throw new Error(`拒绝访问：路径超出当前绑定工作区范围（${raw}）`)
    }
    rel = relative(absRoot, absTarget)
  }

  rel = normalizeSlash(rel.replace(/^\.\//, ''))
  if (rel === '') {
    if (allowRoot) return ''
    throw new Error('路径不能为空')
  }

  const trimmed = rel.trim().replaceAll('\\', '/').replace(/^\/+|\/+$/g, '')
  if (trimmed === SCRATCH_DIR && options.allowScratchRoot) return SCRATCH_DIR
  if (insideScratch(trimmed)) return requireInsideScratch(trimmed, '路径')
  return requireInside(rel, '路径')
}

export function assertReadablePath(root, rawPath, options = {}) {
  const rel = normalizeToolPath(root, rawPath, options)
  if (rel === '' && options.allowRoot) return ''
  if (rel === SCRATCH_DIR && options.allowScratchRoot) return SCRATCH_DIR
  if (insideScratch(rel)) return rel
  if (!insideLibraries(rel)) {
    throw new Error(`拒绝访问：只允许读取工作区「素材 / 写作」或暂存目录「.scratch」内的文件（收到：${rel}）`)
  }
  return rel
}

export function assertWritablePath(root, rawPath, writeAreas, options = {}) {
  const areas = Array.isArray(writeAreas) ? writeAreas : [writeAreas]
  const areaLabel = areas.join(' / ')
  const rel = normalizeToolPath(root, rawPath, { allowRoot: false })
  const parts = rel.split('/')
  if (parts[0] === SCRATCH_DIR) {
    const scratchArea = scratchAreaOf(rel)
    if (!scratchArea || !areas.includes(scratchArea)) {
      throw new Error(`权限拒绝：当前助手仅允许修改「${areaLabel}」区及暂存目录「${SCRATCH_DIR}/${areaLabel}」，禁止修改「${rel}」`)
    }
    if (!options.allowAreaRoot && parts.length === 2) {
      throw new Error(`不能直接覆盖或删除「${SCRATCH_DIR}/${scratchArea}」暂存根目录`)
    }
    return rel
  }
  const area = parts[0]
  if (!areas.includes(area)) {
    throw new Error(`权限拒绝：当前助手仅允许修改「${areaLabel}」区，禁止修改「${area || rel}」区`)
  }
  if (!options.allowAreaRoot && rel === area) {
    throw new Error(`不能直接覆盖或删除「${area}」板块根目录`)
  }
  if (options.protectMaterialGroups && area === '素材' && parts.length === 2 && isMaterialGroupName(parts[1])) {
    throw new Error(`不能重命名或删除素材库固定分类目录「${rel}」`)
  }
  if (options.protectMaterialGroups && rel === '素材/图片/插入图片') {
    throw new Error(`不能重命名、移动或删除插件自动维护的插入图片目录「${rel}」（修改或移动会导致笔记中的配图断链）`)
  }
  if (options.protectMaterialGroups && area === '写作' && parts.length === 4 && parts[2] === '设定' && ['大纲', '背景', '备忘'].includes(parts[3])) {
    throw new Error(`不能重命名、移动或删除固定设定组「${rel}」`)
  }
  if (
    options.protectMaterialGroups
    && area === '写作'
    && parts.length === 5
    && parts[2] === '设定'
    && (
      (parts[3] === '大纲' && ['定位.md', '故事梗概.md', '卷纲.md', '章纲.md', '伏笔.md'].includes(parts[4]))
      || (parts[3] === '备忘' && ['想法.md', '考据.md'].includes(parts[4]))
    )
  ) {
    throw new Error(`不能重命名、移动或删除固定设定文件「${rel}」`)
  }
  return rel
}

async function resolveActiveRoot(getRootFn) {
  const root = await getRootFn()
  if (typeof root !== 'string' || root.trim() === '') {
    throw new Error('工作台尚未绑定工作区目录，请先在「工作台」页面右上角选择工作区文件夹。')
  }
  await ensureLibraries(root)
  await ensureScratchDirs(root)
  return root
}

function summarizeTree(nodes, depth = 0, maxDepth = 4, prefix = '') {
  const list = Array.isArray(nodes) ? nodes : (Array.isArray(nodes && nodes.tree) ? nodes.tree : [])
  const out = []
  for (const node of list) {
    const fullPath = prefix ? `${prefix}/${node.path}` : node.path
    out.push({
      name: node.name,
      path: fullPath,
      type: node.type,
      ...(typeof node.size === 'number' ? { size: node.size } : {}),
    })
    if (node.type === 'dir' && Array.isArray(node.children) && depth < maxDepth) {
      out.push(...summarizeTree(node.children, depth + 1, maxDepth, prefix))
    }
  }
  return out
}

export function createDoclibToolSpecs(options = {}) {
  const writeAreas = resolveWriteAreas(options)
  const areaLabel = writeAreas.join(' / ')
  const areaPrefixHint = writeAreas.map((a) => `"${a}/..." 或 "${SCRATCH_DIR}/${a}/..."`).join(' / ')
  const getRootFn = options.getRoot || (() => import('./vault.js').then((m) => m.getRoot()))

  return [
    {
      name: 'doclib_list',
      description: '列出工作台工作区（素材 / 写作）及助手暂存目录（.scratch/素材|写作）内的文件夹与文件。不传 path 时返回两个板块根目录。',
      parameters: {
        path: { type: 'string', description: '可选，库内相对路径，如 "素材"、"素材/笔记"、"素材/文案"、"写作/小说名"。留空表示列出两大板块。' },
        maxDepth: { type: 'number', description: '可选，展开层级深度（默认 3，最大 6）。' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute(args = {}) {
        const root = await resolveActiveRoot(getRootFn)
        const rel = assertReadablePath(root, args.path || '', { allowRoot: true, allowScratchRoot: true })
        if (rel === '') {
          const info = await listLibraries(root)
          return JSON.stringify({ root, libraries: Array.isArray(info && info.libs) ? info.libs : info }, null, 2)
        }
        if (rel === SCRATCH_DIR) {
          return JSON.stringify({
            path: SCRATCH_DIR,
            items: LIBRARY_NAMES.map((name) => ({ type: 'dir', name, path: `${SCRATCH_DIR}/${name}` })),
          }, null, 2)
        }
        const targetAbs = safeResolve(root, rel)
        const res = await listTree(targetAbs, 'name', rel)
        const depth = typeof args.maxDepth === 'number' && args.maxDepth > 0 ? Math.min(6, Math.floor(args.maxDepth)) : 3
        const items = summarizeTree(res && res.tree, 0, depth, rel)
        return JSON.stringify({ dir: rel, count: items.length, items }, null, 2)
      },
    },
    {
      name: 'doclib_search',
      description: '在工作台工作区（素材 / 写作）按关键词搜索文件名与正文内容。',
      parameters: {
        query: { type: 'string', required: true, description: '要搜索的关键词' },
        area: { type: 'string', description: '可选，限定搜索板块："素材" 或 "写作"' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute(args) {
        const root = await resolveActiveRoot(getRootFn)
        const q = typeof args.query === 'string' ? args.query.trim() : ''
        if (!q) throw new Error('搜索关键词不能为空')
        const area = typeof args.area === 'string' ? args.area.trim() : ''
        if (area && !['素材', '写作'].includes(area)) {
          throw new Error('area 只能是 "素材" 或 "写作"')
        }
        const hits = await searchTree(root, q)
        const rows = Array.isArray(hits && hits.items)
          ? hits.items
          : (Array.isArray(hits && hits.results) ? hits.results : (Array.isArray(hits) ? hits : []))
        const filtered = rows.filter((row) => {
          if (!row || !insideLibraries(row.path)) return false
          if (area && row.path !== area && !row.path.startsWith(area + '/')) return false
          return true
        })
        return JSON.stringify({ query: q, area: area || '全部', count: filtered.length, items: filtered }, null, 2)
      },
    },
    {
      name: 'doclib_read',
      description: '读取工作台工作区（素材 / 写作）内的文本、Markdown 或电子书文件内容。',
      parameters: {
        path: { type: 'string', required: true, description: '库内相对路径，如 "素材/笔记/大纲.md" 或 "写作/某项目/正文/第1章.md"' },
        startLine: { type: 'number', description: '可选，从第几行开始读取（1 开始）' },
        endLine: { type: 'number', description: '可选，读取到第几行结束' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute(args) {
        const root = await resolveActiveRoot(getRootFn)
        const rel = assertReadablePath(root, args.path)
        // 助手没有「翻页」这回事：paged:false 表示要整篇正文。
        // 阅读界面为了不卡会一次只发一章，助手必须拿到全文，否则会以为书是空的。
        const data = await readText(root, rel, { paged: false })
        let text = data.text || ''
        const lines = text.split(/\r?\n/)
        const totalLines = lines.length
        const hasRange = typeof args.startLine === 'number' || typeof args.endLine === 'number'
        if (hasRange) {
          const s = typeof args.startLine === 'number' && args.startLine >= 1 ? Math.floor(args.startLine) : 1
          const e = typeof args.endLine === 'number' && args.endLine >= s ? Math.floor(args.endLine) : totalLines
          text = lines.slice(s - 1, e).join('\n')
        }
        return JSON.stringify({
          path: rel,
          size: data.size,
          mtime: data.mtime,
          totalLines,
          readOnly: Boolean(data.readOnly),
          text,
        }, null, 2)
      },
    },
    {
      name: 'doclib_write',
      description: `写入或更新「${areaLabel}」区或暂存目录「${SCRATCH_DIR}/${areaLabel}」内的文本/Markdown 文件。正式产物写入「${areaLabel}/」，过程草稿、临时脚本与中间产物写入「${SCRATCH_DIR}/${areaLabel}/」。覆盖已有文件前会自动拍摄即时快照。`,
      parameters: {
        path: { type: 'string', required: true, description: `目标文件路径，必须位于 ${areaPrefixHint} 下` },
        content: { type: 'string', required: true, description: '要写入的完整文本内容' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute(args) {
        const root = await resolveActiveRoot(getRootFn)
        const rel = assertWritablePath(root, args.path, writeAreas)
        if (isEbookName(rel)) throw new Error('电子书是只读格式，不能直接编辑')
        if (typeof args.content !== 'string') throw new Error('content 必须是字符串')
        if (args.content.length > TEXT_MAX_BYTES) throw new Error('内容超过 5MB 上限')

        const absolute = safeResolve(root, rel)
        await mkdir(dirname(absolute), { recursive: true })

        let snapshotTaken = null
        let existed = false
        try {
          const info = await stat(absolute)
          if (info.isFile()) {
            existed = true
            const prev = await readFile(absolute, 'utf8').catch(() => null)
            if (prev === args.content) {
              return JSON.stringify({ ok: true, path: rel, unchanged: true, mtime: info.mtimeMs, size: info.size }, null, 2)
            }
            if (info.size > 0) {
              const snap = await snapshotFile(root, rel)
              snapshotTaken = snap.name
            }
          }
        } catch {
          /* 新建文件：无需写前快照 */
        }

        const res = await writeText(root, rel, args.content)
        return JSON.stringify({
          ok: true,
          path: rel,
          created: !existed,
          snapshotTaken,
          mtime: res.mtime,
          size: res.size,
        }, null, 2)
      },
    },
    {
      name: 'doclib_mkdir',
      description: `在「${areaLabel}」区内新建文件夹。`,
      parameters: {
        path: { type: 'string', required: true, description: `要创建的目录路径，必须位于 ${areaPrefixHint} 下` },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute(args) {
        const root = await resolveActiveRoot(getRootFn)
        const rel = assertWritablePath(root, args.path, writeAreas)
        await makeDir(root, rel)
        return JSON.stringify({ ok: true, path: rel }, null, 2)
      },
    },
    {
      name: 'doclib_rename',
      description: `重命名「${areaLabel}」区内的文件或文件夹（同目录内）。`,
      parameters: {
        path: { type: 'string', required: true, description: `原文件或目录路径，必须位于 ${areaPrefixHint} 下` },
        name: { type: 'string', required: true, description: '新名称（不含路径分隔符）' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute(args) {
        const root = await resolveActiveRoot(getRootFn)
        const rel = assertWritablePath(root, args.path, writeAreas, { protectMaterialGroups: true })
        const res = await renameEntry(root, rel, args.name)
        return JSON.stringify({ ok: true, ...res }, null, 2)
      },
    },
    {
      name: 'doclib_move',
      description: `将「${areaLabel}」区或暂存目录「${SCRATCH_DIR}/${areaLabel}」内的文件或文件夹移动到同权限区内的目标目录（禁止移动或改动素材区五个固定分类文件夹本身）。`,
      parameters: {
        path: { type: 'string', required: true, description: `原文件或目录路径，必须位于 ${areaPrefixHint} 下` },
        targetDir: { type: 'string', required: true, description: `目标文件夹路径，必须位于 ${areaPrefixHint} 下（如 "素材/图片" 或 "文案/公众号"）` },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute(args) {
        const root = await resolveActiveRoot(getRootFn)
        const srcRel = assertWritablePath(root, args.path, writeAreas, { protectMaterialGroups: true })
        const destRel = assertWritablePath(root, args.targetDir, writeAreas, { allowAreaRoot: true })
        const res = await moveEntry(root, srcRel, destRel)
        return JSON.stringify({ ok: true, ...res }, null, 2)
      },
    },
    {
      name: 'doclib_delete',
      description: `将「${areaLabel}」区内的文件或文件夹移入工作区回收站（.trash），不会永久删除。`,
      parameters: {
        path: { type: 'string', required: true, description: `要删除的路径，必须位于 ${areaPrefixHint} 下` },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute(args) {
        const root = await resolveActiveRoot(getRootFn)
        const rel = assertWritablePath(root, args.path, writeAreas, { protectMaterialGroups: true })
        const res = await deleteToTrash(root, rel)
        return JSON.stringify({ ok: true, path: rel, ...res }, null, 2)
      },
    },
    {
      name: 'doclib_snapshots',
      description: '列出工作台内某个文件的历史快照（按最新在前排序），便于查看或回滚。',
      parameters: {
        path: { type: 'string', required: true, description: '库内文件相对路径' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute(args) {
        const root = await resolveActiveRoot(getRootFn)
        const rel = assertReadablePath(root, args.path)
        const res = await listSnapshots(root, rel)
        return JSON.stringify({ path: rel, ...res }, null, 2)
      },
    },
    {
      name: 'doclib_snapshot_restore',
      description: `用指定历史快照恢复「${areaLabel}」区内的文件（恢复前会自动给当前内容再拍一份快照，支持反悔切回）。`,
      parameters: {
        path: { type: 'string', required: true, description: `目标文件路径，必须位于 ${areaPrefixHint} 下` },
        snapshotName: { type: 'string', required: true, description: '由 doclib_snapshots 返回的快照文件名' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute(args) {
        const root = await resolveActiveRoot(getRootFn)
        const rel = assertWritablePath(root, args.path, writeAreas)
        const res = await restoreSnapshot(root, rel, args.snapshotName)
        return JSON.stringify({ ok: true, path: rel, restoredFrom: args.snapshotName, ...res }, null, 2)
      },
    },
    {
      name: 'doclib_tts_voices',
      description: '查询工作台内置「配音台」当前已就绪的语音合成渠道（DSH 原生 / 小米 MiMo / 豆包语音，已自动复用 DSH 与配音台现成密钥）、默认阅读音色及全部可用发音人列表。在给文档或文案配音前可调用本工具查看可用音色。',
      parameters: {
        provider: { type: 'string', description: '可选，按渠道过滤："dsh" | "xiaomi" | "doubao"；留空返回所有已就绪渠道的音色。' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute(args = {}) {
        const pub = await readPublicSpeechSettings()
        const filterProv = typeof args.provider === 'string' ? args.provider.trim().toLowerCase() : ''
        const readyProviders = Object.values(pub.providersStatus || {})
          .filter((p) => p && p.ready)
          .map((p) => ({ id: p.id, name: p.name, keySource: p.keySource }))
        const voices = (Array.isArray(pub.availableVoices) ? pub.availableVoices : [])
          .filter((v) => v && v.ready && (!filterProv || v.provider === filterProv))
          .map((v) => ({ key: v.key, provider: v.provider, providerName: v.providerName, voice: v.voice, label: v.label }))
        return JSON.stringify({
          ok: true,
          effectiveReadingVoice: pub.effectiveReadingVoice,
          readyProviders,
          count: voices.length,
          voices,
        }, null, 2)
      },
    },
    ...(writeAreas.includes('素材')
      ? [
          {
            name: 'doclib_tts_dub',
            description: '优先调用工作台内置「配音台」现成引擎与密钥（DSH 原生 / 小米 MiMo / 豆包语音），将素材库内的文档（笔记/文案）或指定文本合成为完整配音音频并保存到 素材/音频/（长文自动切段拼接）。当用户要求给素材、文案、笔记配音或转成朗读音频时，必须优先调用本工具，无需索要已配置密钥或手写外部脚本。',
            parameters: {
              sourcePath: { type: 'string', description: '可选，要配音的库内文档相对路径，如 "素材/文案/口播稿.md" 或 "素材/笔记/摘要.md"（与 text 二选一）' },
              text: { type: 'string', description: '可选，直接传入要合成配音的文本内容（与 sourcePath 二选一；同时传入时优先使用 text）' },
              voiceKey: { type: 'string', description: '可选，音色键（来自 doclib_tts_voices，如 "xiaomi:冰糖"、"doubao:zh_female_vv_uranus_bigtts"、"dsh:stella"）。留空默认使用配音台「阅读音色」。' },
              provider: { type: 'string', description: '可选，渠道标识："dsh" | "xiaomi" | "doubao"（未传 voiceKey 时生效）' },
              voice: { type: 'string', description: '可选，指定该渠道下的音色名或 ID（未传 voiceKey 时生效）' },
              title: { type: 'string', description: '可选，导出音频文件名标题前缀（默认取源文档标题），自动保存到 素材/音频/' },
              outputPath: { type: 'string', description: '可选，自定义输出相对路径（必须位于 "素材/音频/..." 或 ".scratch/素材/..." 下）' },
            },
            output: {
              schema: { type: 'string' },
              render: (_args, value) => [{ type: 'text', text: value }],
            },
            async execute(args = {}) {
              const root = await resolveActiveRoot(getRootFn)
              let rawText = typeof args.text === 'string' ? args.text.trim() : ''
              let srcRel = ''
              if (!rawText) {
                if (typeof args.sourcePath !== 'string' || !args.sourcePath.trim()) {
                  throw new Error('请提供 sourcePath（库内文档路径）或 text（要配音的文本）')
                }
                srcRel = assertReadablePath(root, args.sourcePath)
                const docData = await readText(root, srcRel, { paged: false })
                rawText = (docData && docData.text) || ''
              }
              if (!rawText.trim()) throw new Error('目标文档或文本为空，无法生成配音')
              const fallbackTitle = srcRel
                ? basename(srcRel, extname(srcRel)) || '配音音频'
                : '配音音频'
              const useTitle = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : fallbackTitle
              const outRel = typeof args.outputPath === 'string' && args.outputPath.trim()
                ? assertWritablePath(root, args.outputPath, writeAreas)
                : ''
              const result = await exportSpeechToVault(root, {
                text: rawText,
                title: useTitle,
                provider: typeof args.provider === 'string' ? args.provider.trim() : undefined,
                voice: typeof args.voice === 'string' ? args.voice.trim() : undefined,
                voiceKey: typeof args.voiceKey === 'string' ? args.voiceKey.trim() : undefined,
                outputPath: outRel || undefined,
              })
              return JSON.stringify({
                ...result,
                ...(srcRel ? { sourcePath: srcRel } : {}),
              }, null, 2)
            },
          },
        ]
      : []),
  ]
}
