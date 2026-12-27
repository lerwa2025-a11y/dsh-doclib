---
name: vault-research
description: 资料调研与抓取落盘规范（素材助手主控专属）：整合联网搜索/本机终端/真浏览器三层取证通道与边界铁律，明确规定网页调研、资料下载与电子书抓取的「暂存区留痕 → 质检整理 → 正式成品落盘」全链路（报告进 素材/笔记/报告/、配图进 素材/图片/<主题>/、电子书进 素材/电子书/<分类>/）。
---

# 资料调研与抓取落盘规范（vault-research）

适用于**素材助手**执行联网搜索、网页调研、外部资料下载与电子书抓取。本技能核心解决两件事：**怎么合规取证**，以及**过程产物与最终成品怎么落盘**。

---

## 一、落盘总纲（铁律）

1. **过程产物一律进暂存区（`.scratch/素材/`）**：原始网页 HTML、未清洗摘录、章节缓存、zip 压缩包、中间 JSON、网页截图、临时抓取脚本与日志，必须写入 `.scratch/素材/` 下对应任务子目录，严禁散落到工作区根目录或正式板块目录。
   - 网页调研任务：`.scratch/素材/调研_<YYYY-MM-DD>_<主题>/`
   - 电子书抓取任务：`.scratch/素材/ebook_<书名>_<YYYY-MM-DD>/cache/`
2. **正式成品按类型精准落盘（严守七大固定目录）**：
   - 调研报告 / 网页整理稿 → **`素材/笔记/报告/YYYY-MM-DD_<主题>.md`**
   - 随调研下载的参考图 → **`素材/图片/<主题>/`**（严禁改动 `素材/图片/插入图片/`）
   - 随调研下载的参考视频 → **`素材/视频/<主题>/`**
   - 随调研下载的参考音频 → **`素材/音频/<主题>/`**
   - 电子书成品（TXT / EPUB / PDF 等）→ **`素材/电子书/<分类>/`**（如 `素材/电子书/小说/`）
   - 3D 模型资产 → **`素材/3D模型/<主题>/`**
3. **正式落盘优先用 `doclib_*` 工具**：建目录、写报告、移动与重命名正式成品优先调用 `doclib_mkdir`、`doclib_write`、`doclib_move`、`doclib_rename`（走工作台宿主，不触发 Windows 沙盒 ACL 弹窗）；仅在跑抓取脚本或调用本地浏览器时使用终端工具。

---

## 二、三层取证通道与安全边界

先探测再抓，失败就降级，每轮结束必须交代拿到了什么、没拿到什么、为什么没拿到：

- **L1 联网搜索与读网页**（`tool-web`）：公开页面标题、简介、报道与免登录正文。
- **L2 本机终端抓公开页面**（`tool-pwsh`）：用 `curl` / `node` / `python` 抓免登录页面或公开接口；遇字体加密/动态加载/反爬立刻降级，不死磕。
- **L3 真浏览器复用登录态**（`E:\tools\browser-skill\bsk.exe`）：需要真实互动数据或动态正文时使用。
  - 先跑 `E:\tools\browser-skill\bsk.exe doctor` 探测；若扩展未连接，请用户在 Chrome/Edge 安装并保持浏览器开着后回复「好了」再继续。
  - 需要登录的站点先问用户是否已登录；出现验证码/滑块/扫码一律停手请用户手动过，**绝不代填密码或索取验证码**。
- **硬铁律**：单站每 2 秒最多 1 个请求、每轮最多采 50 条；**不绕付费墙 / VIP 章节**；拿不到的数字一律写「未获取」，严禁编造数据，每条数据标来源与日期，无来源判断标「推断」。

---

## 三、网页资料调研归档流程

1. **抓取留痕**：原始正文、摘录与元数据先落 `.scratch/素材/调研_<YYYY-MM-DD>_<主题>/`。
2. **去噪结构化**：剔除导航、广告与重复段落，按统一骨架成稿：
   - `# <主题>调研报告`（注明日期与目标）
   - `## 核心结论摘要`（3～5 条高密度结论）
   - `## 分主题详细发现`（分段或对比表）
   - `## 参考来源清单`（页面标题、原始 URL、抓取日期）
3. **正式落盘**：用 `doclib_mkdir` 确保 `素材/笔记/报告` 存在，再用 `doclib_write` 写入 `素材/笔记/报告/YYYY-MM-DD_<主题>.md`；参考图同步归入 `素材/图片/<主题>/`。
4. **交付汇报**：汇报核心结论、正式报告路径、附图路径及暂存区留痕路径。

---

## 四、电子书抓取与质检落盘流程

当用户要求「下载 / 找 / 抓一本电子书」「弄成 txt 放进素材库」时执行，核心目标是下到**无 HTML 残留、无广告、无乱码、无截断**的干净正文。

### 电子书专项铁律
1. **必须过 `verify` 四道门禁才准落盘**：`verify` 报 FAIL 严禁写入 `素材/电子书/`，必须换源重抓或向用户说明缺陷。
2. **成品命名统一**：`《书名》（校对版全本）作者：XXX.txt`（章数明显多于正版标注时写 `《书名》（全本N章）作者：XXX.txt`）；已有同名先比对字数与章数。
3. **编码统一**：UTF-8 with BOM + CRLF（避免 Windows 记事本与老阅读器乱码），写完确认无 `\r\r\n`。

### 站点优先级与脚本通路

| 顺位 | 站点 | 脚本通路（位于本技能 `scripts/`） | 说明 |
|---|---|---|---|
| ① | 努努书坊 `kanunu8.com` | `scripts/ebook_fetch.py fetch --source kanunu` | 首选，正文完整 |
| ② | 和图书 `hetushu.com` | `scripts/fetch_hetushu.py` | 章数最全，JS 乱序需靠 `token` 响应头还原 |
| ③ | 其他正规书站 | 现场摸底后复用 cache 结构 | 保持 `_manifest.json` + 每章 `.txt` |
| ④ | 爱下电子书 `ixdzs` | `scripts/ebook_fetch.py fetch --source ixdzs` | 仅应急（走 http，常有尾部截断） |
| ✗ | 99csw / ixdzs.tw 在线页 | — | Cloudflare 403，直接跳过 |

### 执行命令（自动探测本机 Python，路径与当前工作区联动）

```powershell
# 0. 自动探测 Python 与当前工作区根目录（优先环境变量 / PATH，找不到再提示）
$PY = (Get-Command python -ErrorAction SilentlyContinue)?.Source
if (-not $PY) { $PY = (Get-Command py -ErrorAction SilentlyContinue)?.Source }
$VAULT = if ($env:DOCLIB_VAULT_ROOT) { $env:DOCLIB_VAULT_ROOT } else { (Get-Location).Path }

# 1. 建暂存目录
$TASK = Join-Path $VAULT ".scratch\素材\ebook_<书名>_<日期>"
New-Item -ItemType Directory -Force -Path (Join-Path $TASK "cache") | Out-Null

# 2. 抓取（二选一）
& $PY scripts\ebook_fetch.py fetch --source kanunu --url '<目录URL>' --cache "$TASK\cache" --sleep 1.2
# 或和图书：
& $PY scripts\fetch_hetushu.py --url '<目录或章节URL>' --cache "$TASK\cache" --workers 5

# 3. 合并与强制质检
& $PY scripts\ebook_fetch.py merge  --cache "$TASK\cache" --out "$TASK\成品.txt" --title '书名' --author '作者'
& $PY scripts\ebook_fetch.py verify --file "$TASK\成品.txt"
```

### 质检通过后正式落盘
- 核对 `verify` 的「小节数」等于实际章节数，且 HTML 残留 = 0、广告残留 = 0、乱码 = 0、疑似截断 = 0。
- 通过 `doclib_mkdir`、`doclib_move`、`doclib_rename` 将 `$TASK\成品.txt` 移入 `素材/电子书/<分类>/《书名》（校对版全本）作者：XXX.txt`。
- 汇报成品路径、字数、章节数、选用源与首尾句抽检证据。
