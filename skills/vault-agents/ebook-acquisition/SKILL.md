---
name: ebook-acquisition
description: 电子书抓取与成品质检（素材区通用）：按站点优先级抓在线小说/长文正文、切章合并成 UTF-8 BOM+CRLF 的干净 TXT，过「无广告无乱码无截断」四道门禁后再归档进 素材/电子书/。内置努努书坊/爱下/和图书三套通路，哪条走通用哪条。
---

# 电子书抓取与成品质检（ebook-acquisition）

当用户要求「下载 / 找 / 抓一本电子书」「把某本小说弄成 txt 放进素材库」「帮我搞个 epub 或全本」时，按本规程执行。核心不是"下到文件"，而是**下到一份读起来不出戏的正文**——中文盗版站点普遍存在三类硬伤：逐章尾部被截断、章节名粘在上一段末尾、满屏站点广告水印。这个技能的整套流程就是围剿这三类硬伤。

## 铁律

1. **成品必须过 verify 门禁才准归档**。`verify` 返回 FAIL 就不许把文件写进 `素材/电子书/`，要么换源重抓，要么明确告诉用户这份源的缺陷在哪。
2. **抓取缓存与成品严格分流**。原始章节缓存、zip、中间 JSON 一律落 `.scratch/素材/ebook_<书名>_<YYYY-MM-DD>/cache/`；只把 `merge` 出来的成品 TXT 归档到 `素材/电子书/<分类>/`。
3. **成品命名统一**：`《书名》（校对版全本）作者：XXX.txt`，章数明显多于正版标注时写 `《书名》（全本N章）作者：XXX.txt`。已有同名文件先比对字数与章节数，不要盲目覆盖。
4. **不追付费墙**。VIP 章节、需登录才能看的正文、付费解锁的内容不抓；遇到就停手告诉用户到此为止。
5. **编码只准 UTF-8 with BOM + CRLF**。中文阅读器（尤其老版多看、静读天下、Windows 记事本）对无 BOM 的 UTF-8 常识别成 ANSI，一打开全是乱码。

## 站点优先级（按正文完整度，不是按名气）

| 顺位 | 站点 | 形态 | 判断 |
|---|---|---|---|
| ① | 努努书坊 `kanunu8.com` | GBK 网页，`/book3/<id>/index.html` + 数字页 | **首选**。正文完整、句子不断、章节独立成页 |
| ② | 和图书 `hetushu.com` | UTF-8 网页，`/book/<bid>/<sid>.html` | **优先用**。章数最全（常比正版标注还全），但正文顺序被 JS 打乱，必须走专用脚本还原 |
| ③ | 其他正规书站 | 网页 | 同上，结构需现场摸底 |
| ④ | 爱下电子书 `ixdzs` | zip 直下内嵌 TXT | **兜底**。速度最快但普遍逐章尾部截断，只能应急 |
| ✗ | 99csw.com / ixdzs.tw 在线阅读页 | 网页 | Cloudflare 403，别浪费时间 |

**同一本书多处都有时怎么选**：先看章节数与字数。和图书版《风流宗师牛保国》544 章 131 万字，ixdzs 的 zip 只有 321 章 82 万字且缺 7 章——**先比数量，再验质量**。数量少的直接放弃，别浪费时间修。

**关键教训**：ixdzs 那份 TXT 看起来又大又全（22 万字节），实际每章结尾都断在半句（"…而不是个好兆"、"…也不知哪个更可"），章节名还被粘在上一段末尾。**文件大小与完整性完全无关**，必须靠 `verify` 的截断检测判断。

## 两条通路，各用各的脚本

| 通路 | 脚本 | 适用站点 | 特点 |
|---|---|---|---|
| A · 直抓 | `scripts/ebook_fetch.py fetch --source kanunu\|ixdzs` | 努努、爱下 | 一次到位，抓到即正序 |
| B · 还原 | `scripts/fetch_hetushu.py` | 和图书 hetushu / hetubook | 正文乱序，靠 `token` 响应头还原 |

**两条通路的 cache 结构完全一致**（`_manifest.json` + 每章一个 `.txt`），所以**不管走哪条，合并和质检都用同一套**：

```powershell
python scripts\ebook_fetch.py merge  --cache CACHE --out 成品.txt --title "书名" --author "作者"
python scripts\ebook_fetch.py verify --file 成品.txt
```

这是刻意的设计——新站只要把「抓」这一步补上，后半段不用重写。

## 执行流程

### 第 1 步 · 建暂存目录

```powershell
$TASK = "S:\Agent自定义目录\工作台\素材\.scratch\素材\ebook_<书名>_<日期>"
New-Item -ItemType Directory -Force -Path "$TASK\cache" | Out-Null
```

### 第 2 步 · 抓取

脚本位置固定（相对本技能目录），只依赖标准库，用 `E:\tools\python\python.exe` 跑。

#### 通路 A · 努努书坊 / 爱下（直抓，`ebook_fetch.py`）

```powershell
# 首选：努努书坊
& 'E:\tools\python\python.exe' scripts\ebook_fetch.py fetch `
    --source kanunu `
    --url 'https://www.kanunu8.com/book3/7066/index.html' `
    --cache "$TASK\cache" --sleep 1.2

# 兜底：爱下电子书 zip（注意走 http，https 常因证书链失败）
& 'E:\tools\python\python.exe' scripts\ebook_fetch.py fetch `
    --source ixdzs --url 'http://down7.ixdzs8.com/<BOOKID>.zip' --cache "$TASK\cache"
```

抓完会打印每章的段落数与首句，**先看首句**：如果首句是「李靖、红拂、虬髯…」这种真正文，源就对了；如果是「内容还在处理中」或站点名，说明解析位置变了。

#### 通路 B · 和图书（乱序还原，`fetch_hetushu.py`）

```powershell
& 'E:\tools\python\python.exe' scripts\fetch_hetushu.py `
    --url 'http://www.hetushu.com/book/8329/index.html' `
    --cache "$TASK\cache" --workers 5
```

`--url` 给目录页或任意一章正文页都行，脚本自己认书号。可选 `--limit 6` 先试抓几章；`--workers` 建议 4~6，再多容易被限速；`--host` 可切 `http://m.hetushu.com` 镜像。

抓完会打印 `完成：成功 N 跳过 M 失败 K`。**中断了直接重跑同一条命令**，已有章节按 SID 自动跳过。

**为什么必须用这个脚本**：和图书章节页里的段落本来就是乱序的，靠 `section.js` 在浏览器端重排。直接抓 HTML 拿到的是一堆断句错乱的文本——看着像正文，读起来完全不通。还原逻辑在下面「和图书这一站的特殊处理」。

### 第 3 步 · 合并

```powershell
& 'E:\tools\python\python.exe' scripts\ebook_fetch.py merge `
    --cache "$TASK\cache" --out "$TASK\成品.txt" `
    --title '书名' --author '作者' `
    --intro '一句话简介，可省略' --intro-heading '【序】'
```

产物结构固定为：`书名` → `作者：XXX` → `【序】简介` → 30 个等号分隔线 → 各章（标题行 + 全角两格缩进正文）。

### 第 4 步 · 质检（强制）

```powershell
& 'E:\tools\python\python.exe' scripts\ebook_fetch.py verify --file "$TASK\成品.txt"
```

四道门禁全绿才算 PASS：

| 门禁 | 判据 | 不过怎么办 |
|---|---|---|
| HTML 残留 | 必须 0 | 解析器漏了标签，补正则或换选择器 |
| 广告残留 | 必须 0 | 往 `AD_PATTERNS` 加该站特征词 |
| 乱码字符 | 必须 0 | 编码选错，改 `--encoding` 或换源 |
| 疑似截断 | 必须 0 处 | **换源**，不要试图修补 |

**先看「小节数」对不对**，这是最容易骗人的一项。截断检测靠 `CHAPTER_HEAD_RE` 切节，如果章节标题一个都没认出来，`小节数` 会是 0，截断也就跟着报 0 处——**PASS 得毫无意义**。所以：

- 小节数必须等于实际章节数（拿目录页的章数对一下）
- 小节数明显偏多 → 有正文句子被误判成标题，看 `CHAPTER_HEAD_RE` 是否太松
- 小节数是 0 或远小于章数 → 标题形态没覆盖，看是不是新站用了没见过的写法

「疑似截断」的判定逻辑：拆出每一节，看最后一整段收尾是不是落在 `。！？…”』」）` 这类句末标点上。落在 → 正常结束；没落 → 这一段被硬切了。ixdzs 源在这个检测下必然报一片，这正是它的价值。

### 第 5 步 · 归档

PASS 之后才写进正式目录，走 `doclib_*`（不触发 ACL 弹窗）：

```
doclib_mkdir  素材/电子书/小说          # 不存在才建，已存在直接跳过
doclib_move   .scratch/素材/ebook_<书名>_<日期>/成品.txt  →  素材/电子书/小说/
```

移动后用 `doclib_rename` 改成 `《书名》（校对版全本）作者：XXX.txt`。章数特别全的（比如和图书这种比正版标注还多的）可以写成 `《书名》（全本N章）作者：XXX.txt`。

### 第 6 步 · 汇报

给用户的表里只说结论，不要贴全过程日志：

- 成品路径 + 字数 + 章节数 + 编码
- **用的哪个源，为什么选它**（尤其换过源时必须说明前一个源坏在哪）
- 抽检证据：首段一句、末段一句，证明没断
- 过程文件留在 `.scratch/素材/...`，可删可留

## 和图书这一站的特殊处理（通路 B 原理）

这一站的坑是全套流程里最隐蔽的，值得单独记一笔——**不写下来下次一定重新踩**。

### 坑 1 · 段落顺序被打乱

`<body data-doctype="json" data-randomtype="substep">` 这个标记就是信号。`section.js` 干了三件事：

1. 向 `r<章节ID>.json` 发 AJAX（服务端回 **204 No Content**）
2. 从**响应头 `token`** 取数据，`base64` 解码后按 `/[A-Z]+%/` 切出数字序列
3. 按序列把段落插回原位，同时用 `cloneNode` 造干扰段、随机类名 + CSS 隐藏

还原算法（照抄 `content.load()`）：

```python
seq = [x for x in re.split(r"[A-Z]+%", base64.b64decode(token).decode("utf-8")) if x]
out, b = [None] * len(seq), 0
for i, tok in enumerate(seq):
    v = int(tok)
    if v < 5:
        out[v] = divs[i]; b += 1      # 低位槽直接占
    else:
        out[v - b] = divs[i]          # 高位要减掉已被低位占走的数量
```

`b` 是「已被低位槽占掉的段落数」。还原后必须检查**无空位**、且 `len(seq) == len(divs)`——两者任一不满足就是 token 失效（多半命中了旧缓存），重取即可。

**取 token 的三个必要条件**，少一个就 404：

- URL 带随机 query：`r<sid>.json?v=<随机数>`
- 带 `Referer: 该章正文页`
- 带 `X-Requested-With: XMLHttpRequest`

### 坑 2 · 水印塞进词中间

三种埋法，全都要按**字符下标**删，不能简单 replace：

| 埋法 | 实例 | 正确结果 |
|---|---|---|
| 标签包着 | `<dfn>和*图*书</dfn>` `<s>和-图-书</s>` `<var>和图书</var>` | 整段删掉 |
| 裸文本插字 | `脚步踉和图书跄无力` | `脚步踉跄无力` |
| 全角伪装 | `ｈｔtｐs://m•hetushu.cｏm•cｏｍ` | 整段删掉 |

还有敏感词规避符：`刺|激` → `刺激`（只在两个汉字之间的竖线才删）。

**做法**：把整行折叠成等长副本（全角→半角，各种间隔点 `•·・` → `.`），在副本上匹配拿到下标，回原行按掩码删。折叠表保证长度一一对应，下标才能直接复用：

```python
FOLD = {chr(c): chr(c - 0xFEE0) for c in range(0xFF01, 0xFF5F)}
for c in "\u2022\u00b7\u30fb\u2219\u22c5\u2027": FOLD[c] = "."
def fold(s): return "".join(FOLD.get(ch, ch) for ch in s)
```

只做全角折叠，**绝不 NFKC**（理由见下面坑位表）。

### 坑 3 · 正文容器里有遮罩

`<div id="content">` 的第一个子 div 是 `<div class="mask mask2">`（空遮罩），必须跳过，否则段数永远比 token 多 1。

## 站点解析器怎么摸（换新站时）

脚本内置了 `kanunu`、`ixdzs`（走 `ebook_fetch.py`）和 `hetushu`（走 `fetch_hetushu.py`）三个解析器。遇到第四个站，按这个顺序摸底，别上来就写全量代码：

1. **抓目录页**，`decode(raw, "gbk")` 试解码，看章节链接的正则特征（数字命名？`/read/xxx/pN.html`？）
2. **抓一章正文页**，找正文容器的唯一特征（`width="820"` 这类表格属性、`id="content"`）
3. **验证首段**是不是真正文，末段落到句号没有
4. **看 `<body>` 有没有 `data-randomtype` 之类的标记** —— 有就说明正文顺序是 JS 后置的，走通路 B 那套思路找顺序接口，别直接抓 HTML
5. 确认这几步都对，再循环抓全书，带 UA + Referer

写新解析器时，**只补「抓」这一步**，输出保持 `_manifest.json` + `每章一个 .txt` 的结构，`merge` / `verify` 原样复用。

## 已知坑位

- **`unicodedata.normalize("NFKC")` 是中文排版杀手**：它会把全角逗号句号压成半角。只能用 NFC。水印清洗需要全角等价时，用本技能的 `fold()` 逐字符查表，别动 NFKC。
- **HTTPS 证书链**：`.NET`/Python 走 ixdzs 的 https 常报 `Authentication failed`，改 http 镜像即可。
- **curl.exe 在沙盒里可能被管道权限挡住**（`\\.\pipe\LOCAL\dotnet_... denied`），直接用 Python 的 `urllib` 更稳。
- **ACL 权限**：`素材/电子书` 及其子目录偶尔缺 `WRITE_OWNER`，写入报 `Access to the path ... is denied`。先试 `doclib_write`/`doclib_move`（走宿主，绕过 ACL）；若仍失败，加载 `diagnose-windows-sandbox-acl` 技能修复，别硬猜。
- **章节名花式前缀**：努努书坊写成 `红佛夜奔---关于有趣【第三章】`，脚本的 `normalize_title()` 会归一成 `第三章`；`红佛夜奔【1】` 保留成 `【1】`。
- **站点错别字要照抄**：书名、章节名里的错字（如"红佛"vs"红拂"）是原站如此，除非用户要求，不改。
- **URL 必须带随机参数才不被缓存骗**：和图书的 `r<sid>.json` 不带 `?v=` 随机数会返回 404（命中旧缓存），重试时也要换新随机数。
- **章号与标题之间有没有空格**：和图书是 `第一章 重获"老"生`（带空格），ixdzs 是 `第1章重获"老"生`（不带）。`CHAPTER_HEAD_RE` 两种都认，但无空格形态限 14 字且不允许句读标点——否则正文里「第一章我去了北京，他还在家。」这种句子会被误判成标题。
- **`（全文完）` 不是广告**：这是作者写的收尾，要保留。`AD_PATTERNS` 里不要放 `全文完` / `全书完`。
- **行尾千万别叠 CR**：用 `open(..., newline="\r\n")` 写、内容里又已经含 `\r\n` 时，某些路径会出现 `\r\r\n`，在 Notepad 里表现为每行多一个空行。合并完检查一遍 `b"\r\r\n" in raw`。

## 交付后的可选项

归档完成后通常可以顺手提这几个方向（用 `:::choices` 按钮形式）：转 epub / mobi；找同作者其他作品；生成阅读笔记与拆解；提取人物/情节结构化资料。
