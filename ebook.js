/**
 * dsh-notes 的电子书解析层（Host / Node 侧）。
 *
 * 职责（契约 §1.4 / §4.4 / §6.3）：
 * - txt 编码探测：GBK / GB18030 / Big5 / UTF-8 / UTF-8 BOM / UTF-16，零第三方依赖
 *   （Node ≥22 自带 full-ICU，TextDecoder 原生支持这些编码）
 * - mobi / azw3 解析：封装 @lingo-reader/mobi-parser，输出 ParsedBook
 * - 统一产出「md 源码行数组」，让阅读区与划线模块无需感知底层格式
 *
 * 三条硬规矩：
 * 1. 第三方库只在函数内部动态 import —— 依赖缺失时本模块仍能加载（编码探测照常工作），
 *    解析 mobi 时给出中文「缺少解析依赖」提示，绝不白屏 / 绝不抛未捕获异常。
 * 2. 任何解析失败都抛中文 Error，由 index.js 的 humanizeError 原样送出。
 * 3. 大文件不整本塞内存：探测只取样前 256KB；产出有总字数与章节数上限，超出即截断。
 */
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join, posix } from 'node:path'
import { createHash } from 'node:crypto'
import { inflateRawSync, inflateSync } from 'node:zlib'
import { dataDir } from './store.js'

/** 能解析的电子书扩展名（mobi/azw3/epub）。 */
const EBOOK_EXTS = new Set(['.mobi', '.azw3', '.azw', '.epub'])
/** 不允许在页面里保存的扩展名（电子书是只读的，保存会毁掉原文件）。 */
const LOCKED_EXTS = new Set(['.mobi', '.azw3', '.azw', '.epub', '.pdf', '.docx', '.doc'])

const EBOOK_MAX_BYTES = 20 * 1024 * 1024
// 防炸弹用的硬上限，正常长篇小说远达不到：《凡人修仙传》全书 776 万字 / 2451 章。
// 老上限是 2000 章 / 200 万字，会把 2451 章的书静默切掉 1700 章，界面还不提示。
const MAX_CHAPTERS = 20000
const MAX_TOTAL_CHARS = 20 * 1000 * 1000
// 超过这个体积就不再一次性把全书正文发给前端，改成分章按需取（一次只渲染一章）。
// 200KB ≈ 一本 20 万字的中篇；比它小的书仍走「整本一次渲染」，不额外多一次往返。
const PAGED_CHARS = 200 * 1000
// 解析缓存的内存预算（按 totalChars 计）。大书也必须进缓存，
// 否则每翻一章都要重读 15MB 文件、重切 2451 章。
const PARSE_CACHE_CHAR_BUDGET = 24 * 1000 * 1000
const SAMPLE_BYTES = 256 * 1024
const CACHE_KEEP = 6
const COVER_CACHE_KEEP = 120
const PARSE_CACHE_KEEP = 4

export function extOfName(name) {
  const at = String(name).lastIndexOf('.')
  return at === -1 ? '' : String(name).slice(at).toLowerCase()
}

export function isEbookName(name) {
  return EBOOK_EXTS.has(extOfName(name))
}

export function isLockedName(name) {
  return LOCKED_EXTS.has(extOfName(name))
}

export function ebookMaxBytes() {
  return EBOOK_MAX_BYTES
}

// ─────────────────────────────────────────────────────────────────────────────
// 一、编码探测（零依赖）
// ─────────────────────────────────────────────────────────────────────────────

function hasPrefix(buffer, bytes) {
  if (buffer.length < bytes.length) return false
  for (let i = 0; i < bytes.length; i += 1) {
    if (buffer[i] !== bytes[i]) return false
  }
  return true
}

/**
 * 手工扫一遍 UTF-8 序列。
 * 关键点：中文 GBK 的双字节（首字节 B0-F7 / 尾字节 A1-FE）在 UTF-8 规则下
 * 尾字节必然不是 10xxxxxx，所以「合法 UTF-8」对中文是一个极强信号 —— 反过来
 * 「合法 GBK」不是（UTF-8 的字节流几乎总能被 GBK 解成汉字，只是变成乱码）。
 * 因此判定的主依据是 UTF-8 合法性，GBK/Big5 只在 UTF-8 站不住时才上场比字频。
 */
function scanUtf8(buffer) {
  let index = 0
  let invalid = 0
  let multibyte = 0
  let cjk = 0
  while (index < buffer.length) {
    const lead = buffer[index]
    if (lead < 0x80) {
      index += 1
      continue
    }
    let need
    let code
    if (lead >= 0xc2 && lead <= 0xdf) {
      need = 1
      code = lead & 0x1f
    } else if (lead >= 0xe0 && lead <= 0xef) {
      need = 2
      code = lead & 0x0f
    } else if (lead >= 0xf0 && lead <= 0xf4) {
      need = 3
      code = lead & 0x07
    } else {
      invalid += 1
      index += 1
      continue
    }
    if (index + need >= buffer.length) {
      invalid += 1
      break
    }
    let ok = true
    for (let k = 1; k <= need; k += 1) {
      const byte = buffer[index + k]
      if ((byte & 0xc0) !== 0x80) {
        ok = false
        break
      }
      code = (code << 6) | (byte & 0x3f)
    }
    if (!ok) {
      invalid += 1
      index += 1
      continue
    }
    const overlong = (need === 1 && code < 0x80) || (need === 2 && code < 0x800) || (need === 3 && code < 0x10000)
    if (overlong || (code >= 0xd800 && code <= 0xdfff) || code > 0x10ffff) {
      invalid += 1
      index += 1 + need
      continue
    }
    multibyte += 1
    if (code >= 0x4e00 && code <= 0x9fff) cjk += 1
    index += 1 + need
  }
  return { invalid, multibyte, cjk }
}

/** 用某个非 UTF-8 编码解一遍，统计「汉字密度 - 乱码惩罚」。 */
function scoreLegacy(buffer, encoding) {
  let text
  try {
    text = new TextDecoder(encoding, { fatal: false }).decode(buffer)
  } catch {
    return { score: -Infinity, cjk: 0 }
  }
  let cjk = 0
  let bad = 0
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    if (code >= 0x4e00 && code <= 0x9fff) cjk += 1
    else if (code === 0xfffd || (code >= 0xe000 && code <= 0xf8ff)) bad += 1
  }
  return { score: cjk - bad * 3, cjk }
}

/**
 * 探测编码。返回 Node 能直接喂给 TextDecoder 的编码名。
 * 顺序：BOM → 合法 UTF-8 → 少量坏字节仍算 UTF-8 → GB18030 / Big5 比字频 → 兜底。
 */
export function detectEncoding(buffer) {
  if (!Buffer.isBuffer(buffer)) return 'utf-8'
  if (buffer.length === 0) return 'utf-8'
  if (hasPrefix(buffer, [0xef, 0xbb, 0xbf])) return 'utf-8'
  if (hasPrefix(buffer, [0xff, 0xfe])) return 'utf-16le'
  if (hasPrefix(buffer, [0xfe, 0xff])) return 'utf-16be'

  const sample = buffer.length > SAMPLE_BYTES ? buffer.subarray(0, SAMPLE_BYTES) : buffer
  const scan = scanUtf8(sample)
  if (scan.invalid === 0) return 'utf-8' // 全 ASCII 也走这里
  // 有几个坏字节（截断、混入一个二进制字节）但主体仍是 UTF-8 中文 → 仍判 UTF-8
  if (scan.multibyte > 20 && scan.cjk > 0 && scan.invalid / (scan.invalid + scan.multibyte) < 0.02) return 'utf-8'

  const gb = scoreLegacy(sample, 'gb18030')
  const big5 = scoreLegacy(sample, 'big5')
  if (gb.cjk === 0 && big5.cjk === 0) return 'utf-8' // 两边都不像中文，按 UTF-8 兜底
  return gb.score >= big5.score ? 'gb18030' : 'big5'
}

/** 探测 + 解码。BOM 由 TextDecoder 自动剥掉（UTF-8 的 BOM 额外再剥一次保险）。 */
export function decodeText(buffer) {
  const encoding = detectEncoding(buffer)
  let text
  try {
    text = new TextDecoder(encoding, { fatal: false }).decode(buffer)
  } catch {
    text = buffer.toString('utf8')
    return { text, encoding: 'utf-8' }
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  return { text, encoding }
}

// ─────────────────────────────────────────────────────────────────────────────
// 二、HTML → md 源码行（mobi/azw3 的正文都是 HTML 片段）
// ─────────────────────────────────────────────────────────────────────────────

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’',
  mdash: '—', ndash: '–', hellip: '…', middot: '·', bull: '•',
  times: '×', deg: '°', copy: '©', reg: '®', trade: '™',
  laquo: '«', raquo: '»', prime: '′', Prime: '″', sect: '§', para: '¶',
}

function decodeEntities(text) {
  if (!text.includes('&')) return text
  return text.replace(/&(#[xX]?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (whole, body) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X'
      const code = parseInt(hex ? body.slice(2) : body.slice(1), hex ? 16 : 10)
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return whole
      try {
        return String.fromCodePoint(code)
      } catch {
        return whole
      }
    }
    const named = ENTITIES[body] !== undefined ? ENTITIES[body] : ENTITIES[body.toLowerCase()]
    return named === undefined ? whole : named
  })
}

const BLOCK_STARTS = new Set(['p', 'div', 'tr', 'table', 'section', 'article', 'mbp:pagebreak', 'blockquote'])
const HEADINGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'])

function attrValue(attrs, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
  const found = re.exec(attrs || '')
  if (!found) return ''
  const value = found[2] !== undefined ? found[2] : found[3] !== undefined ? found[3] : found[4]
  return decodeEntities(String(value))
}

/**
 * 把一段 HTML 转成 md 源码行数组。只认白名单标签，其余一律当透明容器（保留内部文字）。
 * 这样 renderVaultMarkdown(blocks.join('\n')) 能直接渲染，不引入第二套渲染器。
 */
export function htmlToMdLines(html, imageUrlOf) {
  let rawHtml = String(html || '')
    .replace(/<\?xml[\s\S]*?\?>/gi, ' ')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, ' ')
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, ' ')
  const bodyMatch = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(rawHtml)
  if (bodyMatch) rawHtml = bodyMatch[1]
  const source = rawHtml
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')

  const out = []
  let buffer = ''
  let bold = false
  let italic = false
  let heading = 0
  let quote = false
  let pre = false
  const lists = [] // { type:'ul'|'ol', n:number }

  const collapse = (value) => value.replace(/[ \t ]+/g, ' ').trim()

  const flush = () => {
    const text = collapse(buffer)
    buffer = ''
    if (bold) {
      buffer = ''
      bold = false
    }
    if (italic) {
      italic = false
    }
    if (text === '') return
    let prefix = ''
    if (heading > 0) prefix = `${'#'.repeat(heading)} `
    else if (lists.length > 0) {
      const top = lists[lists.length - 1]
      prefix = top.type === 'ol' ? `${(top.n += 1)}. ` : '- '
    }
    out.push(quote ? `> ${prefix}${text}` : `${prefix}${text}`)
  }

  const pattern = /<(\/?)([a-zA-Z][a-zA-Z0-9:_-]*)((?:"[^"]*"|'[^']*'|[^>])*?)(\/?)>/g
  let cursor = 0
  let match
  while ((match = pattern.exec(source)) !== null) {
    if (match.index > cursor) {
      const raw = source.slice(cursor, match.index)
      const text = decodeEntities(raw).replace(/[\t\r\n]+/g, ' ')
      if (text !== '') buffer += text
    }
    cursor = match.index + match[0].length
    const closing = match[1] === '/'
    const tag = match[2].toLowerCase()
    const attrs = match[3] || ''

    if (tag === 'br') {
      flush()
      continue
    }
    if (tag === 'img' || tag === 'image') {
      flush()
      const src = attrValue(attrs, 'src') || attrValue(attrs, 'xlink:href') || attrValue(attrs, 'href')
      if (src !== '') {
        const resolved = imageUrlOf ? imageUrlOf(src) : src
        if (resolved !== '') out.push(`![](${resolved})`)
      }
      continue
    }
    if (tag === 'hr') {
      flush()
      out.push('---')
      continue
    }
    if (HEADINGS.has(tag)) {
      flush()
      heading = closing ? 0 : Number(tag.slice(1))
      continue
    }
    if (tag === 'blockquote') {
      flush()
      quote = !closing
      continue
    }
    if (tag === 'ul' || tag === 'ol') {
      flush()
      if (closing) lists.pop()
      else lists.push({ type: tag, n: 0 })
      continue
    }
    if (tag === 'li') {
      flush()
      continue
    }
    if (tag === 'pre' || tag === 'code') {
      flush()
      pre = !closing
      continue
    }
    if (BLOCK_STARTS.has(tag)) {
      flush()
      continue
    }
    if (!closing && (tag === 'b' || tag === 'strong')) {
      if (!bold) {
        buffer += '**'
        bold = true
      }
      continue
    }
    if (closing && (tag === 'b' || tag === 'strong')) {
      if (bold) {
        buffer += '**'
        bold = false
      }
      continue
    }
    if (!closing && (tag === 'i' || tag === 'em')) {
      if (!italic) {
        buffer += '*'
        italic = true
      }
      continue
    }
    if (closing && (tag === 'i' || tag === 'em')) {
      if (italic) {
        buffer += '*'
        italic = false
      }
      continue
    }
    /* font / a / span / sup / small / sub … 一律透明，只留文字 */
  }
  if (cursor < source.length) {
    const text = decodeEntities(source.slice(cursor)).replace(/[\t\r\n]+/g, ' ')
    if (text !== '') buffer += text
  }
  flush()
  if (pre) out.push('')
  return out.filter((line) => line.trim() !== '')
}

function cleanInline(text) {
  return String(text).replace(/\*\*/g, '').replace(/\*/g, '').trim()
}

/** 章节标题：优先第一个标题行，其次第一段加粗，再其次第一行（截断 30 字）。 */
function deriveTitle(lines) {
  for (const line of lines) {
    const heading = /^(#{1,6})\s+(.+)$/.exec(line)
    if (heading) return cleanInline(heading[2]).slice(0, 60)
  }
  for (const line of lines) {
    if (/^!\[/.test(line)) continue
    const bold = /^\*\*(.+?)\*\*/.exec(line)
    if (bold && cleanInline(bold[1]).length <= 40) return cleanInline(bold[1])
    const text = cleanInline(line).replace(/\s+/g, ' ').trim()
    if (text === '') continue
    return text.length > 30 ? `${text.slice(0, 30)}…` : text
  }
  return '无标题'
}

function deriveLevel(lines) {
  for (const line of lines) {
    const heading = /^(#{1,6})\s+/.exec(line)
    if (heading) return heading[1].length
  }
  return 1
}

// ─────────────────────────────────────────────────────────────────────────────
// 三、mobi / azw3
// ─────────────────────────────────────────────────────────────────────────────

let parserModule = null

/** 动态 import：依赖缺失时不拖垮整个插件，只在真正要解析 mobi 时报错。 */
async function loadParser() {
  if (parserModule) return parserModule
  try {
    parserModule = await import('@lingo-reader/mobi-parser')
    return parserModule
  } catch {
    throw new Error('缺少电子书解析依赖（@lingo-reader/mobi-parser），暂时无法打开 mobi/azw3 文件。请在插件目录重新安装依赖后重启 DSH。')
  }
}

function cacheRoot() {
  return join(dataDir(), 'ebook-cache')
}

function coverCacheRoot() {
  return join(dataDir(), 'ebook-covers')
}

function coverDirOf(absolute) {
  return join(coverCacheRoot(), createHash('sha256').update(absolute).digest('hex').slice(0, 24))
}

/** 解析器工作目录（会写内嵌资源）。注意：解析结束后 book.destroy() 会清空它。 */
function workDirOf(absolute) {
  return join(cacheRoot(), createHash('sha256').update(absolute).digest('hex').slice(0, 24))
}

/**
 * 资源保存目录 —— 与工作目录**分开**是关键。
 *
 * 血泪教训（用户实测「电子书图片无法显示」的根因）：
 *   mobi-parser 的 book.destroy() 会把 resourceSaveDir 里的内容整目录清空。
 *   parseBook 在 finally 里必须 destroy（否则长驻进程内存泄漏），
 *   于是刚写出来的内嵌图片立刻被删掉，前端去取就是 404。
 *   实测：destroy 前目录里 8 张图，destroy 后 0 张。
 * 解法：解析完先把图片复制到这个独立目录，再 destroy。目录名带 -assets 后缀，
 *      与工作目录同级但不重合，destroy 只清工作目录，碰不到这里。
 */
function assetDirOf(absolute) {
  return `${workDirOf(absolute)}-assets`
}

/** 目录里是否有文件（用于判断资源目录是否还健在）。 */
async function dirHasFiles(dir) {
  try {
    const names = await readdir(dir)
    return names.length > 0
  } catch {
    return false
  }
}

/** 把解析器写出的资源复制到独立资源目录（destroy 之前调用）。 */
async function copyAssets(fromDir, toDir) {
  try {
    await mkdir(toDir, { recursive: true })
    const names = await readdir(fromDir).catch(() => [])
    let copied = 0
    for (const name of names) {
      try {
        await copyFile(join(fromDir, name), join(toDir, name))
        copied += 1
      } catch {
        /* 单张失败不影响其它 */
      }
    }
    return copied
  } catch {
    return 0
  }
}

/** 图片资源缓存目录：库会把内嵌图写到磁盘，必须圈在插件数据目录里，绝不污染 cwd。 */
async function ensureCacheDir(absolute) {
  const dir = workDirOf(absolute)
  const protect = new Set([basename(dir), basename(assetDirOf(absolute))])
  await mkdir(dir, { recursive: true })
  void pruneCache(protect)
  return dir
}

let pruneCacheChain = Promise.resolve()
const activeCacheDirs = new Set()

/** 只留最近 CACHE_KEEP 本书的资源目录，防止磁盘无限长。串行化并保护当前活跃目录。 */
function pruneCache(protectNames) {
  if (protectNames) {
    for (const n of protectNames) activeCacheDirs.add(n)
  }
  const next = pruneCacheChain.catch(() => {}).then(async () => {
    try {
      const root = cacheRoot()
      const names = await readdir(root)
      if (names.length <= CACHE_KEEP) return
      const stamped = []
      for (const name of names) {
        if (activeCacheDirs.has(name)) continue
        try {
          stamped.push({ name, mtime: (await stat(join(root, name))).mtimeMs })
        } catch {
          /* 忽略 */
        }
      }
      const keepSlots = Math.max(0, CACHE_KEEP - activeCacheDirs.size)
      if (stamped.length <= keepSlots) return
      stamped.sort((left, right) => left.mtime - right.mtime)
      for (const old of stamped.slice(0, Math.max(0, stamped.length - keepSlots))) {
        await rm(join(root, old.name), { recursive: true, force: true })
      }
    } catch {
      /* 清理失败不影响正事 */
    } finally {
      if (protectNames) {
        for (const n of protectNames) activeCacheDirs.delete(n)
      }
    }
  })
  pruneCacheChain = next
  return next
}

let pruneCoverChain = Promise.resolve()

/** 封面缓存独立于解析资源池，容量更大（COVER_CACHE_KEEP），串行化清理。 */
function pruneCoverCache(protectName) {
  const next = pruneCoverChain.catch(() => {}).then(async () => {
    try {
      const root = coverCacheRoot()
      const names = await readdir(root)
      if (names.length <= COVER_CACHE_KEEP) return
      const stamped = []
      for (const name of names) {
        if (name === protectName) continue
        try {
          stamped.push({ name, mtime: (await stat(join(root, name))).mtimeMs })
        } catch {
          /* 忽略 */
        }
      }
      if (stamped.length <= COVER_CACHE_KEEP - 1) return
      stamped.sort((left, right) => left.mtime - right.mtime)
      for (const old of stamped.slice(0, Math.max(0, stamped.length - (COVER_CACHE_KEEP - 1)))) {
        await rm(join(root, old.name), { recursive: true, force: true })
      }
    } catch {
      /* 清理失败不影响正事 */
    }
  })
  pruneCoverChain = next
  return next
}

function safeIdPart(value, index) {
  const raw = String(value === undefined || value === null ? '' : value).replace(/[^A-Za-z0-9_-]/g, '')
  return raw === '' ? String(index) : raw
}

/** 把扁平章节列表按 level 折成树（t8 递归渲染；children 必为数组）。 */
function buildToc(chapters) {
  const roots = []
  const stack = []
  for (const chapter of chapters) {
    const node = { id: chapter.id, title: chapter.title, level: chapter.level, children: [] }
    while (stack.length > 0 && stack[stack.length - 1].level >= node.level) stack.pop()
    if (stack.length === 0) roots.push(node)
    else stack[stack.length - 1].children.push(node)
    stack.push(node)
  }
  return roots
}

/** 库自带的 TOC（KF8 有 label，老 MOBI 常常只有 filepos）；取不到就返回 null。 */
function readBookToc(book) {
  let raw
  try {
    raw = book.getToc()
  } catch {
    return null
  }
  if (!Array.isArray(raw) || raw.length === 0) return null
  const convert = (items) => {
    const nodes = []
    for (const item of items) {
      if (!item || typeof item !== 'object') continue
      const label = typeof item.label === 'string' ? cleanupTitle(item.label) : ''
      const children = Array.isArray(item.children) ? convert(item.children) : []
      if (label === '' && children.length === 0) continue
      let href = ''
      if (typeof item.href === 'string') {
        try {
          const resolved = book.resolveHref(item.href)
          if (resolved && resolved.id !== undefined && resolved.id !== null) href = String(resolved.id)
        } catch {
          href = ''
        }
      }
      nodes.push({ label, href, children })
    }
    return nodes
  }
  const tree = convert(raw)
  return tree.length > 0 ? tree : null
}

function cleanupTitle(value) {
  return String(value).replace(/\s+/g, ' ').trim()
}

/** 把库自带的 TOC 树映射到我们的 chapter id；映射不上就整棵丢弃，改用章节推导。 */
function mapBookToc(tree, idBySpineId, chapters) {
  const used = new Set()
  const convert = (items, depth = 1) => {
    const nodes = []
    for (const item of items) {
      const target = item.href !== '' ? (idBySpineId.get(item.href) || idBySpineId.get(item.href.toLowerCase())) : undefined
      if (target) {
        const chapter = chapters.find((entry) => entry.id === target)
        if (chapter) {
          used.add(chapter.id)
          nodes.push({ id: chapter.id, title: item.label !== '' ? item.label : chapter.title, level: Math.min(depth, 6), children: convert(item.children, depth + 1) })
          continue
        }
      }
      const children = convert(item.children, depth + 1)
      if (children.length > 0) {
        if (item.label !== '') {
          // 无 href 的卷/部父节点（EPUB3 nav.xhtml 常见）：挂到首个子章 id，保留层级以支持折叠
          nodes.push({ id: children[0].id, title: item.label, level: Math.min(depth, 6), children })
        } else {
          nodes.push(...children)
        }
      } else if (item.label !== '') {
        // 有标题但定位不到章节（多为 Kindle 的 nav 冗余项）→ 直接丢弃，避免点了跳不动
      }
    }
    return nodes
  }
  const roots = convert(tree, 1)
  if (roots.length === 0) return null
  // 库自带 TOC 常常漏掉正文里的章节（比如附录、注释），补齐没被覆盖的
  for (const chapter of chapters) {
    if (!used.has(chapter.id)) roots.push({ id: chapter.id, title: chapter.title, level: chapter.level, children: [] })
  }
  return roots
}

async function parseMobi(absolute, relPath, bookTitle) {
  const mod = await loadParser()
  const cacheDir = await ensureCacheDir(absolute)
  const ext = extOfName(absolute)
  const order = ext === '.azw3' || ext === '.azw' ? ['kf8', 'mobi'] : ['mobi', 'kf8']

  const assetUrlOf = (src) => {
    if (/^(https?:|data:)/i.test(src)) return src
    const name = basename(String(src).replace(/\\/g, '/'))
    return `/dsh-notes/vault/ebook-asset?path=${encodeURIComponent(relPath)}&name=${encodeURIComponent(name)}`
  }

  let book = null
  let kind = ''
  const errors = []
  for (const which of order) {
    try {
      const instance = which === 'kf8' ? await mod.initKf8File(absolute, cacheDir) : await mod.initMobiFile(absolute, cacheDir)
      const spine = instance.getSpine()
      if (!Array.isArray(spine) || spine.length === 0) {
        try {
          instance.destroy()
        } catch {
          /* 忽略 */
        }
        continue
      }
      book = instance
      kind = which === 'kf8' ? 'azw3' : 'mobi'
      break
    } catch (error) {
      errors.push(String((error && error.message) || error))
    }
  }
  if (!book) {
    throw new Error('这个 mobi/azw3 文件解析失败，可能已损坏、是加密的亚马逊电子书，或不是真正的 MOBI/KF8 格式。')
  }

  try {
    const spine = book.getSpine()
    const chapters = []
    const idBySpineId = new Map()
    let totalChars = 0
    let truncated = false

    for (let i = 0; i < spine.length; i += 1) {
      if (chapters.length >= MAX_CHAPTERS) {
        truncated = true
        break
      }
      const spineId = safeIdPart(spine[i] && spine[i].id, i)
      let lines = []
      try {
        const loaded = book.loadChapter(spine[i].id)
        lines = htmlToMdLines(loaded ? loaded.html : '', assetUrlOf)
      } catch {
        lines = []
      }
      if (lines.length === 0) continue
      const text = lines.join('\n')
      if (totalChars + text.length > MAX_TOTAL_CHARS) {
        truncated = true
        break
      }
      totalChars += text.length
      const id = `${relPath}#${spineId}`
      idBySpineId.set(String(spine[i].id), id)
      chapters.push({ id, title: deriveTitle(lines), level: deriveLevel(lines), blocks: lines })
    }

    if (chapters.length === 0) {
      throw new Error('这个 mobi/azw3 里没有读到任何正文，可能已损坏或受 DRM 保护。')
    }

    let title = bookTitle
    try {
      const meta = book.getMetadata()
      if (meta && typeof meta.title === 'string' && cleanupTitle(meta.title) !== '') title = cleanupTitle(meta.title)
    } catch {
      /* 元数据取不到就用文件名 */
    }

    let toc = null
    const raw = readBookToc(book)
    if (raw) toc = mapBookToc(raw, idBySpineId, chapters)
    if (!toc) toc = buildToc(chapters)

    let cover = ''
    try {
      const coverPath = book.getCoverImage()
      if (typeof coverPath === 'string' && coverPath !== '') cover = assetUrlOf(coverPath)
    } catch {
      cover = ''
    }

    // ★ 关键：必须在 finally 的 destroy() 之前，把解析器写出的图片抢救到独立目录。
    //   destroy() 会清空 resourceSaveDir，不复制的话图片随即消失（用户实测 bug）。
    const copied = await copyAssets(cacheDir, assetDirOf(absolute))

    return { kind, relPath, title, toc, chapters, totalChars, truncated, encoding: 'utf-8', errors, assets: copied }
  } finally {
    try {
      book.destroy()
    } catch {
      /* 忽略 */
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 三·五、EPUB 解析（零依赖 ZIP + OPF + NCX/NAV）
// ─────────────────────────────────────────────────────────────────────────────

function openZipEntries(buf) {
  let eocd = -1
  const minOff = Math.max(0, buf.length - 65557)
  for (let i = buf.length - 22; i >= minOff; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd === -1) throw new Error('这个 epub 不是有效的 ZIP 压缩包')
  const total = buf.readUInt16LE(eocd + 10)
  let off = buf.readUInt32LE(eocd + 16)
  const map = new Map()
  for (let i = 0; i < total && off + 46 <= buf.length; i += 1) {
    if (buf.readUInt32LE(off) !== 0x02014b50) break
    const method = buf.readUInt16LE(off + 10)
    const compSize = buf.readUInt32LE(off + 20)
    const nameLen = buf.readUInt16LE(off + 28)
    const extraLen = buf.readUInt16LE(off + 30)
    const commentLen = buf.readUInt16LE(off + 32)
    const localOff = buf.readUInt32LE(off + 42)
    const name = buf.toString('utf8', off + 46, off + 46 + nameLen).replaceAll('\\', '/')
    map.set(name, { name, method, compSize, localOff })
    off += 46 + nameLen + extraLen + commentLen
  }
  const readEntry = (entry) => {
    if (!entry) return null
    const p = entry.localOff
    if (p < 0 || p + 30 > buf.length || buf.readUInt32LE(p) !== 0x04034b50) return null
    const nLen = buf.readUInt16LE(p + 26)
    const eLen = buf.readUInt16LE(p + 28)
    const start = p + 30 + nLen + eLen
    if (start > buf.length || start + entry.compSize > buf.length) return null
    const slice = buf.subarray(start, start + entry.compSize)
    if (entry.method === 0) return slice
    if (entry.method === 8) return inflateRawSync(slice)
    throw new Error(`不支持的 EPUB 压缩方式 (${entry.method})`)
  }
  return { map, readEntry }
}

function parseXmlAttrs(tag) {
  const attrs = {}
  const re = /([A-Za-z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  let m
  while ((m = re.exec(tag)) !== null) {
    attrs[m[1].toLowerCase()] = decodeEntities(m[2] !== undefined ? m[2] : (m[3] || ''))
  }
  return attrs
}

function resolveZipPath(baseDir, href) {
  const clean = String(href || '').split('#')[0].split('?')[0].trim()
  if (clean === '') return ''
  let decoded = clean
  try { decoded = decodeURIComponent(clean) } catch {}
  const joined = baseDir && baseDir !== '.' ? posix.join(baseDir, decoded) : decoded
  return posix.normalize(joined).replace(/^\/+/, '')
}

function parseNcxToc(xml, ncxDir) {
  const tokens = xml.match(/<navPoint\b[^>]*>|<\/navPoint>|<navLabel\b[^>]*>[\s\S]*?<\/navLabel>|<content\b[^>]*>/gi) || []
  const roots = []
  const stack = []
  for (const tok of tokens) {
    if (/^<navPoint\b/i.test(tok)) {
      const node = { label: '', href: '', children: [] }
      if (stack.length === 0) roots.push(node)
      else stack[stack.length - 1].children.push(node)
      stack.push(node)
    } else if (/^<\/navPoint>/i.test(tok)) {
      stack.pop()
    } else if (/^<navLabel\b/i.test(tok) && stack.length > 0) {
      const m = /<text\b[^>]*>([\s\S]*?)<\/text>/i.exec(tok)
      if (m) stack[stack.length - 1].label = cleanupTitle(decodeEntities(m[1].replace(/<[^>]+>/g, '')))
    } else if (/^<content\b/i.test(tok) && stack.length > 0) {
      const attrs = parseXmlAttrs(tok)
      if (attrs.src) stack[stack.length - 1].href = resolveZipPath(ncxDir, attrs.src)
    }
  }
  return roots
}

function parseNavXhtmlToc(html, navDir) {
  const navMatch = /<nav\b[^>]*epub:type\s*=\s*["'][^"']*\btoc\b[^"']*["'][^>]*>([\s\S]*?)<\/nav>/i.exec(html)
    || /<nav\b[^>]*>([\s\S]*?)<\/nav>/i.exec(html)
  if (!navMatch) return []
  const body = navMatch[1]
  const tokens = body.match(/<li\b[^>]*>|<\/li>|<a\b[^>]*>[\s\S]*?<\/a>|<span\b[^>]*>[\s\S]*?<\/span>/gi) || []
  const roots = []
  const stack = []
  for (const tok of tokens) {
    if (/^<li\b/i.test(tok)) {
      const node = { label: '', href: '', children: [] }
      if (stack.length === 0) roots.push(node)
      else stack[stack.length - 1].children.push(node)
      stack.push(node)
    } else if (/^<\/li>/i.test(tok)) {
      stack.pop()
    } else if (/^<a\b/i.test(tok) && stack.length > 0) {
      const cur = stack[stack.length - 1]
      if (cur.label === '') {
        const attrs = parseXmlAttrs(tok)
        const inner = tok.replace(/^<a\b[^>]*>/i, '').replace(/<\/a>$/i, '')
        cur.label = cleanupTitle(decodeEntities(inner.replace(/<[^>]+>/g, '')))
        if (attrs.href) cur.href = resolveZipPath(navDir, attrs.href)
      }
    } else if (/^<span\b/i.test(tok) && stack.length > 0) {
      const cur = stack[stack.length - 1]
      if (cur.label === '') {
        const inner = tok.replace(/^<span\b[^>]*>/i, '').replace(/<\/span>$/i, '')
        cur.label = cleanupTitle(decodeEntities(inner.replace(/<[^>]+>/g, '')))
      }
    }
  }
  return roots
}

async function parseEpub(absolute, relPath, bookTitle) {
  const buf = await readFile(absolute)
  const { map, readEntry } = openZipEntries(buf)
  const findEntry = (p) => {
    if (map.has(p)) return map.get(p)
    const lower = p.toLowerCase()
    for (const [k, v] of map) { if (k.toLowerCase() === lower) return v }
    return null
  }
  const containerEntry = findEntry('META-INF/container.xml')
  const containerBuf = containerEntry ? readEntry(containerEntry) : null
  if (!containerBuf) throw new Error('这个 epub 缺少 META-INF/container.xml，可能已损坏或受 DRM 保护。')
  const containerXml = containerBuf.toString('utf8')
  const rootfileMatch = /<rootfile\b[^>]*full-path\s*=\s*["']([^"']+)["']/i.exec(containerXml)
  if (!rootfileMatch) throw new Error('这个 epub 找不到内容索引（rootfile）。')
  const opfPath = decodeEntities(rootfileMatch[1]).replace(/^\/+/, '')
  const opfEntry = findEntry(opfPath)
  const opfBuf = opfEntry ? readEntry(opfEntry) : null
  if (!opfBuf) throw new Error('这个 epub 找不到 OPF 索引文件。')
  const opfXml = opfBuf.toString('utf8')
  const opfDir = posix.dirname(opfPath)

  let title = bookTitle
  const titleMatch = /<dc:title\b[^>]*>([\s\S]*?)<\/dc:title>/i.exec(opfXml)
  if (titleMatch) {
    const cleaned = cleanupTitle(decodeEntities(titleMatch[1].replace(/<[^>]+>/g, '')))
    if (cleaned !== '') title = cleaned
  }

  const manifest = new Map()
  const itemRe = /<item\b[^>]*>/gi
  let m
  while ((m = itemRe.exec(opfXml)) !== null) {
    const attrs = parseXmlAttrs(m[0])
    if (attrs.id && attrs.href) {
      manifest.set(attrs.id, {
        id: attrs.id,
        path: resolveZipPath(opfDir, attrs.href),
        mediaType: attrs['media-type'] || '',
        properties: attrs.properties || '',
      })
    }
  }

  const spineMatch = /<spine\b([^>]*)>([\s\S]*?)<\/spine>/i.exec(opfXml)
  if (!spineMatch) throw new Error('这个 epub 没有阅读顺序（spine）。')
  const spineAttrs = parseXmlAttrs('<spine ' + spineMatch[1] + '>')
  const spineRefs = []
  const itemrefRe = /<itemref\b[^>]*>/gi
  while ((m = itemrefRe.exec(spineMatch[2])) !== null) {
    const attrs = parseXmlAttrs(m[0])
    if (attrs.idref && attrs.linear !== 'no') spineRefs.push(attrs.idref)
  }

  const assetDir = assetDirOf(absolute)
  await mkdir(assetDir, { recursive: true })
  void pruneCache()
  const savedAssets = new Map()
  let assetCount = 0
  const assetUrlOfPath = async (zipImgPath) => {
    if (!zipImgPath) return ''
    if (savedAssets.has(zipImgPath)) return savedAssets.get(zipImgPath)
    const entry = findEntry(zipImgPath)
    if (!entry) return ''
    const ext = extname(zipImgPath) || '.png'
    const safeName = createHash('sha1').update(zipImgPath).digest('hex').slice(0, 12) + ext
    try {
      const data = readEntry(entry)
      if (!data) return ''
      await writeFile(join(assetDir, safeName), data)
      const url = `/dsh-notes/vault/ebook-asset?path=${encodeURIComponent(relPath)}&name=${encodeURIComponent(safeName)}`
      savedAssets.set(zipImgPath, url)
      assetCount += 1
      return url
    } catch {
      return ''
    }
  }

  const chapters = []
  const idByZipPath = new Map()
  let totalChars = 0
  let truncated = false

  for (let i = 0; i < spineRefs.length; i += 1) {
    if (chapters.length >= MAX_CHAPTERS) { truncated = true; break }
    const item = manifest.get(spineRefs[i])
    if (!item) continue
    const entry = findEntry(item.path)
    if (!entry) continue
    const htmlDir = posix.dirname(item.path)
    let html = ''
    try {
      const rawBuf = readEntry(entry)
      if (!rawBuf) continue
      html = rawBuf.toString('utf8')
    } catch {
      continue
    }
    // 预先提取并重写本页引用的图片路径，使同步的 htmlToMdLines 能直接拿到可用 URL
    const imgPaths = new Set()
    const imgSrcRe = /<(?:img|image)\b[^>]*\b(?:src|xlink:href|href)\s*=\s*(?:"([^"]+)"|'([^']+)')/gi
    let im
    while ((im = imgSrcRe.exec(html)) !== null) {
      const val = decodeEntities(im[1] !== undefined ? im[1] : (im[2] || ''))
      if (val !== '') imgPaths.add(val)
    }
    const localImgMap = new Map()
    for (const rawSrc of imgPaths) {
      if (/^(https?:|data:|\/)/i.test(rawSrc)) continue
      const zPath = resolveZipPath(htmlDir, rawSrc)
      const u = await assetUrlOfPath(zPath)
      if (u) localImgMap.set(rawSrc, u)
    }
    const lines = htmlToMdLines(html, (rawSrc) => localImgMap.get(rawSrc) || '')
    if (lines.length === 0) continue
    const text = lines.join('\n')
    if (totalChars + text.length > MAX_TOTAL_CHARS) { truncated = true; break }
    totalChars += text.length
    const id = `${relPath}#ep${i}`
    idByZipPath.set(item.path, id)
    idByZipPath.set(item.path.toLowerCase(), id)
    chapters.push({ id, title: deriveTitle(lines), level: deriveLevel(lines), blocks: lines })
  }

  if (chapters.length === 0) {
    throw new Error('这个 epub 里没有读到任何正文，可能已损坏、受 DRM 保护或为纯扫描图版。')
  }

  let rawToc = null
  for (const item of manifest.values()) {
    if (item.properties.split(/\s+/).includes('nav')) {
      const e = findEntry(item.path)
      if (e) {
        try {
          const b = readEntry(e)
          const parsed = b ? parseNavXhtmlToc(b.toString('utf8'), posix.dirname(item.path)) : []
          if (parsed.length > 0) { rawToc = parsed; break }
        } catch { /* 忽略损坏的 nav */ }
      }
    }
  }
  if (!rawToc) {
    const ncxItem = (spineAttrs.toc && manifest.get(spineAttrs.toc))
      || Array.from(manifest.values()).find((x) => x.mediaType === 'application/x-dtbncx+xml')
    if (ncxItem) {
      const e = findEntry(ncxItem.path)
      if (e) {
        try {
          const b = readEntry(e)
          const parsed = b ? parseNcxToc(b.toString('utf8'), posix.dirname(ncxItem.path)) : []
          if (parsed.length > 0) rawToc = parsed
        } catch { /* 忽略损坏的 ncx */ }
      }
    }
  }

  let toc = rawToc ? mapBookToc(rawToc, idByZipPath, chapters) : null
  if (!toc) toc = buildToc(chapters)

  return { kind: 'epub', relPath, title, toc, chapters, totalChars, truncated, encoding: 'utf-8', errors: [], assets: assetCount }
}

// ─────────────────────────────────────────────────────────────────────────────
// 四、md / txt 切章
// ─────────────────────────────────────────────────────────────────────────────

const TXT_CHAPTER_RULES = [
  { re: /^\s*(?:内容简介|内容提要|简介|序言|自序|序|前言|引言|引子|楔子|后记|尾声|附录|番外|主要人物)\s*[:：]?\s*$/, level: 1 },
  { re: /^\s*第\s*[0-9０-９一二三四五六七八九十百千万零两]{1,12}\s*[卷篇部]\s*[^\n]{0,40}$/, level: 1 },
  { re: /^\s*第\s*[0-9０-９一二三四五六七八九十百千万零两]{1,12}\s*[章回]\s*[^\n]{0,40}$/, level: 2 },
  { re: /^\s*第\s*[0-9０-９一二三四五六七八九十百千万零两]{1,12}\s*节\s*[^\n]{0,40}$/, level: 3 },
  { re: /^\s*(?:chapter|part|book)\s+[0-9ivxlcdm]{1,8}\b/i, level: 2 },
]

const TXT_CHAPTER_MAX_LEN = 40

function isTxtChapterLine(line) {
  const trimmed = line.trim()
  if (trimmed === '' || trimmed.length > TXT_CHAPTER_MAX_LEN) return null
  for (const rule of TXT_CHAPTER_RULES) {
    if (rule.re.test(trimmed)) return rule.level
  }
  return null
}

// 整本只有一章时的切段字数。没有章节标记的大 txt（比如整本导出的长篇）
// 切完只有「开篇」一章，等于没切 —— 一次仍然渲染几十万字，前端照样卡死。
// 2026-12-13 实测：456KB 无章节 txt 落成单章 43 万字。这里兜底按字数切成等长段。
const PAGED_CHUNK_CHARS = 20 * 1000

/**
 * 兜底：整本只剩一章且远超一段该有的字数时，按字数把它切成多段。
 * 只在「一章吃掉整本书」时生效，正常分好章的书不进这里。
 */
function splitOversizeChapter(chapters) {
  if (!Array.isArray(chapters) || chapters.length !== 1) return chapters
  const only = chapters[0]
  const blocks = Array.isArray(only.blocks) ? only.blocks : []
  // 短书不动：没超过「整本一次渲染」阈值的单章，本来就该整本显示
  if (blocks.join('').length <= PAGED_CHARS) return chapters
  const parts = []
  let buf = []
  let chars = 0
  const flush = () => {
    if (buf.length === 0) return
    parts.push({ id: '', title: '', level: only.level, blocks: buf })
    buf = []
    chars = 0
  }
  for (const line of blocks) {
    buf.push(line)
    chars += line.length + 1
    if (chars >= PAGED_CHUNK_CHARS) flush()
  }
  flush()
  if (parts.length <= 1) return chapters
  const total = parts.length
  return parts.map((part, i) => ({ ...part, title: `第 ${i + 1} 段 / 共 ${total} 段` }))
}

/** txt 按章节行切章；md 按 # 标题切章（契约 C5）。 */
function splitTextChapters(text, kind) {
  const lines = String(text).split(/\r\n|\r|\n/)
  const chapters = []
  let current = null
  const start = (title, level, blocks) => {
    const chapter = { id: '', title, level, blocks: blocks || [] }
    chapters.push(chapter)
    current = chapter
  }

  if (kind === 'md') {
    start('', 1, [])
    for (const line of lines) {
      const heading = /^(#{1,6})\s+(.*)$/.exec(line)
      if (heading && heading[2].trim() !== '') {
        start(heading[2].trim(), heading[1].length, [line])
        continue
      }
      if (current === null) start('', 1, [])
      current.blocks.push(line)
    }
  } else {
    for (const line of lines) {
      const level = isTxtChapterLine(line)
      if (level !== null) {
        const title = line.trim()
        if (current && current.blocks.join('').trim() === '' && current.title === '开篇') {
          // 正文前的空白前言段，直接让位给真正的第一章
          chapters.pop()
        }
        start(title, level, [`${'#'.repeat(Math.min(level, 6))} ${title}`])
        continue
      }
      if (current === null) start('开篇', 1, [])
      current.blocks.push(line)
    }
  }

  const kept = []
  let totalChars = 0
  let truncated = false
  let index = 0
  for (const chapter of chapters.length === 1 ? splitOversizeChapter(chapters) : chapters) {
    const text2 = chapter.blocks.join('\n')
    if (text2.trim() === '') continue
    if (kept.length >= MAX_CHAPTERS || totalChars + text2.length > MAX_TOTAL_CHARS) {
      truncated = true
      break
    }
    totalChars += text2.length
    chapter.id = `${index}`
    index += 1
    kept.push(chapter)
  }
  return { chapters: kept, totalChars, truncated }
}

// ─────────────────────────────────────────────────────────────────────────────
// 五、对外：解析一本书 / 按文本读一本电子书
// ─────────────────────────────────────────────────────────────────────────────

let parseCache = []

/** 缓存按「字数预算」淘汰：从最旧的开始丢，直到总量落回预算内。 */
function rememberParsed(key, parsed) {
  const at = parseCache.findIndex((entry) => entry.key === key)
  if (at >= 0) parseCache.splice(at, 1)
  parseCache.push({ key, chars: parsed.totalChars || 0, value: parsed })
  let total = parseCache.reduce((sum, entry) => sum + entry.chars, 0)
  while (parseCache.length > PARSE_CACHE_KEEP || (parseCache.length > 1 && total > PARSE_CACHE_CHAR_BUDGET)) {
    const dropped = parseCache.shift()
    total -= dropped.chars
  }
}

/**
 * 发给前端的形状。
 *
 * 大书（> PAGED_CHARS）只发目录与章名，正文留服务端缓存里，前端按章取。
 * 不这么做的话 /parse 一次就要吐十几 MB JSON，前端还要把它整个塞进 React state
 * —— 这正是《凡人修仙传》点开卡死的根因。
 */
function shapeForWire(parsed) {
  if (!parsed.paged) return parsed
  return {
    ...parsed,
    chapters: parsed.chapters.map((chapter) => ({
      id: chapter.id,
      title: chapter.title,
      level: chapter.level,
      chars: chapter.blocks ? chapter.blocks.join('\n').length : 0,
    })),
  }
}

/** 章 id 或章节序号 → 下标；找不到返回 -1。 */
function chapterIndexOf(parsed, chapterId) {
  const want = String(chapterId === undefined || chapterId === null ? '' : chapterId)
  const direct = parsed.chapters.findIndex((chapter) => chapter.id === want)
  if (direct >= 0) return direct
  const asNumber = Number(want)
  if (Number.isInteger(asNumber) && asNumber >= 0 && asNumber < parsed.chapters.length) return asNumber
  return -1
}

/**
 * 解析成 ParsedBook（契约 §4.4）。
 * @param {string} absolute 绝对路径
 * @param {string} relPath  库内相对路径（/ 分隔），同时是 chapter id 的前缀
 */
export async function parseBookFull(absolute, relPath) {
  const info = await stat(absolute)
  if (!info.isFile()) throw new Error('不是文件')
  const key = `${absolute}|${info.mtimeMs}|${info.size}`
  const hit = parseCache.find((entry) => entry.key === key)
  if (hit) {
    // 缓存命中还不够：mobi 的图片在独立资源目录里，而 pruneCache 会按上限清理旧目录。
    // 若资源目录已被清掉，就必须重新解析（重新解析会把图片再复制一份），
    // 否则「第二次打开这本书图片就没了」。
    if (hit.value.kind === 'mobi' || hit.value.kind === 'azw3' || hit.value.kind === 'epub') {
      if (hit.value.assets === 0 || await dirHasFiles(assetDirOf(absolute))) return hit.value
    } else {
      return hit.value
    }
  }

  const name = basename(absolute)
  const title = titleOfName(name)
  const ext = extOfName(name)

  let parsed
  if (ext === '.mobi' || ext === '.azw3' || ext === '.azw') {
    if (info.size > EBOOK_MAX_BYTES) throw new Error('这本电子书超过 20MB，暂不支持打开')
    parsed = await parseMobi(absolute, relPath, title)
  } else if (ext === '.epub') {
    if (info.size > EBOOK_MAX_BYTES) throw new Error('这本电子书超过 20MB，暂不支持打开')
    parsed = await parseEpub(absolute, relPath, title)
  } else if (ext === '.pdf') {
    if (info.size > EBOOK_MAX_BYTES * 3) throw new Error('这个 PDF 文件超过 60MB，暂不支持在页面内转换为阅读版')
    parsed = await parsePdf(absolute, relPath, title)
  } else if (ext === '.md' || ext === '.markdown' || ext === '.txt') {
    if (info.size > EBOOK_MAX_BYTES) throw new Error('文件超过 20MB，暂不支持打开')
    const buffer = await readFile(absolute)
    const { text, encoding } = decodeText(buffer)
    const kind = ext === '.txt' ? 'txt' : 'md'
    const { chapters, totalChars, truncated } = splitTextChapters(text, kind)
    const toc = buildToc(chapters.map((chapter) => ({ ...chapter, id: `${relPath}#${chapter.id}` })))
    parsed = {
      kind,
      relPath,
      title,
      toc,
      chapters: chapters.map((chapter) => ({ ...chapter, id: `${relPath}#${chapter.id}` })),
      totalChars,
      truncated,
      encoding,
      errors: [],
    }
  } else {
    throw new Error('暂不支持这个格式，当前只支持 txt、md、mobi、azw3、epub、pdf')
  }

  parsed.relPath = relPath
  parsed.toc = parsed.toc && parsed.toc.length > 0 ? parsed.toc : buildToc(parsed.chapters)
  // 仅在「素材/电子书」板块（或二进制电子书/PDF格式）启用分章翻页；
  // 只要解析出 2 个及以上章节，无论总字数多少都按章翻页。其他板块（笔记/文案等）保持不翻页。
  const inEbookSection = /^素材\/电子书(\/|$)/i.test(String(relPath || '').replace(/\\/g, '/'))
  const allowPaged = inEbookSection || isEbookName(absolute) || ext === '.pdf'
  parsed.paged = allowPaged && ((Array.isArray(parsed.chapters) && parsed.chapters.length > 1) || (parsed.totalChars || 0) > PAGED_CHARS)

  // 大书也必须进缓存：否则每翻一章都要重读十几 MB、重切两千多章。
  rememberParsed(key, parsed)
  return parsed
}

/** 给 /parse 用：大书只发目录，正文按章取。 */
export async function parseBook(absolute, relPath) {
  return shapeForWire(await parseBookFull(absolute, relPath))
}

/**
 * 给 /ebook-chapter 用：按章取正文（只在 paged 的书上有意义）。
 * @returns {{ id:string, title:string, level:number, index:number, total:number, truncated:boolean, chapters:Array }}
 */
export async function readEbookChapter(absolute, relPath, chapterId) {
  const parsed = await parseBookFull(absolute, relPath)
  const index = chapterIndexOf(parsed, chapterId)
  if (index < 0) throw new Error('没有这一章，可能书的内容已经变了，重新打开试试')
  const chapter = parsed.chapters[index]
  return {
    id: chapter.id,
    title: chapter.title,
    level: chapter.level,
    index,
    total: parsed.chapters.length,
    truncated: parsed.truncated === true,
    chapters: [chapter],
  }
}
/**
 * 给 vault.js 的 readText 用：把电子书作为一个「大 md 文本」读出来，
 * 这样现有的 /file → doc.text → renderVaultMarkdown 链路一行客户端代码都不用改。
 *
 * 大书（paged）不返回正文：只回 kind / totalChars / paged，正文由
 * /ebook-chapter 一章一章取。否则 15MB 的 txt 会整本塞进 React state。
 *
 * @param {string} absolute 绝对路径
 * @param {object|null} info stat 结果（可省，省了内部自己 stat）
 * @param {string} [relPath] 库内相对路径。**必须传真实相对路径**，
 *   不能用 basename：图片 URL 里带的 path 会在 /ebook-asset 路由再经
 *   safeResolve(root, path) 还原成绝对路径，若文件在子目录里，
 *   basename 会解析到错误的绝对路径 → 哈希对不上 → 图片 404。
 */
export async function readEbookAsText(absolute, info, relPath, options) {
  const size = info ? info.size : (await stat(absolute)).size
  if (size > EBOOK_MAX_BYTES) throw new Error('这本电子书超过 20MB，暂不支持打开')
  if (!isEbookName(absolute)) {
    // 分区外的 txt（可编辑）必须整篇返回，永不分章。
    if (!(options && options.paged === true)) {
      const buffer = await readFile(absolute)
      const { text, encoding } = decodeText(buffer)
      return {
        text,
        encoding,
        size,
        mtime: info ? info.mtimeMs : undefined,
        kind: 'txt',
        paged: false,
        totalChars: text.length,
      }
    }
    // 电子书分区里的 txt：复用 parseBookFull，只要切出多章就走分章阅读。
    const rel = typeof relPath === 'string' && relPath !== '' ? relPath.replace(/\\/g, '/') : basename(absolute)
    const parsed = await parseBookFull(absolute, rel)
    const paged = parsed.paged === true
    const text = paged ? '' : parsed.chapters.map((chapter) => chapter.blocks.join('\n')).join('\n\n')
    return {
      text,
      encoding: parsed.encoding || 'utf-8',
      size,
      mtime: info ? info.mtimeMs : undefined,
      kind: 'txt',
      paged,
      totalChars: parsed.totalChars,
    }
  }
  const rel = typeof relPath === 'string' && relPath !== '' ? relPath.replace(/\\/g, '/') : basename(absolute)
  const parsed = await parseBookFull(absolute, rel)
  // mobi/azw3/epub 恒为只读，分章不需要额外许可；txt 只有明确要求（电子书分区）才分章
  const paged = isEbookName(absolute) ? parsed.paged === true : (options && options.paged === true && parsed.paged === true)
  const text = paged ? '' : parsed.chapters.map((chapter) => chapter.blocks.join('\n')).join('\n\n')
  return {
    text,
    encoding: 'utf-8',
    size,
    mtime: info ? info.mtimeMs : undefined,
    kind: parsed.kind,
    paged,
    totalChars: parsed.totalChars,
  }
}

/** 给 /ebook-asset 用：取内嵌图片。name 只认文件名，绝不允许 ../。 */
export function ebookAssetPath(absolute, name) {
  const clean = String(name || '').replace(/\\/g, '/')
  if (clean === '' || clean.includes('/') || clean.includes('..') || clean.startsWith('.')) return null
  // 指向独立资源目录（不是解析器工作目录）—— 后者已被 destroy 清空。
  return join(assetDirOf(absolute), basename(clean))
}

function coverMimeOf(extOrPath) {
  const e = String(extOrPath || '').toLowerCase()
  if (e.endsWith('.png')) return 'image/png'
  if (e.endsWith('.webp')) return 'image/webp'
  if (e.endsWith('.gif')) return 'image/gif'
  if (e.endsWith('.svg')) return 'image/svg+xml'
  if (e.endsWith('.bmp')) return 'image/bmp'
  return 'image/jpeg'
}

function coverExtFromMime(mime, fallbackPath) {
  const m = String(mime || '').toLowerCase()
  if (m.includes('png')) return '.png'
  if (m.includes('webp')) return '.webp'
  if (m.includes('gif')) return '.gif'
  if (m.includes('svg')) return '.svg'
  if (m.includes('bmp')) return '.bmp'
  if (m.includes('jpeg') || m.includes('jpg')) return '.jpg'
  const ext = extname(String(fallbackPath || '')).toLowerCase()
  if (/\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(ext)) return ext
  return '.jpg'
}

/** 轻量提取 EPUB 封面（只解 OPF 与单张封面图，不解析整本正文）。 */
async function extractEpubCoverData(absolute) {
  const buf = await readFile(absolute)
  const { map, readEntry } = openZipEntries(buf)
  const findEntry = (p) => {
    if (!p) return null
    if (map.has(p)) return map.get(p)
    const lower = p.toLowerCase()
    for (const [k, v] of map) { if (k.toLowerCase() === lower) return v }
    return null
  }
  const containerEntry = findEntry('META-INF/container.xml')
  const containerBuf = containerEntry ? readEntry(containerEntry) : null
  if (containerBuf) {
    const rootfileMatch = /<rootfile\b[^>]*full-path\s*=\s*["']([^"']+)["']/i.exec(containerBuf.toString('utf8'))
    if (rootfileMatch) {
      const opfPath = decodeEntities(rootfileMatch[1]).replace(/^\/+/, '')
      const opfEntry = findEntry(opfPath)
      const opfBuf = opfEntry ? readEntry(opfEntry) : null
      if (opfBuf) {
        const opfXml = opfBuf.toString('utf8')
        const opfDir = posix.dirname(opfPath)
        const manifest = new Map()
        const itemRe = /<item\b[^>]*>/gi
        let m
        while ((m = itemRe.exec(opfXml)) !== null) {
          const attrs = parseXmlAttrs(m[0])
          if (attrs.id && attrs.href) {
            manifest.set(attrs.id, {
              id: attrs.id,
              path: resolveZipPath(opfDir, attrs.href),
              mediaType: attrs['media-type'] || '',
              properties: attrs.properties || '',
            })
          }
        }
        let target = null
        // 1. EPUB3 标准：properties="cover-image"
        for (const it of manifest.values()) {
          if (it.properties.split(/\s+/).includes('cover-image')) { target = it; break }
        }
        // 2. EPUB2 标准：<meta name="cover" content="item-id"/>
        if (!target) {
          const metaRe = /<meta\b[^>]*>/gi
          while ((m = metaRe.exec(opfXml)) !== null) {
            const attrs = parseXmlAttrs(m[0])
            if (String(attrs.name || '').toLowerCase() === 'cover' && attrs.content) {
              const found = manifest.get(attrs.content)
              if (found && /^image\//i.test(found.mediaType)) { target = found; break }
            }
          }
        }
        // 3. 常见启发式：manifest 中 id 或文件名包含 cover 的图片
        if (!target) {
          for (const it of manifest.values()) {
            if (/^image\//i.test(it.mediaType) && /cover/i.test(it.id + ' ' + it.path)) {
              target = it
              break
            }
          }
        }
        if (target) {
          const entry = findEntry(target.path)
          const data = entry ? readEntry(entry) : null
          if (data && data.length > 0) {
            const mime = /^image\//i.test(target.mediaType) ? target.mediaType : coverMimeOf(target.path)
            return { data, mime, ext: coverExtFromMime(mime, target.path) }
          }
        }
      }
    }
  }
  // 4. 兜底：直接在 ZIP 里找路径含 cover 的图片文件
  for (const [k, entry] of map) {
    if (/cover/i.test(k) && /\.(jpe?g|png|webp|gif)$/i.test(k)) {
      const data = readEntry(entry)
      if (data && data.length > 0) {
        const mime = coverMimeOf(k)
        return { data, mime, ext: coverExtFromMime(mime, k) }
      }
    }
  }
  return null
}

/** 提取 MOBI / AZW3 封面图（不遍历章节，只取封面）。 */
async function extractMobiCoverData(absolute, coverDir) {
  const mod = await loadParser()
  const lower = absolute.toLowerCase()
  const isKf8 = lower.endsWith('.azw3') || lower.endsWith('.azw')
  const tmpDir = join(coverDir, '_cover_tmp')
  await mkdir(tmpDir, { recursive: true })
  const book = isKf8
    ? await mod.initKf8File(absolute, { resourceSaveDir: tmpDir })
    : await mod.initMobiFile(absolute, { resourceSaveDir: tmpDir })
  try {
    const coverPath = typeof book.getCoverImage === 'function' ? book.getCoverImage() : ''
    if (typeof coverPath !== 'string' || coverPath === '') return null
    const data = await readFile(coverPath)
    if (!data || data.length === 0) return null
    const mime = coverMimeOf(coverPath)
    return { data, mime, ext: coverExtFromMime(mime, coverPath) }
  } catch {
    return null
  } finally {
    try { book.destroy() } catch { /* 忽略 */ }
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {})
  }
}

/**
 * 提取电子书封面并持久化缓存到独立封面目录（ebook-covers/，不与解析资源池共用 LRU）；
 * 支持 .epub / .mobi / .azw3 / .azw；无封面返回 null（同样缓存结果避免反复解析）。
 */
export async function extractEbookCover(absolute) {
  if (!isEbookName(absolute)) return null
  let info
  try {
    info = await stat(absolute)
  } catch {
    return null
  }
  if (!info.isFile() || info.size > EBOOK_MAX_BYTES) return null
  const dir = coverDirOf(absolute)
  const metaFile = join(dir, 'cover.meta.json')
  const cacheKey = `${info.mtimeMs}:${info.size}`
  try {
    const rawMeta = JSON.parse(await readFile(metaFile, 'utf8'))
    if (rawMeta && rawMeta.key === cacheKey) {
      if (!rawMeta.file) return null
      const cached = await readFile(join(dir, basename(rawMeta.file)))
      if (cached && cached.length > 0) {
        return { data: cached, mime: rawMeta.mime || coverMimeOf(rawMeta.file) }
      }
    }
  } catch {
    /* 缓存未命中 */
  }
  await mkdir(dir, { recursive: true })
  void pruneCoverCache(basename(dir))
  let extracted = null
  try {
    if (absolute.toLowerCase().endsWith('.epub')) {
      extracted = await extractEpubCoverData(absolute)
    } else {
      extracted = await extractMobiCoverData(absolute, dir)
    }
  } catch {
    extracted = null
  }
  if (!extracted || !extracted.data || extracted.data.length === 0) {
    try { await writeFile(metaFile, JSON.stringify({ key: cacheKey, file: '', mime: '' })) } catch { /* 忽略 */ }
    return null
  }
  const coverName = 'cover' + (extracted.ext || '.jpg')
  try {
    await writeFile(join(dir, coverName), extracted.data)
    await writeFile(metaFile, JSON.stringify({ key: cacheKey, file: coverName, mime: extracted.mime }))
  } catch {
    /* 写缓存失败不影响当次返回 */
  }
  return { data: extracted.data, mime: extracted.mime }
}

// ─────────────────────────────────────────────────────────────────────────────
// 六、PDF 文本提取（优先可选 pdfjs-dist，内置零依赖纯 Node 流解压 + ToUnicode CMap）
// ─────────────────────────────────────────────────────────────────────────────

function hexToUtf16(hex) {
  const clean = String(hex || '').replace(/\s+/g, '')
  if (clean.length === 0) return ''
  if (clean.length === 2) {
    const code = Number.parseInt(clean, 16)
    return Number.isNaN(code) ? '' : String.fromCharCode(code)
  }
  let out = ''
  for (let i = 0; i + 3 < clean.length; i += 4) {
    const code = Number.parseInt(clean.slice(i, i + 4), 16)
    if (!Number.isNaN(code) && code > 0) out += String.fromCharCode(code)
  }
  return out
}

function parseCMapTable(cmapText, map) {
  const bfcharRe = /beginbfchar([\s\S]*?)endbfchar/g
  let m
  while ((m = bfcharRe.exec(cmapText)) !== null) {
    const pairRe = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g
    let p
    while ((p = pairRe.exec(m[1])) !== null) {
      const dst = hexToUtf16(p[2])
      if (dst) map.set(p[1].toUpperCase(), dst)
    }
  }
  const bfrangeRe = /beginbfrange([\s\S]*?)endbfrange/g
  while ((m = bfrangeRe.exec(cmapText)) !== null) {
    const lineRe = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]+)>|\[([^\]]+)\])/g
    let r
    while ((r = lineRe.exec(m[1])) !== null) {
      const start = Number.parseInt(r[1], 16)
      const end = Number.parseInt(r[2], 16)
      const padLen = r[1].length
      if (Number.isNaN(start) || Number.isNaN(end) || end - start > 4096) continue
      if (r[3]) {
        let dstStart = Number.parseInt(r[3], 16)
        for (let code = start; code <= end; code += 1, dstStart += 1) {
          const k = code.toString(16).toUpperCase().padStart(padLen, '0')
          map.set(k, String.fromCharCode(dstStart))
        }
      } else if (r[4]) {
        const arr = r[4].match(/<[0-9a-fA-F]+>/g) || []
        for (let i = 0; i < arr.length && start + i <= end; i += 1) {
          const k = (start + i).toString(16).toUpperCase().padStart(padLen, '0')
          const dst = hexToUtf16(arr[i].slice(1, -1))
          if (dst) map.set(k, dst)
        }
      }
    }
  }
}

function decodePdfLiteral(raw) {
  let out = ''
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]
    if (ch !== '\\') { out += ch; continue }
    i += 1
    if (i >= raw.length) break
    const n = raw[i]
    if (n === 'n') out += '\n'
    else if (n === 'r') out += '\r'
    else if (n === 't') out += '\t'
    else if (n === 'b') out += '\b'
    else if (n === 'f') out += '\f'
    else if (n === '(' || n === ')' || n === '\\') out += n
    else if (n === '\r' || n === '\n') {
      if (n === '\r' && raw[i + 1] === '\n') i += 1
    } else if (n >= '0' && n <= '7') {
      let oct = n
      if (raw[i + 1] >= '0' && raw[i + 1] <= '7') { oct += raw[++i] }
      if (raw[i + 1] >= '0' && raw[i + 1] <= '7') { oct += raw[++i] }
      out += String.fromCharCode(Number.parseInt(oct, 8))
    } else {
      out += n
    }
  }
  return out
}

function decodePdfHex(hex, cmap) {
  const clean = String(hex || '').replace(/\s+/g, '').toUpperCase()
  if (clean.length === 0) return ''
  if (clean.startsWith('FEFF')) return hexToUtf16(clean.slice(4))
  if (cmap && cmap.size > 0) {
    let out = ''
    let matched = 0
    for (let i = 0; i + 3 < clean.length; i += 4) {
      const k4 = clean.slice(i, i + 4)
      if (cmap.has(k4)) { out += cmap.get(k4); matched += 1 }
      else {
        const k2a = k4.slice(0, 2)
        const k2b = k4.slice(2, 4)
        if (cmap.has(k2a)) { out += cmap.get(k2a); matched += 1 }
        if (cmap.has(k2b)) { out += cmap.get(k2b); matched += 1 }
      }
    }
    if (matched > 0) return out
    let out2 = ''
    for (let i = 0; i + 1 < clean.length; i += 2) {
      const k2 = clean.slice(i, i + 2)
      if (cmap.has(k2)) out2 += cmap.get(k2)
    }
    if (out2 !== '') return out2
  }
  if (clean.length % 4 === 0) {
    let asciiScore = 0
    let cjkScore = 0
    let utf16 = ''
    for (let i = 0; i < clean.length; i += 4) {
      const code = Number.parseInt(clean.slice(i, i + 4), 16)
      if (code >= 0x4E00 && code <= 0x9FFF) cjkScore += 1
      if (code >= 0x20 && code <= 0x7E) asciiScore += 1
      if (code > 0) utf16 += String.fromCharCode(code)
    }
    if (cjkScore > 0 || (asciiScore > 0 && clean.startsWith('00'))) return utf16
  }
  let latin = ''
  for (let i = 0; i + 1 < clean.length; i += 2) {
    const code = Number.parseInt(clean.slice(i, i + 2), 16)
    if (code >= 0x20 && code !== 0x7F) latin += String.fromCharCode(code)
  }
  return latin
}

function extractTextFromPdfStream(streamText, cmap) {
  const parts = []
  const btRe = /BT([\s\S]*?)ET/g
  let bm
  while ((bm = btRe.exec(streamText)) !== null) {
    const block = bm[1]
    let buf = ''
    let i = 0
    while (i < block.length) {
      const ch = block[i]
      if (ch === '(') {
        let depth = 1
        let j = i + 1
        let raw = ''
        while (j < block.length && depth > 0) {
          if (block[j] === '\\' && j + 1 < block.length) {
            raw += block[j] + block[j + 1]
            j += 2
            continue
          }
          if (block[j] === '(') depth += 1
          else if (block[j] === ')') { depth -= 1; if (depth === 0) break }
          raw += block[j]
          j += 1
        }
        buf += decodePdfLiteral(raw)
        i = j + 1
        continue
      }
      if (ch === '<' && block[i + 1] !== '<') {
        const end = block.indexOf('>', i + 1)
        if (end > i) {
          buf += decodePdfHex(block.slice(i + 1, end), cmap)
          i = end + 1
          continue
        }
      }
      if (ch === 'T' && (block[i + 1] === 'd' || block[i + 1] === 'D' || block[i + 1] === '*')) {
        if (buf.length > 0 && !buf.endsWith('\n')) buf += '\n'
        i += 2
        continue
      }
      i += 1
    }
    const cleaned = buf.replace(/[ \t]+\n/g, '\n').trim()
    if (cleaned !== '') parts.push(cleaned)
  }
  return parts.join('\n')
}

async function extractPdfTextZeroDep(absolute) {
  const buf = await readFile(absolute)
  const rawLatin = buf.toString('latin1')
  const streams = []
  const cmap = new Map()
  const streamRe = /stream\r?\n/g
  let sm
  while ((sm = streamRe.exec(rawLatin)) !== null) {
    const start = sm.index + sm[0].length
    const end = rawLatin.indexOf('endstream', start)
    if (end <= start) break
    const dictSlice = rawLatin.slice(Math.max(0, sm.index - 400), sm.index)
    const isFlate = /\/FlateDecode\b/.test(dictSlice)
    const isImage = /\/Subtype\s*\/Image\b/.test(dictSlice)
    if (isImage) { streamRe.lastIndex = end + 9; continue }
    let chunk = buf.subarray(start, end)
    while (chunk.length > 0 && (chunk[chunk.length - 1] === 0x0A || chunk[chunk.length - 1] === 0x0D)) {
      chunk = chunk.subarray(0, chunk.length - 1)
    }
    let decoded = null
    if (isFlate) {
      try { decoded = inflateSync(chunk) } catch {
        try { decoded = inflateRawSync(chunk) } catch { decoded = null }
      }
    } else {
      decoded = chunk
    }
    if (decoded && decoded.length > 0) {
      const txt = decoded.toString('latin1')
      if (txt.includes('beginbfchar') || txt.includes('beginbfrange')) {
        parseCMapTable(txt, cmap)
      } else if (txt.includes('BT') && txt.includes('ET')) {
        streams.push(txt)
      }
    }
    streamRe.lastIndex = end + 9
  }
  const pageTexts = []
  for (const s of streams) {
    const t = extractTextFromPdfStream(s, cmap)
    if (t) pageTexts.push(t)
  }
  return pageTexts.join('\n\n')
}

async function parsePdf(absolute, relPath, bookTitle) {
  let fullText = ''
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const data = new Uint8Array(await readFile(absolute))
    const doc = await pdfjs.getDocument({ data, useSystemFonts: true }).promise
    const pages = []
    for (let p = 1; p <= doc.numPages; p += 1) {
      const page = await doc.getPage(p)
      const content = await page.getTextContent()
      let str = ''
      for (const it of (content.items || [])) {
        if (!it || typeof it.str !== 'string') continue
        const piece = it.str
        if (piece !== '' && str !== '' && !/[\s\n]$/.test(str) && !/^[\s\n]/.test(piece)) {
          if (/[A-Za-z0-9]$/.test(str) && /^[A-Za-z0-9]/.test(piece)) str += ' '
        }
        str += piece
        if (it.hasEOL) str += '\n'
      }
      if (str.trim()) pages.push(str.trim())
    }
    fullText = pages.join('\n\n')
  } catch {
    fullText = await extractPdfTextZeroDep(absolute)
  }
  const normalized = String(fullText || '')
    .replace(/\u0000/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  if (normalized.replace(/\s+/g, '').length < 16) {
    throw new Error('该 PDF 未检测到可提取的文字层（可能是纯扫描图片版），暂无法切换阅读版，请继续在原版 PDF 中阅读。')
  }
  const { chapters, totalChars, truncated } = splitTextChapters(normalized, 'txt')
  const mapped = chapters.map((chapter) => ({ ...chapter, id: `${relPath}#${chapter.id}` }))
  const toc = buildToc(mapped)
  return {
    kind: 'pdf',
    relPath,
    title: bookTitle,
    toc,
    chapters: mapped,
    totalChars,
    truncated,
    encoding: 'utf-8',
    errors: [],
  }
}

function titleOfName(name) {
  const at = String(name).lastIndexOf('.')
  return at > 0 ? String(name).slice(0, at) : String(name)
}
