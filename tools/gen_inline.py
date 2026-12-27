# -*- coding: utf-8 -*-
"""把关键 CSS + 首屏职业卡/侧栏骨架内联进 index.html，实现界面秒开。
- CSS 完整内联（消除首屏渲染阻塞的外链请求，ima 快照也能带全样式）；
- #profGrid / #profNav 内联静态骨架（data.js 未就绪前即可见、可点）；
- 保留 css/style.css 与 data.js 外链：SW 缓存静态壳、app.js 加载后用真实数据重绘覆盖骨架。
可重复运行：每次重建 data.js 后执行同步骨架。"""
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data", "data.js")
CSS = os.path.join(ROOT, "css", "style.css")
HTML = os.path.join(ROOT, "index.html")


def esc(s):
    return (str(s if s is not None else "")
            .replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
            .replace('"', "&quot;").replace("'", "&#39;"))


def read_db():
    s = open(DATA, encoding="utf-8").read()
    return json.loads(re.search(r"window\.APP_DATA\s*=\s*(\{.*\})\s*;?\s*$", s, re.S).group(1))


def build_cards(db):
    out = []
    for p in db["professions"]:
        ph = p.get("status") != "ready"
        nsec = len(p.get("sections", []))
        foot = ('<span class="tag">敬请期待</span>' if ph
                else '<span class="tag">已上线</span><span>共 %d 章 · 进入 →</span>' % nsec)
        out.append(
            '<article class="pcard %s" data-p="%s" style="--c:%s">'
            '<div class="ic">%s</div><h3>%s</h3><div class="it">%s</div>'
            '<p>%s</p><div class="foot">%s</div></article>'
            % ("ph" if ph else "ready", esc(p["id"]), esc(p.get("color", "")),
               esc(p.get("icon", "")), esc(p.get("name", "")), esc(p.get("nameIt", "")),
               esc(p.get("desc", "")), foot)
        )
    return "".join(out)


def build_nav(db):
    out = []
    for p in db["professions"]:
        ph = p.get("status") != "ready"
        out.append(
            '<a class="pnav%s" href="#" data-p="%s"><span class="ic">%s</span>'
            '<span class="nm">%s</span><span class="st">%s</span></a>'
            % (" placeholder" if ph else "", esc(p["id"]), esc(p.get("icon", "")),
               esc(p.get("name", "")), "待补充" if ph else "已上线")
        )
    return "".join(out)


def main():
    db = read_db()
    css = open(CSS, encoding="utf-8").read().strip()
    cards = build_cards(db)
    nav = build_nav(db)

    html = open(HTML, encoding="utf-8").read()
    # 用唯一标记包裹可重生成区域
    html = re.sub(
        r'/\* INLINE_CSS_START \*/.*?/\* INLINE_CSS_END \*/',
        lambda m: '/* INLINE_CSS_START */\n' + css + '\n/* INLINE_CSS_END */',
        html, count=1, flags=re.S)
    html = re.sub(
        r'<!-- INLINE_NAV_START -->.*?<!-- INLINE_NAV_END -->',
        lambda m: '<!-- INLINE_NAV_START -->' + nav + '<!-- INLINE_NAV_END -->',
        html, count=1, flags=re.S)
    html = re.sub(
        r'<!-- INLINE_CARDS_START -->.*?<!-- INLINE_CARDS_END -->',
        lambda m: '<!-- INLINE_CARDS_START -->' + cards + '<!-- INLINE_CARDS_END -->',
        html, count=1, flags=re.S)
    open(HTML, "w", encoding="utf-8").write(html)
    print("[OK] 内联完成: css=%dB cards=%d nav=%d html=%dB"
          % (len(css), len(db["professions"]), len(db["professions"]), len(html.encode("utf-8"))))


if __name__ == "__main__":
    main()
