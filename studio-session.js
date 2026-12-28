// studio-session.js —— 工作台会话管理（Host 侧）
//
// 2026-11-18 最终方案：sessionController + 显式激活会话（照抄 ds-bot）。
//
// ── 演进过程（别走回头路）──────────────────────────────────
//   ✗ agents.create() + AgentHandle
//       handle 一失效会话就接不上（切走/刷新/重启全废）
//
//   ✗ sessionController.prompt() 裸调
//       官方文档说 prompt 会「after explicitly resuming its Session」，
//       但实测 resume 出来的 Agent 发完一轮就休眠：
//       用户必须在 DSH 会话页点一次会话把它彻底激活，回来才能用。
//       这就是大王说的「跳来跳去」。
//
//   ✓ sessionController + resolveAgent() 显式激活
//       ds-bot 的做法（src/host/delivery.js:11 + capabilities.js:423）：
//           const r = await ctx.sessionController.resolveAgent(sessionId)
//           if ('error' in r) throw ...
//           const agent = r.agent            // 活 Agent
//           trackAgent(agent)                // 持 WeakRef 防回收
//       然后再 prompt / selectModel。这样不需要任何跳转。
//
// ── 关键 API（Service 目录查证）──────────────────────────
//   resolveAgent(sessionId) -> { agent } | { error }   ← 激活会话
//   prompt(request, signal)                             ← 发消息（signal 必传）
//   wait(request, signal)                               ← 等回复（signal 必传）
//   selectModel(request)                                ← 选模型
//   modelCatalog()                                      ← 全局模型列表（不需会话）
//   state(request, signal)                              ← 会话状态（signal 必传）
//   create({ workspaceId/cwd, agentPreset })            ← 建会话
//   workspaceRegistry.archiveSession(sessionId)         ← 删除
//
// 全程不碰磁盘、不改任何文档。

import { mkdir } from 'node:fs/promises'
import { getWriteDispatchContext } from './write-experts.js'

/** 取 sessionController（可选服务，拿不到就明确报错）。 */
function ctrlOf(ctx) {
  const service = typeof ctx.get === 'function' ? ctx.get('sessionController') : undefined
  if (!service || typeof service.create !== 'function') return undefined
  return service
}

/**
 * 活 Agent 的缓存：sessionId -> WeakRef<Agent>。
 *
 * 为什么必须持有：
 *   不持有时 Agent 可能被回收，下次还得重新 resolve（慢，且偶发失败）。
 *   ds-bot 用 WeakRef 而不是强引用，避免插件长期占住内存。
 *   这里照抄，并在 Agent 卸载时清掉。
 */
const liveAgents = new Map()

/**
 * 激活一个会话，返回活 Agent。
 *
 * 这是「不用跳转就能对话」的关键：先让 DSH 把会话的 Agent 拉起来，
 * 之后 prompt / selectModel 直接作用在活 Agent 上。
 *
 * @returns { agent, reused }
 */
async function activateSession(ctx, sessionId, options) {
  const ctrl = ctrlOf(ctx)
  if (!ctrl || typeof ctrl.resolveAgent !== 'function') throw new Error('no-session-controller')
  const force = Boolean(options && options.force === true)

  /* 已缓存且还活着：仅在非强制刷新时直接复用；发送/预热时走 resolveAgent 确保已休眠 Agent 真正被拉起 */
  const cached = liveAgents.get(sessionId)
  const alive = cached && typeof cached.deref === 'function' ? cached.deref() : undefined
  if (alive && !force) return { agent: alive, reused: true }

  /* 否则让 DSH 解析/恢复这个会话 */
  const resolved = await ctrl.resolveAgent(sessionId)
  if (resolved && resolved.error) {
    liveAgents.delete(sessionId)
    const code = resolved.error.code || 'session/unavailable'
    throw new Error(code)
  }
  const agent = resolved && resolved.agent
  if (!agent) {
    liveAgents.delete(sessionId)
    throw new Error('session/unavailable')
  }

  liveAgents.set(sessionId, new WeakRef(agent))
  return { agent, reused: Boolean(alive && alive === agent) }
}

export function isSessionActivated(sessionId) {
  if (typeof sessionId !== 'string' || sessionId === '') return false
  const cached = liveAgents.get(sessionId)
  const alive = cached && typeof cached.deref === 'function' ? cached.deref() : undefined
  return Boolean(alive)
}

/**
 * 建一个工作台会话。
 *
 * @param ctx     插件上下文
 * @param options { root, preset }
 *   root   —— 真实库根（会话 cwd）
 *   preset —— agent 预设 id（没有就不带）
 * @returns { sessionId }
 */
export async function openSession(ctx, options) {
  const root = options && typeof options.root === 'string' ? options.root : ''
  const preset = options && typeof options.preset === 'string' ? options.preset : ''
  if (root === '') throw new Error('no-workspace')

  const ctrl = ctrlOf(ctx)
  if (!ctrl) throw new Error('no-session-controller')

  /* 确保板块工作区目录存在（如 工作台/写作、工作台/文案） */
  try { await mkdir(root, { recursive: true }) } catch {}

  /*
   * 优先用 workspaceId（会话归属工作区，打开时不必再选）；
   * 拿不到就退回 cwd（按目录建）。两者 DSH 只认其一。
   */
  const request = {}
  const workspaces = typeof ctx.get === 'function' ? ctx.get('workspaceRegistry') : undefined
  if (workspaces && typeof workspaces.resolveByPath === 'function') {
    try {
      const ws = await workspaces.resolveByPath(root)
      if (ws && typeof ws.id === 'string' && ws.id !== '') request.workspaceId = ws.id
    } catch {
      /* 解析失败就退回 cwd */
    }
  }
  if (request.workspaceId === undefined) request.cwd = root
  if (preset !== '') request.agentPreset = preset

  const value = await ctrl.create(request)
  const sessionId = value && typeof value.sessionId === 'string' ? value.sessionId : ''
  if (sessionId === '') throw new Error('session-create-failed')
  const title = options && typeof options.title === 'string' ? options.title.trim() : ''
  if (title !== '' && typeof ctrl.rename === 'function') {
    try {
      await ctrl.rename({ sessionId, title })
    } catch {
      /* 重命名失败不阻断新建会话 */
    }
  }
  return { sessionId, title }
}

/**
 * 往会话塞一条用户消息。
 *
 * mode: 'queue' —— 排成下一轮（工作台场景要的就是这个）。
 */

const BOARD_ROLE_GUIDE = {
  write: '[写作区共创助手] 你是专业小说共创助手。磁盘结构：写作/<项目>/正文/<卷>/<章>.md、设定/<分类>.md、人物/<人名>.md。请结合当前书目、章节、设定与人物保持人设口吻和伏笔连贯；如需直接修改文件，请读写对应路径。',
  copy: '[素材区资料与文案助手] 你正在协助用户管理 素材/ 下的笔记、文案、电子书与多媒体资料，并协助撰写、润色与打磨 素材/文案/ 下的文案稿件。工作台已内置「配音台」，需要给文档/文案配音时请优先调用 doclib_tts_dub（及 doclib_tts_voices）直接合成音频到 素材/音频/。',
  vault: '[素材区资料与文案助手] 你正在协助用户管理 素材/ 下的笔记、文案、电子书与多媒体资料，并协助撰写、润色与打磨 素材/文案/ 下的文案稿件。工作台已内置「配音台」，需要给文档/文案配音时请优先调用 doclib_tts_dub（及 doclib_tts_voices）直接合成音频到 素材/音频/。',
}

/**
 * 工作台前端实时焦点快照（供桌面悬浮宠物判断当前工作台是否正打开着某篇文档）。
 * 规则：
 *   1. 只有工作台页面处于可见态（pageVisible === true）、心跳未过期（45s 内）、
 *      且当前停留在对应内容板块（vault / write，而非悬浮宠物主页 / 配音台 / 控制台 / 回收站），
 *      才视为用户「当前正在看某篇文档」；
 *   2. 否则悬浮宠物对话不注入陈旧文档，并显式写入「当前打开: 无」，避免与同会话早期轮次串台；
 *   3. 写作助手即使未打开具体章节，也始终保留宠物端当前选中的写作项目作用域约束，防止跨书串项目。
 */
const workbenchFocusState = {
  root: '',
  activeTab: 'away',
  pageVisible: false,
  updatedAt: 0,
  vaultDoc: null,
  writeDoc: null,
}

export function updateWorkbenchFocus(patch = {}) {
  if (!patch || typeof patch !== 'object') return { ok: true }
  if (typeof patch.root === 'string') workbenchFocusState.root = patch.root.trim()
  if (typeof patch.activeTab === 'string' && patch.activeTab.trim() !== '') {
    workbenchFocusState.activeTab = patch.activeTab.trim()
  }
  if (typeof patch.pageVisible === 'boolean') {
    workbenchFocusState.pageVisible = patch.pageVisible
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'vaultDoc')) {
    const vd = patch.vaultDoc
    workbenchFocusState.vaultDoc = (vd && typeof vd === 'object' && typeof vd.filePath === 'string' && vd.filePath.trim() !== '')
      ? { ...vd }
      : null
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'writeDoc')) {
    const wd = patch.writeDoc
    workbenchFocusState.writeDoc = (wd && typeof wd === 'object' && typeof wd.filePath === 'string' && wd.filePath.trim() !== '')
      ? { ...wd }
      : null
  }
  workbenchFocusState.updatedAt = Date.now()
  return { ok: true, updatedAt: workbenchFocusState.updatedAt }
}

export function getWorkbenchFocusSnapshot(expectedRoot) {
  const now = Date.now()
  const rootMatch = !expectedRoot || !workbenchFocusState.root || workbenchFocusState.root === expectedRoot
  const isFresh = Boolean(
    workbenchFocusState.pageVisible === true
    && rootMatch
    && workbenchFocusState.updatedAt > 0
    && (now - workbenchFocusState.updatedAt) < 45000,
  )
  const activeTab = isFresh ? workbenchFocusState.activeTab : 'away'
  return {
    ok: true,
    isFresh,
    root: workbenchFocusState.root,
    activeTab,
    pageVisible: isFresh,
    updatedAt: workbenchFocusState.updatedAt,
    vaultDoc: isFresh && activeTab === 'vault' ? workbenchFocusState.vaultDoc : null,
    writeDoc: isFresh && activeTab === 'write' ? workbenchFocusState.writeDoc : null,
    anyOpenDoc: isFresh
      ? (activeTab === 'vault'
        ? workbenchFocusState.vaultDoc
        : (activeTab === 'write' ? workbenchFocusState.writeDoc : (workbenchFocusState.vaultDoc || workbenchFocusState.writeDoc)))
      : (workbenchFocusState.vaultDoc || workbenchFocusState.writeDoc || null),
  }
}

export function resolvePetChatContext({ root, board, writeProject, detachDoc } = {}) {
  const b = board === 'write' ? 'write' : 'vault'
  const snap = getWorkbenchFocusSnapshot(root)
  if (b === 'vault') {
    if (!detachDoc && snap.isFresh && snap.activeTab === 'vault' && snap.vaultDoc && snap.vaultDoc.filePath) {
      return { ...snap.vaultDoc, fromPetLiveWorkbench: true }
    }
    return { noActiveDoc: true }
  }
  const projPath = typeof writeProject === 'string' ? writeProject.trim().replaceAll('\\', '/') : ''
  const projTitle = projPath ? (projPath.split('/').pop() || '') : ''
  if (
    !detachDoc
    && snap.isFresh
    && snap.activeTab === 'write'
    && snap.writeDoc
    && snap.writeDoc.filePath
    && (!projPath || snap.writeDoc.projectPath === projPath)
  ) {
    return {
      ...snap.writeDoc,
      projectTitle: snap.writeDoc.projectTitle || projTitle,
      projectPath: snap.writeDoc.projectPath || projPath,
      fromPetLiveWorkbench: true,
    }
  }
  return {
    ...(projTitle ? { projectTitle: projTitle } : {}),
    ...(projPath ? { projectPath: projPath } : {}),
    noActiveDoc: true,
  }
}

/**
 * 把前端传来的当前工作区状态压成紧凑上下文块。
 * 规则：500字以内直接附带完整正文片段；超过500字则片段不超过200字。
 */
export function buildContextHeader(board, context) {
  const b = typeof board === 'string' ? board.trim() : ''
  const guide = BOARD_ROLE_GUIDE[b] || ''
  const ctx = context && typeof context === 'object' ? context : null
  if (guide === '' && !ctx) return ''

  const lines = []
  if (guide !== '') lines.push(guide)

  if (ctx) {
    if (typeof ctx.projectTitle === 'string' && ctx.projectTitle !== '') {
      const p = typeof ctx.projectPath === 'string' && ctx.projectPath !== '' ? ' (' + ctx.projectPath + ')' : ''
      lines.push('当前项目: ' + ctx.projectTitle + p)
      if (b === 'write' && typeof ctx.projectPath === 'string' && ctx.projectPath !== '') {
        lines.push('【作用域约束】仅围绕项目《' + ctx.projectTitle + '》（' + ctx.projectPath + '）创作；除非用户明确点名对比其他作品，禁止读取或引用 写作/ 下的其他项目目录。')
      }
    }
    if (typeof ctx.volumeTitle === 'string' && ctx.volumeTitle !== '') {
      lines.push('当前卷: ' + ctx.volumeTitle)
    }
    if (typeof ctx.filePath === 'string' && ctx.filePath !== '') {
      const kind = typeof ctx.docKind === 'string' && ctx.docKind !== '' ? '[' + ctx.docKind + '] ' : ''
      const title = typeof ctx.fileTitle === 'string' && ctx.fileTitle !== '' ? ctx.fileTitle : ''
      const words = typeof ctx.words === 'number' ? ' | ' + ctx.words + '字' : ''
      const dirty = ctx.dirty === true ? ' | 有未保存改动' : ''
      const status = typeof ctx.status === 'string' && ctx.status !== '' ? ' | 状态:' + ctx.status : ''
      lines.push('当前打开: ' + kind + title + ' (' + ctx.filePath + ')' + words + status + dirty)
    } else if (ctx.noActiveDoc === true) {
      lines.push('当前打开: 无（用户当前通过悬浮宠物独立对话，未在工作台打开具体文档；除非用户明确指明文件名或要求继续处理上一轮文件，否则请勿默认关联或改动历史消息中曾打开过的文件）')
    }
    if (Array.isArray(ctx.mentions) && ctx.mentions.length > 0) {
      const refs = ctx.mentions
        .filter((m) => m && typeof m.path === 'string' && m.path !== '')
        .slice(0, 6)
        .map((m) => (m.label ? m.label + '(' + m.path + ')' : m.path))
      if (refs.length > 0) lines.push('引用文件: ' + refs.join('、'))
    }
    if (typeof ctx.excerpt === 'string' && ctx.excerpt.trim() !== '') {
      const mode = ctx.excerptMode === 'full' ? 'full' : 'excerpt'
      const limit = mode === 'full' ? 500 : 200
      const raw = ctx.excerpt.trim()
      const clipped = raw.length > limit ? raw.slice(0, limit) + '…' : raw
      const label = mode === 'full'
        ? '正文全文(500字内)'
        : (ctx.excerptMode === 'selection' ? '选中片段(<=200字)' : '光标/末尾片段(<=200字)')
      lines.push(label + ':\n' + clipped)
    }
  }

  if (lines.length === 0) return ''
  return '<!-- dsh-ctx:start -->\n' + lines.join('\n') + '\n<!-- dsh-ctx:end -->\n'
}

export async function sendToSession(ctx, options) {
  const sessionId = options && typeof options.sessionId === 'string' ? options.sessionId : ''
  const text = options && typeof options.text === 'string' ? options.text : ''
  const board = options && typeof options.board === 'string' ? options.board : ''
  const context = options && options.context ? options.context : null
  const rawImages = Array.isArray(options && options.images) ? options.images : []
  const validImages = rawImages
    .filter((img) => img && typeof img.dataBase64 === 'string' && img.dataBase64 !== '')
    .slice(0, 6)
    .map((img) => ({
      path: typeof img.path === 'string' ? img.path : '',
      absPath: typeof img.absPath === 'string' ? img.absPath : '',
      mimeType: typeof img.mimeType === 'string' && img.mimeType.startsWith('image/') ? img.mimeType : 'image/jpeg',
      dataBase64: img.dataBase64.replace(/^data:[^;]+;base64,/, ''),
    }))
  if (sessionId === '') throw new Error('no-session')
  if (text.trim() === '' && validImages.length === 0) throw new Error('empty-text')
  let header = buildContextHeader(board, context)
  if (validImages.length > 0) {
    const imgLines = validImages
      .filter((img) => img.path !== '')
      .map((img) => '[附带图片] ' + img.path + (img.absPath ? ' (' + img.absPath + ')' : ''))
    if (imgLines.length > 0) {
      const block = imgLines.join('\n')
      if (header.includes('<!-- dsh-ctx:end -->')) {
        header = header.replace('<!-- dsh-ctx:end -->', () => block + '\n<!-- dsh-ctx:end -->')
      } else {
        header = '<!-- dsh-ctx:start -->\n' + block + '\n<!-- dsh-ctx:end -->\n' + header
      }
    }
  }
  if (board === 'write' || board === 'copy' || board === 'vault') {
    const agentBlock = await getWriteDispatchContext(board).catch(() => '')
    if (agentBlock) {
      if (header.includes('<!-- dsh-ctx:end -->')) {
        header = header.replace('<!-- dsh-ctx:end -->', () => agentBlock + '\n<!-- dsh-ctx:end -->')
      } else {
        header = '<!-- dsh-ctx:start -->\n' + agentBlock + '\n<!-- dsh-ctx:end -->\n' + header
      }
    }
  }
  const userBody = text.trim() !== '' ? text : '请查看附带的图片。'
  const payloadText = header !== '' ? header + userBody : userBody

  const ctrl = ctrlOf(ctx)
  if (!ctrl || typeof ctrl.prompt !== 'function') throw new Error('no-session-controller')

  /*
   * 🔑 先激活会话（2026-11-18 关键修复，照抄 ds-bot）。
   *
   * 不激活就直接 prompt，Agent 发完一轮就休眠 ——
   * 用户必须去 DSH 会话页点一次会话才能再对话（「跳来跳去」的根因）。
   * resolveAgent 把 Agent 拉起来并缓存，之后同一会话直接可用。
   */
  await activateSession(ctx, sessionId, { force: true })

  /*
   * ⚠️ signal 是必传参数。
   * sessionController.prompt / wait 的签名是 prompt(request, signal: AbortSignal)，
   * 不传会让内部调用 signal.throwIfAborted() 抛
   *   TypeError: Cannot read properties of undefined (reading 'throwIfAborted')
   * 我们用 AbortSignal.timeout 给一个上限，超时由上层再判断。
   */
  const content = [{ type: 'text', text: payloadText }]
  for (const img of validImages) {
    content.push({ type: 'image', data: img.dataBase64, mimeType: img.mimeType })
  }

  await ctrl.prompt(
    {
      requestId: 'dshdoclib-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
      sessionId,
      mode: 'queue',
      content,
      clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
    AbortSignal.timeout(60000),
  )
  return { sessionId, ok: true }
}

/**
 * 等这一轮的助手回复。
 *
 * 用 wait()：它返回 reason（idle / input-required / timeout）和 output.records；
 * 从 records 里抽最后一条 assistant/message 的 text 块。
 *
 * @returns { text, empty }
 */
export async function awaitReply(ctx, options) {
  const sessionId = options && typeof options.sessionId === 'string' ? options.sessionId : ''
  const timeoutMs = typeof options.timeoutMs === 'number' ? options.timeoutMs : 120000
  const afterSeq = typeof options.afterSeq === 'number' ? options.afterSeq : undefined
  if (sessionId === '') throw new Error('no-session')

  const ctrl = ctrlOf(ctx)
  if (!ctrl || typeof ctrl.wait !== 'function') throw new Error('no-session-controller')

  /* signal 必传（同上）：wait(request, signal) */
  const value = await ctrl.wait(
    {
      sessionId,
      timeoutMs,
      ...(afterSeq !== undefined ? { afterSeq } : {}),
      maxMessages: 40,
    },
    AbortSignal.timeout(timeoutMs + 10000),
  )

  const records = value && Array.isArray(value.output && value.output.records) ? value.output.records : []
  let text = ''
  for (const record of records) {
    const ev = record && record.type === 'event' ? record.event : undefined
    if (!ev || ev.type !== 'assistant/message') continue
    const message = ev.data && ev.data.message ? ev.data.message : undefined
    const content = message && Array.isArray(message.content) ? message.content : []
    const parts = []
    for (const block of content) {
      if (block && block.type === 'text' && typeof block.text === 'string' && block.text !== '') {
        parts.push(block.text)
      }
    }
    const joined = parts.join('\n').trim()
    if (joined !== '') text = joined
  }

  return { text, empty: text === '', reason: value && value.reason }
}

/**
 * 选模型（会话级）。
 *
 * 注意：selectModel 的官方描述是「after explicitly resuming the Session」，
 * 所以这里也要先 activateSession 一次，保证选中的模型真的落到活 Agent 上。
 */
const sessionModelCache = new Map()

export async function selectModel(ctx, options) {
  const sessionId = options && typeof options.sessionId === 'string' ? options.sessionId : ''
  const provider = options && typeof options.provider === 'string' ? options.provider : ''
  const model = options && typeof options.model === 'string' ? options.model : ''
  if (sessionId === '') throw new Error('no-session')
  if (provider === '' || model === '') throw new Error('no-model')

  const ctrl = ctrlOf(ctx)
  if (!ctrl || typeof ctrl.selectModel !== 'function') throw new Error('no-session-controller')

  /* 先激活（同 sendToSession：不激活则模型选择落不到活 Agent 上） */
  await activateSession(ctx, sessionId, { force: true })

  const value = await ctrl.selectModel({ sessionId, provider, model })
  const selected = value && value.selected ? value.selected : { provider, model }
  if (selected && selected.model) {
    sessionModelCache.set(sessionId, {
      provider: typeof selected.provider === 'string' ? selected.provider : provider,
      model: typeof selected.model === 'string' ? selected.model : model,
    })
  }
  return { selected }
}

/**
 * 显式激活一个会话（给客户端「打开会话」用，也可用于预热）。
 *
 * 客户端可以在面板挂载时调这个，把 Agent 提前拉起来，
 * 用户点发送时就不用等 resolve。
 */
export async function warmSession(ctx, options) {
  const sessionId = options && typeof options.sessionId === 'string' ? options.sessionId : ''
  if (sessionId === '') throw new Error('no-session')
  const { reused } = await activateSession(ctx, sessionId, { force: true })
  return { sessionId, activated: true, reused }
}

/**
 * 读会话当前用的模型（从活 Agent 的 model.current()）。
 *
 * 用来在面板上显示「当前模型」——不用先打开会话页。
 */
export async function currentModel(ctx, options) {
  const sessionId = options && typeof options.sessionId === 'string' ? options.sessionId : ''
  if (sessionId === '') throw new Error('no-session')
  const cached = sessionModelCache.get(sessionId)
  try {
    const { agent } = await activateSession(ctx, sessionId)
    const model = agent && agent.model
    if (model && typeof model.current === 'function') {
      const sel = model.current()
      const p = sel && typeof sel.provider === 'string' ? sel.provider : ''
      const m = sel && typeof sel.model === 'string' ? sel.model : ''
      if (m !== '') {
        sessionModelCache.set(sessionId, { provider: p, model: m })
        return { provider: p, model: m }
      }
    }
  } catch {
    /* 激活或读取失败时回退到最近一次选中的模型缓存 */
  }
  if (cached && cached.model) return cached
  return { provider: '', model: '' }
}

/**
 * 全局模型列表（**不需要会话**）。
 *
 * ⚠️ 2026-11-18 修正：原来调 sessionController.modelCatalog() —— 它返回空。
 * ds-bot 根本不是这么拿的（src/host/models.js:176-189）：
 *
 *     for (const provider of ctx.llm.listProviders()) {
 *       let models = await ctx.llm.listModels(provider.id)
 *       ...
 *     }
 *
 * **ctx.llm 才是模型列表的正确来源**，与任何会话无关。
 * 返回结构保持 { default, groups }，客户端不用改。
 */
export async function modelCatalog(ctx) {
  const llm = typeof ctx.get === 'function' ? ctx.get('llm') : undefined
  if (!llm || typeof llm.listProviders !== 'function') throw new Error('no-llm-service')

  const providers = llm.listProviders()
  const rows = Array.isArray(providers) ? providers : []

  const groups = []
  for (const provider of rows) {
    const id = provider && typeof provider.id === 'string' ? provider.id : ''
    if (id === '') continue
    let models = []
    try {
      models = await llm.listModels(id)
    } catch {
      /* 单个 provider 拉不到就跳过，不拖垮整个列表 */
      continue
    }
    const list = (Array.isArray(models) ? models : [])
      .map((model) => ({
        id: model && typeof model.id === 'string' ? model.id : '',
        name: model && typeof model.name === 'string' ? model.name : (model && typeof model.id === 'string' ? model.id : ''),
      }))
      .filter((model) => model.id !== '')
    if (list.length === 0) continue
    groups.push({
      id,
      name: provider && typeof provider.name === 'string' ? provider.name : id,
      models: list,
    })
  }

  /* 部署默认模型（可能不在列表里也要告诉上层） */
  let def
  try {
    const service = typeof ctx.get === 'function' ? ctx.get('agentDefaultModel') : undefined
    if (service && typeof service.currentSelection === 'function') {
      const sel = service.currentSelection()
      if (sel && typeof sel.provider === 'string' && typeof sel.model === 'string') {
        def = { provider: sel.provider, model: sel.model }
      }
    }
  } catch {
    /* 拿不到默认值不影响列表 */
  }

  return { default: def, groups, failures: [] }
}

/** 读会话状态（运行中/空闲、队列、待输入）。 */
export async function sessionState(ctx, options) {
  const sessionId = options && typeof options.sessionId === 'string' ? options.sessionId : ''
  if (sessionId === '') throw new Error('no-session')
  const ctrl = ctrlOf(ctx)
  if (!ctrl || typeof ctrl.state !== 'function') throw new Error('no-session-controller')
  /* signal 必传（同上） */
  const value = await ctrl.state({ sessionId }, AbortSignal.timeout(15000))
  const pendingList = Array.isArray(value && value.pendingInputs) ? value.pendingInputs
    : Array.isArray(value && value.pendingInput) ? value.pendingInput
    : Array.isArray(value && value.pendingApprovals) ? value.pendingApprovals
    : Array.isArray(value && value.approvals) ? value.approvals
    : []
  const waitingInput = Boolean(
    (value && (
      value.inputRequired === true
      || value.waitingForInput === true
      || value.awaitingApproval === true
      || value.status === 'input-required'
      || value.reason === 'input-required'
    ))
    || pendingList.length > 0
    || (value && value.pendingInput && typeof value.pendingInput === 'object' && !Array.isArray(value.pendingInput))
  )
  return {
    running: value ? value.running === true : false,
    active: (value ? value.active === true : false) || isSessionActivated(sessionId),
    queue: Array.isArray(value && value.queue) ? value.queue.length : 0,
    waitingInput,
  }
}

/** 删除（归档）一个会话：离开会话面板，可恢复。 */
export async function closeSession(ctx, options) {
  const sessionId = options && typeof options.sessionId === 'string' ? options.sessionId : ''
  if (sessionId === '') throw new Error('no-session')
  const workspaces = typeof ctx.get === 'function' ? ctx.get('workspaceRegistry') : undefined
  if (!workspaces || typeof workspaces.archiveSession !== 'function') throw new Error('no-workspace-registry')
  liveAgents.delete(sessionId)
  try {
    await workspaces.archiveSession(sessionId, { stopActivity: true })
  } catch {
    await workspaces.archiveSession(sessionId)
  }
  archivedSessionIds.add(sessionId)
  return { closed: true, sessionId }
}

/* ── 全局归档集合同步（workspace/session-archived + workspaceController.follow） ── */
const archivedSessionIds = new Set()

function replaceArchivedSet(list) {
  if (!Array.isArray(list)) return
  archivedSessionIds.clear()
  for (const id of list) {
    if (typeof id === 'string' && id !== '') archivedSessionIds.add(id)
  }
}

export function isSessionArchived(sessionId) {
  return typeof sessionId === 'string' && sessionId !== '' && archivedSessionIds.has(sessionId)
}

/**
 * 订阅 DSH 原生归档事件与 workspaceController.follow() 流：
 *   · workspace/session-archived 在注册表写队列里同步 dispatch，监听器只登记微任务立刻返回；
 *   · workspaceController.follow() 启动时同步 baseline.value.archivedSessionIds，
 *     并在每次归档/取消归档时实时更新内存集合。
 */
export function startArchiveWatcher(ctx, onArchived) {
  if (!ctx) return
  if (typeof ctx.on === 'function') {
    const extractId = (arg) => {
      if (typeof arg === 'string') return arg
      if (arg && typeof arg.sessionId === 'string') return arg.sessionId
      if (arg && typeof arg.id === 'string') return arg.id
      return ''
    }
    ctx.on('workspace/session-archived', (payload) => {
      const sid = extractId(payload)
      if (sid === '') return
      archivedSessionIds.add(sid)
      liveAgents.delete(sid)
      if (typeof onArchived === 'function') {
        queueMicrotask(() => {
          void Promise.resolve(onArchived(sid)).catch(() => {})
        })
      }
    })
    ctx.on('workspace/session-unarchiving', (payload) => {
      const sid = extractId(payload)
      if (sid !== '') archivedSessionIds.delete(sid)
    })
  }

  const ac = new AbortController()
  if (typeof ctx.on === 'function') {
    ctx.on('dispose', () => ac.abort())
  }
  const startFollow = async () => {
    try {
      const wc = typeof ctx.get === 'function' ? ctx.get('workspaceController') : undefined
      if (!wc || typeof wc.follow !== 'function') return
      const stream = await wc.follow(ac.signal)
      if (!stream) return
      if (stream.baseline && stream.baseline.value && Array.isArray(stream.baseline.value.archivedSessionIds)) {
        replaceArchivedSet(stream.baseline.value.archivedSessionIds)
      }
      const iter = stream.events || stream
      if (iter && typeof iter[Symbol.asyncIterator] === 'function') {
        for await (const frame of iter) {
          if (ac.signal.aborted) break
          if (!frame || typeof frame !== 'object') continue
          if (frame.type === 'archived' && Array.isArray(frame.archivedSessionIds)) {
            replaceArchivedSet(frame.archivedSessionIds)
          } else if (frame.value && Array.isArray(frame.value.archivedSessionIds)) {
            replaceArchivedSet(frame.value.archivedSessionIds)
          }
        }
      }
    } catch {
      /* 某些精简环境或 dispose 时中止，忽略即可 */
    }
  }
  void startFollow()
}

/**
 * 中断当前正在运行的会话轮次（2026-11-27）。
 * 优先调用 sessionController.abort/cancel/interrupt，兜底尝试活 Agent 上的方法。
 */
export async function abortSession(ctx, options) {
  const sessionId = options && typeof options.sessionId === 'string' ? options.sessionId : ''
  if (sessionId === '') throw new Error('no-session')
  const ctrl = ctrlOf(ctx)
  if (!ctrl) throw new Error('no-session-controller')

  for (const method of ['abort', 'cancel', 'interrupt', 'stop']) {
    if (typeof ctrl[method] === 'function') {
      await ctrl[method]({ sessionId }, AbortSignal.timeout(10000))
      return { ok: true, aborted: true, via: 'controller.' + method }
    }
  }

  try {
    const { agent } = await activateSession(ctx, sessionId)
    for (const method of ['abort', 'cancel', 'interrupt', 'stop']) {
      if (agent && typeof agent[method] === 'function') {
        await agent[method]()
        return { ok: true, aborted: true, via: 'agent.' + method }
      }
    }
  } catch {
    /* 激活失败时忽略，下面报错 */
  }

  throw new Error('abort-unsupported')
}
