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

/** 从上下文块里抽附带图片路径（优先用于前端回显缩略图，避免重复传大 base64）。 */
function extractAttachedImagePaths(rawText) {
  if (typeof rawText !== 'string' || rawText === '') return []
  const out = []
  const re = /\[附带图片\]\s+([^\r\n(]+)/g
  let m
  while ((m = re.exec(rawText)) !== null) {
    const p = String(m[1] || '').trim()
    if (p !== '') out.push(p)
  }
  return out
}

/** 从 content[] 里抽图片列表（结合上下文路径与 inline image 块）。 */
function imagesOfUserEvent(event) {
  const data = event && event.data
  if (!data) return []
  const content = Array.isArray(data.content)
    ? data.content
    : (data.message && Array.isArray(data.message.content) ? data.message.content : [])
  const rawText = textOfContent(content)
  const paths = extractAttachedImagePaths(rawText)
  if (paths.length > 0) {
    return paths.map((p) => ({ path: p }))
  }
  const imgs = []
  for (const block of content) {
    if (block && block.type === 'image' && typeof block.data === 'string' && block.data !== '') {
      const mime = typeof block.mimeType === 'string' && block.mimeType !== '' ? block.mimeType : 'image/jpeg'
      imgs.push({ dataUrl: `data:${mime};base64,${block.data}` })
    }
  }
  return imgs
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

/** 从 assistant/attempt 的 stream 里找 error finish（上游失败 / 本地闸门拒绝）。 */
function failureOfAttempt(event) {
  const data = event && event.data
  const stream = data && Array.isArray(data.stream) ? data.stream : []
  for (let i = stream.length - 1; i >= 0; i -= 1) {
    const item = stream[i]
    const chunk = item && item.chunk
    if (!chunk || chunk.type !== 'finish') continue
    const reason = chunk.reason
    if (!reason || reason.kind !== 'error') continue
    const failure = (reason && reason.failure) || {}
    return {
      kind: 'attempt',
      code: typeof failure.code === 'string' ? failure.code : '',
      status: typeof failure.status === 'number' ? failure.status : 0,
      message: typeof failure.message === 'string' ? failure.message : '',
    }
  }
  return null
}

/** plugin:timeline/failure（时间线摘要失败等插件侧失败事件）。 */
function failureOfPlugin(event) {
  const data = event && event.data
  const msg = data && typeof data.message === 'string' ? data.message : ''
  if (msg === '') return null
  return {
    kind: 'plugin',
    code: /CONTEXT_WINDOW_EXCEEDED/.test(msg) ? 'CONTEXT_WINDOW_EXCEEDED' : '',
    status: 0,
    message: msg,
  }
}

/**
 * 最后一轮是不是「失败收场」。
 *
 * 关键点（2026-12-13 大王报障）：失败轮次**照样有 turn/end**，
 * extractPending 会返回 null，前端无从区分「正常答完」和「失败中断」。
 * 这里把最后一轮（已结束）里的错误事件捞出来给前端当提示。
 */
export function extractLastTurnFailure(events) {
  let startSeq = -1
  let endSeq = -1
  for (const event of events) {
    if (!event || typeof event.seq !== 'number') continue
    if (event.type === 'turn/start' && event.seq > startSeq) startSeq = event.seq
    if (event.type === 'turn/end' && event.seq > endSeq) endSeq = event.seq
  }
  if (startSeq < 0) return null
  /* 还在跑的那一轮不算 —— 交给 pending */
  if (endSeq < startSeq) return null

  let hit = null
  let lastAssistantSeq = -1
  const scoped = events
    .filter((ev) => ev && typeof ev.seq === 'number' && ev.seq > startSeq && ev.seq <= endSeq)
    .sort((a, b) => a.seq - b.seq)
  for (const ev of scoped) {
    let found = null
    if (ev.type === 'assistant/attempt') found = failureOfAttempt(ev)
    else if (ev.type === 'plugin:timeline/failure') found = failureOfPlugin(ev)
    if (found) hit = { ...found, seq: ev.seq }
    if (ev.type === 'assistant/message') {
      const content = ev.data && ev.data.message ? ev.data.message.content : (ev.data && ev.data.content)
      if (textOfContent(content) !== '') lastAssistantSeq = ev.seq
    }
  }
  if (!hit) return null
  return {
    kind: hit.kind,
    code: hit.code,
    status: hit.status,
    seq: hit.seq,
    turnStartSeq: startSeq,
    turnEndSeq: endSeq,
    /* 这一轮最后一次有正文的 assistant 回复；-1 表示模型一个字都没答 */
    lastAssistantSeq,
    message: hit.message.length > 400 ? hit.message.slice(0, 400) + '…' : hit.message,
  }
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
      const images = imagesOfUserEvent(event)
      if (text !== '' || images.length > 0) {
        rows.push({
          role: 'user',
          text,
          ...(images.length > 0 ? { images } : {}),
          seq: event.seq,
        })
      }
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
  /* 失败收场的轮次（上游 400 / 本地闸门拒绝 / 插件侧失败）——前端据此给提示 */
  const failure = extractLastTurnFailure(events)

  return { messages, more, pending, failure }
}
