// pet-host.js —— 桌面 3D 悬浮宠物（Host 侧：进程管理 / 3D 换皮 / 便签自动落盘 / 网页截屏抓取）
//
// 设计原则：
//   1. 透明置顶桌面窗体由轻量 Windows WebView2 壳（pet/shell/dsh-pet-shell.exe）承载，
//      直接加载同源地址 http://<host>/dsh-notes/vault/pet-ui，天然复用 DSH 的会话/语音/素材接口；
//   2. 传入 --parent-pid，DSH 退出时桌面宠物自动退出，不留僵尸进程；
//   3. 便签自动在 <root>/素材/笔记/便签/ 下建目录与按天落盘（YYYY-MM-DD.md），
//      工作台素材库与素材助手可直接读写；
//   4. 3D 模型支持自由换皮（.vrm / .glb），用户自定义模型存在 $DSH_HOME/dsh-notes/pet-models/，
//      插件升级不丢。
import { spawn } from 'node:child_process'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { copyFile, cp, mkdir, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dataDir } from './store.js'
import { ensureScratchDirs, requireInsideScratch, SCRATCH_DIR } from './libraries.js'
import { getRoot, writeBinary } from './vault.js'
import { getBinding, setBinding } from './studio-binding.js'
import { awaitReply, currentModel, getWorkbenchFocusSnapshot, modelCatalog, openSession, resolvePetChatContext, selectModel, sendToSession } from './studio-session.js'
import { listBoardDiskSkills } from './write-experts.js'
import { readHistory } from './history.js'
import { readPublicSpeechSettings, readSpeechSettings, synthesizeSpeech, transcribeSpeechUnified } from './speech-host.js'
import { runPowerShellDialog } from './win-dialog-process.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const PET_DIR = join(HERE, 'pet')
const PET_ASSETS_DIR = join(PET_DIR, 'assets')
const PET_PRESETS_DIR = join(PET_DIR, 'presets')
const PET_PRESETS_3D_DIR = join(PET_PRESETS_DIR, '3d')
const PET_PRESETS_2D_DIR = join(PET_PRESETS_DIR, '2d')
const PET_SHELL_EXE = join(PET_DIR, 'shell', 'dsh-pet-shell.exe')
const DEFAULT_MODEL_FILE = join(PET_ASSETS_DIR, 'default-model.vrm')
const PET_NOTES_REL_DIR = '素材/笔记/便签'

const ALLOWED_MODEL_EXTS = new Set(['.vrm', '.glb', '.gltf'])
const MAX_MODEL_BYTES = 64 * 1024 * 1024

let petChild = null
let petServer = null
let petServerPort = 0
let petServerToken = ''
let petWebCtx = null

const PET_PREFIX = '/dsh-notes/vault'
const PET_BODY_LIMIT = 16 * 1024 * 1024

function readReqBody(req, limit = PET_BODY_LIMIT) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = []
    let total = 0
    req.on('data', (c) => {
      total += c.length
      if (total > limit) {
        rejectBody(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')))
    req.on('error', rejectBody)
  })
}

function sendPetJson(res, status, obj) {
  const body = JSON.stringify(obj)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  res.end(body)
}

function safeTokenMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length === 0 || a.length !== b.length) return false
  try { return timingSafeEqual(Buffer.from(a), Buffer.from(b)) }
  catch { return false }
}

function hasValidPetAuth(req, url) {
  const qTok = url.searchParams.get('token')
  if (qTok && safeTokenMatch(qTok, petServerToken)) return true
  const hTok = req.headers['x-pet-token']
  if (typeof hTok === 'string' && safeTokenMatch(hTok, petServerToken)) return true
  const cookie = typeof req.headers.cookie === 'string' ? req.headers.cookie : ''
  return cookie.split(';').some((part) => {
    const trimmed = part.trim()
    return trimmed.startsWith('dsh_pet_tok=') && safeTokenMatch(trimmed.slice(12), petServerToken)
  })
}

async function ensurePetServer(webCtx) {
  if (webCtx) petWebCtx = webCtx
  if (petServer && petServerPort > 0) {
    return { port: petServerPort, token: petServerToken }
  }
  petServerToken = randomBytes(24).toString('hex')
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1')
      const route = url.pathname.startsWith(PET_PREFIX)
        ? url.pathname.slice(PET_PREFIX.length)
        : url.pathname

      if (!hasValidPetAuth(req, url)) {
        sendPetJson(res, 403, { error: 'pet unauthorized' })
        return
      }

      if (route === '/pet-ui' && req.method === 'GET') {
        const asset = await readPetAsset('pet-ui.html')
        res.writeHead(200, {
          'content-type': asset.contentType,
          'content-length': asset.buffer.length,
          'set-cookie': `dsh_pet_tok=${petServerToken}; Path=/; HttpOnly; SameSite=Strict`,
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
        sendPetJson(res, 200, await getPetStatus(await getRoot()))
        return
      }
      if (route === '/pet-hotkeys') {
        if (req.method === 'GET') {
          sendPetJson(res, 200, await getPetHotkeys())
          return
        }
        if (req.method === 'POST') {
          const body = JSON.parse(await readReqBody(req))
          sendPetJson(res, 200, await savePetHotkeys(body && body.hotkeys ? body.hotkeys : body))
          return
        }
      }
      if (route === '/pet-role' && req.method === 'POST') {
        const body = JSON.parse(await readReqBody(req))
        sendPetJson(res, 200, await setPetRole({
          role: body && body.role,
          writeProject: body && body.writeProject,
          root: await getRoot(),
        }))
        return
      }
      if (route === '/pet-close' && req.method === 'POST') {
        await setPetAutoOpen(false).catch(() => {})
        closePet()
        sendPetJson(res, 200, { ok: true, running: false, autoOpen: false })
        return
      }
      if (route === '/pet-model' && req.method === 'GET') {
        const role = url.searchParams.get('role') || ''
        const model = await readActivePetModel(role, await getRoot())
        res.writeHead(200, {
          'content-type': model.contentType,
          'content-length': model.buffer.length,
          'x-pet-model-ext': model.ext,
          'cache-control': 'no-store',
        })
        res.end(model.buffer)
        return
      }
      if (route === '/pet-2d-file' && req.method === 'GET') {
        const rel = url.searchParams.get('path') || ''
        const asset = await readPet2DFile(await getRoot(), rel)
        res.writeHead(200, {
          'content-type': asset.contentType,
          'content-length': asset.buffer.length,
          'cache-control': 'public, max-age=3600',
        })
        res.end(asset.buffer)
        return
      }
      if (route === '/pet-model-pick' && req.method === 'POST') {
        const raw = await readReqBody(req).catch(() => '{}')
        const body = raw ? JSON.parse(raw) : {}
        sendPetJson(res, 200, await pickLocalPetModel(body && body.role, await getRoot()))
        return
      }
      if (route === '/pet-model-select' && req.method === 'POST') {
        const body = JSON.parse(await readReqBody(req))
        sendPetJson(res, 200, await selectPetModel(body && body.model, body && body.role, await getRoot()))
        return
      }
      if (route === '/pet-model-upload' && req.method === 'POST') {
        const body = JSON.parse(await readReqBody(req, 96 * 1024 * 1024))
        sendPetJson(res, 200, await saveCustomPetModel({
          filename: body && body.filename,
          dataBase64: body && body.dataBase64,
          role: body && body.role,
          root: await getRoot(),
        }))
        return
      }

      const root = await getRoot()
      if (route === '/root' && req.method === 'GET') {
        sendPetJson(res, 200, { root })
        return
      }
      if (route === '/write-projects' && req.method === 'GET') {
        sendPetJson(res, 200, await listPetWriteProjects(root))
        return
      }
      if (route === '/pet-notes' && req.method === 'GET') {
        sendPetJson(res, 200, await readStickyNotes(root, url.searchParams.get('file') || ''))
        return
      }
      if (route === '/pet-notes-append' && req.method === 'POST') {
        const body = JSON.parse(await readReqBody(req))
        sendPetJson(res, 200, await appendStickyNote(root, {
          text: body && body.text,
          fileName: body && body.fileName,
          tag: body && body.tag,
        }))
        return
      }
      if (route === '/pet-notes-save' && req.method === 'POST') {
        const body = JSON.parse(await readReqBody(req))
        sendPetJson(res, 200, await saveStickyNote(root, {
          fileName: body && body.fileName,
          content: body && body.content,
        }))
        return
      }
      if (route === '/pet-capture' && req.method === 'POST') {
        sendPetJson(res, 200, await captureDesktopContext(root))
        return
      }
      if (route === '/pet-capture-save' && req.method === 'POST') {
        const body = JSON.parse(await readReqBody(req, 32 * 1024 * 1024))
        const rawUrl = body && typeof body.dataUrl === 'string' ? body.dataUrl.trim() : ''
        const idx = rawUrl.indexOf(',')
        const b64 = idx >= 0 ? rawUrl.slice(idx + 1) : rawUrl
        if (!b64) {
          sendPetJson(res, 400, { error: '截图数据为空' })
          return
        }
        await ensureScratchDirs(root)
        const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)
        const salt = Math.random().toString(36).slice(2, 6)
        const relPath = `${SCRATCH_DIR}/素材/pet-cap-${stamp}-${salt}.png`
        const safeRel = requireInsideScratch(relPath)
        const saved = await writeBinary(root, safeRel, b64)
        const absPath = resolve(root, safeRel)
        sendPetJson(res, 200, {
          ok: true,
          path: safeRel,
          absPath,
          size: saved && typeof saved.size === 'number' ? saved.size : Buffer.byteLength(b64, 'base64'),
          width: typeof (body && body.width) === 'number' ? body.width : 0,
          height: typeof (body && body.height) === 'number' ? body.height : 0,
          dataUrl: rawUrl.startsWith('data:') ? rawUrl : ('data:image/png;base64,' + b64),
        })
        return
      }
      if (route === '/studio-binding') {
        if (req.method === 'GET') {
          const info = await getBinding(url.searchParams.get('root') || '')
          sendPetJson(res, 200, info)
          return
        }
        if (req.method === 'POST') {
          const body = JSON.parse(await readReqBody(req))
          sendPetJson(res, 200, {
            ok: true,
            ...(await setBinding(body && body.root, body && body.sessionId, {
              title: body && typeof body.title === 'string' ? body.title : '',
            })),
          })
          return
        }
      }
      if (route === '/ai-history' && req.method === 'GET') {
        sendPetJson(res, 200, await readHistory(petWebCtx, {
          sessionId: url.searchParams.get('sessionId') || '',
          limit: Number(url.searchParams.get('limit')) || 24,
        }))
        return
      }
      if (route === '/studio-session-open' && req.method === 'POST') {
        const body = JSON.parse(await readReqBody(req))
        sendPetJson(res, 200, await openSession(petWebCtx, {
          root: body && body.root,
          preset: body && body.preset,
          title: body && typeof body.title === 'string' ? body.title : '',
        }))
        return
      }
      if (route === '/workbench-focus' && req.method === 'GET') {
        sendPetJson(res, 200, getWorkbenchFocusSnapshot(root))
        return
      }
      if (route === '/studio-session-send' && req.method === 'POST') {
        const body = JSON.parse(await readReqBody(req))
        const petContext = (body && body.context)
          ? body.context
          : resolvePetChatContext({
              root,
              board: body && body.board,
              writeProject: body && body.writeProject,
              detachDoc: Boolean(body && body.detachDoc),
            })
        sendPetJson(res, 200, await sendToSession(petWebCtx, {
          sessionId: body && body.sessionId,
          text: body && body.text,
          board: body && body.board,
          context: petContext,
          images: Array.isArray(body && body.images) ? body.images : [],
        }))
        return
      }
      if (route === '/studio-session-await' && req.method === 'POST') {
        const body = JSON.parse(await readReqBody(req))
        sendPetJson(res, 200, await awaitReply(petWebCtx, {
          sessionId: body && body.sessionId,
          timeoutMs: body && typeof body.timeoutMs === 'number' ? body.timeoutMs : 120000,
          afterSeq: body && typeof body.afterSeq === 'number' ? body.afterSeq : undefined,
        }))
        return
      }
      if (route === '/studio-model-catalog' && req.method === 'GET') {
        sendPetJson(res, 200, await modelCatalog(petWebCtx))
        return
      }
      if (route === '/studio-session-current-model' && req.method === 'GET') {
        sendPetJson(res, 200, await currentModel(petWebCtx, { sessionId: url.searchParams.get('session') || '' }))
        return
      }
      if (route === '/studio-session-model' && req.method === 'POST') {
        const body = JSON.parse(await readReqBody(req))
        sendPetJson(res, 200, await selectModel(petWebCtx, {
          sessionId: body && body.sessionId,
          provider: body && body.provider,
          model: body && body.model,
        }))
        return
      }
      if (route === '/studio-board-skills' && req.method === 'GET') {
        sendPetJson(res, 200, await listBoardDiskSkills(url.searchParams.get('board') || 'vault'))
        return
      }
      if (route === '/studio-upload-image' && req.method === 'POST') {
        const body = JSON.parse(await readReqBody(req))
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
        sendPetJson(res, 200, { ok: true, path: safeRel, absPath: resolve(root, safeRel), ...saved })
        return
      }
      if (route === '/speech/settings' && req.method === 'GET') {
        sendPetJson(res, 200, { ok: true, settings: await readPublicSpeechSettings(petWebCtx) })
        return
      }
      if (route === '/speech/synthesize' && req.method === 'POST') {
        const spCfg = await readSpeechSettings()
        if (spCfg && spCfg.enabled === false) {
          sendPetJson(res, 403, { error: '语音总开关已关闭，请先在配音台开启语音' })
          return
        }
        const body = JSON.parse(await readReqBody(req))
        const result = await synthesizeSpeech({
          text: body && body.text,
          provider: body && body.provider,
          voice: body && body.voice,
          voiceKey: body && body.voiceKey,
          format: body && body.format === 'wav' ? 'wav' : 'mp3',
          scope: body && body.scope,
          webCtx: petWebCtx,
        })
        res.writeHead(200, {
          'content-type': result.contentType,
          'content-length': result.buffer.length,
          'cache-control': 'no-store',
        })
        res.end(result.buffer)
        return
      }
      if (route === '/studio-speech-transcribe' && req.method === 'POST') {
        const spCfg = await readSpeechSettings()
        if (spCfg && spCfg.enabled === false) {
          sendPetJson(res, 403, { error: '语音总开关已关闭，请先在配音台开启语音' })
          return
        }
        const body = JSON.parse(await readReqBody(req))
        const audioBase64 = body && typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : ''
        if (!audioBase64) {
          sendPetJson(res, 400, { error: '没有收到录音数据' })
          return
        }
        const result = await transcribeSpeechUnified({
          audioBase64,
          providerId: typeof body.providerId === 'string' ? body.providerId : '',
          language: typeof body.language === 'string' ? body.language : '',
          webCtx: petWebCtx,
        })
        sendPetJson(res, 200, result)
        return
      }

      sendPetJson(res, 404, { error: 'unknown pet route' })
    } catch (err) {
      sendPetJson(res, 500, { error: err && err.message ? err.message : String(err) })
    }
  })

  await new Promise((resolveListen, rejectListen) => {
    server.once('error', rejectListen)
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      petServerPort = typeof addr === 'object' && addr ? addr.port : 0
      petServer = server
      resolveListen()
    })
  })
  return { port: petServerPort, token: petServerToken }
}

function stopPetServer() {
  if (!petServer) return
  const srv = petServer
  petServer = null
  petServerPort = 0
  petServerToken = ''
  try { srv.close() } catch {}
}

function petConfigPath() {
  return join(dataDir(), 'pet-config.json')
}

function petModelsDir() {
  return join(dataDir(), 'pet-models')
}

async function readPetConfig() {
  try {
    const raw = await readFile(petConfigPath(), 'utf8')
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

let petCfgWriteQueue = Promise.resolve()

async function writePetConfig(next) {
  const run = async () => {
    await mkdir(dataDir(), { recursive: true })
    const target = petConfigPath()
    const tmp = target + '.' + process.pid + '.' + Date.now() + '.tmp'
    await writeFile(tmp, JSON.stringify(next, null, 2), 'utf8')
    await rename(tmp, target)
  }
  const p = petCfgWriteQueue.catch(() => {}).then(run)
  petCfgWriteQueue = p
  return p
}

/** 持久化桌面宠物的开关状态（true=下次重启 DSH 自动拉起，false=保持关闭）。 */
export async function setPetAutoOpen(enabled) {
  const cfg = await readPetConfig()
  await writePetConfig({ ...cfg, autoOpen: Boolean(enabled) })
  return { ok: true, autoOpen: Boolean(enabled) }
}

export const DEFAULT_PET_HOTKEYS = {
  snip: 'Alt+S',
  voice: 'Alt+V',
  full: 'Alt+Shift+S',
}

function normalizeHotkeyToken(v, fallback) {
  if (typeof v !== 'string') return fallback
  const s = v.trim().slice(0, 36)
  return s
}

export function normalizePetHotkeys(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {}
  return {
    snip: normalizeHotkeyToken(obj.snip, DEFAULT_PET_HOTKEYS.snip),
    voice: normalizeHotkeyToken(obj.voice, DEFAULT_PET_HOTKEYS.voice),
    full: normalizeHotkeyToken(obj.full, DEFAULT_PET_HOTKEYS.full),
  }
}

export async function getPetHotkeys() {
  const cfg = await readPetConfig()
  return {
    ok: true,
    hotkeys: normalizePetHotkeys(cfg.hotkeys),
    defaults: { ...DEFAULT_PET_HOTKEYS },
    hotkeysVersion: typeof cfg.hotkeysVersion === 'number' ? cfg.hotkeysVersion : 0,
  }
}

export async function savePetHotkeys(raw) {
  const hotkeys = normalizePetHotkeys(raw)
  const seen = new Map()
  const labels = { snip: '框选截图', voice: '语音输入', full: '全屏截图' }
  for (const k of ['snip', 'voice', 'full']) {
    const val = hotkeys[k]
    if (!val) continue
    const norm = val.toLowerCase().replace(/\s+/g, '')
    if (seen.has(norm)) {
      throw new Error(`快捷键「${val}」同时绑定了「${labels[seen.get(norm)]}」和「${labels[k]}」，请改用不同组合`)
    }
    seen.set(norm, k)
  }
  const cfg = await readPetConfig()
  const nextVer = (typeof cfg.hotkeysVersion === 'number' ? cfg.hotkeysVersion : 0) + 1
  await writePetConfig({ ...cfg, hotkeys, hotkeysVersion: nextVer })
  return {
    ok: true,
    hotkeys,
    defaults: { ...DEFAULT_PET_HOTKEYS },
    hotkeysVersion: nextVer,
  }
}

/** DSH 重启后若上次宠物开关处于开启状态，则自动拉起桌面宠物。 */
export async function restorePetIfEnabled(webCtx) {
  try {
    const cfg = await readPetConfig()
    if (cfg.autoOpen !== true) return { ok: true, restored: false }
    if (isPetRunning()) return { ok: true, restored: false, running: true }
    await launchPet(webCtx, { persist: false })
    return { ok: true, restored: true, running: true }
  } catch {
    return { ok: false, restored: false }
  }
}

function isPetRunning() {
  if (!petChild || petChild.killed) return false
  if (petChild.exitCode !== null) return false
  try {
    process.kill(petChild.pid, 0)
    return true
  } catch {
    petChild = null
    return false
  }
}

/** 退出前清理：由 Host dispose 或进程退出调用。 */
export function closePet() {
  stopPetServer()
  if (!petChild) return { ok: true, wasRunning: false }
  const child = petChild
  petChild = null
  try {
    if (process.platform === 'win32' && child.pid) {
      spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
    } else {
      child.kill('SIGTERM')
    }
  } catch {
    /* 已经退出 */
  }
  return { ok: true, wasRunning: true }
}

process.on('exit', () => {
  try { closePet() } catch {}
})

/** 启动（或重拉）桌面置顶 3D 悬浮宠物窗口（使用独立本机回环令牌端口，避免 DSH 鉴权拦截外部窗口）。 */
export async function launchPet(webCtx, opts = {}) {
  const persist = opts && opts.persist === false ? false : true
  try {
    await stat(PET_SHELL_EXE)
  } catch {
    throw new Error('桌面宠物外壳程序尚未就绪：' + PET_SHELL_EXE)
  }

  if (isPetRunning()) {
    if (persist) await setPetAutoOpen(true).catch(() => {})
    return { ok: true, running: true, pid: petChild.pid, reused: true }
  }

  const { port, token } = await ensurePetServer(webCtx)
  const petUiUrl = `http://127.0.0.1:${port}${PET_PREFIX}/pet-ui?token=${token}`

  const child = spawn(PET_SHELL_EXE, [
    '--url', petUiUrl,
    '--parent-pid', String(process.pid),
  ], {
    cwd: dirname(PET_SHELL_EXE),
    detached: false,
    windowsHide: false,
    stdio: 'ignore',
  })

  petChild = child
  child.on('exit', () => {
    if (petChild === child) {
      petChild = null
      stopPetServer()
    }
  })
  child.on('error', () => {
    if (petChild === child) {
      petChild = null
      stopPetServer()
    }
  })

  if (persist) await setPetAutoOpen(true).catch(() => {})
  return { ok: true, running: true, pid: child.pid, reused: false }
}

const DEFAULT_2D_MODEL_BY_ROLE = {
  vault: 'preset/2d/大肥鱼',
  write: 'preset/2d/哈Gemi',
}

const PET_2D_CREDITS = {
  '大肥鱼': {
    author: 'PC2005-cloud',
    repo: 'PC2005-cloud/dsh-pet',
    url: 'https://github.com/PC2005-cloud/dsh-pet',
    desc: '透明底 WebM 多动作动画集',
    defaultRole: 'vault',
  },
  '哈Gemi': {
    author: 'LYW199911',
    repo: 'LYW199911/DesktopGeminiGirl',
    url: 'https://github.com/LYW199911/DesktopGeminiGirl',
    desc: 'Gemini 猫耳少女 2D 精灵表动画集',
    defaultRole: 'write',
  },
  'Claude-4.1 Flash': {
    author: 'dsh-doclib',
    repo: 'lerwa2025-a11y/dsh-doclib',
    url: 'https://github.com/lerwa2025-a11y/dsh-doclib',
    desc: '橘发狐耳少女（Claude 配色）2D 原创内置桌宠',
    defaultRole: '',
  },
}

/** 2D 桌宠预设已内置随插件一体分发，不再向工作台素材库播种。 */
export async function ensurePetPresetsInVault() {
  return { seeded: false, bundledInPlugin: true }
}

function normalizeRole(role) {
  return role === 'write' ? 'write' : 'vault'
}

function default2DModelIdForRole(role) {
  return normalizeRole(role) === 'write' ? DEFAULT_2D_MODEL_BY_ROLE.write : DEFAULT_2D_MODEL_BY_ROLE.vault
}

async function listPreset3DModels() {
  const out = []
  try {
    const entries = await readdir(PET_PRESETS_3D_DIR, { withFileTypes: true })
    for (const e of entries) {
      if (!e.isFile() || e.name.startsWith('.')) continue
      const ext = extname(e.name).toLowerCase()
      if (!ALLOWED_MODEL_EXTS.has(ext)) continue
      const full = join(PET_PRESETS_3D_DIR, e.name)
      const info = await stat(full).catch(() => null)
      const rel = `preset/3d/${e.name}`
      out.push({
        id: rel,
        name: e.name,
        source: 'preset',
        kind: '3d',
        path: rel,
        ext,
        size: info ? info.size : 0,
      })
    }
  } catch {}
  out.sort((a, b) => a.name.localeCompare(b.name, 'zh'))
  return out
}

async function listCustom3DModels() {
  const out = []
  try {
    const dir = petModelsDir()
    const entries = await readdir(dir, { withFileTypes: true })
    for (const e of entries) {
      if (!e.isFile() || e.name.startsWith('.')) continue
      const ext = extname(e.name).toLowerCase()
      if (!ALLOWED_MODEL_EXTS.has(ext)) continue
      const full = join(dir, e.name)
      const info = await stat(full).catch(() => null)
      const size = info ? info.size : 0
      const rel = `custom/3d/${e.name}`
      out.push({
        id: rel,
        name: e.name,
        source: 'custom',
        kind: '3d',
        path: rel,
        ext,
        size,
      })
    }
  } catch {}
  out.sort((a, b) => a.name.localeCompare(b.name, 'zh'))
  return out
}

async function listPreset2DModels() {
  const out = []
  try {
    const entries = await readdir(PET_PRESETS_2D_DIR, { withFileTypes: true })
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.')) continue
      const full = join(PET_PRESETS_2D_DIR, e.name)
      const rel = `preset/2d/${e.name}`
      let fileCount = 0
      try {
        const sub = await readdir(full)
        fileCount = sub.filter((n) => !n.startsWith('.')).length
      } catch {}
      const previewPath = await find2DPreviewRel(full, rel)
      const credit = PET_2D_CREDITS[e.name] || null
      out.push({
        id: rel,
        name: e.name,
        source: 'preset',
        kind: '2d',
        isDir: true,
        fileCount,
        path: rel,
        previewPath,
        ext: 'preset',
        size: 0,
        creditAuthor: credit ? credit.author : '',
        creditRepo: credit ? credit.repo : '',
        creditUrl: credit ? credit.url : '',
        creditDesc: credit ? credit.desc : '',
        defaultRole: credit ? credit.defaultRole : '',
      })
    }
  } catch {}
  out.sort((a, b) => a.name.localeCompare(b.name, 'zh'))
  return out
}

async function listVaultModels(root) {
  if (typeof root !== 'string' || root.trim() === '') return []
  const dir = join(resolve(root), '素材', '3D模型')
  const out = []
  const scan = async (curDir, relPrefix, depth) => {
    if (depth > 2) return
    let entries = []
    try { entries = await readdir(curDir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      if (e.name.startsWith('.')) continue
      const full = join(curDir, e.name)
      const rel = relPrefix ? `${relPrefix}/${e.name}` : e.name
      if (e.isDirectory()) {
        await scan(full, rel, depth + 1)
        continue
      }
      if (!e.isFile()) continue
      const ext = extname(e.name).toLowerCase()
      if (!ALLOWED_MODEL_EXTS.has(ext)) continue
      const info = await stat(full).catch(() => null)
      out.push({
        name: e.name,
        source: 'vault',
        kind: '3d',
        path: `素材/3D模型/${rel}`,
        ext,
        size: info ? info.size : 0,
      })
    }
  }
  await scan(dir, '', 0)
  return out
}

async function find2DPreviewRel(absDir, relDir) {
  const preferred = ['main-character.png', 'avatar_standing.png', 'avatar_bust.png', 'preview.png', 'cover.png']
  for (const p of preferred) {
    try {
      const st = await stat(join(absDir, p))
      if (st.isFile()) return `${relDir}/${p}`
    } catch {}
  }
  try {
    const sub = await readdir(absDir, { withFileTypes: true })
    for (const s of sub) {
      if (s.isFile() && /\.(png|webp|gif|jpg|jpeg)$/i.test(s.name)) {
        return `${relDir}/${s.name}`
      }
    }
  } catch {}
  return ''
}

async function listVault2DModels(root) {
  if (typeof root !== 'string' || root.trim() === '') return []
  const dir = join(resolve(root), '素材', '2D模型')
  const out = []
  try {
    const entries = await readdir(dir, { withFileTypes: true })
    for (const e of entries) {
      if (e.name.startsWith('.')) continue
      const full = join(dir, e.name)
      const rel = `素材/2D模型/${e.name}`
      if (e.isDirectory()) {
        let fileCount = 0
        try {
          const sub = await readdir(full)
          fileCount = sub.filter((n) => !n.startsWith('.')).length
        } catch {}
        const previewPath = await find2DPreviewRel(full, rel)
        out.push({
          id: rel,
          name: e.name,
          source: 'vault',
          kind: '2d',
          isDir: true,
          fileCount,
          path: rel,
          previewPath,
          ext: 'folder',
          size: 0,
        })
      } else if (e.isFile()) {
        const info = await stat(full).catch(() => null)
        const ext = extname(e.name).toLowerCase()
        out.push({
          id: rel,
          name: e.name,
          source: 'vault',
          kind: '2d',
          isDir: false,
          fileCount: 1,
          path: rel,
          previewPath: /\.(png|webp|gif|jpg|jpeg)$/i.test(ext) ? rel : '',
          ext: ext || 'file',
          size: info ? info.size : 0,
        })
      }
    }
  } catch {}
  return out
}

async function describe2DModel(absPath, relBase) {
  const info = await stat(absPath)
  if (info.isFile()) {
    const ext = extname(absPath).toLowerCase()
    const mediaType = ext === '.webm' || ext === '.mp4' ? 'video' : 'image'
    return { mediaType, idle: relBase, thinking: relBase, happy: relBase, drag: relBase, poster: mediaType === 'image' ? relBase : '' }
  }

  const pickMatch = (files, patterns) => {
    for (const pat of patterns) {
      const hit = files.find((f) => pat.test(f))
      if (hit) return hit
    }
    return files[0] || ''
  }

  // 1. 优先检查 webm/ 目录（如 大肥鱼 透明 WebM 动画集：支持多动作随机轮播）
  try {
    const webmDir = join(absPath, 'webm')
    const rows = (await readdir(webmDir)).filter((n) => /\.webm$/i.test(n))
    if (rows.length > 0) {
      const idle = pickMatch(rows, [/原地漂浮|待机|呼吸|东张西望/i, /玩魔方|小憩/i])
      const thinking = pickMatch(rows, [/写代码|吃Token|思考/i, /专心/i])
      const happy = pickMatch(rows, [/优雅女仆舞|可爱宅舞|凭空生花|开心/i])
      const drag = pickMatch(rows, [/侧身急躁跑|跳跃|拖拽|悬空/i])
      const poster = await find2DPreviewRel(absPath, relBase)
      // 把全部非报错/非余额告警的日常动作纳入待机轮播池，让 100+ 动作都能活起来
      const idlePool = rows
        .filter((n) => !/^余额-|^报错|失败|崩/i.test(n))
        .map((n) => `${relBase}/webm/${n}`)
      const actions = rows
        .slice()
        .sort((a, b) => a.localeCompare(b, 'zh'))
        .map((n) => ({ name: n.replace(/\.[^.]+$/, ''), rel: `${relBase}/webm/${n}` }))
      return {
        mediaType: 'video',
        idle: `${relBase}/webm/${idle}`,
        thinking: `${relBase}/webm/${thinking || idle}`,
        happy: `${relBase}/webm/${happy || idle}`,
        drag: `${relBase}/webm/${drag || idle}`,
        idlePool: idlePool.length > 0 ? idlePool : [`${relBase}/webm/${idle}`],
        actions,
        totalActions: rows.length,
        poster,
      }
    }
  } catch {}

  // 2. 检查 actions/ 或 dynamic_actions/ 目录（如 哈Gemi 透明动态 WebP / 精灵图）
  for (const sub of ['actions', 'dynamic_actions']) {
    try {
      const actDir = join(absPath, sub)
      const rows = (await readdir(actDir)).filter((n) => /\.(webp|gif|png)$/i.test(n))
      if (rows.length > 0) {
        const idle = pickMatch(rows, [/待机呼吸|待机|idle/i])
        const thinking = pickMatch(rows, [/思考|写代码|工作/i])
        const happy = pickMatch(rows, [/开心|跃动|回应|happy/i])
        const drag = pickMatch(rows, [/拖拽|悬空|吓一跳|drag/i])
        const poster = await find2DPreviewRel(absPath, relBase)

        const readSpriteMeta = async (fname) => {
          if (!fname) return null
          const jsonPath = join(actDir, fname.replace(/\.[^.]+$/, '.json'))
          try {
            const parsed = JSON.parse(await readFile(jsonPath, 'utf8'))
            if (parsed && Number(parsed.Columns) > 0 && Number(parsed.Rows) > 0) {
              return {
                cols: Number(parsed.Columns),
                rows: Number(parsed.Rows),
                frames: Number(parsed.FrameCount) || (Number(parsed.Columns) * Number(parsed.Rows)),
                fps: Number(parsed.SampleFps) || 12,
                fw: Number(parsed.FrameWidth) || 0,
                fh: Number(parsed.FrameHeight) || 0,
              }
            }
          } catch {}
          return null
        }

        const idleMeta = await readSpriteMeta(idle)
        const thinkMeta = await readSpriteMeta(thinking || idle)
        const happyMeta = await readSpriteMeta(happy || idle)
        const dragMeta = await readSpriteMeta(drag || idle)

        const poolEntries = []
        const actions = []
        const spritesByPath = {}
        for (const fname of rows.slice().sort((a, b) => a.localeCompare(b, 'zh'))) {
          const rel = `${relBase}/${sub}/${fname}`
          actions.push({ name: fname.replace(/\.[^.]+$/, ''), rel })
          if (!/拖拽|吓一跳/i.test(fname)) {
            poolEntries.push(rel)
          }
          if (idleMeta) {
            const sm = await readSpriteMeta(fname)
            if (sm) spritesByPath[rel] = sm
          }
        }

        return {
          mediaType: idleMeta ? 'spritesheet' : 'image',
          idle: `${relBase}/${sub}/${idle}`,
          thinking: `${relBase}/${sub}/${thinking || idle}`,
          happy: `${relBase}/${sub}/${happy || idle}`,
          drag: `${relBase}/${sub}/${drag || idle}`,
          idlePool: poolEntries.length > 0 ? poolEntries : [`${relBase}/${sub}/${idle}`],
          actions,
          totalActions: rows.length,
          sprites: idleMeta ? {
            idle: idleMeta,
            thinking: thinkMeta || idleMeta,
            happy: happyMeta || idleMeta,
            drag: dragMeta || idleMeta,
          } : null,
          spritesByPath: idleMeta ? spritesByPath : null,
          poster,
        }
      }
    } catch {}
  }

  // 3. 兜底：直接找目录内的静态/动态图片或视频
  const entries = (await readdir(absPath)).filter((n) => /\.(webm|webp|gif|png|jpg|jpeg)$/i.test(n))
  const first = entries[0] || ''
  const mediaType = /\.webm$/i.test(first) ? 'video' : 'image'
  const rel = first ? `${relBase}/${first}` : ''
  return { mediaType, idle: rel, thinking: rel, happy: rel, drag: rel, poster: mediaType === 'image' ? rel : '' }
}

export async function readPet2DFile(root, relPath) {
  const clean = String(relPath || '').replaceAll('\\', '/').replace(/^\/+/, '')
  if (!clean || clean.includes('..')) throw new Error('非法 2D 模型文件路径')
  let sub = ''
  if (clean.startsWith('preset/2d/')) {
    sub = clean.slice('preset/2d/'.length)
  } else if (clean.startsWith('素材/2D模型/')) {
    sub = clean.slice('素材/2D模型/'.length)
  } else {
    throw new Error('非法 2D 模型文件路径')
  }
  const full = resolve(PET_PRESETS_2D_DIR, sub)
  if (!full.startsWith(resolve(PET_PRESETS_2D_DIR))) throw new Error('越界 2D 预设文件路径')
  const buffer = await readFile(full)
  const ext = extname(full).toLowerCase()
  const contentType = ext === '.webm' ? 'video/webm'
    : ext === '.webp' ? 'image/webp'
    : ext === '.png' ? 'image/png'
    : ext === '.gif' ? 'image/gif'
    : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg'
    : 'application/octet-stream'
  return { buffer, contentType }
}

export async function listPetWriteProjects(root) {
  if (typeof root !== 'string' || root.trim() === '') return { ok: true, projects: [] }
  const dir = join(resolve(root), '写作')
  const projects = []
  try {
    const entries = await readdir(dir, { withFileTypes: true })
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.')) continue
      let displayName = e.name
      try {
        const raw = await readFile(join(dir, e.name, '项目.md'), 'utf8')
        const fm = raw.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/)
        if (fm) {
          const m = fm[1].match(/^\s*书名\s*[:：]\s*(.+?)\s*$/m)
          if (m && m[1]) {
            const cleaned = m[1].trim().replace(/^["'《「『]|["'》」』]$/g, '').trim()
            if (cleaned) displayName = cleaned
          }
        }
      } catch {}
      projects.push({ name: displayName, folderName: e.name, path: `写作/${e.name}` })
    }
  } catch {}
  projects.sort((a, b) => a.name.localeCompare(b.name, 'zh'))
  return { ok: true, projects }
}

async function resolveFallbackPreset(role) {
  const preferredId = default2DModelIdForRole(role)
  const preferredName = basename(preferredId)
  const p2d = await listPreset2DModels()
  if (p2d.length > 0) {
    const hit = p2d.find((m) => m.name === preferredName) || p2d[0]
    return { path: join(PET_PRESETS_2D_DIR, hit.name), label: hit.name + ' (2D)', id: hit.id, kind: '2d' }
  }
  return { path: DEFAULT_MODEL_FILE, label: '默认桌宠', id: 'default', kind: '3d' }
}

async function resolveModelFilePath(modelId, _root, role = 'vault') {
  if (!modelId || modelId === 'default') return await resolveFallbackPreset(role)
  const clean = String(modelId).replaceAll('\\', '/').replace(/^\/+/, '')
  if (clean.includes('..')) return await resolveFallbackPreset(role)

  if (clean.startsWith('preset/3d/')) {
    const sub = clean.slice('preset/3d/'.length)
    const candidate = resolve(PET_PRESETS_3D_DIR, sub)
    if (candidate.startsWith(resolve(PET_PRESETS_3D_DIR))) {
      try {
        const st = await stat(candidate)
        if (st.isFile() && ALLOWED_MODEL_EXTS.has(extname(candidate).toLowerCase())) {
          const name = basename(candidate)
          return { path: candidate, label: name + ' (3D)', id: `preset/3d/${name}`, kind: '3d' }
        }
      } catch {}
    }
  }

  if (clean.startsWith('custom/3d/') || (!clean.includes('/') && ALLOWED_MODEL_EXTS.has(extname(clean).toLowerCase()))) {
    const sub = clean.startsWith('custom/3d/') ? clean.slice('custom/3d/'.length) : clean
    const dir = resolve(petModelsDir())
    const candidate = resolve(dir, sub)
    if (candidate.startsWith(dir)) {
      try {
        const st = await stat(candidate)
        if (st.isFile() && ALLOWED_MODEL_EXTS.has(extname(candidate).toLowerCase())) {
          const name = basename(candidate)
          return { path: candidate, label: name + ' (3D)', id: `custom/3d/${name}`, kind: '3d' }
        }
      } catch {}
    }
  }

  let sub = ''
  if (clean.startsWith('preset/2d/')) {
    sub = clean.slice('preset/2d/'.length)
  } else if (clean.startsWith('素材/2D模型/')) {
    sub = clean.slice('素材/2D模型/'.length)
  } else if (clean === '大肥鱼' || clean === '哈Gemi' || clean === 'Claude-4.1 Flash') {
    sub = clean
  }
  if (sub) {
    const candidate = resolve(PET_PRESETS_2D_DIR, sub)
    if (candidate.startsWith(resolve(PET_PRESETS_2D_DIR))) {
      try {
        await stat(candidate)
        const name = basename(candidate)
        return { path: candidate, label: name + ' (2D)', id: `preset/2d/${name}`, kind: '2d' }
      } catch {}
    }
  }
  return await resolveFallbackPreset(role)
}

/** 切换当前助手角色（vault=素材助手 / write=写作助手）与写作项目。 */
export async function setPetRole({ role, writeProject, root }) {
  const cfg = await readPetConfig()
  const nextRole = normalizeRole(role || cfg.activeRole)
  const nextProject = typeof writeProject === 'string' ? writeProject : (cfg.activeWriteProject || '')
  const nextVersion = (Number(cfg.modelVersion) || 1) + 1
  await writePetConfig({
    ...cfg,
    activeRole: nextRole,
    activeWriteProject: nextProject,
    modelVersion: nextVersion,
  })
  return await getPetStatus(root)
}

/** 获取当前宠物状态、双助手皮肤与内置 2D 模型清单（2D 桌宠随插件一体打包，不依赖工作台库内目录）。 */
export async function getPetStatus(rootArg) {
  const root = typeof rootArg === 'string' ? rootArg : (await getRoot().catch(() => ''))
  const cfg = await readPetConfig()
  const activeRole = normalizeRole(cfg.activeRole)

  const models = await listCustom3DModels()
  const models2d = await listPreset2DModels()

  const rawMap = cfg.modelsByRole && typeof cfg.modelsByRole === 'object' ? cfg.modelsByRole : {}
  const vaultResolved = await resolveModelFilePath(rawMap.vault || 'default', root, 'vault')
  const writeResolved = await resolveModelFilePath(rawMap.write || 'default', root, 'write')
  const activeResolved = activeRole === 'write' ? writeResolved : vaultResolved

  let shellReady = false
  try {
    await stat(PET_SHELL_EXE)
    shellReady = true
  } catch {}

  const activeKind = activeResolved.kind === '2d' ? '2d' : '3d'
  let active2d = null
  if (activeKind === '2d') {
    try {
      active2d = await describe2DModel(activeResolved.path, activeResolved.id)
    } catch {}
  }

  return {
    ok: true,
    running: isPetRunning(),
    autoOpen: cfg.autoOpen === true,
    shellReady,
    hotkeys: normalizePetHotkeys(cfg.hotkeys),
    hotkeysVersion: typeof cfg.hotkeysVersion === 'number' ? cfg.hotkeysVersion : 0,
    activeRole,
    activeWriteProject: typeof cfg.activeWriteProject === 'string' ? cfg.activeWriteProject : '',
    activeModel: activeResolved.id,
    activeName: activeResolved.label,
    activeKind,
    active2d,
    activeExt: activeKind === '2d' ? '2d' : (extname(activeResolved.path).toLowerCase() || '.vrm'),
    custom: activeResolved.id !== default2DModelIdForRole(activeRole),
    defaultModelsByRole: { ...DEFAULT_2D_MODEL_BY_ROLE },
    modelsByRole: {
      vault: vaultResolved.id,
      write: writeResolved.id,
    },
    modelNamesByRole: {
      vault: vaultResolved.label,
      write: writeResolved.label,
    },
    models,
    models2d,
    notesDir: PET_NOTES_REL_DIR,
    version: cfg.modelVersion || 1,
  }
}

/** 读取当前激活（或指定助手角色）的 3D 模型二进制。 */
export async function readActivePetModel(roleArg, rootArg) {
  const root = typeof rootArg === 'string' ? rootArg : (await getRoot().catch(() => ''))
  const cfg = await readPetConfig()
  const role = roleArg ? normalizeRole(roleArg) : normalizeRole(cfg.activeRole)
  const rawMap = cfg.modelsByRole && typeof cfg.modelsByRole === 'object' ? cfg.modelsByRole : {}
  const fallbackModel = typeof cfg.activeModel === 'string' && cfg.activeModel !== '' ? cfg.activeModel : 'default'
  const resolved = await resolveModelFilePath(rawMap[role] || fallbackModel, root)
  const buffer = await readFile(resolved.path)
  const ext = extname(resolved.path).toLowerCase()
  const contentType = ext === '.gltf' ? 'model/gltf+json' : 'model/gltf-binary'
  return {
    buffer,
    contentType,
    filename: basename(resolved.path),
    ext: ext || '.vrm',
  }
}

/** 切换指定助手（默认当前助手）的 2D 桌宠皮肤。 */
export async function selectPetModel(modelName, roleArg, rootArg) {
  const root = typeof rootArg === 'string' ? rootArg : (await getRoot().catch(() => ''))
  const cfg = await readPetConfig()
  const role = roleArg ? normalizeRole(roleArg) : normalizeRole(cfg.activeRole)
  const nextVersion = (Number(cfg.modelVersion) || 1) + 1
  const prevMap = cfg.modelsByRole && typeof cfg.modelsByRole === 'object' ? { ...cfg.modelsByRole } : {}

  if (!modelName || modelName === 'default') {
    const defId = default2DModelIdForRole(role)
    prevMap[role] = defId
    await writePetConfig({ ...cfg, activeModel: role === normalizeRole(cfg.activeRole) ? defId : cfg.activeModel, modelsByRole: prevMap, modelVersion: nextVersion })
    return await getPetStatus(root)
  }

  const resolved = await resolveModelFilePath(modelName, root, role)
  prevMap[role] = resolved.id
  await writePetConfig({
    ...cfg,
    activeModel: role === normalizeRole(cfg.activeRole) ? resolved.id : (cfg.activeModel || resolved.id),
    modelsByRole: prevMap,
    modelVersion: nextVersion,
  })
  return await getPetStatus(root)
}

/** 上传并激活自定义 .vrm / .glb 模型（支持拖放或前端上传）。 */
export async function saveCustomPetModel({ filename, dataBase64, role, root }) {
  const rawName = basename(String(filename || 'custom.vrm').trim())
  const ext = extname(rawName).toLowerCase()
  if (!ALLOWED_MODEL_EXTS.has(ext)) {
    throw new Error('仅支持 .vrm / .glb / .gltf 格式的 3D 模型')
  }
  if (typeof dataBase64 !== 'string' || dataBase64.trim() === '') {
    throw new Error('模型数据为空')
  }
  const cleaned = dataBase64.includes(',') ? dataBase64.slice(dataBase64.indexOf(',') + 1) : dataBase64
  const buf = Buffer.from(cleaned, 'base64')
  if (buf.length === 0) throw new Error('模型解码失败')
  if (buf.length > MAX_MODEL_BYTES) throw new Error('模型体积超过 64 MB 上限')

  const safeName = rawName.replace(/[\\/:*?"<>|]/g, '_')
  const dir = petModelsDir()
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, safeName), buf)

  const cfg = await readPetConfig()
  const targetRole = role ? normalizeRole(role) : normalizeRole(cfg.activeRole)
  const prevMap = cfg.modelsByRole && typeof cfg.modelsByRole === 'object' ? { ...cfg.modelsByRole } : {}
  prevMap[targetRole] = safeName
  const nextVersion = (Number(cfg.modelVersion) || 1) + 1
  await writePetConfig({ ...cfg, activeModel: safeName, modelsByRole: prevMap, modelVersion: nextVersion })
  return await getPetStatus(root)
}

/** 弹 Windows 原生文件选择框挑一个本地 .vrm / .glb 模型并立刻换皮。 */
export async function pickLocalPetModel(roleArg, rootArg) {
  if (process.platform !== 'win32') {
    throw new Error('仅 Windows 支持原生文件选择器')
  }
  const ps = [
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    'Add-Type -AssemblyName System.Windows.Forms',
    '$dlg = New-Object System.Windows.Forms.OpenFileDialog',
    '$dlg.Title = "选择 3D 悬浮宠物模型 (.vrm / .glb)"',
    '$dlg.Filter = "3D 模型 (*.vrm;*.glb;*.gltf)|*.vrm;*.glb;*.gltf|所有文件 (*.*)|*.*"',
    'if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dlg.FileName }',
  ].join('; ')

  const picked = (await runPowerShellDialog(ps)).stdout

  if (!picked) return { ok: true, cancelled: true, ...(await getPetStatus(rootArg)) }
  const ext = extname(picked).toLowerCase()
  if (!ALLOWED_MODEL_EXTS.has(ext)) {
    throw new Error('仅支持 .vrm / .glb / .gltf 格式的 3D 模型')
  }
  const info = await stat(picked)
  if (info.size > MAX_MODEL_BYTES) throw new Error('模型体积超过 64 MB 上限')

  const safeName = basename(picked).replace(/[\\/:*?"<>|]/g, '_')
  const dir = petModelsDir()
  await mkdir(dir, { recursive: true })
  await copyFile(picked, join(dir, safeName))

  const cfg = await readPetConfig()
  const targetRole = roleArg ? normalizeRole(roleArg) : normalizeRole(cfg.activeRole)
  const prevMap = cfg.modelsByRole && typeof cfg.modelsByRole === 'object' ? { ...cfg.modelsByRole } : {}
  prevMap[targetRole] = safeName
  const nextVersion = (Number(cfg.modelVersion) || 1) + 1
  await writePetConfig({ ...cfg, activeModel: safeName, modelsByRole: prevMap, modelVersion: nextVersion })
  return { ok: true, cancelled: false, ...(await getPetStatus(rootArg)) }
}

/**
 * 从本地导入 3D 桌宠模型到独立存储目录（$DSH_HOME/dsh-notes/pet-models/，插件更新不丢失）。
 * 弹出的文件选择框默认定位在工作台素材区的「素材/3D模型」固定分组，但不自动扫描该目录。
 */
export async function importPet3DModel({ root } = {}) {
  if (process.platform !== 'win32') {
    throw new Error('仅 Windows 支持原生文件选择器')
  }
  let initialDir = ''
  if (typeof root === 'string' && root.trim() !== '') {
    const vault3d = join(resolve(root), '素材', '3D模型')
    const vaultMat = join(resolve(root), '素材')
    try {
      const st = await stat(vault3d)
      if (st.isDirectory()) initialDir = vault3d
    } catch {}
    if (!initialDir) {
      try {
        const st = await stat(vaultMat)
        if (st.isDirectory()) initialDir = vaultMat
      } catch {}
    }
  }
  const psLines = [
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    'Add-Type -AssemblyName System.Windows.Forms',
    '$dlg = New-Object System.Windows.Forms.OpenFileDialog',
    '$dlg.Title = "导入 3D 桌宠模型（独立存储，插件更新不丢失）"',
    '$dlg.Filter = "3D 模型 (*.vrm;*.glb;*.gltf)|*.vrm;*.glb;*.gltf|所有文件 (*.*)|*.*"',
  ]
  if (initialDir) {
    psLines.push(`$dlg.InitialDirectory = '${initialDir.replace(/'/g, "''")}'`)
  }
  psLines.push('if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dlg.FileName }')

  const picked = (await runPowerShellDialog(psLines.join('; '))).stdout
  if (!picked) return { ok: true, cancelled: true, ...(await getPetStatus(root)) }

  const info = await stat(picked)
  if (!info.isFile()) throw new Error('请选择有效的 3D 模型文件')
  const rawBase = basename(picked).replace(/[\\/:*?"<>|]/g, '_') || 'model.glb'
  const ext = extname(rawBase).toLowerCase()
  if (!ALLOWED_MODEL_EXTS.has(ext)) {
    throw new Error('仅支持 .vrm / .glb / .gltf 格式的 3D 模型')
  }
  if (info.size > MAX_MODEL_BYTES) {
    throw new Error('模型体积超过 64 MB 上限')
  }

  const targetDir = petModelsDir()
  await mkdir(targetDir, { recursive: true })
  const dot = rawBase.lastIndexOf('.')
  const stem = dot > 0 ? rawBase.slice(0, dot) : rawBase
  const extPart = dot > 0 ? rawBase.slice(dot) : ''
  let finalName = rawBase
  let seq = 2
  while (true) {
    const candidate = join(targetDir, finalName)
    if (resolve(candidate) === resolve(picked)) break
    try {
      await stat(candidate)
      finalName = `${stem} (${seq})${extPart}`
      seq += 1
    } catch {
      break
    }
  }
  const dest = join(targetDir, finalName)
  if (resolve(dest) !== resolve(picked)) {
    await copyFile(picked, dest)
  }

  return {
    ok: true,
    cancelled: false,
    kind: '3d',
    importedName: finalName,
    importedId: `custom/3d/${finalName}`,
    importedPath: `custom/3d/${finalName}`,
    ...(await getPetStatus(root)),
  }
}

/** 删除用户导入到独立 3D 模型库（$DSH_HOME/dsh-notes/pet-models/）的模型文件。 */
export async function deleteCustomPet3DModel(modelId, rootArg) {
  const clean = String(modelId || '').replaceAll('\\', '/').replace(/^\/+/, '')
  if (!clean.startsWith('custom/3d/') || clean.includes('..')) {
    throw new Error('仅允许删除已导入的 3D 模型')
  }
  const sub = clean.slice('custom/3d/'.length)
  const dir = resolve(petModelsDir())
  const full = resolve(dir, sub)
  if (!full.startsWith(dir) || full === dir) {
    throw new Error('越界模型路径')
  }
  await unlink(full).catch((err) => {
    if (err && err.code !== 'ENOENT') throw err
  })

  const cfg = await readPetConfig()
  const prevMap = cfg.modelsByRole && typeof cfg.modelsByRole === 'object' ? { ...cfg.modelsByRole } : {}
  let changed = false
  for (const r of ['vault', 'write']) {
    if (prevMap[r] === clean || prevMap[r] === sub) {
      prevMap[r] = default2DModelIdForRole(r)
      changed = true
    }
  }
  if (changed || cfg.activeModel === clean || cfg.activeModel === sub) {
    const activeRole = normalizeRole(cfg.activeRole)
    await writePetConfig({
      ...cfg,
      activeModel: prevMap[activeRole] || default2DModelIdForRole(activeRole),
      modelsByRole: prevMap,
      modelVersion: (Number(cfg.modelVersion) || 1) + 1,
    })
  }
  const root = typeof rootArg === 'string' ? rootArg : (await getRoot().catch(() => ''))
  return { ok: true, ...(await getPetStatus(root)) }
}

/** 从本地导入 3D 或 2D 模型，直接录入到素材库固定分组（素材/3D模型 或 素材/2D模型）。 */
export async function importPetModelToVault({ kind = '3d', root } = {}) {
  if (process.platform !== 'win32') {
    throw new Error('仅 Windows 支持原生文件选择器')
  }
  if (typeof root !== 'string' || root.trim() === '') {
    throw new Error('还没有设置工作区文件夹')
  }
  const is2dFolder = kind === '2d' || kind === '2d-folder'
  const is2dFile = kind === '2d-file'
  const ps = is2dFolder
    ? [
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
      'Add-Type -AssemblyName System.Windows.Forms',
      '$dlg = New-Object System.Windows.Forms.FolderBrowserDialog',
      '$dlg.Description = "选择要导入的 2D 模型文件夹（将录入 素材/2D模型）"',
      '$dlg.ShowNewFolderButton = $false',
      'if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dlg.SelectedPath }',
    ].join('; ')
    : is2dFile
      ? [
        '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
        'Add-Type -AssemblyName System.Windows.Forms',
        '$dlg = New-Object System.Windows.Forms.OpenFileDialog',
        '$dlg.Title = "导入 2D 模型文件或压缩包（将录入 素材/2D模型）"',
        '$dlg.Filter = "2D 模型与资源 (*.zip;*.moc3;*.moc;*.json;*.spine;*.skel;*.png;*.gif;*.webp)|*.zip;*.moc3;*.moc;*.json;*.spine;*.skel;*.png;*.gif;*.webp|所有文件 (*.*)|*.*"',
        'if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dlg.FileName }',
      ].join('; ')
      : [
        '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
        'Add-Type -AssemblyName System.Windows.Forms',
        '$dlg = New-Object System.Windows.Forms.OpenFileDialog',
        '$dlg.Title = "导入 3D 模型（将录入 素材/3D模型）"',
        '$dlg.Filter = "3D 模型 (*.vrm;*.glb;*.gltf)|*.vrm;*.glb;*.gltf|所有文件 (*.*)|*.*"',
        'if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dlg.FileName }',
      ].join('; ')

  const picked = (await runPowerShellDialog(ps)).stdout

  if (!picked) return { ok: true, cancelled: true, ...(await getPetStatus(root)) }

  const info = await stat(picked)
  const groupName = (is2dFolder || is2dFile) ? '2D模型' : '3D模型'
  const targetDir = join(resolve(root), '素材', groupName)
  await mkdir(targetDir, { recursive: true })

  const rawBase = basename(picked).replace(/[\\/:*?"<>|]/g, '_') || (is2dFolder ? '2d-model' : 'model.vrm')
  if (!is2dFolder && !is2dFile) {
    const ext = extname(rawBase).toLowerCase()
    if (!ALLOWED_MODEL_EXTS.has(ext)) throw new Error('仅支持 .vrm / .glb / .gltf 格式的 3D 模型')
    if (info.size > MAX_MODEL_BYTES) throw new Error('模型体积超过 64 MB 上限')
  }

  let finalName = rawBase
  const dot = is2dFolder ? -1 : rawBase.lastIndexOf('.')
  const stem = dot > 0 ? rawBase.slice(0, dot) : rawBase
  const extPart = dot > 0 ? rawBase.slice(dot) : ''
  let seq = 2
  while (true) {
    const candidate = join(targetDir, finalName)
    if (resolve(candidate) === resolve(picked)) break
    try {
      await stat(candidate)
      finalName = `${stem} (${seq})${extPart}`
      seq += 1
    } catch {
      break
    }
  }
  const dest = join(targetDir, finalName)
  if (resolve(dest) !== resolve(picked)) {
    if (info.isDirectory()) {
      await cp(picked, dest, { recursive: true })
    } else {
      await copyFile(picked, dest)
    }
  }
  return {
    ok: true,
    cancelled: false,
    kind: (is2dFolder || is2dFile) ? '2d' : '3d',
    importedName: finalName,
    importedPath: `素材/${groupName}/${finalName}`,
    ...(await getPetStatus(root)),
  }
}

/** 读取 pet/assets 下的静态文件（HTML / JS 依赖）。 */
export async function readPetAsset(relPath) {
  const clean = String(relPath || '').replace(/^\/+/, '').replaceAll('\\', '/')
  if (clean === '' || clean.includes('..')) {
    throw new Error('非法资源路径')
  }
  const full = resolve(PET_ASSETS_DIR, clean)
  if (!full.startsWith(resolve(PET_ASSETS_DIR))) {
    throw new Error('越界资源路径')
  }
  const buf = await readFile(full)
  const ext = extname(full).toLowerCase()
  const mime = ext === '.html' ? 'text/html; charset=utf-8'
    : ext === '.js' || ext === '.mjs' ? 'application/javascript; charset=utf-8'
    : ext === '.css' ? 'text/css; charset=utf-8'
    : ext === '.svg' ? 'image/svg+xml'
    : ext === '.png' ? 'image/png'
    : ext === '.vrm' || ext === '.glb' ? 'model/gltf-binary'
    : 'application/octet-stream'
  return { buffer: buf, contentType: mime }
}

// ── 便签自动落盘（<root>/素材/笔记/便签/YYYY-MM-DD.md）──────────────────────

function todayDateStr() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function nowTimeStr() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function sanitizeNoteFile(raw) {
  const base = basename(String(raw || '').trim())
  if (base === '') return `${todayDateStr()}.md`
  const cleaned = base.replace(/[\\/:*?"<>|]/g, '_')
  return /\.md$/i.test(cleaned) ? cleaned : `${cleaned}.md`
}

async function ensureStickyNotesDir(root) {
  if (typeof root !== 'string' || root.trim() === '') {
    throw new Error('请先在工作台设置资料库根目录')
  }
  const dir = resolve(root, PET_NOTES_REL_DIR)
  await mkdir(dir, { recursive: true })
  return dir
}

/** 提取便签正文前 42 字作为摘要（自动跳过 `# 便签 · ...` 首行标题与 Markdown 标记）。 */
function extractStickyExcerpt(rawText) {
  const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n')
  const kept = []
  for (const line of lines) {
    const t = line.trim()
    if (!t) continue
    if (/^#\s*便签\s*[·•\-]/.test(t)) continue
    const clean = t
      .replace(/^#{1,6}\s+/, '')
      .replace(/^[-*+]\s+\[[ xX]\]\s+/, '')
      .replace(/^[-*+>\s]+/, '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '[图片]')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[*_`~]/g, '')
      .trim()
    if (!clean) continue
    kept.push(clean)
    if (kept.join(' ').length >= 48) break
  }
  const merged = kept.join(' ').replace(/\s+/g, ' ').trim()
  if (merged.length <= 42) return merged
  return merged.slice(0, 42) + '…'
}

/** 列出便签目录下的全部 .md/.txt 文件（带摘要），并返回指定/今日便签内容。 */
export async function readStickyNotes(root, fileName) {
  const dir = await ensureStickyNotesDir(root)
  const targetFile = sanitizeNoteFile(fileName)
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  const files = []
  for (const e of entries) {
    if (!e.isFile() || !/\.(md|markdown|txt)$/i.test(e.name)) continue
    const fullPath = join(dir, e.name)
    const info = await stat(fullPath).catch(() => null)
    let excerpt = ''
    try {
      const raw = await readFile(fullPath, 'utf8')
      excerpt = extractStickyExcerpt(raw)
    } catch {
      excerpt = ''
    }
    files.push({
      name: e.name,
      path: `${PET_NOTES_REL_DIR}/${e.name}`,
      mtime: info ? info.mtimeMs : 0,
      size: info ? info.size : 0,
      excerpt,
    })
  }
  files.sort((a, b) => b.name.localeCompare(a.name, 'zh'))

  let content = ''
  let exists = false
  try {
    content = await readFile(join(dir, targetFile), 'utf8')
    exists = true
  } catch {
    content = ''
  }

  return {
    ok: true,
    dir: PET_NOTES_REL_DIR,
    fileName: targetFile,
    path: `${PET_NOTES_REL_DIR}/${targetFile}`,
    exists,
    content,
    files,
  }
}

/** 向今日（或指定）便签追加一条带时间戳的速记，自动建目录与标题。 */
export async function appendStickyNote(root, { text, fileName, tag }) {
  const body = String(text || '').trim()
  if (body === '') throw new Error('便签内容不能为空')
  const dir = await ensureStickyNotesDir(root)
  const targetFile = sanitizeNoteFile(fileName)
  const full = join(dir, targetFile)

  let prev = ''
  try {
    prev = await readFile(full, 'utf8')
  } catch {
    const title = targetFile.replace(/\.md$/i, '')
    prev = `# 便签 · ${title}\n\n`
  }

  const badge = tag ? ` [${String(tag).trim()}]` : ''
  const entry = `- **${nowTimeStr()}**${badge} ${body.replace(/\r?\n/g, '\n  ')}\n`
  const sep = prev !== '' && !prev.endsWith('\n') ? '\n' : ''
  const next = prev + sep + entry
  await writeFile(full, next, 'utf8')

  return {
    ok: true,
    fileName: targetFile,
    path: `${PET_NOTES_REL_DIR}/${targetFile}`,
    content: next,
  }
}

/** 直接保存整篇便签内容（编辑模式）。 */
export async function saveStickyNote(root, { fileName, content }) {
  const dir = await ensureStickyNotesDir(root)
  const targetFile = sanitizeNoteFile(fileName)
  const full = join(dir, targetFile)
  await writeFile(full, String(content ?? ''), 'utf8')
  return {
    ok: true,
    fileName: targetFile,
    path: `${PET_NOTES_REL_DIR}/${targetFile}`,
    content: String(content ?? ''),
  }
}

// ── 桌面纯截屏（当前整个屏幕快照，落盘到工作区助手暂存目录）────────────────────

/**
 * 截取当前整个屏幕快照（落盘到 .scratch/素材/），直接附加给素材助手。
 */
export async function captureDesktopContext(root) {
  if (typeof root !== 'string' || root.trim() === '') {
    throw new Error('请先在工作台设置资料库根目录')
  }
  await ensureScratchDirs(root)
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)
  const salt = Math.random().toString(36).slice(2, 6)
  const relPath = `${SCRATCH_DIR}/素材/pet-cap-${stamp}-${salt}.png`
  const safeRel = requireInsideScratch(relPath)
  const absPath = resolve(root, safeRel)

  const psScript = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class DpiHelper {
  [DllImport("user32.dll")]
  public static extern bool SetProcessDPIAware();
}
"@ -ErrorAction SilentlyContinue
try { [DpiHelper]::SetProcessDPIAware() | Out-Null } catch {}
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$outPath = $env:DSH_CAP_OUT
$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$bmp.Dispose()

@{ width = $bounds.Width; height = $bounds.Height } | ConvertTo-Json -Compress
`

  const meta = await new Promise((resolveCap, rejectCap) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-STA', '-Command', psScript], {
      windowsHide: true,
      env: { ...process.env, DSH_CAP_OUT: absPath },
    })
    const out = []
    const err = []
    child.stdout.on('data', (c) => out.push(c))
    child.stderr.on('data', (c) => err.push(c))
    child.on('error', rejectCap)
    child.on('close', (code) => {
      const txt = Buffer.concat(out).toString('utf8').trim()
      if (code !== 0) {
        rejectCap(new Error(Buffer.concat(err).toString('utf8').trim() || `截屏失败 (${code})`))
        return
      }
      try {
        resolveCap(JSON.parse(txt || '{}'))
      } catch {
        resolveCap({})
      }
    })
  })

  const buf = await readFile(absPath)
  return {
    ok: true,
    path: safeRel,
    absPath,
    size: buf.length,
    width: typeof meta.width === 'number' ? meta.width : 0,
    height: typeof meta.height === 'number' ? meta.height : 0,
    dataUrl: 'data:image/png;base64,' + buf.toString('base64'),
  }
}

// ── 工作台 3D 模型静态正面预览图（零前端 3D 负载）+ 一键设为桌面宠物 ─────────────

const thumbInflight = new Map()

function modelThumbsDir() {
  return join(dataDir(), 'model-thumbs')
}

/** 将资料库内的 .glb / .gltf / .vrm 模型设为当前（或指定角色）桌面悬浮宠物。 */
export async function activateVaultPetModel(root, relPath, roleArg) {
  if (typeof root !== 'string' || root.trim() === '') {
    throw new Error('请先在工作台设置资料库根目录')
  }
  const cleanRel = String(relPath || '').replaceAll('\\', '/').replace(/^\/+/, '')
  if (!cleanRel || cleanRel.includes('..')) throw new Error('非法模型路径')
  const absSrc = resolve(root, cleanRel)
  if (!absSrc.startsWith(resolve(root))) throw new Error('越界模型路径')

  const ext = extname(absSrc).toLowerCase()
  if (!ALLOWED_MODEL_EXTS.has(ext)) {
    throw new Error('桌面悬浮宠物仅支持 .glb / .gltf / .vrm 格式')
  }
  const info = await stat(absSrc)
  if (!info.isFile()) throw new Error('目标不是文件')
  if (info.size > MAX_MODEL_BYTES) throw new Error('模型体积超过 64 MB 上限')

  const cfg = await readPetConfig()
  const targetRole = roleArg ? normalizeRole(roleArg) : normalizeRole(cfg.activeRole)
  const prevMap = cfg.modelsByRole && typeof cfg.modelsByRole === 'object' ? { ...cfg.modelsByRole } : {}
  prevMap[targetRole] = cleanRel
  const nextVersion = (Number(cfg.modelVersion) || 1) + 1
  await writePetConfig({ ...cfg, activeModel: cleanRel, modelsByRole: prevMap, modelVersion: nextVersion })
  return await getPetStatus(root)
}

/**
 * 为库内 .glb / .gltf / .vrm 生成并缓存一张 400×400 正面静态 PNG 预览图。
 * 缓存落在 $DSH_HOME/dsh-notes/model-thumbs/<hash>.png，工作台只展示静态 <img>，完全不加载 3D 引擎。
 */
export async function renderModelThumbnail(root, relPath, options = {}) {
  const cleanRel = String(relPath || '').replaceAll('\\', '/').replace(/^\/+/, '')
  if (!cleanRel || cleanRel.includes('..')) throw new Error('非法模型路径')
  let absSrc = ''
  if (cleanRel.startsWith('preset/3d/')) {
    const sub = cleanRel.slice('preset/3d/'.length)
    absSrc = resolve(PET_PRESETS_3D_DIR, sub)
    if (!absSrc.startsWith(resolve(PET_PRESETS_3D_DIR))) throw new Error('越界预设模型路径')
  } else if (cleanRel.startsWith('custom/3d/')) {
    const sub = cleanRel.slice('custom/3d/'.length)
    const dir = resolve(petModelsDir())
    absSrc = resolve(dir, sub)
    if (!absSrc.startsWith(dir)) throw new Error('越界自定义模型路径')
  } else {
    if (typeof root !== 'string' || root.trim() === '') {
      throw new Error('请先在工作台设置资料库根目录')
    }
    absSrc = resolve(root, cleanRel)
    if (!absSrc.startsWith(resolve(root))) throw new Error('越界模型路径')
  }

  const ext = extname(absSrc).toLowerCase()
  if (!ALLOWED_MODEL_EXTS.has(ext)) {
    return { supported: false, buffer: null }
  }
  const info = await stat(absSrc)
  if (!info.isFile()) throw new Error('目标不是文件')

  const key = createHash('sha1')
    .update(`${cleanRel}|${info.size}|${Math.floor(info.mtimeMs)}`)
    .digest('hex')
    .slice(0, 20)
  const cacheDir = modelThumbsDir()
  const cachePath = join(cacheDir, `${key}.png`)

  if (!options.force) {
    try {
      const existing = await readFile(cachePath)
      if (existing.length > 0) {
        return { supported: true, cached: true, buffer: existing }
      }
    } catch {
      /* 尚未生成缓存 */
    }
  }

  if (thumbInflight.has(key)) {
    return await thumbInflight.get(key)
  }

  const job = (async () => {
    await mkdir(cacheDir, { recursive: true })
    try {
      await stat(PET_SHELL_EXE)
    } catch {
      throw new Error('预览渲染外壳尚未就绪')
    }

    const srv = createServer(async (req, res) => {
      try {
        const u = new URL(req.url || '/', 'http://127.0.0.1')
        if (u.pathname === '/thumb.html') {
          const asset = await readPetAsset('thumb.html')
          res.writeHead(200, { 'content-type': asset.contentType, 'content-length': asset.buffer.length })
          res.end(asset.buffer)
          return
        }
        if (u.pathname.startsWith('/vendor/')) {
          const asset = await readPetAsset(u.pathname.slice(1))
          res.writeHead(200, { 'content-type': asset.contentType, 'content-length': asset.buffer.length })
          res.end(asset.buffer)
          return
        }
        if (u.pathname === '/model') {
          const buf = await readFile(absSrc)
          res.writeHead(200, {
            'content-type': ext === '.gltf' ? 'model/gltf+json' : 'model/gltf-binary',
            'content-length': buf.length,
          })
          res.end(buf)
          return
        }
        res.writeHead(404)
        res.end()
      } catch {
        res.writeHead(500)
        res.end()
      }
    })

    const port = await new Promise((resolvePort, rejectPort) => {
      srv.once('error', rejectPort)
      srv.listen(0, '127.0.0.1', () => {
        const addr = srv.address()
        resolvePort(typeof addr === 'object' && addr ? addr.port : 0)
      })
    })

    try {
      const url = `http://127.0.0.1:${port}/thumb.html`
      await new Promise((resolveRun, rejectRun) => {
        const child = spawn(PET_SHELL_EXE, ['--thumb', '--url', url, '--out', cachePath], {
          cwd: dirname(PET_SHELL_EXE),
          windowsHide: true,
          stdio: 'ignore',
        })
        child.on('error', rejectRun)
        child.on('close', (code) => {
          if (code === 0) resolveRun()
          else rejectRun(new Error(`3D 预览图生成失败 (${code})`))
        })
      })
      const png = await readFile(cachePath)
      return { supported: true, cached: false, buffer: png }
    } finally {
      try { srv.close() } catch {}
    }
  })()

  thumbInflight.set(key, job)
  try {
    return await job
  } finally {
    thumbInflight.delete(key)
  }
}
