/**
 * 创作控制台「AGENT 配置」持久化模块（Host 侧）。
 *
 * 设计原则：
 *   1. 「预设提示词（Persona）」与「挂载技能（Skills）」彻底分离：
 *      · 主控（lead / write-assistant）的预设提示词与挂载工具直接读写 cordis.patch.yml；
 *      · 子智能体（大纲/设定官、人物官、主笔、技巧审稿官及自定义 Agent）的预设提示词、
 *        职责简介与挂载技能清单保存在 dataDir()/write-experts.json，改完保存后下一次派发
 *        由 studio-session.js 实时注入主控上下文，无需重启 DSH 即可生效。
 *   2. 挂载技能只从「已创建且可用的技能目录」中勾选（插件内置技能 + DSH 技能工坊全局技能）。
 */
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dataDir } from './store.js'

const PLUGIN_ROOT = dirname(fileURLToPath(import.meta.url))
const META_FILE = 'write-experts.json'
const PATCH_FILE = join(PLUGIN_ROOT, 'cordis.patch.yml')

export const WRITE_TOOL_CATALOG = [
  { id: 'doclib-tools', label: '工作区专用读写 (doclib_*)', desc: '只读全库、硬锁定仅写写作区（带即时快照）' },
  { id: 'tool-subagent', label: '子智能体派发 (subagent)', desc: '允许主控拉起子智能体并行干活' },
  { id: 'tool-subagent-control', label: '子智能体控制 (send_message / wait)', desc: '与空闲子智能体持续对话与等待回报' },
  { id: 'tool-goal', label: '目标追踪 (tool-goal)', desc: '长任务阶段目标追踪' },
  { id: 'tool-web', label: '联网搜索与读取 (tool-web)', desc: '联网查资料与读取网页' },
  { id: 'tool-session-query', label: '会话历史查询 (session-query)', desc: '查阅工作台历史会话记录' },
  { id: 'tool-skill', label: '技能加载器 (tool-skill)', desc: '允许模型按需读取已挂载的 SKILL.md' },
  { id: 'tool-fs', label: '通用文件读写 (tool-fs)', desc: '不建议开启：会绕过写作区目录隔离' },
  { id: 'tool-fs-search', label: '通用文件搜索 (tool-fs-search)', desc: '一般用 doclib_search 替代' },
  { id: 'tool-pwsh', label: 'Windows 终端 (tool-pwsh)', desc: '不建议开启：可执行任意本机命令' },
]

const TOOL_YAML_SNIPPETS = {
  'doclib-tools': `              - id: doclib-tools
                name: dsh-doclib/tools
                config:
                  writeAreas:
                    - 写作`,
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
  'tool-skill': `              - id: tool-skill
                name: '@deepseek-ai/dsh-tool-skill'`,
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

const BUILTIN_SUBAGENTS = [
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
]

function sanitizeId(raw) {
  const s = String(raw || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
  if (!s) throw new Error('Agent ID 不能为空（仅支持字母、数字、短横线或下划线）')
  if (s === '.' || s === '..' || s.includes('..')) throw new Error('非法的 Agent ID')
  return s
}

function metaPath() {
  return join(dataDir(), META_FILE)
}

async function readMeta() {
  try {
    const raw = JSON.parse(await readFile(metaPath(), 'utf8'))
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      return {
        overrides: raw.overrides && typeof raw.overrides === 'object' ? raw.overrides : {},
        custom: Array.isArray(raw.custom) ? raw.custom : [],
      }
    }
  } catch {}
  return { overrides: {}, custom: [] }
}

async function writeMeta(meta) {
  const file = metaPath()
  await mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  await writeFile(tmp, JSON.stringify(meta, null, 2), 'utf8')
  await rename(tmp, file)
}

function extractWritePresetRange(yml) {
  const startMarker = '        - id: preset-write-assistant'
  const endMarker = '\n        # ── 素材库专用预设'
  const sIdx = yml.indexOf(startMarker)
  if (sIdx < 0) return null
  const eIdx = yml.indexOf(endMarker, sIdx)
  return { sIdx, eIdx: eIdx >= 0 ? eIdx : yml.length }
}

async function readWritePresetFromPatch() {
  try {
    const yml = await readFile(PATCH_FILE, 'utf8')
    const range = extractWritePresetRange(yml)
    if (!range) return { persona: '', tools: ['doclib-tools', 'tool-subagent', 'tool-subagent-control', 'tool-goal', 'tool-web', 'tool-session-query', 'tool-skill'] }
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
    for (const item of WRITE_TOOL_CATALOG) {
      if (block.includes(`              - id: ${item.id}\n`) || block.includes(`              - id: ${item.id}\r\n`)) {
        tools.push(item.id)
      }
    }
    return { persona, tools }
  } catch {
    return { persona: '', tools: ['doclib-tools', 'tool-subagent', 'tool-subagent-control', 'tool-goal', 'tool-web', 'tool-session-query', 'tool-skill'] }
  }
}

/* 从预设片段里摘掉一个插件条目（14 空格缩进的 `- id: xxx` 起，到下一个同级条目或段尾）。 */
function removePluginEntry(block, id) {
  const marker = `              - id: ${id}\n`
  const start = block.indexOf(marker)
  if (start < 0) return block
  const rest = block.slice(start + marker.length)
  const next = rest.match(/\n {14}- id: /)
  const end = next ? start + marker.length + next.index + 1 : block.length
  return block.slice(0, start) + block.slice(end)
}

async function writeWritePresetToPatch({ persona, tools }) {
  const yml = await readFile(PATCH_FILE, 'utf8')
  const range = extractWritePresetRange(yml)
  if (!range) throw new Error('cordis.patch.yml 中未找到 preset-write-assistant 节点')
  const block = yml.slice(range.sIdx, range.eIdx)

  const pStart = block.indexOf('                  prefix: |-')
  const pEnd = pStart >= 0 ? block.indexOf('\n              - id: ', pStart) : -1
  if (pStart < 0 || pEnd < 0) throw new Error('cordis.patch.yml 中未找到写作助手 prefix 段落')

  const skStart = block.indexOf('              - id: skill-filesystem')
  if (skStart < 0) throw new Error('cordis.patch.yml 中未找到 skill-filesystem 段落')

  const head = block.slice(0, pStart)

  /* 尾部固定段（skill-filesystem 之后）里的插件不参与前面重排：
     同一个 id 在预设里出现两次，DSH 会当成重复插件。 */
  const wanted = new Set(Array.isArray(tools) ? tools.filter((id) => Boolean(TOOL_YAML_SNIPPETS[id])) : [])
  if (wanted.has('tool-pwsh') || wanted.has('tool-bash')) {
    /* Windows 走 pwsh、其它平台走 bash，成对开关，避免某一侧缺命令执行能力 */
    wanted.add('tool-pwsh')
    wanted.add('tool-bash')
  }
  let tail = block.slice(skStart)
  const tailOwned = Object.keys(TOOL_YAML_SNIPPETS).filter((id) => tail.includes(`              - id: ${id}\n`))
  for (const id of tailOwned) {
    if (wanted.has(id)) {
      /* 尾部已有这条，前面就不再重复写一遍 */
      wanted.delete(id)
      continue
    }
    tail = removePluginEntry(tail, id)
  }

  const cleanLines = String(persona || '').replace(/\r\n/g, '\n').split('\n').map((l) => (l === '' ? '' : '                    ' + l))
  const nextPersonaBlock = '                  prefix: |-\n' + cleanLines.join('\n')

  /* 按目录固定顺序输出，避免每次保存把插件顺序抖乱 */
  /* 用 SNIPPETS 的键序而不是目录序：tool-bash 不在目录里（成对开关的附属项），否则会被漏写 */
  const orderedIds = Object.keys(TOOL_YAML_SNIPPETS).filter((id) => wanted.has(id))
  const toolsYaml = orderedIds.map((id) => TOOL_YAML_SNIPPETS[id]).join('\n')

  const nextBlock = head + nextPersonaBlock + '\n' + (toolsYaml ? toolsYaml + '\n' : '') + tail
  const nextYml = yml.slice(0, range.sIdx) + nextBlock + yml.slice(range.eIdx)
  await writeFile(PATCH_FILE, nextYml, 'utf8')
}

async function scanSkillDir(relDir, groupLabel) {
  const out = []
  try {
    const entries = await readdir(join(PLUGIN_ROOT, relDir), { withFileTypes: true })
    for (const ent of entries) {
      if (!ent.isDirectory() || ent.name.startsWith('.')) continue
      const skillFile = join(PLUGIN_ROOT, relDir, ent.name, 'SKILL.md')
      let desc = ''
      try {
        const text = await readFile(skillFile, 'utf8')
        const m = text.match(/^description:\s*(.+)$/m)
        if (m) desc = m[1].trim()
      } catch {
        continue
      }
      out.push({
        name: ent.name,
        group: groupLabel,
        description: desc,
        path: `${relDir}/${ent.name}/SKILL.md`,
      })
    }
  } catch {}
  return out
}

export async function listAvailableSkills(workshopSkills = []) {
  const [writeCommon, writeAgents, copySkills] = await Promise.all([
    scanSkillDir('skills/write', '写作主控'),
    scanSkillDir('skills/write-agents', '子智能体技能'),
    scanSkillDir('skills/copy', '文案技能'),
  ])
  const seen = new Set()
  const merged = []
  const push = (item) => {
    if (!item || typeof item.name !== 'string' || item.name.trim() === '') return
    const key = item.name.trim()
    if (seen.has(key)) return
    seen.add(key)
    merged.push({
      name: key,
      group: item.group || '全局技能',
      description: item.description || '',
      path: item.path || '',
    })
  }
  for (const s of [...writeCommon, ...writeAgents, ...copySkills]) push(s)
  for (const s of workshopSkills) push(s)
  return merged
}

export async function listExperts(workshopSkills = []) {
  const [meta, leadPreset, availableSkills] = await Promise.all([
    readMeta(),
    readWritePresetFromPatch(),
    listAvailableSkills(workshopSkills),
  ])

  const experts = []
  const leadOv = meta.overrides.lead || {}
  experts.push({
    id: 'lead',
    name: typeof leadOv.name === 'string' && leadOv.name.trim() !== '' ? leadOv.name.trim() : '写作助手（主控）',
    kind: 'lead',
    builtin: true,
    role: typeof leadOv.role === 'string' && leadOv.role.trim() !== '' ? leadOv.role.trim() : '总调度 · 审核汇总 · 唯一写盘（DSH 预设）',
    persona: leadPreset.persona,
    skills: Array.isArray(leadOv.skills) ? leadOv.skills.filter((s) => typeof s === 'string' && s.trim() !== '') : ['write-pipeline'],
    tools: leadPreset.tools,
  })

  for (const base of BUILTIN_SUBAGENTS) {
    const ov = meta.overrides[base.id] || {}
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

  for (const item of meta.custom) {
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

  return { experts, availableSkills, availableTools: WRITE_TOOL_CATALOG }
}

export async function saveExpert(payload, workshopSkills = []) {
  if (!payload || typeof payload !== 'object') throw new Error('缺少 Agent 配置参数')
  const id = sanitizeId(payload.id)
  const name = typeof payload.name === 'string' && payload.name.trim() !== '' ? payload.name.trim() : id
  const role = typeof payload.role === 'string' ? payload.role.trim() : ''
  const persona = typeof payload.persona === 'string' ? payload.persona : ''
  const skills = Array.isArray(payload.skills)
    ? [...new Set(payload.skills.map((s) => String(s || '').trim()).filter(Boolean))]
    : []

  const meta = await readMeta()
  if (id === 'lead') {
    const tools = Array.isArray(payload.tools) ? payload.tools : undefined
    await writeWritePresetToPatch({ persona, tools })
    meta.overrides.lead = { name, role, skills }
  } else if (BUILTIN_SUBAGENTS.some((b) => b.id === id)) {
    meta.overrides[id] = { name, role, persona, skills }
  } else {
    const idx = meta.custom.findIndex((c) => c && c.id === id)
    const entry = { id, name, role, persona, skills }
    if (idx >= 0) meta.custom[idx] = entry
    else meta.custom.push(entry)
  }

  await writeMeta(meta)
  const state = await listExperts(workshopSkills)
  const expert = state.experts.find((e) => e.id === id) || null
  return { ok: true, expert, ...state }
}

export async function deleteExpert(rawId, workshopSkills = []) {
  const id = sanitizeId(rawId)
  if (id === 'lead' || BUILTIN_SUBAGENTS.some((b) => b.id === id)) {
    throw new Error('内置核心 Agent 不可删除，但你可以自由修改其名称、预设提示词与挂载技能')
  }
  const meta = await readMeta()
  meta.custom = meta.custom.filter((c) => c && c.id !== id)
  await writeMeta(meta)
  const state = await listExperts(workshopSkills)
  return { ok: true, ...state }
}

/**
 * 供 studio-session.js 在写入会话发消息时实时读取最新子智能体预设提示词与挂载技能。
 * 这样在面板修改子智能体配置后无需重启 DSH，下一轮派发立即生效。
 */
export async function getWriteDispatchContext() {
  const { experts } = await listExperts()
  const lead = experts.find((e) => e.id === 'lead')
  const subs = experts.filter((e) => e.kind === 'subagent')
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
