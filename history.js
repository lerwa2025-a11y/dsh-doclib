// history.js —— 读会话聊天记录（Host 侧，只读）
//
// 事件结构：
//   user/message      → data.content[]              （内容直接在 data 下）
//   assistant/message → data.message.content[]      （内容在 data.message 下）
//
// 2026-11-27 增强：
//   1. 剥离工作台自动注入的 <!-- dsh-ctx:start -->...<!-- dsh-ctx:end --> 上下文块，
//      保证模型能看到书名/章节/片段，而界面上的用户气泡保持干净；
//   2. 扫描未结束轮次（turn/start 后无 turn/end）的 reasoning 与 tool-call，
//      返回 pending 状态供前端展示实时「正在思考 / 正在调用工具」气泡。

const CTX_BLOCK_RE = /<!--\s*dsh-ctx:start\s*-->[\s\S]*?<!--\s*dsh-ctx:end\s*-->\s*/g

/** 从 content[] 里抽文本块（只要 type=text，不要 reasoning / tool-call）。 */
function textOfContent(content) {
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (block && block.type === 'text' && typeof block.text === 'string' && block.text !== '') {
      parts.push(block.text)
    }
  }
  return parts.join('\n').trim()
}

/** 从 content[] 里抽 reasoning 块（思考过程）。 */
function reasoningOfContent(content) {
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (block && block.type === 'reasoning' && typeof block.text === 'string' && block.text.trim() !== '') {
      parts.push(block.text.trim())
    }
  }
  return parts.join('\n').trim()
}

/** 从 content[] 里抽最后一个 tool-call 块名称。 */
function toolCallNameOfContent(content) {
  if (!Array.isArray(content)) return ''
  let name = ''
  for (const block of content) {
    if (block && block.type === 'tool-call' && typeof block.name === 'string' && block.name !== '') {
      name = block.name
    }
  }
  return name
}

/** 剥离插件注入的上下文标记。 */
export function stripContextBlock(text) {
  if (typeof text !== 'string' || text === '') return ''
  return text.replace(CTX_BLOCK_RE, '').trim()
}

/**
 * 是不是「人真正发的」user/message。
 * 只有 source.kind === 'user' 是；runtime-context / dsh-mnemon 等都是系统注入。
 */
function isRealUserMessage(event) {
  const data = event && event.data
  if (!data) return false
  const source = data.source
  if (!source || typeof source !== 'object') return false
  return source.kind === 'user'
}

/** user/message：内容在 event.data.content */
function userTextOf(event) {
  const data = event && event.data
  if (!data) return ''
  const direct = textOfContent(data.content)
  if (direct !== '') return stripContextBlock(direct)
  const nested = data.message ? textOfContent(data.message.content) : ''
  return stripContextBlock(nested)
}

/** assistant/message：内容在 event.data.message.content */
function assistantTextOf(event) {
  const data = event && event.data
  if (!data) return ''
  if (data.message) return textOfContent(data.message.content)
  return textOfContent(data.content)
}

/** 提取当前未结束轮次的思考/工具进度。 */
function extractPending(events) {
  let lastTurnStartSeq = -1
  let lastTurnEndSeq = -1
  for (const event of events) {
    if (!event || typeof event.seq !== 'number') continue
    if (event.type === 'turn/start' && event.seq > lastTurnStartSeq) lastTurnStartSeq = event.seq
    if (event.type === 'turn/end' && event.seq > lastTurnEndSeq) lastTurnEndSeq = event.seq
  }
  if (lastTurnStartSeq < 0 || lastTurnEndSeq > lastTurnStartSeq) return null

  let reasoning = ''
  let toolName = ''
  let toolPending = false
  let hasText = false
  let awaitingInput = false
  let awaitingReason = ''

  const activeEvents = events
    .filter((ev) => ev && typeof ev.seq === 'number' && ev.seq > lastTurnStartSeq)
    .sort((a, b) => a.seq - b.seq)

  for (const ev of activeEvents) {
    const evType = typeof ev.type === 'string' ? ev.type : ''
    if (/approval|permission|input[-_]?req|user[-_]?question|ask[-_]?user/i.test(evType)) {
      if (/resolved|answered|granted|denied|rejected|completed|done|result/i.test(evType)) {
        awaitingInput = false
        awaitingReason = ''
      } else {
        awaitingInput = true
        const hint = ev.data && (ev.data.message || ev.data.title || ev.data.toolName || ev.data.reason)
        awaitingReason = typeof hint === 'string' ? hint.trim().slice(0, 120) : ''
      }
      continue
    }
    if (evType === 'tool/call') {
      const name = (ev.data && (ev.data.name || ev.data.toolName)) || ''
      if (typeof name === 'string' && name !== '') toolName = name
      toolPending = true
      continue
    }
    if (evType === 'tool/result') {
      toolPending = false
      awaitingInput = false
      awaitingReason = ''
      continue
    }
    if (evType === 'assistant/message') {
      const content = ev.data && ev.data.message ? ev.data.message.content : (ev.data && ev.data.content)
      const r = reasoningOfContent(content)
      if (r !== '') reasoning = r
      const tc = toolCallNameOfContent(content)
      if (tc !== '') {
        toolName = tc
        toolPending = true
      }
      if (textOfContent(content) !== '') hasText = true
    }
  }

  const phase = awaitingInput ? 'approval' : (toolPending ? 'tool' : (hasText ? 'writing' : 'thinking'))
  const trimmedReasoning = reasoning.length > 160 ? '…' + reasoning.slice(-160) : reasoning
  return {
    active: true,
    phase,
    toolName,
    reasoning: trimmedReasoning,
    awaitingInput,
    awaitingReason,
  }
}

/** 拿 sessionQuery（可选服务，拿不到就明确报错）。 */
function queryOf(ctx) {
  const service = typeof ctx.get === 'function' ? ctx.get('sessionQuery') : undefined
  if (!service || typeof service.readSession !== 'function') throw new Error('no-session-query')
  return service
}

/**
 * 读一段聊天记录与当前运行态进度。
 */
export async function readHistory(ctx, options) {
  const service = queryOf(ctx)
  const sessionId = options && options.sessionId
  if (typeof sessionId !== 'string' || sessionId === '') throw new Error('no-session')
  const limit = typeof options.limit === 'number' && options.limit > 0 ? options.limit : 80

  const snapshot = await service.readSession(sessionId)
  const events = Array.isArray(snapshot && snapshot.events) ? snapshot.events : []

  const rows = []
  for (const event of events) {
    if (!event || typeof event.seq !== 'number') continue
    if (event.type === 'user/message') {
      if (!isRealUserMessage(event)) continue
      const text = userTextOf(event)
      if (text !== '') rows.push({ role: 'user', text, seq: event.seq })
      continue
    }
    if (event.type === 'assistant/message') {
      const text = assistantTextOf(event)
      if (text !== '') rows.push({ role: 'assistant', text, seq: event.seq })
    }
  }

  rows.sort((a, b) => a.seq - b.seq)

  const more = rows.length > limit
  const messages = more ? rows.slice(rows.length - limit) : rows
  const pending = extractPending(events)

  return { messages, more, pending }
}


/**
 * 读取当前主控会话的子智能体状态与跨 Agent 协作事件（用于创作控制台实时展示）。
 */
export async function readSubagentActivity(ctx, options) {
  const service = queryOf(ctx)
  const sessionId = options && options.sessionId
  const leadActivated = Boolean(options && options.leadActivated)
  if (typeof sessionId !== 'string' || sessionId === '') {
    return { lead: { created: false, activated: false, active: false, phase: 'idle', toolName: '' }, agents: [], events: [] }
  }
  const snapshot = await service.readSession(sessionId)
  const events = Array.isArray(snapshot && snapshot.events) ? snapshot.events : []
  const pending = extractPending(events)
  let lastTurnStartSeq = -1
  for (const ev of events) { if (ev && typeof ev.seq === 'number' && ev.type === 'turn/start' && ev.seq > lastTurnStartSeq) lastTurnStartSeq = ev.seq }
  const agentsMap = new Map()
  const callToAgent = new Map()
  const agentAliases = new Map()
  const collabEvents = []
  const safeParse = (val) => { if (val && typeof val === 'object') return val; if (typeof val !== 'string') return {}; try { return JSON.parse(val) } catch { return {} } }
  const resolveAlias = (rawName) => { const k = String(rawName || '').trim(); return agentAliases.get(k) || k }
  const upsertAgent = (name, patch) => {
    if (!name || typeof name !== 'string') return
    const prev = agentsMap.get(name) || { name, status: 'done', created: true, communicating: false, commKind: '', reportedInActiveTurn: false, lastSummary: '', calls: 0 }
    agentsMap.set(name, { ...prev, ...patch, created: true })
  }
  const sorted = events.filter((ev) => ev && typeof ev.seq === 'number').sort((a, b) => a.seq - b.seq)
  for (const ev of sorted) {
    if (ev.type === 'turn/end') {
      for (const [k, ag] of agentsMap.entries()) { if (ag.status === 'running' || ag.communicating || ag.reportedInActiveTurn) agentsMap.set(k, { ...ag, status: 'done', communicating: false, commKind: '', reportedInActiveTurn: false }) }
      continue
    }
    if (ev.type === 'subagent/start') {
      const name = resolveAlias((ev.data && (ev.data.name || ev.data.agent || ev.data.sessionId)) || '')
      if (name) { upsertAgent(name, { status: 'running', communicating: true, commKind: 'delegate', lastSeq: ev.seq }); collabEvents.push({ seq: ev.seq, kind: 'delegate', agent: name, text: '已拉起子智能体 ' + name }) }
      continue
    }
    if (ev.type === 'subagent/end') {
      const name = resolveAlias((ev.data && (ev.data.name || ev.data.agent || ev.data.sessionId)) || '')
      if (name) {
        const inCurTurn = Boolean(pending && ev.seq > lastTurnStartSeq)
        upsertAgent(name, { status: 'done', communicating: false, commKind: inCurTurn ? 'report' : '', reportedInActiveTurn: inCurTurn, lastSeq: ev.seq })
        collabEvents.push({ seq: ev.seq, kind: 'report', agent: name, text: name + ' 已完成并回报主控' })
      }
      continue
    }
    if (ev.type === 'tool/call') {
      const d = ev.data || {}
      const toolName = String(d.name || d.toolName || '')
      const callId = String(d.id || d.callId || '')
      if (callId && callToAgent.has(callId)) continue
      const args = safeParse(d.arguments || d.input)
      if (toolName === 'subagent' || toolName === 'subagent_fork') {
        const name = resolveAlias(args.name || args.agent || args.role || 'subagent')
        const task = String(args.task || args.prompt || args.message || '').trim()
        const brief = task.length > 90 ? task.slice(0, 90) + '…' : task
        upsertAgent(name, { status: 'running', communicating: true, commKind: 'delegate', reportedInActiveTurn: false, lastSummary: brief, calls: ((agentsMap.get(name) && agentsMap.get(name).calls) || 0) + 1, lastSeq: ev.seq })
        if (callId) callToAgent.set(callId, { name, kind: 'delegate' })
        collabEvents.push({ seq: ev.seq, kind: 'delegate', agent: name, text: brief || ('委派任务给 ' + name) })
      } else if (toolName === 'send_message') {
        const name = resolveAlias(args.agent || args.agent_id || '')
        const msg = String(args.message || '').trim()
        const brief = msg.length > 90 ? msg.slice(0, 90) + '…' : msg
        if (name) {
          upsertAgent(name, { status: 'running', communicating: true, commKind: 'message', reportedInActiveTurn: false, lastSummary: brief, calls: ((agentsMap.get(name) && agentsMap.get(name).calls) || 0) + 1, lastSeq: ev.seq })
          if (callId) callToAgent.set(callId, { name, kind: 'message' })
          collabEvents.push({ seq: ev.seq, kind: 'message', agent: name, text: brief || ('向 ' + name + ' 发送消息') })
        }
      }
      continue
    }
    if (ev.type === 'tool/result') {
      const d = ev.data || {}
      const callId = String(d.id || d.callId || d.toolCallId || '')
      const mapped = callId ? callToAgent.get(callId) : undefined
      if (mapped && mapped.name) {
        const rawText = typeof d.content === 'string' ? d.content : textOfContent(d.content)
        const parsedRes = safeParse(rawText)
        const spawnedId = parsedRes && (parsedRes.agent_id || parsedRes.agentId || parsedRes.id)
        if (typeof spawnedId === 'string' && spawnedId.trim() !== '') agentAliases.set(spawnedId.trim(), mapped.name)
        const brief = rawText.length > 100 ? rawText.slice(0, 100) + '…' : rawText
        const inCurTurn = Boolean(pending && ev.seq > lastTurnStartSeq)
        upsertAgent(mapped.name, { status: 'done', communicating: false, commKind: inCurTurn ? 'report' : '', reportedInActiveTurn: inCurTurn, lastSummary: brief || (agentsMap.get(mapped.name) && agentsMap.get(mapped.name).lastSummary) || '', lastSeq: ev.seq })
        collabEvents.push({ seq: ev.seq, kind: 'report', agent: mapped.name, text: brief || (mapped.name + ' 返回结果') })
      }
      continue
    }
    if (ev.type === 'assistant/message') {
      const content = ev.data && ev.data.message ? ev.data.message.content : (ev.data && ev.data.content)
      if (!Array.isArray(content)) continue
      for (const block of content) {
        if (!block || block.type !== 'tool-call') continue
        const toolName = String(block.name || '')
        const callId = String(block.id || '')
        if (callId && callToAgent.has(callId)) continue
        const args = safeParse(block.arguments || block.input)
        if (toolName === 'subagent' || toolName === 'subagent_fork') {
          const name = resolveAlias(args.name || args.agent || args.role || 'subagent')
          const task = String(args.task || args.prompt || args.message || '').trim()
          const brief = task.length > 90 ? task.slice(0, 90) + '…' : task
          const isRun = Boolean(pending)
          upsertAgent(name, { status: isRun ? 'running' : 'done', communicating: isRun, commKind: isRun ? 'delegate' : '', lastSummary: brief, calls: ((agentsMap.get(name) && agentsMap.get(name).calls) || 0) + 1, lastSeq: ev.seq })
          if (callId) callToAgent.set(callId, { name, kind: 'delegate' })
          collabEvents.push({ seq: ev.seq, kind: 'delegate', agent: name, text: brief || ('委派任务给 ' + name) })
        } else if (toolName === 'send_message') {
          const name = resolveAlias(args.agent || args.agent_id || '')
          const msg = String(args.message || '').trim()
          const brief = msg.length > 90 ? msg.slice(0, 90) + '…' : msg
          if (name) {
            const isRun = Boolean(pending)
            upsertAgent(name, { status: isRun ? 'running' : 'done', communicating: isRun, commKind: isRun ? 'message' : '', lastSummary: brief, calls: ((agentsMap.get(name) && agentsMap.get(name).calls) || 0) + 1, lastSeq: ev.seq })
            if (callId) callToAgent.set(callId, { name, kind: 'message' })
            collabEvents.push({ seq: ev.seq, kind: 'message', agent: name, text: brief || ('向 ' + name + ' 发送消息') })
          }
        }
      }
    }
  }
  if (!pending) {
    for (const [k, ag] of agentsMap.entries()) {
      if (ag.status === 'running' || ag.communicating || ag.reportedInActiveTurn) {
        agentsMap.set(k, { ...ag, status: 'done', communicating: false, commKind: '', reportedInActiveTurn: false })
      }
    }
  }
  const dedupEvents = []
  for (const ev of collabEvents) {
    const prev = dedupEvents.length > 0 ? dedupEvents[dedupEvents.length - 1] : null
    if (prev && prev.kind === ev.kind && prev.agent === ev.agent && prev.text === ev.text && Math.abs((ev.seq || 0) - (prev.seq || 0)) <= 4) continue
    dedupEvents.push(ev)
  }
  return {
    lead: pending
      ? { created: true, activated: true, active: true, phase: pending.phase, toolName: pending.toolName || '' }
      : { created: true, activated: leadActivated, active: false, phase: 'idle', toolName: '' },
    agents: Array.from(agentsMap.values()),
    events: dedupEvents.slice(-40).reverse(),
  }
}
