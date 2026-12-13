/* Walks the page's text, converts imperial measurements, and can undo it all. */
(function () {
  'use strict';
  if (window.__imperialToMetricLoaded) return;
  window.__imperialToMetricLoaded = true;

  const ext = typeof browser !== 'undefined' ? browser : chrome;
  const C = globalThis.ImperialToMetric;
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'CODE', 'PRE', 'SVG', 'MATH', 'TITLE']);
  const DEFAULTS = { enabled: true, mode: 'both', compactTables: true, marks: true, hoverImperial: true, hoverMetric: true, prefs: {}, decimals: {}, disabledSites: [], enabledSites: [] };

  let enabled = false;
  // mode: 'both' = imperial (metric), 'replace' = metric only, 'imperial' = page text untouched
  let opts = { mode: 'both', prefs: {} };
  // table columns: unit in the header, bare numbers in the cells
  let tableOpts = { mode: 'replace', prefs: {}, compact: true };
  // text node -> { orig, out, unit }. Text is edited in place (no inserted
  // elements) so pages built with React and similar keep working.
  const state = new WeakMap();
  // inline style changes made to widen table columns, so they can be undone
  let styled = [];
  // element -> the tooltip text we put on it
  const tips = new WeakMap();
  // tables whose cells got longer text this pass: table -> cells
  let widenQueue = new Map();
  let observer = null;
  const pending = new Set();
  let timer = null;

  const skipEl = (el) => SKIP.has(el.nodeName.toUpperCase()) || el.isContentEditable;

  function insideSkipped(node) {
    for (let el = node.parentElement; el; el = el.parentElement) if (skipEl(el)) return true;
    return false;
  }

  function textNodes(rootEl) {
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => n.nodeType === Node.TEXT_NODE
        ? NodeFilter.FILTER_ACCEPT
        : (skipEl(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP),
    });
    const list = [];
    while (walker.nextNode()) list.push(walker.currentNode);
    return list;
  }

  function setNode(node, out, unit) {
    state.set(node, { orig: node.data, out, unit });
    if (node.data !== out) node.data = out;
  }

  // true while the node shows a conversion of ours
  function isDone(node) {
    const s = state.get(node);
    return !!s && !s.idle && node.data === s.out;
  }

  const HAS_NUM = /[\d\u00bc-\u00be\u2150-\u215e]/;

  // --- text that one line of the page splits over several elements ---
  // e.g. 1<sup>1</sup>/<sub>2</sub>" : five text nodes, one measurement

  let displayCache = new Map();

  function isInline(el) {
    let v = displayCache.get(el);
    if (v === undefined) {
      const d = getComputedStyle(el).display;
      v = d.startsWith('inline') || d === 'contents';
      displayCache.set(el, v);
    }
    return v;
  }

  // nearest ancestor that starts its own line or box
  function blockOf(node) {
    let el = node.parentElement;
    while (el && el !== document.body && isInline(el)) el = el.parentElement;
    return el;
  }

  // runs of text nodes inside a block that read as continuous text
  function segments(block) {
    const segs = [];
    let cur = [];
    const cut = () => { if (cur.length) segs.push(cur); cur = []; };
    const walk = (el) => {
      for (const n of el.childNodes) {
        if (n.nodeType === Node.TEXT_NODE) cur.push(n);
        else if (n.nodeType !== Node.ELEMENT_NODE) continue;
        else if (n.nodeName !== 'BR' && !skipEl(n) && isInline(n)) walk(n);
        else cut();
      }
    };
    walk(block);
    cut();
    return segs;
  }

  function revert(node) {
    const s = state.get(node);
    if (!s) return;
    if (node.data === s.out && s.out !== s.orig) node.data = s.orig;
    if (s.tipEl && tips.get(s.tipEl) === s.tipEl.title) {
      s.tipEl.removeAttribute('title');
      tips.delete(s.tipEl);
    }
    state.delete(node);
  }

  // Hover text for a converted value, e.g. "50 in.-lbs. = 5.649 N·m". Several
  // values under one element share a tooltip, one per line. A tooltip the page
  // set itself is left alone.
  function addTip(node, el, line) {
    if (!el) return;
    const mine = tips.get(el);
    if (mine === undefined ? el.hasAttribute('title') : el.title !== mine) return;
    let text = line;
    if (mine) {
      const lines = mine.split('\n');
      if (lines.includes(line) || lines.length >= 15) text = mine;
      else text = mine + '\n' + line;
    }
    el.title = text;
    tips.set(el, text);
    const s = state.get(node);
    if (s) s.tipEl = el;
  }

  // smallest element holding both text nodes, so a tooltip covers a value
  // that is split over several elements (whole number, numerator, ...)
  function commonElement(x, y) {
    if (x === y) return x.parentElement;
    const range = document.createRange();
    range.setStart(x, 0);
    range.setEnd(y, y.data.length);
    const c = range.commonAncestorContainer;
    return c.nodeType === Node.ELEMENT_NODE ? c : c.parentElement;
  }

  function processSegment(nodes, o) {
    if (nodes.length > 60) { nodes.forEach((n) => processSegment([n], o)); return; }
    // nothing to do while every node still shows what we left there
    if (nodes.every((n) => { const s = state.get(n); return s && n.data === s.out; })) return;
    nodes.forEach(revert);

    // join the pieces, remembering where each one starts
    let joined = '';
    const off = [];
    for (const n of nodes) {
      if (/\d$/.test(joined) && /^\d/.test(n.data)) joined += C.JOIN;
      off.push(joined.length);
      joined += n.data;
    }
    const len = nodes.map((n) => n.data.length);
    const out = nodes.map((n) => n.data);
    const edits = joined.length <= 4000 && HAS_NUM.test(joined) ? C.findMatches(joined, o) : [];
    const tipLines = [];
    for (let k = edits.length - 1; k >= 0; k--) {
      const e = edits[k];
      if (e.start === e.end) {
        // insertion: goes at the end of the piece the measurement finishes in
        let i = nodes.length - 1;
        while (i > 0 && !(off[i] < e.start && e.start <= off[i] + len[i])) i--;
        const p = Math.min(Math.max(e.start - off[i], 0), len[i]);
        out[i] = out[i].slice(0, p) + e.text + out[i].slice(p);
        tipLines.push([i, e]);
        continue;
      }
      const a = off.findIndex((o, i) => o <= e.start && e.start < o + len[i]);
      const b = off.findIndex((o, i) => o < e.end && e.end <= o + len[i]);
      if (a < 0 || b < a) continue;
      if (a === b) {
        out[a] = out[a].slice(0, e.start - off[a]) + e.text + out[a].slice(e.end - off[a]);
      } else {
        out[b] = out[b].slice(e.end - off[b]);
        for (let i = a + 1; i < b; i++) out[i] = '';
        out[a] = out[a].slice(0, e.start - off[a]) + e.text;
      }
      tipLines.push([a, e]);
    }
    nodes.forEach((n, i) => {
      if (out[i] !== n.data) {
        // longer text in a table cell may need a wider column
        const cell = o.mode === 'both' && n.parentElement && n.parentElement.closest('td,th');
        const table = cell && cell.closest('table');
        if (table) {
          if (!widenQueue.has(table)) widenQueue.set(table, new Set());
          widenQueue.get(table).add(cell);
        }
        setNode(n, out[i]);
      } else {
        state.set(n, { orig: n.data, out: n.data, idle: true });
      }
    });
    // the tooltip shows whichever side is not on the page
    if (o.tip) {
      for (const [, e] of tipLines.reverse()) {
        const a = off.findIndex((p, i) => p <= e.from && e.from < p + len[i]);
        const b = off.findIndex((p, i) => p < e.end && e.end <= p + len[i]);
        if (a < 0 || b < 0) continue;
        addTip(nodes[a], commonElement(nodes[a], nodes[b]), o.tip === 'src' ? e.src.split(C.JOIN).join(' ').trim() : e.conv);
      }
    }
  }

  // --- tables: the unit is in the column header, the cells hold bare numbers ---

  function headerUnit(cell) {
    for (const node of textNodes(cell)) {
      const s = state.get(node);
      if (s && !s.idle && node.data === s.out) {
        if (s.unit !== undefined) return { unit: s.unit, src: s.src, name: s.name };
        continue;
      }
      const h = C.convertHeader(node.data, tableOpts);
      if (h) {
        revert(node);
        setNode(node, h.out, h.unit);
        Object.assign(state.get(node), { src: h.src, name: h.name });
        if (tableOpts.tip) addTip(node, cell, tableOpts.tip === 'src' ? h.src : h.name);
        return h;
      }
    }
    return undefined;
  }

  function setStyle(el, prop, value) {
    if (el.style.getPropertyValue(prop) === value) return;
    styled.push({ el, prop, value: el.style.getPropertyValue(prop), priority: el.style.getPropertyPriority(prop) });
    el.style.setProperty(prop, value, 'important');
  }

  // With "original and metric" in table cells the text gets longer than the
  // page's fixed column widths allow. Let the columns size to their content.
  function widen(table, cells) {
    setStyle(table, 'table-layout', 'auto');
    const tight = [];
    for (const cell of cells) {
      for (const node of textNodes(cell)) {
        for (let el = node.parentElement; el && el !== table; el = el.parentElement) {
          if (el.scrollWidth > el.clientWidth + 1) tight.push(el);
          if (el === cell) break;
        }
      }
    }
    for (const el of tight) {
      setStyle(el, 'min-width', 'max-content');
      setStyle(el, 'max-width', 'none');
    }
  }

  const BARE = /^[\s\d.,\/−–to-]+$/i;

  function processTable(table) {
    const rows = table.rows;
    if (!rows || !rows.length || rows.length > 3000) return;
    const heads = [];
    const cells = [];
    for (const row of rows) {
      const inHead = row.parentNode && row.parentNode.nodeName === 'THEAD';
      for (const cell of row.cells) {
        if (inHead || cell.nodeName === 'TH') heads.push(cell);
        else if (cell.colSpan === 1) cells.push(cell);
      }
    }
    // 1. headers that carry a unit ("Cap., lbf")
    const cols = [];
    for (const cell of heads) {
      const h = headerUnit(cell);
      if (h) cols.push({ cell, unit: h.unit, src: h.src, name: h.name });
    }
    if (!cols.length) return;
    // 2. cells holding only a number that we have not converted yet
    const todo = [];
    for (const cell of cells) {
      const nodes = textNodes(cell).filter((n) => n.data.trim());
      if (nodes.length === 1 && BARE.test(nodes[0].data) && !isDone(nodes[0])) todo.push({ cell, node: nodes[0] });
    }
    if (!todo.length) return;
    const changed = cols.map((c) => c.cell);
    // 3. measure everything, then write. A cell belongs to the header it sits
    //    under on screen, which holds up when the markup's column counts do not.
    for (const c of cols) {
      const r = c.cell.getBoundingClientRect();
      c.left = r.left;
      c.right = r.right;
    }
    for (const t of todo) {
      const r = t.cell.getBoundingClientRect();
      t.x = r.width ? (r.left + r.right) / 2 : NaN;
    }
    for (const t of todo) {
      let col;
      for (const c of cols) if (c.right > c.left && t.x >= c.left && t.x <= c.right) col = c;
      if (!col) continue;
      const r = C.convertBare(t.node.data, col.unit, tableOpts);
      if (r === null) continue;
      const orig = t.node.data.trim();
      revert(t.node);
      setNode(t.node, r.out);
      if (tableOpts.tip) addTip(t.node, t.cell, tableOpts.tip === 'src' ? `${orig} ${col.src}` : `${r.conv} ${col.name}`);
      changed.push(t.cell);
    }
    if (!tableOpts.compact && changed.length > cols.length) {
      if (!widenQueue.has(table)) widenQueue.set(table, new Set());
      for (const c of changed) widenQueue.get(table).add(c);
    }
  }

  // --- whole-subtree processing ---

  function processRoot(node, tables, blocks) {
    if (!node.isConnected) return;
    let texts;
    if (node.nodeType === Node.TEXT_NODE) {
      if (insideSkipped(node)) return;
      texts = [node];
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      if (skipEl(node) || insideSkipped(node)) return;
      texts = textNodes(node);
      for (const tb of node.querySelectorAll('table')) tables.add(tb);
    } else {
      return;
    }
    for (const t of texts) {
      const block = blockOf(t);
      if (block) blocks.add(block);
    }
    const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    const tb = el && el.closest('table');
    if (tb) tables.add(tb);
  }

  function flush() {
    timer = null;
    const nodes = [...pending];
    pending.clear();
    if (!enabled) return;
    const tables = new Set();
    const blocks = new Set();
    displayCache = new Map();
    for (const n of nodes) processRoot(n, tables, blocks);
    widenQueue = new Map();
    for (const block of blocks) {
      // with "metric only in tables" ticked, everything inside a table is metric only
      const o = tableOpts.mode !== opts.mode && block.closest('table') ? tableOpts : opts;
      for (const seg of segments(block)) processSegment(seg, o);
    }
    for (const tb of tables) processTable(tb);
    for (const [table, cells] of widenQueue) widen(table, [...cells]);
  }

  function queue(node) {
    pending.add(node);
    if (!timer) timer = setTimeout(flush, 120);
  }

  function restoreAll() {
    if (!document.body) return;
    for (const n of textNodes(document.body)) {
      revert(n);
    }
  }

  function start() {
    if (!document.body) return;
    queue(document.body);
    observer = new MutationObserver((records) => {
      for (const rec of records) {
        if (rec.type === 'characterData') queue(rec.target);
        else for (const n of rec.addedNodes) queue(n);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function stop() {
    if (observer) observer.disconnect();
    observer = null;
    pending.clear();
    restoreAll();
    for (const s of styled.reverse()) s.el.style.setProperty(s.prop, s.value, s.priority);
    styled = [];
  }

  // The site a frame belongs to: the address of the tab's own page where
  // that can be read, otherwise the frame's own address.
  function siteOf() {
    try { return window.top.location.hostname; } catch (e) { return location.hostname; }
  }

  // Sites are off unless switched on in the popup; McMaster-Carr is on
  // unless switched off there.
  function siteOn(settings, host) {
    const off = Array.isArray(settings.disabledSites) ? settings.disabledSites : [];
    const on = Array.isArray(settings.enabledSites) ? settings.enabledSites : [];
    if (off.includes(host)) return false;
    return on.includes(host) || /(^|\.)mcmaster\.com$/i.test(host);
  }

  function apply(settings) {
    if (enabled) stop();
    // off everywhere, or switched off for this site in the popup
    enabled = !!settings.enabled && siteOn(settings, siteOf());
    // tell the toolbar button, so its badge shows OFF on this tab
    if (window === window.top && ext.runtime && ext.runtime.sendMessage) {
      try {
        const sent = ext.runtime.sendMessage({ type: 'state', active: enabled });
        if (sent && sent.catch) sent.catch(() => {});
      } catch (e) { /* extension reloaded */ }
    }
    // The tooltip shows the side that is not on the page: imperial when the
    // page shows metric, metric when the page shows imperial, none when both.
    const make = (mode) => ({
      mode,
      prefs: settings.prefs || {},
      decimals: settings.decimals || {},
      marks: settings.marks !== false,
      tip: mode === 'replace' ? (settings.hoverImperial !== false ? 'src' : null)
        : mode === 'imperial' ? (settings.hoverMetric !== false ? 'conv' : null)
        : null,
    });
    opts = make(settings.mode);
    // "metric only in all tables" overrides "show metric and imperial" inside tables
    tableOpts = make(settings.mode === 'both' && settings.compactTables ? 'replace' : settings.mode);
    tableOpts.compact = tableOpts.mode !== 'both';
    if (enabled) start();
  }

  const load = () => ext.storage.local.get(DEFAULTS).then(apply, () => {});
  ext.storage.onChanged.addListener((changes, area) => { if (area === 'local') load(); });
  load();
})();
