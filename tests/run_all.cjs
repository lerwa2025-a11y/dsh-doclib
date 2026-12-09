/**
 * 工作台插件回归总入口（2026-12-09）
 *
 * 跑两类检查：
 *   A. 仓库根目录的 test_*.mjs —— 8 个单测（宿主逻辑，不进公开仓库）
 *   B. tests\ 下的两个长期脚本 —— 设计画风静态检查 + 真 Chrome 运行时渲染
 *
 * 全部查的是**正在运行的那份**（安装目录），不是仓库副本；
 * 仓库副本由 同步源码.ps1 保证与安装目录逐字节一致。
 *
 * 用法：
 *   node tests\run_all.cjs
 *   set DOCLIB_DIR=E:\some\where\dsh-doclib && node tests\run_all.cjs
 */
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const REPO = path.resolve(__dirname, '..')
const INST = process.env.DOCLIB_DIR
  || 'E:\\AGENT\\DSH\\dsh-home\\profiles\\desktop\\node_modules\\dsh-doclib'
const WORK = path.join(os.tmpdir(), 'dsh-doclib-regression')

if (!fs.existsSync(INST)) { console.log('找不到安装目录：' + INST); process.exit(1) }
fs.mkdirSync(WORK, { recursive: true })

/* 仓库根的 8 个单测。按名字排序，保证输出顺序稳定。 */
const unit = fs.readdirSync(REPO)
  .filter((f) => /^test_.*\.mjs$/.test(f))
  .sort()
  .map((f) => path.join(REPO, f))

/* tests\ 下的长期脚本 */
const long = ['verify_design.cjs', 'runtime_render.cjs']
  .map((f) => path.join(__dirname, f))
  .filter((p) => fs.existsSync(p))

const jobs = [
  ...unit.map((p) => ({ p, kind: '单测' })),
  ...long.map((p) => ({ p, kind: '长期' })),
]

if (jobs.length === 0) { console.log('一个脚本都没找到'); process.exit(1) }

let failed = 0
const rows = []

for (const { p, kind } of jobs) {
  const name = path.basename(p)
  const r = spawnSync(process.execPath, [p], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout: 300000,
    cwd: REPO,
    env: { ...process.env, DOCLIB_DIR: INST, WORK_DIR: path.join(WORK, name) },
  })
  const out = String(r.stdout || '') + '\n' + String(r.stderr || '')
  const okExit = r.status === 0

  /* 尽量从输出里捞出「通过 X / Y」，捞不到就只看退出码 */
  let note = ''
  const m = out.match(/通过\s*(\d+)\s*\/\s*(\d+)/)
  if (m) note = m[1] + '/' + m[2]
  else if (/全过|全部通过|所有.*通过/.test(out)) note = '全过'
  else note = 'exit ' + r.status

  if (!okExit) {
    failed += 1
    const tail = out.trim().split(/\r?\n/).slice(-6).join('\n      ')
    rows.push('  ✗ [' + kind + '] ' + name + '  ' + note + '\n      ' + tail)
  } else {
    rows.push('  ✓ [' + kind + '] ' + name + '  ' + note)
  }
}

console.log('=== 工作台插件回归 ===')
console.log('安装目录：' + INST)
console.log('')
console.log(rows.join('\n'))
console.log('')
console.log(failed === 0
  ? '全部通过（' + jobs.length + ' 个脚本）'
  : '失败 ' + failed + ' / ' + jobs.length + ' 个脚本')
process.exit(failed === 0 ? 0 : 1)
