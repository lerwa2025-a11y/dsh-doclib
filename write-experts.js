/**
 * 创作控制台「AGENT 配置」持久化模块（Host 侧，支持 写作 / 素材 双板块通用）。
 *
 * 设计原则：
 *   1. 按板块隔离：
 *      · write（写作区）：仅加载 skills/write 与 skills/write-agents；
 *      · vault（素材区）：仅加载 skills/vault 与 skills/vault-agents（全局技能按需导入至扩展技能目录）。
 *   2. 技能对象附带完整 SKILL.md 文本（content），供面板直接点击「预览」查看写法。
 *   3. 预设提示词（Persona）与挂载技能（Skills）彻底分离：
 *      · 各板块主控（lead）的预设提示词与挂载工具直接读写 cordis.patch.yml 对应预设；
 *      · 子智能体的预设提示词与挂载技能保存在 dataDir()/write-experts.json，下轮派发即时生效。
 */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { cp, mkdir, readdir, readFile, rename, stat, writeFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dataDir } from './store.js'
import { shapeCatalog } from './skills-list.js'

const PLUGIN_ROOT = dirname(fileURLToPath(import.meta.url))
const META_FILE = 'write-experts.json'
const PATCH_FILE = join(PLUGIN_ROOT, 'cordis.patch.yml')
const requireFromHere = createRequire(import.meta.url)

const VALID_BOARDS = new Set(['write', 'vault'])

function normBoard(raw) {
  const b = typeof raw === 'string' ? raw.trim().toLowerCase() : 'write'
  if (b === 'copy') return 'vault'
  return VALID_BOARDS.has(b) ? b : 'write'
}

export const BOARD_TOOL_CATALOG = [
  { id: 'doclib-tools', label: '工作区专用读写 (doclib_*)', desc: '只读全库、硬锁定仅写当前板块（带即时快照）' },
  { id: 'tool-goal', label: '目标追踪 (tool-goal)', desc: '长任务阶段目标追踪' },
  { id: 'tool-web', label: '联网搜索与读取 (tool-web)', desc: '联网查资料与读取网页' },
  { id: 'tool-session-query', label: '会话历史查询 (session-query)', desc: '查阅工作台历史会话记录' },
  { id: 'tool-fs', label: '通用文件读写 (tool-fs)', desc: '通用磁盘读写（默认开启）' },
  { id: 'tool-fs-search', label: '通用文件搜索 (tool-fs-search)', desc: '通用文件搜索（默认开启）' },
  { id: 'tool-pwsh', label: '本机终端 (tool-pwsh / tool-bash)', desc: '可执行本机命令或拉起浏览器（默认开启）' },
]

/*
 * 2026-12-13 大王要求：「控制台的所有助手预设工具都设置为默认全部开启」——
 * 三个板块不再各自裁剪工具清单，一律等于工具目录全量。
 * 板块之间剩下的差异只有 persona / 写入边界 / 挂载技能目录。
 */
export const ALL_BOARD_TOOLS = BOARD_TOOL_CATALOG.map((item) => item.id)

export const DEFAULT_TOOLS_BY_BOARD = {
  write: [...ALL_BOARD_TOOLS],
  vault: [...ALL_BOARD_TOOLS],
}

const FACTORY_PERSONAS_FILE = join(PLUGIN_ROOT, 'factory-personas.json')
const FACTORY_LEAD_PERSONAS_BY_BOARD = (() => {
  try {
    const raw = JSON.parse(readFileSync(FACTORY_PERSONAS_FILE, 'utf8'))
    if (raw && typeof raw === 'object') return raw
  } catch {}
  return { write: '', vault: '' }
})()

function toolYamlSnippetsFor(board) {
  const writeArea = normBoard(board) === 'vault' ? '素材' : '写作'
  return {
    'doclib-tools': `              - id: doclib-tools
                name: dsh-doclib/tools
                config:
                  writeAreas:
                    - ${writeArea}`,
    'tool-goal': `              - id: tool-goal
                name: '@deepseek-ai/dsh-tool-goal'`,
    'tool-web': `              - id: tool-web
                name: '@deepseek-ai/dsh-tool-web'
                config:
                  fetch: true
                  searchTimeoutMs: 60000`,
    'tool-session-query': `              - id: tool-session-query
                name: '@deepseek-ai/dsh-tool-session-query'`,
    'tool-fs': `              - id: tool-fs
                name: '@deepseek-ai/dsh-tool-fs'`,
    'tool-fs-search': `              - id: tool-fs-search
                name: '@deepseek-ai/dsh-tool-fs-search'
                config:
                  sampleOverCapGlobResults: false`,
    'tool-pwsh': `              - id: tool-pwsh
                name: '@deepseek-ai/dsh-tool-pwsh'
                disabled: !!js process.platform !== 'win32'`,
    'tool-bash': `              - id: tool-bash
                name: '@deepseek-ai/dsh-tool-bash'
                disabled: !!js process.platform === 'win32'`,
  }
}

const BOARD_LEAD_META = {
  write: {
    presetId: 'preset-write-assistant',
    defaultName: '写作助手',
    defaultRole: '长篇主笔 · 设定人物与正文创作（DSH 预设）',
  },
  vault: {
    presetId: 'preset-material-assistant',
    defaultName: '素材助手',
    defaultRole: '素材归档 · 文案创作润色 · 多模态生成 · 资料搜集（DSH 预设）',
  },
}

function sanitizeId(raw) {
  const s = String(raw || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
  if (!s) throw new Error('Agent ID 不能为空（仅支持字母、数字、短横线或下划线）')
  if (s === '.' || s === '..' || s.includes('..')) throw new Error('非法的 Agent ID')
  return s
}

function metaPath() {
  return join(dataDir(), META_FILE)
}

async function readAllMeta() {
  try {
    const raw = JSON.parse(await readFile(metaPath(), 'utf8'))
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      if (raw.boards && typeof raw.boards === 'object') return raw
      /* 兼容旧版顶层 overrides/custom（默认归属 write） */
      return {
        boards: {
          write: {
            overrides: raw.overrides && typeof raw.overrides === 'object' ? raw.overrides : {},
            custom: Array.isArray(raw.custom) ? raw.custom : [],
          },
          vault: { overrides: {}, custom: [] },
        },
      }
    }
  } catch {}
  return {
    boards: {
      write: { overrides: {}, custom: [] },
      vault: { overrides: {}, custom: [] },
    },
  }
}

function boardMetaOf(all, board) {
  if (!all.boards || typeof all.boards !== 'object') all.boards = {}
  if (!all.boards[board] || typeof all.boards[board] !== 'object') {
    all.boards[board] = { overrides: {}, custom: [], importedSkills: [] }
  }
  const bm = all.boards[board]
  if (!bm.overrides || typeof bm.overrides !== 'object') bm.overrides = {}
  if (!Array.isArray(bm.custom)) bm.custom = []
  if (!Array.isArray(bm.importedSkills)) bm.importedSkills = []
  return bm
}

async function writeAllMeta(all) {
  const file = metaPath()
  await mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`
  await writeFile(tmp, JSON.stringify(all, null, 2), 'utf8')
  await rename(tmp, file)
}

function extractPresetRange(yml, presetId) {
  const marker = `        - id: ${presetId}`
  const sIdx = yml.indexOf(marker)
  if (sIdx < 0) return null
  const nextPreset = yml.indexOf('\n        - id: preset-', sIdx + marker.length)
  const nextComment = yml.indexOf('\n        # ── ', sIdx + marker.length)
  let eIdx = yml.length
  if (nextPreset >= 0 && nextPreset < eIdx) eIdx = nextPreset
  if (nextComment >= 0 && nextComment < eIdx) eIdx = nextComment
  return { sIdx, eIdx }
}

function parsePresetBlock(ymlRaw, board) {
  const leadMeta = BOARD_LEAD_META[board]
  const yml = String(ymlRaw || '').replace(/\r\n/g, '\n')
  const range = extractPresetRange(yml, leadMeta.presetId)
  if (!range) return { persona: '', tools: [], includeDefaultRoots: false }
  const block = yml.slice(range.sIdx, range.eIdx)
  let persona = ''
  const pStart = block.indexOf('                  prefix: |-')
  if (pStart >= 0) {
    const afterPrefix = block.indexOf('\n', pStart) + 1
    const pEnd = block.indexOf('\n              - id: ', afterPrefix)
    const rawLines = (pEnd >= 0 ? block.slice(afterPrefix, pEnd) : block.slice(afterPrefix)).split('\n')
    persona = rawLines.map((line) => (line.startsWith('                    ') ? line.slice(20) : line.trimEnd())).join('\n').trim()
  }
  const tools = []
  for (const item of BOARD_TOOL_CATALOG) {
    if (block.includes('              - id: ' + item.id + '\n')) tools.push(item.id)
  }
  const mcpIds = []
  const mcpRe = /              - id: (mcp-[^\s]+)\n                name: '@deepseek-ai\/dsh-mcp-client'/g
  let mm
  while ((mm = mcpRe.exec(block)) !== null) mcpIds.push(mm[1])
  const includeDefaultRoots = !/includeDefaultRoots:\s*false/.test(block)
  return { persona, tools, mcpIds, includeDefaultRoots }
}

const STARTUP_PRESETS = (() => {
  const out = {}
  let yml = ''
  try { yml = readFileSync(PATCH_FILE, 'utf8') } catch {}
  for (const b of VALID_BOARDS) out[b] = parsePresetBlock(yml, b)
  return out
})()

async function readPresetFromPatch(board) {
  try { return parsePresetBlock(await readFile(PATCH_FILE, 'utf8'), board) }
  catch { return { persona: '', tools: [], includeDefaultRoots: false } }
}

function isPatchRestartPending(board, current) {
  const base = STARTUP_PRESETS[board]
  if (!base) return false
  if (current.persona !== base.persona || current.tools.length !== base.tools.length) return true
  return current.tools.some((id, idx) => id !== base.tools[idx])
}

async function anyBoardRestartPending() {
  try {
    const yml = await readFile(PATCH_FILE, 'utf8')
    for (const b of VALID_BOARDS) { if (isPatchRestartPending(b, parsePresetBlock(yml, b))) return true }
  } catch {}
  return false
}

/* ── cordis.patch.yml 写回安全闸（2026-12-09 第四条加固）──────────────────
 *
 * 控制台「AGENT 配置」会直接覆盖这份 yml，写坏了 DSH 可能起不来。
 * 因此每次写盘：
 *   1) 先把当前内容整份备份到 dataDir()/patch-backups/（只留最近 10 份）；
 *   2) 写完立刻自检 —— 三个预设节点必须都还在，且三个板块都能解析出
 *      prefix / 工具清单 / MCP 清单；
 *   3) 任何一项不过 → 用刚那份备份原地回滚，并抛错让界面显示原因。
 */
const PATCH_BACKUP_DIR_NAME = 'patch-backups'
const PATCH_BACKUP_KEEP = 10

function patchBackupDir() {
  return join(dataDir(), PATCH_BACKUP_DIR_NAME)
}

function backupStamp() {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

/** 备份当前 yml，返回备份文件绝对路径（失败返回 ''，不阻断写盘）。 */
async function backupPatchFile(rawYml) {
  try {
    const dir = patchBackupDir()
    await mkdir(dir, { recursive: true })
    const file = join(dir, `cordis.patch.yml-${backupStamp()}-${process.pid}.bak`)
    await writeFile(file, rawYml, 'utf8')
    /* 只留最近 PATCH_BACKUP_KEEP 份，避免无限增长 */
    try {
      const names = (await readdir(dir)).filter((n) => n.endsWith('.bak')).sort()
      for (const stale of names.slice(0, Math.max(0, names.length - PATCH_BACKUP_KEEP))) {
        try { await rm(join(dir, stale), { force: true }) } catch {}
      }
    } catch {}
    return file
  } catch {
    return ''
  }
}

/**
 * 写后自检。返回 null 表示通过；返回字符串表示失败原因。
 * 只做「结构是否完好」的判断，不判断内容是否符合用户预期。
 */
function verifyPatchFile(ymlRaw) {
  if (typeof ymlRaw !== 'string' || ymlRaw.trim() === '') return '写回后的 cordis.patch.yml 为空'
  const yml = ymlRaw.replace(/\r\n/g, '\n')
  for (const b of VALID_BOARDS) {
    const leadMeta = BOARD_LEAD_META[b]
    if (!leadMeta) continue
    const range = extractPresetRange(yml, leadMeta.presetId)
    if (!range) return `预设节点 ${leadMeta.presetId} 丢失`
    const block = yml.slice(range.sIdx, range.eIdx)
    if (block.indexOf('                  prefix: |-') < 0) {
      return `预设 ${leadMeta.presetId} 的 prefix 段落丢失`
    }
    if (block.indexOf('              - id: skill-filesystem') < 0) {
      return `预设 ${leadMeta.presetId} 的 skill-filesystem 段落丢失`
    }
    let parsed
    try { parsed = parsePresetBlock(yml, b) } catch (err) {
      return `预设 ${leadMeta.presetId} 解析失败：${err && err.message ? err.message : err}`
    }
    if (typeof parsed.persona !== 'string') return `预设 ${leadMeta.presetId} 的 persona 不是字符串`
    if (!Array.isArray(parsed.tools)) return `预设 ${leadMeta.presetId} 的工具清单不是数组`
  }
  return null
}

/** 列出备份（新的在前）。 */
export async function listPatchBackups() {
  try {
    const dir = patchBackupDir()
    const names = (await readdir(dir)).filter((n) => n.endsWith('.bak'))
    const rows = []
    for (const name of names) {
      const full = join(dir, name)
      let size = 0
      let mtimeMs = 0
      try {
        const st = await stat(full)
        size = st.size
        mtimeMs = st.mtimeMs
      } catch { continue }
      rows.push({ name, size, mtimeMs })
    }
    rows.sort((a, b) => b.mtimeMs - a.mtimeMs)
    return { dir, backups: rows.slice(0, PATCH_BACKUP_KEEP) }
  } catch {
    return { dir: patchBackupDir(), backups: [] }
  }
}

/**
 * 用某份备份还原 cordis.patch.yml。
 * 还原前先给当前内容也拍一份备份（万一用户点错了）。
 */
export async function restorePatchBackup(nameInput) {
  const name = typeof nameInput === 'string' ? nameInput.trim() : ''
  if (name === '' || name.includes('/') || name.includes('\\') || !name.endsWith('.bak')) {
    throw new Error('备份名不合法')
  }
  const full = join(patchBackupDir(), name)
  let backupRaw = ''
  try {
    backupRaw = await readFile(full, 'utf8')
  } catch {
    throw new Error('找不到这份备份：' + name)
  }
  const problem = verifyPatchFile(backupRaw)
  if (problem) throw new Error('这份备份本身已损坏，拒绝还原：' + problem)

  const currentRaw = await readFile(PATCH_FILE, 'utf8')
  await backupPatchFile(currentRaw)
  const eol = currentRaw.includes('\r\n') ? '\r\n' : '\n'
  const next = eol === '\r\n' ? backupRaw.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n') : backupRaw.replace(/\r\n/g, '\n')
  /* 原地写：cordis.patch.yml 在开发目录与运行目录之间是 pnpm 硬链接，
   * tmp+rename 会把链接替换成独立文件，两边从此分叉。必须 writeFile 保 inode。 */
  await writeFile(PATCH_FILE, next, 'utf8')
  return { ok: true, restoredFrom: name, restartRequired: true }
}

async function writePresetToPatch(board, { persona, tools }) {
  const leadMeta = BOARD_LEAD_META[board]
  const rawYml = await readFile(PATCH_FILE, 'utf8')
  const eol = rawYml.includes('\r\n') ? '\r\n' : '\n'
  const yml = rawYml.replace(/\r\n/g, '\n')
  const range = extractPresetRange(yml, leadMeta.presetId)
  if (!range) throw new Error('cordis.patch.yml 中未找到 ' + leadMeta.presetId + ' 节点')
  const block = yml.slice(range.sIdx, range.eIdx)
  const pStart = block.indexOf('                  prefix: |-')
  const pEnd = pStart >= 0 ? block.indexOf('\n              - id: ', pStart) : -1
  if (pStart < 0 || pEnd < 0) throw new Error('cordis.patch.yml 中未找到 ' + leadMeta.presetId + ' 的 prefix 段落')
  const skStart = block.indexOf('              - id: skill-filesystem')
  if (skStart < 0) throw new Error('cordis.patch.yml 中未找到 ' + leadMeta.presetId + ' 的 skill-filesystem 段落')
  const cleanLines = String(persona || '').replace(/\r\n/g, '\n').split('\n').map((l) => (l === '' ? '' : '                    ' + l))
  const nextPersonaBlock = '                  prefix: |-\n' + cleanLines.join('\n')
  const existingParsed = parsePresetBlock(yml, board)
  const effectiveTools = Array.isArray(tools) ? tools : existingParsed.tools
  const snippets = toolYamlSnippetsFor(board)
  const orderedIds = BOARD_TOOL_CATALOG.map((t) => t.id)
  const chosenSet = new Set(effectiveTools)
  const selectedIds = orderedIds.filter((id) => chosenSet.has(id) && Boolean(snippets[id]))
  if (selectedIds.includes('tool-pwsh')) { selectedIds.splice(selectedIds.indexOf('tool-pwsh') + 1, 0, 'tool-bash') }
  const toolsYaml = selectedIds.map((id) => snippets[id]).join('\n')
  const combinedTools = toolsYaml
  const nextBlock = block.slice(0, pStart) + nextPersonaBlock + '\n' + (combinedTools ? combinedTools + '\n' : '') + block.slice(skStart)
  const nextYml = yml.slice(0, range.sIdx) + nextBlock + yml.slice(range.eIdx)
  if (nextYml !== yml) {
    /* ① 先备份当前内容（写坏了有回滚点） */
    const backupFile = await backupPatchFile(rawYml)
    const payload = eol === '\r\n' ? nextYml.replace(/\n/g, '\r\n') : nextYml

    /* ② 自检在写盘前做：内容不过关就不落盘，避免把坏 yml 写进磁盘 */
    const problem = verifyPatchFile(nextYml)
    if (problem) {
      throw new Error('已取消写入并保留原配置：' + problem)
    }

    /* ③ 原地写：cordis.patch.yml 与运行目录是 pnpm 硬链接，tmp+rename 会断链，
     * 导致开发目录与运行目录的 yml 分叉。必须 writeFile 保 inode。 */
    try {
      await writeFile(PATCH_FILE, payload, 'utf8')
    } catch (err) {
      /* 写盘失败：确认原文件没被动过；被动过就回滚 */
      try {
        const nowRaw = await readFile(PATCH_FILE, 'utf8')
        if (nowRaw.replace(/\r\n/g, '\n') !== yml && backupFile !== '') {
          await writeFile(PATCH_FILE, rawYml, 'utf8')
        }
      } catch {}
      throw err
    }

    /* ④ 写后再读回自检一遍：磁盘上的东西必须真的完好 */
    let readBack = ''
    try {
      readBack = await readFile(PATCH_FILE, 'utf8')
    } catch (err) {
      if (backupFile !== '') await writeFile(PATCH_FILE, rawYml, 'utf8')
      throw err
    }
    const afterProblem = verifyPatchFile(readBack)
    if (afterProblem) {
      if (backupFile !== '') {
        try { await writeFile(PATCH_FILE, rawYml, 'utf8') } catch {}
      }
      throw new Error('写回后自检不通过，已自动还原：' + afterProblem)
    }
  }
}

async function scanSkillDir(relOrAbsDir, groupLabel, opts = {}) {
  const out = []
  const absDir = opts.isAbsolute ? relOrAbsDir : join(PLUGIN_ROOT, relOrAbsDir)
  try {
    const entries = await readdir(absDir, { withFileTypes: true })
    for (const ent of entries) {
      if (!ent.isDirectory() || ent.name.startsWith('.')) continue
      const skillFile = join(absDir, ent.name, 'SKILL.md')
      let text = ''
      try { text = await readFile(skillFile, 'utf8') } catch { continue }
      let desc = ''
      const m = text.match(/^description:\s*(.+)$/m)
      if (m) desc = m[1].trim()
      out.push({
        name: ent.name, group: groupLabel, description: desc,
        scope: opts.scope || 'lead',
        path: opts.isAbsolute ? skillFile : relOrAbsDir + '/' + ent.name + '/SKILL.md',
        content: text, presetInjected: opts.presetInjected === true,
      })
    }
  } catch {}
  return out
}

async function indexSkillFilesOnDisk(roots) {
  const byFolder = new Map()
  const byFrontName = new Map()
  const walk = async (dir, depth) => {
    if (depth > 3) return
    let entries = []
    try { entries = await readdir(dir, { withFileTypes: true }) } catch { return }
    for (const ent of entries) {
      if (ent.name === 'node_modules' || ent.name === '.git') continue
      const full = join(dir, ent.name)
      if (ent.isDirectory()) await walk(full, depth + 1)
      else if (ent.isFile() && ent.name.toUpperCase() === 'SKILL.MD') {
        try {
          const text = await readFile(full, 'utf8')
          byFolder.set(basename(dir).toLowerCase(), { path: full, content: text })
          const m = text.match(/^name:\s*(.+)$/m)
          if (m && m[1].trim() !== '') byFrontName.set(m[1].trim().toLowerCase(), { path: full, content: text })
        } catch {}
      }
    }
  }
  for (const r of roots) { if (typeof r === 'string' && r.trim() !== '') await walk(r.trim(), 0) }
  return { byFolder, byFrontName }
}

export async function resolveWorkshopSkills(rawCat) {
  const shaped = shapeCatalog(rawCat)
  const flat = Array.isArray(shaped && shaped.flat) ? shaped.flat : []
  const rawRoots = Array.isArray(rawCat && rawCat.roots) ? rawCat.roots : []
  const rootPaths = rawRoots
    .map((r) => (typeof r === 'string' ? r : (r && (r.path || r.dir || r.root || r.rootPath)) || ''))
    .filter((p) => typeof p === 'string' && p.trim() !== '')
  let presetSkillDir = ''
  try {
    presetSkillDir = join(dirname(requireFromHere.resolve('@deepseek-ai/dsh-agent-preset/package.json')), 'skills')
    if (!rootPaths.includes(presetSkillDir)) rootPaths.push(presetSkillDir)
  } catch {}
  const diskIndex = await indexSkillFilesOnDisk(rootPaths)
  const out = []
  for (const s of flat) {
    if (!s || typeof s.name !== 'string' || s.name.trim() === '') continue
    const name = s.name.trim()
    let resolvedPath = s.path || ''
    let fullContent = typeof s.body === 'string' ? s.body : ''
    if (!fullContent && resolvedPath) {
      const candidates = resolvedPath.toLowerCase().endsWith('.md') ? [resolvedPath] : [join(resolvedPath, 'SKILL.md'), resolvedPath]
      for (const fp of candidates) { try { fullContent = await readFile(fp, 'utf8'); resolvedPath = fp; break } catch {} }
    }
    if (!fullContent && s.root && s.relativePath) {
      const candidates = [join(s.root, s.relativePath, 'SKILL.md'), join(s.root, s.relativePath)]
      for (const fp of candidates) { try { fullContent = await readFile(fp, 'utf8'); resolvedPath = fp; break } catch {} }
    }
    if (!fullContent) {
      const keyTail = typeof s.key === 'string' ? s.key.split(/[:/\\]/).pop().toLowerCase() : ''
      const hit = diskIndex.byFrontName.get(name.toLowerCase()) || diskIndex.byFolder.get(name.toLowerCase()) || (keyTail ? diskIndex.byFolder.get(keyTail) : undefined)
      if (hit) { fullContent = hit.content; if (!resolvedPath) resolvedPath = hit.path }
    }
    const activeInContext = !s.groupOff && s.enabled !== false && s.modelInvocable === true
    out.push({
      name,
      group: activeInContext ? '全局可用技能（默认注入）' : '全局技能（未自动注入）',
      workshopGroup: s.groupName || '', description: s.description || '', path: resolvedPath,
      content: fullContent || (s.description ? '# ' + name + '\n\n' + s.description : ''),
      presetInjected: activeInContext, groupOff: s.groupOff === true, modelInvocable: s.modelInvocable === true, userInvocable: s.userInvocable === true,
      inactiveReason: !activeInContext ? (s.groupOff || s.enabled === false ? '在技能工坊中已停用（勾选也只在本助手生效）' : '仅限用户 /斜杠 调用，未启用模型自动注入（勾选后只在本助手可用）') : '',
    })
  }
  if (presetSkillDir !== '') {
    const presetBuiltins = await scanSkillDir(presetSkillDir, '全局可用技能（默认注入）', { isAbsolute: true, presetInjected: true })
    for (const ps of presetBuiltins) out.push(ps)
  }
  return out
}

/** 直接扫描 DSH 本机全局技能目录（不依赖技能工坊插件）。 */
export async function scanDshGlobalSkills() {
  const dshHomeDir = (typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.trim() !== '')
    ? process.env.DSH_HOME.trim()
    : join(homedir(), '.dsh')
  const candidates = [
    { dir: join(dshHomeDir, 'skills'), label: 'DSH 全局技能' },
    { dir: join(dshHomeDir, 'profiles', 'desktop', 'skills'), label: 'DSH 配置技能' },
    { dir: join(homedir(), '.agents', 'skills'), label: '通用技能 (.agents)' },
    { dir: join(homedir(), '.claude', 'skills'), label: '通用技能 (.claude)' },
  ]
  try {
    const presetDir = join(dirname(requireFromHere.resolve('@deepseek-ai/dsh-agent-preset/package.json')), 'skills')
    candidates.push({ dir: presetDir, label: 'DSH 预设内置' })
  } catch {}
  const pluginSkillsAbs = resolve(PLUGIN_ROOT, 'skills').toLowerCase()
  const out = []
  const seen = new Set()
  const walk = async (dir, label, depth) => {
    if (depth > 3) return
    const abs = resolve(dir)
    if (abs.toLowerCase().startsWith(pluginSkillsAbs)) return
    let entries = []
    try { entries = await readdir(abs, { withFileTypes: true }) } catch { return }
    for (const ent of entries) {
      if (ent.name === 'node_modules' || ent.name === '.git' || ent.name.startsWith('.')) continue
      const full = join(abs, ent.name)
      if (ent.isDirectory()) {
        const mdPath = join(full, 'SKILL.md')
        try {
          const text = await readFile(mdPath, 'utf8')
          const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
          const nm = fm ? /^\s*name\s*:\s*(.+)$/m.exec(fm[1]) : null
          const dm = fm ? /^\s*description\s*:\s*(.+)$/m.exec(fm[1]) : text.match(/^description:\s*(.+)$/m)
          const name = (nm ? nm[1].trim().replace(/^['"]|['"]$/g, '') : '') || ent.name
          const key = name.toLowerCase()
          if (!seen.has(key)) {
            seen.add(key)
            out.push({
              name,
              group: 'DSH 全局技能',
              workshopGroup: label,
              description: dm ? dm[1].trim().replace(/^['"]|['"]$/g, '') : '',
              path: mdPath,
              content: text,
              presetInjected: false,
            })
          }
          continue
        } catch {}
        await walk(full, label, depth + 1)
      }
    }
  }
  for (const c of candidates) {
    if (c && c.dir) await walk(c.dir, c.label, 0)
  }
  return out
}

const LEAD_CORE_SKILLS = {
  write: ['lead-writer'],
  vault: ['doclib-skill-builder'],
}
const DEFAULT_LEAD_SHARED_SKILLS = {
  write: [],
  vault: [],
}
const PLUGIN_BUILTIN_SKILLS = new Set([
  'lead-writer',
  'doclib-skill-builder', 'vault-organizer', 'vault-research',
])

async function loadImportedSkillItems(importedList, workshopSkills = []) {
  const wsByName = new Map((Array.isArray(workshopSkills) ? workshopSkills : []).map((w) => [String(w && w.name || '').toLowerCase(), w]))
  const out = []
  for (const raw of Array.isArray(importedList) ? importedList : []) {
    if (!raw || typeof raw.name !== 'string' || raw.name.trim() === '') continue
    const name = raw.name.trim()
    const wsHit = wsByName.get(name.toLowerCase())
    let filePath = (typeof raw.path === 'string' && raw.path.trim() !== '') ? raw.path.trim() : (wsHit && wsHit.path ? wsHit.path : '')
    let content = ''
    if (filePath) {
      try { content = await readFile(filePath, 'utf8') } catch {}
    }
    if (!content && wsHit && typeof wsHit.content === 'string') content = wsHit.content
    let desc = (typeof raw.description === 'string' && raw.description.trim() !== '') ? raw.description.trim() : (wsHit && wsHit.description ? wsHit.description : '')
    if (!desc && content) {
      const m = content.match(/^description:\s*(.+)$/m)
      if (m) desc = m[1].trim()
    }
    out.push({
      name,
      scope: 'shared',
      group: '扩展技能（可按需挂载）',
      imported: true,
      workshopGroup: (typeof raw.workshopGroup === 'string' ? raw.workshopGroup : '') || (wsHit && wsHit.workshopGroup ? wsHit.workshopGroup : ''),
      description: desc,
      path: filePath,
      content: content || (desc ? '# ' + name + '\n\n' + desc : ''),
      presetInjected: false,
      inactiveReason: '',
    })
  }
  return out
}

export async function listAvailableSkills(boardInput = 'write', workshopSkills = [], importedList = []) {
  const board = normBoard(boardInput)
  const seen = new Set()
  const merged = []
  const push = (item) => {
    if (!item || typeof item.name !== 'string' || item.name.trim() === '') return
    const key = item.name.trim()
    if (seen.has(key)) return
    seen.add(key)
    merged.push({
      name: key, scope: item.scope || 'lead', group: item.group || '可用技能', workshopGroup: item.workshopGroup || '',
      description: item.description || '', path: item.path || '',
      content: typeof item.content === 'string' ? item.content : '',
      presetInjected: item.presetInjected === true, imported: item.imported === true, builtin: item.builtin === true, inactiveReason: item.inactiveReason || '',
    })
  }
  const importedNameSet = new Set(
    (Array.isArray(importedList) ? importedList : [])
      .map((x) => (x && typeof x.name === 'string' ? x.name.trim().toLowerCase() : ''))
      .filter(Boolean),
  )
  const markSource = (items) => items.map((it) => {
    const key = String(it.name || '').trim().toLowerCase()
    const isImp = importedNameSet.has(key)
    return {
      ...it,
      imported: isImp,
      builtin: !isImp && PLUGIN_BUILTIN_SKILLS.has(String(it.name || '').trim()),
    }
  })
  if (board === 'write') {
    const [wc, wa] = await Promise.all([
      scanSkillDir('skills/write', '主控技能（本板块专属）', { presetInjected: true, scope: 'lead' }),
      scanSkillDir('skills/write-agents', '扩展技能（可按需挂载）', { presetInjected: false, scope: 'shared' }),
    ])
    for (const s of markSource([...wc, ...wa])) push(s)
  } else {
    const [vc, va] = await Promise.all([
      scanSkillDir('skills/vault', '主控技能（本板块专属）', { presetInjected: true, scope: 'lead' }),
      scanSkillDir('skills/vault-agents', '扩展技能（可按需挂载）', { presetInjected: false, scope: 'shared' }),
    ])
    for (const s of markSource([...vc, ...va])) push(s)
  }
  const imported = await loadImportedSkillItems(importedList, workshopSkills)
  for (const s of imported) push(s)
  return merged
}

function resolveLeadSkills(board, leadOv, availableSkills) {
  const presetSkills = availableSkills.filter((s) => s.scope === 'lead' && s.presetInjected).map((s) => s.name)
  const presetSet = new Set(presetSkills)
  const allowedSet = new Set(availableSkills.filter((s) => s.scope === 'lead' || s.scope === 'shared' || s.scope === 'imported').map((s) => s.name))
  const defaultShared = (DEFAULT_LEAD_SHARED_SKILLS[board] || []).filter((n) => !presetSet.has(n) && allowedSet.has(n))
  const ov = leadOv && typeof leadOv === 'object' ? leadOv : {}
  let disabledSkills = []
  let extraSkills = []
  if (ov.hasSkillOverrides === true) {
    disabledSkills = Array.isArray(ov.disabledSkills) ? ov.disabledSkills.filter((n) => typeof n === 'string' && presetSet.has(n)) : []
    extraSkills = Array.isArray(ov.extraSkills) ? ov.extraSkills.filter((n) => typeof n === 'string' && n.trim() !== '' && !presetSet.has(n) && allowedSet.has(n)) : []
  } else if (Array.isArray(ov.skills)) {
    const legacySet = new Set(ov.skills.filter((n) => typeof n === 'string' && n.trim() !== ''))
    disabledSkills = presetSkills.filter((n) => !legacySet.has(n))
    extraSkills = [...new Set([...defaultShared, ...legacySet])].filter((n) => !presetSet.has(n) && allowedSet.has(n))
  } else {
    extraSkills = [...defaultShared]
  }
  const disabledSet = new Set(disabledSkills)
  return { effective: [...presetSkills.filter((n) => !disabledSet.has(n)), ...extraSkills], presetSkills, disabledSkills, extraSkills }
}

function buildGlobalCatalog(workshopSkills, availableSkills) {
  const localNames = new Set(availableSkills.filter((s) => s.scope !== 'imported' && !s.imported).map((s) => s.name.toLowerCase()))
  const importedNames = new Set(availableSkills.filter((s) => s.scope === 'imported' || s.imported).map((s) => s.name.toLowerCase()))
  const seen = new Set()
  const out = []
  for (const w of Array.isArray(workshopSkills) ? workshopSkills : []) {
    if (!w || typeof w.name !== 'string' || w.name.trim() === '') continue
    const key = w.name.trim().toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      name: w.name.trim(),
      workshopGroup: w.workshopGroup || '未分组',
      description: w.description || '',
      path: w.path || '',
      content: w.content || '',
      imported: importedNames.has(key),
      local: localNames.has(key),
    })
  }
  return out
}

export async function listExperts(boardInput = 'write', workshopSkills = []) {
  const board = normBoard(boardInput)
  const [allMeta, leadPreset, restartPending, diskGlobals] = await Promise.all([readAllMeta(), readPresetFromPatch(board), anyBoardRestartPending(), scanDshGlobalSkills()])
  const mergedGlobalSource = [...diskGlobals, ...(Array.isArray(workshopSkills) ? workshopSkills : [])]
  const bm = boardMetaOf(allMeta, board)
  const availableSkills = await listAvailableSkills(board, mergedGlobalSource, bm.importedSkills)
  const globalSkills = buildGlobalCatalog(mergedGlobalSource, availableSkills)
  const leadMeta = BOARD_LEAD_META[board]
  const startupLead = STARTUP_PRESETS[board] || { tools: [] }
  const leadOv = bm.overrides.lead || {}
  const leadSkillState = resolveLeadSkills(board, leadOv, availableSkills)
  const leadOnlyNames = new Set(availableSkills.filter((s) => s.scope === 'lead').map((s) => s.name))
  const experts = [{
    id: 'lead', kind: 'lead', builtin: true,
    name: typeof leadOv.name === 'string' && leadOv.name.trim() !== '' ? leadOv.name.trim() : leadMeta.defaultName,
    role: typeof leadOv.role === 'string' && leadOv.role.trim() !== '' ? leadOv.role.trim() : leadMeta.defaultRole,
    persona: leadPreset.persona, skills: leadSkillState.effective, presetSkills: leadSkillState.presetSkills,
    disabledSkills: leadSkillState.disabledSkills, extraSkills: leadSkillState.extraSkills,
    coreSkills: (LEAD_CORE_SKILLS[board] || []).filter((n) => leadOnlyNames.has(n)),
    tools: leadPreset.tools, activeTools: startupLead.tools,
  }]
  return { board, experts, availableSkills, globalSkills, availableTools: BOARD_TOOL_CATALOG, defaultTools: DEFAULT_TOOLS_BY_BOARD[board] || [], restartPending }
}

export async function saveExpert(payload, workshopSkills = []) {
  if (!payload || typeof payload !== 'object') throw new Error('缺少 Agent 配置参数')
  const board = normBoard(payload.board)
  const id = sanitizeId(payload.id || 'lead')
  if (id !== 'lead') throw new Error('当前为单助手模式，仅支持修改本板块主控预设')
  const name = typeof payload.name === 'string' && payload.name.trim() !== '' ? payload.name.trim() : BOARD_LEAD_META[board].defaultName
  const role = typeof payload.role === 'string' ? payload.role.trim() : ''
  const persona = typeof payload.persona === 'string' ? payload.persona : ''
  const rawSkills = Array.isArray(payload.skills) ? [...new Set(payload.skills.map((s) => String(s || '').trim()).filter(Boolean))] : []
  const allMeta = await readAllMeta()
  const bm = boardMetaOf(allMeta, board)
  const availableSkills = await listAvailableSkills(board, workshopSkills, bm.importedSkills)
  const tools = Array.isArray(payload.tools) ? payload.tools : undefined
  await writePresetToPatch(board, { persona, tools })
  const presetSkills = availableSkills.filter((s) => s.scope === 'lead' && s.presetInjected).map((s) => s.name)
  const presetSet = new Set(presetSkills)
  const selectedSet = new Set(rawSkills)
  bm.overrides.lead = { name, role, hasSkillOverrides: true, disabledSkills: presetSkills.filter((n) => !selectedSet.has(n)), extraSkills: rawSkills.filter((n) => !presetSet.has(n)) }
  await writeAllMeta(allMeta)
  const state = await listExperts(board, workshopSkills)
  return { ok: true, expert: state.experts.find((e) => e.id === 'lead') || null, ...state }
}

export async function importGlobalSkill(boardInput = 'write', skillInput, workshopSkills = []) {
  const board = normBoard(boardInput)
  const name = skillInput && typeof skillInput.name === 'string' ? skillInput.name.trim() : ''
  if (!name) throw new Error('缺少要导入的技能名称')
  const allMeta = await readAllMeta()
  const bm = boardMetaOf(allMeta, board)
  const diskGlobals = await scanDshGlobalSkills()
  const allGlobals = [...diskGlobals, ...(Array.isArray(workshopSkills) ? workshopSkills : [])]
  const wsHit = allGlobals.find((w) => w && String(w.name).trim().toLowerCase() === name.toLowerCase())
  const srcPath = (skillInput && typeof skillInput.path === 'string' && skillInput.path.trim()) || (wsHit && wsHit.path) || ''
  const desc = (skillInput && typeof skillInput.description === 'string' && skillInput.description.trim()) || (wsHit && wsHit.description) || ''
  const rawContent = (skillInput && typeof skillInput.content === 'string' && skillInput.content.trim()) || (wsHit && wsHit.content) || ''
  const safeDir = sanitizeId(name)
  const targetDir = join(PLUGIN_ROOT, 'skills', `${board}-agents`, safeDir)
  let copiedToDisk = false
  if (srcPath) {
    try {
      const srcInfo = await stat(srcPath)
      const srcDir = srcInfo.isDirectory() ? srcPath : dirname(srcPath)
      if (resolve(srcDir) !== resolve(targetDir)) {
        await mkdir(dirname(targetDir), { recursive: true })
        await cp(srcDir, targetDir, { recursive: true, force: true })
      }
      copiedToDisk = true
    } catch {}
  }
  if (!copiedToDisk) {
    const mdBody = rawContent || `---\nname: ${name}\ndescription: ${desc || name}\n---\n\n# ${name}\n\n${desc || ''}\n`
    await mkdir(targetDir, { recursive: true })
    await writeFile(join(targetDir, 'SKILL.md'), mdBody.replace(/\r\n/g, '\n'), 'utf8')
    copiedToDisk = true
  }
  const entry = {
    name,
    dirName: safeDir,
    description: desc,
    path: join(targetDir, 'SKILL.md'),
    workshopGroup: (skillInput && typeof skillInput.workshopGroup === 'string' && skillInput.workshopGroup.trim()) || (wsHit && wsHit.workshopGroup) || '',
  }
  const idx = bm.importedSkills.findIndex((x) => x && String(x.name).toLowerCase() === name.toLowerCase())
  if (idx >= 0) bm.importedSkills[idx] = entry
  else bm.importedSkills.push(entry)
  await writeAllMeta(allMeta)
  const state = await listExperts(board, workshopSkills)
  return { ok: true, imported: entry, copiedToDisk, ...state }
}

async function parseLocalSkillMd(mdPath, fallbackName) {
  const text = await readFile(mdPath, 'utf8')
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  const nm = fm ? /^\s*name\s*:\s*(.+)$/m.exec(fm[1]) : null
  const dm = fm ? /^\s*description\s*:\s*(.+)$/m.exec(fm[1]) : text.match(/^description:\s*(.+)$/m)
  const name = (nm ? nm[1].trim().replace(/^['"]|['"]$/g, '') : '') || fallbackName
  const description = dm ? dm[1].trim().replace(/^['"]|['"]$/g, '') : ''
  return { name, description, path: mdPath, dir: dirname(mdPath), content: text }
}

/** 扫描用户指定的本地路径（单个技能目录、SKILL.md 文件，或包含多个技能子目录的父目录）。 */
export async function inspectLocalSkillPath(rawPath) {
  const clean = typeof rawPath === 'string' ? rawPath.trim().replace(/^['"]|['"]$/g, '') : ''
  if (!clean) throw new Error('请输入或选择本地技能目录路径')
  let info
  try { info = await stat(clean) }
  catch { throw new Error('路径不存在或无法访问：' + clean) }
  const abs = resolve(clean)
  if (info.isFile()) {
    if (basename(abs).toLowerCase() !== 'skill.md') {
      throw new Error('请选择包含 SKILL.md 的技能文件夹，或直接选择 SKILL.md 文件')
    }
    const one = await parseLocalSkillMd(abs, basename(dirname(abs)))
    return { ok: true, path: dirname(abs), skills: [one] }
  }
  if (!info.isDirectory()) throw new Error('请选择有效的文件夹路径')
  const directMd = join(abs, 'SKILL.md')
  try {
    const st = await stat(directMd)
    if (st.isFile()) {
      const one = await parseLocalSkillMd(directMd, basename(abs))
      return { ok: true, path: abs, skills: [one] }
    }
  } catch {}
  const out = []
  const seen = new Set()
  const walk = async (dir, depth) => {
    if (depth > 2) return
    let entries = []
    try { entries = await readdir(dir, { withFileTypes: true }) } catch { return }
    for (const ent of entries) {
      if (!ent.isDirectory() || ent.name === 'node_modules' || ent.name === '.git' || ent.name.startsWith('.')) continue
      const full = join(dir, ent.name)
      const mdPath = join(full, 'SKILL.md')
      try {
        const st = await stat(mdPath)
        if (st.isFile()) {
          const parsed = await parseLocalSkillMd(mdPath, ent.name)
          const key = parsed.name.toLowerCase()
          if (!seen.has(key)) { seen.add(key); out.push(parsed) }
          continue
        }
      } catch {}
      await walk(full, depth + 1)
    }
  }
  await walk(abs, 0)
  if (out.length === 0) {
    throw new Error('该文件夹内未找到 SKILL.md，请选择技能目录或包含技能子目录的文件夹')
  }
  return { ok: true, path: abs, skills: out }
}

/** 弹出 Windows 原生文件夹选择框供用户选择本地技能目录。 */
export async function pickLocalSkillFolder() {
  if (process.platform !== 'win32') {
    throw new Error('当前系统不支持原生文件夹弹窗，请直接粘贴本地技能目录路径后点击「扫描路径」')
  }
  const ps = [
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    'Add-Type -AssemblyName System.Windows.Forms',
    '$dlg = New-Object System.Windows.Forms.FolderBrowserDialog',
    '$dlg.AutoUpgradeEnabled = $true',
    '$dlg.Description = "选择要导入的技能文件夹（包含 SKILL.md，或其上级目录）"',
    '$dlg.ShowNewFolderButton = $false',
    'if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dlg.SelectedPath }',
  ].join('; ')
  const picked = await new Promise((resolvePath, rejectPath) => {
    const child = spawn('pwsh', ['-NoProfile', '-STA', '-Command', ps], { windowsHide: true })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (d) => { stdout += d })
    child.stderr.on('data', (d) => { stderr += d })
    child.on('error', rejectPath)
    child.on('close', (code) => {
      if (code !== 0 && stdout.trim() === '') rejectPath(new Error(stderr.trim() || '文件夹选择框调用失败'))
      else resolvePath(stdout.trim())
    })
  })
  if (!picked) return { ok: true, cancelled: true, path: '', skills: [] }
  const inspected = await inspectLocalSkillPath(picked)
  return { ...inspected, cancelled: false }
}

/** 从本地磁盘路径复制技能到当前板块的扩展技能目录（skills/<board>-agents/）。 */
export async function importLocalSkill(boardInput = 'write', sourcePath, workshopSkills = []) {
  const board = normBoard(boardInput)
  const clean = typeof sourcePath === 'string' ? sourcePath.trim().replace(/^['"]|['"]$/g, '') : ''
  if (!clean) throw new Error('缺少要导入的本地技能路径')
  const info = await stat(clean)
  const srcDir = info.isDirectory() ? resolve(clean) : dirname(resolve(clean))
  const mdPath = join(srcDir, 'SKILL.md')
  const parsed = await parseLocalSkillMd(mdPath, basename(srcDir))
  const name = parsed.name.trim()
  if (!name) throw new Error('无法识别技能名称')
  const safeDir = sanitizeId(name)
  const targetDir = join(PLUGIN_ROOT, 'skills', `${board}-agents`, safeDir)
  if (resolve(srcDir).toLowerCase() !== resolve(targetDir).toLowerCase()) {
    await mkdir(dirname(targetDir), { recursive: true })
    await cp(srcDir, targetDir, { recursive: true, force: true })
  }
  const allMeta = await readAllMeta()
  const bm = boardMetaOf(allMeta, board)
  const entry = {
    name,
    dirName: safeDir,
    description: parsed.description,
    path: join(targetDir, 'SKILL.md'),
    workshopGroup: '本地导入',
  }
  const idx = bm.importedSkills.findIndex((x) => x && String(x.name).toLowerCase() === name.toLowerCase())
  if (idx >= 0) bm.importedSkills[idx] = entry
  else bm.importedSkills.push(entry)
  await writeAllMeta(allMeta)
  const state = await listExperts(board, workshopSkills)
  return { ok: true, imported: entry, copiedToDisk: true, ...state }
}

export async function removeImportedSkill(boardInput = 'write', rawName, workshopSkills = [], vaultRoot = '') {
  const board = normBoard(boardInput)
  const name = typeof rawName === 'string' ? rawName.trim() : ''
  if (!name) throw new Error('缺少要删除的技能名称')
  const allMeta = await readAllMeta()
  const bm = boardMetaOf(allMeta, board)
  const lower = name.toLowerCase()
  const matched = bm.importedSkills.find((x) => x && String(x.name).toLowerCase() === lower)
  const dirToDelete = (matched && matched.dirName) ? matched.dirName : sanitizeId(name)
  // 若已真实复制到本区通用技能目录且非插件内置技能，将其移入工作区回收站（.trash）
  if (!PLUGIN_BUILTIN_SKILLS.has(name)) {
    try {
      await deleteBoardDiskSkill(board, 'subagent', dirToDelete, vaultRoot)
    } catch {}
  }
  bm.importedSkills = bm.importedSkills.filter((x) => !x || String(x.name).toLowerCase() !== lower)
  if (bm.overrides.lead && Array.isArray(bm.overrides.lead.extraSkills)) {
    bm.overrides.lead.extraSkills = bm.overrides.lead.extraSkills.filter((s) => String(s).toLowerCase() !== lower)
  }
  for (const [k, ov] of Object.entries(bm.overrides)) {
    if (k === 'lead' || !ov || !Array.isArray(ov.skills)) continue
    ov.skills = ov.skills.filter((s) => String(s).toLowerCase() !== lower)
  }
  for (const c of bm.custom) {
    if (c && Array.isArray(c.skills)) c.skills = c.skills.filter((s) => String(s).toLowerCase() !== lower)
  }
  await writeAllMeta(allMeta)
  const state = await listExperts(board, workshopSkills)
  return { ok: true, ...state }
}

export async function deleteExpert() {
  throw new Error('单助手模式下不支持删除预设助手')
}

/**
 * 供 studio-session.js 在发送消息时按板块注入实时 AGENT 配置。
 */
export async function getWriteDispatchContext(boardInput = 'write', workshopSkills = []) {
  const board = normBoard(boardInput)
  const { experts, availableSkills } = await listExperts(board, workshopSkills)
  const lead = experts.find((e) => e.id === 'lead')
  const skillPathMap = new Map(availableSkills.map((s) => [s.name, s.path]))
  const formatSkillRef = (sName) => { const p = skillPathMap.get(sName); return p ? sName + '(' + p + ')' : sName }
  const extraLead = lead && Array.isArray(lead.extraSkills) ? lead.extraSkills : []
  const disabledLead = lead && Array.isArray(lead.disabledSkills) ? lead.disabledSkills : []
  if (extraLead.length === 0 && disabledLead.length === 0) return ''
  const lines = ['[当前 AGENT 配置（改后即时生效）]']
  if (lead && extraLead.length > 0) lines.push('- ' + lead.name + ' 额外挂载技能（请按需读取对应路径）: ' + extraLead.map(formatSkillRef).join('、'))
  if (lead && disabledLead.length > 0) lines.push('- ' + lead.name + ' 已停用技能（即使系统目录可见也禁止自动调用）: ' + disabledLead.join('、'))
  return lines.join('\n')
}

const BOARD_DISK_SKILL_DIRS = {
  write: [
    { scope: 'lead', rel: 'skills/write', label: '主控技能（本板块专属）' },
    { scope: 'shared', rel: 'skills/write-agents', label: '扩展技能（可按需挂载）' },
  ],
  vault: [
    { scope: 'lead', rel: 'skills/vault', label: '主控技能（本板块专属）' },
    { scope: 'shared', rel: 'skills/vault-agents', label: '扩展技能（可按需挂载）' },
  ],
}

/** 扫描指定板块在磁盘上的专属技能（双区严格隔离），并解析技能间路由关系与 references 清单。 */
export async function listBoardDiskSkills(boardInput = 'write') {
  const board = normBoard(boardInput)
  const defs = BOARD_DISK_SKILL_DIRS[board]
  const expertsRes = await listExperts(board, [])
  const experts = Array.isArray(expertsRes && expertsRes.experts) ? expertsRes.experts : []
  const items = []

  for (const def of defs) {
    const dirAbs = join(PLUGIN_ROOT, def.rel)
    let entries = []
    try {
      entries = await readdir(dirAbs, { withFileTypes: true })
    } catch {
      continue
    }
    for (const ent of entries) {
      if (!ent.isDirectory() || ent.name.startsWith('.')) continue
      const skillDirAbs = join(dirAbs, ent.name)
      const mdPath = join(skillDirAbs, 'SKILL.md')
      let content = ''
      try {
        content = await readFile(mdPath, 'utf8')
      } catch {
        continue
      }
      const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content)
      let name = ent.name
      let description = ''
      if (fm) {
        for (const line of fm[1].split(/\r?\n/)) {
          const nm = /^\s*name\s*:\s*(.+)$/.exec(line)
          if (nm) name = nm[1].trim().replace(/^['"]|['"]$/g, '')
          const dm = /^\s*description\s*:\s*(.+)$/.exec(line)
          if (dm) description = dm[1].trim().replace(/^['"]|['"]$/g, '')
        }
      }
      let refFiles = []
      try {
        const refEntries = await readdir(join(skillDirAbs, 'references'), { withFileTypes: true })
        refFiles = refEntries.filter((r) => r.isFile()).map((r) => r.name).sort()
      } catch {}
      const mountedOn = experts
        .filter((e) => e && Array.isArray(e.skills) && (e.skills.includes(name) || e.skills.includes(ent.name)))
        .map((e) => e.name || e.id)
      const isBuiltin = PLUGIN_BUILTIN_SKILLS.has(name) || PLUGIN_BUILTIN_SKILLS.has(ent.name)
      const isImp = !isBuiltin && expertsRes && Array.isArray(expertsRes.availableSkills)
        ? expertsRes.availableSkills.some((s) => s && s.imported === true && String(s.name).toLowerCase() === String(name).toLowerCase())
        : false
      items.push({
        name,
        builtin: isBuiltin,
        imported: isImp,
        dirName: ent.name,
        scope: def.scope,
        group: def.label,
        relDir: def.rel + '/' + ent.name,
        description,
        content,
        references: refFiles,
        mountedOn,
        routedSkills: [],
      })
    }
  }

  const isPassiveBackRef = (bodyText, targetName) => {
    const escaped = targetName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const rx = new RegExp('(^|[^a-zA-Z0-9_-])' + escaped + '([^a-zA-Z0-9_-]|$)')
    const lines = String(bodyText || '').split(/\r?\n/)
    let hitCount = 0
    let passiveCount = 0
    for (const line of lines) {
      if (!rx.test(line)) continue
      hitCount += 1
      if (/挂载于|隶属于|服务于|被.{0,12}唤醒|由.{0,16}(?:唤醒|派发|调用)/.test(line)) passiveCount += 1
    }
    return hitCount > 0 && hitCount === passiveCount
  }
  const rawMention = new Map()
  for (const it of items) {
    const body = it.content || ''
    const hits = new Set()
    for (const other of items) {
      if (other.name === it.name) continue
      const escaped = other.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const reRx = new RegExp('(^|[^a-zA-Z0-9_-])' + escaped + '([^a-zA-Z0-9_-]|$)')
      if (reRx.test(body) && !isPassiveBackRef(body, other.name)) hits.add(other.name)
    }
    rawMention.set(it.name, hits)
  }
  for (const it of items) {
    const hits = rawMention.get(it.name) || new Set()
    const routed = []
    for (const other of items) {
      if (!hits.has(other.name)) continue
      if (it.scope === 'subagent' && other.scope === 'lead' && rawMention.get(other.name)?.has(it.name)) continue
      routed.push({
        name: other.name,
        scope: other.scope,
        group: other.group,
        description: other.description,
      })
    }
    it.routedSkills = routed
  }

  return { board, skills: items }
}

async function moveDirCrossDevice(srcDir, dstDir) {
  try {
    await rename(srcDir, dstDir)
  } catch (err) {
    if (err && err.code === 'EXDEV') {
      await cp(srcDir, dstDir, { recursive: true })
      await rm(srcDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 80 })
    } else {
      throw err
    }
  }
}

export function isTrashSkillEntry(name) {
  if (typeof name !== 'string' || name === '' || name.includes('..') || name.includes('/') || name.includes('\\')) {
    return false
  }
  const cleaned = name.replace(/^\d{4}-\d{2}-\d{2}T[\d-]+Z-(?:\d+-)?/, '')
  return /^__skill__(write|copy|vault)__(lead|subagent|shared)__(.+)$/.test(cleaned)
}

const PLUGIN_VERSION = (() => {
  try {
    const pkg = JSON.parse(readFileSync(join(PLUGIN_ROOT, 'package.json'), 'utf8'))
    return (pkg && typeof pkg.version === 'string' && pkg.version.trim()) ? pkg.version.trim() : '0.0.0'
  } catch {
    return '0.0.0'
  }
})()

let _versionSnapshotPromise = null

const SKILL_DEFAULTS_SIG = PLUGIN_VERSION + '-' + [...PLUGIN_BUILTIN_SKILLS].sort().join('_') + '-r20261227b'

function versionSkillDefaultsRoot() {
  return join(dataDir(), 'skill-defaults', SKILL_DEFAULTS_SIG)
}

export async function ensureVersionSkillDefaults() {
  if (_versionSnapshotPromise) return _versionSnapshotPromise
  _versionSnapshotPromise = (async () => {
    const snapRoot = versionSkillDefaultsRoot()
    const readyFile = join(snapRoot, '.ready')
    try {
      await stat(readyFile)
      return
    } catch {}
    await mkdir(snapRoot, { recursive: true })
    for (const [board, defs] of Object.entries(BOARD_DISK_SKILL_DIRS)) {
      for (const def of defs) {
        const srcScopeDir = join(PLUGIN_ROOT, def.rel)
        let entries = []
        try {
          entries = await readdir(srcScopeDir, { withFileTypes: true })
        } catch {
          continue
        }
        for (const ent of entries) {
          if (!ent.isDirectory() || ent.name.startsWith('.')) continue
          const srcSkillDir = join(srcScopeDir, ent.name)
          let skillName = ent.name
          try {
            const md = await readFile(join(srcSkillDir, 'SKILL.md'), 'utf8')
            const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(md)
            const nm = fm ? /^\s*name\s*:\s*(.+)$/m.exec(fm[1]) : null
            if (nm) skillName = nm[1].trim().replace(/^['"]|['"]$/g, '')
          } catch {
            continue
          }
          if (!PLUGIN_BUILTIN_SKILLS.has(ent.name) && !PLUGIN_BUILTIN_SKILLS.has(skillName)) continue
          const dstSkillDir = join(snapRoot, board, def.scope, ent.name)
          try {
            await stat(dstSkillDir)
          } catch {
            await mkdir(dirname(dstSkillDir), { recursive: true })
            await cp(srcSkillDir, dstSkillDir, { recursive: true })
          }
        }
      }
    }
    await writeFile(readyFile, PLUGIN_VERSION + '\n', 'utf8')
  })().catch(() => {
    _versionSnapshotPromise = null
  })
  return _versionSnapshotPromise
}

// 启动时自动按当前插件版本号拍一份出厂内置技能快照（仅写本地数据目录，不占上下文 token）
void ensureVersionSkillDefaults()

/** 安全保存本区磁盘上某个技能的 SKILL.md 内容（严格限定在当前板块已存在的技能目录内，防路径穿越）。 */
export async function saveBoardDiskSkill(boardInput = 'write', scopeInput = 'lead', dirNameInput = '', contentInput = '') {
  const board = normBoard(boardInput)
  const dirName = String(dirNameInput || '').trim()
  if (dirName === '' || dirName.includes('..') || dirName.includes('/') || dirName.includes('\\')) {
    throw new Error('非法的技能目录名')
  }
  if (typeof contentInput !== 'string') {
    throw new Error('技能内容必须是文本')
  }
  const defs = BOARD_DISK_SKILL_DIRS[board]
  const normScope = scopeInput === 'subagent' ? 'shared' : scopeInput
  const def = defs.find((d) => d.scope === normScope)
  if (!def) throw new Error('非法的技能作用域')
  const baseDir = resolve(PLUGIN_ROOT, def.rel)
  const targetDir = resolve(baseDir, dirName)
  if (targetDir === baseDir || !targetDir.startsWith(baseDir + sep)) {
    throw new Error('拒绝越界写入技能目录')
  }
  const mdPath = join(targetDir, 'SKILL.md')
  try {
    const st = await stat(mdPath)
    if (!st.isFile()) throw new Error('SKILL.md 不是文件')
  } catch {
    throw new Error('目标技能 SKILL.md 不存在')
  }
  await ensureVersionSkillDefaults()
  await writeFile(mdPath, contentInput, 'utf8')
  const refreshed = await listBoardDiskSkills(board)
  return { ok: true, ...refreshed }
}

/** 安全删除本区磁盘上的某个技能目录：传入 vaultRoot 时先移入库根 .trash 回收站，未传时直接删除。 */
export async function deleteBoardDiskSkill(boardInput = 'write', scopeInput = 'lead', dirNameInput = '', vaultRoot = '') {
  const board = normBoard(boardInput)
  const dirName = String(dirNameInput || '').trim()
  if (dirName === '' || dirName.includes('..') || dirName.includes('/') || dirName.includes('\\')) {
    throw new Error('非法的技能目录名')
  }
  const defs = BOARD_DISK_SKILL_DIRS[board]
  const normScope = scopeInput === 'subagent' ? 'shared' : scopeInput
  const def = defs.find((d) => d.scope === normScope)
  if (!def) throw new Error('非法的技能作用域')
  const baseDir = resolve(PLUGIN_ROOT, def.rel)
  const targetDir = resolve(baseDir, dirName)
  if (targetDir === baseDir || !targetDir.startsWith(baseDir + sep)) {
    throw new Error('拒绝越界删除技能目录')
  }
  const removeNames = new Set([dirName])
  try {
    const mdPath = join(targetDir, 'SKILL.md')
    const md = await readFile(mdPath, 'utf8')
    await ensureVersionSkillDefaults()
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(md)
    if (fm) {
      const nm = /^\s*name\s*:\s*(.+)$/m.exec(fm[1])
      if (nm) removeNames.add(nm[1].trim().replace(/^['"]|['"]$/g, ''))
    }
  } catch {}
  let trashed = false
  if (typeof vaultRoot === 'string' && vaultRoot.trim() !== '') {
    const trashDir = join(resolve(vaultRoot), '.trash')
    await mkdir(trashDir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const trashScope = normScope === 'shared' ? 'subagent' : normScope
    const baseTrashName = `__skill__${board}__${trashScope}__${dirName}`
    let trashTarget = join(trashDir, `${stamp}-${baseTrashName}`)
    let index = 1
    while (true) {
      try {
        await stat(trashTarget)
        trashTarget = join(trashDir, `${stamp}-${index}-${baseTrashName}`)
        index += 1
      } catch {
        break
      }
    }
    await moveDirCrossDevice(targetDir, trashTarget)
    trashed = true
  } else {
    await rm(targetDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 80 })
  }
  try {
    const allMeta = await readAllMeta()
    const bm = boardMetaOf(allMeta, board)
    let changed = false
    for (const ov of Object.values(bm.overrides)) {
      if (!ov || typeof ov !== 'object') continue
      for (const field of ['skills', 'disabledSkills', 'extraSkills']) {
        if (!Array.isArray(ov[field])) continue
        const next = ov[field].filter((n) => !removeNames.has(n))
        if (next.length !== ov[field].length) { ov[field] = next; changed = true }
      }
    }
    for (const c of bm.custom) {
      if (!c || !Array.isArray(c.skills)) continue
      const next = c.skills.filter((n) => !removeNames.has(n))
      if (next.length !== c.skills.length) { c.skills = next; changed = true }
    }
    if (changed) await writeAllMeta(allMeta)
  } catch {}
  return { ok: true, board, scope: scopeInput, dirName, trashed }
}

/** 从回收站还原被删除的本区技能回对应板块的技能目录（同名冲突自动加序号）。 */
export async function restoreBoardDiskSkill(vaultRoot, name) {
  if (typeof name !== 'string' || name === '' || name.includes('..') || name.includes('/') || name.includes('\\')) {
    throw new Error('非法回收站条目')
  }
  const cleaned = name.replace(/^\d{4}-\d{2}-\d{2}T[\d-]+Z-(?:\d+-)?/, '')
  const m = /^__skill__(write|copy|vault)__(lead|subagent|shared)__(.+)$/.exec(cleaned)
  if (!m) throw new Error('非法的技能回收站条目')
  const [, rawBoard, scope, rawDirName] = m
  const board = normBoard(rawBoard)
  const dirName = rawDirName.trim()
  if (dirName === '' || dirName.includes('..') || dirName.includes('/') || dirName.includes('\\')) {
    throw new Error('非法的技能目录名')
  }
  const defs = BOARD_DISK_SKILL_DIRS[board]
  const normScope = scope === 'subagent' ? 'shared' : scope
  const def = defs && defs.find((d) => d.scope === normScope)
  if (!def) throw new Error('非法的技能作用域')
  const source = join(resolve(vaultRoot), '.trash', name)
  const info = await stat(source)
  const baseDir = resolve(PLUGIN_ROOT, def.rel)
  await mkdir(baseDir, { recursive: true })
  let target = resolve(baseDir, dirName)
  let index = 1
  while (true) {
    try {
      await stat(target)
      target = resolve(baseDir, `${dirName} (${index})`)
      index += 1
    } catch {
      break
    }
  }
  if (target === baseDir || !target.startsWith(baseDir + sep)) {
    throw new Error('拒绝越界还原技能目录')
  }
  await moveDirCrossDevice(source, target)
  const finalDirName = basename(target)
  return { path: `${def.rel}/${finalDirName}`, isDir: info.isDirectory(), restoredSkill: { board, scope, dirName: finalDirName } }
}

export async function resetBoardToDefault(boardInput = 'write', workshopSkills = [], vaultRoot = '') {
  const board = normBoard(boardInput)
  await ensureVersionSkillDefaults()

  // 重置当前板块配置：保留非内置技能的磁盘文件，仅取消挂载并清空自定义 Agent、覆盖与本区 MCP
  const allMeta = await readAllMeta()
  allMeta.boards[board] = { overrides: {}, custom: [], importedSkills: [] }
  await writeAllMeta(allMeta)

  const factoryPersona = FACTORY_LEAD_PERSONAS_BY_BOARD[board] || ''
  const defaultTools = DEFAULT_TOOLS_BY_BOARD[board] || []
  await writePresetToPatch(board, { persona: factoryPersona, tools: defaultTools })

  let restoredSkillsCount = 0
  const snapRoot = versionSkillDefaultsRoot()
  const defs = BOARD_DISK_SKILL_DIRS[board] || []
  for (const def of defs) {
    const bakScopeDir = join(snapRoot, board, def.scope)
    let entries = []
    try {
      entries = await readdir(bakScopeDir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const ent of entries) {
      if (!ent.isDirectory() || ent.name.startsWith('.')) continue
      if (!PLUGIN_BUILTIN_SKILLS.has(ent.name)) continue
      const bakSkillDir = join(bakScopeDir, ent.name)
      const targetDir = join(PLUGIN_ROOT, def.rel, ent.name)
      try {
        await mkdir(dirname(targetDir), { recursive: true })
        await cp(bakSkillDir, targetDir, { recursive: true, force: true })
        restoredSkillsCount += 1
      } catch {}
    }
  }

  const state = await listExperts(board, workshopSkills)
  return { ok: true, restoredSkillsCount, ...state }
}
