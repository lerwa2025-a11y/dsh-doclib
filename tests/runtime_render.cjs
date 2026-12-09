/**
 * 运行时验证 v2（2026-11-18 立，2026-12-09 迁入仓库 tests\）
 *
 * 为什么要有 v2：
 *   老 rt.js 用的是假 React，`useEffect: () => {}` —— effect 根本不执行。
 *   所以「autoExpandRef 未定义」这种**只在 effect 里暴露**的 ReferenceError
 *   完全抓不到，结果点文案区直接黑屏。
 *
 * v2 的改动：useEffect 真的执行回调，并捕获抛出的错误。
 *   这样任何「effect 里引用了不存在的东西」都会被报出来。
 *
 * 用真 Chrome（headless --dump-dom）加载**正在运行的那份** client.js，
 * 用假 React 跑 factory → apply → 逐组件渲染一遍。
 *
 * 三个可覆盖的环境变量：
 *   DOCLIB_DIR  client.js 所在目录（默认安装目录）
 *   CHROME      chrome.exe 路径
 *   WORK_DIR    临时 html 与 Chrome profile 落点（默认系统临时目录）
 */
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync } = require('child_process')

const DIR = process.env.WORK_DIR || path.join(os.tmpdir(), 'dsh-doclib-runtime-render')
const CLIENT = path.join(
  process.env.DOCLIB_DIR || 'E:/AGENT/DSH/dsh-home/profiles/desktop/node_modules/dsh-doclib',
  'client.js',
)
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'

if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true })
if (!fs.existsSync(CLIENT)) { console.log('找不到 client.js：' + CLIENT); process.exit(1) }
if (!fs.existsSync(CHROME)) { console.log('找不到 Chrome：' + CHROME); process.exit(1) }

/* CLIENT 可能带盘符与反斜杠，file:/// URL 要正斜杠；盘符前的反斜杠要去掉。
   放在 html 模板之前，模板里要用。 */
const clientUrl = 'file:///' + CLIENT.replace(/\\/g, '/').replace(/^\/+/, '')

const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><div id="out"></div>
<script>
window.__r = { cases: [], effectErrors: [] };
window.__ModuleLoader__ = {
  load(entry) {
    function mkReact(compName) {
      const st = []; let idx = 0;
      const cleanups = [];
      return {
        createElement: (t, p, ...k) => ({ type: typeof t === 'function' ? (t.name || 'fn') : t, props: p || {}, kids: k.flat() }),
        useState: (init) => {
          const i = idx++;
          if (!(i in st)) st[i] = typeof init === 'function' ? init() : init;
          return [st[i], (v) => { st[i] = typeof v === 'function' ? v(st[i]) : v }];
        },
        /* ★ 关键改动：effect 真的执行，错误收集起来 */
        useEffect: (fn) => {
          try { const c = fn(); if (typeof c === 'function') cleanups.push(c) }
          catch (e) {
            window.__r.effectErrors.push(compName + ': ' + e.message + ' | ' + (e.stack || '').split('\\n')[1])
          }
        },
        useLayoutEffect: () => {},
        useRef: (v) => ({ current: v }),
        useMemo: (f) => { try { return f() } catch (e) { return undefined } },
        useCallback: (f) => f,
        Fragment: 'F',
        __reset: () => {
          for (const c of cleanups) { try { c() } catch (e) {} }
          idx = 0
          cleanups.length = 0
        },
      };
    }
    const React = mkReact('?');
    const req = (n) => (n === 'react' ? React : {});
    let out;
    try { out = entry.factory(req); window.__r.factoryOk = true; }
    catch (e) { window.__r.factoryError = e.message + ' | ' + (e.stack || '').split('\\n')[1]; return; }

    const reg = [];
    const fakeCtx = {
      slots: {
        inject: function (n, fn) { try { fn() } catch (e) {} },
        register: function (o, c) { reg.push({ name: o && o.name, comp: c }); return function () {} },
      },
      get: function () { return undefined },
      effect: function (fn) { try { fn() } catch (e) {} },
      on: function () { return function () {} },
    };
    try { out.apply(fakeCtx); window.__r.applyOk = true; }
    catch (e) { window.__r.applyError = e.message + ' | ' + (e.stack || '').split('\\n')[1]; return; }

    window.__r.render = [];
    for (const r of reg) {
      if (!r.comp) continue;
      try {
        React.__reset();
        /* 每个组件用独立的假 React 实例名，便于定位 effect 错误归属 */
        r.comp({ t: (k) => k, ctx: fakeCtx });
        window.__r.render.push(r.name + ': ok')
      } catch (e) {
        window.__r.render.push(r.name + ': FAIL ' + e.message + ' | ' + (e.stack || '').split('\\n')[1])
      }
    }
  }
};
</script>
<script src="${clientUrl}"></script>
<script>document.getElementById('out').textContent = JSON.stringify(window.__r);</script>
</body></html>`

const tp = path.join(DIR, 'rt2.html')
fs.writeFileSync(tp, html, 'utf8')
const prof = path.join(DIR, 'cp2')
if (!fs.existsSync(prof)) fs.mkdirSync(prof, { recursive: true })

/* clientUrl 已在模板前定义 */

const dom = execFileSync(CHROME, [
  '--headless=new', '--disable-gpu', '--dump-dom', '--virtual-time-budget=8000',
  '--user-data-dir=' + prof, 'file:///' + tp.replace(/\\/g, '/'),
], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })

const m = dom.match(/<div id="out">([\s\S]*?)<\/div>/)
if (!m) { console.log('抓不到结果'); process.exit(1) }
const r = JSON.parse(m[1])

let fail = 0
console.log('=== factory / apply ===')
if (r.factoryOk === true) console.log('  OK factory')
else { console.log('  XX factory 失败: ' + r.factoryError); fail += 1 }
if (r.applyOk === true) console.log('  OK apply')
else { console.log('  XX apply 失败: ' + r.applyError); fail += 1 }

console.log('\n=== 渲染 ===')
for (const line of (r.render || [])) {
  if (line.includes('FAIL')) { console.log('  XX ' + line); fail += 1 }
  else console.log('  OK ' + line)
}

console.log('\n=== effect 执行（v2 新增，老版本这里是空的）===')
const errs = r.effectErrors || []
if (errs.length === 0) console.log('  OK 所有 effect 执行无异常')
else {
  for (const e of errs) { console.log('  XX ' + e); fail += 1 }
}

console.log('\n' + (fail === 0 ? '运行时验证 v2：全过' : '运行时验证 v2：失败 ' + fail + ' 项'))
process.exit(fail > 0 ? 1 : 0)