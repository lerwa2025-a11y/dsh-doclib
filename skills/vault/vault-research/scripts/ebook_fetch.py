#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ebook_fetch.py —— 电子书抓取 / 合并 / 质检 一体化脚本

配套技能：ebook-acquisition（素材区通用技能）
适用：把在线中文小说 / 长文站点抓成本地 TXT，并对成品做结构性质检。

三个子命令
----------
  fetch   抓取站点，按章节落原始缓存（每章一个 .txt 在 cache/ 下）并打印清单
  merge   把 cache/ 合并成一本成品 TXT（UTF-8 BOM + CRLF，Windows/手机阅读器通吃）
  verify  对成品 TXT 做质检：HTML 残留 / 广告尾巴 / 乱码 / 章节尾部截断

典型用法
--------
  python ebook_fetch.py fetch  --source kanunu --url https://www.kanunu8.com/book3/7066/index.html --cache CACHE_DIR
  python ebook_fetch.py merge  --cache CACHE_DIR --out OUT.txt --title "红拂夜奔" --author "王小波"
  python ebook_fetch.py verify --file OUT.txt

  python ebook_fetch.py fetch  --source ixdzs --url http://down7.ixdzs8.com/117055.zip --cache CACHE_DIR
  （ixdzs 走 zip 直下，解出内嵌 txt 后同样落 cache 供 merge 使用）

为什么不用三方库
----------------
只用标准库，任何 Python 3.8+ 直接跑，不依赖 pip 安装。
"""

from __future__ import annotations

import argparse
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import zipfile

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
)

# 句子收尾标点：用于判断章节末尾是否被截断
SENT_END = "。！？…”』」）)】》.!?~～"

# 站点广告 / 水印尾巴，逐行剔除
AD_PATTERNS = [
    r"努努书坊", r"kanunu", r"ixdzs", r"爱下电子", r"书坊首页", r"上一页", r"下一页",
    r"返回目录", r"加入书签", r"投推荐票", r"手机阅读", r"www\.", r"http[s]?://",
    r"请记住本书", r"最快更新", r"无弹窗", r"全文阅读", r"本章未完", r"点击下一页",
    r"内容还在处理中", r"请稍后重", r"繁体", r"简体", r"最新网址", r"备用网址",
    r"章节错误", r"求月票", r"求订阅", r"作者有话说",
    r"已完结", r"连载中", r"^=+$",
]

# 章节标号本体（不带任何书名前缀）
_CH_NUM = r"第[一二三四五六七八九十百千零〇两\d]+[章节回卷幕]"
_CH_EXTRA = (r"序[章言]?|前言|后记|尾声|楔子|番外[一二三四五六七八九十\d]*"
             r"|附录|\d{1,3}")          # 裸数字：站点常写成「书名【1】」

# 章节标题行：裸标题，或「书名---关于XX【第一章】」这类带前缀后缀的形态，
# 或「第一章 重获“老”生」这种章号后面直接带章节名的形态（和图书、番茄系多是这种）。
# 第三种必须限长度，否则正文里以「第一章」开头的段落会被误判成标题：
#   · 带分隔符的放宽到 26 字，允许逗号顿号（如「第一百六十七章 以彼之道，还施彼身」）
#   · 无分隔符的收紧到 14 字，且不允许句子级标点（如「第1章重获“老”生」）
# 「关于…」只当**短标题**处理（努努书坊的「关于有趣」），一旦带句读标点必然是正文，
# 例如「关于道路监控方面的知识，牛保国是在看守所里了解到的。」——别把正文当章名。
CHAPTER_HEAD_RE = re.compile(
    rf"^(?:{_CH_NUM}|{_CH_EXTRA}|【\d{{1,3}}】|【(?:{_CH_NUM}|{_CH_EXTRA})】)$"
    rf"|^关于[^\s　，。！？；：、]{{1,12}}$"
    rf"|^.+【(?:{_CH_NUM}|{_CH_EXTRA})】$"
    rf"|^{_CH_NUM}(?:[ 　、.．:：·\-—]+[^\s　]{{1,26}}"
    rf"|[^\s　，。！？；：、]{{1,14}})$"
)

# 从带前缀的标题里抠出干净章节名，如「红佛夜奔---关于有趣【第一章】」-> 「第一章」
_BRACKET_TITLE_RE = re.compile(rf"^.*【((?:{_CH_NUM}|{_CH_EXTRA}))】$")

# 行内标题标记：正文末尾粘着的「书名---关于有趣【第三章】」
_INLINE_MARK_RE = re.compile(rf"【((?:{_CH_NUM}|{_CH_EXTRA}))】")


def split_inline_title(line: str) -> list[tuple[str, str]]:
    """
    把「正文…红佛夜奔---关于有趣【第三章】」切成
    [("body", "正文…"), ("title", "第三章")]。
    站点（尤其 ixdzs）把章节名粘在上一段末尾，不切就会整段错位。
    """
    m = _INLINE_MARK_RE.search(line)
    if not m:
        return [("body", line)]
    head = line[: m.start()]
    # 去掉粘在标题前的书名/栏目前缀，如「…好兆红佛夜奔---关于有趣」
    # 前缀里必有 --- / —— 分隔符；按其前的最后一个句末标点切，正文留在句号处
    if head and re.search(r"-{2,}|—{2,}", head):
        cut = max(head.rfind(ch) for ch in "。！？…”』」）)")
        if cut >= 0:
            head = head[: cut + 1]
    parts: list[tuple[str, str]] = []
    if head.strip():
        parts.append(("body", head.strip()))
    parts.append(("title", m.group(1)))
    tail = line[m.end():].strip()
    if tail:
        parts.extend(split_inline_title(tail))
    return parts


def normalize_title(raw: str) -> str:
    """把站点花式章节名归一成「第一章 / 前言 / 番外1」这种干净形式。"""
    s = (raw or "").strip()
    m = _BRACKET_TITLE_RE.match(s)
    if m:
        inner = m.group(1)
        # 「书名【1】」这种数字编号保留方括号形态，避免只剩一个光秃秃的数字
        return f"【{inner}】" if inner.isdigit() else inner
    return re.sub(r"^.+?-{2,}", "", s).strip() or s


# ────────────────────────────── HTTP ──────────────────────────────

def http_get(url: str, *, referer: str = "", timeout: int = 25, retries: int = 3) -> bytes:
    """带 UA / Referer 的 GET，失败重试。返回原始字节，编码由调用方决定。"""
    last = None
    for attempt in range(1, retries + 1):
        req = urllib.request.Request(url)
        req.add_header("User-Agent", UA)
        req.add_header("Accept", "text/html,application/xhtml+xml,*/*;q=0.8")
        req.add_header("Accept-Language", "zh-CN,zh;q=0.9")
        if referer:
            req.add_header("Referer", referer)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as exc:  # noqa: BLE001
            last = exc
            if attempt < retries:
                time.sleep(1.5 * attempt)
    raise RuntimeError(f"GET 失败 {url} -> {last}")


def decode(raw: bytes, encoding: str = "") -> str:
    """按候选编码解码。encoding 为空时自动试探 gbk / utf-8 / utf-8-sig。"""
    cands = [encoding] if encoding else []
    cands += ["utf-8-sig", "gb18030", "utf-8", "gbk", "big5"]
    for enc in cands:
        if not enc:
            continue
        try:
            text = raw.decode(enc)
        except (UnicodeDecodeError, LookupError):
            continue
        # 解码成功但出现大量替换符，说明选错编码
        if text.count("\ufffd") > max(3, len(text) // 500):
            continue
        return text
    return raw.decode("gb18030", errors="replace")


# ────────────────────────────── 正文清洗 ──────────────────────────────

def strip_tags(s: str) -> str:
    s = re.sub(r"(?i)<br\s*/?>", "\n", s)
    s = re.sub(r"(?i)</p\s*>", "\n", s)
    s = re.sub(r"(?i)<script.*?</script>", "", s, flags=re.S)
    s = re.sub(r"(?i)<style.*?</style>", "", s, flags=re.S)
    s = re.sub(r"<[^>]+>", "", s)
    s = (s.replace("&nbsp;", " ").replace("&amp;", "&").replace("&lt;", "<")
          .replace("&gt;", ">").replace("&quot;", '"').replace("&#39;", "'")
          .replace("&ldquo;", "“").replace("&rdquo;", "”").replace("&hellip;", "…"))
    return s


def clean_paragraphs(text: str, *, drop_ad: bool = True, min_len: int = 1) -> list[str]:
    """拆行、去空白、剔广告行、去空行。返回段落列表（不含章节标题）。"""
    text = text.replace("\r\n", "\n").replace("\r", "\n").replace("\u3000", "  ")
    # 只用 NFC 做字符组合规范化；绝不用 NFKC —— 它会把中文全角标点
    # 「，。！？：；（）」压成半角，破坏中文排版。
    import unicodedata as _ud
    text = _ud.normalize("NFC", text)
    out: list[str] = []
    for raw_line in text.split("\n"):
        line = raw_line.strip()
        if len(line) < min_len:
            continue
        if drop_ad and any(re.search(p, line, re.I) for p in AD_PATTERNS):
            continue
        out.append(line)
    return out


def drop_leading_title(paras: list[str]) -> list[str]:
    """章节正文首行常是重复的章节名 / 站点标题，命中即丢一行。"""
    if paras and CHAPTER_HEAD_RE.match(paras[0]):
        return paras[1:]
    return paras


# ────────────────────────────── 站点解析器 ──────────────────────────────

def parse_index_kanunu(html: str, base_url: str) -> list[dict]:
    """努努书坊目录页：<a href="148022.html">章节名</a>，数字命名且按顺序连续。"""
    from urllib.parse import urljoin
    items: list[dict] = []
    seen: set[str] = set()
    for m in re.finditer(r'href="(\d+\.html)"[^>]*>([^<]*)<', html):
        href, title = m.group(1), m.group(2).strip()
        if href in seen:
            continue
        seen.add(href)
        items.append({"id": href.replace(".html", ""), "title": title,
                      "url": urljoin(base_url, href)})
    return items


def extract_kanunu(html: str) -> list[str]:
    """努努书坊正文在 <td width="820" align="left" bgcolor="#FFFFFF">...</td> 里。"""
    m = re.search(
        r'<td[^>]*width="820"[^>]*>(.*?)</td>', html, re.S | re.I
    )
    if not m:
        # 兜底：找 id="content" 或最大的文本块
        m = re.search(r'id="content"[^>]*>(.*?)</div>', html, re.S | re.I)
    if not m:
        return []
    body = strip_tags(m.group(1))
    return drop_leading_title(clean_paragraphs(body))


def fetch_kanunu(url: str, cache: str, *, sleep_s: float = 1.2) -> list[dict]:
    """抓努努书坊整本。每章写 cache/<序号>_<标题>.txt，返回清单。"""
    os.makedirs(cache, exist_ok=True)
    idx_html = decode(http_get(url), "gbk")
    book_title = ""
    tm = re.search(r"<title>([^<]*)</title>", idx_html)
    if tm:
        book_title = re.sub(r"_.*$", "", strip_tags(tm.group(1))).strip()

    items = parse_index_kanunu(idx_html, url)
    if not items:
        raise RuntimeError("目录页未解析到任何章节链接；站点结构可能已改版，改用 --selector 自定义正则")

    manifest = []
    for i, it in enumerate(items, 1):
        page = decode(http_get(it["url"], referer=url), "gbk")
        paras = extract_kanunu(page)
        safe = re.sub(r'[\\/:*?"<>|]', "_", it["title"])[:60]
        fp = os.path.join(cache, f"{i:03d}_{it['id']}_{safe}.txt")
        with open(fp, "w", encoding="utf-8", newline="\n") as f:
            f.write("\n".join(paras))
        manifest.append({"order": i, "id": it["id"], "title": it["title"],
                         "cleanTitle": normalize_title(it["title"]),
                         "file": fp, "paras": len(paras),
                         "first": (paras[0][:40] if paras else "")})
        print(f"[{i:03d}] {it['title'][:24]:<26} paras={len(paras):<4} "
              f"first={manifest[-1]['first']}")
        if i < len(items):
            time.sleep(sleep_s)

    with open(os.path.join(cache, "_manifest.json"), "w", encoding="utf-8") as f:
        json.dump({"source": "kanunu", "indexUrl": url, "bookTitle": book_title,
                   "chapters": manifest}, f, ensure_ascii=False, indent=2)
    print(f"\nOK  {len(manifest)} 章 -> {cache}")
    return manifest


def fetch_ixdzs(url: str, cache: str) -> list[dict]:
    """爱下电子书：直接下 zip，解出内嵌 txt 后按空行/章节名切分落 cache。"""
    os.makedirs(cache, exist_ok=True)
    raw = http_get(url)
    if not raw.startswith(b"PK"):
        raise RuntimeError("返回内容不是 zip；HTTPS 常因证书链失败，换 http 镜像再试")
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        txt_name = next((n for n in z.namelist() if n.lower().endswith(".txt")), "")
        if not txt_name:
            raise RuntimeError("zip 内没有 .txt")
        body = decode(z.read(txt_name))

    # 按“章节标题行”切分；ixdzs 的标题常被粘在上一段末尾，这里先强行断开
    lines = body.replace("\r\n", "\n").split("\n")
    chunks: list[tuple[str, list[str]]] = []
    cur_title, cur = "全文", []
    for line in lines:
        s = strip_tags(line).strip()
        if not s:
            continue
        # 站点插入的提示语常被粘在章节名前面，整行丢弃
        if any(re.search(p, s, re.I) for p in AD_PATTERNS):
            continue
        # 先按「正文…【第三章】」切开，再逐段判断是正文还是新章节
        for kind, piece in split_inline_title(s):
            if not piece:
                continue
            if kind == "title":
                if cur:
                    chunks.append((cur_title, cur))
                cur_title, cur = normalize_title(piece), []
                continue
            if CHAPTER_HEAD_RE.match(piece) and len(piece) <= 40:
                if cur:
                    chunks.append((cur_title, cur))
                cur_title, cur = normalize_title(piece), []
                continue
            cur.append(piece)
    if cur:
        chunks.append((cur_title, cur))

    # 丢掉开头的「全文」占位块（通常是卷首语/版权页，段落极少）
    if len(chunks) > 1 and chunks[0][0] == "全文" and len(chunks[0][1]) < 15:
        chunks = chunks[1:]
    # 收尾的「全文」块多半是完结标记/版权尾巴，一并丢掉
    if len(chunks) > 1 and chunks[-1][0] == "全文" and len(chunks[-1][1]) < 15:
        chunks = chunks[:-1]

    manifest = []
    for i, (title, paras) in enumerate(chunks, 1):
        safe = re.sub(r'[\\/:*?"<>|]', "_", title)[:60]
        fp = os.path.join(cache, f"{i:03d}_{safe}.txt")
        with open(fp, "w", encoding="utf-8", newline="\n") as f:
            f.write("\n".join(paras))
        manifest.append({"order": i, "title": title, "file": fp, "paras": len(paras),
                         "first": paras[0][:40] if paras else ""})
        print(f"[{i:03d}] {title[:24]:<26} paras={len(paras)}")

    with open(os.path.join(cache, "_manifest.json"), "w", encoding="utf-8") as f:
        json.dump({"source": "ixdzs", "url": url, "chapters": manifest},
                  f, ensure_ascii=False, indent=2)
    print(f"\nOK  {len(manifest)} 段 -> {cache}")
    print("⚠️  ixdzs 源普遍存在逐章尾部截断，merge 后务必跑 verify 确认")
    return manifest


# ────────────────────────────── 合并 ──────────────────────────────

def cmd_merge(cache: str, out: str, title: str, author: str,
              intro: str, intro_heading: str, sep_len: int) -> None:
    with open(os.path.join(cache, "_manifest.json"), encoding="utf-8") as f:
        manifest = json.load(f)
    chapters = sorted(manifest["chapters"], key=lambda c: c["order"])

    doc: list[str] = [title]
    if author:
        doc.append(f"作者：{author}")
    doc.append("")
    if intro:
        doc += [intro_heading, intro, ""]
    doc += ["=" * sep_len, ""]

    for ch in chapters:
        with open(ch["file"], encoding="utf-8") as f:
            body = f.read().strip()
        doc += [ch.get("cleanTitle") or normalize_title(ch["title"]), ""]
        for para in body.split("\n"):
            if para.strip():
                doc.append("　　" + para.strip())   # 全角缩进两格
        doc.append("")

    text = "\r\n".join(doc)
    os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
    with open(out, "wb") as f:
        f.write(b"\xef\xbb\xbf")                 # UTF-8 BOM
        f.write(text.encode("utf-8"))
    print(f"OK  {chapters.__len__()} 节  {len(text)} 字  {os.path.getsize(out)} 字节")
    print(f"->  {out}")


# ────────────────────────────── 质检 ──────────────────────────────

def cmd_verify(path: str) -> int:
    raw = open(path, "rb").read()
    bom = raw[:3] == b"\xef\xbb\xbf"
    text = raw.decode("utf-8-sig")
    lines = text.replace("\r\n", "\n").split("\n")

    html_res = len(re.findall(r"&nbsp;|&amp;|<br\s*/?>|<p>|</td>|<div", text, re.I))
    ad_res = sum(len(re.findall(p, text, re.I)) for p in AD_PATTERNS)
    mojibake = text.count("\ufffd")
    chaps = [l.strip() for l in lines if CHAPTER_HEAD_RE.match(l.strip()) and len(l.strip()) <= 30]

    # 截断检测：每节最后一段若不落在句末标点，多半被截
    suspects: list[tuple[str, str]] = []
    cur_head = ""
    buf: list[str] = []
    def _flush() -> None:
        # 分隔线 / 纯符号行不是正文，先剔掉再判断末段是否落句号
        body_lines = [b for b in buf if not re.fullmatch(r"[=\-—_*·~#\s]{3,}", b.strip())]
        if cur_head and body_lines:
            tail = body_lines[-1].strip()
            if tail and tail[-1] not in SENT_END:
                suspects.append((cur_head, tail[-30:]))
    for line in lines:
        s = line.strip()
        if CHAPTER_HEAD_RE.match(s) and len(s) <= 40:
            _flush()
            cur_head, buf = s, []
            continue
        if s:
            buf.append(s)
    _flush()

    print(f"文件      : {path}")
    print(f"大小      : {os.path.getsize(path)} 字节")
    print(f"字数      : {len(text)}")
    print(f"BOM       : {'有（UTF-8 BOM）' if bom else '无'}")
    print(f"小节数    : {len(chaps)}  -> {', '.join(chaps[:5])}{' ...' if len(chaps) > 5 else ''}")
    print(f"HTML 残留 : {html_res}")
    print(f"广告残留  : {ad_res}")
    print(f"乱码字符  : {mojibake}")
    if suspects:
        print(f"疑似截断  : {len(suspects)} 处")
        for head, tail in suspects[:10]:
            print(f"    · {head}  尾部…{tail}")
    else:
        print("疑似截断  : 0 处（各节均落在句末标点）")
    ok = html_res == 0 and ad_res == 0 and mojibake == 0 and not suspects
    print("\n结论      : " + ("PASS ✅" if ok else "FAIL ❌  按上面提示修 / 换源"))
    return 0 if ok else 1


# ────────────────────────────── CLI ──────────────────────────────

def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description="电子书抓取 / 合并 / 质检")
    sub = ap.add_subparsers(dest="cmd", required=True)

    f = sub.add_parser("fetch", help="抓站点，按章节落缓存")
    f.add_argument("--source", required=True, choices=["kanunu", "ixdzs"])
    f.add_argument("--url", required=True)
    f.add_argument("--cache", required=True)
    f.add_argument("--sleep", type=float, default=1.2, help="章节间隔秒数，默认 1.2")

    m = sub.add_parser("merge", help="把缓存合并成成品 TXT")
    m.add_argument("--cache", required=True)
    m.add_argument("--out", required=True)
    m.add_argument("--title", required=True)
    m.add_argument("--author", default="")
    m.add_argument("--intro", default="", help="简介 / 序 正文")
    m.add_argument("--intro-heading", default="【序】")
    m.add_argument("--sep-len", type=int, default=30)

    v = sub.add_parser("verify", help="成品质检")
    v.add_argument("--file", required=True)

    a = ap.parse_args(argv)
    if a.cmd == "fetch":
        if a.source == "kanunu":
            fetch_kanunu(a.url, a.cache, sleep_s=a.sleep)
        else:
            fetch_ixdzs(a.url, a.cache)
        return 0
    if a.cmd == "merge":
        cmd_merge(a.cache, a.out, a.title, a.author, a.intro,
                  a.intro_heading, a.sep_len)
        return 0
    if a.cmd == "verify":
        return cmd_verify(a.file)
    return 2


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main(sys.argv[1:]))
