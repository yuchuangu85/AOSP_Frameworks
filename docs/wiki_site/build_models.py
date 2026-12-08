#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 docs/Model 下的模型页**完整转换成 wiki 版式**（不是 iframe 套壳）。

做法：
  1. 从原页面抽出正文（<main>/<article>/正文区），去掉原页面自己的 header、顶栏、
     主题按钮与全局样式外壳——只保留「内容本身」：章节、正文、表格、代码块、SVG 图；
  2. 把正文重新排进 wiki 的骨架（model_shell.render_page）：页头 + 左侧目录 + 面板正文；
  3. 章节标题（h2/h3）自动生成左侧目录并做滚动高亮；
  4. 图表：原页面里「静态」的 SVG 直接保留（属于内容）；纯脚本驱动的交互可视化
     （时间轴、播放器）保留其挂载节点与脚本，脚本随页面一起搬过来运行；
  5. 指向仓库源码的相对链接按新位置重算。

产物：
  models/<slug>.html           wiki 版式正文页
  models/index.html            模型索引（wiki 版式）
  models/_assets/<slug>/       仅当页面依赖外部 src/*.js 时复制（目前没有）
"""

import glob
import html
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import model_shell  # noqa: E402

SRC_DIR = os.path.normpath(os.path.join(HERE, '..', 'Model'))
OUT = os.path.join(HERE, 'models')
ASSETS = os.path.join(OUT, '_assets')

LOOSE_PAGES = ['AOSP_Frame_Rendering_Flow.html']

GROUPS = [
    ('一帧的旅程', ['vsync-pipeline', 'view-frame-to-display', 'refresh-to-renderthread',
                 'renderthread-pipeline', 'surfaceflinger-pipeline',
                 'app-vsync-input', 'app-vsync-commit', 'app-vsync-animation',
                 'app-vsync-insets-animation', 'app-vsync-traversal',
                 'app-renderthread-gpu-blast', 'surfaceflinger-selection-composition']),
    ('ANR 与 Widget', ['input-dispatch-timeout-anr', 'no-focused-window-anr',
                       'remoteviews-widget-launcher']),
    ('总览', ['AOSP_Frame_Rendering_Flow']),
]

# 原页面在 docs/Model/<slug>/index.html（三级到仓库根），新页面在 models/<slug>.html（三级到仓库根）
# → 源码相对链接前缀保持 ../../../ 不变；只把 docs/Model 内的自引用改写。
REPO_UP = '../../../'
REPO_UP_NEW = '../../../'

NOISE_TAGS = ('script', 'style', 'noscript')


# --------------------------------------------------------------------------- 工具

def scrub_orig_css(css):
    """原页面的样式表只保留组件布局；颜色/背景交给 wiki 变量，避免两套主题打架。"""
    # 去掉 :root / html / body 的变量与基础色
    css = re.sub(r'(?:^|\})\s*(?:html|body|:root|\*)\s*\{[^}]*\}', '}', css)
    # 去掉硬编码的深色/浅色背景与前景色声明
    props = ('background', 'background-color', 'color', 'background-image', 'box-shadow',
             'border-color', 'font-family', 'font', 'font-size')
    pat = r'\b(' + '|'.join(props) + r')\s*:\s*[^;}]*(?:;|(?=}))'
    css = re.sub(pat, '', css)
    return '/* 原页面样式（颜色/字体已交给 wiki 变量） */\n' + css


def read(path):
    return open(path, encoding='utf-8', errors='ignore').read()


def strip_comments(s):
    return re.sub(r'<!--.*?-->', '', s, flags=re.S)


def extract_title(s):
    m = re.search(r'<title>(.*?)</title>', s, re.S)
    return re.sub(r'\s+', ' ', m.group(1)).strip() if m else ''


def extract_lede(body):
    for pat in (r'<p[^>]*class="[^"]*lede[^"]*"[^>]*>(.*?)</p>',
                r'<p[^>]*class="[^"]*(?:sub|intro|tldr|summary)[^"]*"[^>]*>(.*?)</p>'):
        m = re.search(pat, body, re.S)
        if m:
            return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', m.group(1))).strip()
    return ''


def strip_tags(s):
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', s)).strip()


def body_of(s):
    i = s.find('<body')
    return s[s.find('>', i) + 1:] if i >= 0 else s


def section_of_body(body):
    """正文区：优先 <main>，其次第一个 <article>，否则整段。"""
    m = re.search(r'<main[^>]*>(.*)</main>', body, re.S)
    if m:
        return m.group(1)
    m = re.search(r'<article[^>]*>(.*)</article>', body, re.S)
    if m:
        return m.group(1)
    return body


# 各页面类型里「属于页面外壳、不属于正文」的容器
SHELL_BLOCKS = [
    # 顶栏/导航/主题开关/滚动进度/返回顶部
    r'<header[^>]*class="[^"]*(?:topbar|top|hero-top)[^"]*"[^>]*>.*?</header>',
    r'<nav[^>]*class="[^"]*(?:nav|stage-rail|topbar)[^"]*"[^>]*>.*?</nav>',
    r'<div[^>]*class="[^"]*(?:scroll-progress|scroll-cue|topline)[^"]*"[^>]*>.*?</div>',
    r'<button[^>]*class="[^"]*(?:theme|icon-button)[^"]*"[^>]*>.*?</button>',
]


def drop_shell(body):
    out = body
    for pat in SHELL_BLOCKS:
        out = re.sub(pat, '', out, flags=re.S | re.I)
    return out


def collect_scripts(body):
    scripts = re.findall(r'<script\b([^>]*)>(.*?)</script>', body, re.S | re.I)
    return scripts


def collect_styles(body):
    return re.findall(r'<style\b[^>]*>(.*?)</style>', body, re.S | re.I)


def strip_noise(body):
    for t in NOISE_TAGS:
        body = re.sub(r'<%s\b[^>]*>.*?</%s>' % (t, t), '', body, flags=re.S | re.I)
    return body


# --------------------------------------------------------------------------- 目录

def add_heading_ids(body):
    """给 h2/h3 补 id，生成目录条目。"""
    items = []
    used = set()

    def repl(m):
        level, attrs, text = m.group(1), m.group(2), m.group(3)
        hid = re.search(r'id="([^"]+)"', attrs)
        plain = strip_tags(text)
        if not plain:
            return m.group(0)
        if hid:
            ident = hid.group(1)
        else:
            ident = re.sub(r'[^\w\u4e00-\u9fff]+', '-', plain).strip('-').lower()[:60] or 'sec'
            base, n = ident, 2
            while ident in used:
                ident = '%s-%d' % (base, n)
                n += 1
        used.add(ident)
        items.append((level, ident, plain))
        if hid:
            return m.group(0)
        return '<h%s id="%s"%s>%s</h%s>' % (level, ident, attrs, text, level)

    body = re.sub(r'<h([23])([^>]*)>(.*?)</h\1>', repl, body, flags=re.S)
    toc = []
    for level, ident, text in items:
        cls = 'lv3' if level == '3' else 'lv2'
        toc.append('<a class="%s" href="#%s">%s</a>' % (cls, ident, html.escape(text)))
    return body, '\n'.join(toc), len(items)


# --------------------------------------------------------------------------- 清洗

def fix_links(body):
    # 仓库源码相对链接：原位置与新位置到仓库根都是三级，前缀不变
    body = body.replace('href="%s' % REPO_UP, 'href="%s' % REPO_UP_NEW)
    # 跨模型页/站点内链接
    body = re.sub(r'href="\.\./([a-zA-Z0-9_\-]+)/index\.html"', r'href="\1.html"', body)
    body = body.replace('href="../dist/index.html"', 'href="../dist/index.html"')
    body = body.replace('href="./index.html"', 'href="index.html"')
    # 站内锚点保留；指向空的占位链接去掉
    body = body.replace('href="#"', 'href="#model-doc"')
    return body


def wrap_tables(body):
    body = re.sub(r'<table\b', '<div class="table-wrap"><table', body, flags=re.I)
    body = body.replace('</table>', '</table></div>')
    # 避免重复包裹
    body = body.replace('<div class="table-wrap"><div class="table-wrap">', '<div class="table-wrap">')
    return body


def normalize_svg(body):
    """把 svg 的固定 width 换成 100%，避免宽于面板。"""
    def repl(m):
        tag = m.group(0)
        tag = re.sub(r'\s(width|height)="\d+"', '', tag)
        return tag
    return re.sub(r'<svg\b[^>]*>', repl, body, flags=re.I)


# --------------------------------------------------------------------------- 转换

def convert_status_doc(slug):
    """「状态文档」型：app-vsync-* / *-selection-composition / app-renderthread-gpu-blast。

    结构：header.top(标题/导语/元信息) + main.wrap 里的若干 section.section。
    """
    path = os.path.join(SRC_DIR, slug, 'index.html')
    raw = read(path)
    body = body_of(raw)
    orig_styles = '\n'.join(collect_styles(body))
    scripts = collect_scripts(body)

    m = re.search(r'<main[^>]*>(.*)</main>', body, re.S)
    main = m.group(1) if m else body
    hdr = re.search(r'<header[^>]*>(.*?)</header>', body, re.S)
    hdr_html = hdr.group(1) if hdr else ''
    title = strip_tags(re.search(r'<h1[^>]*>(.*?)</h1>', hdr_html, re.S).group(1)) if re.search(
        r'<h1[^>]*>(.*?)</h1>', hdr_html, re.S) else extract_title(raw)
    lede = extract_lede(hdr_html) or extract_lede(body)
    meta_spans = re.findall(r'<div class="meta"[^>]*>(.*?)</div>', hdr_html, re.S)
    meta_html = meta_spans[0] if meta_spans else ''

    main = strip_noise(main)
    main = drop_hero(main)
    main = add_section_numbers(main)
    main, toc, nh = add_heading_ids(main)
    main = wrap_tables(normalize_svg(fix_links(main)))
    body_html = main + '\n' + ''.join('<script%s>%s</script>' % (a, c) for a, c in scripts if 'theme' not in c.lower())
    return dict(title=title, lede=lede, meta=meta_html, body=body_html, toc=toc,
                styles=orig_styles, kind='状态文档')


def drop_hero(main):
    """正文里若自带首屏 hero（大标题 + 导语），在 wiki 页头已有时去掉，避免重复。"""
    out = re.sub(r'<section[^>]*class="[^"]*hero[^"]*"[^>]*>.*?</section>', '', main, count=1, flags=re.S)
    if out == main:
        # 没有 section.hero 时，去掉正文中的第一个 h1 及其紧随的 .lede
        out = re.sub(r'<h1[^>]*>.*?</h1>', '', main, count=1, flags=re.S)
        out = re.sub(r'<p[^>]*class="[^"]*lede[^"]*"[^>]*>.*?</p>', '', out, count=1, flags=re.S)
    return out


def add_section_numbers(main):
    """把 .eyebrow 里的编号（01 / FRAME ORDER）提成 wiki 的小节标记，保留原文。"""
    def repl(m):
        inner = m.group(1)
        return '<div class="eyebrow">%s</div>' % inner
    return re.sub(r'<div class="eyebrow"[^>]*>(.*?)</div>', repl, main, flags=re.S)


def convert_longform(slug):
    """长文型：pipeline / anr / widget。正文在 <main> 里，由 section 组成。"""
    path = os.path.join(SRC_DIR, slug, 'index.html')
    raw = read(path)
    body = body_of(raw)
    orig_styles = '\n'.join(collect_styles(body))
    scripts = collect_scripts(body)
    body = drop_shell(body)
    main = section_of_body(body)
    main = strip_noise(main)
    main = drop_hero(main)
    title = extract_title(raw).split('｜')[0].split('·')[0].strip() or slug
    lede = extract_lede(body)
    main, toc, nh = add_heading_ids(main)
    main = wrap_tables(normalize_svg(fix_links(main)))
    keep_js = [ (a, c) for a, c in scripts if 'theme' not in c.lower() and 'IntersectionObserver' not in c[:400] ]
    body_html = main + '\n' + ''.join('<script%s>%s</script>' % (a, c) for a, c in keep_js)
    return dict(title=title, lede=lede, meta='', body=body_html, toc=toc,
                styles=orig_styles, kind='长文')


def convert_loose():
    """单文件页 AOSP_Frame_Rendering_Flow.html：正文是若干 <section>。"""
    slug = 'AOSP_Frame_Rendering_Flow'
    path = os.path.join(SRC_DIR, slug + '.html')
    raw = read(path)
    body = body_of(raw)
    orig_styles = '\n'.join(collect_styles(body))
    scripts = collect_scripts(body)
    hdr = re.search(r'<header[^>]*>(.*?)</header>', body, re.S)
    hdr_html = hdr.group(1) if hdr else ''
    title = strip_tags(re.search(r'<h1[^>]*>(.*?)</h1>', hdr_html, re.S).group(1)) if re.search(
        r'<h1[^>]*>(.*?)</h1>', hdr_html, re.S) else extract_title(raw)
    lede = extract_lede(hdr_html) or extract_lede(body)
    main = re.sub(r'<header[^>]*>.*?</header>', '', body, count=1, flags=re.S)
    main = strip_noise(main)
    main = drop_hero(main)
    main, toc, nh = add_heading_ids(main)
    main = wrap_tables(normalize_svg(fix_links(main)))
    body_html = main + '\n' + ''.join('<script%s>%s</script>' % (a, c) for a, c in scripts
                                      if 'theme' not in c.lower())
    return dict(title=title, lede=lede, meta='', body=body_html, toc=toc,
                styles=orig_styles, kind='总览')


KIND_BY_SLUG = {
    'AOSP_Frame_Rendering_Flow': 'loose',
}
STATUS_KINDS = {'app-vsync-input', 'app-vsync-commit', 'app-vsync-animation',
                'app-vsync-insets-animation', 'app-vsync-traversal',
                'app-renderthread-gpu-blast', 'surfaceflinger-selection-composition'}


def discover():
    items = []
    for d in sorted(glob.glob(os.path.join(SRC_DIR, '*', 'index.html'))):
        items.append(os.path.basename(os.path.dirname(d)))
    for f in LOOSE_PAGES:
        if os.path.exists(os.path.join(SRC_DIR, f)):
            items.append(f[:-5])
    return items


def convert(slug):
    if slug in KIND_BY_SLUG:
        return convert_loose()
    if slug in STATUS_KINDS:
        return convert_status_doc(slug)
    return convert_longform(slug)


def main():
    check_only = '--check' in sys.argv
    slugs = discover()
    if not slugs:
        print('docs/Model 下没有找到模型页')
        return 1
    order = []
    for _g, ss in GROUPS:
        order.extend(ss)
    order.extend([s for s in slugs if s not in order])
    items = [(s, extract_title(read(os.path.join(SRC_DIR, s, 'index.html')))
              if os.path.isdir(os.path.join(SRC_DIR, s)) else extract_title(read(os.path.join(SRC_DIR, s + '.html'))))
             for s in order if s in slugs]

    problems = []
    if check_only:
        for slug, _t in items:
            if not os.path.isfile(os.path.join(OUT, slug + '.html')):
                problems.append('缺少产物：models/%s.html' % slug)
        if not os.path.isfile(os.path.join(OUT, 'index.html')):
            problems.append('缺少 models/index.html')
    else:
        os.makedirs(OUT, exist_ok=True)
        if os.path.isdir(ASSETS):
            shutil.rmtree(ASSETS)
        os.makedirs(ASSETS, exist_ok=True)
        rendered = {}
        for slug, _t in items:
            try:
                page = convert(slug)
            except Exception as e:  # noqa: BLE001
                problems.append('%s 转换失败：%s' % (slug, e))
                continue
            rendered[slug] = page
            chips = [(page['kind'], '类型'), (len(page['toc'].split('</a>')) - 1 or 0, '小节'),
                     ('%dK' % (len(page['body']) // 1024), '正文')]
            rail = model_shell.rail_nav(items, slug)
            html_out = model_shell.render_page(
                title=page['title'],
                kicker='AOSP · android17-release · 模型文档',
                subtitle=html.escape(page['lede']) if page['lede'] else 'docs/Model/%s' % slug,
                chips=model_shell.stat_chips(chips),
                body_html=page['body'],
                toc_html=page['toc'],
                rail_html=rail,
                source_note='<div class="refs"><span class="ref"><b>来源</b> docs/Model/%s</span></div>'
                            % html.escape(slug),
            )
            # 原页面自带的样式表：只补充正文组件的视觉，放在 wiki 样式之后
            if page['styles'].strip():
                orig = scrub_orig_css(page['styles'])
                html_out = html_out.replace('</head>', '<style>__MODEL_ORIG_CSS__</style>\n</head>',
                                            1).replace('__MODEL_ORIG_CSS__', orig)
            open(os.path.join(OUT, slug + '.html'), 'w', encoding='utf-8').write(html_out)
        open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8').write(build_index(items, rendered))

    total = sum(os.path.getsize(os.path.join(r, f)) for r, _d, fs in os.walk(OUT) for f in fs)
    print('models: %d 个 → docs/wiki_site/models/（%.1f MB）' % (len(items), total / 1024 / 1024))
    for p in problems:
        print(' -', p)
    return 0 if not problems else 1


def build_index(items, rendered):
    cards = []
    n = 0
    by = dict(items)
    seen = set()
    for group, slugs in GROUPS:
        group_cards = []
        for slug in slugs:
            if slug not in by or slug in seen or slug not in rendered:
                continue
            seen.add(slug)
            n += 1
            p = rendered[slug]
            group_cards.append(
                '<a class="model-card" href="%s.html"><div class="hd"><span class="no">%02d</span><h2>%s</h2></div>'
                '<p>%s</p><div class="meta"><span class="pill">%s</span><span class="pill">%d 小节</span></div></a>'
                % (html.escape(slug), n, html.escape(p['title']),
                   html.escape((p['lede'] or '')[:110]), html.escape(p['kind']),
                   len(re.findall(r'<a ', p['toc']))))
        if group_cards:
            cards.append('<section><h3 class="grp">%s</h3><div class="model-cards">%s</div></section>'
                         % (html.escape(group), ''.join(group_cards)))
    tpl = """<!DOCTYPE html>
<html lang="zh-CN" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark light">
<title>模型文档 · AOSP Frameworks Wiki</title>
__BOOT__
<style>__CSS__</style>
</head>
<body>
<div class="bg-grid" aria-hidden="true"></div>
<header class="hdr">
  <div class="hdr-main">
    <h1>模型文档</h1>
    <div class="hdr-meta">
      <div class="kicker">docs/Model → wiki</div>
      <p class="sub">交互模型、阶段剖析与源码对照，已完整改排为 wiki 版式</p>
    </div>
  </div>
  <div class="hdr-right">
    __THEME_BTN__
    <div class="hdr-stats">__CHIPS__</div>
  </div>
</header>
<main class="app">
  <aside class="rail"><div class="phase">返回 <a href="../dist/index.html">站点索引</a></div>
    <nav class="model-nav" style="display:flex;flex-direction:column;gap:2px">__NAV__</nav></aside>
  <section class="stage">
    <div class="view is-on" style="overflow:auto">
      <div class="groups" style="display:flex;flex-direction:column;gap:18px">__CARDS__</div>
    </div>
  </section>
</main>
<footer class="ftr"><span>docs/Model</span><span class="dot">·</span>
  <span>由 docs/wiki_site/build_models.py 转换</span></footer>
__THEME_JS__
</body>
</html>
"""
    nav = ''.join('<a href="%s.html" style="display:block;padding:5px 10px 5px 12px;font-size:12px;'
                  'line-height:1.5;color:var(--tx-2);text-decoration:none">%s</a>'
                  % (html.escape(s), html.escape(t)) for s, t in items)
    chips = model_shell.stat_chips([(len(items), '模型页')])
    return (tpl.replace('__BOOT__', model_shell.BOOT_THEME)
               .replace('__CSS__', model_shell.wiki_css())
               .replace('__THEME_BTN__', model_shell.THEME_BTN)
               .replace('__THEME_JS__', model_shell.THEME_JS)
               .replace('__CARDS__', '\n'.join(cards))
               .replace('__NAV__', nav).replace('__CHIPS__', chips))


if __name__ == '__main__':
    sys.exit(main())
