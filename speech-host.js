// speech-host.js —— 工作台「配音台」后端（DSH 原生 + 小米 MiMo + 豆包语音 TTS / ASR + 自动抓取 DSH 密钥 + 配置持久化）
//
// 职责：
//   1. 配置持久化（$DSH_HOME/dsh-notes/speech-settings.json），统一渠道配置与默认「阅读音色」；
//   2. 自动识别并复用 DSH 已配置的模型密钥（$DSH_HOME/.credentials.yaml、profiles/desktop/cordis.patch.yml、环境变量与 DSH 官方账号登录态）；
//   3. TTS 三方合成与对比：DSH 原生 (/v1/tools/tts 24kHz PCM->WAV) + 小米 MiMo HTTP + 豆包语音 WebSocket 双向流式；
//   4. ASR 语音识别：DSH 原生 / 小米 MiMo / 豆包语音（与 TTS 共用同一条渠道密钥，无需重复配置），并向 DSH speechToText 注册；
//   5. 文本清理与按句切段、长文自动分段拼接导出音频落盘到 素材/音频/（供配音台与素材助手 doclib_tts_dub 工具直接调用）。
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { dataDir } from './store.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const AUDIO_DIR = join(HERE, 'speech', 'audio')

const XIAOMI_DEFAULT_BASE_URL = 'https://api.xiaomimimo.com/v1'
const XIAOMI_TOKEN_PLAN_CN_BASE_URL = 'https://token-plan-cn.xiaomimimo.com/v1'
const XIAOMI_TOKEN_PLAN_AMS_BASE_URL = 'https://token-plan-ams.xiaomimimo.com/v1'
const XIAOMI_TOKEN_PLAN_SGP_BASE_URL = 'https://token-plan-sgp.xiaomimimo.com/v1'
const DOUBAO_TTS_ENDPOINT = 'wss://openspeech.bytedance.com/api/v3/tts/bidirection'
const DOUBAO_AGENT_PLAN_TTS_ENDPOINT = 'wss://openspeech.bytedance.com/api/v3/plan/tts/bidirection'
const DOUBAO_ASR_FLASH_ENDPOINT = 'https://openspeech.bytedance.com/api/v3/auc/bigmodel/recognize/flash'
const DSH_TTS_PATH = '/v1/tools/tts'

let speechHostCtx = null

export function setSpeechHostContext(ctx) {
  if (ctx) speechHostCtx = ctx
}

export const DSH_NATIVE_VOICES = [
  { id: 'stella', value: 'stella', name: 'Stella', summary: 'DSH 原生自然女声' },
  { id: 'tide', value: 'tide', name: 'Tide', summary: 'DSH 原生沉稳男声' },
]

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
  // 渠道开关（单一配置弹窗复选）
  enableDsh: true,
  enableXiaomi: true,
  enableDoubao: true,
  // 默认阅读音色（形如 'xiaomi:冰糖' / 'doubao:zh_female_vv_uranus_bigtts' / 'dsh:stella'）
  readingVoice: '',
  provider: 'xiaomi', // 兼容旧字段：'dsh' | 'xiaomi' | 'doubao'
  dshVoice: 'stella',
  // 小米 MiMo
  xiaomiApiKey: '',
  xiaomiBaseURL: XIAOMI_DEFAULT_BASE_URL,
  xiaomiModel: 'mimo-v2.5-tts',
  xiaomiVoice: '冰糖',
  xiaomiVoiceDesignPrompt: '青年女性，声线清亮、亲切自然，吐字清楚，语速适中，情绪温柔克制。',
  xiaomiInstruction: '请忠实朗读原文，根据文本语气自然表达，不添加或改写内容。',
  // 豆包语音（TTS 与 ASR 共用同一条 Key）
  doubaoApiKey: '',
  doubaoModel: 'seed-tts-2.0',
  doubaoVoice: 'zh_female_vv_uranus_bigtts',
  doubaoClonedVoice: '',
  doubaoInstruction: '',
  // 播放与播报（DSH 主界面与工作台通用）
  voiceVolume: 0.9,
  voiceRate: 1.0,
  autoPlayReply: false,
  autoPlayMain: false,
  autoPlayWorkbench: false,
  broadcastEvents: true,
  readScope: 'smart', // 'smart' | 'full' | 'concise'
  // 交互与任务音效（DSH 主界面与工作台通用，点击音效为纯 WebAudio 电子按键音）
  soundEnabled: true,
  soundPreset: 'elec-crisp', // 'elec-crisp' | 'elec-soft' | 'elec-pulse' | 'elec-bubble' | 'elec-wood'
  soundVolume: 0.7,
  taskSounds: true,
  clickSounds: true,
  // 语音识别 (ASR，仅保留 DSH 原生与小米 MiMo)
  asrProvider: 'dsh', // 'dsh' | 'xiaomi'
  asrLanguage: 'auto', // 'auto' | 'zh' | 'en'
  xiaomiAsrModel: 'mimo-v2.5-asr',
  doubaoAsrResourceId: 'volc.bigasr.auc_turbo',
  doubaoAsrApiKey: '',
}

function settingsFilePath() {
  return join(dataDir(), 'speech-settings.json')
}

function resolveDshHomeDir() {
  if (typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.trim() !== '') {
    return resolve(process.env.DSH_HOME.trim())
  }
  return dirname(dataDir())
}

function clamp(n, min, max, fallback) {
  const v = Number(n)
  if (!Number.isFinite(v)) return fallback
  return Math.max(min, Math.min(max, v))
}

export function parseVoiceKey(rawKey) {
  const str = typeof rawKey === 'string' ? rawKey.trim() : ''
  const idx = str.indexOf(':')
  if (idx <= 0) return { provider: '', voice: '' }
  const provider = str.slice(0, idx).trim()
  const voice = str.slice(idx + 1).trim()
  if (!['dsh', 'xiaomi', 'doubao'].includes(provider) || !voice) {
    return { provider: '', voice: '' }
  }
  return { provider, voice }
}

function unquoteYamlScalar(raw) {
  const s = String(raw || '').trim()
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).trim()
  }
  return s
}

function parseCredentialsYaml(text) {
  const refs = {}
  let hasDeepSeekAccountToken = false
  const lines = String(text || '').split(/\r?\n/)
  let topSection = ''
  let inDsAccountDefault = false
  for (const line of lines) {
    if (!line || /^\s*#/.test(line)) continue
    const topMatch = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
    if (topMatch) {
      topSection = topMatch[1]
      inDsAccountDefault = false
      continue
    }
    if (topSection === 'refs') {
      const refMatch = /^\s{2}([A-Za-z0-9_]+):\s*(.+)$/.exec(line)
      if (refMatch) {
        const val = unquoteYamlScalar(refMatch[2])
        if (val) refs[refMatch[1]] = val
      }
    } else if (topSection === 'records') {
      const recMatch = /^\s{2}([^:\s]+):\s*$/.exec(line)
      if (recMatch) {
        inDsAccountDefault = recMatch[1] === 'deepseek-account-platform/default'
        continue
      }
      if (inDsAccountDefault) {
        const tokMatch = /^\s{4,}token:\s*(.+)$/.exec(line)
        if (tokMatch && unquoteYamlScalar(tokMatch[1]).length > 0) {
          hasDeepSeekAccountToken = true
        }
      }
    }
  }
  return { refs, hasDeepSeekAccountToken }
}

function parseProfileProvidersPatch(text) {
  const providers = []
  const lines = String(text || '').split(/\r?\n/)
  let inProviders = false
  let providersIndent = -1
  let cur = null
  for (const line of lines) {
    if (!line || /^\s*#/.test(line)) continue
    const indent = line.match(/^\s*/)[0].length
    if (!inProviders) {
      if (/^\s+providers:\s*$/.test(line)) {
        inProviders = true
        providersIndent = indent
      }
      continue
    }
    if (indent <= providersIndent) {
      inProviders = false
      cur = null
      continue
    }
    if (indent === providersIndent + 2) {
      const m = /^\s+([A-Za-z0-9_.-]+):\s*$/.exec(line)
      if (m) {
        cur = { id: m[1], apiKeyEnv: '', baseUrl: '' }
        providers.push(cur)
      } else {
        cur = null
      }
      continue
    }
    if (cur && indent >= providersIndent + 4) {
      const envM = /^\s+apiKeyEnv:\s*(.+)$/.exec(line)
      if (envM) cur.apiKeyEnv = unquoteYamlScalar(envM[1])
      const urlM = /^\s+(?:baseUrl|baseURL):\s*(.+)$/.exec(line)
      if (urlM) cur.baseUrl = unquoteYamlScalar(urlM[1])
    }
  }
  return providers
}

let discoveredCache = { at: 0, value: null }

export async function discoverDshSpeechCredentials(webCtx) {
  const now = Date.now()
  const ctx = webCtx || speechHostCtx
  if (discoveredCache.value && now - discoveredCache.at < 3000 && (!ctx || discoveredCache.hasCtx)) {
    return discoveredCache.value
  }
  const dshHome = resolveDshHomeDir()
  let refs = {}
  let hasDeepSeekAccountToken = false
  try {
    const credRaw = await readFile(join(dshHome, '.credentials.yaml'), 'utf8')
    const parsed = parseCredentialsYaml(credRaw)
    refs = parsed.refs
    hasDeepSeekAccountToken = parsed.hasDeepSeekAccountToken
  } catch {}

  let patchProviders = []
  try {
    const patchRaw = await readFile(join(dshHome, 'profiles', 'desktop', 'cordis.patch.yml'), 'utf8')
    patchProviders = parseProfileProvidersPatch(patchRaw)
  } catch {}

  const lookupEnvOrRef = (name) => {
    if (!name) return ''
    const fromRef = typeof refs[name] === 'string' ? refs[name].trim() : ''
    if (fromRef) return fromRef
    const fromEnv = typeof process.env[name] === 'string' ? process.env[name].trim() : ''
    return fromEnv
  }

  // 1. 小米 MiMo 自动抓取
  let xiaomi = { apiKey: '', envName: '', baseURL: '' }
  const xiaomiEnvCandidates = [
    { env: 'XIAOMI_API_KEY', baseURL: XIAOMI_DEFAULT_BASE_URL },
    { env: 'XIAOMI_TOKEN_PLAN_CN_API_KEY', baseURL: XIAOMI_TOKEN_PLAN_CN_BASE_URL },
    { env: 'XIAOMI_TOKEN_PLAN_AMS_API_KEY', baseURL: XIAOMI_TOKEN_PLAN_AMS_BASE_URL },
    { env: 'XIAOMI_TOKEN_PLAN_SGP_API_KEY', baseURL: XIAOMI_TOKEN_PLAN_SGP_BASE_URL },
  ]
  for (const p of patchProviders) {
    if (/xiaomi|mimo/i.test(p.id) || /xiaomimimo/i.test(p.baseUrl)) {
      if (p.apiKeyEnv && !xiaomiEnvCandidates.some((c) => c.env === p.apiKeyEnv)) {
        xiaomiEnvCandidates.unshift({ env: p.apiKeyEnv, baseURL: p.baseUrl || XIAOMI_DEFAULT_BASE_URL })
      }
    }
  }
  for (const cand of xiaomiEnvCandidates) {
    const key = lookupEnvOrRef(cand.env)
    if (key) {
      const autoBase = key.startsWith('tp-') && cand.baseURL === XIAOMI_DEFAULT_BASE_URL
        ? XIAOMI_TOKEN_PLAN_CN_BASE_URL
        : cand.baseURL
      xiaomi = { apiKey: key, envName: cand.env, baseURL: autoBase }
      break
    }
  }

  // 2. 豆包语音 / 火山方舟 自动抓取
  let doubao = { apiKey: '', envName: '' }
  const doubaoEnvCandidates = [
    'DOUBAO_API_KEY',
    'VOLCENGINE_API_KEY',
    'VOLC_API_KEY',
    'ARK_API_KEY',
    'BYTEDANCE_API_KEY',
  ]
  for (const p of patchProviders) {
    if (/volc|ark|doubao|bytedance/i.test(p.id) || /volces|bytedance/i.test(p.baseUrl)) {
      if (p.apiKeyEnv && !doubaoEnvCandidates.includes(p.apiKeyEnv)) {
        doubaoEnvCandidates.unshift(p.apiKeyEnv)
      }
    }
  }
  for (const envName of doubaoEnvCandidates) {
    const key = lookupEnvOrRef(envName)
    if (key) {
      doubao = { apiKey: key, envName }
      break
    }
  }

  // 3. DSH 原生语音就绪探测
  let dshReady = Boolean(hasDeepSeekAccountToken || lookupEnvOrRef('DEEPSEEK_API_KEY'))
  if (ctx && typeof ctx.get === 'function') {
    const tts = ctx.get('textToSpeech')
    if (tts) dshReady = true
    const auth = ctx.get('deepseekAuth')
    if (auth && typeof auth.candidates === 'function') {
      try {
        const list = ['account', 'api-key'].flatMap((billing) =>
          auth.candidates({
            consumer: 'text-to-speech-deepseek',
            accepts: ['account', 'api-key'],
            billing,
            destination: { path: DSH_TTS_PATH },
          }),
        )
        for (const c of list) {
          if (c && !('unresolved' in c) && typeof c.configured === 'function') {
            if (await c.configured()) {
              dshReady = true
              break
            }
          }
        }
      } catch {}
    }
  }

  const result = { xiaomi, doubao, dsh: { ready: dshReady } }
  discoveredCache = { at: now, value: result, hasCtx: Boolean(ctx) }
  return result
}

function resolveEffectiveXiaomi(settings, discovered) {
  const manual = (settings.xiaomiApiKey || '').trim()
  if (manual) {
    return { apiKey: manual, baseURL: settings.xiaomiBaseURL || XIAOMI_DEFAULT_BASE_URL, source: 'manual', envName: '' }
  }
  const auto = discovered && discovered.xiaomi && discovered.xiaomi.apiKey ? discovered.xiaomi : null
  if (auto) {
    const useAutoBase = !settings.xiaomiBaseURL || settings.xiaomiBaseURL === XIAOMI_DEFAULT_BASE_URL
    return {
      apiKey: auto.apiKey,
      baseURL: useAutoBase ? (auto.baseURL || XIAOMI_DEFAULT_BASE_URL) : settings.xiaomiBaseURL,
      source: 'dsh-auto',
      envName: auto.envName || 'XIAOMI_API_KEY',
    }
  }
  return { apiKey: '', baseURL: settings.xiaomiBaseURL || XIAOMI_DEFAULT_BASE_URL, source: '', envName: '' }
}

function resolveEffectiveDoubao(settings, discovered) {
  const manual = (settings.doubaoApiKey || settings.doubaoAsrApiKey || '').trim()
  if (manual) {
    return { apiKey: manual, source: 'manual', envName: '' }
  }
  const auto = discovered && discovered.doubao && discovered.doubao.apiKey ? discovered.doubao : null
  if (auto) {
    return { apiKey: auto.apiKey, source: 'dsh-auto', envName: auto.envName || 'ARK_API_KEY' }
  }
  return { apiKey: '', source: '', envName: '' }
}

export function normalizeSpeechSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const enableDsh = src.enableDsh !== false
  const enableXiaomi = src.enableXiaomi !== false
  const enableDoubao = src.enableDoubao !== false
  const dshVoice = src.dshVoice === 'tide' ? 'tide' : 'stella'
  const xiaomiVoice = typeof src.xiaomiVoice === 'string' && src.xiaomiVoice.trim() ? src.xiaomiVoice.trim() : '冰糖'
  const doubaoVoice = typeof src.doubaoVoice === 'string' && src.doubaoVoice.trim() ? src.doubaoVoice.trim() : 'zh_female_vv_uranus_bigtts'
  const migratedDoubaoKey = typeof src.doubaoApiKey === 'string' && src.doubaoApiKey.trim()
    ? src.doubaoApiKey.trim()
    : (typeof src.doubaoAsrApiKey === 'string' ? src.doubaoAsrApiKey.trim() : '')

  // 统一主界面与工作台自动朗读开关
  const autoPlayReply = typeof src.autoPlayReply === 'boolean'
    ? src.autoPlayReply
    : Boolean(src.autoPlayMain || src.autoPlayWorkbench)

  // 合并交互音效与按钮开关点击音效
  const soundEnabled = typeof src.soundEnabled === 'boolean'
    ? src.soundEnabled
    : (src.clickSounds !== false)

  let provider = ['dsh', 'xiaomi', 'doubao'].includes(src.provider) ? src.provider : 'xiaomi'
  let readingVoice = typeof src.readingVoice === 'string' ? src.readingVoice.trim() : ''
  const parsedReading = parseVoiceKey(readingVoice)
  if (!parsedReading.provider) {
    if (provider === 'doubao') {
      readingVoice = `doubao:${src.doubaoModel === 'seed-icl-2.0' && src.doubaoClonedVoice ? src.doubaoClonedVoice.trim() : doubaoVoice}`
    } else if (provider === 'dsh') {
      readingVoice = `dsh:${dshVoice}`
    } else {
      if (src.xiaomiModel === 'mimo-v2.5-tts-voicedesign') {
        const hit = XIAOMI_VOICE_DESIGN_PRESETS.find((p) => p.prompt === (src.xiaomiVoiceDesignPrompt || '').trim())
        readingVoice = hit ? `xiaomi:preset:${hit.id}` : `xiaomi:${xiaomiVoice}`
      } else {
        readingVoice = `xiaomi:${xiaomiVoice}`
      }
    }
  } else {
    provider = parsedReading.provider
  }

  return {
    enabled: src.enabled !== false,
    enableDsh,
    enableXiaomi,
    enableDoubao: false,
    readingVoice: readingVoice.startsWith('doubao:') ? '' : readingVoice,
    provider: provider === 'doubao' ? 'xiaomi' : provider,
    dshVoice: parsedReading.provider === 'dsh' && (parsedReading.voice === 'tide' || parsedReading.voice === 'stella') ? parsedReading.voice : dshVoice,
    xiaomiApiKey: typeof src.xiaomiApiKey === 'string' ? src.xiaomiApiKey.trim() : '',
    xiaomiBaseURL: typeof src.xiaomiBaseURL === 'string' && /^https?:\/\//i.test(src.xiaomiBaseURL.trim())
      ? src.xiaomiBaseURL.trim().replace(/\/+$/, '')
      : XIAOMI_DEFAULT_BASE_URL,
    xiaomiModel: src.xiaomiModel === 'mimo-v2.5-tts-voicedesign' ? 'mimo-v2.5-tts-voicedesign' : 'mimo-v2.5-tts',
    xiaomiVoice: parsedReading.provider === 'xiaomi' && !parsedReading.voice.startsWith('preset:') ? parsedReading.voice : xiaomiVoice,
    xiaomiVoiceDesignPrompt: typeof src.xiaomiVoiceDesignPrompt === 'string' && src.xiaomiVoiceDesignPrompt.trim()
      ? src.xiaomiVoiceDesignPrompt.trim()
      : DEFAULT_SPEECH_SETTINGS.xiaomiVoiceDesignPrompt,
    xiaomiInstruction: typeof src.xiaomiInstruction === 'string' ? src.xiaomiInstruction : DEFAULT_SPEECH_SETTINGS.xiaomiInstruction,
    xiaomiCustomVoices: normalizeCustomVoices(src.xiaomiCustomVoices),
    doubaoApiKey: '',
    doubaoModel: 'seed-tts-2.0',
    doubaoVoice,
    doubaoClonedVoice: '',
    doubaoInstruction: '',
    voiceVolume: clamp(src.voiceVolume, 0, 1, 0.9),
    voiceRate: clamp(src.voiceRate, 0.5, 2.0, 1.0),
    autoPlayReply,
    autoPlayMain: autoPlayReply,
    autoPlayWorkbench: autoPlayReply,
    broadcastEvents: src.broadcastEvents !== false,
    readScope: ['smart', 'full', 'concise'].includes(src.readScope) ? src.readScope : 'smart',
    soundEnabled,
    soundPreset: ['elec-crisp', 'elec-soft', 'elec-pulse', 'elec-bubble', 'elec-wood'].includes(src.soundPreset) ? src.soundPreset : 'elec-crisp',
    soundVolume: clamp(src.soundVolume, 0, 1, 0.7),
    taskSounds: src.taskSounds !== false,
    clickSounds: soundEnabled,
    asrProvider: ['dsh', 'xiaomi'].includes(src.asrProvider) ? src.asrProvider : 'dsh',
    asrLanguage: ['auto', 'zh', 'en'].includes(src.asrLanguage) ? src.asrLanguage : 'auto',
    xiaomiAsrModel: typeof src.xiaomiAsrModel === 'string' && src.xiaomiAsrModel.trim() ? src.xiaomiAsrModel.trim() : 'mimo-v2.5-asr',
    doubaoAsrResourceId: 'volc.bigasr.auc_turbo',
    doubaoAsrApiKey: '',
  }
}

function customVoicesDir() {
  return join(dataDir(), 'speech-voices')
}

function normalizeCustomVoices(raw) {
  if (!Array.isArray(raw)) return []
  const out = []
  const seen = new Set()
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const id = typeof item.id === 'string' ? item.id.trim().replace(/[^a-zA-Z0-9_-]/g, '') : ''
    const kind = item.kind === 'clone' ? 'clone' : (item.kind === 'design' ? 'design' : '')
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 40) : ''
    if (!id || !kind || !name || seen.has(id)) continue
    seen.add(id)
    if (kind === 'design') {
      const prompt = typeof item.prompt === 'string' ? item.prompt.trim().slice(0, 400) : ''
      if (!prompt) continue
      out.push({
        id,
        kind: 'design',
        name,
        prompt,
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      })
    } else {
      const audioFile = typeof item.audioFile === 'string' ? item.audioFile.trim().replace(/[\\/]/g, '') : ''
      if (!audioFile) continue
      const mimeType = typeof item.mimeType === 'string' && /^audio\/(wav|mpeg|mp3|x-wav)$/i.test(item.mimeType.trim())
        ? (item.mimeType.trim().toLowerCase() === 'audio/mp3' ? 'audio/mpeg' : item.mimeType.trim().toLowerCase())
        : (audioFile.toLowerCase().endsWith('.wav') ? 'audio/wav' : 'audio/mpeg')
      out.push({
        id,
        kind: 'clone',
        name,
        audioFile,
        mimeType,
        size: typeof item.size === 'number' ? item.size : 0,
        instruction: typeof item.instruction === 'string' ? item.instruction.trim().slice(0, 240) : '',
        createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      })
    }
  }
  return out
}

export async function readSpeechSettings() {
  try {
    const txt = await readFile(settingsFilePath(), 'utf8')
    return normalizeSpeechSettings(JSON.parse(txt))
  } catch {
    return normalizeSpeechSettings(DEFAULT_SPEECH_SETTINGS)
  }
}

function maskKey(k) {
  const s = String(k || '').trim()
  if (!s) return ''
  if (s.length <= 8) return '••••'
  return s.slice(0, 4) + '••••' + s.slice(-4)
}

function buildUnifiedVoiceCatalog(settings, providersStatus) {
  const out = []
  const dshReady = Boolean(providersStatus.dsh && providersStatus.dsh.ready)
  for (const v of DSH_NATIVE_VOICES) {
    out.push({
      key: `dsh:${v.value}`,
      provider: 'dsh',
      providerName: 'DSH 原生',
      voice: v.value,
      label: `${v.name} · ${v.summary}`,
      ready: dshReady,
    })
  }
  const xmReady = Boolean(providersStatus.xiaomi && providersStatus.xiaomi.ready)
  for (const v of XIAOMI_VOICES) {
    out.push({
      key: `xiaomi:${v.value}`,
      provider: 'xiaomi',
      providerName: '小米 MiMo',
      voice: v.value,
      label: `${v.value} · ${v.summary}`,
      ready: xmReady,
    })
  }
  for (const p of XIAOMI_VOICE_DESIGN_PRESETS) {
    out.push({
      key: `xiaomi:preset:${p.id}`,
      provider: 'xiaomi',
      providerName: '小米 MiMo',
      voice: `preset:${p.id}`,
      label: `${p.label} · ${p.summary}（角色音色）`,
      ready: xmReady,
    })
  }
  const customs = Array.isArray(settings.xiaomiCustomVoices) ? settings.xiaomiCustomVoices : []
  for (const cv of customs) {
    const vKey = cv.kind === 'clone' ? `clone:${cv.id}` : `design:${cv.id}`
    out.push({
      key: `xiaomi:${vKey}`,
      provider: 'xiaomi',
      providerName: '小米 MiMo',
      voice: vKey,
      label: `${cv.name} · ${cv.kind === 'clone' ? '语音克隆（自定义）' : '文生音色（自定义）'}`,
      ready: xmReady,
      custom: true,
      customKind: cv.kind,
    })
  }
  return out
}

function pickEffectiveReadingVoice(settings, availableVoices) {
  const readyVoices = availableVoices.filter((v) => v.ready)
  if (settings.readingVoice) {
    const exact = readyVoices.find((v) => v.key === settings.readingVoice)
    if (exact) return exact.key
  }
  const xmFirst = readyVoices.find((v) => v.provider === 'xiaomi')
  if (xmFirst) return xmFirst.key
  const dshFirst = readyVoices.find((v) => v.provider === 'dsh')
  if (dshFirst) return dshFirst.key
  return (settings.readingVoice && !settings.readingVoice.startsWith('doubao:')) ? settings.readingVoice : 'dsh:stella'
}

export async function readPublicSpeechSettings(webCtx) {
  const s = await readSpeechSettings()
  const discovered = await discoverDshSpeechCredentials(webCtx)
  const effXiaomi = resolveEffectiveXiaomi(s, discovered)
  const dshHasAuth = Boolean(discovered.dsh && discovered.dsh.ready)

  const providersStatus = {
    dsh: {
      id: 'dsh',
      name: 'DSH 原生',
      enabled: s.enableDsh !== false,
      hasKey: dshHasAuth,
      hasManualKey: false,
      keySource: dshHasAuth ? 'dsh-native' : '',
      envName: '',
      masked: '',
      ready: s.enableDsh !== false && dshHasAuth,
    },
    xiaomi: {
      id: 'xiaomi',
      name: '小米 MiMo',
      enabled: s.enableXiaomi !== false,
      hasKey: Boolean(effXiaomi.apiKey),
      hasManualKey: s.xiaomiApiKey.length > 0,
      keySource: effXiaomi.source,
      envName: effXiaomi.envName,
      masked: maskKey(effXiaomi.apiKey),
      ready: s.enableXiaomi !== false && Boolean(effXiaomi.apiKey),
    },
  }

  const availableVoices = buildUnifiedVoiceCatalog(s, providersStatus)
  const effectiveReadingVoice = pickEffectiveReadingVoice(s, availableVoices)

  return {
    ...s,
    xiaomiApiKey: '',
    doubaoApiKey: '',
    doubaoAsrApiKey: '',
    effectiveReadingVoice,
    anyTtsReady: Boolean(providersStatus.dsh.ready || providersStatus.xiaomi.ready),
    providersStatus,
    availableVoices,
    hasXiaomiKey: providersStatus.xiaomi.hasKey,
    hasDoubaoKey: false,
    hasDoubaoAsrKey: false,
    xiaomiKeySource: providersStatus.xiaomi.keySource,
    doubaoKeySource: '',
    xiaomiApiKeyMasked: providersStatus.xiaomi.masked,
    doubaoApiKeyMasked: '',
    doubaoAsrApiKeyMasked: '',
    catalog: {
      dshVoices: DSH_NATIVE_VOICES,
      xiaomiVoices: XIAOMI_VOICES,
      xiaomiVoiceDesignPresets: XIAOMI_VOICE_DESIGN_PRESETS,
      doubaoVoices: [],
    },
  }
}

let speechSettingsWriteLock = Promise.resolve()
function withSpeechSettingsLock(fn) {
  const next = speechSettingsWriteLock.catch(() => {}).then(() => fn())
  speechSettingsWriteLock = next.catch(() => {})
  return next
}

export function writeSpeechSettings(patch, webCtx) {
  return withSpeechSettingsLock(async () => {
    const cur = await readSpeechSettings()
    const p = patch && typeof patch === 'object' ? patch : {}
    const merged = { ...cur, ...p }

    if (typeof p.autoPlayReply === 'boolean') {
      merged.autoPlayReply = p.autoPlayReply
      merged.autoPlayMain = p.autoPlayReply
      merged.autoPlayWorkbench = p.autoPlayReply
    } else if (typeof p.autoPlayMain === 'boolean') {
      merged.autoPlayReply = p.autoPlayMain
      merged.autoPlayMain = p.autoPlayMain
      merged.autoPlayWorkbench = p.autoPlayMain
    } else if (typeof p.autoPlayWorkbench === 'boolean') {
      merged.autoPlayReply = p.autoPlayWorkbench
      merged.autoPlayMain = p.autoPlayWorkbench
      merged.autoPlayWorkbench = p.autoPlayWorkbench
    }

    if (typeof p.soundEnabled === 'boolean') {
      merged.soundEnabled = p.soundEnabled
      merged.clickSounds = p.soundEnabled
    } else if (typeof p.clickSounds === 'boolean') {
      merged.soundEnabled = p.clickSounds
      merged.clickSounds = p.clickSounds
    }

    if (p.clearXiaomiKey) merged.xiaomiApiKey = ''
    else if (typeof p.xiaomiApiKey === 'string' && p.xiaomiApiKey.trim() === '') merged.xiaomiApiKey = cur.xiaomiApiKey
    if (p.clearDoubaoKey || p.clearDoubaoAsrKey) {
      merged.doubaoApiKey = ''
      merged.doubaoAsrApiKey = ''
    } else if (typeof p.doubaoApiKey === 'string' && p.doubaoApiKey.trim() === '') {
      merged.doubaoApiKey = cur.doubaoApiKey
    }

    const next = normalizeSpeechSettings(merged)
    const file = settingsFilePath()
    await mkdir(dirname(file), { recursive: true })
    const tmp = file + '.' + process.pid + '.' + Date.now() + '.tmp'
    await writeFile(tmp, JSON.stringify(next, null, 2), 'utf8')
    await rename(tmp, file)
    discoveredCache.at = 0
    return await readPublicSpeechSettings(webCtx)
  })
}

export async function saveXiaomiCustomVoice({ id, kind, name, prompt, instruction, audioBase64, mimeType, fileName } = {}, webCtx) {
  const cleanKind = kind === 'clone' ? 'clone' : 'design'
  const cleanName = typeof name === 'string' ? name.trim().slice(0, 40) : ''
  if (!cleanName) throw new Error('请填写音色名称')

  const cur = await readSpeechSettings()
  const list = Array.isArray(cur.xiaomiCustomVoices) ? cur.xiaomiCustomVoices.slice() : []
  const targetId = typeof id === 'string' && id.trim() ? id.trim().replace(/[^a-zA-Z0-9_-]/g, '') : randomUUID().slice(0, 10)
  const existingIdx = list.findIndex((x) => x.id === targetId)
  const existing = existingIdx >= 0 ? list[existingIdx] : null

  let entry
  if (cleanKind === 'design') {
    const cleanPrompt = typeof prompt === 'string' ? prompt.trim().slice(0, 400) : ''
    if (!cleanPrompt) throw new Error('请填写音色描述词')
    entry = {
      id: targetId,
      kind: 'design',
      name: cleanName,
      prompt: cleanPrompt,
      createdAt: existing ? existing.createdAt : Date.now(),
    }
  } else {
    let audioFile = existing && existing.kind === 'clone' ? existing.audioFile : ''
    let finalMime = existing && existing.kind === 'clone' ? existing.mimeType : 'audio/mpeg'
    let finalSize = existing && existing.kind === 'clone' ? (existing.size || 0) : 0

    if (typeof audioBase64 === 'string' && audioBase64.trim() !== '') {
      let rawB64 = audioBase64.trim()
      const dataUrlMatch = /^data:([^;]+);base64,(.*)$/i.exec(rawB64)
      let detectedMime = typeof mimeType === 'string' ? mimeType.trim().toLowerCase() : ''
      if (dataUrlMatch) {
        detectedMime = detectedMime || dataUrlMatch[1].trim().toLowerCase()
        rawB64 = dataUrlMatch[2]
      }
      const buf = Buffer.from(rawB64, 'base64')
      if (!buf.length) throw new Error('参考音频内容为空')
      if (buf.length > 10 * 1024 * 1024) throw new Error('参考音频超过 10 MB，请裁剪为 5～20 秒清晰人声后再上传')

      const lowerFn = String(fileName || '').toLowerCase()
      const isWav = detectedMime.includes('wav') || lowerFn.endsWith('.wav')
      const ext = isWav ? '.wav' : '.mp3'
      finalMime = isWav ? 'audio/wav' : 'audio/mpeg'
      finalSize = buf.length
      const nextAudioFile = `clone-${targetId}${ext}`
      await mkdir(customVoicesDir(), { recursive: true })
      if (audioFile && audioFile !== nextAudioFile) {
        try { await rm(join(customVoicesDir(), audioFile), { force: true }) } catch {}
      }
      await writeFile(join(customVoicesDir(), nextAudioFile), buf)
      audioFile = nextAudioFile
    }
    if (!audioFile) throw new Error('请上传一段 WAV 或 MP3 格式的参考音频')

    entry = {
      id: targetId,
      kind: 'clone',
      name: cleanName,
      audioFile,
      mimeType: finalMime,
      size: finalSize,
      instruction: typeof instruction === 'string' ? instruction.trim().slice(0, 240) : '',
      createdAt: existing ? existing.createdAt : Date.now(),
    }
  }

  if (existingIdx >= 0) list[existingIdx] = entry
  else list.unshift(entry)

  const settings = await writeSpeechSettings({ xiaomiCustomVoices: list }, webCtx)
  const voiceKey = `xiaomi:${entry.kind === 'clone' ? 'clone' : 'design'}:${entry.id}`
  return { ok: true, voice: entry, voiceKey, settings }
}

export async function deleteXiaomiCustomVoice(id, webCtx) {
  const cleanId = typeof id === 'string' ? id.trim() : ''
  if (!cleanId) throw new Error('缺少音色 ID')
  const cur = await readSpeechSettings()
  const list = Array.isArray(cur.xiaomiCustomVoices) ? cur.xiaomiCustomVoices : []
  const hit = list.find((x) => x.id === cleanId)
  const nextList = list.filter((x) => x.id !== cleanId)
  if (hit && hit.kind === 'clone' && hit.audioFile) {
    try { await rm(join(customVoicesDir(), hit.audioFile), { force: true }) } catch {}
  }
  const patch = { xiaomiCustomVoices: nextList }
  if (cur.readingVoice === `xiaomi:design:${cleanId}` || cur.readingVoice === `xiaomi:clone:${cleanId}`) {
    patch.readingVoice = ''
  }
  const settings = await writeSpeechSettings(patch, webCtx)
  return { ok: true, settings }
}

// ── 文本清洗与切段 ─────────────────────────────────────────────────────────────

export function prepareSpeakableText(raw, scope = 'full') {
  let text = String(raw || '')
  text = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')
  text = text.replace(/```[\s\S]*?```/g, '（略过代码块）')
  text = text.replace(/`([^`]+)`/g, '$1')
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  text = text.replace(/https?:\/\/\S+/gi, '')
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

// ── WAV / PCM 封装与音频流拼接工具 ─────────────────────────────────────────────

export function pcm16MonoToWavBuffer(pcmBuf, sampleRate = 24000) {
  const raw = Buffer.isBuffer(pcmBuf) ? pcmBuf : Buffer.from(pcmBuf || [])
  const evenLen = raw.length - (raw.length % 2)
  const pcm = evenLen === raw.length ? raw : raw.subarray(0, evenLen)
  const header = Buffer.alloc(44)
  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write('WAVE', 8, 'ascii')
  header.write('fmt ', 12, 'ascii')
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36, 'ascii')
  header.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([header, pcm])
}

function extractWavPcm(wavBuf) {
  if (!Buffer.isBuffer(wavBuf) || wavBuf.length < 44) return { pcm: Buffer.alloc(0), sampleRate: 24000 }
  if (wavBuf.toString('ascii', 0, 4) !== 'RIFF' || wavBuf.toString('ascii', 8, 12) !== 'WAVE') {
    return { pcm: wavBuf, sampleRate: 24000 }
  }
  let offset = 12
  let sampleRate = 24000
  while (offset + 8 <= wavBuf.length) {
    const id = wavBuf.toString('ascii', offset, offset + 4)
    const size = wavBuf.readUInt32LE(offset + 4)
    if (id === 'fmt ' && offset + 16 <= wavBuf.length) {
      sampleRate = wavBuf.readUInt32LE(offset + 12) || 24000
    } else if (id === 'data') {
      const start = offset + 8
      const end = Math.min(wavBuf.length, start + size)
      const slice = wavBuf.subarray(start, end)
      const even = slice.length - (slice.length % 2)
      return { pcm: slice.subarray(0, even), sampleRate }
    }
    offset += 8 + size + (size % 2)
  }
  return { pcm: wavBuf.subarray(44), sampleRate }
}

function stripLeadingId3v2(mp3Buf) {
  if (!Buffer.isBuffer(mp3Buf) || mp3Buf.length <= 10) return mp3Buf
  if (mp3Buf[0] === 0x49 && mp3Buf[1] === 0x44 && mp3Buf[2] === 0x33) {
    const size = ((mp3Buf[6] & 0x7f) << 21)
      | ((mp3Buf[7] & 0x7f) << 14)
      | ((mp3Buf[8] & 0x7f) << 7)
      | (mp3Buf[9] & 0x7f)
    const skip = 10 + size
    if (skip < mp3Buf.length) return mp3Buf.subarray(skip)
  }
  return mp3Buf
}

// ── 1. DSH 原生云端 TTS (/v1/tools/tts 24kHz PCM -> WAV) ──────────────────────

async function fetchDshNativePcmChunk(ctx, textChunk, voiceId, signal) {
  const ttsService = ctx && typeof ctx.get === 'function' ? ctx.get('textToSpeech') : undefined
  if (ttsService && typeof ttsService.synthesize === 'function') {
    try {
      const parts = []
      for await (const chunk of ttsService.synthesize({ text: textChunk, providerId: 'deepseek-tts', voice: voiceId }, signal)) {
        if (chunk && chunk.byteLength > 0) parts.push(Buffer.from(chunk))
      }
      if (parts.length > 0) return Buffer.concat(parts)
    } catch {
      /* 若 textToSpeech 未注册 deepseek-tts，继续走 deepseekAuth 直连 */
    }
  }

  const auth = ctx && typeof ctx.get === 'function' ? ctx.get('deepseekAuth') : undefined
  if (!auth || typeof auth.candidates !== 'function') {
    throw new Error('当前 DSH 原生认证服务未挂载，请确认已在 DSH 登录官方账号')
  }

  const candidates = ['account', 'api-key'].flatMap((billing) =>
    auth.candidates({
      consumer: 'text-to-speech-deepseek',
      accepts: ['account', 'api-key'],
      billing,
      destination: { path: DSH_TTS_PATH },
    }),
  )

  let authorization = null
  for (const candidate of candidates) {
    if (!candidate || 'unresolved' in candidate) continue
    const resolved = await candidate.resolve(signal).catch(() => undefined)
    if (resolved !== undefined) {
      authorization = resolved
      break
    }
  }
  if (!authorization) {
    throw new Error('使用 DSH 原生语音需要先在 DSH 登录 DeepSeek 账号或配置 DeepSeek API Key')
  }

  const liveSignal = authorization.revoked ? AbortSignal.any([signal, authorization.revoked]) : signal
  const resp = await fetch(authorization.endpoint, {
    method: 'POST',
    redirect: 'error',
    signal: liveSignal,
    headers: {
      ...authorization.headers,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      text: textChunk,
      voice_id: voiceId,
      format: 'pcm',
      filter_markdown: false,
    }),
  })

  if (resp.status === 401) {
    if (authorization.kind !== 'api-key' && typeof authorization.reject === 'function') {
      try { await authorization.reject() } catch {}
    }
    throw new Error('DSH 原生语音认证未通过（401），请检查 DSH 账号登录状态')
  }
  if (!resp.ok) {
    const errJson = await resp.json().catch(() => null)
    const msg = errJson?.error?.message || errJson?.message || `HTTP ${resp.status}`
    throw new Error(`DSH 原生语音合成失败：${msg}`)
  }

  const arr = await resp.arrayBuffer()
  const raw = Buffer.from(arr)
  const evenLen = raw.length - (raw.length % 2)
  if (evenLen <= 0) throw new Error('DSH 原生语音未返回有效音频数据')
  return raw.subarray(0, evenLen)
}

async function synthesizeDshNative(settings, text, voiceOverride, signal, webCtx) {
  const ctx = webCtx || speechHostCtx
  const voiceId = voiceOverride === 'tide'
    ? 'tide'
    : (voiceOverride === 'stella' ? 'stella' : (settings.dshVoice === 'tide' ? 'tide' : 'stella'))
  const chunks = text.length > 4200 ? splitTextSegments(text, 4200) : [text]
  const pcmParts = []
  for (const seg of chunks) {
    const pcm = await fetchDshNativePcmChunk(ctx, seg, voiceId, signal)
    pcmParts.push(pcm)
  }
  const wavBuf = pcm16MonoToWavBuffer(Buffer.concat(pcmParts), 24000)
  return {
    buffer: wavBuf,
    contentType: 'audio/wav',
    format: 'wav',
    provider: 'dsh',
    voice: voiceId,
  }
}

// ── 2. 小米 MiMo TTS ──────────────────────────────────────────────────────────

function resolveXiaomiEndpoint(apiKey, baseURL) {
  const base = (baseURL || XIAOMI_DEFAULT_BASE_URL).trim().replace(/\/+$/, '')
  if (apiKey.startsWith('tp-') && base === XIAOMI_DEFAULT_BASE_URL) {
    return `${XIAOMI_TOKEN_PLAN_CN_BASE_URL}/chat/completions`
  }
  return `${base}/chat/completions`
}

async function synthesizeXiaomi(settings, discovered, text, voiceOverride, format = 'mp3', signal, customOpts = {}) {
  const eff = resolveEffectiveXiaomi(settings, discovered)
  if (!eff.apiKey) {
    throw new Error('尚未配置小米 MiMo API Key，请先在配音台「渠道配置」中填写或在 DSH 配置小米模型')
  }
  const endpoint = resolveXiaomiEndpoint(eff.apiKey, eff.baseURL)
  const targetVoice = (voiceOverride || settings.xiaomiVoice || '冰糖').trim()
  const customs = Array.isArray(settings.xiaomiCustomVoices) ? settings.xiaomiCustomVoices : []

  let mode = 'tts' // 'tts' | 'design' | 'clone'
  let designPrompt = ''
  let cloneDataUrl = ''
  let cloneInstruction = ''

  // 1. 优先支持未保存前的实时试听参数
  if (customOpts && typeof customOpts.cloneAudioBase64 === 'string' && customOpts.cloneAudioBase64.trim() !== '') {
    mode = 'clone'
    let rawB64 = customOpts.cloneAudioBase64.trim()
    if (!/^data:/i.test(rawB64)) {
      const mime = typeof customOpts.cloneMimeType === 'string' && customOpts.cloneMimeType.includes('wav')
        ? 'audio/wav'
        : 'audio/mpeg'
      rawB64 = `data:${mime};base64,${rawB64}`
    }
    cloneDataUrl = rawB64
    cloneInstruction = typeof customOpts.instruction === 'string' ? customOpts.instruction.trim() : ''
  } else if (customOpts && typeof customOpts.designPrompt === 'string' && customOpts.designPrompt.trim() !== '') {
    mode = 'design'
    designPrompt = customOpts.designPrompt.trim()
  } else if (targetVoice.startsWith('clone:')) {
    const cid = targetVoice.slice('clone:'.length)
    const hit = customs.find((c) => c.kind === 'clone' && c.id === cid)
    if (!hit) throw new Error('未找到对应的克隆音色，请先在「音色定制」重新创建')
    let buf
    try {
      buf = await readFile(join(customVoicesDir(), hit.audioFile))
    } catch {
      throw new Error(`克隆音色「${hit.name}」的参考音频文件已丢失，请重新上传`)
    }
    mode = 'clone'
    const mime = hit.mimeType && hit.mimeType.includes('wav') ? 'audio/wav' : 'audio/mpeg'
    cloneDataUrl = `data:${mime};base64,${buf.toString('base64')}`
    cloneInstruction = hit.instruction || ''
  } else if (targetVoice.startsWith('design:')) {
    const did = targetVoice.slice('design:'.length)
    const hit = customs.find((c) => c.kind === 'design' && c.id === did)
    if (!hit) throw new Error('未找到对应的文生音色，请先在「音色定制」重新创建')
    mode = 'design'
    designPrompt = hit.prompt
  } else if (targetVoice.startsWith('preset:')) {
    const pid = targetVoice.slice('preset:'.length)
    const preset = XIAOMI_VOICE_DESIGN_PRESETS.find((p) => p.id === pid)
    if (preset) {
      mode = 'design'
      designPrompt = preset.prompt
    }
  } else if (!voiceOverride && settings.xiaomiModel === 'mimo-v2.5-tts-voicedesign') {
    mode = 'design'
    designPrompt = settings.xiaomiVoiceDesignPrompt || DEFAULT_SPEECH_SETTINGS.xiaomiVoiceDesignPrompt
  }

  // 小米 MiMo TTS 协议要求：禁止 system 角色；待合成文本必须放在 assistant 角色，指令/音色描述放在 user 角色
  let modelName = 'mimo-v2.5-tts'
  let userPrompt = DEFAULT_SPEECH_SETTINGS.xiaomiInstruction
  let audioCfg = { format, voice: targetVoice.startsWith('preset:') ? '冰糖' : targetVoice }

  if (mode === 'design') {
    modelName = 'mimo-v2.5-tts-voicedesign'
    userPrompt = designPrompt || DEFAULT_SPEECH_SETTINGS.xiaomiVoiceDesignPrompt
    audioCfg = { format }
  } else if (mode === 'clone') {
    modelName = 'mimo-v2.5-tts-voiceclone'
    userPrompt = cloneInstruction || DEFAULT_SPEECH_SETTINGS.xiaomiInstruction
    audioCfg = { format, voice: cloneDataUrl }
  }

  const messages = [
    { role: 'user', content: userPrompt },
    { role: 'assistant', content: text },
  ]

  const res = await fetch(endpoint, {
    method: 'POST',
    signal,
    headers: {
      authorization: `Bearer ${eff.apiKey}`,
      'content-type': 'application/json',
      accept: 'application/json',
      'user-agent': 'dsh-doclib-speech',
    },
    body: JSON.stringify({
      model: modelName,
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
    provider: 'xiaomi',
    voice: targetVoice,
  }
}

// ── 3. 豆包语音 WebSocket 双向流式 TTS ─────────────────────────────────────────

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

async function synthesizeDoubao(settings, discovered, text, voiceOverride, format = 'mp3', signal) {
  const eff = resolveEffectiveDoubao(settings, discovered)
  if (!eff.apiKey) {
    throw new Error('尚未配置豆包语音 API Key，请先在配音台「语音设置」中填写')
  }
  const WS = await loadWsCtor()
  const speaker = (voiceOverride || settings.doubaoVoice || 'zh_female_vv_uranus_bigtts').trim()
  const isCloned = speaker.startsWith('S_')
  const resourceId = isCloned ? 'seed-icl-2.0' : 'seed-tts-2.0'
  const speechRate = Math.round((clamp(settings.voiceRate, 0.5, 2.0, 1.0) - 1) * 100)
  const reqParams = {
    speaker,
    ...(isCloned ? { model: 'seed-tts-2.0-standard' } : {}),
    audio_params: { format: format === 'wav' ? 'pcm' : 'mp3', sample_rate: 24000, speech_rate: speechRate },
  }

  const runOnce = (endpoint) => new Promise((resolveRun, rejectRun) => {
    const sessionId = randomUUID()
    const connectId = randomUUID()
    const headers = {
      'X-Api-Key': eff.apiKey,
      'X-Api-Resource-Id': resourceId,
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

  const firstEndpoint = eff.apiKey.startsWith('ark-') ? DOUBAO_AGENT_PLAN_TTS_ENDPOINT : DOUBAO_TTS_ENDPOINT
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
  const finalBuffer = format === 'wav' ? pcm16MonoToWavBuffer(audioBuf, 24000) : audioBuf
  return {
    buffer: finalBuffer,
    contentType: format === 'wav' ? 'audio/wav' : 'audio/mpeg',
    format: format === 'wav' ? 'wav' : 'mp3',
    provider: 'doubao',
    voice: speaker,
  }
}

function resolveTargetProviderAndVoice(settings, pubSettings, { provider, voice, voiceKey } = {}) {
  if (typeof voiceKey === 'string' && voiceKey.trim() !== '') {
    const parsed = parseVoiceKey(voiceKey)
    if (parsed.provider) return { useProvider: parsed.provider, useVoice: parsed.voice }
  }
  if (['dsh', 'xiaomi', 'doubao'].includes(provider)) {
    let defaultVoice = ''
    if (provider === 'dsh') defaultVoice = settings.dshVoice || 'stella'
    else if (provider === 'doubao') defaultVoice = settings.doubaoVoice || 'zh_female_vv_uranus_bigtts'
    else defaultVoice = settings.xiaomiVoice || '冰糖'
    return {
      useProvider: provider,
      useVoice: typeof voice === 'string' && voice.trim() !== '' ? voice.trim() : defaultVoice,
    }
  }
  const effReading = parseVoiceKey(pubSettings && pubSettings.effectiveReadingVoice ? pubSettings.effectiveReadingVoice : settings.readingVoice)
  if (effReading.provider) {
    return {
      useProvider: effReading.provider,
      useVoice: typeof voice === 'string' && voice.trim() !== '' ? voice.trim() : effReading.voice,
    }
  }
  return { useProvider: 'dsh', useVoice: 'stella' }
}

export async function synthesizeSpeech({ text, provider, voice, voiceKey, format = 'mp3', scope, override, designPrompt, cloneAudioBase64, cloneMimeType, instruction, webCtx } = {}) {
  const base = await readSpeechSettings()
  const settings = override && typeof override === 'object' ? normalizeSpeechSettings({ ...base, ...override }) : base
  const pubSettings = await readPublicSpeechSettings(webCtx)
  const discovered = await discoverDshSpeechCredentials(webCtx)
  const cleanText = prepareSpeakableText(text, scope || 'full')
  if (!cleanText) throw new Error('没有可朗读的文本内容')

  const hasCustomPreview = Boolean((designPrompt && String(designPrompt).trim()) || (cloneAudioBase64 && String(cloneAudioBase64).trim()))
  const { useProvider, useVoice } = hasCustomPreview
    ? { useProvider: 'xiaomi', useVoice: voice || '' }
    : resolveTargetProviderAndVoice(settings, pubSettings, { provider, voice, voiceKey })
  const signal = AbortSignal.timeout(90000)

  if (useProvider === 'dsh') {
    return await synthesizeDshNative(settings, cleanText, useVoice, signal, webCtx)
  }
  if (useProvider === 'doubao') {
    return await synthesizeDoubao(settings, discovered, cleanText, useVoice, format, signal)
  }
  return await synthesizeXiaomi(settings, discovered, cleanText, useVoice, format, signal, {
    designPrompt,
    cloneAudioBase64,
    cloneMimeType,
    instruction,
  })
}

export async function exportSpeechToVault(root, { text, title = '配音音频', provider, voice, voiceKey, outputPath, format = 'mp3', webCtx } = {}) {
  if (typeof root !== 'string' || !root.trim()) throw new Error('尚未设置工作台根目录')
  const rootAbs = resolve(root)
  const rootPrefix = rootAbs.endsWith(sep) ? rootAbs : rootAbs + sep
  if (typeof outputPath === 'string' && outputPath.trim() !== '') {
    const probeAbs = resolve(rootAbs, outputPath.trim().replaceAll('\\', '/'))
    if (probeAbs !== rootAbs && !probeAbs.startsWith(rootPrefix)) {
      throw new Error('配音输出路径越界，必须位于工作台根目录内')
    }
  }
  const settings = await readSpeechSettings()
  const pubSettings = await readPublicSpeechSettings(webCtx)
  const cleanText = prepareSpeakableText(text, 'full')
  if (!cleanText) throw new Error('没有可配音的文本内容')

  const { useProvider, useVoice } = resolveTargetProviderAndVoice(settings, pubSettings, { provider, voice, voiceKey })
  const maxSegChars = useProvider === 'dsh' ? 2400 : 300
  const segments = splitTextSegments(cleanText, maxSegChars)
  if (segments.length === 0) throw new Error('没有可配音的文本段落')

  const isWavTarget = useProvider === 'dsh' || format === 'wav'
  const fmt = isWavTarget ? 'wav' : 'mp3'

  let finalBuf
  if (segments.length === 1) {
    const single = await synthesizeSpeech({
      text: segments[0],
      provider: useProvider,
      voice: useVoice,
      format: fmt,
      scope: 'full',
      webCtx,
    })
    finalBuf = single.buffer
  } else if (isWavTarget) {
    const pcmChunks = []
    let sr = 24000
    for (const seg of segments) {
      const part = await synthesizeSpeech({
        text: seg,
        provider: useProvider,
        voice: useVoice,
        format: 'wav',
        scope: 'full',
        webCtx,
      })
      const extracted = extractWavPcm(part.buffer)
      if (extracted.sampleRate) sr = extracted.sampleRate
      if (extracted.pcm.length > 0) pcmChunks.push(extracted.pcm)
    }
    finalBuf = pcm16MonoToWavBuffer(Buffer.concat(pcmChunks), sr)
  } else {
    const mp3Chunks = []
    for (let i = 0; i < segments.length; i += 1) {
      const part = await synthesizeSpeech({
        text: segments[i],
        provider: useProvider,
        voice: useVoice,
        format: 'mp3',
        scope: 'full',
        webCtx,
      })
      mp3Chunks.push(i === 0 ? part.buffer : stripLeadingId3v2(part.buffer))
    }
    finalBuf = Buffer.concat(mp3Chunks)
  }

  let relOut = ''
  if (typeof outputPath === 'string' && outputPath.trim() !== '') {
    const cleanRel = outputPath.trim().replaceAll('\\', '/').replace(/^\/+/, '')
    const curExt = extname(cleanRel).toLowerCase()
    relOut = curExt === `.${fmt}`
      ? cleanRel
      : (curExt ? cleanRel.slice(0, -curExt.length) + `.${fmt}` : `${cleanRel}.${fmt}`)
  } else {
    const safeTitle = String(title || '配音音频').replace(/[\\/:*?"<>|\r\n]+/g, '_').slice(0, 48) || '配音音频'
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
    relOut = `素材/音频/${safeTitle}_${stamp}.${fmt}`
  }

  const abs = resolve(rootAbs, relOut)
  if (abs !== rootAbs && !abs.startsWith(rootPrefix)) {
    throw new Error('配音输出路径越界，必须位于工作台根目录内')
  }
  await mkdir(dirname(abs), { recursive: true })
  await writeFile(abs, finalBuf)

  return {
    ok: true,
    path: relOut,
    size: finalBuf.length,
    format: fmt,
    provider: useProvider,
    voice: useVoice,
    segments: segments.length,
  }
}

// ── ASR 语音识别（小米 MiMo / 豆包语音 / DSH 原生，复用同一渠道密钥） ──────────

export async function transcribeWithXiaomi(audioBase64, settings, language, signal) {
  const discovered = await discoverDshSpeechCredentials()
  const eff = resolveEffectiveXiaomi(settings, discovered)
  if (!eff.apiKey) throw new Error('尚未配置小米 MiMo API Key，无法使用小米语音识别')
  const endpoint = resolveXiaomiEndpoint(eff.apiKey, eff.baseURL)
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
      authorization: `Bearer ${eff.apiKey}`,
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
  const discovered = await discoverDshSpeechCredentials()
  const eff = resolveEffectiveDoubao(settings, discovered)
  if (!eff.apiKey) throw new Error('尚未配置豆包语音 API Key，无法使用豆包语音识别')
  const cleanB64 = audioBase64.replace(/^data:[^;]+;base64,/i, '').trim()
  const res = await fetch(DOUBAO_ASR_FLASH_ENDPOINT, {
    method: 'POST',
    signal,
    headers: {
      'X-Api-Key': eff.apiKey,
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
  if (webCtx) setSpeechHostContext(webCtx)
  const cleanAudio = typeof audioBase64 === 'string' ? audioBase64.trim() : ''
  if (!cleanAudio) throw new Error('没有收到录音数据，请重新录音')
  const settings = await readSpeechSettings()
  const chosen = providerId === 'xiaomi' || providerId === 'xiaomi-mimo-asr'
    ? 'xiaomi'
    : providerId === 'doubao' || providerId === 'doubao-asr'
      ? 'doubao'
      : providerId === 'dsh'
        ? 'dsh'
        : settings.asrProvider
  const signal = AbortSignal.timeout(90000)

  try {
    if (chosen === 'xiaomi') {
      const r = await transcribeWithXiaomi(cleanAudio, settings, language, signal)
      return { ok: true, text: r.text, provider: r.provider, language: language || settings.asrLanguage }
    }
    if (chosen === 'doubao') {
      const r = await transcribeWithDoubao(cleanAudio, settings, language, signal)
      return { ok: true, text: r.text, provider: r.provider, language: language || settings.asrLanguage }
    }

    const ctx = webCtx || speechHostCtx
    const sc = ctx && typeof ctx.get === 'function' ? ctx.get('speechController') : undefined
    const stt = ctx && typeof ctx.get === 'function' ? ctx.get('speechToText') : undefined
    let result
    if (sc && typeof sc.transcribe === 'function') {
      result = await sc.transcribe({
        audioBase64: cleanAudio,
        ...(typeof providerId === 'string' && providerId !== '' && providerId !== 'dsh' ? { providerId } : {}),
        ...(typeof language === 'string' && language !== '' ? { language } : {}),
      }, signal)
    } else if (stt && typeof stt.resolve === 'function' && typeof stt.transcribe === 'function') {
      const audio = Buffer.from(cleanAudio, 'base64')
      const spec = stt.resolve({
        audio,
        ...(typeof providerId === 'string' && providerId !== '' && providerId !== 'dsh' ? { providerId } : {}),
        ...(typeof language === 'string' && language !== '' ? { language } : {}),
      })
      result = await stt.transcribe(spec, signal)
    } else {
      throw new Error('当前 DSH 环境未启用原生语音识别，可在「配音台」切换为小米 MiMo 语音识别')
    }
    return {
      ok: true,
      text: typeof result?.text === 'string' ? result.text.trim() : '',
      provider: result?.provider || 'dsh-native',
      language: result?.language || language || 'auto',
    }
  } catch (err) {
    if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new Error('语音识别超时（超过 90 秒），请缩短单次录音或检查网络后重试')
    }
    throw err
  }
}

/** 向 DSH 原生 speechToText 服务注册小米识别器，让 DSH 主界面也能切换使用。 */
export function registerDshAsrProviders(ctx) {
  if (ctx) setSpeechHostContext(ctx)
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
