#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""wiki 外壳：给 docs/Model 的模型页套上与主题页一致的页面骨架。

一个模型页进来（原生 HTML 片段 + 目录 + 元信息），吐出一个完整 HTML：
  header（标题 / kicker / 副标题 / 统计胶囊 / 主题按钮）
  main.app（左侧 rail 放目录，右侧 stage 放面板化的正文）
  footer

样式直接复用 docs/wiki_site/src/app.css，再叠加 MODEL_CSS 里补的排版规则，
因此亮暗主题、页头压缩规则、满屏高度、窄屏断点都和主题页同一套。
"""

import html
import os

HERE = os.path.dirname(os.path.abspath(__file__))
WIKI_SRC = os.path.join(HERE, 'src')

THEME_KEY = 'st-theme'

BOOT_THEME = """<script>
(function(){try{
  var s=localStorage.getItem('st-theme');
  var sys=window.matchMedia&&window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';
  var f=null;try{f=new URLSearchParams(location.search).get('theme');}catch(e){}
  document.documentElement.dataset.theme=(f==='light'||f==='dark')?f:(s||sys);
}catch(e){document.documentElement.dataset.theme='dark';}})();
</script>"""

THEME_BTN = '''<button class="theme-toggle" id="theme-toggle" type="button" aria-pressed="false" title="切换亮/暗色（快捷键 t）">
      <svg class="ico-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>
      <svg class="ico-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/></svg>
      <span class="tt-label">亮色</span>
    </button>'''

MODEL_CSS = r"""
/* ================= 模型页正文（套 wiki 变量） ================= */
.model-toc { padding: 2px 0 24px; }
.model-toc a { display: block; padding: 5px 10px 5px 12px; border-left: 2px solid transparent;
  color: var(--tx-2); font-size: 12.5px; line-height: 1.55; text-decoration: none; overflow-wrap: anywhere; }
.model-toc a:hover { color: var(--tx); background: rgba(255,255,255,.04); }
[data-theme="light"] .model-toc a:hover { background: rgba(62,50,34,.05); }
.model-toc a.lv3 { padding-left: 24px; font-size: 12px; color: var(--tx-3); }
.model-toc a.active { border-left-color: var(--wms); color: var(--tx); background: rgba(255,180,84,.08); }

.model-doc { padding: 22px 30px 34px; overflow-x: clip; }
/* 原页面用绝对定位摆的时间轴/画板：在 wiki 里按容器宽度收住，不撑破面板 */
.model-doc .board, .model-doc .board-body, .model-doc .board-wrap, .model-doc .pins,
.model-doc .ruler, .model-doc .lanes, .model-doc .sv-lanes, .model-doc .fp-grid,
.model-doc .fp-stepwrap, .model-doc .fp-procwrap, .model-doc .playhead {
  max-width: 100%; min-width: 0;
}
.model-doc .d, .model-doc .snp-note { max-width: 100%; }
.model-doc [style*="min-width"] { min-width: 0 !important; }
.model-doc > :first-child { margin-top: 0; }
.model-doc h1 { margin: 0 0 6px; font-size: 24px; line-height: 1.3; letter-spacing: -.01em; color: var(--tx); }
.model-doc h2 { margin: 30px 0 10px; padding-top: 20px; border-top: 1px solid var(--line);
  font-size: 19px; font-weight: 600; letter-spacing: 0; color: var(--tx); text-transform: none; font-family: inherit; }
.model-doc h3 { margin: 22px 0 8px; font-size: 15.5px; font-weight: 600; color: var(--tx); letter-spacing: 0; text-transform: none; }
.model-doc h4 { margin: 16px 0 6px; font-size: 13.5px; color: var(--tx-2); }
.model-doc p { margin: 9px 0; color: var(--tx-2); line-height: 1.85; }
.model-doc strong, .model-doc b { color: var(--tx); }
.model-doc em { color: var(--shell); font-style: normal; }
.model-doc ul, .model-doc ol { margin: 8px 0; padding-left: 22px; color: var(--tx-2); }
.model-doc li { margin: 4px 0; line-height: 1.75; }
.model-doc blockquote { margin: 14px 0; padding: 10px 16px; border-left: 3px solid var(--wms);
  background: rgba(255,180,84,.07); border-radius: 0 8px 8px 0; color: var(--tx-2); }
[data-theme="light"] .model-doc blockquote { background: rgba(138,82,0,.07); }
.model-doc code { font: 12.5px/1.6 var(--mono); background: #191c21; padding: 1px 5px; border-radius: 4px; color: var(--tx); }
[data-theme="light"] .model-doc code { background: #f3ecdf; }
.model-doc pre { position: relative; background: #191c21; border: 1px solid var(--line); border-radius: 12px;
  padding: 14px 16px; overflow: auto; margin: 14px 0; }
[data-theme="light"] .model-doc pre { background: #faf6eb; }
.model-doc pre code { background: none; padding: 0; font-size: 12.5px; line-height: 1.75; }
.model-doc hr { border: 0; border-top: 1px solid var(--line); margin: 24px 0; }
.model-doc a { color: var(--wms); }
.model-doc a:hover { text-decoration: underline; }
.model-doc img, .model-doc svg { max-width: 100%; height: auto; }
.model-doc svg { display: block; margin: 14px auto; }
.model-doc .table-wrap { overflow: auto; margin: 14px 0; border: 1px solid var(--line); border-radius: 12px; }
.model-doc table { border-collapse: collapse; width: 100%; font-size: 13px; }
.model-doc th, .model-doc td { border-bottom: 1px solid var(--line); padding: 8px 12px; text-align: left; vertical-align: top; }
.model-doc th { background: var(--panel-2); color: var(--tx); font-weight: 600; }
.model-doc tr:last-child td { border-bottom: 0; }

/* 模型页原有的语义组件：只把颜色/圆角/字号对齐到 wiki 变量，保留结构 */
.model-doc .card, .model-doc .panel, .model-doc .box, .model-doc .note-card, .model-doc .note,
.model-doc .lane, .model-doc .stage-card, .model-doc .sec, .model-doc .wrap, .model-doc .wrap-wide {
  max-width: none;
}
.model-doc .card, .model-doc .note-card, .model-doc .note, .model-doc .box {
  border: 1px solid var(--line); border-radius: 12px; background: var(--panel-2);
  padding: 14px 16px; margin: 14px 0;
}
.model-doc .card h3, .model-doc .card h4 { margin-top: 0; }
.model-doc .chip, .model-doc .pill, .model-doc .tag {
  display: inline-block; font: 10.5px/1.8 var(--mono); padding: 0 8px; border-radius: 5px;
  border: 1px solid var(--line); color: var(--tx-3); margin: 0 6px 6px 0;
}
.model-doc .eyebrow, .model-doc .kicker, .model-doc .sec-eyebrow, .model-doc .k {
  font: 10.5px/1.5 var(--mono); letter-spacing: .08em; text-transform: uppercase; color: var(--tx-3);
}

/* 两个 topic 之外的小组件（阶段切换、时间轴）在 wiki 内的可读性 */
.model-doc .grid, .model-doc .grid-2, .model-doc .cards, .model-doc .lanes, .model-doc .timeline,
.model-doc .boundary, .model-doc .latency-grid, .model-doc .stage-grid, .model-doc .jank-grid,
.model-doc .observe-grid, .model-doc .stat-grid { display: grid; gap: 12px; }
.model-doc .grid, .model-doc .grid-2, .model-doc .cards, .model-doc .lanes, .model-doc .boundary,
.model-doc .stage-grid, .model-doc .jank-grid, .model-doc .observe-grid, .model-doc .stat-grid {
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
}
.model-doc .timeline { grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); }
.model-doc .latency-grid { grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); }
.model-doc .rail-row { display: grid; grid-template-columns: 30px 170px 1fr; gap: 10px; align-items: center;
  padding: 9px 0; border-bottom: 1px solid var(--line); }
.model-doc .row { display: grid; grid-template-columns: minmax(120px, 40%) 1fr; gap: 10px; padding: 6px 0;
  border-bottom: 1px dashed rgba(255,255,255,.06); font-size: 12.5px; }
[data-theme="light"] .model-doc .row { border-bottom-color: var(--line); }
.model-doc .tick, .model-doc .flow-step, .model-doc .metric, .model-doc .warn-item, .model-doc .kp,
.model-doc .obs, .model-doc .rung, .model-doc .op, .model-doc .chain div, .model-doc .stage-main {
  border: 1px solid var(--line); border-radius: 10px; background: var(--panel-2); padding: 10px 12px;
}
.model-doc .tick.active, .model-doc .is-active { border-color: var(--wms); background: rgba(255,180,84,.10); }
.model-doc .flow-strip { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); margin: 14px 0; }
.model-doc .budget, .model-doc .formula { font: 12px/1.7 var(--mono); color: var(--tx-2);
  border: 1px dashed var(--line-2); border-radius: 10px; padding: 10px 12px; margin: 14px 0; }
.model-doc .bar { height: 8px; border-radius: 4px; background: linear-gradient(90deg, var(--wms), var(--shell)); }
.model-doc .snp, .model-doc .snippet, .model-doc pre.code { background: #191c21; color: var(--code);
  border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; font: 12px/1.7 var(--mono); overflow: auto; }
[data-theme="light"] .model-doc .snp, [data-theme="light"] .model-doc .snippet,
[data-theme="light"] .model-doc pre.code { background: #faf6eb; color: #2b2620; }
.model-doc details { border-top: 1px solid var(--line); }
.model-doc summary { padding: 11px 0; cursor: pointer; font-weight: 600; color: var(--tx); }

/* 原模型的调用链 / 徽标等行内块：在 wiki 正文宽度内允许换行，避免横向溢出 */
.model-doc .callchain, .model-doc .flow-strip, .model-doc .chips, .model-doc .tags,
.model-doc .chiprow, .model-doc .hero-meta { display: flex !important; flex-wrap: wrap !important;
  align-items: center; gap: 6px; min-width: 0; }
.model-doc .cc, .model-doc .arr, .model-doc .chip, .model-doc .tag, .model-doc .pill {
  max-width: 100%; min-width: 0; overflow-wrap: anywhere; white-space: normal !important;
}
.model-doc .cc { font: 11.5px/1.6 var(--mono); padding: 2px 8px; border-radius: 6px;
  border: 1px solid var(--line); background: var(--panel-2); color: var(--tx-2); }
.model-doc .arr { color: var(--tx-3); }
.model-doc pre, .model-doc table, .model-doc .snp, .model-doc .snippet { max-width: 100%; }
.model-doc .wrap, .model-doc .wrap-wide, .model-doc section, .model-doc .section,
.model-doc .band, .model-doc .stage, .model-doc .stage-card { max-width: 100%; min-width: 0; box-sizing: border-box; }

/* 章节内的「查看原模型」入口 */
.model-hint { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; padding: 12px 30px 0;
  font: 11.5px/1.6 var(--mono); color: var(--tx-3); }
.model-hint a { color: var(--shell); text-decoration: none; }
.model-hint a:hover { text-decoration: underline; }
"""


def wiki_css():
    try:
        base = open(os.path.join(WIKI_SRC, 'app.css'), encoding='utf-8').read()
    except OSError:
        base = ''
    return base + '\n' + MODEL_CSS


THEME_JS = """<script>
(function(){
  var root=document.documentElement, btn=document.getElementById('theme-toggle');
  function apply(){
    var light=root.dataset.theme==='light';
    if(btn){btn.setAttribute('aria-pressed',String(light));
      var lab=btn.querySelector('.tt-label'); if(lab) lab.textContent=light?'暗色':'亮色';}
  }
  function toggle(){
    root.dataset.theme=root.dataset.theme==='light'?'dark':'light';
    try{localStorage.setItem('st-theme',root.dataset.theme);}catch(e){}
    apply();
  }
  if(btn) btn.addEventListener('click',toggle);
  document.addEventListener('keydown',function(e){
    if(e.key!=='t'&&e.key!=='T') return;
    if(e.metaKey||e.ctrlKey||e.altKey) return;
    var tag=((e.target&&e.target.tagName)||'').toLowerCase();
    if(tag==='input'||tag==='textarea'||tag==='select') return;
    e.preventDefault(); toggle();
  });
  apply();
})();
</script>"""

TOC_JS = """<script>
(function(){
  var links=[].slice.call(document.querySelectorAll('#toc a'));
  var heads=links.map(function(a){var id=a.getAttribute('href').slice(1);return document.getElementById(id);}).filter(Boolean);
  if(!('IntersectionObserver' in window)||!heads.length) return;
  // 正文在 .view 这个内部滚动区里，不是窗口滚动：观察器要挂到滚动容器上
  var scroller=document.querySelector('.view.is-on')||null;
  var io=new IntersectionObserver(function(es){
    es.forEach(function(e){ if(e.isIntersecting){
      links.forEach(function(a){a.classList.toggle('active',a.getAttribute('href')==='#'+e.target.id);});
    }});
  },{root:scroller, rootMargin:'-6% 0px -78% 0px'});
  heads.forEach(function(h){io.observe(h);});
  // 点击目录：立即高亮该项（平滑滚到对应章节，滚动容器是 .view）
  links.forEach(function(a){
    a.addEventListener('click',function(e){
      var id=a.getAttribute('href').slice(1); var el=document.getElementById(id);
      if(!el) return;
      e.preventDefault();
      links.forEach(function(x){x.classList.toggle('active',x===a);});
      (scroller||window).scrollTo({top: el.offsetTop - 12, behavior:'smooth'});
      history.replaceState(null,'','#'+id);
    });
  });
})();
</script>"""


def stat_chips(chips):
    return ''.join('<div class="stat"><b>%s</b><span>%s</span></div>' % (html.escape(str(v)), html.escape(k))
                   for v, k in chips)


def rail_nav(items, active_slug, prefix=''):
    """左侧目录：顶部返回入口 + 全部模型页导航（高亮当前）。"""
    out = ['<div class="phase">返回 <a href="%s../dist/index.html">站点索引</a> · '
           '<a href="%sindex.html">模型索引</a></div>' % (prefix, prefix)]
    out.append('<nav class="model-nav" style="display:flex;flex-direction:column;gap:2px;margin-bottom:14px">')
    for slug, title in items:
        on = ' is-on' if slug == active_slug else ''
        out.append('<a class="model-nav-link%s" href="%s%s.html" style="display:block;padding:5px 10px 5px 12px;'
                   'border-left:2px solid %s;color:%s;font-size:12px;line-height:1.5;text-decoration:none;'
                   'overflow:hidden;text-overflow:ellipsis;white-space:nowrap">%s</a>'
                   % (on, prefix, html.escape(slug),
                      'var(--wms)' if on else 'transparent',
                      'var(--tx)' if on else 'var(--tx-2)', html.escape(title)))
    out.append('</nav>')
    out.append('<div class="phase">本篇目录</div>')
    out.append('<nav class="model-toc" id="toc">__TOC__</nav>')
    return '\n'.join(out)


def render_page(title, kicker, subtitle, chips, body_html, toc_html, rail_html,
                source_note='', extra_js=''):
    tpl = """<!DOCTYPE html>
<html lang="zh-CN" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark light">
<title>__TITLE__ · 模型</title>
__BOOT__
<style>__CSS__</style>
</head>
<body>
<div class="bg-grid" aria-hidden="true"></div>

<header class="hdr">
  <div class="hdr-main">
    <h1>__H1__</h1>
    <div class="hdr-meta">
      <div class="kicker">__KICKER__</div>
      <p class="sub">__SUB__</p>
    </div>
  </div>
  <div class="hdr-right">
    __THEME_BTN__
    <div class="hdr-stats">__CHIPS__</div>
  </div>
</header>

<main class="app">
  <aside class="rail">__RAIL__</aside>
  <section class="stage">
    <div class="step-card is-on">
      <div class="sc-hd"><span class="sc-n">MODEL</span><h3>__H1__</h3></div>
      <p>__SUB__</p>
      __SOURCE_NOTE__
    </div>
    <div class="view is-on" style="overflow:auto">
      <div class="panel" style="margin-bottom:0">
        <div class="panel-hd"><h2>正文</h2><span class="hint">__META_HINT__</span></div>
        <article class="model-doc" id="model-doc">__BODY__</article>
      </div>
    </div>
  </section>
</main>

<footer class="ftr">
  <span>__FOOT_SRC__</span><span class="dot">·</span>
  <span>由 docs/wiki_site/build_models.py 从 docs/Model 转换，样式复用 wiki（src/app.css）</span>
</footer>
__THEME_JS__
__TOC_JS__
__EXTRA_JS__
</body>
</html>
"""
    return (tpl.replace('__BOOT__', BOOT_THEME)
               .replace('__CSS__', wiki_css())
               .replace('__THEME_BTN__', THEME_BTN)
               .replace('__THEME_JS__', THEME_JS)
               .replace('__TOC_JS__', TOC_JS)
               .replace('__EXTRA_JS__', extra_js or '')
               .replace('__TITLE__', html.escape(title))
               .replace('__H1__', html.escape(title))
               .replace('__KICKER__', kicker)
               .replace('__SUB__', subtitle)
               .replace('__CHIPS__', chips)
               .replace('__RAIL__', rail_html.replace('__TOC__', toc_html))
               .replace('__SOURCE_NOTE__', source_note)
               .replace('__META_HINT__', source_note and '' or '')
               .replace('__BODY__', body_html)
               .replace('__FOOT_SRC__', source_note and '' or ''))
