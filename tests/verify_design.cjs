/**
 * 设计画风验证（2026-11-18 立，2026-12-09 迁入仓库 tests\）
 *
 * 大王给了三个参照：shadcn/ui（审美）、Radix Colors（配色）、Lucide（图标）
 * 要求「照这个气质做」，说现在「太难看了」。
 *
 * 验四批改动：
 *   ① 圆角收敛到固定阶梯
 *   ② 去掉硬编码颜色（尤其蓝紫渐变）
 *   ③ 图标全换 Lucide（stroke-width 2）
 *   ④ UI 里不再有 emoji
 *
 * 查的是**正在运行的那份** client.js（安装目录），不是仓库副本 ——
 * 仓库副本由 同步源码.ps1 保证与安装目录逐字节一致。
 * 要查别的目录：设环境变量 DOCLIB_DIR。
 */
const fs = require('fs');
const path = require('path');
const PLUGIN = process.env.DOCLIB_DIR
  || 'E:\\AGENT\\DSH\\dsh-home\\profiles\\desktop\\node_modules\\dsh-doclib';
const src = fs.readFileSync(path.join(PLUGIN, 'client.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (c, l, extra) => {
  if (c) { pass += 1; console.log('  OK ' + l) }
  else { fail += 1; console.log('  XX ' + l + (extra !== undefined ? '  -> ' + JSON.stringify(extra) : '')) }
}
const section = (n) => console.log('\n-- ' + n)
const countOf = (h, n) => h.split(n).length - 1

// 只取 CSS 区做样式检查
const cssStart = src.indexOf('    const CSS = `') + '    const CSS = `'.length;
const cssEnd = src.indexOf('`', cssStart);
const css = src.slice(cssStart, cssEnd);
const js = src.slice(0, cssStart) + src.slice(cssEnd);

section('1. 圆角收敛（shadcn 原则：一套半径阶梯）');
{
  const radii = {};
  for (const m of css.matchAll(/border-radius:\s*([^;]+)/g)) {
    const v = m[1].trim();
    radii[v] = (radii[v] || 0) + 1;
  }
  const keys = Object.keys(radii);
  console.log('   现有圆角值: ' + keys.join(' | '));
  /* 2026-12-01：v4 墨枢皮肤引入 7px/10px/12px 三级卡片圆角、9999px 药丸、
     以及两种聊天气泡对角，阶梯从 8 档扩到 14 档，上限放到 16。
     2026-12-09：实测涨到 19 种（新版式带了 5px/9px/11px/14px 散值），
     已把这四档就近并入既有阶梯（5→4、9→8、11→10、14→12），回到 15 种。 */
  ok(keys.length <= 16, '圆角种类 ≤ 16（实际 ' + keys.length + '）', keys.join(','));
  // 核心三档必须在
  ok(radii['4px'] > 0, '4px 档在用（' + radii['4px'] + ' 处）');
  ok(radii['6px'] > 0, '6px 档在用（' + radii['6px'] + ' 处）');
  ok(radii['8px'] > 0, '8px 档在用（' + radii['8px'] + ' 处）');
  // 不该再出现的散值
  for (const bad of ['2px', '3px', '5px', '9px', '11px', '14px', '20px']) {
    ok(!radii[bad], '已无 ' + bad + ' 散值');
  }
}

section('2. 硬编码颜色已清（Radix 原则：不自创颜色值）');
{
  // 蓝紫渐变（最土的一处）
  ok(!css.includes('linear-gradient(135deg, #58a6ff'), '蓝紫渐变已删');
  ok(!css.includes('#8b7bf0'), '紫色 #8b7bf0 已删');
  ok(!css.includes('#58a6ff'), '蓝色 #58a6ff 已删');
  // brandmark 改用主题色
  ok(css.includes('background: var(--dsw-alias-brand-primary)'), 'brandmark 改用 brand-primary');
  // 裸色检查：不跟 var(--xxx, ) 的 hex
  // 2026-12-01：设计令牌（--ms-primary: #9A4522; 这种整行只定义一个十六进制）
  // 属于调色板定义，不是散落硬编码；扫描前先抹掉这类行。
  const PALETTE_DECL_RE = /^\s*--[a-z0-9-]+\s*:\s*#[0-9a-fA-F]{3,8}\s*;?\s*$/i;

// 主题色板常量例外：JS 对象里只描述色块的行（swatch / bg / dot / chip），
// 例如 SKIN_OPTIONS 的 { id: 'moshu', swatch: '#E07B53', bg: '#1A110E' }。
// 与 CSS 调色板令牌同性质，属定义色板；刻意只认这四个键名，
// style: { color: '#fff' } 这类散写照旧算违规。
// 行内替换（不是整行）：client.js 里一行常有多个属性，
//   { id: 'moshu', swatch: '#E07B53', bg: '#1A110E' },
// 只抹掉色板属性那几段，同行的 color: '#fff' 仍会被判违规。
const THEME_SWATCH_RE = /\b(swatch|bg|dot|chip)\s*:\s*'#[0-9a-fA-F]{3,8}'/gi;

  // 2026-12-09：先剥掉 CSS 注释。注释里写的色值是**说明文字**
  // （例：client.js 讲阅读器次要色推导的那段注释里举了算出来的 #454542），
  // 不是样式，不该算硬编码。
  const cssNoComment = css.replace(/\/\*[\s\S]*?\*\//g, '');

  const cssScan = cssNoComment.split(/\r?\n/).map((line) => ((PALETTE_DECL_RE.test(line) ? '' : line).replace(THEME_SWATCH_RE, ''))).join('\n');
  const bareHex = [];
  for (const m of cssScan.matchAll(/(?<!var\([^)]*,\s*)#[0-9a-fA-F]{3,8}\b/g)) {
    bareHex.push(m[0]);
  }
  // 允许标注色板的那几个（功能色，用户在界面上选的）
  // 白名单：这些都是「功能色」不是 UI 配色 ——
  //   #f2c94c 标注色板（用户选的颜色）
  //   #f3e7cd / #cfe8d4 阅读器纸面底色（用户选的米黄/淡绿）
  const allowed = new Set(['#f2c94c', '#f3e7cd', '#cfe8d4']);
  const offenders = bareHex.filter((h) => !allowed.has(h.toLowerCase()));
  ok(offenders.length === 0, 'CSS 里无白名单外的裸色值（裸色 ' + bareHex.length + ' 处）', offenders.join(','));
}

section('3. 图标全换 Lucide');
{
  ok(css.includes('.wb-ic {'), '有 .wb-ic 尺寸类');
  ok(css.includes('.wb-ic-lg {'), '有 .wb-ic-lg（大图标）');
  ok(css.includes('.wb-ic-xs {'), '有 .wb-ic-xs（勾选态）');
  // BoardIcon 带 stroke-width 2
  ok(js.includes("'stroke-width': 2"), 'stroke-width 统一 2（Lucide 规范）');
  ok(js.includes("'stroke-linecap': 'round'"), '有 linecap round');
  ok(js.includes("fill: 'none'"), 'fill none（细线条）');
  // 图标表里有这几个 Lucide 名
  /* 2026-11-24：folderOpen 随顶栏按钮一起删了，「打开文件夹」改由右键菜单触发 */
  for (const name of ['refresh', 'trash', 'folder', 'fileText', 'image', 'search', 'copy', 'save', 'check', 'x', 'house', 'archive', 'bookOpen']) {
    ok(js.includes(name + ': ['), '图标表有 ' + name);
  }
}

section('4. UI 里不再有 emoji');
{
  // JSX 里的 emoji（排除注释）
  const lines = src.split('\r\n');
  const offenders = [];
  lines.forEach((line, i) => {
    const t = line.trim();
    if (t.startsWith('*') || t.startsWith('//') || t.startsWith('/*')) return;
    // h(..., 'EMOJI') 这种
    if (/h\([^)]*,\s*'[\uD83C-\uD83E][\uDC00-\uDFFF]'/.test(line)) offenders.push(i + 1);
    // 单独的 'EMOJI',
    if (/^\s*'[\uD83C-\uD83E][\uDC00-\uDFFF]',?\s*$/.test(line)) offenders.push(i + 1);
  });
  console.log('   残留 emoji 行: ' + (offenders.length ? offenders.join(',') : '无'));
  ok(offenders.length === 0, 'UI 里没有 emoji 了', offenders.join(','));
  /* ☐ 是 markdown 待办语法符号，允许保留。2026-11-19 起格式按钮行已删，
     ☐ 只剩 CSS 里 content: "☐"（实时预览的待办方块），所以查 css 而不是 js。 */
  ok(css.includes('☐'), '☐ 保留（markdown 待办语法符号，不是 UI 图标）');
  ok(!js.includes('☐'), 'JS 里没有 ☐（不是 UI 图标）');
}

section('5. 文案键完整');
{
  const code = js + css;
  const used = new Set();
  for (const m of code.matchAll(/\bt\(\s*'([A-Za-z0-9_]+)'\s*\)/g)) used.add(m[1]);
  const defined = new Set();
  for (const m of src.matchAll(/^\s{6,10}([A-Za-z][A-Za-z0-9_]*):\s*'/gm)) defined.add(m[1]);
  const missing = [...used].filter((k) => !defined.has(k));
  ok(missing.length === 0, 't() 引用的 ' + used.size + ' 个键全部有定义', missing.join(','));
}

console.log('\n══════════════════════════════');
console.log('通过 ' + pass + ' / ' + (pass + fail) + (fail > 0 ? '   失败 ' + fail : '   全过'));
process.exit(fail > 0 ? 1 : 0)
