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

  const activeEvents = events
    .filter((ev) => ev && typeof ev.seq === 'number' && ev.seq > lastTurnStartSeq)
    .sort((a, b) => a.seq - b.seq)

  for (const ev of activeEvents) {
    if (ev.type === 'tool/call') {
      const name = (ev.data && (ev.data.name || ev.data.toolName)) || ''
      if (typeof name === 'string' && name !== '') toolName = name
      toolPending = true
      continue
    }
    if (ev.type === 'tool/result') {
      toolPending = false
      continue
    }
    if (ev.type === 'assistant/message') {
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

  const phase = toolPending ? 'tool' : (hasText ? 'writing' : 'thinking')
  const trimmedReasoning = reasoning.length > 160 ? '…' + reasoning.slice(-160) : reasoning
  return {
    active: true,
    phase,
    toolName,
    reasoning: trimmedReasoning,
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
