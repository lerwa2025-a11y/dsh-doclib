/**
 * 创作控制台「专家配置」持久化模块（Host 侧）。
 *
 * 职责：
 *   · 管理主控（写作助手）与各专业子智能体（大纲/设定官、人物官、主笔、技巧审稿官 + 用户自定义专家）
 *   · 预设提示词直接读写对应 SKILL.md，改完保存立即对下一次主控/子智能体调用生效
 *   · 专家元数据（名称、角色简介、挂载技能列表、自定义专家清单）保存在 dataDir()/write-experts.json
 */
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dataDir } from './store.js'

const PLUGIN_ROOT = dirname(fileURLToPath(import.meta.url))
const META_FILE = 'write-experts.json'

const BUILTIN_EXPERTS = [
  {
    id: 'lead',
    name: '写作助手（主控）',
    kind: 'lead',
    builtin: true,
    role: '总调度 · 审核汇总 · 唯一写盘',
    skillRelPath: 'skills/write/write-pipeline/SKILL.md',
    skills: ['write-pipeline'],
  },
  {
    id: 'agent-outline',
    name: '大纲/设定官',
    kind: 'subagent',
    builtin: true,
    role: '立意 · 总纲 · 卷章纲 · 设定审稿',
    skillRelPath: 'skills/write-agents/agent-outline/SKILL.md',
    skills: ['agent-outline'],
  },
  {
    id: 'agent-character',
    name: '人物官',
    kind: 'subagent',
    builtin: true,
    role: '人物档案 · OOC 与对白审稿',
    skillRelPath: 'skills/write-agents/agent-character/SKILL.md',
    skills: ['agent-character'],
  },
  {
    id: 'agent-writer',
    name: '主笔',
    kind: 'subagent',
    builtin: true,
    role: '单章正文初稿与局部精修',
    skillRelPath: 'skills/write-agents/agent-writer/SKILL.md',
    skills: ['agent-writer'],
  },
  {
    id: 'agent-critic',
    name: '技巧审稿官',
    kind: 'subagent',
    builtin: true,
    role: '冲突 · 悬念钩子 · 逻辑质检',
    skillRelPath: 'skills/write-agents/agent-critic/SKILL.md',
    skills: ['agent-critic'],
  },
]

function sanitizeId(raw) {
  const s = String(raw || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
  if (!s) throw new Error('专家 ID 不能为空（仅支持字母、数字、短横线或下划线）')
  if (s === '.' || s === '..' || s.includes('..')) throw new Error('非法的专家 ID')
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

async function readPromptSafe(relPath) {
  if (!relPath) return ''
  try {
    return await readFile(join(PLUGIN_ROOT, relPath), 'utf8')
  } catch {
    return ''
  }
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

export async function listAvailableSkills() {
  const [writeCommon, writeAgents, copySkills] = await Promise.all([
    scanSkillDir('skills/write', '写作主控'),
    scanSkillDir('skills/write-agents', '专家专属'),
    scanSkillDir('skills/copy', '文案技能'),
  ])
  return [...writeCommon, ...writeAgents, ...copySkills]
}

export async function listExperts() {
  const meta = await readMeta()
  const merged = []

  for (const base of BUILTIN_EXPERTS) {
    const ov = meta.overrides[base.id] || {}
    const prompt = await readPromptSafe(base.skillRelPath)
    merged.push({
      id: base.id,
      name: typeof ov.name === 'string' && ov.name.trim() !== '' ? ov.name.trim() : base.name,
      kind: base.kind,
      builtin: true,
      role: typeof ov.role === 'string' ? ov.role : base.role,
      skillRelPath: base.skillRelPath,
      skills: Array.isArray(ov.skills) ? ov.skills.filter((s) => typeof s === 'string' && s.trim() !== '') : [...base.skills],
      prompt,
    })
  }

  for (const item of meta.custom) {
    if (!item || typeof item.id !== 'string') continue
    const relPath = item.skillRelPath || `skills/write-agents/${item.id}/SKILL.md`
    const prompt = await readPromptSafe(relPath)
    merged.push({
      id: item.id,
      name: typeof item.name === 'string' && item.name.trim() !== '' ? item.name.trim() : item.id,
      kind: 'subagent',
      builtin: false,
      role: typeof item.role === 'string' ? item.role : '',
      skillRelPath: relPath,
      skills: Array.isArray(item.skills) ? item.skills.filter((s) => typeof s === 'string' && s.trim() !== '') : [item.id],
      prompt,
    })
  }

  const availableSkills = await listAvailableSkills()
  return { experts: merged, availableSkills }
}

export async function saveExpert(payload) {
  if (!payload || typeof payload !== 'object') throw new Error('缺少专家配置参数')
  const id = sanitizeId(payload.id)
  const name = typeof payload.name === 'string' && payload.name.trim() !== '' ? payload.name.trim() : id
  const role = typeof payload.role === 'string' ? payload.role.trim() : ''
  const skills = Array.isArray(payload.skills)
    ? [...new Set(payload.skills.map((s) => String(s || '').trim()).filter(Boolean))]
    : [id]
  const prompt = typeof payload.prompt === 'string' ? payload.prompt : ''

  const meta = await readMeta()
  const builtin = BUILTIN_EXPERTS.find((b) => b.id === id)
  const skillRelPath = builtin ? builtin.skillRelPath : `skills/write-agents/${id}/SKILL.md`

  if (builtin) {
    meta.overrides[id] = { name, role, skills }
  } else {
    const idx = meta.custom.findIndex((c) => c && c.id === id)
    const entry = { id, name, role, skills, skillRelPath }
    if (idx >= 0) meta.custom[idx] = entry
    else meta.custom.push(entry)
  }

  const absSkill = join(PLUGIN_ROOT, skillRelPath)
  await mkdir(dirname(absSkill), { recursive: true })
  const finalPrompt = prompt.trim() !== ''
    ? prompt
    : `---\nname: ${id}\ndescription: ${role || name}\n---\n# ${name}（${id}）\n\n## 通讯协议\n- 接收主控「写作助手」派发的任务，完成后按结构化格式回报主控，不直接写盘。\n`
  await writeFile(absSkill, finalPrompt.replace(/\r\n/g, '\n'), 'utf8')
  await writeMeta(meta)

  const state = await listExperts()
  const expert = state.experts.find((e) => e.id === id) || null
  return { ok: true, expert, ...state }
}

export async function deleteExpert(rawId) {
  const id = sanitizeId(rawId)
  if (BUILTIN_EXPERTS.some((b) => b.id === id)) {
    throw new Error('内置核心专家不可删除，但你可以自由修改其名称、提示词和挂载技能')
  }
  const meta = await readMeta()
  meta.custom = meta.custom.filter((c) => c && c.id !== id)
  await writeMeta(meta)
  const dir = join(PLUGIN_ROOT, 'skills/write-agents', id)
  try { await rm(dir, { recursive: true, force: true }) } catch {}
  const state = await listExperts()
  return { ok: true, ...state }
}
