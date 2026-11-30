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
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dataDir } from './store.js'

const PLUGIN_ROOT = dirname(fileURLToPath(import.meta.url))
const META_FILE = 'write-experts.json'
const PATCH_FILE = join(PLUGIN_ROOT, 'cordis.patch.yml')

/** 仅存于当前进程内存：修改 cordis.patch.yml 后置为 true，重启 DSH 后自动归零。 */
let restartPending = false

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
  { id: 'tool-pwsh', label: 'Windows 终端 (tool-pwsh)', desc: '可执行本机命令或拉起浏览器（素材区默认开启）' },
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
    defaultSkills: ['write-pipeline', 'write-inspiration'],
  },
  copy: {
    presetId: 'preset-copy-assistant',
    defaultName: '文案助手（主控）',
    defaultRole: '文案撰写 · 拆书 · 润色与起标题（DSH 预设）',
    defaultSkills: ['copy-polish', 'copy-title', 'copy-outline', 'copy-short-analyze'],
  },
  vault: {
    presetId: 'preset-material-assistant',
    defaultName: '素材助手（主控）',
    defaultRole: '素材归档 · 多模态生成 · 浏览器搜集（DSH 预设）',
    defaultSkills: [],
  },
}

const BUILTIN_SUBAGENTS_BY_BOARD = {
  write: [
    {
      id: 'agent-outline',
      name: '大纲/设定官',
      kind: 'subagent',
      builtin: true,
      role: '立意 · 总纲 · 卷章纲 · 设定审稿',
      skills: ['agent-outline'],
      persona: `你是「大纲/设定官」（agent-outline），由写作台主控派发唤醒，只向主控汇报、不直接写盘。
遵循小步粒度：卷纲每次只出 1 卷；章纲每次默认只出 5 章细纲（含出场人物、核心冲突、3 个节拍、章尾钩子）。
审稿模式时只读核查时间线、规则战力是否吃书及伏笔回收情况，按「必改硬伤 / 可选提醒」汇报具体段落。`,
    },
    {
      id: 'agent-character',
      name: '人物官',
      kind: 'subagent',
      builtin: true,
      role: '人物档案 · OOC 与对白审稿',
      skills: ['agent-character'],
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
    all.boards[board] = { overrides: {}, custom: [] }
  }
  const bm = all.boards[board]
  if (!bm.overrides || typeof bm.overrides !== 'object') bm.overrides = {}
  if (!Array.isArray(bm.custom)) bm.custom = []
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

async function readPresetFromPatch(board) {
  const leadMeta = BOARD_LEAD_META[board]
  try {
    const yml = await readFile(PATCH_FILE, 'utf8')
    const range = extractPresetRange(yml, leadMeta.presetId)
    if (!range) return { persona: '', tools: [] }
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
      if (block.includes(`              - id: ${item.id}\n`) || block.includes(`              - id: ${item.id}\r\n`)) {
        tools.push(item.id)
      }
    }
    return { persona, tools }
  } catch {
    return { persona: '', tools: [] }
  }
}

async function writePresetToPatch(board, { persona, tools }) {
  const leadMeta = BOARD_LEAD_META[board]
  const yml = await readFile(PATCH_FILE, 'utf8')
  const range = extractPresetRange(yml, leadMeta.presetId)
  if (!range) throw new Error(`cordis.patch.yml 中未找到 ${leadMeta.presetId} 节点`)
  const block = yml.slice(range.sIdx, range.eIdx)

  const pStart = block.indexOf('                  prefix: |-')
  const pEnd = pStart >= 0 ? block.indexOf('\n              - id: ', pStart) : -1
  if (pStart < 0 || pEnd < 0) throw new Error(`cordis.patch.yml 中未找到 ${leadMeta.presetId} 的 prefix 段落`)

  const skStart = block.indexOf('              - id: skill-filesystem')
  if (skStart < 0) throw new Error(`cordis.patch.yml 中未找到 ${leadMeta.presetId} 的 skill-filesystem 段落`)

  const cleanLines = String(persona || '').replace(/\r\n/g, '\n').split('\n').map((l) => (l === '' ? '' : '                    ' + l))
  const nextPersonaBlock = '                  prefix: |-\n' + cleanLines.join('\n')

  const snippets = toolYamlSnippetsFor(board)
  const orderedIds = BOARD_TOOL_CATALOG.map((t) => t.id)
  const chosenSet = new Set(Array.isArray(tools) ? tools : [])
  const selectedIds = orderedIds.filter((id) => chosenSet.has(id) && Boolean(snippets[id]))
  if (selectedIds.includes('tool-pwsh')) {
    const idx = selectedIds.indexOf('tool-pwsh')
    selectedIds.splice(idx + 1, 0, 'tool-bash')
  }
  const toolsYaml = selectedIds.map((id) => snippets[id]).join('\n')

  const nextBlock =
    block.slice(0, pStart) +
    nextPersonaBlock +
    '\n' +
    (toolsYaml ? toolsYaml + '\n' : '') +
    block.slice(skStart)

  const nextYml = yml.slice(0, range.sIdx) + nextBlock + yml.slice(range.eIdx)
  await writeFile(PATCH_FILE, nextYml, 'utf8')
  restartPending = true
}

async function scanSkillDir(relDir, groupLabel) {
  const out = []
  try {
    const entries = await readdir(join(PLUGIN_ROOT, relDir), { withFileTypes: true })
    for (const ent of entries) {
      if (!ent.isDirectory() || ent.name.startsWith('.')) continue
      const skillFile = join(PLUGIN_ROOT, relDir, ent.name, 'SKILL.md')
      let text = ''
      try {
        text = await readFile(skillFile, 'utf8')
      } catch {
        continue
      }
      let desc = ''
      const m = text.match(/^description:\s*(.+)$/m)
      if (m) desc = m[1].trim()
      out.push({
        name: ent.name,
        group: groupLabel,
        description: desc,
        path: `${relDir}/${ent.name}/SKILL.md`,
        content: text,
      })
    }
  } catch {}
  return out
}

export async function listAvailableSkills(boardInput = 'write', workshopSkills = []) {
  const board = normBoard(boardInput)
  const seen = new Set()
  const merged = []
  const push = (item) => {
    if (!item || typeof item.name !== 'string' || item.name.trim() === '') return
    const key = item.name.trim()
    if (seen.has(key)) return
    seen.add(key)
    merged.push({
      name: key,
      group: item.group || '可用技能',
      description: item.description || '',
      path: item.path || '',
      content: typeof item.content === 'string' ? item.content : '',
    })
  }

  if (board === 'write') {
    const [writeCommon, writeAgents] = await Promise.all([
      scanSkillDir('skills/write', '写作主控'),
      scanSkillDir('skills/write-agents', '子智能体技能'),
    ])
    for (const s of [...writeCommon, ...writeAgents]) push(s)
  } else if (board === 'copy') {
    const [copySkills, copyAgents] = await Promise.all([
      scanSkillDir('skills/copy', '文案技能'),
      scanSkillDir('skills/copy-agents', '文案子智能体'),
    ])
    for (const s of [...copySkills, ...copyAgents]) push(s)
  } else {
    const vaultAgents = await scanSkillDir('skills/vault-agents', '素材子智能体')
    for (const s of vaultAgents) push(s)
    for (const s of workshopSkills) push(s)
  }

  return merged
}

export async function listExperts(boardInput = 'write', workshopSkills = []) {
  const board = normBoard(boardInput)
  const [allMeta, leadPreset, availableSkills] = await Promise.all([
    readAllMeta(),
    readPresetFromPatch(board),
    listAvailableSkills(board, workshopSkills),
  ])
  const bm = boardMetaOf(allMeta, board)
  const leadMeta = BOARD_LEAD_META[board]
  const builtinSubs = BUILTIN_SUBAGENTS_BY_BOARD[board] || []

  const experts = []
  const leadOv = bm.overrides.lead || {}
  experts.push({
    id: 'lead',
    name: typeof leadOv.name === 'string' && leadOv.name.trim() !== '' ? leadOv.name.trim() : leadMeta.defaultName,
    kind: 'lead',
    builtin: true,
    role: typeof leadOv.role === 'string' && leadOv.role.trim() !== '' ? leadOv.role.trim() : leadMeta.defaultRole,
    persona: leadPreset.persona,
    skills: Array.isArray(leadOv.skills) ? leadOv.skills.filter((s) => typeof s === 'string' && s.trim() !== '') : [...leadMeta.defaultSkills],
    tools: leadPreset.tools,
  })

  for (const base of builtinSubs) {
    const ov = bm.overrides[base.id] || {}
    experts.push({
      id: base.id,
      name: typeof ov.name === 'string' && ov.name.trim() !== '' ? ov.name.trim() : base.name,
      kind: 'subagent',
      builtin: true,
      role: typeof ov.role === 'string' && ov.role.trim() !== '' ? ov.role.trim() : base.role,
      persona: typeof ov.persona === 'string' ? ov.persona : base.persona,
      skills: Array.isArray(ov.skills) ? ov.skills.filter((s) => typeof s === 'string' && s.trim() !== '') : [...base.skills],
      tools: [],
    })
  }

  for (const item of bm.custom) {
    if (!item || typeof item.id !== 'string') continue
    experts.push({
      id: item.id,
      name: typeof item.name === 'string' && item.name.trim() !== '' ? item.name.trim() : item.id,
      kind: 'subagent',
      builtin: false,
      role: typeof item.role === 'string' ? item.role : '',
      persona: typeof item.persona === 'string' ? item.persona : '',
      skills: Array.isArray(item.skills) ? item.skills.filter((s) => typeof s === 'string' && s.trim() !== '') : [],
      tools: [],
    })
  }

  return { board, experts, availableSkills, availableTools: BOARD_TOOL_CATALOG, restartPending }
}

export async function saveExpert(payload, workshopSkills = []) {
  if (!payload || typeof payload !== 'object') throw new Error('缺少 Agent 配置参数')
  const board = normBoard(payload.board)
  const id = sanitizeId(payload.id)
  const name = typeof payload.name === 'string' && payload.name.trim() !== '' ? payload.name.trim() : id
  const role = typeof payload.role === 'string' ? payload.role.trim() : ''
  const persona = typeof payload.persona === 'string' ? payload.persona : ''
  const skills = Array.isArray(payload.skills)
    ? [...new Set(payload.skills.map((s) => String(s || '').trim()).filter(Boolean))]
    : []

  const allMeta = await readAllMeta()
  const bm = boardMetaOf(allMeta, board)
  const builtinSubs = BUILTIN_SUBAGENTS_BY_BOARD[board] || []

  if (id === 'lead') {
    const tools = Array.isArray(payload.tools) ? payload.tools : undefined
    await writePresetToPatch(board, { persona, tools })
    bm.overrides.lead = { name, role, skills }
  } else if (builtinSubs.some((b) => b.id === id)) {
    bm.overrides[id] = { name, role, persona, skills }
  } else {
    const idx = bm.custom.findIndex((c) => c && c.id === id)
    const entry = { id, name, role, persona, skills }
    if (idx >= 0) bm.custom[idx] = entry
    else bm.custom.push(entry)
  }

  await writeAllMeta(allMeta)
  const state = await listExperts(board, workshopSkills)
  const expert = state.experts.find((e) => e.id === id) || null
  return { ok: true, expert, ...state }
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
export async function getWriteDispatchContext(boardInput = 'write') {
  const board = normBoard(boardInput)
  const { experts } = await listExperts(board)
  const lead = experts.find((e) => e.id === 'lead')
  const subs = experts.filter((e) => e.kind === 'subagent')
  if (subs.length === 0 && (!lead || !Array.isArray(lead.skills) || lead.skills.length === 0)) return ''
  const lines = ['[当前 AGENT 配置（改后即时生效；派发子智能体时请注入对应预设提示词并要求其加载对应技能）]']
  if (lead && Array.isArray(lead.skills) && lead.skills.length > 0) {
    lines.push(`- 主控(${lead.name}) 挂载技能: ${lead.skills.join('、')}`)
  }
  for (const sub of subs) {
    const sk = Array.isArray(sub.skills) && sub.skills.length > 0 ? sub.skills.join('、') : '无'
    const p = String(sub.persona || '').replace(/\s+/g, ' ').trim()
    const brief = p.length > 260 ? p.slice(0, 260) + '…' : p
    lines.push(`- ${sub.id} (${sub.name} | 职责: ${sub.role || '无'} | 挂载技能: ${sk}): ${brief}`)
  }
  return lines.join('\n')
}
