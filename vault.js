/**
 * dsh-notes 的笔记库（vault）模块：把一个磁盘文件夹当作递归笔记库来读写。
 *
 * 设计要点：
 * - 库根目录由用户在界面里选择，保存在 dsh-home\dsh-notes\vault.json
 * - 所有路径先 join 再 resolve，必须落在根目录内，防 `..` 逃逸
 * - 点开头的文件/文件夹（如 .obsidian、.trash）不在目录树里出现
 * - 文本文件直接读写；图片走单独的二进制读取（给 <img> 用）和粘贴保存
 * - 删除不真删：移动到根目录下的 .trash\，文件名加时间戳
 * - 写入前可带 expectedMtime 做冲突检测：文件被外部改过就拒绝覆盖
 */
import { chmod, copyFile, lstat, mkdir, readdir, readFile, rename, rm, rmdir, stat, unlink, writeFile } from 'node:fs/promises'
import { statSync } from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { dataDir } from './store.js'
import { isEbookName, isLockedName, readEbookAsText } from './ebook.js'
import { isAutoProtectedDir } from './material-groups.js'
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'

const VAULT_META_NAME = 'vault.json'
const TRASH_DIR_NAME = '.trash'
/*
 * 回收站目录是平铺的「<时间戳>-<原名>」，光看文件名无法知道它原来在哪个目录
 * （Windows 文件名不能带 / \），所以另存一份索引：条目名 → 原始相对路径。
 * 2026-12-07 大王报「删除后恢复一律跑回库根」，就是缺这份索引。
 */
const TRASH_META_NAME = '.trash-meta.json'
const SNAPSHOT_DIR_NAME = '.snapshots'
const SNAPSHOT_KEEP = 10
/*
 * 不给音视频存历史版本（2026-11-19 大王要求）：
 * 一个 5 分钟的录屏就几十上百 MB，快照目录会被瞬间撑爆，
 * 而且这类文件天生不可编辑，回滚它没有意义。
 */
const MEDIA_EXTS = new Set([
  '.mp4', '.m4v', '.mkv', '.mov', '.avi', '.wmv', '.flv', '.webm', '.mpg', '.mpeg', '.ts', '.3gp',
  '.mp3', '.wav', '.flac', '.aac', '.m4a', '.ogg', '.opus', '.wma', '.aiff', '.ape',
  '.glb', '.gltf', '.vrm', '.fbx', '.obj', '.stl', '.usdz',
  '.psd', '.zip', '.7z', '.rar', '.gz', '.tar', '.iso',
])
const SNAPSHOT_INTERVAL_MS = 5 * 60 * 1000
const TREE_MAX_DEPTH = 8
const TREE_MAX_ENTRIES = 3000
const TEXT_MAX_BYTES = 5 * 1024 * 1024
const BINARY_MAX_BYTES = 20 * 1024 * 1024
/*
 * 搜索正文的限制（2026-12-14 优化）：单个文件不超过 2MB 才读正文；
 * 读过的正文按「路径 + mtime + size」缓存在进程内，总预算 8M 字符（原文 + 小写合计），
 * 超了先淘汰最久没命中的。同一层的文件有限并发读，不把磁盘打满。
 */
const SEARCH_BODY_MAX_BYTES = 2 * 1024 * 1024
const SEARCH_BODY_CACHE_CHARS = 8 * 1024 * 1024
const SEARCH_CONCURRENCY = 6

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg', '.ico', '.avif'])

/*
 * 视频 / 音频（2026-11-24 大王要求：不在页面里播，直接调系统播放器）。
 *
 * 为什么不复用上面的 MEDIA_EXTS：那张表是「不存历史版本」用的，
 * 把 .psd / .zip / .iso 也算在内。用它判播放会把压缩包也画成一张播放卡片。
 * 所以这里单独列一张，只放真正能用播放器打开的容器格式。
 */
const PLAYABLE_EXTS = new Set([
  '.mp4', '.m4v', '.mkv', '.mov', '.avi', '.wmv', '.flv', '.webm', '.mpg', '.mpeg', '.ts', '.3gp',
  '.mp3', '.wav', '.flac', '.aac', '.m4a', '.ogg', '.opus', '.wma', '.aiff', '.ape',
])

const AUDIO_EXTS = new Set([
  '.mp3', '.wav', '.flac', '.aac', '.m4a', '.ogg', '.opus', '.wma', '.aiff', '.ape',
])

const MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/opus',
  '.wma': 'audio/x-ms-wma',
  '.aiff': 'audio/aiff',
  '.ape': 'audio/x-ape',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function metaPath() {
  return join(dataDir(), VAULT_META_NAME)
}

export function isImageName(name) {
  return IMAGE_EXTS.has(extOf(name))
}

/** 音视频等大二进制：这类文件不存历史版本。 */
export function isMediaName(name) {
  return MEDIA_EXTS.has(extOf(name))
}

/** 能否交给系统播放器打开（视频 / 音频）。前端据此画「用系统播放器打开」卡片。 */
export function isPlayableName(name) {
  if (typeof name !== 'string' || name === '') return false
  return PLAYABLE_EXTS.has(extOf(name))
}

/** 纯音频（画卡片时换个图标、文案也分「播放」/「打开」）。 */
export function isAudioName(name) {
  if (typeof name !== 'string' || name === '') return false
  return AUDIO_EXTS.has(extOf(name))
}

export function extOf(name) {
  const index = name.lastIndexOf('.')
  return index === -1 ? '' : name.slice(index).toLowerCase()
}

export function mimeOf(name) {
  return MIME[extOf(name)] || 'application/octet-stream'
}

async function atomicWrite(file, data) {
  await mkdir(dirname(file), { recursive: true })
  /* 临时名带随机后缀：同一毫秒里并发写同一个文件时，不会互相踩到对方的临时文件 */
  const temp = `${file}.${process.pid}.${Date.now()}.${randomBytes(4).toString('hex')}.tmp`
  await writeFile(temp, data)
  await rename(temp, file)
}

/*
 * 库根缓存（2026-12-14 优化）：一页加载会打很多个请求，每个请求都去读一次
 * vault.json 再 stat 一次库根太浪费。进程内记住上次解析结果一小段时间；
 * setRoot 换根时立刻覆盖缓存，过期后重新读盘校验（目录被删也能及时察觉）。
 */
const ROOT_CACHE_TTL_MS = 3000
let rootCache = null

/** 读当前库根目录；没设置过或目录已不存在返回 null。 */
export async function getRoot() {
  if (rootCache !== null && Date.now() - rootCache.at < ROOT_CACHE_TTL_MS) return rootCache.value
  let value = null
  try {
    const parsed = JSON.parse(await readFile(metaPath(), 'utf8'))
    const root = typeof parsed.root === 'string' ? parsed.root : ''
    if (root !== '') {
      const info = await stat(root)
      if (info.isDirectory()) value = root
    }
  } catch {
    value = null
  }
  rootCache = { value, at: Date.now() }
  return value
}

/** 设置库根目录：必须是已存在的文件夹。 */
export async function setRoot(path) {
  if (typeof path !== 'string' || path.trim() === '') throw new Error('缺少文件夹路径')
  const root = resolve(path.trim())
  const info = await stat(root)
  if (!info.isDirectory()) throw new Error('选择的不是文件夹')
  await atomicWrite(metaPath(), JSON.stringify({ root, setAt: new Date().toISOString() }, null, 2))
  rootCache = { value: root, at: Date.now() }
  return root
}

/**
 * 把库内相对路径解析成绝对路径，并确保不逃出根目录。
 * rel 使用 / 分隔；空串表示根目录本身。
 */
export function safeResolve(root, rel) {
  if (typeof rel !== 'string') throw new Error('缺少路径')
  const normalized = rel.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '')
  if (normalized.split('/').some((part) => part === '..')) throw new Error('路径不允许包含 ..')
  const target = normalized === '' ? resolve(root) : resolve(root, normalized)
  if (target !== resolve(root) && !target.startsWith(resolve(root) + sep)) throw new Error('路径越界')
  return target
}

/** 库内相对路径（/ 分隔）。 */
function relOf(root, absolute) {
  return absolute === resolve(root) ? '' : absolute.slice(resolve(root).length + 1).split(sep).join('/')
}

// ── 自定义排序（只存插件数据目录，不改磁盘文件名） ─────────────────────────

const ORDER_NAME = 'order.json'

/** 合法的排序方式。names = 名称升序；date = 修改时间倒序；size = 体积倒序。 */
export const SORT_MODES = ['name', 'date', 'size']

/** 非法值一律回落 name —— 排序方式来自客户端，不能让它把树打乱成未知状态。 */
export function sortModeOf(value) {
  return SORT_MODES.includes(value) ? value : 'name'
}

/**
 * 目录/文件混排的比较器。
 *
 * 三条规则，顺序不能换：
 *   1. 目录永远在文件前面（无论哪种排序方式）—— 工具型列表混排会让人找不到文件夹
 *   2. 手工排过序的（rank 有效）永远在未排过的前面，且彼此保持 rank 升序
 *   3. 都没手排过，才按 sortBy 比
 */
function compareEntries(left, right, sortBy, rank) {
  if (left.isDirectory() !== right.isDirectory()) return left.isDirectory() ? -1 : 1
  const leftRank = rank(left.name)
  const rightRank = rank(right.name)
  if (leftRank !== rightRank) return leftRank - rightRank
  if (sortBy === 'date') {
    const a = typeof left.mtimeMs === 'number' ? left.mtimeMs : -1
    const b = typeof right.mtimeMs === 'number' ? right.mtimeMs : -1
    if (a !== b) return b - a
  } else if (sortBy === 'size') {
    const a = typeof left.size === 'number' ? left.size : -1
    const b = typeof right.size === 'number' ? right.size : -1
    if (a !== b) return b - a
  }
  return left.name.localeCompare(right.name, 'zh')
}

export async function readOrderMap() {
  try {
    const text = await readFile(join(dataDir(), ORDER_NAME), 'utf8')
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

/** 保存某个目录下的条目顺序（names 为按显示顺序排列的名称列表）。 */
export async function setOrder(parentRel, names) {
  const map = await readOrderMap()
  const key = typeof parentRel === 'string' ? parentRel.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '') : ''
  map[key] = Array.isArray(names) ? names.filter((name) => typeof name === 'string' && name !== '') : []
  await atomicWrite(join(dataDir(), ORDER_NAME), JSON.stringify(map, null, 2))
  return { parent: key, count: map[key].length }
}

/** 清掉某个目录（含子目录）或全部的自定义顺序，回到名称排序。 */
export async function clearOrder(parentRel) {
  const map = await readOrderMap()
  const prefix = typeof parentRel === 'string' ? parentRel.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '') : ''
  if (prefix !== '') {
    for (const key of Object.keys(map)) {
      if (key === prefix || key.startsWith(prefix + '/')) delete map[key]
    }
  } else {
    for (const key of Object.keys(map)) delete map[key]
  }
  await atomicWrite(join(dataDir(), ORDER_NAME), JSON.stringify(map, null, 2))
  return { ok: true }
}

/**
 * 递归列目录。返回 [{ type:'dir'|'file', name, path, children?, size?, mtime?, image? }]
 * 跳过点开头条目；总条目超过 TREE_MAX_ENTRIES 时截断并标 truncated。
 */
export async function listTree(root, sortByInput, orderPrefix) {
  let budget = TREE_MAX_ENTRIES
  const sortBy = sortModeOf(sortByInput)
  const orderMap = await readOrderMap()
  const prefix = typeof orderPrefix === 'string' ? orderPrefix.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '') : ''
  const walk = async (absolute, depth) => {
    const entries = []
    let items
    try {
      items = await readdir(absolute, { withFileTypes: true })
    } catch {
      return entries
    }
    const parentRel = relOf(root, absolute)
    const localKey = parentRel === '.' ? '' : parentRel
    const orderKey = prefix === '' ? localKey : (localKey === '' ? prefix : `${prefix}/${localKey}`)
    const customOrder = Array.isArray(orderMap[orderKey]) ? orderMap[orderKey] : []
    const indexOf = new Map(customOrder.map((name, index) => [name, index]))
    const rank = (name) => (indexOf.has(name) ? indexOf.get(name) : Number.MAX_SAFE_INTEGER)
    /*
     * 先并发 stat 一轮，把 mtime/size 挂到 Dirent 上（同一个对象，后面照用）：
     *   - 按日期/体积排序时，比较函数要用它；
     *   - name 模式下节点同样要带 目录.mtime / 文件.size+mtime。
     * 原先 date/size 模式在循环里又 stat 了一遍，name 模式则在循环里逐个 await stat，
     * 两种模式都串行重复（2026-12-14 优化：不管哪种排序，都只 stat 这一轮）。
     */
    await Promise.all(items.map(async (item) => {
      if (item.name.startsWith('.')) return
      try {
        const info = await stat(join(absolute, item.name))
        item.mtimeMs = info.mtimeMs
        item.size = info.size
      } catch {
        item.mtimeMs = undefined
        item.size = undefined
      }
    }))
    items.sort((left, right) => compareEntries(left, right, sortBy, rank))
    for (const item of items) {
      if (item.name.startsWith('.')) continue
      if (budget <= 0) return entries
      budget -= 1
      const childAbsolute = join(absolute, item.name)
      const rel = relOf(root, childAbsolute)
      if (item.isDirectory()) {
        const children = depth >= TREE_MAX_DEPTH ? [] : await walk(childAbsolute, depth + 1)
        /*
         * 目录也带 mtime：按日期排序时目录要参与比较，
         * 否则它们只能靠名字排，跟文件的先后关系看着像随机。
         * mtime 取上面那一轮并发 stat 的结果（item.mtimeMs），不再重复 stat。
         */
        entries.push({ type: 'dir', name: item.name, path: rel, mtime: item.mtimeMs, children })
      } else if (item.isFile()) {
        entries.push({ type: 'file', name: item.name, path: rel, size: item.size, mtime: item.mtimeMs, image: isImageName(item.name) })
      }
    }
    return entries
  }
  const tree = await walk(resolve(root), 0)
  return { tree, truncated: budget <= 0 }
}

/** 是否按文本处理：不是图片、不超过上限；再粗查一次二进制（含 NUL 判空字节）。 */
async function readAsText(absolute) {
  const info = await stat(absolute)
  if (!info.isFile()) throw new Error('不是文件')
  if (info.size > TEXT_MAX_BYTES) throw new Error('文件超过 5MB，暂不支持在页面里编辑')
  const buffer = await readFile(absolute)
  if (buffer.includes(0)) throw new Error('这是二进制文件，暂不支持在页面里编辑')
  return { text: buffer.toString('utf8'), size: info.size, mtime: info.mtimeMs }
}

/** 自动快照：保存前把旧内容留一份；同一文件 5 分钟内最多一份，失败不影响保存。 */
async function autoSnapshot(absolute, root, rel) {
  try {
    /* 音视频不存（2026-11-19 大王要求），文本以外的二进制也一并跳过 */
    if (isMediaName(rel)) return
    const info = await stat(absolute)
    if (!info.isFile() || info.size === 0 || info.size > TEXT_MAX_BYTES) return
    const dir = snapshotDirFor(root)
    await mkdir(dir, { recursive: true })
    const suffix = `__${safeSnapshotName(rel)}`
    let names = []
    try {
      names = (await readdir(dir)).filter((n) => n.endsWith(suffix)).sort()
    } catch {
      names = []
    }
    if (names.length > 0) {
      const latest = names[names.length - 1]
      const latestInfo = await stat(join(dir, latest)).catch(() => undefined)
      if (latestInfo && Date.now() - latestInfo.mtimeMs < SNAPSHOT_INTERVAL_MS) return
    }
    await snapshotFile(root, rel, { dedupeLatest: true })
  } catch {
    /* 快照失败不挡保存 */
  }
}

const EBOOK_SECTION = /^素材\/电子书(\/|$)/i

/**
 * 这个路径是不是落在「素材\电子书」分区里。
 *
 * 只读与否由**目录**决定，不由后缀决定（2026-12-13 大王定案）：
 * 电子书分区就是放书的地方，里面的书不该在页面里被编辑 —— 15MB 的 txt
 * 一旦进了编辑区，一次改写就是整本重写，还容易把编码改坏。
 */
export function isInEbookSection(rel) {
  return EBOOK_SECTION.test(String(rel || '').replace(/\\/g, '/'))
}

/** 统一拦截电子书只读区与只读格式，防止任何写入入口破坏电子书。 */
export function assertNotReadOnlyEbook(rel) {
  if (isLockedName(rel) || isInEbookSection(rel)) {
    throw new Error('电子书分区及只读格式不能直接编辑或覆盖')
  }
}

const fileWriteLocks = new Map()

/** 按文件绝对路径串行化写入，避免并发保存/覆盖产生 CAS 竞态。 */
function withFileLock(key, fn) {
  const k = String(key || '').toLowerCase()
  const prev = fileWriteLocks.get(k) || Promise.resolve()
  const next = prev.catch(() => {}).then(fn)
  const tail = next.then(() => {}, () => {}).finally(() => {
    if (fileWriteLocks.get(k) === tail) fileWriteLocks.delete(k)
  })
  fileWriteLocks.set(k, tail)
  return next
}

/**
 * 读文本文件内容（带 mtime 供冲突检测）。
 *
 * @param {object} [options] `paged:false` = 强制返回整篇正文（助手读整本书要用）。
 *   页面打开默认分章（大书不给正文），助手没有「翻页」这回事，必须整本给。
 */
export async function readText(root, rel, options) {
  const absolute = safeResolve(root, rel)
  if (isInEbookSection(rel)) {
    // 电子书分区里的一切都走解析器：
    //   · mobi/azw3 是二进制（含 NUL 会被下面的 readAsText 直接拒掉）
    //   · txt 需要编码探测（中文 txt 大量是 GBK，按 UTF-8 读必乱码）
    // 不给解析器的后果：mobi 打不开、GBK 的 txt 乱码。
    const info = await stat(absolute)
    if (!info.isFile()) throw new Error('不是文件')
    const wantPaged = !(options && options.paged === false)
    const ebook = await readEbookAsText(absolute, info, rel, { paged: wantPaged })
    return {
      text: ebook.text,
      size: ebook.size,
      mtime: ebook.mtime,
      kind: ebook.kind,
      encoding: ebook.encoding,
      // 分区只读：前端据此走阅读态、禁用编辑与保存
      readOnly: true,
      paged: ebook.paged === true,
      totalChars: ebook.totalChars,
    }
  }
  // 分区外的 mobi/azw3 仍然走解析器（老数据可能散在别处），但保持只读 —— 二进制不能按文本改
  if (isEbookName(rel) || /\.txt$/i.test(rel)) {
    const info = await stat(absolute)
    if (!info.isFile()) throw new Error('不是文件')
    // 分区外的 txt 必须整篇返回，永不分章：它是要编辑的文本，不是书。
    // 一旦按分章返回空正文，前端会拿空字符串进编辑态，用户一保存就把原文件清空了
    // （2026-12-13 实测踩到：分区外 15MB txt → text 长度 0 且 readOnly=false）。
    const ebook = await readEbookAsText(absolute, info, rel, { paged: false })
    return {
      text: ebook.text,
      size: ebook.size,
      mtime: ebook.mtime,
      kind: ebook.kind,
      encoding: ebook.encoding,
      // 电子书是只读的：前端据此禁用编辑与保存
      readOnly: isEbookName(rel),
      paged: false,
      totalChars: ebook.totalChars,
    }
  }
  return readAsText(absolute)
}

/** 读图片等二进制：返回 Buffer 给路由直接回传。 */
export async function readBinary(root, rel) {
  const absolute = safeResolve(root, rel)
  const info = await stat(absolute)
  if (!info.isFile()) throw new Error('不是文件')
  if (info.size > BINARY_MAX_BYTES) throw new Error('文件超过 20MB，暂不支持预览')
  return readFile(absolute)
}

/** 安全解析本地媒体文件（供流式/Range 播放使用，不限制 20MB）。 */
export async function resolveMediaFile(root, rel) {
  const absolute = safeResolve(root, rel)
  const info = await stat(absolute)
  if (!info.isFile()) throw new Error('不是文件')
  return { absolute, size: info.size }
}

/** 写文本文件；expectedMtime 不匹配（外部改过）时拒绝覆盖。 */
export async function writeText(root, rel, content, expectedMtime) {
  const absolute = safeResolve(root, rel)
  if (absolute === resolve(root)) throw new Error('不能覆盖根目录')
  assertNotReadOnlyEbook(rel)
  if (typeof content !== 'string') throw new Error('内容必须是文本')
  if (content.length > TEXT_MAX_BYTES) throw new Error('内容超过 5MB 上限')
  return withFileLock(absolute, async () => {
    if (typeof expectedMtime === 'number') {
      try {
        const info = await stat(absolute)
        if (info.mtimeMs !== expectedMtime) {
          const error = new Error('文件已被外部程序修改')
          error.code = 'conflict'
          error.mtime = info.mtimeMs
          throw error
        }
      } catch (error) {
        if (error.code === 'conflict') throw error
        /* 文件不存在则直接创建 */
      }
    }
    /*
     * 没有改动就不存（2026-11-19 大王要求）：
     * 内容与盘上一模一样时直接返回，既不拍快照也不写盘 ——
     * 否则「打开看一眼再关掉」「误触保存」都会留下没意义的历史版本。
     * 读不到就当有改动，按正常流程走，绝不因为判断失败而丢写入。
     */
    try {
      const current = await readFile(absolute, 'utf8')
      if (current === content) {
        const info = await stat(absolute)
        return { mtime: info.mtimeMs, size: info.size, unchanged: true }
      }
    } catch {
      /* 文件还不存在 / 读失败：当作有改动 */
    }
    await autoSnapshot(absolute, root, rel)
    await atomicWrite(absolute, content)
    const info = await stat(absolute)
    return { mtime: info.mtimeMs, size: info.size }
  })
}

/** 写二进制（粘贴保存图片等），dataBase64 为 base64 字符串。 */
export async function writeBinary(root, rel, dataBase64) {
  const absolute = safeResolve(root, rel)
  if (absolute === resolve(root)) throw new Error('不能覆盖根目录')
  assertNotReadOnlyEbook(rel)
  if (typeof dataBase64 !== 'string' || dataBase64 === '') throw new Error('缺少文件内容')
  const buffer = Buffer.from(dataBase64, 'base64')
  if (buffer.length > BINARY_MAX_BYTES) throw new Error('文件超过 20MB 上限')
  return withFileLock(absolute, async () => {
    await atomicWrite(absolute, buffer)
    const info = await stat(absolute)
    return { mtime: info.mtimeMs, size: info.size }
  })
}

/** 新建文件夹（父级不存在会一并创建）。 */
export async function makeDir(root, rel) {
  const absolute = safeResolve(root, rel)
  if (absolute === resolve(root)) throw new Error('目录已存在')
  await mkdir(absolute, { recursive: true })
}

/** 新建空文件；已存在则报错。 */
export async function newFile(root, rel) {
  const absolute = safeResolve(root, rel)
  try {
    await writeFile(absolute, '', { flag: 'wx' })
  } catch (error) {
    if (error && error.code === 'EEXIST') throw new Error('同名文件已存在')
    throw error
  }
}

/** 按库根串行化 .trash-meta.json 的读写，防止并发删除/恢复互相覆盖丢索引。 */
const _trashMetaLocks = new Map()
function withTrashMetaLock(root, fn) {
  const key = resolve(root)
  const prev = _trashMetaLocks.get(key) || Promise.resolve()
  const next = prev.catch(() => {}).then(() => fn())
  const tracked = next.finally(() => {
    if (_trashMetaLocks.get(key) === tracked) _trashMetaLocks.delete(key)
  })
  _trashMetaLocks.set(key, tracked)
  return next
}

/**
 * 认出「带时间戳前缀的回收站索引文件」，例如 2026-12-01T05-17-25-282Z-.trash-meta.json。
 *
 * 索引文件被误删时也会走 deleteToTrash（删除即丢元数据，但至少不能让它变成
 * 一条可恢复条目——那会让恢复动作把索引写到库根，每跑一次多一个孤儿文件）。
 */
function isTrashMetaEntryName(name) {
  if (typeof name !== 'string') return false
  if (name === TRASH_META_NAME) return true
  return /^\d{4}-\d{2}-\d{2}T[\d-]+Z-(?:\d+-)?\.trash-meta\.json$/.test(name)
}

/** 读回收站索引（.trash-meta.json）。坏文件 / 不存在都当空表，绝不因此拦下删除。 */
async function readTrashMeta(root) {
  try {
    const text = await readFile(join(safeResolve(root, TRASH_DIR_NAME), TRASH_META_NAME), 'utf8')
    const data = JSON.parse(text)
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {}
  } catch {
    return {}
  }
}

/** 原子写回收站索引。写失败不抛：索引丢了顶多退回旧行为，不该让删除失败。 */
async function writeTrashMeta(root, meta) {
  try {
    const dir = safeResolve(root, TRASH_DIR_NAME)
    await mkdir(dir, { recursive: true })
    await atomicWrite(join(dir, TRASH_META_NAME), JSON.stringify(meta, null, 2))
  } catch {}
}

/** 记一条索引：回收站条目名 → 原始相对路径。 */
async function rememberTrashOrigin(root, trashName, originalRel) {
  return withTrashMetaLock(root, async () => {
    const meta = await readTrashMeta(root)
    meta[trashName] = { original: originalRel, at: Date.now() }
    await writeTrashMeta(root, meta)
  })
}

/** 删一条索引。 */
async function forgetTrashOrigin(root, trashName) {
  return withTrashMetaLock(root, async () => {
    const meta = await readTrashMeta(root)
    if (Object.prototype.hasOwnProperty.call(meta, trashName)) {
      delete meta[trashName]
      await writeTrashMeta(root, meta)
    }
  })
}

/** 删除 = 移入根目录 .trash\，文件名前加时间戳，绝不直接 unlink。 */
export async function deleteToTrash(root, rel) {
  const normRel = String(rel || '').replaceAll('\\', '/').replace(/^\/+|\/+$/g, '')
  if (isAutoProtectedDir(normRel)) throw new Error(`不能删除插件自动维护目录「${normRel}」`)
  const absolute = safeResolve(root, rel)
  if (absolute === resolve(root)) throw new Error('不能删除根目录')
  const info = await stat(absolute)
  const trashDir = safeResolve(root, TRASH_DIR_NAME)
  await mkdir(trashDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  let target = join(trashDir, `${stamp}-${basename(absolute)}`)
  let index = 1
  while (true) {
    try {
      await stat(target)
      target = join(trashDir, `${stamp}-${index}-${basename(absolute)}`)
      index += 1
    } catch {
      break
    }
  }
  await rename(absolute, target)
  /* 记下原来的相对路径，恢复时才能回到原位而不是一律跑回库根 */
  await rememberTrashOrigin(root, basename(target), rel.replaceAll('\\', '/').replace(/^\/+|\/+$/g, ''))
  // 顺手清掉因此空掉的父文件夹（保护两大固定库、素材六固定分类、插件自动维护的插入图片目录与写作项目固定骨架目录）
  const PROTECTED_DIRS = new Set(['素材', '写作', '素材/笔记', '素材/笔记/电子书笔记', '素材/文案', '素材/电子书', '素材/图片', '素材/图片/插入图片', '素材/视频', '素材/音频'])
  let parent = dirname(absolute)
  const rootAbsolute = resolve(root)
  while (parent.startsWith(rootAbsolute + sep) && parent !== rootAbsolute) {
    const parentRel = relOf(root, parent)
    if (PROTECTED_DIRS.has(parentRel)) break
    if (/^写作\/[^/]+\/(?:正文|设定|人物)$/.test(parentRel)) break
    /* 固定设定组（2026-12-23 更新为 大纲 / 背景 / 备忘）：
       删光组里条目也不能把组目录顺手清掉 */
    if (/^写作\/[^/]+\/设定\/(?:大纲|背景|备忘)$/.test(parentRel)) break
    try {
      const rest = await readdir(parent)
      if (rest.length > 0) break
      await rmdir(parent)
      parent = dirname(parent)
    } catch {
      break
    }
  }
  return { trash: relOf(root, target) }
}

/** 重命名（同目录内）。 */
export async function renameEntry(root, rel, newName) {
  const normRel = String(rel || '').replaceAll('\\', '/').replace(/^\/+|\/+$/g, '')
  if (isAutoProtectedDir(normRel)) throw new Error(`不能重命名插件自动维护目录「${normRel}」`)
  const name = typeof newName === 'string' ? newName.trim() : ''
  if (name === '') throw new Error('名称不能为空')
  if (name.startsWith('.')) throw new Error('名称不能以点开头')
  if (/[\\/:*?"<>|]/.test(name)) throw new Error('名称包含非法字符')
  const absolute = safeResolve(root, rel)
  if (absolute === resolve(root)) throw new Error('不能重命名根目录')
  const target = join(dirname(absolute), name)
  if (target !== absolute) {
    try {
      await stat(target)
      throw new Error('同名文件/文件夹已存在')
    } catch (error) {
      if (!(error && error.code === 'ENOENT')) throw error
    }
  }
  await rename(absolute, target)
  const nextRel = relOf(root, target)
  await migrateEbookNotesOnPathChange(root, normRel, nextRel)
  return { path: nextRel }
}

// ── 快照（手动拍照 / 历史 / 恢复） ─────────────────────────────────────────

function snapshotDirFor(root) {
  return join(resolve(root), SNAPSHOT_DIR_NAME)
}

/** 文件名安全化，作为快照文件名的一部分。 */
function safeSnapshotName(rel) {
  return rel.replaceAll('/', '__').replace(/[\\:*?"<>|]/g, '_')
}

/** 判断文件内容是否为空或仅含空白字符（避免空文档产生无意义历史版本）。 */
function isBlankSnapshotBuffer(buffer) {
  if (!buffer || buffer.length === 0) return true
  if (buffer.includes(0)) return false
  return buffer.toString('utf8').trim() === ''
}

/** 在该文件已有快照中查找内容完全一致的条目，避免重复堆积相同版本。 */
async function findDuplicateSnapshot(dir, suffix, buffer, latestOnly = false) {
  let names = []
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith(suffix)).sort().reverse()
  } catch {
    return undefined
  }
  const candidates = latestOnly ? names.slice(0, 1) : names
  for (const cand of candidates) {
    try {
      const existing = await readFile(join(dir, cand))
      if (existing.length === buffer.length && Buffer.compare(existing, buffer) === 0) {
        return cand
      }
    } catch {}
  }
  return undefined
}

/** 给某个文件拍一张快照；空内容或与已有快照完全相同时自动跳过。 */
export async function snapshotFile(root, rel, options = {}) {
  const absolute = safeResolve(root, rel)
  const info = await stat(absolute)
  if (!info.isFile()) throw new Error('只能给文件拍快照')
  /* 音视频不存历史版本：快照目录会被撑爆 */
  if (isMediaName(rel)) throw new Error('音视频文件不存历史版本')
  if (info.size > TEXT_MAX_BYTES) throw new Error('文件超过 5MB，不拍快照')
  const buffer = await readFile(absolute)
  if (isBlankSnapshotBuffer(buffer)) {
    return { name: '', at: '', skipped: true, reason: 'empty' }
  }
  const dir = snapshotDirFor(root)
  await mkdir(dir, { recursive: true })
  const suffix = `__${safeSnapshotName(rel)}`
  const dedupeAll = options && options.dedupeAll === true
  const dedupeLatest = !options || options.dedupeLatest !== false
  if (dedupeAll || dedupeLatest) {
    const dup = await findDuplicateSnapshot(dir, suffix, buffer, !dedupeAll)
    if (dup) {
      return { name: dup, at: dup.slice(0, dup.indexOf('__')), skipped: true, reason: 'duplicate' }
    }
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const name = `${stamp}__${safeSnapshotName(rel)}`
  await writeFile(join(dir, name), buffer)
  // 每个文件最多留 SNAPSHOT_KEEP 份
  const all = (await readdir(dir)).filter((n) => n.endsWith(suffix)).sort()
  for (const old of all.slice(0, Math.max(0, all.length - SNAPSHOT_KEEP))) {
    try { await unlink(join(dir, old)) } catch {}
  }
  return { name, at: stamp }
}

/** 列出某个文件的所有快照（新的在前，过滤遗留的 0 字节空快照）。 */
export async function listSnapshots(root, rel) {
  const dir = snapshotDirFor(root)
  const suffix = `__${safeSnapshotName(rel)}`
  let names = []
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith(suffix)).sort().reverse()
  } catch {
    return { items: [] }
  }
  const items = []
  for (const name of names) {
    let size
    try { size = (await stat(join(dir, name))).size } catch {}
    if (size === 0) continue
    items.push({ name, stamp: name.slice(0, name.indexOf('__')), size })
  }
  return { items }
}

/** 读某份快照内容。 */
export async function readSnapshot(root, name) {
  if (typeof name !== 'string' || name.includes('..') || name.includes('/') || name.includes('\\')) throw new Error('非法快照名')
  return readFile(join(snapshotDirFor(root), name), 'utf8')
}

/** 用某份快照覆盖当前文件（仅在当前内容非空、且与目标快照及已有快照均不同时才先留一份备份）。 */
export async function restoreSnapshot(root, rel, name) {
  assertNotReadOnlyEbook(rel)
  const content = await readSnapshot(root, name)
  const absolute = safeResolve(root, rel)
  return withFileLock(absolute, async () => {
    const targetBuf = Buffer.from(content, 'utf8')
    let needBackup = false
    try {
      const curBuf = await readFile(absolute)
      if (!isBlankSnapshotBuffer(curBuf) && Buffer.compare(curBuf, targetBuf) !== 0) {
        needBackup = true
      }
    } catch {}
    if (needBackup) {
      await snapshotFile(root, rel, { dedupeAll: true })
    }
    await atomicWrite(absolute, content)
    const info = await stat(absolute)
    return { mtime: info.mtimeMs, size: info.size }
  })
}

// ── 在系统资源管理器里打开目录 ─────────────────────────────────────────────

/**
 * 用系统默认程序打开某个库内**文件**（2026-11-24 大王要求）。
 *
 * 与下面的 openInExplorer 的区别：那个总是开目录（文件就开它爹），
 * 这个要的是「文件本身交给关联程序」—— 视频就进播放器，音频就进音乐播放器。
 * 所以不能走 explorer.exe <file>（那只是选中它），必须用系统 shell 的 open 语义：
 *   · Windows: `cmd /c start "" "<绝对路径>"` —— start 的第一个引号参数是窗口标题，
 *     必须留一个空串占位，否则带空格的路径会被当成标题、后面那个才是程序名；
 *   · macOS: open
 *   · Linux: xdg-open
 * 路径里的双引号会破坏 shell 引号，这里先拒掉（Windows 文件名本来也不允许它）。
 */
export function openWithSystem(root, rel) {
  const target = safeResolve(root, typeof rel === 'string' ? rel : '')
  const info = statSync(target)
  if (info.isDirectory()) throw new Error('这是文件夹，不能用系统播放器打开')
  if (target.includes('"')) throw new Error('路径里含有引号，无法交给系统打开')
  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', target], { detached: true, stdio: 'ignore', windowsVerbatimArguments: false }).unref()
  } else if (process.platform === 'darwin') {
    spawn('open', [target], { detached: true, stdio: 'ignore' }).unref()
  } else {
    spawn('xdg-open', [target], { detached: true, stdio: 'ignore' }).unref()
  }
  return { opened: target }
}

/** 用系统文件管理器打开某个库内目录（默认库根）。 */
export function openInExplorer(root, rel) {
  const target = safeResolve(root, typeof rel === 'string' && rel !== '' ? rel : '')
  const info = statSync(target)
  const dir = info.isDirectory() ? target : dirname(target)
  if (process.platform === 'win32') {
    spawn('explorer.exe', [dir], { detached: true, stdio: 'ignore' }).unref()
  } else if (process.platform === 'darwin') {
    spawn('open', [dir], { detached: true, stdio: 'ignore' }).unref()
  } else {
    spawn('xdg-open', [dir], { detached: true, stdio: 'ignore' }).unref()
  }
  return { opened: dir }
}

// ── 移动 / 搜索 / 回收站 ───────────────────────────────────────────────────

/** 把条目移动到库内另一个目录（或改名）。targetDir 是目录相对路径。 */
export async function moveEntry(root, rel, targetDir) {
  const normRel = String(rel || '').replaceAll('\\', '/').replace(/^\/+|\/+$/g, '')
  if (isAutoProtectedDir(normRel)) throw new Error(`不能移动插件自动维护目录「${normRel}」`)
  const source = safeResolve(root, rel)
  if (source === resolve(root)) throw new Error('不能移动根目录')
  const dir = safeResolve(root, typeof targetDir === 'string' ? targetDir : '')
  const dirInfo = await stat(dir)
  if (!dirInfo.isDirectory()) throw new Error('目标不是文件夹')
  if (dir === source || dir.startsWith(source + sep)) throw new Error('不能把文件夹移入自身')
  const target = join(dir, basename(source))
  if (target === source) return { path: relOf(root, source) }
  try {
    await stat(target)
    throw new Error('目标位置已有同名文件/文件夹')
  } catch (error) {
    if (!(error && error.code === 'ENOENT')) throw error
  }
  await rename(source, target)
  const nextRel = relOf(root, target)
  await migrateEbookNotesOnPathChange(root, normRel, nextRel)
  return { path: nextRel }
}

/*
 * 搜索正文缓存（2026-12-14 优化）：搜索框 debounce 后每敲一下都会查一次，
 * 原先每次都把全库能读的文本顺序读一遍并转小写。这里按「绝对路径 + mtime + size」
 * 缓存原文与小写正文；文件被改过指纹变化会自动重读。Map 的迭代顺序就是最近使用顺序
 * （命中时挪到队尾），超出字符预算时先淘汰最久没用的条目。
 */
const searchBodyCache = new Map()
let searchBodyCacheChars = 0

async function readSearchBody(absolute) {
  let info
  try {
    info = await stat(absolute)
  } catch {
    return { text: '', lower: '' }
  }
  if (info.size > SEARCH_BODY_MAX_BYTES) return { text: '', lower: '' }
  const hit = searchBodyCache.get(absolute)
  if (hit !== undefined && hit.mtimeMs === info.mtimeMs && hit.size === info.size) {
    searchBodyCache.delete(absolute)
    searchBodyCache.set(absolute, hit)
    return hit
  }
  let text = ''
  try {
    text = await readFile(absolute, 'utf8')
  } catch {
    /* 读不了就跳过正文 */
  }
  const fresh = { mtimeMs: info.mtimeMs, size: info.size, text, lower: text.toLowerCase() }
  fresh.chars = fresh.text.length + fresh.lower.length
  const previous = searchBodyCache.get(absolute)
  if (previous !== undefined) {
    searchBodyCache.delete(absolute)
    searchBodyCacheChars -= previous.chars
  }
  if (text !== '' && fresh.chars <= SEARCH_BODY_CACHE_CHARS) {
    for (const [key, old] of searchBodyCache) {
      if (searchBodyCacheChars + fresh.chars <= SEARCH_BODY_CACHE_CHARS) break
      searchBodyCache.delete(key)
      searchBodyCacheChars -= old.chars
    }
    searchBodyCache.set(absolute, fresh)
    searchBodyCacheChars += fresh.chars
  }
  return fresh
}

/** 有限并发跑一批异步任务：最多 limit 个同时在跑。 */
async function forEachLimited(items, limit, worker) {
  let next = 0
  const run = async () => {
    for (;;) {
      const index = next
      next += 1
      if (index >= items.length) return
      await worker(items[index])
    }
  }
  const width = Math.min(limit, items.length)
  await Promise.all(Array.from({ length: width }, run))
}

/** 全库搜索：文件名或正文包含关键词的文本文件（最多 200 条）。 */
export async function searchTree(root, keyword, scope) {
  const needle = String(keyword || '').trim().toLowerCase()
  if (needle === '') return { items: [] }
  const tokens = needle.split(/\s+/).filter(Boolean)
  const cleanScope = typeof scope === 'string' ? scope.trim().replaceAll('\\', '/').replace(/^\/+|\/+$/g, '') : ''
  const startDir = cleanScope !== '' ? safeResolve(root, cleanScope) : resolve(root)
  const scored = []
  const walk = async (absolute, depth) => {
    if (scored.length >= 600 || depth > TREE_MAX_DEPTH) return
    let entries
    try {
      entries = await readdir(absolute, { withFileTypes: true })
    } catch {
      return
    }
    /* 先按原顺序把子目录走完，再把本层文件交给有限并发去读正文/打分 */
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      if (scored.length >= 600) return
      if (entry.isDirectory()) await walk(join(absolute, entry.name), depth + 1)
    }
    if (scored.length >= 600) return
    const files = entries.filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    await forEachLimited(files, SEARCH_CONCURRENCY, async (entry) => {
      if (scored.length >= 600) return
      const child = join(absolute, entry.name)
      const lowerName = entry.name.toLowerCase()
      const baseNoExt = lowerName.replace(/\.[^.]+$/, '')
      const nameHasFull = lowerName.includes(needle)
      const nameHasAll = tokens.every((tk) => lowerName.includes(tk))

      const canReadBody = !isImageName(entry.name) && !isMediaName(entry.name) && !isLockedName(entry.name)
      const body = canReadBody ? await readSearchBody(child) : { text: '', lower: '' }
      const bodyText = body.text
      const bodyLower = body.lower

      const bodyHasFull = bodyLower !== '' && bodyLower.includes(needle)
      const bodyHasAll = bodyLower !== '' && tokens.every((tk) => bodyLower.includes(tk))
      const combinedHasAll = nameHasAll || bodyHasAll || (bodyLower !== '' && tokens.every((tk) => lowerName.includes(tk) || bodyLower.includes(tk)))

      if (!combinedHasAll) return

      let score = 0
      if (baseNoExt === needle || lowerName === needle) score += 1000
      else if (baseNoExt.startsWith(needle)) score += 500
      else if (nameHasFull) score += 300
      else if (nameHasAll) score += 150

      let excerpt = ''
      let hitPos = -1
      if (bodyHasFull) {
        hitPos = bodyLower.indexOf(needle)
        let count = 0
        let pos = hitPos
        while (pos >= 0 && count < 10) {
          count += 1
          pos = bodyLower.indexOf(needle, pos + needle.length)
        }
        score += 80 + count * 5
      } else if (bodyLower !== '') {
        for (const tk of tokens) {
          const p = bodyLower.indexOf(tk)
          if (p >= 0 && (hitPos < 0 || p < hitPos)) hitPos = p
        }
        if (hitPos >= 0) score += bodyHasAll ? 50 : 25
      }

      if (hitPos >= 0) {
        const from = Math.max(0, hitPos - 36)
        excerpt = bodyText.slice(from, from + 120).replace(/\s+/g, ' ').trim()
      }

      scored.push({
        score,
        item: {
          path: relOf(root, child),
          name: entry.name,
          hit: nameHasAll ? 'name' : 'body',
          excerpt,
        },
      })
    })
  }
  await walk(startDir, 0)
  scored.sort((a, b) => (b.score - a.score) || a.item.name.localeCompare(b.item.name, 'zh-Hans-CN'))
  return { items: scored.slice(0, 200).map((row) => row.item) }
}

/** 回收站列表：.trash 下的条目（新的在前）。带上原始路径与「是不是目录」。 */
export async function listTrash(root) {
  const dir = safeResolve(root, TRASH_DIR_NAME)
  let names = []
  try {
    names = (await readdir(dir)).sort().reverse()
  } catch {
    return { items: [] }
  }
  const meta = await readTrashMeta(root)
  const items = []
  for (const name of names) {
    /*
     * 索引文件本身不是回收站条目。
     *
     * 2026-12-07 补第二重判断：索引被误删时也会走 deleteToTrash，
     * 落地名是「时间戳-.trash-meta.json」。旧代码只挡裸名，
     * 于是这条被当成普通条目列出来，一恢复就写回库根，
     * 每恢复一次多一个孤儿 .trash-meta.json（大王实测踩到）。
     */
    if (name === TRASH_META_NAME) continue
    if (isTrashMetaEntryName(name)) continue
    let size = 0
    let isDir = false
    try {
      const info = await stat(join(dir, name))
      size = info.size
      isDir = info.isDirectory()
    } catch {}
    const row = meta[name]
    items.push({
      name,
      size,
      isDir,
      original: row && typeof row.original === 'string' ? row.original : '',
    })
  }
  return { items }
}

/**
 * 从回收站恢复一个条目（同名冲突自动加序号）。
 *
 * 2026-12-07 重写（大王报「恢复后全都跑到库根」）：
 * 原来 cleaned 只是「时间戳去掉后的文件名」，一律 join(resolve(root), …)。
 * 现在优先查 .trash-meta.json 里记的原始相对路径，恢复到原位；
 * 原目录若已被顺手清空（deleteToTrash 末尾会 rmdir 空父目录），这里重建。
 * 查不到索引的旧条目仍然退回库根，兼容历史数据。
 */
export async function restoreFromTrash(root, name) {
  if (typeof name !== 'string' || name === '' || name.includes('..') || name.includes('/') || name.includes('\\')) {
    throw new Error('非法回收站条目')
  }
  const source = join(safeResolve(root, TRASH_DIR_NAME), name)
  const info = await stat(source)
  // 去掉时间戳前缀（形如 2026-10-22T15-53-44-807Z-xxx 或 -1-xxx）
  const cleaned = name.replace(/^\d{4}-\d{2}-\d{2}T[\d-]+Z-(?:\d+-)?/, '')
  /*
   * 索引文件的副本永远不该被「恢复」——它没有内容可恢复，
   * 写回库根只会长出孤儿文件。发现就直接丢弃该条目。
   */
  if (isTrashMetaEntryName(name) || isTrashMetaEntryName(cleaned)) {
    await removeTrashEntry(source)
    return { path: '', isDir: info.isDirectory(), discarded: true }
  }
  const fallback = cleaned === '' ? '恢复的文件' : cleaned
  const meta = await readTrashMeta(root)
  const row = meta[name]
  const originalRel = row && typeof row.original === 'string' && row.original !== ''
    ? row.original.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '')
    : fallback
  let target = safeResolve(root, originalRel)
  const dot = basename(target).lastIndexOf('.')
  const base = basename(target)
  const stem = dot > 0 ? base.slice(0, dot) : base
  const ext = dot > 0 ? base.slice(dot) : ''
  const parentDir = dirname(target)
  let index = 1
  while (true) {
    try {
      await stat(target)
      target = join(parentDir, `${stem} (${index})${ext}`)
      index += 1
    } catch {
      break
    }
  }
  /* 原目录可能已被 deleteToTrash 顺手清掉，恢复前重建 */
  await mkdir(parentDir, { recursive: true })
  await rename(source, target)
  await forgetTrashOrigin(root, name)
  return { path: relOf(root, target), isDir: info.isDirectory() }
}

/** 让出一个事件循环 tick：删大量文件时别把 Host 卡死，否则 DSH 心跳超时直接断开连接。 */
const yieldTick = () => new Promise((resolve) => setImmediate(resolve))

/** 递归清除只读属性（不穿透符号链接），解决 Windows 删备份 / .git 只读文件报 EPERM。 */
async function clearReadOnlyTree(targetPath, budget = { steps: 0 }) {
  let info
  try {
    info = await lstat(targetPath)
  } catch {
    return
  }
  if (info.isSymbolicLink()) return
  if (info.isDirectory()) {
    try { await chmod(targetPath, 0o777) } catch {}
    let children = []
    try {
      children = await readdir(targetPath)
    } catch {
      return
    }
    for (const child of children) {
      budget.steps += 1
      /* 每 64 个让一次，深目录也不会长时间霸占事件循环 */
      if (budget.steps % 64 === 0) await yieldTick()
      await clearReadOnlyTree(join(targetPath, child), budget)
    }
  } else {
    try { await chmod(targetPath, 0o666) } catch {}
  }
}

/** 递归移除单个回收站条目：遇 EPERM / EACCES 自动清只读再重试一次。 */
async function removeTrashEntry(targetPath) {
  try {
    await rm(targetPath, { recursive: true, force: true, maxRetries: 3, retryDelay: 80 })
    return
  } catch (err) {
    const code = err && err.code
    if (code !== 'EPERM' && code !== 'EACCES') throw err
  }
  await clearReadOnlyTree(targetPath)
  await yieldTick()
  await rm(targetPath, { recursive: true, force: true, maxRetries: 3, retryDelay: 80 })
}

/**
 * 清空回收站（真删）。
 *
 * 2026-11-29 重写，两个线上问题：
 *   ① Windows 上删 .git / 备份里带只读属性的文件报 EPERM —— 先清只读属性再删；
 *   ② 回收站条目多时同步删会长时间霸占事件循环，DSH 心跳超时直接断开连接 ——
 *      改成逐项删、每项让出一个 tick、单条目失败不影响其它条目。
 */
export async function emptyTrashDir(root) {
  const dir = safeResolve(root, TRASH_DIR_NAME)
  let names = []
  try {
    names = await readdir(dir)
  } catch {
    return { removed: 0, failed: [] }
  }
  let removed = 0
  const failed = []
  const deletedNames = []
  for (const name of names) {
    if (name === TRASH_META_NAME) continue
    /* 带时间戳的索引副本：真删掉，不计数、不列条目（它不是用户的东西） */
    if (isTrashMetaEntryName(name)) {
      try { await removeTrashEntry(join(dir, name)) } catch {}
      continue
    }
    const target = join(dir, name)
    try {
      await removeTrashEntry(target)
      removed += 1
      deletedNames.push(name)
    } catch (err) {
      failed.push({
        name,
        code: (err && err.code) || '',
        reason: (err && err.message) || String(err),
      })
    }
    await yieldTick()
  }
  await withTrashMetaLock(root, async () => {
    if (failed.length === 0) {
      try { await unlink(join(dir, TRASH_META_NAME)) } catch {}
    } else if (deletedNames.length > 0) {
      const meta = await readTrashMeta(root)
      for (const d of deletedNames) delete meta[d]
      await writeTrashMeta(root, meta)
    }
  })
  return { removed, failed }
}

// ── 系统剪贴板：复制文件/目录（同资源管理器）& 粘贴剪贴板图片 ───────────────

function runClipHelper(cmd, cmdArgs, options) {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(cmd, cmdArgs, options || {})
    const out = []
    const err = []
    if (child.stdout) child.stdout.on('data', (c) => out.push(c))
    if (child.stderr) child.stderr.on('data', (c) => err.push(c))
    child.on('error', rejectRun)
    child.on('close', (code) => {
      resolveRun({
        code: typeof code === 'number' ? code : 1,
        stdout: Buffer.concat(out).toString('utf8').trim(),
        stderr: Buffer.concat(err).toString('utf8').trim(),
      })
    })
  })
}

/** 把库内文件或文件夹写入系统剪贴板（Windows CF_HDROP / macOS POSIX file），与资源管理器复制一致。 */
export async function copyEntryToClipboard(root, rel) {
  const target = safeResolve(root, typeof rel === 'string' ? rel : '')
  await stat(target)
  if (process.platform === 'win32') {
    const ps = [
      '[Console]::InputEncoding = [System.Text.Encoding]::UTF8',
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
      'Add-Type -AssemblyName System.Windows.Forms',
      '$col = New-Object System.Collections.Specialized.StringCollection',
      '[void]$col.Add($env:DSH_COPY_PATH)',
      '$data = New-Object System.Windows.Forms.DataObject',
      '$data.SetFileDropList($col)',
      '[System.Windows.Forms.Clipboard]::SetDataObject($data, $true, 5, 50)',
    ].join('; ')
    const res = await runClipHelper('powershell.exe', ['-NoProfile', '-STA', '-Command', ps], {
      windowsHide: true,
      env: { ...process.env, DSH_COPY_PATH: target },
    })
    if (res.code !== 0) throw new Error('clipboard-busy')
    return { copied: target }
  }
  if (process.platform === 'darwin') {
    const res = await runClipHelper('osascript', [
      '-e', 'on run argv',
      '-e', 'set the clipboard to (POSIX file (item 1 of argv))',
      '-e', 'end run',
      '--', target,
    ])
    if (res.code !== 0) throw new Error('clipboard-busy')
    return { copied: target }
  }
  throw new Error('clipboard-unsupported')
}

/** 从系统剪贴板提取图片（支持截图位图与资源管理器复制的图片文件），落盘至 素材/图片/插入图片/（若已在素材库直接复用原路径）。 */
export async function pasteImageFromClipboard(root) {
  if (process.platform !== 'win32') return { empty: true, unsupported: true }
  const rootAbs = resolve(root)
  const insertDir = join(rootAbs, '素材', '图片', '插入图片')
  await mkdir(insertDir, { recursive: true })
  const now = new Date()
  const pad = (v) => String(v).padStart(2, '0')
  const stamp = String(now.getFullYear()) + pad(now.getMonth() + 1) + pad(now.getDate()) + pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds())
  const salt = Math.random().toString(36).slice(2, 6)
  const outName = `paste-${stamp}-${salt}.png`
  const outAbs = join(insertDir, outName)
  const ps = [
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    'Add-Type -AssemblyName System.Windows.Forms',
    'Add-Type -AssemblyName System.Drawing',
    "if ([System.Windows.Forms.Clipboard]::ContainsFileDropList()) { $files = [System.Windows.Forms.Clipboard]::GetFileDropList(); if ($files -and $files.Count -gt 0) { [Console]::Out.Write('FILE:' + $files[0]); exit 0 } }",
    "if ([System.Windows.Forms.Clipboard]::ContainsImage()) { $img = [System.Windows.Forms.Clipboard]::GetImage(); if ($img) { $img.Save($env:DSH_PASTE_OUT, [System.Drawing.Imaging.ImageFormat]::Png); $img.Dispose(); [Console]::Out.Write('SAVED'); exit 0 } }",
    "[Console]::Out.Write('EMPTY')",
  ].join('; ')
  const res = await runClipHelper('powershell.exe', ['-NoProfile', '-STA', '-Command', ps], {
    windowsHide: true,
    env: { ...process.env, DSH_PASTE_OUT: outAbs },
  })
  if (res.code !== 0) return { empty: true }
  if (res.stdout.startsWith('FILE:')) {
    const absPicked = resolve(res.stdout.slice(5).trim())
    if (!isImageName(absPicked)) return { empty: true }
    const info = await stat(absPicked).catch(() => null)
    if (!info || !info.isFile()) return { empty: true }
    if (info.size > BINARY_MAX_BYTES) throw new Error('文件超过 20MB 上限')
    const matPrefix = (join(rootAbs, '素材') + sep).toLowerCase()
    if (absPicked.toLowerCase().startsWith(matPrefix)) {
      return { path: relOf(rootAbs, absPicked), name: basename(absPicked) }
    }
    const origName = basename(absPicked)
    const ext = extOf(origName) || '.png'
    const stem = origName.slice(0, origName.length - ext.length) || 'image'
    let destName = stem + ext
    let idx = 1
    while (true) {
      try {
        await stat(join(insertDir, destName))
        destName = `${stem}-${idx++}${ext}`
      } catch {
        break
      }
    }
    await copyFile(absPicked, join(insertDir, destName))
    return { path: `素材/图片/插入图片/${destName}`, name: destName }
  }
  if (res.stdout === 'SAVED') {
    const info = await stat(outAbs).catch(() => null)
    if (!info || !info.isFile()) return { empty: true }
    if (info.size > BINARY_MAX_BYTES) {
      await unlink(outAbs).catch(() => {})
      throw new Error('文件超过 20MB 上限')
    }
    return { path: `素材/图片/插入图片/${outName}`, name: outName }
  }
  return { empty: true }
}

// ── 电子书划线与想法持久化（落盘在 <库根>/.ebook-notes/，与原书解耦） ──────────

const EBOOK_NOTES_DIR = '.ebook-notes'

function normBookKey(bookRel) {
  return String(bookRel || '').replaceAll('\\', '/').replace(/^\/+|\/+$/g, '')
}

function ebookNotesFileOf(root, bookRel) {
  const key = normBookKey(bookRel)
  const hash = createHash('sha1').update(key).digest('hex')
  return join(resolve(root), EBOOK_NOTES_DIR, hash + '.json')
}

function sanitizeEbookNoteItems(items) {
  if (!Array.isArray(items)) return []
  const validStyles = new Set(['marker', 'wavy', 'line', 'note'])
  const validColors = new Set(['yellow', 'red', 'blue', 'green', 'purple'])
  const out = []
  for (const it of items) {
    if (!it || typeof it !== 'object') continue
    const id = typeof it.id === 'string' && it.id.trim() !== '' ? it.id.trim() : ''
    const quote = typeof it.quote === 'string' ? it.quote.trim() : ''
    if (!id || !quote) continue
    const style = validStyles.has(it.style) ? it.style : 'marker'
    const color = validColors.has(it.color) ? it.color : 'yellow'
    out.push({
      id,
      style,
      color,
      quote: quote.slice(0, 4000),
      note: typeof it.note === 'string' ? it.note.slice(0, 8000) : '',
      chapterId: typeof it.chapterId === 'string' ? it.chapterId : '',
      chapterIndex: Number.isInteger(it.chapterIndex) && it.chapterIndex >= 0 ? it.chapterIndex : 0,
      chapterTitle: typeof it.chapterTitle === 'string' ? it.chapterTitle.slice(0, 200) : '',
      paraIndex: Number.isInteger(it.paraIndex) && it.paraIndex >= 0 ? it.paraIndex : 0,
      offset: Number.isInteger(it.offset) && it.offset >= 0 ? it.offset : 0,
      length: Number.isInteger(it.length) && it.length > 0 ? it.length : quote.length,
      createdAt: typeof it.createdAt === 'number' ? it.createdAt : Date.now(),
      updatedAt: typeof it.updatedAt === 'number' ? it.updatedAt : Date.now(),
    })
  }
  return out
}

export async function readEbookNotes(root, bookRel) {
  const key = normBookKey(bookRel)
  if (!key) return { bookPath: '', bookTitle: '', updatedAt: 0, items: [] }
  const file = ebookNotesFileOf(root, key)
  try {
    const raw = JSON.parse(await readFile(file, 'utf8'))
    return {
      bookPath: typeof raw.bookPath === 'string' ? raw.bookPath : key,
      bookTitle: typeof raw.bookTitle === 'string' ? raw.bookTitle : '',
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0,
      items: sanitizeEbookNoteItems(raw.items),
    }
  } catch {
    return { bookPath: key, bookTitle: '', updatedAt: 0, items: [] }
  }
}

/** 电子书改名或移动后，自动同步迁移其 .ebook-notes/ 记录（失败不影响主操作）。 */
async function migrateEbookNotesOnPathChange(root, oldRel, newRel) {
  const oldKey = normBookKey(oldRel)
  const newKey = normBookKey(newRel)
  if (!oldKey || !newKey || oldKey === newKey) return
  const oldFile = ebookNotesFileOf(root, oldKey)
  const newFile = ebookNotesFileOf(root, newKey)
  if (oldFile === newFile) return
  try {
    const raw = JSON.parse(await readFile(oldFile, 'utf8'))
    await mkdir(dirname(newFile), { recursive: true })
    const migrated = {
      ...raw,
      bookPath: newKey,
      updatedAt: Math.max(Date.now(), (typeof raw.updatedAt === 'number' ? raw.updatedAt : 0) + 1),
    }
    const tmp = newFile + '.' + randomBytes(4).toString('hex') + '.tmp'
    await writeFile(tmp, JSON.stringify(migrated, null, 2), 'utf8')
    await rename(tmp, newFile)
    await unlink(oldFile).catch(() => {})
  } catch {
    /* 没有对应电子书笔记时静默跳过 */
  }
}

export async function writeEbookNotes(root, bookRel, payload) {
  const key = normBookKey(bookRel)
  if (!key) throw new Error('缺少电子书路径')
  const file = ebookNotesFileOf(root, key)
  await mkdir(dirname(file), { recursive: true })
  const items = sanitizeEbookNoteItems(payload && payload.items)
  const baseUpdatedAt = typeof (payload && payload.baseUpdatedAt) === 'number' && payload.baseUpdatedAt > 0
    ? payload.baseUpdatedAt
    : 0
  return withFileLock(file, async () => {
    let curUpdatedAt = 0
    try {
      const existing = JSON.parse(await readFile(file, 'utf8'))
      if (existing && typeof existing.updatedAt === 'number') curUpdatedAt = existing.updatedAt
    } catch {
      /* 尚无历史笔记 */
    }
    if (baseUpdatedAt > 0 && curUpdatedAt > baseUpdatedAt) {
      const conflict = new Error('电子书笔记已在其他窗口更新，请合并后重试')
      conflict.statusCode = 409
      throw conflict
    }
    const data = {
      bookPath: key,
      bookTitle: typeof (payload && payload.bookTitle) === 'string' ? payload.bookTitle.slice(0, 200) : '',
      updatedAt: Math.max(Date.now(), curUpdatedAt + 1),
      items,
    }
    const tmp = file + '.' + randomBytes(4).toString('hex') + '.tmp'
    await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8')
    await rename(tmp, file)
    return data
  })
}

export async function exportEbookNotesToMarkdown(root, bookRel, bookTitleInput) {
  const key = normBookKey(bookRel)
  if (!key) throw new Error('缺少电子书路径')
  const saved = await readEbookNotes(root, key)
  const items = Array.isArray(saved.items) ? saved.items : []
  if (items.length === 0) throw new Error('这本书还没有划线或笔记可导出')
  const rawTitle = (typeof bookTitleInput === 'string' && bookTitleInput.trim() !== ''
    ? bookTitleInput.trim()
    : (saved.bookTitle || basename(key).replace(/\.[^.]+$/, '') || '未命名电子书'))
  const safeTitle = rawTitle.replace(/[\\/:*?"<>|]/g, '_').trim() || '电子书'
  const outDirRel = '素材/笔记/电子书笔记'
  const outDirAbs = join(resolve(root), '素材', '笔记', '电子书笔记')
  await mkdir(outDirAbs, { recursive: true })
  const outName = `${safeTitle}-读书笔记.md`
  const outRel = `${outDirRel}/${outName}`
  const outAbs = join(outDirAbs, outName)
  const styleName = { marker: '马克笔', wavy: '波浪线', line: '直线', note: '想法' }
  const now = new Date()
  const pad = (v) => String(v).padStart(2, '0')
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`
  const sorted = items.slice().sort((a, b) => {
    if (a.chapterIndex !== b.chapterIndex) return a.chapterIndex - b.chapterIndex
    if (a.paraIndex !== b.paraIndex) return a.paraIndex - b.paraIndex
    if (a.offset !== b.offset) return a.offset - b.offset
    return (a.createdAt || 0) - (b.createdAt || 0)
  })
  const groups = new Map()
  for (const it of sorted) {
    const chapTitle = it.chapterTitle || (it.chapterIndex > 0 ? `第 ${it.chapterIndex + 1} 章` : '正文摘录')
    const gKey = `${it.chapterIndex}::${chapTitle}`
    if (!groups.has(gKey)) groups.set(gKey, { title: chapTitle, list: [] })
    groups.get(gKey).list.push(it)
  }
  const lines = [
    `# ${rawTitle} · 读书笔记`,
    '',
    `- 来源电子书：\`${key}\``,
    `- 导出时间：${stamp}`,
    `- 共计标注：${sorted.length} 条`,
    '',
  ]
  for (const { title: chapTitle, list } of groups.values()) {
    lines.push(`## ${chapTitle}`, '')
    for (const it of list) {
      const tag = styleName[it.style] || '划线'
      const quoteLines = String(it.quote || '').split(/\r?\n/).map((l) => `> ${l}`)
      lines.push(...quoteLines)
      if (it.note && it.note.trim() !== '') {
        lines.push('', `**想法（${tag}）**：${it.note.trim()}`)
      } else {
        lines.push('', `*标注：${tag}*`)
      }
      lines.push('')
    }
  }
  const content = lines.join('\n')
  let overwritten = false
  try {
    const existingInfo = await stat(outAbs)
    if (existingInfo.isFile() && existingInfo.size > 0) {
      overwritten = true
      await snapshotFile(root, outRel, { dedupeLatest: true }).catch(() => {})
    }
  } catch {
    /* 首次导出 */
  }
  await withFileLock(outAbs, async () => {
    const tmp = outAbs + '.' + randomBytes(4).toString('hex') + '.tmp'
    await writeFile(tmp, content, 'utf8')
    await rename(tmp, outAbs)
  })
  return { ok: true, path: outRel, count: sorted.length, overwritten }
}
