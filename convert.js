/* Imperial -> metric conversion engine. No DOM access; works on plain strings. */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------------
  // Output units the user can pick from, per category.
  // Each value is the multiplier from the category's base unit.
  // `auto: true` adds an "Auto" choice that picks a sensible unit per
  // source unit (inches -> mm, feet -> m, ...).
  // ---------------------------------------------------------------------
  const CATS = {
    torque:   { label: 'Torque', units: { 'N·m': 1, 'N·cm': 100, 'N·mm': 1000, 'mN·m': 1000, 'kgf·cm': 10.1971621, 'kgf·m': 0.101971621 } },
    length:   { label: 'Length (in, ft, yd)', auto: true, units: { 'mm': 1000, 'cm': 100, 'm': 1 } },
    distance: { label: 'Distance (miles)', units: { 'km': 0.001, 'm': 1 } },
    mass:     { label: 'Weight (oz, lb)', auto: true, units: { 'g': 1000, 'kg': 1 } },
    force:    { label: 'Force (lbf)', units: { 'N': 1, 'kN': 0.001, 'kgf': 0.101971621 } },
    pressure: { label: 'Pressure (psi)', units: { 'bar': 0.01, 'kPa': 1, 'MPa': 0.001 } },
    temp:     { label: 'Temperature', units: { '°C': (c) => c, 'K': (c) => c + 273.15 } },
    area:     { label: 'Area', auto: true, units: { 'mm²': 1e6, 'cm²': 1e4, 'm²': 1 } },
    volume:   { label: 'Volume', auto: true, units: { 'mL': 1000, 'cm³': 1000, 'L': 1, 'm³': 0.001 } },
    speed:    { label: 'Speed', auto: true, units: { 'm/s': 1, 'km/h': 3.6, 'm/min': 60, 'mm/s': 1000, 'mm/min': 60000 } },
    flow:     { label: 'Flow', auto: true, units: { 'L/min': 1, 'L/s': 1 / 60, 'L/h': 60, 'm³/h': 0.06, 'm³/min': 0.001 } },
    power:    { label: 'Power', auto: true, units: { 'W': 1, 'kW': 0.001 } },
    energy:   { label: 'Energy (BTU)', units: { 'kJ': 1, 'J': 1000, 'Wh': 1 / 3.6 } },
    density:  { label: 'Density', auto: true, units: { 'kg/m³': 1, 'g/cm³': 0.001 } },
    linear:   { label: 'Weight per length', units: { 'kg/m': 1, 'g/m': 1000 } },
    rate:     { label: 'Spring rate (lb/in)', units: { 'N/mm': 1, 'N/m': 1000, 'kgf/mm': 0.101971621 } },
  };

  const IN = '(?:inches|inch|in)';
  const FT = '(?:feet|foot|ft)';
  const LB = '(?:pounds?|lbf|lbs?)';
  const OZ = '(?:ounces?|ozf|oz)';
  const DASH = '[-\\u2010\\u2011\\u00b7*\\u22c5\\u2022]';
  // separator inside compound units: "in.-lbs.", "in*lbf", "in·lbf", "in lbf"
  const SEP = `\\.?(?:\\s?${DASH}\\s?|\\s)`;
  // same, but a bare space is not enough ("5 lbs in total" is not torque)
  const SEPH = `\\.?\\s?${DASH}\\s?`;
  const PER = '\\.?\\s?(?:\\/|per\\s)\\s?';
  const CU = '(?:cu\\.?|cubic)\\s?';
  const SQ = '(?:sq\\.?|square)\\s?';
  const P2 = '\\.?\\s?(?:\\u00b2|\\^2)';
  const P3 = '\\.?\\s?(?:\\u00b3|\\^3)';
  const MIN = '(?:minute|min)';
  const SEC = '(?:second|sec|s)';
  const HR = '(?:hour|hr|h)';
  // bare "in" must not be the preposition ("5 in stock")
  const IN_BARE = 'in(?!\\.?\\s+(?!(?:x|to|and|or|by|long|wide|high|thick|tall|deep|dia|diameter|od|id|lg|wd|ht)\\b)[a-z])';
  const F2C = (f) => (f - 32) * 5 / 9;

  // [pattern, category, factor to the category's base unit, unit used for "Auto", options]
  //   options.hdr = pattern used in table headers (null = never)
  //   options.sym = pattern ends in a symbol, so no word-boundary check
  const UNITS = [
    // torque (base N·m)
    [`${IN}${SEP}${LB}|${LB}${SEPH}${IN}`, 'torque', 0.112984829, 'N·m'],
    [`${FT}${SEP}${LB}|${LB}${SEPH}${FT}`, 'torque', 1.35581795, 'N·m'],
    [`${IN}${SEP}${OZ}|${OZ}${SEPH}${IN}`, 'torque', 0.00706155183, 'N·m'],
    // density (kg/m³), weight per length (kg/m), spring rate (N/mm)
    [`${LB}${PER}${CU}${FT}|${LB}${PER}${FT}${P3}`, 'density', 16.0184634, 'kg/m³'],
    [`${LB}${PER}${CU}${IN}|${LB}${PER}${IN}${P3}`, 'density', 27679.9047, 'g/cm³'],
    [`${LB}${PER}${FT}`, 'linear', 1.48816394, 'kg/m'],
    [`${LB}${PER}${IN}`, 'rate', 0.175126835, 'N/mm'],
    // pressure (kPa)
    [`psi[ag]?|${LB}${PER}${SQ}${IN}|${LB}${PER}${IN}${P2}`, 'pressure', 6.89475729, 'bar'],
    // flow (L/min)
    [`gpm|gal(?:lons?)?${PER}${MIN}`, 'flow', 3.78541178, 'L/min'],
    [`gph|gal(?:lons?)?${PER}${HR}`, 'flow', 3.78541178 / 60, 'L/h'],
    [`s?cfm|${CU}${FT}${PER}${MIN}|${FT}${P3}${PER}${MIN}`, 'flow', 28.3168466, 'm³/h'],
    // speed (m/s)
    [`fpm|${FT}${PER}${MIN}`, 'speed', 0.00508, 'm/min'],
    [`fps|${FT}${PER}${SEC}`, 'speed', 0.3048, 'm/s'],
    [`ips|${IN}${PER}${SEC}`, 'speed', 0.0254, 'mm/s'],
    [`ipm|${IN}${PER}${MIN}`, 'speed', 0.0254 / 60, 'mm/min'],
    ['mph|miles?\\sper\\shour', 'speed', 0.44704, 'km/h'],
    // power (W), energy (kJ)
    [`btuh|btu${PER}${HR}`, 'power', 0.29307107, 'W'],
    ['btus?', 'energy', 1.05505585, 'kJ'],
    ['horsepower|hp', 'power', 745.699872, 'kW'],
    // area (m²)
    [`${SQ}${IN}|${IN}${P2}`, 'area', 0.00064516, 'cm²'],
    [`${SQ}${FT}|${FT}${P2}`, 'area', 0.09290304, 'm²'],
    // volume (L)
    [`${CU}${IN}|${IN}${P3}`, 'volume', 0.016387064, 'cm³'],
    [`${CU}${FT}|${FT}${P3}`, 'volume', 28.3168466, 'L'],
    [`fl\\.?\\s?${OZ}|fluid\\s${OZ}`, 'volume', 0.0295735296, 'mL'],
    ['gallons?|gals?', 'volume', 3.78541178, 'L'],
    ['quarts?|qts?', 'volume', 0.946352946, 'L'],
    // force (N), mass (kg)
    ['lbf', 'force', 4.44822162, 'N'],
    ['pounds?|lbs?', 'mass', 0.45359237, 'kg'],
    ['ounces?|oz', 'mass', 0.0283495231, 'g'],
    // length (m), distance (m)
    [`inches|inch|in\\.|${IN_BARE}`, 'length', 0.0254, 'mm', { hdr: 'inches|inch|in\\.' }],
    ['feet|foot|ft', 'length', 0.3048, 'm'],
    ['yards?|yds?', 'length', 0.9144, 'm'],
    ['miles?|mi\\.', 'distance', 1609.344, 'km'],
    // temperature (°C)
    ['(?:\\u00b0|\\u00ba|deg(?:rees?)?\\.?)\\s?F(?:ahrenheit)?', 'temp', F2C, '°C'],
    ['\\u2109', 'temp', F2C, '°C', { sym: true }],
    // inch mark: 1/4" (but not thread callouts like 1/4"-20)
    ['(?:["\\u2033\\u201d]|\'\')(?!\\s?-\\s?\\d)', 'length', 0.0254, 'mm', { sym: true, hdr: null, mark: true }],
    // foot mark: 10' (but not 5's, the '90s, or 5'30)
    ['[\'\\u2032\\u2019](?![\\w\'\\u2032\\u2019"\\u2033\\u201d])', 'length', 0.3048, 'm', { sym: true, hdr: null, mark: true, foot: true }],
  ].map(([pat, cat, conv, auto, opt]) => Object.assign({ pat, cat, conv, auto }, opt || {}));

  const FOOT = UNITS.find((u) => u.pat === 'feet|foot|ft');

  const TAIL = '(?![a-z0-9_])(?!\\.?\\s?\\/\\s?[a-z])';
  const alt = (useHdr) => UNITS.map((u, i) => {
    const p = useHdr && u.hdr !== undefined ? u.hdr : u.pat;
    if (p === null) return null;
    return `(?<u${i}>(?:${p})${u.sym ? '' : TAIL})`;
  }).filter(Boolean).join('|');

  // Marker the page script puts between two digits that sit in separate page
  // elements, as in 1<sup>1</sup>/<sub>2</sub>. It reads as the gap in "1 1/2".
  const JOIN = '\ue000';
  const FR = '[\\/\\u2044\\u2215]';              // slash, fraction slash, division slash
  const GAP = '[ \\u00a0\\ue000]';
  const VF = '[\\u00bc-\\u00be\\u2150-\\u215e]'; // single-character fractions such as ½
  const NUM = `(?:\\d+(?:${GAP}|-)\\d+${FR}\\d+|\\d+${FR}\\d+|(?:\\d+${GAP}?)?${VF}|(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?|\\.\\d+)`;
  const VULGAR = {
    '\u00bc': 1 / 4, '\u00bd': 1 / 2, '\u00be': 3 / 4, '\u2150': 1 / 7, '\u2151': 1 / 9, '\u2152': 1 / 10,
    '\u2153': 1 / 3, '\u2154': 2 / 3, '\u2155': 1 / 5, '\u2156': 2 / 5, '\u2157': 3 / 5, '\u2158': 4 / 5,
    '\u2159': 1 / 6, '\u215a': 5 / 6, '\u215b': 1 / 8, '\u215c': 3 / 8, '\u215d': 5 / 8, '\u215e': 7 / 8,
  };
  const SIGN = '[-\\u2212]?';
  const LSEP = '(?:to|x|\\u00d7|-|\\u2013|\\u2014|and|or)';
  const LIST = `(?:(?:\\s?\\u00b0)?\\s*${LSEP}\\s*${SIGN}${NUM})*`;

  // feet and inches written together: 5' 6", 5'-6 1/2", 5'6"
  const FTIN = `(?<ft>\\d+)\\s?['\\u2032\\u2019]\\s?-?\\s?(?<fin>${NUM})\\s?(?:["\\u2033\\u201d]|'')(?!\\s?-\\s?\\d)`;
  const MAIN_RE = new RegExp(
    `(?<![\\w.,\\/\\u2044\\u2215\\ue000\\u00b0'\\u2032\\u2019])(?<!["\\u2033\\u201d]\\s?-)(?:${FTIN}|` +
    `(?<nums>(?:(?<!["\\u2033\\u201d]\\s?)[-\\u2212])?${NUM}${LIST})(?:\\s*|-)(?:${alt(false)}))`, 'gi');
  const HDR_RE = new RegExp(`(?<![\\w.])(?:${alt(true)})`, 'gi');
  const FIRST_RE = new RegExp(`^${SIGN}${NUM}`);
  const NEXT_RE = new RegExp(`(?:\\s?\\u00b0)?\\s*(${LSEP})\\s*(${SIGN}${NUM})`, 'yi');
  const BARE_RE = new RegExp(`^(\\s*)(${SIGN}${NUM}(?:\\s*(?:to|-|\\u2013)\\s*${SIGN}${NUM})?)(\\s*)$`, 'i');
  const METRIC_AHEAD = /^\s*[(\[]?\s*[-−]?[\d.,]+\s*(?:mm|cm|m|km|kg|g|N|kPa|MPa|bar|L|mL|kW|W|°\s?C)\b/;
  const OPEN_QUOTE = /(?:^|[\s(\[])['\u2018][^\s'\u2019][^'\u2019]*$/;
  const isDash = (s) => /^[-–—]$/.test(s);

  function parseNum(s) {
    s = s.replace(/,/g, '').replace(/[\u2044\u2215]/g, '/').replace(/[\u00a0\ue000]/g, ' ');
    let sign = 1;
    if (/^[-−]/.test(s)) { sign = -1; s = s.slice(1); }
    const v = /^(?:(\d+) ?)?([\u00bc-\u00be\u2150-\u215e])$/.exec(s);
    if (v) return sign * ((v[1] ? +v[1] : 0) + VULGAR[v[2]]);
    const m = /^(?:(\d+)[ -])?(\d+)\/(\d+)$/.exec(s);
    if (m) {
      if (+m[3] === 0) return NaN;
      return sign * ((m[1] ? +m[1] : 0) + m[2] / m[3]);
    }
    return sign * parseFloat(s);
  }

  // "10 to 50", "2 x 4", "1 1/2" -> values, separators, and where the last number starts
  function parseList(str) {
    const first = FIRST_RE.exec(str);
    if (!first) return null;
    const vals = [parseNum(first[0])];
    const seps = [];
    let lastStart = 0;
    NEXT_RE.lastIndex = first[0].length;
    let m;
    while ((m = NEXT_RE.exec(str))) {
      seps.push(m[1].toLowerCase());
      vals.push(parseNum(m[2]));
      lastStart = m.index + m[0].length - m[2].length;
    }
    if (vals.some(Number.isNaN)) return null;
    const dashes = seps.filter(isDash).length;
    // "8-32 x 1/2" is a thread size plus a length, and "32-8" is not a range:
    // in those cases only the number touching the unit is a measurement
    const lastOnly = dashes > 0 && (dashes !== seps.length || vals.length !== 2 || vals[0] >= vals[1]);
    return { vals, seps, lastStart, lastOnly };
  }

  // dec = decimal places the user asked for; otherwise 4 significant figures
  function fmt(v, temp, dec) {
    if (dec !== undefined) {
      const s = v.toFixed(dec);
      return Number(s) === 0 ? (0).toFixed(dec) : s;
    }
    if (temp) return String(Math.round(v * 10) / 10 + 0);
    const a = Math.abs(v);
    if (a >= 10000) return Math.round(v).toLocaleString('en-US');
    if (a >= 1000) return String(Math.round(v));
    return String(Number(v.toPrecision(4)));
  }

  /** The output unit name for a source unit, given the user's preferences. */
  function targetOf(unit, prefs) {
    const want = prefs && prefs[unit.cat];
    return want && want !== 'auto' && want in CATS[unit.cat].units ? want : unit.auto;
  }

  /** True when the user chose "Don't convert" for this unit's category. */
  const isOff = (unit, prefs) => !!prefs && prefs[unit.cat] === 'off';

  function convertValues(vals, seps, unit, opts, withUnit) {
    const prefs = opts && opts.prefs;
    const want = opts && opts.decimals ? opts.decimals[unit.cat] : undefined;
    const dec = Number.isInteger(want) && want >= 0 && want <= 10 ? want : undefined;
    const name = targetOf(unit, prefs);
    const scale = CATS[unit.cat].units[name];
    const out = vals.map((v) => {
      const base = typeof unit.conv === 'function' ? unit.conv(v) : v * unit.conv;
      return typeof scale === 'function' ? scale(base) : base * scale;
    });
    const temp = unit.cat === 'temp';
    const neg = out.some((v) => v < 0);
    let s = fmt(out[0], temp, dec);
    for (let i = 1; i < out.length; i++) {
      const sep = seps[i - 1];
      s += (isDash(sep) ? (neg ? ' to ' : '–') : ` ${sep} `) + fmt(out[i], temp, dec);
    }
    return withUnit ? `${s} ${name}` : s;
  }

  function unitOf(match) {
    for (let i = 0; i < UNITS.length; i++) if (match.groups['u' + i] !== undefined) return i;
    return -1;
  }

  /**
   * Convert every "number + imperial unit" in a string.
   * opts = { mode: 'both' | 'replace' | 'imperial' (text left as it is), prefs: { category: unitName | 'auto' | 'off' },
   *          marks: false to leave the ' and " marks alone,
   *          decimals: { category: places } (unset = 4 significant figures) }
   * Returns the edits to make, in order: [{ start, end, text }] means "replace
   * text[start, end) with this" (start === end is an insertion). Each edit also
   * carries the measurement as written (src), where it starts (from) and its
   * metric value (conv).
   */
  function findMatches(text, opts) {
    const mode = opts && opts.mode;
    const prefs = opts && opts.prefs;
    const marks = !(opts && opts.marks === false);
    MAIN_RE.lastIndex = 0;
    const edits = [];
    let m;
    while ((m = MAIN_RE.exec(text))) {
      let end = m.index + m[0].length;
      let conv;
      let keep = 0;
      if (m.groups.ft !== undefined) {
        // 12 or more "inches" means it is not a length (5'30" is a time)
        const inches = parseNum(m.groups.fin);
        if (!marks || isOff(FOOT, prefs) || !(inches < 12)) continue;
        if (METRIC_AHEAD.test(text.slice(end))) continue;
        conv = convertValues([+m.groups.ft + inches / 12], [], FOOT, opts, true);
      } else {
        const unit = UNITS[unitOf(m)];
        const list = parseList(m.groups.nums);
        if (!list || isOff(unit, prefs) || (unit.mark && !marks)) continue;
        // 'take 5' is a closing quote, not five feet
        if (unit.foot && OPEN_QUOTE.test(text.slice(0, m.index))) continue;
        // keep an abbreviation's trailing period with the unit, unless it ends a sentence
        if (!unit.sym && text[end] === '.' && !/^\.\s+[A-Z]/.test(text.slice(end, end + 4))) end++;
        if (METRIC_AHEAD.test(text.slice(end))) continue;
        const vals = list.lastOnly ? list.vals.slice(-1) : list.vals;
        const seps = list.lastOnly ? [] : list.seps;
        conv = convertValues(vals, seps, unit, opts, true);
        keep = list.lastOnly ? list.lastStart : 0;
      }
      const src = text.slice(m.index + keep, end);
      edits.push(mode === 'replace'
        ? { start: m.index + keep, end, text: conv, src, conv, from: m.index + keep }
        : { start: end, end, text: mode === 'imperial' ? '' : ` (${conv})`, src, conv, from: m.index + keep });
      MAIN_RE.lastIndex = end;
    }
    return edits;
  }

  /** Convert every "number + imperial unit" in a string. Returns null if nothing changed. */
  function convertText(text, opts) {
    const edits = findMatches(text, opts);
    if (!edits.length) return null;
    let out = '';
    let pos = 0;
    for (const e of edits) {
      out += text.slice(pos, e.start) + e.text;
      pos = e.end;
    }
    return out + text.slice(pos);
  }

  /**
   * Table header such as "Torque, in.-lbs." (a unit with no number).
   * Returns { out, unit, src, name } or null (src = the unit as written,
   * name = the metric unit). Only fires when exactly one unit is present.
   */
  function convertHeader(text, opts) {
    if (text.length > 80) return null;
    HDR_RE.lastIndex = 0;
    const m = HDR_RE.exec(text);
    if (!m || HDR_RE.exec(text)) return null;
    const idx = unitOf(m);
    if (isOff(UNITS[idx], opts && opts.prefs)) return null;
    let end = m.index + m[0].length;
    if (text[end] === '.') end++;
    const name = targetOf(UNITS[idx], opts && opts.prefs);
    const mode = opts && opts.mode;
    const out = text.slice(0, m.index) +
      (mode === 'replace' ? name : text.slice(m.index, end) + (mode === 'imperial' ? '' : ` (${name})`)) + text.slice(end);
    return { out, unit: idx, src: text.slice(m.index, end), name };
  }

  /**
   * A cell holding only a number (or range), under a header that carries the unit.
   * Returns { out, conv } or null.
   */
  function convertBare(text, unitIdx, opts) {
    const m = BARE_RE.exec(text);
    if (!m) return null;
    const list = parseList(m[2]);
    if (!list || list.lastOnly) return null;
    const conv = convertValues(list.vals, list.seps, UNITS[unitIdx], opts, false);
    const mode = opts && opts.mode;
    if (mode === 'imperial') return { out: text, conv };
    return { out: m[1] + (mode === 'replace' ? conv : `${m[2]} (${conv})`) + m[3], conv };
  }

  /** Category list for the settings UI. */
  const categories = Object.keys(CATS).map((key) => ({
    key,
    label: CATS[key].label,
    auto: !!CATS[key].auto,
    options: Object.keys(CATS[key].units),
  }));

  const api = { convertText, findMatches, convertHeader, convertBare, categories, JOIN };
  root.ImperialToMetric = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
