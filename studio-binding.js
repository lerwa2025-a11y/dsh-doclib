/**
 * 工作台 ↔ 会话的绑定表（含按板块/项目隔离的历史会话列表）。
 *
 * 兼容性说明：
 *   · 顶层 key 仍保持 `bindingKey -> sessionId` 字符串，旧版读取逻辑与已有 studio-binding.json 无缝兼容；
 *   · 保留字段 `__history__` 记录每个 bindingKey 曾经绑定过的历史会话（最多 15 条，按最近使用倒序）；
 *   · 解绑 / 开新会话只清当前指针、保留历史记录，方便随时在「会话 ▾」菜单一键找回重新绑定；
 *   · DSH 原生界面触发归档（workspace/session-archived）时调用 unbindSessionEverywhere() 自动解绑当前指针。
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { dataDir } from './store.js'

const FILE_NAME = 'studio-binding.json'
const HISTORY_KEY = '__history__'
const HISTORY_MAX = 15

/** 一次绑定的合法形状：库根是非空字符串，会话 id 是非空字符串。 */
function rowOf(root, sessionId) {
  if (typeof root !== 'string' || root.trim() === '') return null
  if (typeof sessionId !== 'string' || sessionId.trim() === '') return null
  return { root: root.trim(), sessionId: sessionId.trim() }
}

async function bindingPath() {
  return join(dataDir(), FILE_NAME)
}

/** 读全表。文件不存在 / 坏了都返回 {}，绝不让一份坏配置挡住工作台。 */
async function readMap() {
  try {
    const parsed = JSON.parse(await readFile(await bindingPath(), 'utf8'))
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

let bindingWriteLock = Promise.resolve()
function withBindingLock(fn) {
  const next = bindingWriteLock.catch(() => {}).then(() => fn())
  bindingWriteLock = next
  return next
}

/** 原子写：先写临时文件再 rename，崩溃不会留下半截 JSON。 */
async function writeMap(map) {
  const file = await bindingPath()
  await mkdir(dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`
  await writeFile(temp, JSON.stringify(map, null, 2), 'utf8')
  await rename(temp, file)
}

function historyBucketOf(map, key) {
  const all = map[HISTORY_KEY]
  if (!all || typeof all !== 'object' || Array.isArray(all)) return []
  const list = all[key]
  if (!Array.isArray(list)) return []
  return list
    .filter((item) => item && typeof item.sessionId === 'string' && item.sessionId.trim() !== '')
    .map((item) => ({
      sessionId: item.sessionId.trim(),
      title: typeof item.title === 'string' ? item.title : '',
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : 0,
      lastUsedAt: typeof item.lastUsedAt === 'number' ? item.lastUsedAt : 0,
    }))
}

function upsertHistory(map, key, sessionId, title) {
  if (!map[HISTORY_KEY] || typeof map[HISTORY_KEY] !== 'object' || Array.isArray(map[HISTORY_KEY])) {
    map[HISTORY_KEY] = {}
  }
  const now = Date.now()
  const prev = historyBucketOf(map, key)
  const existing = prev.find((item) => item.sessionId === sessionId)
  const cleanTitle = typeof title === 'string' && title.trim() !== ''
    ? title.trim()
    : (existing && existing.title ? existing.title : '')
  const entry = {
    sessionId,
    title: cleanTitle,
    createdAt: existing && existing.createdAt > 0 ? existing.createdAt : now,
    lastUsedAt: now,
  }
  const next = [entry, ...prev.filter((item) => item.sessionId !== sessionId)].slice(0, HISTORY_MAX)
  map[HISTORY_KEY][key] = next
  return next
}

/** 查一个库根当前绑到哪个会话，以及该作用域的历史会话列表。没绑过返回 sessionId: ''。 */
export async function getBinding(root) {
  const map = await readMap()
  const key = typeof root === 'string' ? root.trim() : ''
  const sessionId = key !== '' && key !== HISTORY_KEY && typeof map[key] === 'string' ? map[key] : ''
  let history = key !== '' ? historyBucketOf(map, key) : []
  if (sessionId !== '' && !history.some((item) => item.sessionId === sessionId)) {
    history = [{ sessionId, title: '', createdAt: 0, lastUsedAt: 0 }, ...history]
  }
  return { root: key, sessionId, history }
}

/** 记一次绑定，并同步更新该作用域的历史会话列表。 */
export function setBinding(root, sessionId, meta) {
  return withBindingLock(async () => {
    const row = rowOf(root, sessionId)
    if (row === null || row.root === HISTORY_KEY) throw new Error('绑定参数不合法：需要非空的库根与会话 id')
    const map = await readMap()
    const prevSid = typeof map[row.root] === 'string' ? map[row.root].trim() : ''
    if (prevSid !== '' && prevSid !== row.sessionId) {
      /* 切换前确保旧会话也留在历史里，防止旧版本迁移后第一次切走丢失 */
      const bucket = historyBucketOf(map, row.root)
      if (!bucket.some((item) => item.sessionId === prevSid)) {
        upsertHistory(map, row.root, prevSid, '')
      }
    }
    map[row.root] = row.sessionId
    const title = meta && typeof meta.title === 'string' ? meta.title : ''
    const history = upsertHistory(map, row.root, row.sessionId, title)
    await writeMap(map)
    return { ...row, history }
  })
}

/** 解绑当前指针（保留历史记录，支持随时找回）。 */
export function clearBinding(root) {
  return withBindingLock(async () => {
    const map = await readMap()
    const key = typeof root === 'string' ? root.trim() : ''
    if (key !== '' && key !== HISTORY_KEY) {
      const prevSid = typeof map[key] === 'string' ? map[key].trim() : ''
      if (prevSid !== '') {
        const bucket = historyBucketOf(map, key)
        if (!bucket.some((item) => item.sessionId === prevSid)) {
          upsertHistory(map, key, prevSid, '')
        }
      }
      delete map[key]
    }
    await writeMap(map)
    return { root: key, sessionId: '' }
  })
}

/** 当某个会话在 DSH 原生界面或插件中被归档时，自动解绑所有指向它的当前绑定（保留历史以便取消归档后恢复）。 */
export function unbindSessionEverywhere(sessionId) {
  return withBindingLock(async () => {
    const sid = typeof sessionId === 'string' ? sessionId.trim() : ''
    if (sid === '') return []
    const map = await readMap()
    const unbound = []
    for (const [key, val] of Object.entries(map)) {
      if (key === HISTORY_KEY) continue
      if (typeof val === 'string' && val.trim() === sid) {
        const bucket = historyBucketOf(map, key)
        if (!bucket.some((item) => item.sessionId === sid)) {
          upsertHistory(map, key, sid, '')
        }
        delete map[key]
        unbound.push(key)
      }
    }
    if (unbound.length > 0) await writeMap(map)
    return unbound
  })
}

/** 路径比较用的归一化：统一斜杠、去尾部斜杠、忽略大小写（Windows 路径）。 */
function bindKeyOf(root) {
  return typeof root === 'string' ? root.trim().replaceAll('\\', '/').replace(/\/+$/g, '').toLowerCase() : ''
}

/**
 * 换库根后清掉「不属于这个库」的绑定与历史桶（2026-11-29 大王批准）。
 *
 * 为什么需要它：绑定表的顶层 key 是库根的绝对路径，换工作区时旧根那几条永远没人碰，
 * 只增不减；将来若换回旧目录，沉睡的绑定会突然对号入座，接上一个以为早断了的会话。
 * 判定规则：key 等于新根，或以「新根::」开头（板块 / 项目作用域）就保留，否则连历史桶一起删。
 */
export function pruneBindingsTo(root) {
  return withBindingLock(async () => {
    const base = bindKeyOf(root)
    if (base === '') return { removed: [], kept: [], historyDropped: [] }
    const map = await readMap()
    const removed = []
    const kept = []
    let dirty = false
    for (const key of Object.keys(map)) {
      if (key === HISTORY_KEY) continue
      const norm = bindKeyOf(key)
      if (norm === base || norm.startsWith(base + '::')) {
        kept.push(key)
        continue
      }
      delete map[key]
      removed.push(key)
      dirty = true
    }
    /* 历史桶同步清理：留一个空桶没有意义，还会让「会话 ▾」菜单出现无主的记录 */
    const historyDropped = []
    const all = map[HISTORY_KEY]
    if (all && typeof all === 'object' && !Array.isArray(all)) {
      for (const key of Object.keys(all)) {
        const norm = bindKeyOf(key)
        if (norm === base || norm.startsWith(base + '::')) continue
        delete all[key]
        historyDropped.push(key)
        dirty = true
      }
      if (Object.keys(all).length === 0) delete map[HISTORY_KEY]
    }
    if (dirty) await writeMap(map)
    return { removed, kept, historyDropped }
  })
}
