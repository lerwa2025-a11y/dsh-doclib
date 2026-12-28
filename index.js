/**
 * dsh-notes 的 Host 半：/dsh-notes/vault/* —— 笔记库。
 *
 * 递归文件夹，直接读写磁盘上的 md / 文本 / 图片 / 电子书，不落副本。
 * 只在 Web 服务存在时挂路由，headless 组合不受影响。
 *
 * ⚠️ 便签数据路由（/dsh-notes/data）与 store.js 已于 2026-11-04 整体移除。
 */
import { spawn } from 'node:child_process'
import { createReadStream, watch } from 'node:fs'
import { copyFile, mkdir, readFile, stat } from 'node:fs/promises'
import { basename, dirname, extname, join, resolve, sep } from 'node:path'
import { mergeSettings, readSettings } from './reader-settings.js'
import { cleanTempFiles } from './store.js'
import { runPowerShellDialog } from './win-dialog-process.js'
import { parseBook, readEbookAsText, readEbookChapter, isEbookName, ebookAssetPath, extractEbookCover } from './ebook.js'
import { clearBinding, getBinding, pruneBindingsTo, setBinding, unbindSessionEverywhere } from './studio-binding.js'
import { copyStatuses, listCopyDocs } from './copy-desk.js'
import {
  addSettingKind,
  addSettingEntry,
  addWriteChapter,
  addCharacter,
  addWriteVolume,
  attachWriteChapterBody,
  createWriteProject,
  deleteCharacter,
  deleteSettingKind,
  deleteSettingEntry,
  deleteWriteChapter,
  deleteWriteVolume,
  listWriteProjects,
  readWriteProject,
  renameCharacter,
  renameSettingKind,
  renameSettingEntry,
  renameWriteChapter,
  renameWriteProject,
  renameWriteVolume,
  setCharacterRole,
} from './write-desk.js'
import { readTail, waitReply } from './ai-edit.js'
import { readHistory } from './history.js'
import { deleteExpert, importGlobalSkill, importLocalSkill, inspectLocalSkillPath, isTrashSkillEntry, deleteBoardDiskSkill, listBoardDiskSkills, listExperts, listPatchBackups, pickLocalSkillFolder, removeImportedSkill, resetBoardToDefault, resolveWorkshopSkills, restoreBoardDiskSkill, restorePatchBackup, saveBoardDiskSkill, saveExpert } from './write-experts.js'
import { abortSession, awaitReply, closeSession, currentModel, getWorkbenchFocusSnapshot, modelCatalog, openSession, resolvePetChatContext, selectModel, sendToSession, sessionState, isSessionArchived, startArchiveWatcher, updateWorkbenchFocus, warmSession } from './studio-session.js'
import { LIBRARY_NAMES, SCRATCH_DIR, ensureLibraries, ensureScratchDirs, insideLibraries, insideScratch, listLibraries, requireInside, requireInsideScratch, treeOf } from './libraries.js'
import { MATERIAL_GROUPS, MATERIAL_NOTE_GROUP, ensureMaterialGroups, groupOfName, isMaterialGroupName, migrateMaterialGroups } from './material-groups.js'
import { shapeCatalog } from './skills-list.js'
import {
  clearOrder,
  copyEntryToClipboard,
  deleteToTrash,
  pasteImageFromClipboard,
  emptyTrashDir,
  getRoot,
  exportEbookNotesToMarkdown,
  listSnapshots,
  listTrash,
  listTree,
  makeDir,
  mimeOf,
  moveEntry,
  readEbookNotes,
  writeEbookNotes,
  newFile,
  openInExplorer,
  openWithSystem,
  isPlayableName,
  readBinary,
  resolveMediaFile,
  readSnapshot,
  readText,
  renameEntry,
  restoreFromTrash,
  restoreSnapshot,
  searchTree,
  setOrder,
  setRoot,
  snapshotFile,
  safeResolve,
  writeBinary,
  writeText,
} from './vault.js'
import {
  activateVaultPetModel,
  appendStickyNote,
  captureDesktopContext,
  closePet,
  deleteCustomPet3DModel,
  getPetHotkeys,
  getPetStatus,
  importPet3DModel,
  importPetModelToVault,
  launchPet,
  pickLocalPetModel,
  readActivePetModel,
  readPet2DFile,
  readPetAsset,
  readStickyNotes,
  renderModelThumbnail,
  restorePetIfEnabled,
  saveCustomPetModel,
  savePetHotkeys,
  saveStickyNote,
  selectPetModel,
  setPetAutoOpen,
  setPetRole,
} from './pet-host.js'
import {
  deleteXiaomiCustomVoice,
  exportSpeechToVault,
  prepareSpeakableText,
  readPublicSpeechSettings,
  readSpeechAudioAsset,
  registerDshAsrProviders,
  saveXiaomiCustomVoice,
  setSpeechHostContext,
  splitTextSegments,
  synthesizeSpeech,
  transcribeSpeechUnified,
  writeSpeechSettings,
} from './speech-host.js'

/*
 * 请求体上限（2026-12-29 对齐）：二进制写入上限是 20MB（见 vault.js 的 BINARY_MAX_BYTES），
 * 经过 base64 编码后约 26.7MB，加上 JSON 包装给到 28MB；同时文本单文件上限 5MB
 * （TEXT_MAX_BYTES）也会在 readBody 之后按业务规则校验。
 */
const BODY_LIMIT = 28 * 1024 * 1024
const VAULT_PREFIX = '/dsh-notes/vault'

function sendJson(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  res.end(body)
}

/** 只接受同源请求：库里的读写只对同一个页面有意义。 */
function sameOrigin(req) {
  const origin = req.headers.origin
  if (typeof origin !== 'string' || origin === '') return true
  const host = req.headers.host
  if (typeof host !== 'string') return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

/**
 * 「插件只读写三个库」这条规矩的唯一执行点。
 *
 * 所有涉及库内具体路径的读写都先过这一道。拒绝：
 *   · 空串（库根本身，是聚合视图，不是可读写的目标）
 *   · 库根下的 agents.md / 日记 / 散落文件
 *   · .trash / .snapshots / .agents 插件状态目录
 *   · 任何含 .. 的路径（防穿越 —— 这条实测漏过，已修）
 *
 * 抛出的错误由路由的 catch 转成 400（内部异常转成 500），客户端能看到原因。
 */
function assertInLibrary(rel, what) {
  const normalized = requireInside(rel, what)
  if (normalized === '') throw new Error((what || '路径') + '不能是库根本身')
  return normalized
}

function assertInLibraryOrScratch(rel, what) {
  if (insideScratch(rel)) return requireInsideScratch(rel, what)
  return assertInLibrary(rel, what)
}

/** 移动的目标目录：允许落在某个库的根（如「素材」），但不允许是库根。 */
function assertTargetDir(rel, what) {
  const normalized = requireInside(rel, what)
  if (normalized === '') throw new Error((what || '目标') + '不能是库根本身')
  return normalized
}

/**
 * 新建文件时按扩展名自动归到 素材\<分类>\ 下（2026-11-22 大王要求）。
 *
 * 只在「父目录正好是 素材 本身」这一层重定向：
 *   · 素材\新文件.md          → 素材\笔记\新文件.md
 *   · 素材\clip.mp4           → 素材\视频\clip.mp4
 *   · 素材\笔记\新文件.md     → 不动（已经在分类里，尊重用户的显式选择）
 *   · 素材\图片\人物\a.png    → 不动（分类内的子目录也是用户的显式选择）
 *
 * 不重定向文件夹（mkdir）：分组是给「东西」分的，文件夹想放哪就放哪。
 */
function routeNewFileIntoGroup(rel) {
  const text = typeof rel === 'string' ? rel : ''
  const parts = text.split('/').filter((part) => part !== '')
  if (parts.length !== 2 || parts[0] !== '素材') return text
  const group = groupOfName(parts[1])
  if (!isMaterialGroupName(group)) return text
  return '素材/' + group + '/' + parts[1]
}

/** 把字节上限写成给人看的形式（报错文案用实际上限，别再写死数字）。 */
function formatLimit(bytes) {
  if (bytes >= 1024 * 1024 && bytes % (1024 * 1024) === 0) return (bytes / (1024 * 1024)) + 'MB'
  if (bytes >= 1024 && bytes % 1024 === 0) return (bytes / 1024) + 'KB'
  return bytes + ' 字节'
}

async function readBody(req, limitBytes) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    total += chunk.length
    if (total > limitBytes) throw new Error('请求体超过 ' + formatLimit(limitBytes) + ' 上限')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/*
 * 业务错误的消息前缀（2026-12-14 抽成常量）：
 * humanizeError 用它判断「这句话可以直接给人看」。
 */
const BUSINESS_MESSAGE = /^(目标|不能|路径|名称|非法|目录|文件|内容|缺少|单条|请求体|同名|拒绝|权限|内置|未找到|找不到|没有|无法|不支持|暂不支持|只能|已存在|不是|这个|工作台|电子书|音视频|绑定|分类|人物|书名|卷名|章名|「)/

/** 业务层「暗号错误」→ 用户可读文案。 */
const KNOWN_CODES = {
    'no-workspace': '还没有设置工作区目录，请先在顶栏选择文件夹。',
    'no-session': '当前没有可用会话，请稍后再试。',
    'no-session-controller': '当前环境缺少会话控制服务。',
    'no-session-query': '当前环境缺少会话查询服务。',
    'no-llm-service': '当前环境缺少模型目录服务。',
    'no-workspace-registry': '当前环境缺少工作区注册服务。',
    'session-create-failed': '新建会话失败，请稍后重试。',
    'session/not-found': '找不到对应会话，可能已被归档或删除。',
    'session/unavailable': '会话当前不可用，请新建会话或稍后重试。',
    'abort-unsupported': '当前 DSH 版本暂不支持直接中断该会话。',
    'empty-text': '发送内容不能为空。',
    'timeout': '等待回复超时，请稍后再试。',
    'clipboard-busy': '系统剪贴板正被其它程序占用，请稍后再试。',
    'clipboard-unsupported': '当前操作系统暂不支持直接复制文件到系统剪贴板。',
}

/**
 * 把 Node 的系统错误翻译成能看懂的话。
 * 否则用户只会看到 ENOENT: no such file or directory, open '...' 这种天书。
 */
function humanizeError(error) {
  if (!error) return '未知错误'
  const message = typeof error.message === 'string' ? error.message : ''
  if (message.includes('外部程序修改')) return message
  if (BUSINESS_MESSAGE.test(message)) return message
  if (Object.prototype.hasOwnProperty.call(KNOWN_CODES, message)) return KNOWN_CODES[message]
  const code = error.code || ''
  const where = error.path ? `（${error.path}）` : ''
  switch (code) {
    case 'ENOENT':
      return `找不到这个文件或文件夹${where}。可能刚被删除或改名了，点「刷新」再看一次。`
    case 'EEXIST':
      return `同名文件或文件夹已经存在${where}。换个名字再试。`
    case 'EACCES':
    case 'EPERM':
      return `没有权限操作${where}。可能是只读文件，或文件正被其它程序占用。`
    case 'ENOTDIR':
      return `路径里有一段不是文件夹${where}。`
    case 'EISDIR':
      return `这是一个文件夹，不能当文件来读写${where}。`
    case 'ENOTEMPTY':
      return `文件夹不是空的，无法直接操作${where}。`
    case 'EXDEV':
      return `不支持跨磁盘直接移动${where}。`
    case 'EINVAL':
      return `路径或参数不合法${where}。`
    case 'ENAMETOOLONG':
      return `文件名或路径过长${where}，请改短一点再试。`
    case 'EROFS':
      return `目标位置为只读文件系统，无法写入${where}。`
    case 'EIO':
      return `磁盘读写发生 I/O 错误${where}，请检查磁盘状态。`
    case 'ENOSPC':
      return '磁盘空间不足，保存失败。'
    case 'EBUSY':
      return `文件正被其它程序占用${where}，关掉那个程序再试。`
    case 'EMFILE':
    case 'ENFILE':
      return '打开的文件太多了，稍后再试。'
  }
  if (error instanceof SyntaxError && /JSON|Unexpected token|Unexpected end/i.test(message)) {
    return '请求数据格式有误，无法解析。'
  }
  if (error instanceof ReferenceError || error instanceof TypeError || error instanceof RangeError || /is not defined|Cannot read properties|is not a function/i.test(message)) {
    return `插件内部执行异常（${message}），请重启 DSH 或检查插件版本。`
  }
  return message || String(error)
}

/**
 * 错误分层（2026-12-14）：业务错误回 400；程序自己的异常回 500。
 *   - 插件各模块的业务校验（路径不对、文件冲突、请求体超限…）抛的是普通 Error 或带 code 的文件系统错误 → 400；
 *   - TypeError / ReferenceError / RangeError 说明代码没预料到这种输入 → 500，前端据此知道是插件内部问题；
 *   - 请求 JSON 解析失败（SyntaxError）属于客户端问题 → 400。
 * 需要更细的状态码时，抛出的错误上挂 statusCode 即可（400–599 之间）。
 */
function statusOfError(error) {
  if (error && typeof error.statusCode === 'number' && error.statusCode >= 400 && error.statusCode < 600) return error.statusCode
  if (error instanceof ReferenceError || error instanceof TypeError || error instanceof RangeError) return 500
  if (error instanceof SyntaxError) return 400
  if (error instanceof Error) return 400
  return 500
}

/**
 * 给 listTree 扫出来的节点路径统一加前缀（库名 / 暂存目录），子目录递归处理。
 * 2026-12-14：原先是 /copy-tree、/tree、/scratch-tree、/archive-dirs 各写了一份一模一样的 prefix。
 */
function prefixTreePaths(nodes, prefix) {
  if (!Array.isArray(nodes)) return []
  return nodes.map((node) => ({
    ...node,
    path: prefix + '/' + node.path,
    children: node.type === 'dir' ? prefixTreePaths(node.children, prefix) : node.children,
  }))
}

/**
 * 界面是「资料库」页，只有笔记库一个视图（便签分页已移除）。
 */
export function apply(ctx) {
  void cleanTempFiles()
  startArchiveWatcher(ctx, (sid) => unbindSessionEverywhere(sid))
  setSpeechHostContext(ctx)
  registerDshAsrProviders(ctx)
  if (typeof ctx.on === 'function') {
    ctx.on('dispose', () => { try { closePet() } catch {} })
  }
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => {
      let disposed = false
      const timer = setTimeout(() => {
        if (!disposed) void restorePetIfEnabled(webCtx)
      }, 800)
      return () => {
        disposed = true
        clearTimeout(timer)
      }
    })

    // ── 笔记库路由（前缀匹配，路径含 /dsh-notes/vault/…）──────────────────
    webCtx.effect(
      () =>
        webCtx.webServer.register({
          kind: 'prefix',
          path: VAULT_PREFIX,
          handler: async (req, res) => {
            try {
              if (!sameOrigin(req)) {
                sendJson(res, 403, { error: '跨站请求已拒绝' })
                return
              }
              const url = new URL(req.url || '/', 'http://x')
              const route = url.pathname.replace(/^\/dsh-notes\/vault/, '')
              const query = url.searchParams
              const root = await getRoot()
              /*
               * 三个固定库（素材\ 文案\ 写作\）是这套数据模型的地基：
               * 插件只读写这三个库里面，库根下的其他东西一律不碰。
               * 每次请求顺手 ensure 一次（内部按库根缓存校验结果，TTL 内不重复 stat），
               * 这样任何入口都不会遇到「库还不存在」的分支。
               */
              if (typeof root === 'string' && root !== '') {
                try { await ensureLibraries(root) } catch { /* 库建不出来不该让整个请求挂掉 */ }
                /*
                 * 素材库的五个类型分组（2026-11-22 大王要求）：
                 * 视频 \ 音频 \ 图片 \ 笔记 \ 电子书。
                 * 和三个库一样「每次请求顺手 ensure 一次」，这样任何入口都不会
                 * 遇到「分类还不存在」的分支。ensureMaterialGroups 内部按库根去重，
                 * 同一次进程里每个库根只 stat 一轮。
                 */
                try { await ensureMaterialGroups(root) } catch { /* 同上 */ }
              }

              // 目录变更监听器：新增/删改文件时自动递增版本号，供前端轻量轮询无感刷新目录
              if (route === '/rev' && req.method === 'GET') {
                if (typeof root === 'string' && root !== '') ensureVaultWatcher(root)
                sendJson(res, 200, { rev: vaultRev })
                return
              }

              // 库根目录的读取与设置（不要求已设置）
              /*
               * /root 是 /（返回 {root}）的别名。
               * 客户端（工作台选择器、回收站板块）一直调 /root，但这里是前缀路由，
               * 只认 '' 和 '/' —— 于是那两处拿到 404、库根变成空串，
               * 拿空 cwd 去建会话就是 `mkdir ''` 那个报错。两边都认最省事。
               */
              if (route === '' || route === '/' || route === '/root') {
                if (req.method === 'GET') {
                  sendJson(res, 200, { root })
                  return
                }
                if (req.method === 'POST') {
                  const body = JSON.parse(await readBody(req, BODY_LIMIT))
                  const nextRoot = await setRoot(body.root)
                  if (typeof nextRoot === 'string' && nextRoot !== '') {
                    try { await ensureLibraries(nextRoot) } catch {}
                    try { await ensureMaterialGroups(nextRoot) } catch {}
                  }
                  /*
                   * 换库根后清掉不指向新根的旧绑定（2026-11-29 大王批准）。
                   * 绑定表按绝对路径当 key，不清就只增不减；换回旧目录时沉睡的绑定
                   * 还会突然对号入座，接上早已断掉的会话。
                   */
                  /* 保留各工作区各自的绑定与历史桶，方便切回同一工作区时找回原有会话 */
                  /* recent / copyRecent 记的是相对路径，换库后点开就是 404，一并清掉 */
                  try {
                    await mergeSettings({ recent: [], copyRecent: [] })
                  } catch {
                    /* 同上 */
                  }
                  /* 自定义排序记的也是相对路径 + 库名，换库后静默失效，清掉回到名称排序 */
                  try {
                    await clearOrder('')
                  } catch {
                    /* 同上 */
                  }
                  sendJson(res, 200, { ok: true, root: nextRoot })
                  return
                }
              }

              /*
               * 工作台用的预设 id。
               *
               * 为什么需要它：会话不认预设时，DSH 打开它是空白页、还要求先选工作区和模式。
               * 工作台会话理应「已经属于资料库工作区 + 已经定了模式」，所以建会话时把预设带上。
               * 优先用配置里显式给的；没有就取注册表里排第一的那个（与「默认」同序）。
               */
              if (route === '/studio-preset' && req.method === 'GET') {
                let presets = []
                try {
                  const registry = typeof webCtx.get === 'function' ? webCtx.get('agentPresets') : undefined
                  if (registry && typeof registry.list === 'function') {
                    const rows = await registry.list()
                    presets = (Array.isArray(rows) ? rows : [])
                      .filter((row) => row && typeof row.id === 'string' && row.id !== '')
                      .map((row) => ({ id: row.id, name: typeof row.name === 'string' ? row.name : row.id }))
                  }
                } catch {
                  /* 拿不到预设不影响发消息，客户端会退化成不带预设 */
                }

                /*
                 * 按板块挑预设（2026-11-18）：
                 *   文案台 → copy-assistant（专注短稿：标题、推广、单段改写）
                 *   写作台 → write-assistant（专注长文：结构、人物、伏笔）
                 * 找不到就退回第一个，保持旧行为。
                 */
                const BOARD_PRESET = {
                  copy: 'material-assistant',
                  write: 'write-assistant',
                  vault: 'material-assistant',
                }
                const board = typeof query.get === 'function' ? (query.get('board') || '') : ''
                const wanted = typeof board === 'string' && BOARD_PRESET[board] ? BOARD_PRESET[board] : ''
                let preset = ''
                let matched = false
                if (wanted !== '' && presets.some((row) => row.id === wanted)) {
                  preset = wanted
                  matched = true
                } else if (presets.length > 0) {
                  preset = presets[0].id
                }
                sendJson(res, 200, { preset, presets, wanted, matched })
                return
              }

              /*
               * 工作台 ↔ 会话绑定。
               *
               * 放在库根守卫之前：绑定不依赖笔记库本身能不能读，
               * 库根只是它存的一个键，坏了也不该连绑定都读不出来。
               */
              if (route === '/studio-binding') {
                if (req.method === 'GET') {
                  const key = query.get('root') || ''
                  const info = await getBinding(key)
                  let sessionId = info.sessionId
                  if (sessionId !== '' && isSessionArchived(sessionId)) {
                    sessionId = ''
                    void clearBinding(key).catch(() => {})
                  }
                  const history = (Array.isArray(info.history) ? info.history : [])
                    .map((item) => ({ ...item, archived: isSessionArchived(item.sessionId) }))
                  sendJson(res, 200, { root: info.root, sessionId, history })
                  return
                }
                if (req.method === 'POST') {
                  const body = JSON.parse(await readBody(req, BODY_LIMIT))
                  if (body && body.sessionId === '') {
                    sendJson(res, 200, { ok: true, ...(await clearBinding(body.root)) })
                  } else {
                    sendJson(res, 200, {
                      ok: true,
                      ...(await setBinding(body && body.root, body && body.sessionId, {
                        title: body && typeof body.title === 'string' ? body.title : '',
                      })),
                    })
                  }
                  return
                }
              }

              // ── 桌面 3D 悬浮宠物（静态页 / 状态 / 启动 / 模型换皮，不依赖库根） ──
              if (route === '/pet-ui' && req.method === 'GET') {
                const asset = await readPetAsset('pet-ui.html')
                res.writeHead(200, {
                  'content-type': asset.contentType,
                  'content-length': asset.buffer.length,
                  'cache-control': 'no-store',
                })
                res.end(asset.buffer)
                return
              }
              if (route.startsWith('/pet-asset/') && req.method === 'GET') {
                const asset = await readPetAsset(route.slice('/pet-asset/'.length))
                res.writeHead(200, {
                  'content-type': asset.contentType,
                  'content-length': asset.buffer.length,
                  'cache-control': 'public, max-age=3600',
                })
                res.end(asset.buffer)
                return
              }
              if (route === '/pet-status' && req.method === 'GET') {
                sendJson(res, 200, await getPetStatus(root || undefined))
                return
              }
              if (route === '/pet-hotkeys') {
                if (req.method === 'GET') {
                  sendJson(res, 200, await getPetHotkeys())
                  return
                }
                if (req.method === 'POST') {
                  const body = JSON.parse(await readBody(req, BODY_LIMIT))
                  sendJson(res, 200, await savePetHotkeys(body && body.hotkeys ? body.hotkeys : body))
                  return
                }
              }
              if (route === '/pet-role' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, await setPetRole({ role: body && body.role, writeProject: body && body.writeProject, root }))
                return
              }
              if (route === '/workbench-focus') {
                if (req.method === 'GET') {
                  sendJson(res, 200, getWorkbenchFocusSnapshot(root || ''))
                  return
                }
                if (req.method === 'POST') {
                  const body = JSON.parse(await readBody(req, BODY_LIMIT))
                  sendJson(res, 200, updateWorkbenchFocus({ ...(body || {}), root: root || '' }))
                  return
                }
              }

              if (route === '/pet-launch' && req.method === 'POST') {
                const launched = await launchPet(webCtx)
                sendJson(res, 200, { ...launched, ...(await getPetStatus(root || undefined)) })
                return
              }
              if (route === '/pet-close' && req.method === 'POST') {
                await setPetAutoOpen(false).catch(() => {})
                closePet()
                sendJson(res, 200, await getPetStatus(root || undefined))
                return
              }
              if (route === '/pet-model' && req.method === 'GET') {
                const model = await readActivePetModel(query.get('role') || '', root || undefined)
                res.writeHead(200, {
                  'content-type': model.contentType,
                  'content-length': model.buffer.length,
                  'x-pet-model-ext': model.ext,
                  'cache-control': 'no-store',
                })
                res.end(model.buffer)
                return
              }
              if (route === '/pet-model-pick' && req.method === 'POST') {
                sendJson(res, 200, await pickLocalPetModel())
                return
              }
              if (route === '/pet-model-select' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, await selectPetModel(body && body.model, body && body.role, root))
                return
              }
              if (route === '/pet-model-upload' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, 96 * 1024 * 1024))
                sendJson(res, 200, await saveCustomPetModel({
                  filename: body && body.filename,
                  dataBase64: body && body.dataBase64,
                }))
                return
              }

              if (route === '/pet-2d-file' && req.method === 'GET') {
                const rel = query.get('path') || ''
                const asset = await readPet2DFile(root, rel)
                res.writeHead(200, {
                  'content-type': asset.contentType,
                  'content-length': asset.buffer.length,
                  'cache-control': 'public, max-age=3600',
                })
                res.end(asset.buffer)
                return
              }
              if (route === '/speech/settings') {
                if (req.method === 'GET') {
                  sendJson(res, 200, { ok: true, settings: await readPublicSpeechSettings(webCtx) })
                  return
                }
                if (req.method === 'POST') {
                  const body = JSON.parse(await readBody(req, BODY_LIMIT))
                  sendJson(res, 200, { ok: true, settings: await writeSpeechSettings(body, webCtx) })
                  return
                }
              }
              if (route === '/speech/segments' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                const clean = prepareSpeakableText(body && body.text, body && body.scope)
                const segments = splitTextSegments(clean, Number(body && body.maxChars) || 220)
                sendJson(res, 200, { ok: true, text: clean, segments })
                return
              }
              if (route === '/speech/custom-voice' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, await saveXiaomiCustomVoice(body || {}, webCtx))
                return
              }
              if (route === '/speech/custom-voice-delete' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, await deleteXiaomiCustomVoice(body && body.id, webCtx))
                return
              }
              if (route === '/speech/synthesize' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                const result = await synthesizeSpeech({
                  text: body && body.text,
                  provider: body && body.provider,
                  voice: body && body.voice,
                  voiceKey: body && body.voiceKey,
                  format: body && body.format === 'wav' ? 'wav' : 'mp3',
                  scope: body && body.scope,
                  override: body && body.override,
                  designPrompt: body && body.designPrompt,
                  cloneAudioBase64: body && body.cloneAudioBase64,
                  cloneMimeType: body && body.cloneMimeType,
                  instruction: body && body.instruction,
                  webCtx,
                })
                res.writeHead(200, {
                  'content-type': result.contentType,
                  'content-length': result.buffer.length,
                  'cache-control': 'no-store',
                })
                res.end(result.buffer)
                return
              }
              if (route.startsWith('/speech/audio/') && req.method === 'GET') {
                const fname = route.slice('/speech/audio/'.length)
                const asset = await readSpeechAudioAsset(fname)
                res.writeHead(200, {
                  'content-type': asset.contentType,
                  'content-length': asset.buffer.length,
                  'cache-control': 'public, max-age=86400',
                })
                res.end(asset.buffer)
                return
              }

              if (root === null) {
                sendJson(res, 409, { error: '还没有设置笔记库文件夹' })
                return
              }

              if (route === '/pet-model-import' && req.method === 'POST') {
                const raw = await readBody(req, BODY_LIMIT)
                const body = raw ? JSON.parse(raw) : {}
                const kind = body && body.kind
                if (kind === '3d-library' || kind === '3d') {
                  sendJson(res, 200, await importPet3DModel({ root }))
                } else {
                  sendJson(res, 200, await importPetModelToVault({ kind, root }))
                }
                return
              }
              if (route === '/pet-model-delete' && req.method === 'POST') {
                const raw = await readBody(req, BODY_LIMIT)
                const body = raw ? JSON.parse(raw) : {}
                sendJson(res, 200, await deleteCustomPet3DModel(body && body.model, root))
                return
              }
              if (route === '/pet-model-use-vault' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                const rel = assertInLibraryOrScratch(body && body.path, '3D模型路径')
                const st = await activateVaultPetModel(root, rel, body && body.role)
                if (body && body.launch === true && !st.running) {
                  await launchPet(webCtx)
                  sendJson(res, 200, await getPetStatus(root))
                  return
                }
                sendJson(res, 200, st)
                return
              }
              if (route === '/speech/export' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, await exportSpeechToVault(root, {
                  text: body && body.text,
                  title: body && body.title,
                  provider: body && body.provider,
                  voice: body && body.voice,
                  voiceKey: body && body.voiceKey,
                  format: body && body.format === 'wav' ? 'wav' : 'mp3',
                  webCtx,
                }))
                return
              }
              if (route === '/model-thumb' && req.method === 'GET') {
                const rawPath = String(query.get('path') || '').replaceAll('\\', '/').replace(/^\/+/, '')
                const rel = (rawPath.startsWith('preset/3d/') || rawPath.startsWith('custom/3d/'))
                  ? rawPath
                  : assertInLibraryOrScratch(rawPath, '3D模型路径')
                const force = query.get('refresh') === '1'
                const result = await renderModelThumbnail(root, rel, { force })
                if (!result || !result.supported || !result.buffer) {
                  res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' })
                  res.end(JSON.stringify({ error: 'unsupported model format' }))
                  return
                }
                res.writeHead(200, {
                  'content-type': 'image/png',
                  'content-length': result.buffer.length,
                  'cache-control': force ? 'no-store' : 'public, max-age=3600',
                })
                res.end(result.buffer)
                return
              }

              /*
               * 文案台：文案\ 下的稿件清单。
               *
               * 比走 /tree 好在：只回 md、只回第一层、每条带 状态/字数/修改时间，
               * 左栏直接用，不必在客户端再爬一遍树再自己算字数。
               * 状态只读 front-matter，没有就兜底「草稿」，绝不回写文件（需求 §3.5）。
               */
              /* 三个固定库的清单（左栏顶部用）。不依赖库根已设置。 */
              if (route === '/libraries' && req.method === 'GET') {
                sendJson(res, 200, await listLibraries(root))
                return
              }

              /*
               * 素材库一次性归档：把 素材\ 顶层的东西按类型搬进五个分类
               * （视频 / 音频 / 图片 / 笔记 / 电子书）。
               *
               * 为什么不放在请求路径上自动跑：用户以后自己建的文件夹不该被
               * 插件偷偷搬走。所以只在显式调用时跑一次，幂等（已经在分类里的不动）。
               * 迁移前请自己备份 —— 这条路由只搬「顶层条目」，不动分类内部结构。
               */
              if (route === '/material-migrate' && req.method === 'POST') {
                sendJson(res, 200, { ok: true, groups: MATERIAL_GROUPS, ...(await migrateMaterialGroups(root)) })
                return
              }

              /* 素材库分类清单（客户端要知道有哪几个分类、按什么顺序画）。 */
              if (route === '/material-groups' && req.method === 'GET') {
                sendJson(res, 200, { groups: MATERIAL_GROUPS, note: MATERIAL_NOTE_GROUP })
                return
              }

              /*
               * 文案台目录树（2026-11-18 新加）。
               *
               * 大王要求文案台左栏「完全照搬素材库」——可以新建文件/文件夹，
               * 要有真实的目录层级，而不是现在这种按状态分组的扁平列表。
               *
               * 复用素材库那套 treeOf，只把扫描范围换成「文案」一个库。
               * 返回结构与 /tree 完全一致，前端可以共用渲染逻辑。
               */
              if (route === '/pick-image' && req.method === 'POST') {
                const imgDir = join(resolve(root), '素材', '图片')
                await mkdir(imgDir, { recursive: true })
                const runPicker = async () => {
                  if (process.platform === 'win32') {
                    const ps = [
                      '[Console]::InputEncoding = [System.Text.Encoding]::UTF8',
                      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
                      'Add-Type -AssemblyName System.Windows.Forms',
                      '$d = New-Object System.Windows.Forms.OpenFileDialog',
                      'if ($env:DSH_PICK_DIR) { $d.InitialDirectory = $env:DSH_PICK_DIR }',
                      "$d.Filter = 'Images|*.png;*.jpg;*.jpeg;*.webp;*.gif;*.bmp;*.svg;*.avif|All|*.*'",
                      'if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($d.FileName) }',
                    ].join('; ')
                    const res = await runPowerShellDialog(ps, { env: { ...process.env, DSH_PICK_DIR: imgDir } })
                    return res.stdout
                  }
                  if (process.platform === 'darwin') {
                    return await new Promise((resolvePick, rejectPick) => {
                      const escaped = imgDir.replace(/"/g, '\\"')
                      const script = `POSIX path of (choose file with prompt "选择图片" default location (POSIX file "${escaped}") of type {"public.image"})`
                      const child = spawn('osascript', ['-e', script])
                      let out = ''
                      child.stdout.on('data', (chunk) => { out += String(chunk) })
                      child.on('error', rejectPick)
                      child.on('close', (code) => resolvePick(code === 0 ? out.trim() : ''))
                    })
                  }
                  return null
                }
                const picked = await runPicker()
                if (picked === null) {
                  sendJson(res, 200, { unsupported: true })
                  return
                }
                if (picked === '') {
                  sendJson(res, 200, { cancelled: true })
                  return
                }
                const absPicked = resolve(picked)
                const matRoot = join(resolve(root), '素材')
                if (absPicked.startsWith(matRoot + sep)) {
                  const rel = absPicked.slice(resolve(root).length + 1).split(sep).join('/')
                  sendJson(res, 200, { path: rel, name: basename(absPicked) })
                  return
                }
                const ext = extname(absPicked) || '.png'
                const base = basename(absPicked, ext) || 'image'
                const insertDir = join(imgDir, '插入图片')
                await mkdir(insertDir, { recursive: true })
                let destName = base + ext
                let idx = 1
                while (true) {
                  try {
                    await stat(join(insertDir, destName))
                    destName = `${base}-${idx++}${ext}`
                  } catch {
                    break
                  }
                }
                await copyFile(absPicked, join(insertDir, destName))
                sendJson(res, 200, { path: `素材/图片/插入图片/${destName}`, name: destName })
                return
              }

              if (route === '/copy-tree' && req.method === 'GET') {
                const explicit = query.get('sortBy') || ''
                const sortBy = explicit !== '' ? explicit : (await readSettings()).sortBy
                sendJson(res, 200, await treeOf(root, async (absolute, name) => {
                  const listed = await listTree(absolute, sortBy, name)
                  const FIXED_MATERIAL = new Set(['笔记', '电子书', '图片', '视频', '音频'])
                  const filtered = name === '素材' && Array.isArray(listed.tree)
                    ? listed.tree.filter((node) => node && node.type === 'dir' && FIXED_MATERIAL.has(node.name))
                    : listed.tree
                  return { tree: prefixTreePaths(filtered, name), truncated: listed.truncated === true }
                }, '文案'))
                return
              }

              if (route === '/copy-list' && req.method === 'GET') {
                const listed = await listCopyDocs(root)
                sendJson(res, 200, { ...listed, statuses: copyStatuses() })
                return
              }
              /*
               * 写作台：项目清单 / 单项目结构 / 新建项目。
               *
               * 存法照抄需求定案 §3.4：写作\项目名\ 下 项目.md 只放卷章结构与 order，
               * 正文独立在 正文\，设定在 人物\ 地点\ 情节线\。结构与正文分开，
               * 手改结构不碰正文、正文坏了不影响结构。
               *
               * 结构解析不出来时（没 项目.md、或格式不认识）退回「一个正文文件 = 一章」，
               * 界面永远有东西看，不假装项目是空的。
               */
              if (route === '/write-list' && req.method === 'GET') {
                sendJson(res, 200, await listWriteProjects(root))
                return
              }
              if (route === '/write-project' && req.method === 'GET') {
                sendJson(res, 200, await readWriteProject(root, query.get('path') || ''))
                return
              }
              if (route === '/write-new' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, { ok: true, ...(await createWriteProject(root, body && body.name)) })
                return
              }

              /*
               * 写作台的结构编辑（2026-11-18 大王要求）：
               *   项目改名 / 加卷 / 改卷名 / 加章 / 改章名
               *
               * 改名只动 项目.md 的「书名:」，**不改磁盘目录名** ——
               * 目录一动，正文里的相对链接、回收站记录、外部编辑器
               * 打开的标签全跟着变，风险远大于收益（大王选的方案）。
               *
               * 加章会真在 正文\ 建一个空 .md；加卷只改结构不建目录。
               */
              if (route === '/write-rename-project' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, {
                  ok: true,
                  ...(await renameWriteProject(root, body && body.path, body && body.name)),
                })
                return
              }
              if (route === '/write-add-volume' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, {
                  ok: true,
                  ...(await addWriteVolume(root, body && body.path, body && body.afterIndex, body && body.title)),
                })
                return
              }
              if (route === '/write-rename-volume' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, {
                  ok: true,
                  ...(await renameWriteVolume(root, body && body.path, body && body.index, body && body.name)),
                })
                return
              }
              if (route === '/write-add-chapter' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, {
                  ok: true,
                  ...(await addWriteChapter(root, body && body.path, body && body.volumeIndex, body && body.title)),
                })
                return
              }
              /*
               * 给「还没有正文文件」的章补一个空文件（2026-11-18 大王报障：
               * 新建项目的第一章是灰的、点不动）。点开即建，前端不必再判断。
               */
              if (route === '/write-attach-chapter' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, {
                  ok: true,
                  ...(await attachWriteChapterBody(
                    root,
                    body && body.path,
                    body && body.volumeIndex,
                    body && body.chapterIndex,
                  )),
                })
                return
              }
              if (route === '/write-rename-chapter' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, {
                  ok: true,
                  ...(await renameWriteChapter(
                    root,
                    body && body.path,
                    body && body.volumeIndex,
                    body && body.chapterIndex,
                    body && body.name,
                  )),
                })
                return
              }
              /*
               * 删卷 / 删章（2026-11-18 大王要求）。
               * 都走回收站（.trash\)，正文文件一起进去 —— 误删能找回。
               */
              if (route === '/write-del-volume' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, {
                  ok: true,
                  ...(await deleteWriteVolume(root, body && body.path, body && body.volumeIndex)),
                })
                return
              }
              if (route === '/write-del-chapter' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, {
                  ok: true,
                  ...(await deleteWriteChapter(
                    root,
                    body && body.path,
                    body && body.volumeIndex,
                    body && body.chapterIndex,
                  )),
                })
                return
              }
              /*
               * 设定：分类目录 + 条目文件（2026-11-24 大王改定：设定分组）。
               *
               * 2026-11-24 大王重做：设定是平铺单文件 设定\<分类>.md，
               * 固定三类（大纲 / 情节线 / 地图）在新建项目时铺好；可自建分类、
               * 可改名、可删。人物拆成独立板块（人物\<人名>.md，一人一篇），
               * 所以下面另外三条路由是给人物用的。
               */
              if (route === '/write-add-setting-kind' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, {
                  ok: true,
                  ...(await addSettingKind(root, body && body.path, body && body.kind)),
                })
                return
              }
              if (route === '/write-rename-setting-kind' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, {
                  ok: true,
                  ...(await renameSettingKind(root, body && body.path, body && body.from, body && body.to)),
                })
                return
              }
              if (route === '/write-del-setting-kind' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, {
                  ok: true,
                  ...(await deleteSettingKind(root, body && body.path, body && body.kind)),
                })
                return
              }
              /*
               * 固定设定组（2026-12-11 大王要求：加一组固定设定，是文件夹不是单个文件）。
               * 磁盘形态：设定\<组名>\<条目>.md。组本身固定不可删改，组里条目随便加。
               */
              if (route === '/write-add-setting-entry' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, {
                  ok: true,
                  ...(await addSettingEntry(root, body && body.path, body && body.group, body && body.title)),
                })
                return
              }
              if (route === '/write-rename-setting-entry' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, {
                  ok: true,
                  ...(await renameSettingEntry(root, body && body.path, body && body.group, body && body.from, body && body.to)),
                })
                return
              }
              if (route === '/write-del-setting-entry' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, {
                  ok: true,
                  ...(await deleteSettingEntry(root, body && body.path, body && body.group, body && body.name)),
                })
                return
              }
              if (route === '/write-add-character' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, {
                  ok: true,
                  ...(await addCharacter(root, body && body.path, body && body.title)),
                })
                return
              }
              if (route === '/write-rename-character' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, {
                  ok: true,
                  ...(await renameCharacter(root, body && body.path, body && body.from, body && body.to)),
                })
                return
              }
              if (route === '/write-set-character-role' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, await setCharacterRole(root, body && body.path, body && body.name, body && body.role))
                return
              }
              if (route === '/write-del-character' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, {
                  ok: true,
                  ...(await deleteCharacter(root, body && body.path, body && body.name)),
                })
                return
              }
              /*
               * AI 改写/扩写/压缩/续写的结果取回。
               *
               * 客户端点按钮时，光调 conversation.send() 只是把内容塞进会话 ——
               * 回复留在会话历史里，插件拿不到，界面上什么都不会变。
               * 这两条路由补上后半截：先拿分界 seq，发完再来等这一轮的回复正文。
               *
               * 走 /ai-tail + /ai-await 两步而不是一步，是因为「发」必须在客户端做
               * （只有它有会话作用域），「读」只有 Host 能做（sessionQuery）。
               */
              if (route === '/ai-tail' && req.method === 'GET') {
                sendJson(res, 200, await readTail(webCtx, query.get('session') || ''))
                return
              }
              if (route === '/ai-await' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, await waitReply(webCtx, {
                  sessionId: body && body.sessionId,
                  sinceSeq: body && typeof body.sinceSeq === 'number' ? body.sinceSeq : -1,
                  timeoutMs: body && typeof body.timeoutMs === 'number' ? body.timeoutMs : 120000,
                }))
                return
              }
              /*
               * 读聊天记录（2026-11-18）。
               * 右栏写作助手原来只有输入框、没有对话区，用户看不到聊了什么。
               * sessionQuery.readSession() 能读完整事件流，这里抽成消息数组返回。
               * 只读，不改会话。
               */
              if (route === '/ai-history' && req.method === 'GET') {
                sendJson(res, 200, await readHistory(webCtx, {
                  sessionId: query.get('session') || '',
                  limit: Number(query.get('limit') || 60),
                }))
                return
              }
              /*
               * 读会话实际使用的 agent 预设（2026-11-18）。
               *
               * 用途：ensureSession 只判断会话是否存在，不判断预设对不对。
               * 预设修复前建的旧会话（standard）会被一直复用，
               * 导致「文案台打开会话还是标准」。
               * 有了这条，客户端能校验；不符就重建会话。
               */
              if (route === '/session-preset' && req.method === 'GET') {
                const sid = query.get('session') || ''
                let preset = ''
                try {
                  const sq = typeof webCtx.get === 'function' ? webCtx.get('sessionQuery') : undefined
                  if (sq && typeof sq.readSession === 'function' && sid !== '') {
                    const snap = await sq.readSession(sid)
                    /* 快照顶层有就直接用 */
                    if (snap && typeof snap.agentPreset === 'string' && snap.agentPreset !== '') {
                      preset = snap.agentPreset
                    } else if (Array.isArray(snap && snap.events)) {
                      /*
                       * 实测（2026-11-18 解压会话日志确认）：
                       * agentPreset 只出现在 type==="session" 那条元事件上，
                       * 没有 agent-preset/selected 事件。
                       */
                      for (const ev of snap.events) {
                        if (ev && ev.type === 'session' && typeof ev.agentPreset === 'string') {
                          preset = ev.agentPreset
                        }
                      }
                    }
                  }
                } catch {
                  /* 读不到就当未知，客户端不做校验 */
                }
                sendJson(res, 200, { sessionId: sid, preset })
                return
              }

              /*
               * 工作台会话（2026-11-18 用 sessionController 重写，参考 ds-bot）。
               *
               * 为什么不用 agents.create()：
               *   那返回 AgentHandle，Agent 存活依赖 handle，切走/重启就接不上（R10 失败）。
               * ds-bot 的做法是 ctx.sessionController.create() —— 建的是 DSH 持久化会话，
               * 不绑任何 handle，天然出现在会话面板，重启后还在。
               */
              if (route === '/studio-session-open' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, await openSession(webCtx, {
                  root: body && body.root,
                  preset: body && body.preset,
                  title: body && typeof body.title === 'string' ? body.title : '',
                }))
                return
              }

              if (route === '/studio-session-send' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                const resolvedContext = (body && body.fromPet === true && !body.context)
                  ? resolvePetChatContext({
                      root,
                      board: body.board,
                      writeProject: body.writeProject,
                      detachDoc: Boolean(body.detachDoc),
                    })
                  : (body && body.context)
                sendJson(res, 200, await sendToSession(webCtx, {
                  sessionId: body && body.sessionId,
                  text: body && body.text,
                  board: body && body.board,
                  context: resolvedContext,
                  images: Array.isArray(body && body.images) ? body.images : [],
                }))
                return
              }

              if (route === '/studio-upload-image' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                const board = typeof (body && body.board) === 'string' ? body.board.trim() : ''
                const subDir = board === 'write' ? '写作' : (board === 'copy' ? '文案' : '素材')
                await ensureScratchDirs(root)
                const extRaw = String((body && body.ext) || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')
                const ext = ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(extRaw) ? extRaw : 'jpg'
                const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)
                const salt = Math.random().toString(36).slice(2, 6)
                const relPath = `${SCRATCH_DIR}/${subDir}/chat-img-${stamp}-${salt}.${ext}`
                const safeRel = requireInsideScratch(relPath)
                const saved = await writeBinary(root, safeRel, body && body.dataBase64)
                sendJson(res, 200, { ok: true, path: safeRel, absPath: resolve(root, safeRel), ...saved })
                return
              }

              if (route === '/studio-speech-status' && req.method === 'GET') {
                const sc = typeof webCtx.get === 'function' ? webCtx.get('speechController') : undefined
                const stt = typeof webCtx.get === 'function' ? webCtx.get('speechToText') : undefined
                if (sc && typeof sc.catalog === 'function') {
                  const cat = sc.catalog()
                  sendJson(res, 200, {
                    ok: true,
                    available: true,
                    maxAudioBytes: typeof cat.maxAudioBytes === 'number' ? cat.maxAudioBytes : 4 * 1024 * 1024,
                    maxDurationSeconds: typeof cat.maxDurationSeconds === 'number' ? cat.maxDurationSeconds : 120,
                    selection: cat.selection || null,
                    providers: Array.isArray(cat.providers)
                      ? cat.providers.map((p) => ({
                        id: p.id,
                        name: p.name,
                        phase: p.preparation && p.preparation.phase ? p.preparation.phase : 'unknown',
                      }))
                      : [],
                  })
                  return
                }
                if (stt && typeof stt.snapshot === 'function') {
                  const snap = stt.snapshot()
                  sendJson(res, 200, {
                    ok: true,
                    available: true,
                    maxAudioBytes: 4 * 1024 * 1024,
                    maxDurationSeconds: 120,
                    selection: snap.selection || null,
                    providers: Array.isArray(snap.providers)
                      ? snap.providers.map((p) => ({
                        id: p.id,
                        name: p.name,
                        phase: p.preparation && p.preparation.phase ? p.preparation.phase : 'unknown',
                      }))
                      : [],
                  })
                  return
                }
                sendJson(res, 200, { ok: true, available: false, maxAudioBytes: 4 * 1024 * 1024, maxDurationSeconds: 120 })
                return
              }

              if (route === '/studio-speech-transcribe' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                const audioBase64 = body && typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : ''
                if (audioBase64 === '') {
                  sendJson(res, 400, { error: '没有收到录音数据' })
                  return
                }
                const result = await transcribeSpeechUnified({
                  audioBase64,
                  providerId: typeof body.providerId === 'string' ? body.providerId : '',
                  language: typeof body.language === 'string' ? body.language : '',
                  webCtx,
                })
                sendJson(res, 200, result)
                return
              }

              if (route === '/studio-session-abort' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, await abortSession(webCtx, {
                  sessionId: body && body.sessionId,
                }))
                return
              }

              if (route === '/studio-session-await' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, await awaitReply(webCtx, {
                  sessionId: body && body.sessionId,
                  timeoutMs: body && typeof body.timeoutMs === 'number' ? body.timeoutMs : 120000,
                  afterSeq: body && typeof body.afterSeq === 'number' ? body.afterSeq : undefined,
                }))
                return
              }

              if (route === '/studio-session-model' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, await selectModel(webCtx, {
                  sessionId: body && body.sessionId,
                  provider: body && body.provider,
                  model: body && body.model,
                }))
                return
              }

              /*
               * 激活会话（2026-11-18 关键）。
               *
               * ds-bot 的做法：发消息前先 sessionController.resolveAgent() 把 Agent 拉起来。
               * 不激活直接 prompt，Agent 发完一轮就休眠 —— 用户必须去会话页点一次
               * 才能再对话（「跳来跳去」的根因）。
               *
               * 客户端在面板挂载 / 切回板块时调这个，把会话预热好。
               */
              if (route === '/studio-session-warm' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, await warmSession(webCtx, {
                  sessionId: body && body.sessionId,
                }))
                return
              }

              /* 读会话当前用的模型（面板显示用，不用打开会话页） */
              if (route === '/studio-session-current-model' && req.method === 'GET') {
                sendJson(res, 200, await currentModel(webCtx, { sessionId: query.get('session') || '' }))
                return
              }

              /*
               * 技能清单（2026-11-18，转调技能工坊）。
               *
               * 大王指出应该复用技能工坊那个五角星按钮的数据，不要另起一套。
               * 那个按钮注册在 DSH 主聊天界面的输入框（conversation.input.left），
               * 是 React Slot，我的面板点不到；但它的 HTTP 接口可以调。
               *
               * GET /skill-workshop/catalog -> 32 个技能、4 个自定义分组、
               * invocation 精确到 modelInvocable / userInvocable。
               * 这里转一层，把它的分组结构原样给前端，两边永远一致。
               *
               * 只读：绝不调用技能工坊的任何写路由。
               */
              if (route === '/skills' && req.method === 'GET') {
                try {
                  /*
                   * 自请求同进程的接口。host 从 req.headers.host 取
                   * （形如 127.0.0.1:57360），这样多开/换端口都对。
                   */
                  const host = req.headers && typeof req.headers.host === 'string' ? req.headers.host : ''
                  if (host === '') throw new Error('no-host')
                  const upstream = await fetch('http://' + host + '/skill-workshop/catalog', {
                    headers: { accept: 'application/json' },
                  })
                  if (!upstream.ok) throw new Error('workshop-http-' + upstream.status)
                  const raw = await upstream.json()
                  const shaped = shapeCatalog(raw)
                  sendJson(res, 200, { ok: true, ...shaped })
                } catch (err) {
                  /*
                   * 技能工坊没装/没启用时不该让按钮报错 ——
                   * 回一个空列表 + 原因，前端显示「没有可用技能」即可。
                   */
                  sendJson(res, 200, {
                    ok: false,
                    groups: [],
                    flat: [],
                    error: String(err && err.message ? err.message : err),
                  })
                }
                return
              }

              /* 全局模型列表：不需要会话（R7 先选模型） */
              if (route === '/studio-model-catalog' && req.method === 'GET') {
                sendJson(res, 200, await modelCatalog(webCtx))
                return
              }

              /* 会话状态：运行中/空闲 */
              if (route === '/studio-session-state' && req.method === 'GET') {
                sendJson(res, 200, await sessionState(webCtx, { sessionId: query.get('session') || '' }))
                return
              }

              /* 创作控制台：AGENT 配置（按板块隔离：write / copy / vault；三区均支持按需从全局导入技能） */
              if (route === '/studio-board-skills' && req.method === 'GET') {
                sendJson(res, 200, await listBoardDiskSkills(query.get('board') || 'write'))
                return
              }
              if (route === '/studio-board-skill-delete' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, await deleteBoardDiskSkill(body && body.board, body && body.scope, body && body.dirName, root))
                return
              }
              if (route === '/studio-board-skill-save' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, await saveBoardDiskSkill(body && body.board, body && body.scope, body && body.dirName, body && body.content))
                return
              }
              /* cordis.patch.yml 写回安全闸（2026-12-09 第四条加固）：备份列表 / 一键还原 */
              if (route === '/studio-patch-backups' && req.method === 'GET') {
                sendJson(res, 200, await listPatchBackups())
                return
              }
              if (route === '/studio-patch-restore' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, await restorePatchBackup(body && body.name))
                return
              }

              if (route === '/studio-experts-pick-local' && req.method === 'POST') {
                sendJson(res, 200, await pickLocalSkillFolder())
                return
              }
              if (route === '/studio-experts-scan-local' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, await inspectLocalSkillPath(body && body.path))
                return
              }

              if (route === '/studio-experts' || route === '/studio-experts-delete' || route === '/studio-experts-import' || route === '/studio-experts-import-local' || route === '/studio-experts-unimport' || route === '/studio-board-reset') {
                const body = req.method === 'POST' ? JSON.parse(await readBody(req, BODY_LIMIT)) : null
                const board = (body && typeof body.board === 'string' && body.board) || query.get('board') || 'write'
                let workshopSkills = []
                try {
                  const host = req.headers && typeof req.headers.host === 'string' ? req.headers.host : ''
                  if (host !== '') {
                    const upstream = await fetch('http://' + host + '/skill-workshop/catalog', {
                      headers: { accept: 'application/json' },
                    })
                    if (upstream.ok) {
                      const rawCat = await upstream.json()
                      workshopSkills = await resolveWorkshopSkills(rawCat)
                    }
                  }
                } catch {}
                if (route === '/studio-experts' && req.method === 'GET') {
                  sendJson(res, 200, await listExperts(board, workshopSkills))
                  return
                }
                if (route === '/studio-experts' && req.method === 'POST') {
                  sendJson(res, 200, await saveExpert({ ...body, board }, workshopSkills))
                  return
                }
                if (route === '/studio-experts-delete' && req.method === 'POST') {
                  sendJson(res, 200, await deleteExpert(body && body.id, board, workshopSkills))
                  return
                }
                if (route === '/studio-experts-import' && req.method === 'POST') {
                  sendJson(res, 200, await importGlobalSkill(board, body && body.skill, workshopSkills))
                  return
                }
                if (route === '/studio-experts-import-local' && req.method === 'POST') {
                  sendJson(res, 200, await importLocalSkill(board, body && body.path, workshopSkills))
                  return
                }
                if (route === '/studio-experts-unimport' && req.method === 'POST') {
                  sendJson(res, 200, await removeImportedSkill(board, body && body.name, workshopSkills, root))
                  return
                }
                if (route === '/studio-board-reset' && req.method === 'POST') {
                  sendJson(res, 200, await resetBoardToDefault(board, workshopSkills, root))
                  return
                }
              }

              /* 删除会话 = 归档（离开面板，可恢复） */
              if (route === '/studio-session-close' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                const key = body && typeof body.key === 'string' ? body.key : ''
                const sid = body && typeof body.sessionId === 'string' ? body.sessionId : ''
                const closed = await closeSession(webCtx, { sessionId: sid })
                /* 大王：「绑定失效是 bug」—— 删会话要同时清绑定 */
                try {
                  if (key !== '') await clearBinding(key)
                } catch {
                  /* 解绑失败不影响关闭 */
                }
                sendJson(res, 200, closed)
                return
              }

              // 目录树。sortBy 优先取 query（客户端刚点完排序会显式带），
              // 没带则用设置里存的那份 —— 刷新页面/换设备后仍然是上次选的排序。
              /*
               * 目录树：素材库**只扫「素材」这一个库**。
               *
               * 演进过程：
               *   ① 最初 listTree(root) 扫整个库根 —— .trash/agents.md 都混进来了
               *   ② 三库改造后 treeOf 扫三个库 —— 但文案/写作两库和那两个板块重复，
               *      同一个文件有了两条编辑路径（大王指出重叠）
               *   ③ 现在 treeOf(root, walk, '素材') 只扫素材库 —— 三个板块各管各的目录
               *
               * 需要全部三库的树时（比如以后做全局搜索视图），把第三个参数去掉即可。
               */
              if (route === '/tree' && req.method === 'GET') {
                const explicit = query.get('sortBy') || ''
                const sortBy = explicit !== '' ? explicit : (await readSettings()).sortBy
                sendJson(res, 200, await treeOf(root, async (absolute, name) => {
                  /* walk 回调：把一个库目录扫成一棵树，子节点路径前缀是该库名 */
                  const listed = await listTree(absolute, sortBy, name)
                  return { tree: prefixTreePaths(listed.tree, name), truncated: listed.truncated === true }
                }, '素材'))
                return
              }

              // 助手暂存目录树：GET /scratch-tree?area=素材|文案|写作
              if (route === '/scratch-tree' && req.method === 'GET') {
                const rawArea = (query.get('area') || '素材').trim()
                const area = LIBRARY_NAMES.includes(rawArea) ? rawArea : '素材'
                await ensureScratchDirs(root)
                const relBase = `${SCRATCH_DIR}/${area}`
                const absDir = safeResolve(root, relBase)
                const listed = await listTree(absDir, 'name', relBase)
                sendJson(res, 200, {
                  area,
                  rootPath: relBase,
                  tree: prefixTreePaths(listed.tree, relBase),
                  truncated: listed.truncated === true,
                })
                return
              }

              // 读文本
              if (route === '/file' && req.method === 'GET') {
                sendJson(res, 200, await readText(root, assertInLibraryOrScratch(query.get('path') || '', '读取路径')))
                return
              }

              // 写文本
              if (route === '/file' && (req.method === 'PUT' || req.method === 'POST')) {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, { ok: true, ...(await writeText(root, assertInLibraryOrScratch(body && body.path, '写入路径'), body && body.content, body && body.expectedMtime)) })
                return
              }

              // 读图片/音频/视频等二进制（支持 HEAD 与 HTTP Range 分段流式播放）
              if (route === '/raw' && (req.method === 'GET' || req.method === 'HEAD')) {
                const rawRel = assertInLibraryOrScratch(query.get('path') || '', '读取路径')
                const { absolute, size } = await resolveMediaFile(root, rawRel)
                const contentType = mimeOf(rawRel)
                const isHead = req.method === 'HEAD'
                const streamRange = (start, end) => new Promise((resolveStream, rejectStream) => {
                  const rs = createReadStream(absolute, start !== undefined ? { start, end } : undefined)
                  const onClose = () => { rs.destroy(); resolveStream() }
                  res.once('close', onClose)
                  rs.once('error', (err) => { res.off('close', onClose); rejectStream(err) })
                  res.once('finish', () => { res.off('close', onClose); resolveStream() })
                  rs.pipe(res)
                })
                const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range : ''
                if (rangeHeader.startsWith('bytes=')) {
                  const parts = rangeHeader.slice(6).split(',')[0].trim().split('-')
                  let start = 0
                  let end = size - 1
                  if (parts[0] === '') {
                    const suffix = Number.parseInt(parts[1], 10)
                    if (!Number.isNaN(suffix) && suffix > 0) start = Math.max(0, size - suffix)
                  } else {
                    start = Number.parseInt(parts[0], 10)
                    end = parts[1] === '' || parts[1] === undefined ? size - 1 : Number.parseInt(parts[1], 10)
                  }
                  if (Number.isNaN(start) || start < 0) start = 0
                  if (Number.isNaN(end) || end >= size) end = size - 1
                  if (size === 0 || start > end || start >= size) {
                    res.writeHead(416, { 'content-range': `bytes */${size}` })
                    res.end()
                    return
                  }
                  res.writeHead(206, {
                    'content-type': contentType,
                    'content-range': `bytes ${start}-${end}/${size}`,
                    'accept-ranges': 'bytes',
                    'content-length': end - start + 1,
                    'cache-control': 'private, no-transform, max-age=0',
                  })
                  if (isHead) { res.end(); return }
                  await streamRange(start, end)
                  return
                }
                res.writeHead(200, {
                  'content-type': contentType,
                  'accept-ranges': 'bytes',
                  'content-length': size,
                  'cache-control': 'private, no-transform, max-age=0',
                })
                if (isHead) { res.end(); return }
                await streamRange()
                return
              }

              // 写二进制（粘贴保存图片等）
              if (route === '/raw' && (req.method === 'PUT' || req.method === 'POST')) {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                /*
                 * 同样是「按类型归位」：客户端如果直接写到 素材\x.png，
                 * 这里重定向到 素材\图片\x.png（见 routeNewFileIntoGroup）。
                 * 返回里带 path，客户端拿它当真实落点。
                 */
                const rawPath = routeNewFileIntoGroup(assertInLibrary(body && body.path, '写入路径'))
                sendJson(res, 200, { ok: true, path: rawPath, ...(await writeBinary(root, rawPath, body && body.dataBase64)) })
                return
              }

              // 新建文件夹 / 新建文件 / 删除（进 .trash）/ 重命名
              if ((route === '/mkdir' || route === '/newfile' || route === '/delete' || route === '/rename') && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                let result
                const safePath = assertInLibrary(body && body.path, '路径')
                if (route === '/mkdir') result = await makeDir(root, safePath)
                else if (route === '/newfile') {
                  /*
                   * v4.5（2026-12-01 大王要求）：素材区主页新建文件直接落在库根 素材/ 下，
                   * 不再强行归位进五个固定分类文件夹；各固定分组内新建仍落在该分组内。
                   */
                  result = await newFile(root, safePath)
                  result = { ...(result || {}), path: safePath }
                }
                else if (route === '/delete') result = await deleteToTrash(root, safePath)
                else result = await renameEntry(root, safePath, body && body.name)
                sendJson(res, 200, { ok: true, ...(result || {}) })
                return
              }

              // 在系统资源管理器里打开目录（默认库根）
              if (route === '/open' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                if (body && typeof body.path === 'string' && body.path.trim().replaceAll('\\', '/').startsWith(SCRATCH_DIR)) {
                  await ensureScratchDirs(root)
                }
                sendJson(res, 200, { ok: true, ...openInExplorer(root, (body && body.path) || '') })
                return
              }

              /*
               * 用系统默认程序打开一个文件（2026-11-24 大王要求）。
               *
               * 为什么需要单开一条：/open 走的是 explorer.exe <dir>，只会开目录；
               * 视频/音频要交给系统关联的播放器，得用 shell 的 open 语义（见 vault.js 的 openWithSystem）。
               * 这里再挡一道类型判定：只放视频 / 音频过去，别让前端一个手滑把 .md 也甩进播放器。
               */
              if (route === '/open-file' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                const target = assertInLibraryOrScratch(body && body.path, '打开路径')
                if (!isPlayableName(target)) throw new Error('这个类型不支持用系统播放器打开')
                sendJson(res, 200, { ok: true, ...openWithSystem(root, target) })
                return
              }

              // 复制文件/文件夹到系统剪贴板（与资源管理器「复制」一致）
              if (route === '/copy-file' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                const target = assertInLibrary(body && body.path, '复制路径')
                sendJson(res, 200, { ok: true, ...(await copyEntryToClipboard(root, target)) })
                return
              }

              // 从系统剪贴板读取图片（兜底支持 Windows 截图位图与资源管理器复制的图片文件）
              if (route === '/paste-clipboard-image' && req.method === 'POST') {
                await readBody(req, BODY_LIMIT).catch(() => '')
                sendJson(res, 200, { ok: true, ...(await pasteImageFromClipboard(root)) })
                return
              }

              // 快照：拍 / 列 / 读 / 恢复
              if (route === '/snapshot' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, { ok: true, ...(await snapshotFile(root, assertInLibrary(body && body.path, '快照路径'))) })
                return
              }
              if (route === '/snapshots' && req.method === 'GET') {
                sendJson(res, 200, await listSnapshots(root, assertInLibrary(query.get('path') || '', '快照路径')))
                return
              }
              if (route === '/snapshot-get' && req.method === 'GET') {
                sendJson(res, 200, { content: await readSnapshot(root, query.get('name') || '') })
                return
              }
              if (route === '/snapshot-restore' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, { ok: true, ...(await restoreSnapshot(root, assertInLibrary(body && body.path, '快照路径'), body && body.name)) })
                return
              }

              // 移动 / 搜索 / 回收站
              if (route === '/archive-dirs' && req.method === 'GET') {
                const pickDirs = (nodes) => (Array.isArray(nodes)
                  ? nodes.filter((n) => n && n.type === 'dir').map((n) => ({
                    type: 'dir',
                    name: n.name,
                    path: n.path,
                    children: pickDirs(n.children),
                  }))
                  : [])
                const built = await treeOf(root, async (absolute, name) => {
                  const listed = await listTree(absolute, 'name', name)
                  return { tree: prefixTreePaths(listed.tree, name), truncated: listed.truncated === true }
                })
                sendJson(res, 200, { tree: pickDirs(built.tree) })
                return
              }

              if (route === '/move' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                const dest = body && body.targetDir !== undefined ? body.targetDir : (body && body.to)
                const srcRel = assertInLibraryOrScratch(body && body.path, '源路径')
                const destDir = assertTargetDir(dest, '目标目录')
                const srcParts = srcRel.split('/')
                if (srcParts[0] === '素材' && srcParts.length === 2 && isMaterialGroupName(srcParts[1])) {
                  throw new Error(`不能移动素材库固定分类目录「${srcRel}」`)
                }
                if (srcRel === '素材/图片/插入图片') {
                  throw new Error(`不能移动插入图片目录「${srcRel}」`)
                }
                if (srcRel === '素材/笔记/电子书笔记') {
                  throw new Error(`不能移动固定目录「${srcRel}」`)
                }
                if (srcParts[0] === '写作' && srcParts.length === 4 && srcParts[2] === '设定' && ['大纲', '背景', '备忘'].includes(srcParts[3])) {
                  throw new Error(`不能移动固定设定组「${srcRel}」`)
                }
                if (srcParts[0] === '写作' && srcParts.length === 5 && srcParts[2] === '设定' && (
                  (srcParts[3] === '大纲' && ['定位.md', '故事梗概.md', '卷纲.md', '章纲.md', '伏笔.md'].includes(srcParts[4]))
                  || (srcParts[3] === '备忘' && ['想法.md', '考据.md'].includes(srcParts[4]))
                )) {
                  throw new Error(`不能移动固定设定文件「${srcRel}」`)
                }
                if (body && body.copyOnly === true && insideScratch(srcRel)) {
                  const srcAbs = safeResolve(root, srcRel)
                  const srcInfo = await stat(srcAbs)
                  if (!srcInfo.isFile()) throw new Error('目前仅支持复制单个文件到正式区')
                  const targetName = srcRel.split('/').pop()
                  const destRel = `${destDir}/${targetName}`
                  const destAbs = safeResolve(root, destRel)
                  await mkdir(dirname(destAbs), { recursive: true })
                  await copyFile(srcAbs, destAbs)
                  sendJson(res, 200, { ok: true, path: destRel, copied: true })
                  return
                }
                sendJson(res, 200, { ok: true, ...(await moveEntry(root, srcRel, destDir)) })
                return
              }
              if (route === '/search' && req.method === 'GET') {
                const rawScope = (query.get('scope') || '').trim().replaceAll('\\', '/').replace(/^\/+|\/+$/g, '')
                const safeScope = rawScope !== '' ? assertInLibrary(rawScope, '搜索范围') : ''
                const hits = await searchTree(root, query.get('q') || '', safeScope)
                const rows = Array.isArray(hits && hits.items)
                  ? hits.items
                  : (Array.isArray(hits && hits.results) ? hits.results : (Array.isArray(hits) ? hits : []))
                const kept = rows.filter((row) => row && insideLibraries(row.path) && (safeScope === '' || row.path === safeScope || row.path.startsWith(safeScope + '/')))
                sendJson(res, 200, Array.isArray(hits) ? kept : { ...hits, items: kept })
                return
              }
              if (route === '/trash-list' && req.method === 'GET') {
                sendJson(res, 200, await listTrash(root))
                return
              }
              if (route === '/trash-restore' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                const restored = isTrashSkillEntry(body && body.name)
                  ? await restoreBoardDiskSkill(root, body.name)
                  : await restoreFromTrash(root, body && body.name)
                sendJson(res, 200, { ok: true, ...restored })
                return
              }
              if (route === '/trash-empty' && req.method === 'POST') {
                /* 先把请求体读完再动手：keep-alive 复用连接时留着未读 body 会让下一次请求错位 */
                await readBody(req, BODY_LIMIT).catch(() => '')
                sendJson(res, 200, { ok: true, ...(await emptyTrashDir(root)) })
                return
              }

              // 自定义排序（只影响显示顺序，不改磁盘）
              if (route === '/order' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, { ok: true, ...(await setOrder(body && body.parent, body && body.names)) })
                return
              }
              if (route === '/order-reset' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, { ok: true, ...(await clearOrder(body && body.parent)) })
                return
              }

              // 阅读偏好（全局一份）：GET 返回全量，POST 只合并传入的字段。
              // 合并语义是硬要求：t4（排版字体）与 t7（视觉主题）从两个独立 effect
              // 各自 POST 只带自己字段，整体覆盖会互相抹掉对方的值。
              if (route === '/settings' && req.method === 'GET') {
                sendJson(res, 200, await readSettings())
                return
              }
              if (route === '/settings' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, { ok: true, ...(await mergeSettings(body)) })
                return
              }

              // ── 电子书解析（mobi/azw3/txt）──
              // 返回统一结构：{ kind, title, toc, chapters, totalChars, paged }
              // txt 也放行（2026-12-13）：电子书分区里的 txt 走阅读态，目录靠它。
              // paged=true 时 chapters 只有章名没有正文，正文走 /ebook-chapter。
              if (route === '/parse' && req.method === 'GET') {
                const rel = assertInLibraryOrScratch(query.get('path') || '', '读取路径')
                const absolute = safeResolve(root, rel)
                if (!isEbookName(rel) && !/\.(txt|md|pdf)$/i.test(rel)) {
                  sendJson(res, 400, { error: '这个文件不是支持的电子书格式' })
                  return
                }
                sendJson(res, 200, await parseBook(absolute, rel))
                return
              }
              // 分章取正文：大书一次只送一章，前端一次只渲染一章。
              if (route === '/ebook-chapter' && req.method === 'GET') {
                const rel = assertInLibraryOrScratch(query.get('path') || '', '读取路径')
                const absolute = safeResolve(root, rel)
                const id = query.get('id')
                sendJson(res, 200, await readEbookChapter(absolute, rel, id))
                return
              }
              // 电子书正文按需读取（txt 编码探测 / mobi 解包后的文本）
              if (route === '/ebook-text' && req.method === 'GET') {
                const rel = assertInLibraryOrScratch(query.get('path') || '', '读取路径')
                const absolute = safeResolve(root, rel)
                // 第二参数是 stat 结果（null = 让函数自己 stat），第三参数才是库内相对路径
                sendJson(res, 200, await readEbookAsText(absolute, null, rel))
                return
              }
              // 电子书内嵌图片：mobi 解包时把图片落到缓存目录，这里按文件名回传。
              // ebookAssetPath 只认纯文件名（拒绝 / 与 ..），保证不能借此越界读盘。
              if (route === '/ebook-asset' && req.method === 'GET') {
                const rel = assertInLibraryOrScratch(query.get('path') || '', '读取路径')
                const name = query.get('name') || ''
                const absolute = safeResolve(root, rel)
                const assetPath = ebookAssetPath(absolute, name)
                if (!assetPath) {
                  sendJson(res, 400, { error: '图片名不合法' })
                  return
                }
                let data
                try {
                  data = await readFile(assetPath)
                } catch {
                  sendJson(res, 404, { error: '图片不存在' })
                  return
                }
                res.writeHead(200, {
                  'content-type': mimeOf(name),
                  'content-length': data.length,
                  'cache-control': 'no-store',
                })
                res.end(data)
                return
              }
              // 电子书封面图：从 epub/mobi/azw3 中轻量提取并磁盘缓存；无封面返回 204。
              if (route === '/ebook-cover' && req.method === 'GET') {
                const rel = assertInLibraryOrScratch(query.get('path') || '', '读取路径')
                const absolute = safeResolve(root, rel)
                const cover = await extractEbookCover(absolute)
                if (!cover || !cover.data) {
                  res.writeHead(204, { 'cache-control': 'private, max-age=3600' })
                  res.end()
                  return
                }
                res.writeHead(200, {
                  'content-type': cover.mime || 'image/jpeg',
                  'content-length': cover.data.length,
                  'cache-control': 'private, max-age=86400',
                })
                res.end(cover.data)
                return
              }
              // 电子书划线与想法：读写库内 .ebook-notes/ 及导出到 素材/笔记/电子书笔记/
              if (route === '/ebook-notes' && req.method === 'GET') {
                const rel = assertInLibraryOrScratch(query.get('path') || '', '读取路径')
                sendJson(res, 200, await readEbookNotes(root, rel))
                return
              }
              if (route === '/ebook-notes' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                const rel = assertInLibraryOrScratch(body && body.path || '', '保存路径')
                sendJson(res, 200, await writeEbookNotes(root, rel, body))
                return
              }
              if (route === '/ebook-notes-export' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                const rel = assertInLibraryOrScratch(body && body.path || '', '导出路径')
                const result = await exportEbookNotesToMarkdown(root, rel, body && body.bookTitle)
                vaultRev += 1
                sendJson(res, 200, result)
                return
              }

              // ── 桌面 3D 悬浮宠物（需要库根的路由：便签落盘 & 桌面截屏抓取） ──
              if (route === '/pet-notes' && req.method === 'GET') {
                sendJson(res, 200, await readStickyNotes(root, query.get('file') || ''))
                return
              }
              if (route === '/pet-notes-append' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, await appendStickyNote(root, {
                  text: body && body.text,
                  fileName: body && body.fileName,
                  tag: body && body.tag,
                }))
                return
              }
              if (route === '/pet-notes-save' && req.method === 'POST') {
                const body = JSON.parse(await readBody(req, BODY_LIMIT))
                sendJson(res, 200, await saveStickyNote(root, {
                  fileName: body && body.fileName,
                  content: body && body.content,
                }))
                return
              }
              if (route === '/pet-capture' && req.method === 'POST') {
                sendJson(res, 200, await captureDesktopContext(root))
                return
              }

              res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' })
              res.end(JSON.stringify({ error: 'unknown vault route' }))
            } catch (error) {
              sendJson(res, statusOfError(error), { error: humanizeError(error) })
            }
          },
        }),
      'dsh-notes: vault routes',
    )

    let watchedRoot = ''
    let vaultWatcher = null
    let vaultRev = 1
    let revTimer = null
    const closeVaultWatcher = () => {
      if (revTimer) { clearTimeout(revTimer); revTimer = null }
      if (vaultWatcher) {
        try { vaultWatcher.close() } catch {}
        vaultWatcher = null
      }
      watchedRoot = ''
    }
    const bumpVaultRev = () => {
      if (revTimer) clearTimeout(revTimer)
      revTimer = setTimeout(() => {
        revTimer = null
        vaultRev += 1
      }, 320)
    }
    const ensureVaultWatcher = (dir) => {
      if (!dir || dir === watchedRoot) return
      closeVaultWatcher()
      watchedRoot = dir
      try {
        vaultWatcher = watch(dir, { recursive: true }, (_ev, fname) => {
          const s = typeof fname === 'string' ? fname.replace(/\\/g, '/') : ''
          if (
            s.includes('/.git/') || s.startsWith('.git/') ||
            s.includes('/.snapshots/') || s.startsWith('.snapshots/') ||
            s.includes('/.ebook-notes/') || s.startsWith('.ebook-notes/') ||
            s.endsWith('.tmp')
          ) return
          bumpVaultRev()
        })
        vaultWatcher.on('error', () => {
          closeVaultWatcher()
        })
      } catch {
        closeVaultWatcher()
      }
    }
    if (typeof ctx.effect === 'function') {
      ctx.effect(() => () => closeVaultWatcher(), 'dsh-notes: vault fs watcher')
    }
  })
}
