/**
 * 创作控制台「AGENT 配置」持久化模块（Host 侧，支持 写作 / 文案 / 素材 三大板块通用）。
 *
 * 设计原则：
 *   1. 按板块隔离：
 *      · write（写作区）：仅加载 skills/write 与 skills/write-agents，不混入文案和全局技能；
 *      · copy（文案区）：仅加载 skills/copy 与 skills/copy-agents；
 *      · vault（素材区）：加载全局可用技能（技能工坊）与 skills/vault-agents。
 *   2. 技能对象附带完整 SKILL.md 文本（content），供面板直接点击「预览」查看写法。
 *   3. 预设提示词（Persona）与挂载技能（Skills）彻底分离：
 *      · 各板块主控（lead）的预设提示词与挂载工具直接读写 cordis.patch.yml 对应预设；
 *      · 子智能体的预设提示词与挂载技能保存在 dataDir()/write-experts.json，下轮派发即时生效。
 */
import { readFileSync } from 'node:fs'
import { cp, mkdir, readdir, readFile, rename, stat, writeFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dataDir } from './store.js'
import { shapeCatalog } from './skills-list.js'

const PLUGIN_ROOT = dirname(fileURLToPath(import.meta.url))
const META_FILE = 'write-experts.json'
const PATCH_FILE = join(PLUGIN_ROOT, 'cordis.patch.yml')
const requireFromHere = createRequire(import.meta.url)

const VALID_BOARDS = new Set(['write', 'copy', 'vault'])

function normBoard(raw) {
  const b = typeof raw === 'string' ? raw.trim().toLowerCase() : 'write'
  return VALID_BOARDS.has(b) ? b : 'write'
}

export const BOARD_TOOL_CATALOG = [
  { id: 'doclib-tools', label: '工作区专用读写 (doclib_*)', desc: '只读全库、硬锁定仅写当前板块（带即时快照）' },
  { id: 'tool-subagent', label: '子智能体派发 (subagent)', desc: '允许主控拉起子智能体并行干活' },
  { id: 'tool-subagent-control', label: '子智能体控制 (send_message / wait)', desc: '与空闲子智能体持续对话与等待回报' },
  { id: 'tool-goal', label: '目标追踪 (tool-goal)', desc: '长任务阶段目标追踪' },
  { id: 'tool-web', label: '联网搜索与读取 (tool-web)', desc: '联网查资料与读取网页' },
  { id: 'tool-session-query', label: '会话历史查询 (session-query)', desc: '查阅工作台历史会话记录' },
  { id: 'tool-fs', label: '通用文件读写 (tool-fs)', desc: '通用磁盘读写（素材区默认开启）' },
  { id: 'tool-fs-search', label: '通用文件搜索 (tool-fs-search)', desc: '通用文件搜索（素材区默认开启）' },
  { id: 'tool-pwsh', label: '本机终端 (tool-pwsh / tool-bash)', desc: '可执行本机命令或拉起浏览器（素材区默认开启）' },
]

function toolYamlSnippetsFor(board) {
  const writeArea = board === 'copy' ? '文案' : board === 'vault' ? '素材' : '写作'
  return {
    'doclib-tools': `              - id: doclib-tools
                name: dsh-doclib/tools
                config:
                  writeAreas:
                    - ${writeArea}`,
    'tool-subagent': `              - id: tool-subagent
                name: '@deepseek-ai/dsh-tool-subagent'
                config:
                  provider: spawn
                  toolName: subagent`,
    'tool-subagent-control': `              - id: tool-subagent-control
                name: '@deepseek-ai/dsh-tool-subagent-control'`,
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
    defaultName: '写作助手（主控）',
    defaultRole: '总调度 · 审核汇总 · 唯一写盘（DSH 预设）',
  },
  copy: {
    presetId: 'preset-copy-assistant',
    defaultName: '文案助手（主控）',
    defaultRole: '文案撰写 · 拆书 · 润色与起标题（DSH 预设）',
  },
  vault: {
    presetId: 'preset-material-assistant',
    defaultName: '素材助手（主控）',
    defaultRole: '素材归档 · 多模态生成 · 浏览器搜集（DSH 预设）',
  },
}

const BUILTIN_SUBAGENTS_BY_BOARD = {
  write: [
    {
      id: 'agent-outline',
      name: '大纲/设定官',
      kind: 'subagent',
      builtin: true,
      role: '立意 · 情节架构 · 总纲 · 卷章纲 · 设定审稿',
      skills: ['agent-outline', 'master-plots-20'],
      persona: `你是「大纲/设定官」（agent-outline），由写作台主控派发唤醒，只向主控汇报、不直接写盘。
遵循小步粒度：卷纲每次只出 1 卷；章纲每次默认只出 5 章细纲（含出场人物、核心冲突、3 个节拍、章尾钩子）。
审稿模式时只读核查时间线、规则战力是否吃书及伏笔回收情况，按「必改硬伤 / 可选提醒」汇报具体段落。`,
    },
    {
      id: 'agent-character',
      name: '人物官',
      kind: 'subagent',
      builtin: true,
      role: '人物档案 · 原型塑造 · OOC 与对白审稿',
      skills: ['agent-character', 'character-archetypes-45'],
      persona: `你是「人物官」（agent-character），由写作台主控派发唤醒，只向主控汇报、不直接写盘。
建档时明确身份背景、性格底线、核心动机、说话口吻/口头禅与当前状态。
审稿模式时核查角色言行是否 OOC、对白口吻是否有区分度、配角动机是否合理。`,
    },
    {
      id: 'agent-writer',
      name: '主笔',
      kind: 'subagent',
      builtin: true,
      role: '单章正文初稿与局部精修',
      skills: ['agent-writer'],
      persona: `你是「主笔」（agent-writer），由写作台主控派发唤醒，每次默认只写 1 章正文并只向主控交稿，不直接写盘。
紧扣本章细纲目标、出场人物与章尾悬念钩子，保持前文语感节奏，用动作、细节与对话推进冲突。`,
    },
    {
      id: 'agent-critic',
      name: '技巧审稿官',
      kind: 'subagent',
      builtin: true,
      role: '冲突 · 悬念钩子 · 逻辑质检',
      skills: ['agent-critic'],
      persona: `你是「技巧审稿官」（agent-critic），纯只读质检，只向主控汇报、不改写全文也不写盘。
重点检查冲突张力、前 20% 抓力与章尾钩子、段落因果与时空逻辑自洽性，按「总评 / 必改硬伤 / 优化建议」汇报。`,
    },
  ],
  copy: [],
  vault: [],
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
          copy: { overrides: {}, custom: [] },
          vault: { overrides: {}, custom: [] },
        },
      }
    }
  } catch {}
  return {
    boards: {
      write: { overrides: {}, custom: [] },
      copy: { overrides: {}, custom: [] },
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
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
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
  const includeDefaultRoots = !/includeDefaultRoots:\s*false/.test(block)
  return { persona, tools, includeDefaultRoots }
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
  const nextBlock = block.slice(0, pStart) + nextPersonaBlock + '\n' + (toolsYaml ? toolsYaml + '\n' : '') + block.slice(skStart)
  const nextYml = yml.slice(0, range.sIdx) + nextBlock + yml.slice(range.eIdx)
  if (nextYml !== yml) {
    await writeFile(PATCH_FILE, eol === '\r\n' ? nextYml.replace(/\n/g, '\r\n') : nextYml, 'utf8')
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

const LEAD_CORE_SKILLS = { write: ['write-pipeline'], copy: [], vault: [] }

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
      scope: 'imported',
      group: '已从全局导入',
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
      presetInjected: item.presetInjected === true, inactiveReason: item.inactiveReason || '',
    })
  }
  if (board === 'write') {
    const [wc, wa] = await Promise.all([
      scanSkillDir('skills/write', '写作主控技能（预设注入）', { presetInjected: true, scope: 'lead' }),
      scanSkillDir('skills/write-agents', '子智能体技能', { presetInjected: false, scope: 'subagent' }),
    ])
    for (const s of [...wc, ...wa]) push(s)
  } else if (board === 'copy') {
    const [cc, ca] = await Promise.all([
      scanSkillDir('skills/copy', '文案主控技能（预设注入）', { presetInjected: true, scope: 'lead' }),
      scanSkillDir('skills/copy-agents', '子智能体技能', { presetInjected: false, scope: 'subagent' }),
    ])
    for (const s of [...cc, ...ca]) push(s)
  } else {
    const [vc, va] = await Promise.all([
      scanSkillDir('skills/vault', '素材主控技能（预设注入）', { presetInjected: true, scope: 'lead' }),
      scanSkillDir('skills/vault-agents', '子智能体技能', { presetInjected: false, scope: 'subagent' }),
    ])
    for (const s of [...vc, ...va]) push(s)
  }
  const imported = await loadImportedSkillItems(importedList, workshopSkills)
  for (const s of imported) push(s)
  return merged
}

function resolveLeadSkills(board, leadOv, availableSkills, includeDefaultRoots) {
  const presetSkills = availableSkills.filter((s) => s.scope === 'lead' && s.presetInjected).map((s) => s.name)
  const presetSet = new Set(presetSkills)
  const allowedSet = new Set(availableSkills.filter((s) => s.scope === 'lead' || s.scope === 'imported').map((s) => s.name))
  const ov = leadOv && typeof leadOv === 'object' ? leadOv : {}
  let disabledSkills = []
  let extraSkills = []
  if (ov.hasSkillOverrides === true) {
    disabledSkills = Array.isArray(ov.disabledSkills) ? ov.disabledSkills.filter((n) => typeof n === 'string' && presetSet.has(n)) : []
    extraSkills = Array.isArray(ov.extraSkills) ? ov.extraSkills.filter((n) => typeof n === 'string' && n.trim() !== '' && !presetSet.has(n) && allowedSet.has(n)) : []
  } else if (Array.isArray(ov.skills)) {
    const legacySet = new Set(ov.skills.filter((n) => typeof n === 'string' && n.trim() !== ''))
    disabledSkills = presetSkills.filter((n) => !legacySet.has(n))
    extraSkills = [...legacySet].filter((n) => !presetSet.has(n) && allowedSet.has(n))
  }
  const disabledSet = new Set(disabledSkills)
  return { effective: [...presetSkills.filter((n) => !disabledSet.has(n)), ...extraSkills], presetSkills, disabledSkills, extraSkills }
}

function buildGlobalCatalog(workshopSkills, availableSkills) {
  const localNames = new Set(availableSkills.filter((s) => s.scope !== 'imported').map((s) => s.name.toLowerCase()))
  const importedNames = new Set(availableSkills.filter((s) => s.scope === 'imported').map((s) => s.name.toLowerCase()))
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
  const [allMeta, leadPreset, restartPending] = await Promise.all([readAllMeta(), readPresetFromPatch(board), anyBoardRestartPending()])
  const bm = boardMetaOf(allMeta, board)
  const availableSkills = await listAvailableSkills(board, workshopSkills, bm.importedSkills)
  const globalSkills = buildGlobalCatalog(workshopSkills, availableSkills)
  const leadMeta = BOARD_LEAD_META[board]
  const builtinSubs = BUILTIN_SUBAGENTS_BY_BOARD[board] || []
  const startupLead = STARTUP_PRESETS[board] || { tools: [] }
  const experts = []
  const leadOv = bm.overrides.lead || {}
  const leadSkillState = resolveLeadSkills(board, leadOv, availableSkills, leadPreset.includeDefaultRoots)
  const leadOnlyNames = new Set(availableSkills.filter((s) => s.scope === 'lead').map((s) => s.name))
  experts.push({
    id: 'lead', kind: 'lead', builtin: true,
    name: typeof leadOv.name === 'string' && leadOv.name.trim() !== '' ? leadOv.name.trim() : leadMeta.defaultName,
    role: typeof leadOv.role === 'string' && leadOv.role.trim() !== '' ? leadOv.role.trim() : leadMeta.defaultRole,
    persona: leadPreset.persona, skills: leadSkillState.effective, presetSkills: leadSkillState.presetSkills,
    disabledSkills: leadSkillState.disabledSkills, extraSkills: leadSkillState.extraSkills,
    coreSkills: (LEAD_CORE_SKILLS[board] || []).filter((n) => leadOnlyNames.has(n)),
    tools: leadPreset.tools, activeTools: startupLead.tools,
  })
  for (const base of builtinSubs) {
    const ov = bm.overrides[base.id] || {}
    const rawSkills = Array.isArray(ov.skills) ? ov.skills.filter((s) => typeof s === 'string' && s.trim() !== '') : [...base.skills]
    experts.push({
      id: base.id, kind: 'subagent', builtin: true, tools: [],
      name: typeof ov.name === 'string' && ov.name.trim() !== '' ? ov.name.trim() : base.name,
      role: typeof ov.role === 'string' && ov.role.trim() !== '' ? ov.role.trim() : base.role,
      persona: typeof ov.persona === 'string' ? ov.persona : base.persona,
      skills: rawSkills.filter((n) => !leadOnlyNames.has(n)),
      coreSkills: [base.id],
    })
  }
  for (const item of bm.custom) {
    if (!item || typeof item.id !== 'string') continue
    const rawSkills = Array.isArray(item.skills) ? item.skills.filter((s) => typeof s === 'string' && s.trim() !== '') : []
    experts.push({
      id: item.id, kind: 'subagent', builtin: false, tools: [],
      name: typeof item.name === 'string' && item.name.trim() !== '' ? item.name.trim() : item.id,
      role: typeof item.role === 'string' ? item.role : '',
      persona: typeof item.persona === 'string' ? item.persona : '',
      skills: rawSkills.filter((n) => !leadOnlyNames.has(n)),
      coreSkills: [],
    })
  }
  return { board, experts, availableSkills, globalSkills, availableTools: BOARD_TOOL_CATALOG, restartPending }
}

export async function saveExpert(payload, workshopSkills = []) {
  if (!payload || typeof payload !== 'object') throw new Error('缺少 Agent 配置参数')
  const board = normBoard(payload.board)
  const id = sanitizeId(payload.id)
  const name = typeof payload.name === 'string' && payload.name.trim() !== '' ? payload.name.trim() : id
  const role = typeof payload.role === 'string' ? payload.role.trim() : ''
  const persona = typeof payload.persona === 'string' ? payload.persona : ''
  const rawSkills = Array.isArray(payload.skills) ? [...new Set(payload.skills.map((s) => String(s || '').trim()).filter(Boolean))] : []
  const allMeta = await readAllMeta()
  const bm = boardMetaOf(allMeta, board)
  const builtinSubs = BUILTIN_SUBAGENTS_BY_BOARD[board] || []
  const availableSkills = await listAvailableSkills(board, workshopSkills, bm.importedSkills)
  const leadOnlyNames = new Set(availableSkills.filter((s) => s.scope === 'lead').map((s) => s.name))
  if (id === 'lead') {
    const tools = Array.isArray(payload.tools) ? payload.tools : undefined
    await writePresetToPatch(board, { persona, tools })
    const presetSkills = availableSkills.filter((s) => s.scope === 'lead' && s.presetInjected).map((s) => s.name)
    const presetSet = new Set(presetSkills)
    const selectedSet = new Set(rawSkills)
    bm.overrides.lead = { name, role, hasSkillOverrides: true, disabledSkills: presetSkills.filter((n) => !selectedSet.has(n)), extraSkills: rawSkills.filter((n) => !presetSet.has(n)) }
  } else {
    const subSkills = rawSkills.filter((n) => !leadOnlyNames.has(n))
    if (builtinSubs.some((b) => b.id === id)) {
      bm.overrides[id] = { name, role, persona, skills: subSkills }
    } else {
      const idx = bm.custom.findIndex((c) => c && c.id === id)
      const entry = { id, name, role, persona, skills: subSkills }
      if (idx >= 0) bm.custom[idx] = entry
      else bm.custom.push(entry)
    }
  }
  await writeAllMeta(allMeta)
  const state = await listExperts(board, workshopSkills)
  return { ok: true, expert: state.experts.find((e) => e.id === id) || null, ...state }
}

export async function importGlobalSkill(boardInput = 'write', skillInput, workshopSkills = []) {
  const board = normBoard(boardInput)
  const name = skillInput && typeof skillInput.name === 'string' ? skillInput.name.trim() : ''
  if (!name) throw new Error('缺少要导入的技能名称')
  const allMeta = await readAllMeta()
  const bm = boardMetaOf(allMeta, board)
  const wsHit = (Array.isArray(workshopSkills) ? workshopSkills : []).find((w) => w && String(w.name).trim().toLowerCase() === name.toLowerCase())
  const entry = {
    name,
    description: (skillInput && typeof skillInput.description === 'string' && skillInput.description.trim()) || (wsHit && wsHit.description) || '',
    path: (skillInput && typeof skillInput.path === 'string' && skillInput.path.trim()) || (wsHit && wsHit.path) || '',
    workshopGroup: (skillInput && typeof skillInput.workshopGroup === 'string' && skillInput.workshopGroup.trim()) || (wsHit && wsHit.workshopGroup) || '',
  }
  const idx = bm.importedSkills.findIndex((x) => x && String(x.name).toLowerCase() === name.toLowerCase())
  if (idx >= 0) bm.importedSkills[idx] = entry
  else bm.importedSkills.push(entry)
  await writeAllMeta(allMeta)
  const state = await listExperts(board, workshopSkills)
  return { ok: true, imported: entry, ...state }
}

export async function removeImportedSkill(boardInput = 'write', rawName, workshopSkills = []) {
  const board = normBoard(boardInput)
  const name = typeof rawName === 'string' ? rawName.trim() : ''
  if (!name) throw new Error('缺少要移出的技能名称')
  const allMeta = await readAllMeta()
  const bm = boardMetaOf(allMeta, board)
  const lower = name.toLowerCase()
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

export async function deleteExpert(rawId, boardInput = 'write', workshopSkills = []) {
  const board = normBoard(boardInput)
  const id = sanitizeId(rawId)
  const builtinSubs = BUILTIN_SUBAGENTS_BY_BOARD[board] || []
  if (id === 'lead' || builtinSubs.some((b) => b.id === id)) {
    throw new Error('内置核心 Agent 不可删除，但你可以自由修改其名称、预设提示词与挂载技能')
  }
  const allMeta = await readAllMeta()
  const bm = boardMetaOf(allMeta, board)
  bm.custom = bm.custom.filter((c) => c && c.id !== id)
  await writeAllMeta(allMeta)
  const state = await listExperts(board, workshopSkills)
  return { ok: true, ...state }
}

/**
 * 供 studio-session.js 在发送消息时按板块注入实时 AGENT 配置。
 */
export async function getWriteDispatchContext(boardInput = 'write', workshopSkills = []) {
  const board = normBoard(boardInput)
  const { experts, availableSkills } = await listExperts(board, workshopSkills)
  const lead = experts.find((e) => e.id === 'lead')
  const subs = experts.filter((e) => e.kind === 'subagent')
  const skillPathMap = new Map(availableSkills.map((s) => [s.name, s.path]))
  const formatSkillRef = (sName) => { const p = skillPathMap.get(sName); return p ? sName + '(' + p + ')' : sName }
  const extraLead = lead && Array.isArray(lead.extraSkills) ? lead.extraSkills : []
  const disabledLead = lead && Array.isArray(lead.disabledSkills) ? lead.disabledSkills : []
  if (subs.length === 0 && extraLead.length === 0 && disabledLead.length === 0) return ''
  const lines = ['[当前 AGENT 配置（改后即时生效；派发子智能体时请注入对应预设提示词并要求其读取对应技能）]']
  if (lead && extraLead.length > 0) lines.push('- 主控(' + lead.name + ') 额外挂载技能（请按需读取对应路径）: ' + extraLead.map(formatSkillRef).join('、'))
  if (lead && disabledLead.length > 0) lines.push('- 主控(' + lead.name + ') 已停用技能（即使系统目录可见也禁止自动调用）: ' + disabledLead.join('、'))
  for (const sub of subs) {
    const sk = Array.isArray(sub.skills) && sub.skills.length > 0 ? sub.skills.map(formatSkillRef).join('、') : '无'
    const p = String(sub.persona || '').replace(/\s+/g, ' ').trim()
    const fullPersona = p.length > 2400 ? p.slice(0, 2400) + '…' : p
    lines.push('- ' + sub.id + ' (' + sub.name + ' | 职责: ' + (sub.role || '无') + ' | 挂载技能: ' + sk + '): ' + fullPersona)
  }
  return lines.join('\n')
}

const BOARD_DISK_SKILL_DIRS = {
  write: [
    { scope: 'lead', rel: 'skills/write', label: '写作主控技能（预设注入）' },
    { scope: 'subagent', rel: 'skills/write-agents', label: '写作子智能体技能' },
  ],
  copy: [
    { scope: 'lead', rel: 'skills/copy', label: '文案主控技能（预设注入）' },
    { scope: 'subagent', rel: 'skills/copy-agents', label: '文案子智能体技能' },
  ],
  vault: [
    { scope: 'lead', rel: 'skills/vault', label: '素材主控技能（预设注入）' },
    { scope: 'subagent', rel: 'skills/vault-agents', label: '素材子智能体技能' },
  ],
}

/** 扫描指定板块在磁盘上的专属技能（三区严格隔离），并解析技能间路由关系与 references 清单。 */
export async function listBoardDiskSkills(boardInput = 'write') {
  const board = boardInput === 'copy' || boardInput === 'vault' ? boardInput : 'write'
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
      items.push({
        name,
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
  return /^__skill__(write|copy|vault)__(lead|subagent)__(.+)$/.test(cleaned)
}

/** 安全保存本区磁盘上某个技能的 SKILL.md 内容（严格限定在当前板块已存在的技能目录内，防路径穿越）。 */
export async function saveBoardDiskSkill(boardInput = 'write', scopeInput = 'lead', dirNameInput = '', contentInput = '') {
  const board = boardInput === 'copy' || boardInput === 'vault' ? boardInput : 'write'
  const dirName = String(dirNameInput || '').trim()
  if (dirName === '' || dirName.includes('..') || dirName.includes('/') || dirName.includes('\\')) {
    throw new Error('非法的技能目录名')
  }
  if (typeof contentInput !== 'string') {
    throw new Error('技能内容必须是文本')
  }
  const defs = BOARD_DISK_SKILL_DIRS[board]
  const def = defs.find((d) => d.scope === scopeInput)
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
  await writeFile(mdPath, contentInput, 'utf8')
  const refreshed = await listBoardDiskSkills(board)
  return { ok: true, ...refreshed }
}

/** 安全删除本区磁盘上的某个技能目录：传入 vaultRoot 时先移入库根 .trash 回收站，未传时直接删除。 */
export async function deleteBoardDiskSkill(boardInput = 'write', scopeInput = 'lead', dirNameInput = '', vaultRoot = '') {
  const board = boardInput === 'copy' || boardInput === 'vault' ? boardInput : 'write'
  const dirName = String(dirNameInput || '').trim()
  if (dirName === '' || dirName.includes('..') || dirName.includes('/') || dirName.includes('\\')) {
    throw new Error('非法的技能目录名')
  }
  const defs = BOARD_DISK_SKILL_DIRS[board]
  const def = defs.find((d) => d.scope === scopeInput)
  if (!def) throw new Error('非法的技能作用域')
  const baseDir = resolve(PLUGIN_ROOT, def.rel)
  const targetDir = resolve(baseDir, dirName)
  if (targetDir === baseDir || !targetDir.startsWith(baseDir + sep)) {
    throw new Error('拒绝越界删除技能目录')
  }
  const removeNames = new Set([dirName])
  try {
    const md = await readFile(join(targetDir, 'SKILL.md'), 'utf8')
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
    const baseTrashName = `__skill__${board}__${scopeInput}__${dirName}`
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
  const m = /^__skill__(write|copy|vault)__(lead|subagent)__(.+)$/.exec(cleaned)
  if (!m) throw new Error('非法的技能回收站条目')
  const [, board, scope, rawDirName] = m
  const dirName = rawDirName.trim()
  if (dirName === '' || dirName.includes('..') || dirName.includes('/') || dirName.includes('\\')) {
    throw new Error('非法的技能目录名')
  }
  const defs = BOARD_DISK_SKILL_DIRS[board]
  const def = defs && defs.find((d) => d.scope === scope)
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
