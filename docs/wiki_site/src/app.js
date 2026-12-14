const P = JSON.parse(document.getElementById('payload').textContent);
const KIND = {
  lock: '#ff6b6b', thread: '#4cd4ff', ipc: '#c792ea', state: '#ffb454',
  branch: '#ff9f43', data: '#7bd88f', trace: '#9aa1ad', note: '#8b98a5'
};
const KIND_LABEL = {
  lock: '锁', thread: '线程', ipc: '跨进程', state: '状态', branch: '分支',
  data: '数据', trace: 'trace', note: '说明'
};
const LANE_COLOR = {};
P.lanes.forEach(l => LANE_COLOR[l.id] = l.color);

const state = { tab: 'overview', step: null, p0: null };

const $ = sel => document.querySelector(sel);
const el = (tag, cls, htmlText) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (htmlText !== undefined) n.innerHTML = htmlText;
  return n;
};
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const shortName = sym => {
  const parts = String(sym).split('.');
  return parts.length >= 2 ? parts.slice(-2).join('.') : sym;
};
const KW = new Set(('abstract assert boolean break byte case catch char class const continue default do ' +
  'double else enum extends final finally float for goto if implements import instanceof int interface ' +
  'long native new package private protected public return short static strictfp super switch synchronized ' +
  'this throw throws transient try void volatile while var record yield sealed permits null true false ' +
  'auto bool delete explicit friend inline namespace noexcept nullptr operator sizeof struct template ' +
  'typename using virtual override constexpr static_cast reinterpret_cast').split(' '));
const TOKEN = /(\/\/.*$)|(\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*")|('(?:\\.|[^'\\])*')|(@[A-Za-z_][\w.]*)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)/g;
function highlight(src) {
  let out = '', last = 0, m;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(src)) !== null) {
    out += esc(src.slice(last, m.index));
    const t = m[0];
    let cls = '';
    if (m[1] || m[2]) cls = 'c1';
    else if (m[3] || m[4]) cls = 's';
    else if (m[5]) cls = 'a';
    else if (m[6]) cls = 'n';
    else if (KW.has(t)) cls = 'k';
    out += cls ? `<span class="${cls}">${esc(t)}</span>` : esc(t);
    last = m.index + t.length;
  }
  out += esc(src.slice(last));
  return out;
}


/* ------------------------------ theme */
function applyTheme() {
  const root = document.documentElement;
  const light = root.dataset.theme === 'light';
  const btn = $('#theme-toggle');
  if (!btn) return;
  btn.setAttribute('aria-pressed', String(light));
  btn.title = light ? '切换到暗色（快捷键 t）' : '切换到亮色（快捷键 t）';
  const label = btn.querySelector('.tt-label');
  if (label) label.textContent = light ? '暗色' : '亮色';
}

function toggleTheme() {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
  try { localStorage.setItem('st-theme', root.dataset.theme); } catch (e) { /* 忽略隐私模式 */ }
  // ?theme= 是一次性覆盖；用户手动切换后去掉参数，后续以 localStorage 为准
  try {
    const u = new URL(location.href);
    if (u.searchParams.has('theme')) {
      u.searchParams.delete('theme');
      history.replaceState(null, '', u.pathname + (u.searchParams.toString() ? '?' + u.searchParams : '') + u.hash);
    }
  } catch (e) { /* file:// 下忽略 */ }
  applyTheme();
}

function initTheme() {
  applyTheme();
  const btn = $('#theme-toggle');
  if (btn) btn.addEventListener('click', toggleTheme);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 't' && e.key !== 'T') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    e.preventDefault();
    toggleTheme();
  });
}

/* ------------------------------ rail 显示 / 隐藏 */
// 整页固定为视口高度，stage 吃掉剩余高度；目录是否显示记在 localStorage。
// 宽屏按钮在 header，窄屏（rail 堆到页面上方）按钮在 stage 顶部，二者共用同一状态。
const RAIL_KEY = 'st-rail';

function railVisible() {
  return !$('.app').classList.contains('rail-off');
}

function applyRail() {
  const on = railVisible();
  ['#rail-toggle', '#rail-toggle-inline'].forEach(sel => {
    const b = $(sel);
    if (!b) return;
    b.setAttribute('aria-pressed', String(on));
    b.title = (on ? '隐藏' : '显示') + '左侧目录（快捷键 b）';
  });
  // 目录收起/展开改变了 stage 宽度与高度，图需要重新贴合容器
  if (typeof relayoutDiagrams === 'function') relayoutDiagrams();
}

function toggleRail(force) {
  const app = $('.app');
  const on = typeof force === 'boolean' ? force : !railVisible();
  app.classList.toggle('rail-off', !on);
  try { localStorage.setItem(RAIL_KEY, on ? '1' : '0'); } catch (e) { /* 忽略隐私模式 */ }
  applyRail();
}

function initRail() {
  let saved = null;
  try { saved = localStorage.getItem(RAIL_KEY); } catch (e) { /* 忽略 */ }
  if (saved === '0') $('.app').classList.add('rail-off');
  ['#rail-toggle', '#rail-toggle-inline'].forEach(sel => {
    const b = $(sel);
    if (b) b.addEventListener('click', () => toggleRail());
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'b' && e.key !== 'B') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    e.preventDefault();
    toggleRail();
  });
  applyRail();
}

/* ------------------------------ header */
function renderHeader() {
  const s = P.stats;
  const stats = [
    [s.steps, '转场步骤'],
    [s.p0, 'P0 函数'],
    [s.annotated, '逐行注释'],
    [s.loc, '代码行'],
    [s.coverage + '%', '行覆盖率'],
    [s.methods, '方法总量']
  ];
  $('#hdr-stats').innerHTML = stats.map(([v, k]) =>
    `<div class="stat"><b>${esc(v)}</b><span>${esc(k)}</span></div>`).join('');
  $('#ftr-meta').textContent =
    `android17-release · 构建 ${P.meta.built} · 源码 ${P.meta.git_ref} · ` +
    `${P.stats.p0} 个函数 / ${P.stats.annotated} 条逐行注释`;
}

/* ------------------------------ rail */
function renderRail() {
  const rail = $('#rail');
  rail.innerHTML = '';
  P.phases.forEach(ph => {
    const steps = P.steps.filter(s => s.phase === ph.id);
    if (!steps.length) return;
    rail.appendChild(el('div', 'phase', `${ph.id} · ${esc(ph.label)} <span style="opacity:.55">${esc(ph.hint)}</span>`));
    steps.forEach(s => {
      const b = el('div', 'step');
      b.dataset.step = s.id;
      b.innerHTML =
        `<span class="lane-dot" style="background:${LANE_COLOR[s.lane] || '#888'}"></span>` +
        `<span class="n">${s.num}</span>` +
        `<span class="t">${esc(s.title)}${s.p0 ? '<span class="p0tag">逐行</span>' : ''}</span>`;
      b.addEventListener('click', () => selectStep(s.id, { scrollRail: false }));
      rail.appendChild(b);
    });
  });
}

/* ------------------------------ step card */
function renderStepCard() {
  const card = $('#step-card');
  if (!state.step) { card.classList.remove('is-on'); return; }
  const s = P.steps.find(x => x.id === state.step);
  card.classList.add('is-on');
  card.style.borderLeftColor = LANE_COLOR[s.lane] || 'var(--wms)';
  card.innerHTML =
    `<div class="sc-hd"><span class="sc-n">${s.num} · ${esc(s.phase)}</span>` +
    `<h3>${esc(s.title)}</h3>` +
    `<span class="hint">${esc((P.lanes.find(l => l.id === s.lane) || {}).label || '')}</span></div>` +
    `<p>${esc(s.brief)}</p>` +
    `<div class="refs">${(s.refs || []).map(r =>
      `<span class="ref"><b>${shortName(r.symbol || '')}</b> ${esc(r.file.split('/').pop())}:${r.line}</span>`).join('')}</div>` +
    (s.p0 ? `<div class="refs" style="margin-top:10px"><span class="ref" id="jump-p0" style="cursor:pointer;border-color:var(--wms);color:var(--wms)">→ 跳到逐行注释</span></div>` : '');
  const j = $('#jump-p0');
  if (j) j.addEventListener('click', () => { setTab('code'); selectP0(s.p0); });
}

/* ------------------------------ 架构图（独立标签页） */
function renderArch() {
  const box = $('#diagram-arch');
  if (!box) return;
  box.innerHTML = P.diagrams.arch;
  initZoomPan('#diagram-arch');
  // Archify 交互版是独立产物：文件名来自构建期，没有生成时不给入口（避免 404）
  const link = $('#archify-link');
  if (link) {
    const href = (P.detail || {}).archify || '';
    link.hidden = !href;
    if (href) link.setAttribute('href', href);
  }
}

/* ------------------------------ overview */
function renderOverview() {
  const lp = P.learningPath || [];
  const box = $('#learning-path');
  if (box && lp.length) {
    box.innerHTML = lp.map(x =>
      `<div class="lp-row"><span class="lp-t">${esc(x.time)}</span>` +
      `<span class="lp-g">${esc(x.goal)}</span>` +
      `<span class="lp-r">${esc(x.route)}</span></div>`).join('');
  }
  $('#facts').innerHTML = (P.facts || []).map(f => `<li>${f}</li>`).join('');
  const list = $('#p0-list');
  list.innerHTML = '';
  P.p0.forEach(p0 => {
    const item = el('div', 'p0-item');
    const cov = p0.stats.missing ? '—' : p0.stats.coverage + '%';
    item.innerHTML =
      `<div><div class="nm">${esc(p0.symbol)}</div><div class="wh">${esc(p0.why)}</div></div>` +
      `<div class="cov ${p0.stats.missing || p0.stats.coverage < 90 ? 'low' : ''}">${cov}</div>`;
    item.addEventListener('click', () => { setTab('code'); selectP0(p0.id); });
    list.appendChild(item);
  });
}


/* ------------------------------ deep read */
function renderScenario() {
  const sc = P.scenario || {};
  if (!sc.events) return;
  $('#scenario').innerHTML = sc.events.map(e =>
    `<div class="ev"><div class="t">${esc(e.t)}</div><div class="l">${esc(e.label)}</div>` +
    `<div class="d">${esc(e.detail)}</div></div>`).join('');
}

function renderGlossary() {
  $('#glossary').innerHTML = '<dl>' + (P.glossary || []).map(g =>
    `<dt>${esc(g.term)}</dt><dd>${esc(g.text)}</dd>`).join('') + '</dl>';
}

function deepStepIndex() {
  return P.steps.findIndex(s => s.id === state.step);
}

function renderDeep() {
  const idx = deepStepIndex();
  const s = P.steps[idx] || P.steps[0];
  const d = s.deep;
  $('#deep-progress').textContent = `第 ${s.num} / ${P.steps.length} 步 · ${s.title}`;
  $('#deep-prev').disabled = idx <= 0;
  $('#deep-next').disabled = idx >= P.steps.length - 1;

  const body = $('#deep-body');
  // 正文卡片现在是独立滚动区：换一步时回到顶部（原先依赖整页滚动复位）
  if (body) body.scrollTop = 0;
  if (!d) {
    body.innerHTML = `<div class="kicker">第 ${s.num} 步 · ${esc(s.phase)}</div>` +
      `<h1>${esc(s.title)}</h1><p class="tldr">${esc(s.brief)}</p>` +
      `<p class="missing">这一步的精读文章还没写（agent 正在生成）。先看左栏步骤卡与「代码逐行」。</p>` +
      (s.refs || []).length ? `<h2>代码位置</h2>` + s.refs.map(r =>
        `<p><span class="ref">${esc(r.file)}:${r.line}</span></p>`).join('') : '';
    return;
  }

  const walk = (d.walk || []).map(w =>
    `<li><div class="call">${esc(w.call)}<span class="ref">${esc(w.ref)}</span></div>` +
    `<div class="what">${esc(w.what)}</div></li>`).join('');

  const state = (d.state || []).length
    ? `<h2>状态变化</h2><table class="state"><thead><tr><th>字段/对象</th><th>之前</th><th>之后</th><th>说明</th></tr></thead><tbody>` +
      d.state.map(r => `<tr><td><code>${esc(r.field)}</code></td><td>${esc(r.before)}</td>` +
        `<td>${esc(r.after)}</td><td>${esc(r.note)}</td></tr>`).join('') + '</tbody></table>'
    : '';

  const concepts = (d.concepts || []).length
    ? `<h2>先懂这几个词</h2>` + d.concepts.map(c =>
      `<span class="concept"><b>${esc(c.term)}</b>：${esc(c.text)}</span>`).join('')
    : '';

  const bt = (P.branchTables || []).find(t => t.step === s.id);
  const branch = bt ? `<h2>本步的分支</h2><div class="branch-tbl">` +
    `<div class="row head"><div>条件</div><div>动作</div><div>结果</div></div>` +
    bt.rows.map(r => `<div class="row"><div class="cond">${esc(r.cond)}</div>` +
      `<div class="then">${esc(r.then)}</div><div class="eff">${esc(r.effect)}</div></div>`).join('') +
    `</div><p class="hint">源码：${esc(bt.ref)}</p>` : '';

  body.innerHTML =
    `<div class="kicker">第 ${s.num} 步 · ${esc(s.phase)} · ${esc(s.lane)}</div>` +
    `<h1>${esc(d.title || s.title)}</h1>` +
    `<p class="tldr">${esc(d.tldr || s.brief)}</p>` +
    `<h2>为什么需要这一步</h2><p class="why">${esc(d.why || '')}</p>` +
    concepts +
    `<h2>到底发生了什么</h2><ol class="walk">${walk}</ol>` +
    state +
    `<h2>谁在跑</h2><p class="threads">${esc(d.threads || '')}</p>` +
    ((d.pitfalls || []).length ? `<h2>新手常踩</h2><ul class="plain">` +
      d.pitfalls.map(x => `<li>${esc(x)}</li>`).join('') + '</ul>' : '') +
    ((d.debug || []).length ? `<h2>怎么验证</h2><ul class="plain">` +
      d.debug.map(x => `<li>${esc(x)}</li>`).join('') + '</ul>' : '') +
    branch +
    (d.next ? `<div class="next">下一步 → ${esc(d.next)}</div>` : '');

  annotateTerms(body);
}

function annotateTerms(root) {
  const terms = (P.glossary || []).slice().sort((a, b) => b.term.length - a.term.length);
  const used = new Set();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(node => {
    if (!node.nodeValue.trim()) return;
    for (const g of terms) {
      if (used.has(g.term)) continue;
      const i = node.nodeValue.indexOf(g.term);
      if (i < 0) continue;
      const before = node.nodeValue.slice(0, i);
      const after = node.nodeValue.slice(i + g.term.length);
      const abbr = document.createElement('abbr');
      abbr.className = 'term';
      abbr.title = g.text;
      abbr.textContent = g.term;
      const parent = node.parentNode;
      const tail = document.createTextNode(after);
      parent.insertBefore(document.createTextNode(before), node);
      parent.insertBefore(abbr, node);
      parent.insertBefore(tail, node);
      parent.removeChild(node);
      used.add(g.term);
      return;
    }
  });
}

function deepGo(delta) {
  const i = deepStepIndex() + delta;
  if (i < 0 || i >= P.steps.length) return;
  const s = P.steps[i];
  state.step = s.id;
  document.querySelectorAll('.step').forEach(n => n.classList.toggle('is-on', n.dataset.step === s.id));
  renderStepCard();
  renderDeep();
  const n = document.querySelector(`.step[data-step="${s.id}"]`);
  if (n) n.scrollIntoView({ block: 'nearest' });
  history.replaceState(null, '', '#' + s.id);
}

/* ------------------------------ code */
function renderChips() {
  const box = $('#p0-chips');
  box.innerHTML = '';
  P.p0.forEach(p0 => {
    const c = el('button', 'chip');
    c.dataset.p0 = p0.id;
    c.textContent = shortName(p0.symbol);
    c.title = p0.file + ':' + p0.start;
    c.addEventListener('click', () => selectP0(p0.id));
    box.appendChild(c);
  });
}

/* ------------------------------ 代码逐行：按「段」组织解释
   逐行注释是行级的，直接铺在右侧会变成零碎纸条。这里把相邻、同类型（注释 kind 相同）的连续行
   归成一个段，段的解释由「段首行的语义」+「段内到底做了什么」拼成，右侧每段只出现一次说明。
   段的切分依据：空行、注释行、控制流边界、注释 kind 变化。 */
const CTRL_RE = /^\s*(?:\}|\{|if\b|else\b|for\b|while\b|switch\b|case\b|break\b|continue\b|return\b|try\b|catch\b|finally\b|\/\/)/;

function splitSegments(p0) {
  const segs = [];
  let cur = null;
  const flush = () => { if (cur) { segs.push(cur); cur = null; } };
  p0.code.forEach((line, i) => {
    const ln = p0.start + i;
    const note = p0.notes[String(ln)];
    const raw = line.trim();
    const kind = note ? note.kind : null;
    const breaks = !raw || /^[{}]$/.test(raw) || (cur && (kind !== cur.kind || CTRL_RE.test(line) ||
      (note && cur.noteCount >= 4) || (!note && cur.noteCount >= 3)));
    if (breaks) flush();
    if (!cur) cur = { kind: null, notes: [], lines: [], start: ln, end: ln, first: raw, noteCount: 0 };
    cur.end = ln;
    cur.lines.push(line);
    if (note) { cur.notes.push(note.text); cur.noteKind = note.kind; if (!cur.kind) cur.kind = note.kind; }
    cur.noteCount = cur.notes.length;
  });
  flush();
  // 只保留「有实质内容」的段：去掉纯占位（空行/续行）、以及没有任何可读说明的段
  return segs
    .map(g => { g.text = segmentText(g); return g; })
    .filter(g => g.text);
}

function segmentLabel(seg, idx, total) {
  const k = seg.kind || 'note';
  return `${KIND_LABEL[k] || '说明'} · ${seg.start}${seg.end > seg.start ? '–' + seg.end : ''}`;
}

// 行内格式：注释里的 **粗体** 与 `代码` 在段里需要真正渲染出来
function fmtInline(text) {
  return esc(String(text || ''))
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

// 噪声注释：纯占位的行级说明，不该单独成段
const NOISE_RE = /^(?:续行|空行|关闭判断|方法结束|函数开始|说明性注释|前置说明|注释续行|结构行|日志续行|.*续行)[^。；;]*[。；;]?$/;

function isNoise(text) { return NOISE_RE.test(String(text || '').trim()); }

// 把若干条行级注释压成一段话：去掉重复前缀与占位说明，保留动作与因果
function segmentText(seg) {
  const cleaned = seg.notes
    .map(t => String(t).replace(/^\*\*?(.+?)\*\*?\s*[:：]\s*/, '$1：').trim())
    .filter(t => t && !isNoise(t));
  const uniq = [];
  cleaned.forEach(t => { if (!uniq.includes(t)) uniq.push(t); });
  if (!uniq.length) return '';
  if (uniq.length === 1) return uniq[0];
  return uniq[0] + ' ' + uniq.slice(1).join(' ');
}

function renderCode() {
  const p0 = P.p0.find(p => p.id === state.p0) || P.p0[0];
  if (!p0) return;
  state.p0 = p0.id;
  document.querySelectorAll('.chip').forEach(c => c.classList.toggle('is-on', c.dataset.p0 === p0.id));

  const segs = splitSegments(p0);
  const segByLine = {};
  segs.forEach((g, i) => { g.idx = i; for (let ln = g.start; ln <= g.end; ln++) segByLine[ln] = g; });

  const wrap = $('#code-wrap');
  const rows = [];
  rows.push(`<div class="code">`);
  if (segs.length) {
    rows.push('<div class="seg-summary">');
    rows.push(`<div class="seg-hd">这个函数分 ${segs.length} 段 · 右侧按段解释</div>`);
    rows.push('<ol class="seg-list">');
    segs.forEach((g, i) => {
      rows.push(`<li><span class="seg-no">${i + 1}</span>` +
        `<span class="seg-rg">${segmentLabel(g, i, segs.length)}</span>` +
        `<span class="seg-tx">${fmtInline(g.text)}</span></li>`);
    });
    rows.push('</ol></div>');
  }
  p0.code.forEach((line, i) => {
    const ln = p0.start + i;
    const note = p0.notes[String(ln)];
    const seg = segByLine[ln];
    const isSegStart = seg && seg.start === ln;
    const k = note ? (KIND[note.kind] || KIND.note) : '';
    const cls = ['crow', note ? 'has-note' : '', isSegStart ? 'seg-first' : ''].join(' ');
    // 段首行：右侧给出整段解释；段内其余行：右侧留空（同段共用上面的解释）
    let la = '';
    if (isSegStart) {
      la = `<span class="seg-badge" style="border-color:${k}"><b>${seg.idx + 1}</b>${esc(KIND_LABEL[seg.kind] || '说明')}</span>` +
           `<span class="seg-lead">${fmtInline(seg.text)}</span>`;
    } else if (note && !seg) {
      la = `<span class="k" style="background:${k}"></span>${esc(note.text)}`;
    }
    rows.push(
      `<div class="${cls}" data-line="${ln}" data-seg="${seg ? seg.idx : ''}">` +
      `<span class="ln">${ln}</span>` +
      `<span class="lc">${highlight(line) || '&nbsp;'}</span>` +
      `<span class="la">${la}</span>` +
      `</div>`);
  });
  rows.push('</div>');
  wrap.innerHTML = rows.join('');

  const stats = p0.stats;
  const hint = $('#code-step-hint');
  // 函数概览：先讲清「这个函数干什么」，再按段读下面的代码
  const p0Card = (P.cards || []).find(c => p0.symbol && (c.fn || '').includes(p0.symbol.replace(/^\w+::/, '')));
  const segN = segs.length;
  hint.classList.add('is-on');
  hint.innerHTML =
    `<div class="p0-overview">` +
    `<div class="p0-ov-hd"><b>${esc(p0.symbol)}</b>` +
    `<span class="p0-ov-meta">${esc(p0.file.split('/').slice(-1)[0])}:${p0.start}–${p0.end} · ` +
    `${segN} 段 · 注释 ${stats.annotated}/${stats.nontrivial}（${stats.missing ? '缺失' : stats.coverage + '%'}）</span></div>` +
    `<p class="p0-ov-why">${esc(p0.why || '')}</p>` +
    (p0Card ? `<div class="p0-ov-row"><span class="k">线程</span>${esc(p0Card.thread || '—')}` +
              `<span class="k">锁</span>${esc(p0Card.lock || '—')}</div>` +
              `<div class="p0-ov-row"><span class="k">风险</span>${esc(p0Card.risk || '—')}</div>` : '') +
    (state.step ? `<div class="p0-ov-row p0-ov-step"><span class="k">当前步骤</span>` +
      `${P.steps.find(x => x.id === state.step)?.num || ''} · ${esc(P.steps.find(x => x.id === state.step)?.title || '')}</div>` : '') +
    `</div>`;
  applyFilters();
}

function applyFilters() {
  const q = ($('#code-search').value || '').trim().toLowerCase();
  const onlyNotes = $('#only-notes').checked;
  document.querySelectorAll('.crow').forEach(r => {
    const note = r.querySelector('.la').textContent.toLowerCase();
    const code = r.querySelector('.lc').textContent.toLowerCase();
    let show = true;
    if (q && !(code.includes(q) || note.includes(q))) show = false;
    if (onlyNotes && !r.classList.contains('has-note')) show = false;
    r.classList.toggle('hidden', !show);
  });
}

function selectP0(id, opts = {}) {
  state.p0 = id;
  renderCode();
  const p0 = P.p0.find(p => p.id === id);
  // 同步选中有对应步骤的 step
  const stepId = Object.keys(P.p0ByStep).find(k => P.p0ByStep[k] === id) || null;
  const ownerStep = P.steps.find(s => s.p0 === id);
  if (ownerStep) selectStep(ownerStep.id, { keepTab: true, silent: true });
  if (!opts.keepScroll) $('#code-wrap').scrollTop = 0;
}

/* ------------------------------ diagrams */
function renderDiagramHints() {
  const d = P.detail || {};
  const set = (id, txt) => { const n = $('#' + id); if (n && txt) n.textContent = txt; };
  set('hint-arch', (d.arch
    ? '按行从上到下 = 时间推进；每列 = 谁在干活；箭头灰字 = 数据形态'
    : '实线=同步调用 · 虚线=oneway / Binder 单程') + '；滚轮 / 双指滑动看图 · Ctrl+滚轮缩放');
  set('hint-seq', (d.seq
    ? '横轴 = 参与者，纵轴 = 时间；灰字 = 数据；红块 = 阻塞；点消息跳步骤'
    : '点击任意消息 → 跳到对应步骤') + '；滚轮 / 双指滑动看图 · Ctrl+滚轮缩放');
  set('hint-flow', (d.flow
    ? 'A 判定 / B 入队 / C 合成；侧边通道是重试回路'
    : '含无 player / 异常两条降级路径') + '；滚轮 / 双指滑动看图 · Ctrl+滚轮缩放');
}

function renderDiagrams() {
  renderDiagramHints();
  $('#diagram-seq').innerHTML = P.diagrams.seq;
  $('#diagram-cls').innerHTML = P.diagrams.cls;
  $('#diagram-flow').innerHTML = P.diagrams.flow;
  document.querySelectorAll('#diagram-seq .msg').forEach(g => {
    g.addEventListener('click', () => selectStep(g.dataset.step));
  });
  // 四张图统一支持缩放与滚动平移（架构图在 renderArch 里填充，这里一并接上）
  ['#diagram-arch', '#diagram-seq', '#diagram-cls', '#diagram-flow'].forEach(initZoomPan);
}



/* ------------------------------ zoom / scroll for diagrams
   四张图（架构 / 时序 / 类 / 流程）的平移方式统一为「原生滚动」：
     · 滚轮 / 触控板双指 → 浏览器原生滚动（横竖都行，不会把页面一起带偏）
     · 触屏单指、触控板单指轻点拖动 → 浏览器原生滚动（touch-action: pan-x pan-y）
     · 鼠标按住左键拖动 → 只改 scrollLeft/scrollTop，不改 transform、不改布局
   缩放仍然靠改 SVG 布局尺寸（不是 CSS scale），所以放大后文字与线宽依旧按矢量重新栅格化。
   滚动位置是容器的真实状态：切标签回来、窗口 resize、点「适应」都不会丢。 */
const ZOOM_MIN = 0.2, ZOOM_MAX = 6;      // 手动缩放的下限；「适应」按需用到 FIT_MIN
const FIT_MIN = 0.1;
const zoomers = [];

// 切标签 / 收起目录 / 窗口尺寸变化后：仍处于默认状态的图重新贴合容器
// （用户手动缩放过的保持原样；手动缩放后，滚动位置也由容器自己记着）。
function relayoutDiagrams() {
  // 等布局落定再量：宏任务 → 帧 → 下一帧，再补一次（面板/滚动条常常要到第二帧才稳定）。
  // 注意：不能靠 clientHeight 判断视图是否可见——图容器有 min-height，隐藏视图里也能量到高度。
  const pass = () => zoomers.forEach(z => {
    if (!z.st.wrap.isConnected) return;
    if (z.st.home) z.hide();
  });
  setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => {
    pass();
    requestAnimationFrame(pass);
  })), 0);
}

let relayoutTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(relayoutTimer);
  relayoutTimer = setTimeout(relayoutDiagrams, 120);
});

function initZoomPan(sel) {
  const wrap = $(sel);
  if (!wrap || wrap.dataset.zoomReady) return;
  const svg = wrap.querySelector('svg');
  if (!svg) return;

  wrap.dataset.zoomReady = '1';
  wrap.classList.add('zoom-wrap', 'scroll');
  // 内层「画布」：尺寸 = 图在当前缩放下的布局尺寸。滚动发生在 wrap 上，画布只负责撑出可滚区域。
  const stage = el('div', 'zoom-stage');
  wrap.insertBefore(stage, svg);
  [wrap.querySelector('.zoom-ui'), wrap.querySelector('.zoom-hint')].forEach(n => {
    if (n) wrap.appendChild(n);   // 控件与提示始终留在 wrap 末尾（浮层定位，随容器而非画布滚动）
  });

  // 关键：图本身就是矢量 SVG。放大时不要用 CSS scale 去「拉伸绘制结果」
  // （那样文字与线宽会被位图化再拉伸，看起来发虚），
  // 而是直接放大 SVG 的布局尺寸——浏览器会按新尺寸重新做矢量光栅化，放大后依旧锐利。
  const vb = (svg.getAttribute('viewBox') || '0 0 100 100').trim().split(/[\s,]+/).map(Number);
  const naturalW = (vb[2] || 100);
  const naturalH = (vb[3] || 100);

  svg.removeAttribute('width');
  svg.removeAttribute('height');
  svg.style.position = 'absolute';
  svg.style.left = '0';
  svg.style.top = '0';
  svg.style.transformOrigin = '0 0';
  svg.style.userSelect = 'none';
  svg.style.transition = 'none';
  svg.style.maxWidth = 'none';
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  stage.appendChild(svg);

  // autoFit：用户还没手动缩放 —— 只有此时容器尺寸变化才自动重新「适应」
  const st = { scale: 1, wrap, stage, svg, naturalW, naturalH, autoFit: true, home: true };

  // 控件放在面板标题栏右侧，不压住图（图占满整个剩余高度）
  const slot = wrap.closest('.panel') && wrap.closest('.panel').querySelector('.panel-hd .panel-tools');
  const ui = el('div', 'zoom-ui');
  ui.innerHTML =
    '<button type="button" data-z="out" title="缩小（Ctrl+滚轮 / -）">−</button>' +
    '<span class="zoom-val">100%</span>' +
    '<button type="button" data-z="in" title="放大（Ctrl+滚轮 / +）">+</button>' +
    '<button type="button" data-z="fit" title="适应宽度（0）">适应宽度</button>' +
    '<button type="button" data-z="reset" title="回到适应宽度">还原</button>';
  if (slot) slot.appendChild(ui); else wrap.appendChild(ui);
  // 提示条放在 stage 内部并 sticky 到底部：图很长时它跟着画布一起停在视口底部，
  // 不会像 position:absolute 那样贴着整张图的底边、跑到屏幕外面去。
  const hint = el('div', 'zoom-hint', '滚轮 / 双指滑动上下左右查看 · Ctrl/⌘ + 滚轮缩放 · 按住拖动也能滑 · 双击放大');
  stage.appendChild(hint);
  const valEl = ui.querySelector('.zoom-val') || { textContent: '' };

  // 缩放通过布局尺寸实现（非 transform），所以文字/线条始终按当前尺寸重新栅格化
  // 画布内边距（与 .zoom-stage 的 padding 保持一致）。SVG 是 absolute + content-box，
  // padding 不会自动把它推开，所以这里显式让出内边距，并把 stage 尺寸加上内边距——
  // 否则 padding 只会把内容挤出容器，等于没留边。
  const PAD_T = 12, PAD_R = 34, PAD_B = 16, PAD_L = 14;
  const apply = () => {
    const { scale, naturalW: nw, naturalH: nh } = st;
    const w = nw * scale, h = nh * scale;
    st.stage.style.width = (w + PAD_L + PAD_R) + 'px';
    st.stage.style.height = (h + PAD_T + PAD_B) + 'px';
    st.svg.style.width = w + 'px';
    st.svg.style.height = h + 'px';
    st.svg.style.left = PAD_L + 'px';
    st.svg.style.top = PAD_T + 'px';
    valEl.textContent = Math.round(scale * 100) + '%';
    wrap.classList.toggle('is-zoomed', Math.abs(scale - 1) > 0.01 || wrap.scrollTop > 0 || wrap.scrollLeft > 0);
  };

  const bounds = () => ({
    w: Math.max(0, wrap.clientWidth - PAD_L - PAD_R),
    h: Math.max(0, wrap.clientHeight - PAD_T - PAD_B),
    sw: st.naturalW,
    sh: st.naturalH
  });

  // 原生滚动范围的上限（内容比容器小的时候 scrollWidth 会被 clientWidth 撑成一样大）
  const maxScroll = () => ({
    x: Math.max(0, wrap.scrollWidth - wrap.clientWidth),
    y: Math.max(0, wrap.scrollHeight - wrap.clientHeight)
  });

  const setScroll = (x, y) => {
    const m = maxScroll();
    wrap.scrollLeft = Math.min(m.x, Math.max(0, x));
    wrap.scrollTop = Math.min(m.y, Math.max(0, y));
    if (Math.abs(st.scale - 1) > 0.01 || wrap.scrollTop > 0 || wrap.scrollLeft > 0) {
      wrap.classList.add('is-zoomed');
    }
  };

  // 以容器内某点（默认中心）为锚点缩放：先换算锚点在图里的比例位置，
  // 缩放后把同一比例位置滚回锚点下方——这样「放大看哪里，就还在哪里」。
  const zoomAt = (factor, cx, cy) => {
    st.autoFit = false;
    st.home = false;
    const rect = wrap.getBoundingClientRect();
    const px = cx == null ? rect.width / 2 : cx - rect.left;
    const py = cy == null ? rect.height / 2 : cy - rect.top;
    const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, st.scale * factor));
    if (next === st.scale) return;
    const ax = (wrap.scrollLeft + px - PAD_L) / st.scale;
    const ay = (wrap.scrollTop + py - PAD_T) / st.scale;
    st.scale = next;
    apply();
    const m = maxScroll();
    wrap.scrollLeft = Math.min(m.x, Math.max(0, ax * next - px + PAD_L));
    wrap.scrollTop = Math.min(m.y, Math.max(0, ay * next - py + PAD_T));
  };

  // 「适应」= 适应宽度：按容器可用宽度定缩放，高度方向允许滚动
  // （不要把几千像素高的长图硬塞进视口，会缩到 20% 以下糊成一团）。
  // 这里「必须」铺满宽度（不留 0.6 的下限）：画布多出来的横向滚动条会在 fillMaximized 的画布上
  // 叠加出纵向细节，反而让图贴边而不是留边。窄屏下宁可缩到 20%，也保证整幅横向可见。
  const fitAll = () => {
    const { w, sw } = bounds();
    // 容器还没布局出尺寸（视图刚显示 / 面板宽度为 0）时不算一次有效贴合，交给下一轮 relayout
    if (w < 80) return;
    st.scale = Math.max(ZOOM_MIN, Math.min(1, w / sw));
    apply();
    setScroll(0, 0);
  };

  // 「还原」：回到默认的「适应宽度」，并从顶部看起
  const reset = () => { toHome(); };
  // 默认视图 & 非手动状态下容器变化时的归位：适应宽度 + 回到顶部。
  // 用户手动缩放/滚动过（st.home=false）就不再干预，只保留他自己调好的缩放。
  const toHome = () => { fitAll(); setScroll(0, 0); };

  ui.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    e.stopPropagation();
    const z = b.dataset.z;
    // 「适应」「还原」= 回到默认状态（之后容器变化仍会自动归位）；+/− 才算手动接管
    st.home = (z === 'fit' || z === 'reset');
    st.autoFit = false;
    if (z === 'in') zoomAt(1.25);
    else if (z === 'out') zoomAt(1 / 1.25);
    else if (z === 'fit') fitAll();
    else if (z === 'reset') reset();
  });
  ui.addEventListener('pointerdown', e => e.stopPropagation());

  // 滚轮：只有 Ctrl/⌘ + 滚轮（含触控板捏合）才缩放；其余交给浏览器原生滚动。
  // 图本身滚到边界后不再把事件甩给页面（否则滚着图会突然整页跟着滚）。
  wrap.addEventListener('wheel', e => {
    const zoomKey = e.ctrlKey || e.metaKey;
    if (zoomKey) {
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0015);
      zoomAt(factor, e.clientX, e.clientY);
      return;
    }
    if (!e.deltaX && !e.deltaY) return;
    const m = maxScroll();
    const atX = (e.deltaX < 0 && wrap.scrollLeft <= 0) || (e.deltaX > 0 && wrap.scrollLeft >= m.x - 1);
    const atY = (e.deltaY < 0 && wrap.scrollTop <= 0) || (e.deltaY > 0 && wrap.scrollTop >= m.y - 1);
    if (atX && atY) return;          // 已经到头：让页面接着滚
    e.stopPropagation();
  }, { passive: false });

  // 滚动即视为手动操作：之后容器尺寸变化不再把视图拉回默认位置
  wrap.addEventListener('scroll', () => {
    if (bgDrag) return;              // 拖动过程中不算「用户手动滚过」
    st.autoFit = false;
    st.home = false;
    apply();   // 只刷新「是否放大」状态与百分比文字，不动滚动位置
  }, { passive: true });

  // 拖动平移：必须「按住左键后移动超过阈值」才算拖动，
  // 单击不会挪动图（图上还有可点击的消息/节点）。拖动只改滚动量，
  // 所以鼠标、触屏、触控板三种输入最终看到的是同一份滚动状态。
  const DRAG_START = 4;   // px：超过这个距离才进入拖动
  let pressing = false, bgDrag = false, lastX = 0, lastY = 0, downX = 0, downY = 0, moved = 0, pid = null;
  wrap.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('.zoom-ui')) return;
    // 触屏/触控板单指交给浏览器原生滚动（CSS touch-action），鼠标准备自己接管
    if (e.pointerType === 'touch') return;
    pressing = true; bgDrag = false; moved = 0;
    lastX = downX = e.clientX; lastY = downY = e.clientY;
    pid = e.pointerId;
  });
  wrap.addEventListener('pointermove', e => {
    if (!pressing) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    if (!bgDrag) {
      if (Math.abs(e.clientX - downX) + Math.abs(e.clientY - downY) < DRAG_START) return;
      bgDrag = true;
      st.autoFit = false;
      st.home = false;
      wrap.classList.add('is-dragging');
      wrap.setPointerCapture && wrap.setPointerCapture(e.pointerId);
    }
    moved += Math.abs(dx) + Math.abs(dy);
    lastX = e.clientX; lastY = e.clientY;
    wrap.scrollLeft -= dx;
    wrap.scrollTop -= dy;
    wrap.classList.toggle('is-zoomed',
      Math.abs(st.scale - 1) > 0.01 || wrap.scrollTop > 0 || wrap.scrollLeft > 0);
  });
  const endDrag = () => {
    pressing = false;
    if (!bgDrag) return;
    bgDrag = false;
    wrap.classList.remove('is-dragging');
    if (wrap.hasPointerCapture && pid != null && wrap.hasPointerCapture(pid)) {
      try { wrap.releasePointerCapture(pid); } catch (_) {}
    }
    pid = null;
  };
  wrap.addEventListener('pointerup', endDrag);
  wrap.addEventListener('pointercancel', endDrag);
  wrap.addEventListener('pointerleave', endDrag);

  // 拖动后不要触发图上的点击（例如点时序消息跳步骤）
  wrap.addEventListener('click', e => {
    if (moved > 6) { e.stopPropagation(); e.preventDefault(); moved = 0; }
  }, true);

  // 双击放大，Shift+双击缩小
  wrap.addEventListener('dblclick', e => {
    if (e.target.closest('.zoom-ui')) return;
    e.preventDefault();
    zoomAt(e.shiftKey ? 1 / 1.6 : 1.6, e.clientX, e.clientY);
  });

  // 键盘：方向键/PageUp/PageDown/空格 走浏览器原生滚动；0 = 还原，+/− = 缩放
  wrap.addEventListener('keydown', e => {
    st.autoFit = false;
    st.home = false;
    if (e.key === '0') { reset(); e.preventDefault(); }
    if (e.key === '+' || e.key === '=') { zoomAt(1.25); e.preventDefault(); }
    if (e.key === '-' || e.key === '_') { zoomAt(1 / 1.25); e.preventDefault(); }
  });
  wrap.setAttribute('tabindex', '0');

  // 容器尺寸变化（窗口缩放/切标签）时：默认态重新贴合；手动缩放态只重算可滚范围
  if (window.ResizeObserver) {
    new ResizeObserver(() => {
      if (bgDrag) return;
      if (st.home) { toHome(); return; }
      apply();
    }).observe(wrap);
  }

  zoomers.push({ st, reset, fit: fitAll, hide: toHome });
  // 默认「适应宽度」：图横向铺满画布，纵向超出就滚（不再让原始尺寸撑破容器）
  toHome();
}


/* ------------------------------ file tree */
/* ------------------------------ file tree */
const FOLDER_ICO = '<svg class="ico" viewBox="0 0 16 16"><path d="M1.5 4.2c0-.6.5-1.1 1.1-1.1h3l1.3 1.5h6.5c.6 0 1.1.5 1.1 1.1v6.1c0 .6-.5 1.1-1.1 1.1H2.6c-.6 0-1.1-.5-1.1-1.1z" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>';
const FILE_ICO = '<svg class="ico" viewBox="0 0 16 16"><path d="M4 1.8h5l3 3v8.4c0 .5-.4.9-.9.9H4c-.5 0-.9-.4-.9-.9V2.7c0-.5.4-.9.9-.9z" fill="none" stroke="currentColor" stroke-width="1.1"/><path d="M9 1.8v3h3" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>';
const collapsed = new Set();
let fileSel = null;

function filesSummary() {
  const s = P.fileStats || {};
  $('#files-summary').textContent =
    `${s.files} 个文件 / ${(s.lines || 0).toLocaleString()} 行 · 深挖范围 ${s.inScope} 个 · 含逐行函数 ${s.p0Files} 个`;
}

function fileMatches(node, q, onlyHit) {
  if (!q && !onlyHit) return true;
  if (node.type === 'file') {
    const hit = (node.steps || []).length || (node.p0 || []).length || (node.deep || []).length;
    if (onlyHit && !hit) return false;
    return !q || node.path.toLowerCase().includes(q);
  }
  return node.children.some(c => fileMatches(c, q, onlyHit));
}

function renderTree() {
  const q = ($('#files-search').value || '').trim().toLowerCase();
  const onlyHit = $('#files-only-hit').checked;
  const box = $('#file-tree');
  box.innerHTML = '';
  const root = P.fileTree;
  const walk = (node, depth) => {
    if (!fileMatches(node, q, onlyHit)) return null;
    const el = document.createElement('div');
    el.className = 'tnode ' + (node.type === 'dir' ? 'dir' : 'file');
    const path = node.path || (node.type === 'dir' ? node.name : '');
    if (collapsed.has(path)) el.classList.add('collapsed');
    if (fileSel === path) el.classList.add('sel');
    const row = document.createElement('div');
    row.className = 'row';
    const caret = node.type === 'dir' ? (collapsed.has(path) ? '▸' : '▾') : '';
    const badges = [];
    if (node.type === 'file') {
      if ((node.p0Count || 0) > 0) badges.push(`<span class="badge-mini p0">逐行 ${node.p0Count}</span>`);
      const hits = (node.steps || []).length + (node.deep || []).length;
      if (hits) badges.push(`<span class="badge-mini hit">涉及 ${hits} 处</span>`);
      if (!node.inScope) badges.push('<span class="badge-mini">仅引用</span>');
    }
    row.innerHTML = `<span class="caret">${caret}</span>${node.type === 'dir' ? FOLDER_ICO : FILE_ICO}` +
      `<span class="nm">${esc(node.name || '')}</span>` +
      `<span class="meta">${node.type === 'dir'
        ? `涉及 ${node.files} / 共 ${node.dirTotal || node.files} 个文件 · ${node.lines.toLocaleString()} 行`
        : `${node.lines} 行`}</span>` +
      badges.join('');
    el.appendChild(row);
    if (node.type === 'file') {
      row.addEventListener('click', () => {
        fileSel = path;
        document.querySelectorAll('.tnode.sel').forEach(n => n.classList.remove('sel'));
        el.classList.add('sel');
        renderFileDetail(node);
      });
    } else {
      row.addEventListener('click', () => {
        if (collapsed.has(path)) collapsed.delete(path); else collapsed.add(path);
        renderTree();
      });
    }
    if (node.type === 'dir' && node.children.length) {
      const kids = document.createElement('div');
      kids.className = 'children';
      node.children.forEach(c => {
        const k = walk(c, depth + 1);
        if (k) kids.appendChild(k);
      });
      el.appendChild(kids);
    }
    return el;
  };
  const rootEl = walk(root, 0);
  if (rootEl) box.appendChild(rootEl);
}

function renderFileDetail(node) {
  const box = $('#file-detail');
  const steps = (node.steps || []).map(n => P.steps.find(s => s.num === n)).filter(Boolean);
  const deeps = (node.deep || []).map(id => P.steps.find(s => s.id === id)).filter(Boolean);
  const meths = (P.methods || []).filter(m => m.file === node.path).slice(0, 10);
  box.innerHTML =
    `<h3>${esc(node.name)}</h3><div class="fp">${esc(node.path)}</div>` +
    `<dl>` +
    `<dt>规模</dt><dd>${node.lines} 行 · ${node.methods || 0} 个方法（清单口径）${node.inScope ? ' · 属于深挖范围' : ' · 仅被引用'}</dd>` +
    `<dt>直接引用的步骤（${steps.length}）</dt><dd><div class="chip-list">` +
      steps.map(s => `<span class="stepchip" data-step="${s.id}">${s.num} ${esc(s.title)}</span>`).join('') + '</div></dd>' +
    `<dt>精读 walk 里提到（${deeps.length}）</dt><dd><div class="chip-list">` +
      deeps.map(s => `<span class="stepchip" data-step="${s.id}">${s.num} ${esc(s.title)}</span>`).join('') + '</div></dd>' +
    ((node.p0 || []).length ? `<dt>逐行函数</dt><dd><div class="chip-list">` +
      node.p0.map(id => `<span class="stepchip" data-p0="${esc(id)}">${esc(id)}</span>`).join('') + '</div></dd>' : '') +
    `<dt>主要方法（前 ${meths.length}，按行数）</dt><dd>` +
      meths.map(m => `<div class="meth"><b>${esc(m.name)}()</b> · ${m.start}–${m.end} · ${m.lines} 行</div>`).join('') +
      (meths.length ? '' : '<span class="hint">该文件不在方法清单的扫描范围（不在 scope 里）</span>') + '</dd>' +
    `</dl>`;
  box.querySelectorAll('[data-step]').forEach(n =>
    n.addEventListener('click', () => {
      const s = P.steps.find(x => x.id === n.dataset.step);
      setTab('deep');
      selectStep(s.id);
    }));
  box.querySelectorAll('[data-p0]').forEach(n =>
    n.addEventListener('click', () => { setTab('code'); selectP0(n.dataset.p0); }));
}

function findFileNode(node, path) {
  if (node.type === 'file') return node.path === path ? node : null;
  for (const c of node.children) {
    const r = findFileNode(c, path);
    if (r) return r;
  }
  return null;
}

function selectFileByPath(path) {
  const node = findFileNode(P.fileTree, path);
  if (!node) return false;
  fileSel = path;
  renderTree();
  renderFileDetail(node);
  return true;
}

function initFiles() {
  filesSummary();
  renderTree();
  $('#files-search').addEventListener('input', renderTree);
  $('#files-only-hit').addEventListener('change', renderTree);
  $('#files-expand').addEventListener('click', () => { collapsed.clear(); renderTree(); });
  $('#files-collapse').addEventListener('click', () => {
    const walk = (n) => {
      if (n.type === 'dir') { collapsed.add(n.path || n.name); n.children.forEach(walk); }
    };
    walk(P.fileTree);
    renderTree();
  });
}

/* ------------------------------ inventory */
const cardOf = (m) => (P.cards || []).find(c =>
  c.file === m.file && (c.fn.endsWith('.' + m.name) || Math.abs(c.line - m.start) < 6));

function renderInventory() {
  const s = P.stats;
  const pct = (100 * s.coveredMethodLoc / Math.max(s.methodLoc, 1)).toFixed(1);
  $('#inv-summary').textContent =
    `${s.methods} 个方法 / ${s.methodLoc.toLocaleString()} 行方法体 · 逐行 ${s.coveredMethods} 个 / ${s.coveredMethodLoc} 行（${pct}%）`;

  const files = [...new Set(P.methods.map(m => m.fileBase))].sort();
  const sel = $('#inv-file');
  if (!sel.dataset.init) {
    sel.innerHTML = '<option value="all">全部文件</option>' +
      files.map(f => `<option value="${f}">${f}</option>`).join('');
    sel.dataset.init = '1';
    sel.addEventListener('change', renderRows);
    $('#inv-status').addEventListener('change', renderRows);
    $('#inv-search').addEventListener('input', renderRows);
  }
  renderRows();
}

function renderRows() {
  const file = $('#inv-file').value || 'all';
  const status = $('#inv-status').value || 'all';
  const q = ($('#inv-search').value || '').trim().toLowerCase();
  let rows = P.methods.filter(m =>
    (file === 'all' || m.fileBase === file) &&
    (status === 'all' || m.status === status) &&
    (!q || m.name.toLowerCase().includes(q) || m.fileBase.toLowerCase().includes(q)));
  const shown = rows.slice(0, 400);
  const html = ['<thead><tr><th>方法</th><th>所在文件</th><th>行范围</th><th>行数</th><th>状态</th><th class="act-hd">操作</th></tr></thead><tbody>'];
  shown.forEach((m, i) => {
    const b = m.status === 'covered' ? '<span class="badge covered">逐行</span>'
      : m.status === 'partial' ? '<span class="badge partial">部分</span>'
      : '<span class="badge uncovered">未逐行</span>';
    // 只有「逐行已覆盖」的方法才有逐行注释可跳；其余只给卡片/详情
    const act = m.status === 'covered'
      ? `<button type="button" class="go-code" data-i="${i}">逐行 →</button>`
      : `<button type="button" class="go-card" data-i="${i}">详情</button>`;
    html.push(`<tr class="row" data-i="${i}"><td><span class="fn">${esc(m.name)}()</span></td>` +
      `<td><span class="fl">${esc(m.fileBase)}</span></td>` +
      `<td><span class="rg">${m.start}–${m.end}</span></td>` +
      `<td><span class="rg">${m.lines}</span></td><td>${b}</td>` +
      `<td class="act">${act}</td></tr>`);
  });
  html.push('</tbody>');
  const table = $('#inv-table');
  table.innerHTML = html.join('');
  $('#inv-count').textContent = `${rows.length} 条` + (rows.length > 400 ? '（显示前 400）' : '');
  // 行点击仅用于查看详情；跳转「代码逐行」只由右侧「逐行 →」按钮触发
  table.querySelectorAll('tr.row').forEach(tr => {
    tr.addEventListener('click', () => toggleMethodCard(shown[+tr.dataset.i], tr));
  });
  table.querySelectorAll('button.go-code').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const m = shown[+btn.dataset.i];
      setTab('code');
      selectP0(m.owner, { keepScroll: true });
    });
  });
  table.querySelectorAll('button.go-card').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const tr = btn.closest('tr');
      toggleMethodCard(shown[+btn.dataset.i], tr);
    });
  });
}

function toggleMethodCard(m, tr) {
  const prev = tr.nextElementSibling;
  if (prev && prev.classList.contains('card-row')) { prev.remove(); return; }
  if (m.status === 'covered' && !cardOf(m)) {
    // 已逐行但没卡片：给一条提示，指引用右侧「逐行 →」按钮
    const row = document.createElement('tr');
    row.className = 'card-row';
    const cell = document.createElement('td');
    cell.colSpan = 6;
    cell.innerHTML = `<div class="card-box"><div class="wide"><span class="k">签名</span>${esc(m.title)}</div>` +
      `<div class="wide" style="color:var(--tx-3)">该函数已逐行注释，点右侧「逐行 →」查看。</div></div>`;
    row.appendChild(cell);
    tr.after(row);
    return;
  }
  renderMethodCard(m, tr);
}

function renderMethodCard(m, tr) {
  const c = cardOf(m);
  const row = document.createElement('tr');
  row.className = 'card-row';
  const cell = document.createElement('td');
  cell.colSpan = 6;
  cell.innerHTML = c
    ? `<div class="card-box">
         <div><span class="k">线程</span><b>${esc(c.thread)}</b></div>
         <div><span class="k">锁</span><b>${esc(c.lock)}</b></div>
         <div><span class="k">规模</span><b>${c.size} 行</b></div>
         <div><span class="k">性质</span><b>函数级卡片</b></div>
         <div class="wide"><span class="k">职责</span>${esc(c.purpose)}</div>
         <div class="wide"><span class="k">风险</span>${esc(c.risk)}</div>
       </div>`
    : `<div class="card-box"><div class="wide"><span class="k">签名</span>${esc(m.title)}</div>
       <div class="wide" style="color:var(--tx-3)">该函数尚未逐行注释；它已在清单中可见，按需可补。</div></div>`;
  row.appendChild(cell);
  tr.after(row);
}

/* ------------------------------ risk */
function renderRisk() {
  const rows = P.pitfalls.map(p =>
    `<tr><td>${esc(p.case)}</td><td>${esc(p.behavior)}</td><td><code>${esc(p.ref)}</code></td></tr>`);
  $('#risk-table').innerHTML =
    `<thead><tr><th>场景</th><th>实际行为</th><th>证据</th></tr></thead><tbody>${rows.join('')}</tbody>`;
}

/* ------------------------------ selection */
function selectStep(id, opts = {}) {
  state.step = id;
  document.querySelectorAll('.step').forEach(n => n.classList.toggle('is-on', n.dataset.step === id));
  document.querySelectorAll('#diagram-seq .msg').forEach(g =>
    g.classList.toggle('is-on', g.dataset.step === id));
  renderStepCard();
  const s = P.steps.find(x => x.id === id);
  if (s && s.p0 && !opts.keepTab && !opts.silent) {
    setTab('code');
    selectP0(s.p0, { keepScroll: true });
  } else if (s && s.p0 && opts.keepTab) {
    // 已经切到 code，只换函数
    if (state.tab === 'code' && state.p0 !== s.p0) selectP0(s.p0, { keepScroll: true });
  }
  if (state.tab === 'deep') renderDeep();
  if (opts.scrollRail !== false) {
    const n = document.querySelector(`.step[data-step="${id}"]`);
    if (n) n.scrollIntoView({ block: 'nearest' });
  }
  history.replaceState(null, '', '#' + id);
}

// 整块滚动的视图：面板不被 flex 压扁，视图自身吃掉剩余高度并滚动
// 整块滚动的视图：只有「降级与坑」（单一长表格）。
// 精读改为视图内固定、正文卡片自身滚动（见 app.css #view-deep 规则）。
const SCROLL_VIEWS = new Set(['risk']);

function setTab(name) {
  state.tab = name;
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('is-on', t.dataset.tab === name));
  document.querySelectorAll('.view').forEach(v => {
    v.classList.toggle('is-on', v.id === 'view-' + name);
    v.classList.toggle('view-scroll', SCROLL_VIEWS.has(v.id.slice(5)));
  });
  if (name === 'code') renderCode();
  if (name === 'deep') renderDeep();
  // 刚显示的视图要等布局落定才有正确尺寸：图按容器重新贴合
  relayoutDiagrams();
}

/* ------------------------------ boot */
function boot() {
  initTheme();
  initRail();
  renderHeader();
  renderRail();
  renderChunks();
  renderOverview();
  renderArch();
  renderDiagrams();
  renderRisk();
  renderInventory();
  initFiles();
  renderChips();
  renderCode();
  renderScenario();
  renderGlossary();

  document.querySelectorAll('.tab').forEach(t =>
    t.addEventListener('click', () => setTab(t.dataset.tab)));
  $('#deep-prev').addEventListener('click', () => deepGo(-1));
  $('#deep-next').addEventListener('click', () => deepGo(1));
  document.addEventListener('keydown', (e) => {
    if (state.tab !== 'deep') return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.key === 'j' || e.key === 'ArrowRight') { e.preventDefault(); deepGo(1); }
    if (e.key === 'k' || e.key === 'ArrowLeft') { e.preventDefault(); deepGo(-1); }
  });
  $('#code-search').addEventListener('input', applyFilters);
  $('#only-notes').addEventListener('change', applyFilters);

  let hash = (location.hash || '').replace('#', '');
  // 与标签栏顺序保持一致：先把整体与拓扑看完，再看清单与文件，最后进精读与逐行
  const TABS = ['overview', 'arch', 'seq', 'cls', 'flow', 'files', 'methods', 'deep', 'code', 'risk'];
  // 旧链接兼容：架构图原先挂在 panorama 页里
  if (hash === 'overview-arch') hash = 'arch';
  if (TABS.includes(hash)) {
    setTab(hash);
    selectStep(P.steps[0].id, { silent: true, scrollRail: false });
    return;
  }
  if (hash.startsWith('files:')) {
    setTab('files');
    selectStep(P.steps[0].id, { silent: true, scrollRail: false });
    const ok = selectFileByPath(decodeURIComponent(hash.slice(6)));
    if (!ok) setTab('files');
    return;
  }
  if (hash && P.steps.some(s => s.id === hash)) {
    setTab(hash === 's00' ? 'deep' : (P.steps.find(x => x.id === hash).deep ? 'deep' : 'code'));
    selectStep(hash);
  } else if (hash.startsWith('p0-')) {
    setTab('code');
    selectP0(hash);
  } else {
    selectStep(P.steps[0].id, { silent: true, scrollRail: false });
  }
}

function renderChunks() {
  // 预留：分块渲染（当前 code 最多数百行，直接渲染）
}

boot();
