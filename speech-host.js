// speech-host.js —— 工作台「配音台」后端（小米 MiMo + 豆包语音 TTS / ASR + 音效资源 + 配置持久化）
//
// 职责：
//   1. 配置持久化（$DSH_HOME/dsh-notes/speech-settings.json），仅保留小米 MiMo 与豆包两组模型；
//   2. TTS 语音合成：小米 MiMo HTTP（mimo-v2.5-tts / mimo-v2.5-tts-voicedesign）+ 豆包 WebSocket 双向流式（seed-tts-2.0 / seed-icl-2.0）；
//   3. ASR 语音识别：DSH 原生 / 小米 MiMo (mimo-v2.5-asr) / 豆包语音 (volc.bigasr.auc_turbo / volc.seedasr.auc)，并向 DSH speechToText 注册；
//   4. 文本清理与按句切段、导出音频落盘到 素材/音频/、以及主界面音效静态资源服务。
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { dataDir } from './store.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const AUDIO_DIR = join(HERE, 'speech', 'audio')

const XIAOMI_DEFAULT_BASE_URL = 'https://api.xiaomimimo.com/v1'
const XIAOMI_TOKEN_PLAN_BASE_URL = 'https://token-plan-cn.xiaomimimo.com/v1'
const DOUBAO_TTS_ENDPOINT = 'wss://openspeech.bytedance.com/api/v3/tts/bidirection'
const DOUBAO_AGENT_PLAN_TTS_ENDPOINT = 'wss://openspeech.bytedance.com/api/v3/plan/tts/bidirection'
const DOUBAO_ASR_FLASH_ENDPOINT = 'https://openspeech.bytedance.com/api/v3/auc/bigmodel/recognize/flash'

export const XIAOMI_VOICES = [
  { id: 'bingtang', value: '冰糖', summary: '活泼少女' },
  { id: 'moli', value: '茉莉', summary: '知性女声' },
  { id: 'suda', value: '苏打', summary: '阳光少年' },
  { id: 'baihua', value: '白桦', summary: '成熟男声' },
  { id: 'mia', value: 'Mia', summary: 'Lively girl · 英文' },
  { id: 'chloe', value: 'Chloe', summary: 'Witty Grace · 英文' },
  { id: 'milo', value: 'Milo', summary: 'Sunny boy · 英文' },
  { id: 'dean', value: 'Dean', summary: 'Steady Gentle · 英文' },
]

export const XIAOMI_VOICE_DESIGN_PRESETS = [
  { id: 'energetic-girl', label: '鲸鱼娘', summary: '清甜灵动', prompt: 'A bright, youthful female voice around 16-20. Sweet, soft and slightly nasal, with a lazy yet cheerful energy. Sentence endings often lift playfully. Normally light and lively; turns earnest yet soft when serious.' },
  { id: 'liang-wenfeng', label: '梁文峰', summary: '理性克制', prompt: '成年男性 35–40 岁,普通话,温和克制的中低音,声线清晰自然,声音偏亮不沉闷,略带书卷气和理工感,语速中等偏慢,停顿审慎,表达理性简洁,情绪稳定,不夸张。' },
  { id: 'asmr-whisper', label: '沈听澜', summary: 'ASMR低语', prompt: '女性18-20岁,轻柔耳语带微弱气息,普通话,声线细腻清晰,私密温柔感,安静平和带轻柔低语,语速缓慢音量很轻,私密低语场景。' },
  { id: 'young-man', label: '江予辰', summary: '阳光少年', prompt: '男性青年16-22岁,清亮干净的中高音带少年感,普通话标准无口音,轻快明亮的活力声线,气息轻盈吐字利索,语速偏快语调自然上扬。' },
  { id: 'gentle-girlfriend', label: '张子苜', summary: '温柔陪伴', prompt: '年轻女性16-22岁,声线柔软细腻,低饱和带微微暖意,标准普通话,温柔亲密的邻家风格,语速偏慢,语调轻柔连贯。' },
  { id: 'tech-explainer', label: '周砚川', summary: '科技解说', prompt: '成年男性25-35岁,清晰利落中音、干净偏冷,标准普通话,精准干练的都市精英感,语速中等偏快、语调平稳,理性简洁。' },
  { id: 'girl-next-door', label: '陈念安', summary: '邻家甜声', prompt: '年轻女性20-25岁,柔润清甜带撒娇感,普通话,清澈明亮的少女音,轻松温柔的亲近感,中等偏快语速。' },
  { id: 'documentary-narrator', label: '陆远山', summary: '纪录片旁白', prompt: '男性40-50岁,低沉醇厚有胸腔共鸣,普通话,稳重可靠的叙事者风格,语速中等偏慢,语调沉稳克制带叙事纵深感。' },
  { id: 'news-anchor', label: '顾知微', summary: '沉稳播报', prompt: '专业新闻播音女主持,成年女性30-40岁,普通话标准无口音,声线中低音区饱满清晰,端庄知性沉稳,语气克制权威。' },
  { id: 'suspense-narrator', label: '裴沉舟', summary: '悬疑旁白', prompt: '男性中年30-40岁,低沉沉稳带神秘磁性,普通话,压抑克制的叙事风格,语速缓慢均匀,情绪冷静悬疑。' },
]

export const DOUBAO_VOICES = [
  ['Vivi 2.0', 'zh_female_vv_uranus_bigtts', '通用'],
  ['知性灿灿 2.0', 'zh_female_cancan_uranus_bigtts', '角色'],
  ['撒娇学妹 2.0', 'zh_female_sajiaoxuemei_uranus_bigtts', '角色'],
  ['爽快思思 2.0', 'zh_female_shuangkuaisisi_uranus_bigtts', '通用'],
  ['少年梓辛 2.0', 'zh_male_shaonianzixin_uranus_bigtts', '通用'],
  ['猴哥 2.0', 'zh_male_sunwukong_uranus_bigtts', '配音'],
  ['黑猫侦探社咪仔 2.0', 'zh_female_mizai_uranus_bigtts', '配音'],
  ['儒雅逸辰 2.0', 'zh_male_ruyayichen_uranus_bigtts', '配音'],
  ['TVB女声 2.0', 'zh_female_tvbnv_uranus_bigtts', '通用'],
  ['四郎 2.0', 'zh_male_silang_uranus_bigtts', '角色'],
  ['熊二 2.0', 'zh_male_xionger_uranus_bigtts', '角色'],
  ['樱桃丸子 2.0', 'zh_female_yingtaowanzi_uranus_bigtts', '角色'],
  ['高冷御姐 2.0', 'zh_female_gaolengyujie_uranus_bigtts', '通用'],
  ['傲娇霸总 2.0', 'zh_male_aojiaobazong_uranus_bigtts', '通用'],
  ['悬疑解说 2.0', 'zh_male_xuanyijieshuo_uranus_bigtts', '阅读'],
  ['小何 2.0', 'zh_female_xiaohe_uranus_bigtts', '通用'],
  ['云舟 2.0', 'zh_male_m191_uranus_bigtts', '通用'],
  ['小天 2.0', 'zh_male_taocheng_uranus_bigtts', '通用'],
  ['清澈梓梓 2.0', 'zh_female_qingchezizi_uranus_bigtts', '通用'],
  ['女雷神 2.0', 'zh_female_nvleishen_uranus_bigtts', '角色'],
  ['直率英子 2.0', 'zh_female_zhishuaiyingzi_uranus_bigtts', '角色'],
  ['玲玲姐姐 2.0', 'zh_female_lingling_uranus_bigtts', '角色'],
  ['鲁班七号 2.0', 'zh_male_lubanqihao_uranus_bigtts', '角色'],
  ['春日部姐姐 2.0', 'zh_female_chunribu_uranus_bigtts', '角色'],
  ['温柔妈妈 2.0', 'zh_female_wenroumama_uranus_bigtts', '通用'],
  ['霸气青叔 2.0', 'zh_male_baqiqingshu_uranus_bigtts', '阅读'],
  ['深夜播客 2.0', 'zh_male_shenyeboke_uranus_bigtts', '通用'],
  ['儿童绘本 2.0', 'zh_female_xiaoxue_uranus_bigtts', '阅读'],
].map(([name, value, scene]) => ({ name, value, scene }))

export const DEFAULT_SPEECH_SETTINGS = {
  enabled: true,
  provider: 'xiaomi', // 'xiaomi' | 'doubao'
  // 小米 MiMo
  xiaomiApiKey: '',
  xiaomiBaseURL: XIAOMI_DEFAULT_BASE_URL,
  xiaomiModel: 'mimo-v2.5-tts', // 'mimo-v2.5-tts' | 'mimo-v2.5-tts-voicedesign'
  xiaomiVoice: '冰糖',
  xiaomiVoiceDesignPrompt: '青年女性，声线清亮、亲切自然，吐字清楚，语速适中，情绪温柔克制。',
  xiaomiInstruction: '请忠实朗读原文，根据文本语气自然表达，不添加或改写内容。',
  // 豆包语音
  doubaoApiKey: '',
  doubaoModel: 'seed-tts-2.0', // 'seed-tts-2.0' | 'seed-icl-2.0'
  doubaoVoice: 'zh_female_vv_uranus_bigtts',
  doubaoClonedVoice: '',
  doubaoInstruction: '',
  // 播放与播报
  voiceVolume: 0.9,
  voiceRate: 1.0,
  autoPlayMain: false,
  autoPlayWorkbench: false,
  broadcastEvents: true,
  readScope: 'smart', // 'smart' | 'full' | 'concise'
  // 主界面音效
  soundEnabled: true,
  soundVolume: 0.7,
  taskSounds: true,
  clickSounds: true,
  // 语音识别 (ASR)
  asrProvider: 'dsh', // 'dsh' | 'xiaomi' | 'doubao'
  asrLanguage: 'auto', // 'auto' | 'zh' | 'en'
  xiaomiAsrModel: 'mimo-v2.5-asr',
  doubaoAsrResourceId: 'volc.bigasr.auc_turbo',
  doubaoAsrApiKey: '',
}

function settingsFilePath() {
  return join(dataDir(), 'speech-settings.json')
}

function clamp(n, min, max, fallback) {
  const v = Number(n)
  if (!Number.isFinite(v)) return fallback
  return Math.max(min, Math.min(max, v))
}

export function normalizeSpeechSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  return {
    enabled: src.enabled !== false,
    provider: src.provider === 'doubao' ? 'doubao' : 'xiaomi',
    xiaomiApiKey: typeof src.xiaomiApiKey === 'string' ? src.xiaomiApiKey.trim() : '',
    xiaomiBaseURL: typeof src.xiaomiBaseURL === 'string' && /^https?:\/\//i.test(src.xiaomiBaseURL.trim())
      ? src.xiaomiBaseURL.trim().replace(/\/+$/, '')
      : XIAOMI_DEFAULT_BASE_URL,
    xiaomiModel: src.xiaomiModel === 'mimo-v2.5-tts-voicedesign' ? 'mimo-v2.5-tts-voicedesign' : 'mimo-v2.5-tts',
    xiaomiVoice: typeof src.xiaomiVoice === 'string' && src.xiaomiVoice.trim() ? src.xiaomiVoice.trim() : '冰糖',
    xiaomiVoiceDesignPrompt: typeof src.xiaomiVoiceDesignPrompt === 'string' && src.xiaomiVoiceDesignPrompt.trim()
      ? src.xiaomiVoiceDesignPrompt.trim()
      : DEFAULT_SPEECH_SETTINGS.xiaomiVoiceDesignPrompt,
    xiaomiInstruction: typeof src.xiaomiInstruction === 'string' ? src.xiaomiInstruction : DEFAULT_SPEECH_SETTINGS.xiaomiInstruction,
    doubaoApiKey: typeof src.doubaoApiKey === 'string' ? src.doubaoApiKey.trim() : '',
    doubaoModel: src.doubaoModel === 'seed-icl-2.0' ? 'seed-icl-2.0' : 'seed-tts-2.0',
    doubaoVoice: typeof src.doubaoVoice === 'string' && src.doubaoVoice.trim() ? src.doubaoVoice.trim() : 'zh_female_vv_uranus_bigtts',
    doubaoClonedVoice: typeof src.doubaoClonedVoice === 'string' ? src.doubaoClonedVoice.trim() : '',
    doubaoInstruction: typeof src.doubaoInstruction === 'string' ? src.doubaoInstruction : '',
    voiceVolume: clamp(src.voiceVolume, 0, 1, 0.9),
    voiceRate: clamp(src.voiceRate, 0.5, 2.0, 1.0),
    autoPlayMain: Boolean(src.autoPlayMain),
    autoPlayWorkbench: Boolean(src.autoPlayWorkbench),
    broadcastEvents: src.broadcastEvents !== false,
    readScope: ['smart', 'full', 'concise'].includes(src.readScope) ? src.readScope : 'smart',
    soundEnabled: src.soundEnabled !== false,
    soundVolume: clamp(src.soundVolume, 0, 1, 0.7),
    taskSounds: src.taskSounds !== false,
    clickSounds: src.clickSounds !== false,
    asrProvider: ['dsh', 'xiaomi', 'doubao'].includes(src.asrProvider) ? src.asrProvider : 'dsh',
    asrLanguage: ['auto', 'zh', 'en'].includes(src.asrLanguage) ? src.asrLanguage : 'auto',
    xiaomiAsrModel: typeof src.xiaomiAsrModel === 'string' && src.xiaomiAsrModel.trim() ? src.xiaomiAsrModel.trim() : 'mimo-v2.5-asr',
    doubaoAsrResourceId: typeof src.doubaoAsrResourceId === 'string' && src.doubaoAsrResourceId.trim() ? src.doubaoAsrResourceId.trim() : 'volc.bigasr.auc_turbo',
    doubaoAsrApiKey: typeof src.doubaoAsrApiKey === 'string' ? src.doubaoAsrApiKey.trim() : '',
  }
}

export async function readSpeechSettings() {
  try {
    const txt = await readFile(settingsFilePath(), 'utf8')
    return normalizeSpeechSettings(JSON.parse(txt))
  } catch {
    return { ...DEFAULT_SPEECH_SETTINGS }
  }
}

function maskKey(k) {
  const s = String(k || '').trim()
  if (!s) return ''
  if (s.length <= 8) return '••••'
  return s.slice(0, 4) + '••••' + s.slice(-4)
}

export async function readPublicSpeechSettings() {
  const s = await readSpeechSettings()
  return {
    ...s,
    xiaomiApiKey: '',
    doubaoApiKey: '',
    doubaoAsrApiKey: '',
    hasXiaomiKey: s.xiaomiApiKey.length > 0,
    hasDoubaoKey: s.doubaoApiKey.length > 0,
    hasDoubaoAsrKey: s.doubaoAsrApiKey.length > 0,
    xiaomiApiKeyMasked: maskKey(s.xiaomiApiKey),
    doubaoApiKeyMasked: maskKey(s.doubaoApiKey),
    doubaoAsrApiKeyMasked: maskKey(s.doubaoAsrApiKey),
    catalog: {
      xiaomiVoices: XIAOMI_VOICES,
      xiaomiVoiceDesignPresets: XIAOMI_VOICE_DESIGN_PRESETS,
      doubaoVoices: DOUBAO_VOICES,
    },
  }
}

export async function writeSpeechSettings(patch) {
  const cur = await readSpeechSettings()
  const p = patch && typeof patch === 'object' ? patch : {}
  const merged = { ...cur, ...p }
  // 留空字符串时不清空已有密钥，只有显式传 clear*Key: true 才清空
  if (p.clearXiaomiKey) merged.xiaomiApiKey = ''
  else if (typeof p.xiaomiApiKey === 'string' && p.xiaomiApiKey.trim() === '') merged.xiaomiApiKey = cur.xiaomiApiKey
  if (p.clearDoubaoKey) merged.doubaoApiKey = ''
  else if (typeof p.doubaoApiKey === 'string' && p.doubaoApiKey.trim() === '') merged.doubaoApiKey = cur.doubaoApiKey
  if (p.clearDoubaoAsrKey) merged.doubaoAsrApiKey = ''
  else if (typeof p.doubaoAsrApiKey === 'string' && p.doubaoAsrApiKey.trim() === '') merged.doubaoAsrApiKey = cur.doubaoAsrApiKey

  const next = normalizeSpeechSettings(merged)
  const file = settingsFilePath()
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify(next, null, 2), 'utf8')
  return await readPublicSpeechSettings()
}

// ── 文本清洗与切段 ─────────────────────────────────────────────────────────────

export function prepareSpeakableText(raw, scope = 'full') {
  let text = String(raw || '')
  // 去掉 YAML front-matter
  text = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')
  // 去掉代码块
  text = text.replace(/```[\s\S]*?```/g, '（略过代码块）')
  // 去掉行内代码反引号但保留文字
  text = text.replace(/`([^`]+)`/g, '$1')
  // 去掉图片语法
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  // Markdown 链接保留显示文字
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  // 去掉裸 URL
  text = text.replace(/https?:\/\/\S+/gi, '')
  // 去掉 Markdown 标题/引用/列表/粗斜体符号
  text = text.replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
  text = text.replace(/^[ \t]*>[ \t]?/gm, '')
  text = text.replace(/^[ \t]*[-*+][ \t]+/gm, '')
  text = text.replace(/(\*\*|__|\*|_|~~)/g, '')
  text = text.replace(/:::choices[\s\S]*?:::/g, '')
  text = text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()

  if (scope === 'concise' && text.length > 260) {
    const cut = text.slice(0, 260)
    const lastStop = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('！'), cut.lastIndexOf('？'), cut.lastIndexOf('\n'))
    text = lastStop > 60 ? cut.slice(0, lastStop + 1) : cut
  } else if (scope === 'smart' && text.length > 900) {
    const cut = text.slice(0, 900)
    const lastStop = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('！'), cut.lastIndexOf('？'), cut.lastIndexOf('\n'))
    text = lastStop > 120 ? cut.slice(0, lastStop + 1) : cut
  }
  return text.trim()
}

export function splitTextSegments(text, maxChars = 220) {
  const clean = String(text || '').trim()
  if (!clean) return []
  const paras = clean.split(/\n+/).map((p) => p.trim()).filter(Boolean)
  const out = []
  let buf = ''
  const flush = () => {
    if (buf.trim()) out.push(buf.trim())
    buf = ''
  }
  for (const para of paras) {
    const sentences = para.split(/(?<=[。！？!?；;])/).map((s) => s.trim()).filter(Boolean)
    for (const s of sentences) {
      if (s.length > maxChars) {
        flush()
        for (let i = 0; i < s.length; i += maxChars) {
          out.push(s.slice(i, i + maxChars))
        }
        continue
      }
      if ((buf + s).length > maxChars && buf) {
        flush()
      }
      buf += s
    }
    flush()
  }
  return out
}

// ── 小米 MiMo TTS ─────────────────────────────────────────────────────────────

function resolveXiaomiEndpoint(apiKey, baseURL) {
  const base = (baseURL || XIAOMI_DEFAULT_BASE_URL).trim().replace(/\/+$/, '')
  if (apiKey.startsWith('tp-') && base === XIAOMI_DEFAULT_BASE_URL) {
    return `${XIAOMI_TOKEN_PLAN_BASE_URL}/chat/completions`
  }
  return `${base}/chat/completions`
}

async function synthesizeXiaomi(settings, text, format = 'mp3', signal) {
  const apiKey = settings.xiaomiApiKey.trim()
  if (!apiKey) throw new Error('尚未配置小米 MiMo API Key，请先在「配音台」填写')
  const endpoint = resolveXiaomiEndpoint(apiKey, settings.xiaomiBaseURL)
  const isDesign = settings.xiaomiModel === 'mimo-v2.5-tts-voicedesign'
  const messages = []
  if (isDesign) {
    messages.push({ role: 'system', content: settings.xiaomiVoiceDesignPrompt || DEFAULT_SPEECH_SETTINGS.xiaomiVoiceDesignPrompt })
    messages.push({ role: 'user', content: text })
  } else {
    const inst = (settings.xiaomiInstruction || '').trim()
    if (inst) messages.push({ role: 'system', content: inst })
    messages.push({ role: 'user', content: text })
  }

  const audioCfg = isDesign
    ? { format }
    : { format, voice: settings.xiaomiVoice || '冰糖' }

  const res = await fetch(endpoint, {
    method: 'POST',
    signal,
    headers: {
      authorization: `Bearer ${apiKey}`,
      'content-type': 'application/json',
      accept: 'application/json',
      'user-agent': 'dsh-doclib-speech',
    },
    body: JSON.stringify({
      model: isDesign ? 'mimo-v2.5-tts' : settings.xiaomiModel,
      messages,
      audio: audioCfg,
      stream: false,
    }),
  })
  const parsed = await res.json().catch(() => null)
  if (!res.ok) {
    const detail = parsed?.error?.message || parsed?.message || `HTTP ${res.status}`
    throw new Error(`小米 TTS 合成失败：${detail}`)
  }
  const b64 = parsed?.choices?.[0]?.message?.audio?.data
  if (typeof b64 !== 'string' || !b64) {
    throw new Error('小米 TTS 未返回音频数据')
  }
  return {
    buffer: Buffer.from(b64, 'base64'),
    contentType: format === 'wav' ? 'audio/wav' : 'audio/mpeg',
    format,
  }
}

// ── 豆包语音 WebSocket 双向流式 TTS ───────────────────────────────────────────

const DoubaoEvent = {
  StartConnection: 1,
  FinishConnection: 2,
  ConnectionStarted: 50,
  ConnectionFailed: 51,
  ConnectionFinished: 52,
  StartSession: 100,
  FinishSession: 102,
  SessionStarted: 150,
  SessionFinished: 152,
  SessionFailed: 153,
  TaskRequest: 200,
  TTSSentenceStart: 350,
  TTSSentenceEnd: 351,
  TTSResponse: 352,
  TTSSubtitle: 364,
}

const DOUBAO_CONN_EVENTS = new Set([1, 2, 50, 51, 52])
const DOUBAO_CONN_RESPS = new Set([50, 51, 52])

function encodeDoubaoFrame(event, payload = {}, sessionId = '') {
  const data = Buffer.from(JSON.stringify(payload))
  const id = Buffer.from(sessionId)
  const hasSession = !DOUBAO_CONN_EVENTS.has(event)
  const frame = Buffer.alloc(4 + 4 + (hasSession ? 4 + id.length : 0) + 4 + data.length)
  frame.set([0x11, 0x14, 0x10, 0])
  frame.writeInt32BE(event, 4)
  let offset = 8
  if (hasSession) {
    frame.writeUInt32BE(id.length, offset)
    offset += 4
    id.copy(frame, offset)
    offset += id.length
  }
  frame.writeUInt32BE(data.length, offset)
  data.copy(frame, offset + 4)
  return frame
}

function decodeDoubaoFrame(data) {
  const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data)
  if (bytes.length < 4 || (bytes[0] >> 4) !== 1) throw new Error('豆包协议帧无效')
  let offset = (bytes[0] & 15) * 4
  const type = bytes[1] >> 4
  const flags = bytes[1] & 15
  const compression = bytes[2] & 15
  const readInt = (signed = false) => {
    const v = signed ? bytes.readInt32BE(offset) : bytes.readUInt32BE(offset)
    offset += 4
    return v
  }
  const readField = () => {
    const len = readInt(false)
    const buf = bytes.subarray(offset, offset + len)
    offset += len
    return buf
  }
  let errorCode
  if (type === 15) errorCode = readInt(false)
  else if ((flags & 3) === 1 || (flags & 3) === 3) readInt(true)
  const event = (flags & 4) ? readInt(true) : 0
  const sessionId = (flags & 4) && !DOUBAO_CONN_EVENTS.has(event) ? readField().toString('utf8') : ''
  const connectId = DOUBAO_CONN_RESPS.has(event) ? readField().toString('utf8') : ''
  let payload = readField()
  if (compression === 1) payload = gunzipSync(payload)
  return { type, event, sessionId, connectId, errorCode, payload }
}

let cachedWsCtor = null
async function loadWsCtor() {
  if (cachedWsCtor) return cachedWsCtor
  const mod = await import('ws')
  cachedWsCtor = mod.default || mod.WebSocket || mod
  return cachedWsCtor
}

async function synthesizeDoubao(settings, text, format = 'mp3', signal) {
  const apiKey = settings.doubaoApiKey.trim()
  if (!apiKey) throw new Error('尚未配置豆包语音 API Key，请先在「配音台」填写')
  const WS = await loadWsCtor()
  const speaker = settings.doubaoModel === 'seed-icl-2.0'
    ? (settings.doubaoClonedVoice || settings.doubaoVoice)
    : settings.doubaoVoice
  const speechRate = Math.round((clamp(settings.voiceRate, 0.5, 2.0, 1.0) - 1) * 100)
  const inst = (settings.doubaoInstruction || '').trim()
  const reqParams = {
    speaker,
    ...(settings.doubaoModel === 'seed-icl-2.0' ? { model: 'seed-tts-2.0-standard' } : {}),
    ...(settings.doubaoModel === 'seed-tts-2.0' && inst ? { additions: JSON.stringify({ context_texts: [inst] }) } : {}),
    audio_params: { format: format === 'wav' ? 'pcm' : 'mp3', sample_rate: 24000, speech_rate: speechRate },
  }

  const runOnce = (endpoint) => new Promise((resolveRun, rejectRun) => {
    const sessionId = randomUUID()
    const connectId = randomUUID()
    const headers = {
      'X-Api-Key': apiKey,
      'X-Api-Resource-Id': settings.doubaoModel || 'seed-tts-2.0',
      'X-Api-Connect-Id': connectId,
    }
    const chunks = []
    let settled = false
    const ws = new WS(endpoint, { headers, maxPayload: 16 * 1024 * 1024, handshakeTimeout: 10000 })
    const finish = (err, buf) => {
      if (settled) return
      settled = true
      try { ws.terminate() } catch {}
      if (err) rejectRun(err)
      else resolveRun(buf)
    }
    const onAbort = () => finish(new Error('豆包 TTS 已取消'))
    if (signal) signal.addEventListener('abort', onAbort, { once: true })

    ws.on('unexpected-response', (_req, resp) => {
      const code = resp.statusCode || 502
      const err = new Error(`豆包握手失败 (HTTP ${code})`)
      err.httpStatus = code
      finish(err)
    })
    ws.on('error', (err) => finish(new Error(`豆包连接失败：${err.message || err}`)))
    ws.on('open', () => {
      ws.send(encodeDoubaoFrame(DoubaoEvent.StartConnection, {}, sessionId))
    })
    ws.on('message', (raw, isBinary) => {
      if (!isBinary) return
      try {
        const frame = decodeDoubaoFrame(raw)
        if (frame.errorCode !== undefined || frame.event === DoubaoEvent.ConnectionFailed || frame.event === DoubaoEvent.SessionFailed) {
          let msg = '豆包合成失败'
          try { const d = JSON.parse(frame.payload.toString('utf8')); msg = d.message || msg } catch {}
          finish(new Error(msg))
          return
        }
        if (frame.event === DoubaoEvent.ConnectionStarted) {
          ws.send(encodeDoubaoFrame(DoubaoEvent.StartSession, {
            user: { uid: 'dsh-doclib' },
            event: DoubaoEvent.StartSession,
            namespace: 'BidirectionalTTS',
            req_params: reqParams,
          }, sessionId))
        } else if (frame.event === DoubaoEvent.SessionStarted) {
          ws.send(encodeDoubaoFrame(DoubaoEvent.TaskRequest, {
            user: { uid: 'dsh-doclib' },
            event: DoubaoEvent.TaskRequest,
            namespace: 'BidirectionalTTS',
            req_params: { ...reqParams, text },
          }, sessionId))
          ws.send(encodeDoubaoFrame(DoubaoEvent.FinishSession, {}, sessionId))
        } else if (frame.event === DoubaoEvent.TTSResponse && frame.type === 11) {
          if (frame.payload.length > 0) chunks.push(Buffer.from(frame.payload))
        } else if (frame.event === DoubaoEvent.SessionFinished) {
          ws.send(encodeDoubaoFrame(DoubaoEvent.FinishConnection, {}, sessionId))
          if (chunks.length === 0) finish(new Error('豆包未返回音频数据'))
          else finish(null, Buffer.concat(chunks))
        }
      } catch (err) {
        finish(err)
      }
    })
    ws.on('close', () => {
      if (!settled) {
        if (chunks.length > 0) finish(null, Buffer.concat(chunks))
        else finish(new Error('豆包连接提前关闭'))
      }
    })
  })

  const firstEndpoint = apiKey.startsWith('ark-') ? DOUBAO_AGENT_PLAN_TTS_ENDPOINT : DOUBAO_TTS_ENDPOINT
  let audioBuf
  try {
    audioBuf = await runOnce(firstEndpoint)
  } catch (err) {
    if (firstEndpoint === DOUBAO_TTS_ENDPOINT && (err.httpStatus === 401 || err.httpStatus === 403)) {
      audioBuf = await runOnce(DOUBAO_AGENT_PLAN_TTS_ENDPOINT)
    } else {
      throw err
    }
  }
  return {
    buffer: audioBuf,
    contentType: format === 'wav' ? 'audio/wav' : 'audio/mpeg',
    format: format === 'wav' ? 'wav' : 'mp3',
  }
}

export async function synthesizeSpeech({ text, provider, format = 'mp3', scope, override } = {}) {
  const base = await readSpeechSettings()
  const settings = override && typeof override === 'object' ? normalizeSpeechSettings({ ...base, ...override }) : base
  const cleanText = prepareSpeakableText(text, scope || 'full')
  if (!cleanText) throw new Error('没有可朗读的文本内容')
  const useProvider = provider === 'doubao' || provider === 'xiaomi' ? provider : settings.provider
  const signal = AbortSignal.timeout(90000)
  if (useProvider === 'doubao') {
    return await synthesizeDoubao(settings, cleanText, format, signal)
  }
  return await synthesizeXiaomi(settings, cleanText, format, signal)
}

export async function exportSpeechToVault(root, { text, title = '配音音频', provider, format = 'mp3' } = {}) {
  if (typeof root !== 'string' || !root.trim()) throw new Error('尚未设置工作台根目录')
  const { buffer, format: fmt } = await synthesizeSpeech({ text, provider, format })
  const safeTitle = String(title || '配音音频').replace(/[\\/:*?"<>|\r\n]+/g, '_').slice(0, 48) || '配音音频'
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
  const fileName = `${safeTitle}_${stamp}.${fmt}`
  const dir = join(resolve(root), '素材', '音频')
  await mkdir(dir, { recursive: true })
  const abs = join(dir, fileName)
  await writeFile(abs, buffer)
  return { ok: true, path: `素材/音频/${fileName}`, size: buffer.length, format: fmt }
}

// ── ASR 语音识别（小米 MiMo / 豆包语音 / DSH 原生） ────────────────────────────

export async function transcribeWithXiaomi(audioBase64, settings, language, signal) {
  const apiKey = settings.xiaomiApiKey.trim()
  if (!apiKey) throw new Error('尚未配置小米 MiMo API Key，无法使用小米语音识别')
  const endpoint = resolveXiaomiEndpoint(apiKey, settings.xiaomiBaseURL)
  const lang = language && language !== 'auto' ? language : (settings.asrLanguage !== 'auto' ? settings.asrLanguage : 'auto')
  const dataUrl = audioBase64.startsWith('data:') ? audioBase64 : `data:audio/wav;base64,${audioBase64}`
  const body = {
    model: settings.xiaomiAsrModel || 'mimo-v2.5-asr',
    messages: [
      {
        role: 'user',
        content: [
          { type: 'input_audio', input_audio: { data: dataUrl, format: 'wav' } },
        ],
      },
    ],
    ...(lang !== 'auto' ? { asr_options: { language: lang } } : {}),
  }
  const res = await fetch(endpoint, {
    method: 'POST',
    signal,
    headers: {
      authorization: `Bearer ${apiKey}`,
      'content-type': 'application/json',
      'user-agent': 'dsh-doclib-speech',
    },
    body: JSON.stringify(body),
  })
  const parsed = await res.json().catch(() => null)
  if (!res.ok) {
    const detail = parsed?.error?.message || parsed?.message || `HTTP ${res.status}`
    throw new Error(`小米语音识别失败：${detail}`)
  }
  const content = parsed?.choices?.[0]?.message?.content
  const text = typeof content === 'string'
    ? content.trim()
    : Array.isArray(content)
      ? content.map((c) => (typeof c === 'string' ? c : c?.text || '')).join('').trim()
      : ''
  return { text, provider: 'xiaomi-mimo-asr' }
}

export async function transcribeWithDoubao(audioBase64, settings, _language, signal) {
  const apiKey = (settings.doubaoAsrApiKey || settings.doubaoApiKey || '').trim()
  if (!apiKey) throw new Error('尚未配置豆包 API Key，无法使用豆包语音识别')
  const cleanB64 = audioBase64.replace(/^data:[^;]+;base64,/i, '').trim()
  const res = await fetch(DOUBAO_ASR_FLASH_ENDPOINT, {
    method: 'POST',
    signal,
    headers: {
      'X-Api-Key': apiKey,
      'X-Api-Resource-Id': settings.doubaoAsrResourceId || 'volc.bigasr.auc_turbo',
      'X-Api-Request-Id': randomUUID(),
      'X-Api-Sequence': '-1',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      user: { uid: 'dsh-doclib' },
      audio: { data: cleanB64 },
      request: { model_name: 'bigmodel', enable_itn: true, enable_punc: true },
    }),
  })
  const parsed = await res.json().catch(() => null)
  const statusCode = res.headers.get('x-api-status-code') || ''
  if (!res.ok || (statusCode && statusCode !== '20000000')) {
    const detail = res.headers.get('x-api-message') || parsed?.message || parsed?.error?.message || `HTTP ${res.status}`
    throw new Error(`豆包语音识别失败：${detail}`)
  }
  const text = typeof parsed?.result?.text === 'string'
    ? parsed.result.text.trim()
    : (Array.isArray(parsed?.result) ? parsed.result.map((r) => r?.text || '').join('').trim() : '')
  return { text, provider: 'doubao-asr' }
}

export async function transcribeSpeechUnified({ audioBase64, providerId, language, webCtx } = {}) {
  const settings = await readSpeechSettings()
  const chosen = providerId === 'xiaomi' || providerId === 'xiaomi-mimo-asr'
    ? 'xiaomi'
    : providerId === 'doubao' || providerId === 'doubao-asr'
      ? 'doubao'
      : providerId === 'dsh'
        ? 'dsh'
        : settings.asrProvider
  const signal = AbortSignal.timeout(60000)

  if (chosen === 'xiaomi') {
    const r = await transcribeWithXiaomi(audioBase64, settings, language, signal)
    return { ok: true, text: r.text, provider: r.provider, language: language || settings.asrLanguage }
  }
  if (chosen === 'doubao') {
    const r = await transcribeWithDoubao(audioBase64, settings, language, signal)
    return { ok: true, text: r.text, provider: r.provider, language: language || settings.asrLanguage }
  }

  // DSH 原生语音识别
  const sc = webCtx && typeof webCtx.get === 'function' ? webCtx.get('speechController') : undefined
  const stt = webCtx && typeof webCtx.get === 'function' ? webCtx.get('speechToText') : undefined
  let result
  if (sc && typeof sc.transcribe === 'function') {
    result = await sc.transcribe({
      audioBase64,
      ...(typeof providerId === 'string' && providerId !== '' && providerId !== 'dsh' ? { providerId } : {}),
      ...(typeof language === 'string' && language !== '' ? { language } : {}),
    }, signal)
  } else if (stt && typeof stt.resolve === 'function' && typeof stt.transcribe === 'function') {
    const audio = Buffer.from(audioBase64, 'base64')
    const spec = stt.resolve({
      audio,
      ...(typeof providerId === 'string' && providerId !== '' && providerId !== 'dsh' ? { providerId } : {}),
      ...(typeof language === 'string' && language !== '' ? { language } : {}),
    })
    result = await stt.transcribe(spec, signal)
  } else {
    throw new Error('当前 DSH 环境未启用原生语音识别，可在「配音台」切换为小米或豆包语音识别')
  }
  return {
    ok: true,
    text: typeof result?.text === 'string' ? result.text.trim() : '',
    provider: result?.provider || 'dsh-native',
    language: result?.language || language || 'auto',
  }
}

/** 向 DSH 原生 speechToText 服务注册小米和豆包识别器，让 DSH 主界面也能切换使用。 */
export function registerDshAsrProviders(ctx) {
  if (!ctx || typeof ctx.inject !== 'function') return
  try {
    ctx.inject(['speechToText'], (child) => {
      const stt = child.speechToText
      if (!stt || typeof stt.register !== 'function') return
      const makeProvider = (id, name, fn) => ({
        id,
        name,
        location: 'cloud',
        languages: ['auto', 'zh', 'en'],
        preparation: { phase: 'ready' },
        async transcribe(spec, signal) {
          const settings = await readSpeechSettings()
          const b64 = Buffer.from(spec.audio).toString('base64')
          const r = await fn(b64, settings, spec.language || 'auto', signal)
          return { text: r.text, provider: id, language: spec.language || 'auto' }
        },
      })
      const disposers = []
      try { disposers.push(stt.register(makeProvider('xiaomi-mimo-asr', '小米 MiMo 语音识别', transcribeWithXiaomi))) } catch {}
      try { disposers.push(stt.register(makeProvider('doubao-asr', '豆包语音识别', transcribeWithDoubao))) } catch {}
      child.effect(() => () => {
        for (const d of disposers) {
          try { void d() } catch {}
        }
      }, 'dsh-doclib: asr providers')
    })
  } catch {
    /* 当前宿主不含 speechToText 时静默跳过 */
  }
}

// ── 主界面音效静态资源 ────────────────────────────────────────────────────────

const ALLOWED_AUDIO_FILES = new Set([
  'on02.mp3', 'on03.mp3', 'off01.mp3', 'off02.mp3',
  'auto-on01.mp3', 'auto-off03.mp3', 'volume-01.mp3',
])

export async function readSpeechAudioAsset(filename) {
  const safe = String(filename || '').replace(/^\/+/, '')
  if (!ALLOWED_AUDIO_FILES.has(safe)) throw new Error('未知音效文件')
  const buffer = await readFile(join(AUDIO_DIR, safe))
  return { buffer, contentType: 'audio/mpeg' }
}
