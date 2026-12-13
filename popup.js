'use strict';

const ext = typeof browser !== 'undefined' ? browser : chrome;
const DEFAULTS = { enabled: true, mode: 'both', compactTables: true, marks: true, hoverImperial: true, hoverMetric: true, prefs: {}, decimals: {}, disabledSites: [], enabledSites: [] };
const cats = globalThis.ImperialToMetric.categories;

if (ext.runtime && ext.runtime.getManifest) {
  document.getElementById('version').textContent = 'v' + ext.runtime.getManifest().version;
}

const enabledBox = document.getElementById('enabled');
const unitsBox = document.getElementById('units');
const compactBox = document.getElementById('compact');
const marksBox = document.getElementById('marks');
const hoverImperialBox = document.getElementById('hoverImperial');
const hoverMetricBox = document.getElementById('hoverMetric');
const siteRow = document.getElementById('siteRow');
const siteBox = document.getElementById('siteOn');
let site = '';
let disabledSites = [];
let enabledSites = [];
const selects = {};
const decimalBoxes = {};
let prefs = {};
let decimals = {};

for (const cat of cats) {
  const row = document.createElement('div');
  row.className = 'row';
  const name = document.createElement('span');
  name.textContent = cat.label;
  const sel = document.createElement('select');
  if (cat.auto) sel.add(new Option('Auto', 'auto'));
  for (const u of cat.options) sel.add(new Option(u, u));
  sel.add(new Option("Don't convert", 'off'));
  sel.addEventListener('change', () => {
    prefs = Object.assign({}, prefs, { [cat.key]: sel.value });
    ext.storage.local.set({ prefs });
  });
  sel.setAttribute('aria-label', cat.label + ' unit');
  selects[cat.key] = sel;

  // decimal places for this kind of unit; blank = automatic
  const dec = document.createElement('input');
  dec.type = 'number';
  dec.min = '0';
  dec.max = '6';
  dec.step = '1';
  dec.placeholder = 'auto';
  dec.title = 'Decimal places (blank = automatic)';
  dec.setAttribute('aria-label', cat.label + ' decimal places');
  dec.addEventListener('input', () => {
    const next = Object.assign({}, decimals);
    const n = Math.round(Number(dec.value));
    if (dec.value.trim() === '' || !Number.isFinite(n)) delete next[cat.key];
    else next[cat.key] = Math.min(6, Math.max(0, n));
    decimals = next;
    ext.storage.local.set({ decimals });
  });
  decimalBoxes[cat.key] = dec;

  const controls = document.createElement('span');
  controls.className = 'controls';
  controls.append(sel, dec);
  row.append(name, controls);
  unitsBox.append(row);
}

function show(s) {
  prefs = s.prefs || {};
  decimals = s.decimals || {};
  for (const cat of cats) {
    const d = decimals[cat.key];
    decimalBoxes[cat.key].value = Number.isInteger(d) ? String(d) : '';
  }
  enabledBox.checked = s.enabled;
  disabledSites = Array.isArray(s.disabledSites) ? s.disabledSites : [];
  enabledSites = Array.isArray(s.enabledSites) ? s.enabledSites : [];
  showSite();
  compactBox.checked = s.compactTables;
  marksBox.checked = s.marks !== false;
  hoverImperialBox.checked = s.hoverImperial !== false;
  hoverMetricBox.checked = s.hoverMetric !== false;
  // the tables box only matters when both units are shown
  compactBox.disabled = s.mode !== 'both';
  compactBox.parentElement.classList.toggle('dim', s.mode !== 'both');
  document.body.classList.toggle('off', !s.enabled);
  for (const r of document.querySelectorAll('input[name=mode]')) r.checked = r.value === s.mode;
  for (const cat of cats) {
    const fallback = cat.auto ? 'auto' : cat.options[0];
    const want = prefs[cat.key];
    selects[cat.key].value = want === 'off' || want === 'auto' || cat.options.includes(want) ? want : fallback;
    if (!selects[cat.key].value) selects[cat.key].value = fallback;
  }
}

// --- this site only ---

function showSite() {
  if (!site) return;
  // off unless switched on here; McMaster-Carr is on unless switched off
  const on = !disabledSites.includes(site) &&
    (enabledSites.includes(site) || /(^|\.)mcmaster\.com$/i.test(site));
  siteBox.checked = on;
  document.body.classList.toggle('siteoff', !on);
}

siteBox.addEventListener('change', () => {
  const off = disabledSites.filter((h) => h !== site);
  const on = enabledSites.filter((h) => h !== site);
  disabledSites = siteBox.checked ? off : off.concat(site);
  enabledSites = siteBox.checked ? on.concat(site) : on;
  showSite();
  ext.storage.local.set({ disabledSites, enabledSites });
});

// which site is the popup open on?
if (ext.tabs && ext.tabs.query) {
  ext.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
    let host = '';
    try {
      const url = new URL(tabs[0].url);
      if (url.protocol === 'http:' || url.protocol === 'https:') host = url.hostname;
    } catch (e) { /* no address available for this tab */ }
    if (!host) return;
    site = host;
    document.getElementById('siteName').textContent = host;
    siteRow.hidden = false;
    showSite();
  }, () => {});
}

enabledBox.addEventListener('change', () => {
  document.body.classList.toggle('off', !enabledBox.checked);
  ext.storage.local.set({ enabled: enabledBox.checked });
});

compactBox.addEventListener('change', () => ext.storage.local.set({ compactTables: compactBox.checked }));
marksBox.addEventListener('change', () => ext.storage.local.set({ marks: marksBox.checked }));
hoverImperialBox.addEventListener('change', () => ext.storage.local.set({ hoverImperial: hoverImperialBox.checked }));
hoverMetricBox.addEventListener('change', () => ext.storage.local.set({ hoverMetric: hoverMetricBox.checked }));

for (const r of document.querySelectorAll('input[name=mode]')) {
  r.addEventListener('change', () => ext.storage.local.set({ mode: r.value }).then(() => ext.storage.local.get(DEFAULTS)).then(show));
}

document.getElementById('reset').addEventListener('click', () => {
  ext.storage.local.set({ prefs: {}, decimals: {} }).then(() => ext.storage.local.get(DEFAULTS).then(show));
});

ext.storage.local.get(DEFAULTS).then(show);
