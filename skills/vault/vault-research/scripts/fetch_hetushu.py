#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
fetch_hetushu.py —— 和图书（hetushu / hetubook）专用抓取器

配套技能：ebook-acquisition（素材区通用技能）
定位：ebook_fetch.py 之外的第二条通路。它输出的 cache 目录结构与
      ebook_fetch.py 的 fetch 完全一致（_manifest.json + 每章一个 .txt），
      所以抓完可以直接用 ebook_fetch.py merge / verify 收尾，不必另写一套。

为什么单独写一个脚本
--------------------
和图书的正文章节**在 HTML 里本来就是乱序的**。它靠 section.js 在浏览器端
重排：先 AJAX 请求 r<章节ID>.json（204 No Content），从响应头 token 里取出
一个 base64 串，解码后按 /[A-Z]+%/ 切出数字序列，再据此把段落插回原位。
用普通的「抓 HTML 取 div」办法拿到的是一堆断句错乱的文本，看着像正文、
读起来完全不通——所以必须有这个脚本做还原。

用法
----
  python fetch_hetushu.py --url http://www.hetushu.com/book/8329/index.html --cache CACHE_DIR
  python fetch_hetushu.py --url http://www.hetushu.com/book/8329/5952982.html --cache CACHE_DIR
  python fetch_hetushu.py --url ... --cache ... --workers 6 --sleep 0.2

  --url 给目录页或任意一章正文页都行，脚本会自己解析出书号。

然后照常用 ebook_fetch.py 合并：
  python ebook_fetch.py merge --cache CACHE_DIR --out 成品.txt --title "书名" --author "作者"
  python ebook_fetch.py verify --file 成品.txt

只用标准库。
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import random
import re
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
)
UA_MOBILE = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 "
    "(KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1"
)

HOSTS = ("http://www.hetushu.com", "http://m.hetushu.com")


# ────────────────────────────── 水印清洗 ──────────────────────────────
# 和图书的水印有三种埋法，都会把字**塞进词中间**，必须按索引精确删除，
# 不能简单 replace：
#   ① 标签包着：<dfn>和*图*书</dfn> <s>和-图-书</s> <var>和图书</var> …
#   ② 裸文本：脚步踉和图书跄无力的走出了屋子      -> 踉跄
#   ③ 全角伪装：ｈｔtｐs://m•hetushu.cｏm•cｏｍ
#
# 做法：把整行按「全角→半角、间隔点→.」折叠出一份等长副本，在副本上匹配，
# 拿到下标后回原行删字符。折叠表保证长度一一对应，所以下标可以直接复用。

FOLD: dict[str, str] = {chr(c): chr(c - 0xFEE0) for c in range(0xFF01, 0xFF5F)}
FOLD["\u3000"] = " "
for _c in "\u2022\u00b7\u30fb\u2219\u22c5\u2027\u00b0\u25cf\u3001\u2028\u2029":
    FOLD[_c] = "."


def fold(s: str) -> str:
    """全角折叠，长度与原文严格相等。"""
    return "".join(FOLD.get(ch, ch) for ch in s)


WM_DOMAIN = re.compile(
    r"(?:https?:?//)?(?:www\.)?(?:m\.)?hetu(?:shu|book)\.(?:com|co|cn|net)"
    r"(?:\.(?:com|co|cn|net))?",
    re.I,
)
WM_BOOK = re.compile(r"和\s*[\.\*\-_·．]\s*图\s*[\.\*\-_·．]\s*书|和图书|和圖書")
# 敏感词规避：刺|激 -> 刺激（只在两个汉字之间才删，避免误伤 Markdown 表格）
STUB_BAR = re.compile(r"(?<=[\u4e00-\u9fff])\|(?=[\u4e00-\u9fff])")


def scrub_line(line: str) -> str:
    fl = fold(line)
    drop = [False] * len(line)
    hit = False
    for pat in (WM_DOMAIN, WM_BOOK, STUB_BAR):
        for m in pat.finditer(fl):
            hit = True
            for i in range(m.start(), m.end()):
                drop[i] = True
    if not hit:
        return line
    out = "".join(ch for ch, d in zip(line, drop) if not d)
    # 折叠后再扫一遍，覆盖「和图书」被拆到两处水印里的情况
    fl2 = fold(out)
    if WM_DOMAIN.search(fl2):
        out = WM_DOMAIN.sub("", out)
    if WM_BOOK.search(fl2):
        out = WM_BOOK.sub("", out)
    return re.sub(r"[ \t]{2,}", " ", out)


def scrub(text: str) -> str:
    return "\n".join(scrub_line(ln) for ln in text.split("\n"))


# ────────────────────────────── HTTP ──────────────────────────────

def http_get(url: str, *, referer: str = "", timeout: int = 25,
             retries: int = 4, ajax: bool = False) -> tuple[int, dict, bytes]:
    """返回 (status, headers, body)。ajax=True 时补上 XHR 头（拿 token 必须）。"""
    hdr = {
        "User-Agent": UA,
        "Accept-Language": "zh-CN,zh;q=0.9",
    }
    if ajax:
        hdr.update({
            "X-Requested-With": "XMLHttpRequest",
            "Accept": "application/json, text/javascript, */*; q=0.01",
        })
    else:
        hdr["Accept"] = "text/html,application/xhtml+xml,*/*;q=0.8"
    if referer:
        hdr["Referer"] = referer

    last: Exception | None = None
    for attempt in range(1, retries + 1):
        req = urllib.request.Request(url, headers=hdr)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.status, dict(r.headers), r.read()
        except urllib.error.HTTPError as exc:
            # 204 也会被 urllib 当异常抛，需要单独接住
            if exc.code in (204, 200):
                return exc.code, dict(exc.headers or {}), b""
            last = exc
        except Exception as exc:  # noqa: BLE001
            last = exc
        if attempt < retries:
            time.sleep(1.2 * attempt)
    raise RuntimeError(f"GET 失败 {url} -> {last}")


def decode_html(raw: bytes) -> str:
    for enc in ("utf-8-sig", "utf-8", "gb18030"):
        try:
            t = raw.decode(enc)
        except UnicodeDecodeError:
            continue
        if t.count("\ufffd") <= max(3, len(t) // 500):
            return t
    return raw.decode("utf-8", errors="replace")


# ────────────────────────────── 目录 ──────────────────────────────

def detect_bid(url: str) -> str:
    m = re.search(r"/book/(\d+)/", url)
    if not m:
        raise SystemExit(f"URL 里找不到书号 /book/<数字>/：{url}")
    return m.group(1)


def fetch_catalog(bid: str, host: str = HOSTS[0]) -> list[tuple[str, str]]:
    """目录页 -> [(章节ID, 章节名)]，顺序即站点顺序。"""
    url = f"{host}/book/{bid}/index.html"
    _, _, raw = http_get(url)
    html = decode_html(raw)
    seen: set[str] = set()
    items: list[tuple[str, str]] = []
    for sid, title in re.findall(
        rf'<a href="/book/{bid}/(\d+)\.html"[^>]*>([^<]+)</a>', html
    ):
        if sid in seen:
            continue
        seen.add(sid)
        items.append((sid, title.strip()))
    if not items:
        raise SystemExit(f"目录页没解析到章节链接：{url}（站点可能改版）")
    return items


# ────────────────────────────── 正文页解析 ──────────────────────────────

class _ContentParser(HTMLParser):
    """只抓 id=content 的直接子节点：<h2> 章节名 + 一串 <div> 段落。"""

    def __init__(self) -> None:
        super().__init__()
        self.depth = 0
        self.inc = False
        self.cd = 0
        self.title = ""
        self.divs: list[str] = []
        self.cur: str | None = None
        self.buf: list[str] = []
        self.in_h2 = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.depth += 1
        if a.get("id") == "content" and not self.inc:
            self.inc = True
            self.cd = self.depth
            return
        if self.inc and self.depth == self.cd + 1:
            if tag == "div":
                self.cur = a.get("class", "")
                self.buf = []
            elif tag == "h2":
                self.in_h2 = True
                self.buf = []

    def handle_endtag(self, tag):
        if self.inc and self.depth == self.cd + 1:
            if tag == "div" and self.cur is not None:
                self.divs.append("".join(self.buf))
                self.cur = None
            elif tag == "h2" and self.in_h2:
                self.title = "".join(self.buf).strip()
                self.in_h2 = False
        if self.inc and self.depth == self.cd:
            self.inc = False
        self.depth -= 1

    def handle_data(self, d):
        if self.cur is not None or self.in_h2:
            self.buf.append(d)


def parse_chapter(html: str) -> tuple[str, list[str]]:
    p = _ContentParser()
    p.feed(html)
    divs = [d for d in p.divs if d.strip()]
    # 首个 div 是 <div class="mask mask2"> 遮罩，正文从它之后开始
    if divs and not divs[0].strip():
        divs = divs[1:]
    return p.title, divs


def strip_tags(s: str) -> str:
    s = re.sub(r"(?i)<br\s*/?>", "\n", s)
    s = re.sub(r"(?i)</p\s*>", "\n", s)
    s = re.sub(r"<[^>]+>", "", s)
    for k, v in (("&nbsp;", " "), ("&amp;", "&"), ("&lt;", "<"), ("&gt;", ">"),
                 ("&quot;", '"'), ("&#39;", "'"), ("&ldquo;", "“"),
                 ("&rdquo;", "”"), ("&hellip;", "…")):
        s = s.replace(k, v)
    return s


# ────────────────────────────── 顺序还原（核心） ──────────────────────────────

def fetch_order_token(bid: str, sid: str, host: str) -> str:
    """
    取段落顺序。接口是 r<章节ID>.json，回 204 No Content，
    真正的数据在响应头 token 里（base64）。
    ?v= 必须带随机数，否则命中缓存会 404；重试时换新随机数可绕开失效条目。
    """
    page = f"{host}/book/{bid}/{sid}.html"
    last: Exception | None = None
    for _ in range(3):
        url = f"{host}/book/{bid}/r{sid}.json?v={random.randint(1, 2 ** 31)}"
        try:
            _, hdrs, _ = http_get(url, referer=page, ajax=True)
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(1.5)
            continue
        token = ""
        for k, v in hdrs.items():
            if k.lower() == "token":
                token = v
                break
        if token:
            return token
        last = RuntimeError("响应头里没有 token")
        time.sleep(1.5)
    raise RuntimeError(f"取顺序失败 {sid} -> {last}")


def reorder(divs: list[str], token: str) -> tuple[list[str] | None, str]:
    """
    照抄 section.js 里 content.load() 的算法：

        a = base64.decode(token).split(/[A-Z]+%/)
        b = 0
        for i in range(len(a)):
            v = a[i]
            if v < 5:  childNode[v] = body[i]; b += 1
            else:      childNode[v - b] = body[i]

    b 是「已经被低位槽占掉的数量」，v>=5 时目标下标要减掉 b。
    """
    try:
        decoded = base64.b64decode(token).decode("utf-8", "replace")
    except Exception as exc:  # noqa: BLE001
        return None, f"token 解码失败: {exc}"
    seq = [x for x in re.split(r"[A-Z]+%", decoded) if x != ""]
    if len(seq) != len(divs):
        return None, f"顺序段数 {len(seq)} != 正文段数 {len(divs)}"
    out: list[str | None] = [None] * len(seq)
    b = 0
    for i, tok in enumerate(seq):
        try:
            v = int(tok)
        except ValueError:
            return None, f"顺序序列里有非数字: {tok!r}"
        if v < 5:
            if v >= len(out):
                return None, f"下标越界 v={v}"
            out[v] = divs[i]
            b += 1
        else:
            idx = v - b
            if not (0 <= idx < len(out)):
                return None, f"下标越界 v={v} -> {idx}"
            out[idx] = divs[i]
    holes = [i for i, x in enumerate(out) if x is None]
    if holes:
        return None, f"还原后有空位: {holes[:8]}"
    return [x for x in out if x is not None], ""


# ────────────────────────────── 单章 ──────────────────────────────

def do_chapter(args: tuple[str, str, str, str, str]) -> tuple[str, str, str]:
    """返回 (状态, 章节ID, 信息)。状态 ok/skip/fail。"""
    bid, sid, title, cache, host = args
    fp = os.path.join(cache, f"{sid}.txt")
    meta_fp = os.path.join(cache, f"{sid}.json")
    if (os.path.exists(fp) and os.path.getsize(fp) > 400
            and os.path.exists(meta_fp)):
        return "skip", sid, title

    page = f"{host}/book/{bid}/{sid}.html"
    err = ""
    for attempt in range(3):
        try:
            _, _, raw = http_get(page)
            html = decode_html(raw)
            ch_title, divs = parse_chapter(html)
            if not divs:
                raise RuntimeError("正文区为空")

            ordered: list[str] | None = None
            try:
                token = fetch_order_token(bid, sid, host)
                ordered, why = reorder(divs, token)
                if ordered is None:
                    # 段数对不上通常是 token 命中旧缓存，重取一次
                    raise RuntimeError(why)
            except Exception as exc:  # noqa: BLE001
                err = str(exc)
                # 拿不到顺序时的兜底：有些章节本站是 normal 模式，HTML 本身就是正序
                if divs and all(_looks_ordered(divs) for _ in (0,)):
                    ordered = divs
                    err = "无 token，按原序收录（normal 模式）"
                else:
                    raise

            paras: list[str] = []
            for d in ordered:
                for piece in strip_tags(d).split("\n"):
                    piece = scrub_line(piece.strip())
                    piece = re.sub(r"[ \t]+", " ", piece).strip()
                    if piece:
                        paras.append(piece)
            if len(paras) < 5:
                raise RuntimeError(f"正文段数过少({len(paras)})")

            with open(fp, "w", encoding="utf-8", newline="\n") as f:
                f.write("\n".join(paras))
            with open(meta_fp, "w", encoding="utf-8") as f:
                json.dump({"sid": sid, "title": ch_title or title,
                           "paras": len(paras), "note": err},
                          f, ensure_ascii=False)
            return "ok", sid, ch_title or title
        except Exception as exc:  # noqa: BLE001
            err = str(exc)
            if attempt == 2:
                return "fail", sid, f"{title[:20]} -> {err[:70]}"
            time.sleep(1.5 + attempt)
    return "fail", sid, f"{title[:20]} -> {err[:70]}"


def _looks_ordered(divs: list[str]) -> bool:
    """
    粗判 HTML 是否本来就是正序：取每段首字，正序文本里
    「。！？」之类的收尾标点不会异常密集地出现在段首。
    只作兜底，宁严勿松——判错会出一本读不通的书。
    """
    if len(divs) < 8:
        return False
    heads = [d.strip()[:1] for d in divs if d.strip()]
    bad = sum(1 for h in heads if h and h in "。，、！？；：")
    return bad / max(len(heads), 1) < 0.02


# ────────────────────────────── 主流程 ──────────────────────────────

def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description="和图书（hetushu）章节抓取")
    ap.add_argument("--url", required=True, help="目录页或任意正文页")
    ap.add_argument("--cache", required=True, help="缓存目录")
    ap.add_argument("--workers", type=int, default=5, help="并发数，建议 4~6")
    ap.add_argument("--sleep", type=float, default=0.2, help="单章额外延时")
    ap.add_argument("--limit", type=int, default=0, help="只抓前 N 章（调试用）")
    ap.add_argument("--host", default=HOSTS[0], help="镜像站，默认 www.hetushu.com")
    a = ap.parse_args(argv)

    bid = detect_bid(a.url)
    os.makedirs(a.cache, exist_ok=True)
    print(f"书号 {bid}   镜像 {a.host}")

    cat = fetch_catalog(bid, a.host)
    if a.limit:
        cat = cat[: a.limit]
    print(f"目录 {len(cat)} 章：{cat[0][1]} … {cat[-1][1]}")

    # 书名：从目录页 <title> 或 og 里取，取不到就让用户自己填
    book_title = ""
    try:
        _, _, raw = http_get(f"{a.host}/book/{bid}/index.html")
        m = re.search(r"<title>([^<]*)</title>", decode_html(raw))
        if m:
            book_title = re.sub(r"[_|].*$", "", strip_tags(m.group(1))).strip()
            # 站点标题常写成「风流宗师牛保国免费在线阅读」，剥掉营销尾巴
            book_title = re.sub(
                r"(免费)?(在线阅读|全文阅读|章节列表|无弹窗|最新章节|"
                r"txt下载|和图书|和圖書).*$", "", book_title).strip()
    except Exception:  # noqa: BLE001
        pass

    tasks = [(bid, sid, title, a.cache, a.host) for sid, title in cat]
    t0 = time.time()
    ok = skip = fail = 0
    fails: list[tuple[str, str]] = []
    meta: list[dict] = []

    with ThreadPoolExecutor(max_workers=max(1, a.workers)) as ex:
        for i, (st, sid, info) in enumerate(ex.map(do_chapter, tasks), 1):
            if st == "ok":
                ok += 1
            elif st == "skip":
                skip += 1
            else:
                fail += 1
                fails.append((sid, info))
                print(f"  FAIL {sid} {info}", flush=True)

            title = next((t for s, t in cat if s == sid), info)
            meta_fp = os.path.join(a.cache, f"{sid}.json")
            note = ""
            if os.path.exists(meta_fp):
                try:
                    d = json.load(open(meta_fp, encoding="utf-8"))
                    title, note = d.get("title") or title, d.get("note") or ""
                except Exception:  # noqa: BLE001
                    pass
            meta.append({"sid": sid, "title": title, "order": i, "note": note})

            if a.sleep and st == "ok":
                time.sleep(a.sleep)
            if i % 25 == 0 or i == len(tasks):
                el = time.time() - t0
                print(f"  {i}/{len(tasks)}  {el:.0f}s  {i / max(el / 60, .01):.0f} 章/分  "
                      f"失败 {fail}", flush=True)

    # 写一份与 ebook_fetch.py 兼容的 _manifest.json，merge 可直接吃
    manifest = {
        "source": "hetushu",
        "bookId": bid,
        "bookTitle": book_title,
        "chapters": [
            {"order": m["order"], "id": m["sid"], "title": m["title"],
             "cleanTitle": m["title"],
             "file": os.path.join(a.cache, f"{m['sid']}.txt"),
             "paras": None, "note": m["note"]}
            for m in meta
            if os.path.exists(os.path.join(a.cache, f"{m['sid']}.txt"))
        ],
    }
    with open(os.path.join(a.cache, "_manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    print(f"\n完成：成功 {ok}  跳过 {skip}  失败 {fail}  用时 {time.time() - t0:.0f}s")
    print(f"缓存 -> {a.cache}")
    if fails:
        print("失败章节：")
        for sid, msg in fails[:20]:
            print(f"  {sid}  {msg}")
        print("重跑同一条命令即可续抓（已有章节自动跳过）")
    noisy = [m for m in meta if m["note"] and "normal" in m["note"]]
    if noisy:
        print(f"⚠️  {len(noisy)} 章没有拿到顺序 token，按原序收录，merge 后务必人工抽读")
    return 0 if not fails else 1


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main(sys.argv[1:]))
