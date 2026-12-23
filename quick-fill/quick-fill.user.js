// ==UserScript==
// @name         快速填充 Quick Fill（MD3）
// @namespace    quick-fill-md3
// @version      1.2.1
// @description  自定义快捷键与填充内容，在任何页面的输入框中一键填入常用文本。设置面板遵循 Material Design 3 规范。
// @author       quick-fill
// @license      MIT
// @homepageURL  https://github.com/maomao0532/chrome-plugins/tree/main/quick-fill
// @downloadURL  https://raw.githubusercontent.com/maomao0532/chrome-plugins/main/quick-fill/quick-fill.user.js
// @updateURL    https://raw.githubusercontent.com/maomao0532/chrome-plugins/main/quick-fill/quick-fill.user.js
// @match        *://*/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_setClipboard
// @grant        GM_registerMenuCommand
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';

  /* =====================================================================
   * 快速填充 Quick Fill · Material Design 3
   *
   * 使用说明
   *  - Alt+K 打开设置面板、Alt+J 快速选择要填充的内容（均可修改）
   *  - 在面板中添加「填充项」：名称 / 内容 / 快捷键 / 填充方式 / 可选的目标输入框
   *  - 在任意页面聚焦输入框，按下填充项的快捷键即可一键填入
   *  - 未聚焦输入框时回退到上一次聚焦的输入框；仍找不到则复制到剪贴板
   *  - 画布类应用（在线表格、在线文档等）：先把焦点放到目标位置（如点选单元格）再按快捷键，
   *    脚本会通过浏览器原生输入通道写入，或向应用发送粘贴事件
   *  - 某个网站上无效时：点浏览器工具栏的油猴图标 → 「诊断：快捷键无效时点这里」，
   *    再按一次快捷键，诊断信息会自动复制到剪贴板
   *  - 模板变量：内容中写 {{date}}、{{time}}、{{weekday}} 等可在填充时插入当前日期时间；
   *    写法 {{变量名:格式|偏移}}，如 {{date:YYYY年M月D日|+7d}}。也可在「通用设置 → 自定义变量」中
   *    定义自己的变量（如 {{name}}），并在内容中引用
   * ===================================================================== */

  /* ---------- 1. 常量与工具 ---------- */
  const VERSION = '1.2.1';
  const TAG = 'quick-fill-root';
  const IS_TOP = (() => { try { return window.top === window; } catch (_) { return false; } })();
  const IS_MAC = /Mac|iPhone|iPad|iPod/.test(navigator.platform || '');
  const REDUCED = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const MOD_ORDER = ['ctrl', 'alt', 'shift', 'meta'];
  const MOD_LABEL = IS_MAC
    ? { ctrl: '⌃', alt: '⌥', shift: '⇧', meta: '⌘' }
    : { ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', meta: 'Win' };
  const KEY_NAMES = {
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
    Space: 'Space', Enter: 'Enter', NumpadEnter: 'Enter', Tab: 'Tab', Escape: 'Esc',
    Backspace: 'Backspace', Delete: 'Del', Insert: 'Ins', Home: 'Home', End: 'End',
    PageUp: 'PgUp', PageDown: 'PgDn', Backquote: '`', Minus: '-', Equal: '=',
    BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'",
    Comma: ',', Period: '.', Slash: '/', NumpadAdd: '+', NumpadSubtract: '−',
    NumpadMultiply: '*', NumpadDivide: '/', NumpadDecimal: '.',
  };
  const FILL_MODES = [['replace', '替换'], ['cursor', '光标处插入'], ['append', '末尾追加']];
  const THEME_OPTIONS = [['auto', '跟随系统'], ['light', '浅色'], ['dark', '深色']];
  const NON_TEXT_INPUTS = ['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'];
  const LS_PREFIX = 'quickfill.md3.';
  const DEFAULT_KEY_PANEL = { c: 'KeyK', m: ['alt'], k: 'k' };
  const DEFAULT_KEY_PICKER = { c: 'KeyJ', m: ['alt'], k: 'j' };
  const DEFAULT_SETTINGS = {
    enabled: true, showFab: true, notify: true, theme: 'auto',
    panelKey: DEFAULT_KEY_PANEL, pickerKey: DEFAULT_KEY_PICKER, fabPos: null, variables: [],
  };

  let uidCounter = 0;
  const uid = () => Date.now().toString(36) + (uidCounter++).toString(36) + Math.random().toString(36).slice(2, 6);
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

  /* ---------- 2. 存储 ---------- */
  const GM_OK = typeof GM_getValue === 'function' && typeof GM_setValue === 'function';
  function rawGet(key) {
    try { return GM_OK ? GM_getValue(key, null) : localStorage.getItem(LS_PREFIX + key); } catch (_) { return null; }
  }
  function rawSet(key, val) {
    try {
      if (GM_OK) GM_setValue(key, val); else localStorage.setItem(LS_PREFIX + key, val);
    } catch (e) { console.warn('[QuickFill] 写入存储失败', e); }
  }
  function parse(raw, fallback) {
    if (raw == null) return fallback;
    try {
      const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return v == null ? fallback : v;
    } catch (_) { return fallback; }
  }

  /* ---------- 3. 数据模型 ---------- */
  function normKey(k) {
    if (!k || typeof k !== 'object' || typeof k.c !== 'string' || !k.c) return null;
    const m = MOD_ORDER.filter((x) => Array.isArray(k.m) && k.m.includes(x));
    if (!m.includes('ctrl') && !m.includes('alt') && !m.includes('meta')) return null;
    return { c: k.c, m, k: typeof k.k === 'string' ? k.k : '' };
  }
  function normSnippet(s) {
    if (!s || typeof s !== 'object' || typeof s.content !== 'string' || !s.content) return null;
    const name = typeof s.name === 'string' && s.name.trim()
      ? s.name.trim()
      : (s.content.split('\n')[0].trim().slice(0, 20) || '未命名');
    return {
      id: typeof s.id === 'string' && s.id ? s.id : uid(),
      name,
      content: s.content,
      key: normKey(s.key),
      mode: FILL_MODES.some(([v]) => v === s.mode) ? s.mode : 'replace',
      selector: typeof s.selector === 'string' ? s.selector.trim() : '',
    };
  }
  function normSettings(s) {
    const o = Object.assign({}, DEFAULT_SETTINGS, s && typeof s === 'object' ? s : {});
    return {
      enabled: !!o.enabled,
      showFab: !!o.showFab,
      notify: !!o.notify,
      theme: THEME_OPTIONS.some(([v]) => v === o.theme) ? o.theme : 'auto',
      panelKey: o.panelKey === null ? null : (normKey(o.panelKey) || DEFAULT_KEY_PANEL),
      pickerKey: o.pickerKey === null ? null : (normKey(o.pickerKey) || DEFAULT_KEY_PICKER),
      fabPos: o.fabPos && Number.isFinite(o.fabPos.x) && Number.isFinite(o.fabPos.y) ? { x: o.fabPos.x, y: o.fabPos.y } : null,
      // 自定义模板变量：[{ name, value }]
      variables: Array.isArray(o.variables) ? o.variables
        .filter((v) => v && typeof v === 'object' && typeof v.name === 'string' && v.name && typeof v.value === 'string')
        .map((v) => ({ name: v.name, value: v.value })) : [],
    };
  }

  const state = {
    snippets: [], settings: normSettings(null),
    open: false, view: 'list', editId: null, draft: null, search: '',
    lastEditable: null, picker: null, dialog: null, opener: null, picking: false, fabEl: null, lastFill: '', diag: false,
    varsForm: { name: '', value: '', editing: null }, varsReturn: 'general',
  };
  let recorder = null, host = null, root = null, suppressClick = false, lastSync = 0, snackTimer = 0, snackEl = null;
  const cache = { snippets: undefined, settings: undefined };

  /** 从存储重新读取（用于多标签页 / 多 iframe 同步） */
  function reloadData() {
    const rs = rawGet('snippets');
    if (rs !== cache.snippets) {
      cache.snippets = rs;
      state.snippets = (parse(rs, []) || []).map(normSnippet).filter(Boolean);
    }
    const rt = rawGet('settings');
    if (rt !== cache.settings) {
      cache.settings = rt;
      state.settings = normSettings(parse(rt, null));
      applySettings();
    }
  }
  function persist() {
    // 原地规范化，保持引用不变（设置视图持有该对象）
    Object.assign(state.settings, normSettings(state.settings));
    const rs = JSON.stringify(state.snippets), rt = JSON.stringify(state.settings);
    cache.snippets = rs; cache.settings = rt;
    rawSet('snippets', rs); rawSet('settings', rt);
    applySettings();
  }
  function applySettings() {
    if (!host) return;
    const t = state.settings.theme;
    if (t === 'auto') host.removeAttribute('data-theme'); else host.setAttribute('data-theme', t);
    buildFab();
  }

  /* ---------- 4. 快捷键工具 ---------- */
  function codeFromKey(key) {
    if (!key) return '';
    if (key.length === 1) {
      const ch = key.toUpperCase();
      if (ch >= 'A' && ch <= 'Z') return 'Key' + ch;
      if (ch >= '0' && ch <= '9') return 'Digit' + ch;
    }
    return key;
  }
  function mainKeyLabel(combo) {
    const c = combo.c;
    if (/^Key[A-Z]$/.test(c)) return c.slice(3);
    if (/^Digit\d$/.test(c)) return c.slice(5);
    if (/^Numpad\d$/.test(c)) return 'Num ' + c.slice(6);
    return KEY_NAMES[c] || c || (combo.k && combo.k.length === 1 ? combo.k.toUpperCase() : '') || '?';
  }
  /** 快捷键的各段文本，例如 ['Alt', 'K'] */
  function keyParts(combo) {
    return MOD_ORDER.filter((m) => combo.m.includes(m)).map((m) => MOD_LABEL[m]).concat(mainKeyLabel(combo));
  }
  function keyLabel(combo) {
    return combo ? keyParts(combo).join(IS_MAC ? '' : '+') : '';
  }
  function keycaps(combo) {
    return keyParts(combo).map((p) => h('kbd', { class: 'keycap', text: p }));
  }
  function sameKey(a, b) {
    return !!a && !!b && a.c === b.c && MOD_ORDER.every((m) => a.m.includes(m) === b.m.includes(m));
  }
  function matchesKey(e, combo) {
    if (!combo) return false;
    const code = e.code || codeFromKey(e.key);
    if (code !== combo.c) return false;
    return MOD_ORDER.every((m) => !!e[m + 'Key'] === combo.m.includes(m));
  }
  function isModifierKey(e) {
    return /^(Control|Alt|Shift|Meta|OS|AltGraph)$/.test(e.key) || /^(Control|Alt|Shift|Meta|OS)(Left|Right)$/.test(e.code || '');
  }
  /** 与浏览器 / 系统常用快捷键冲突的组合键：返回提醒文案，否则返回空串 */
  function commonKeyWarning(combo) {
    if (!combo) return '';
    const m = combo.m, c = combo.c;
    const has = (x) => m.includes(x);
    const letter = /^(Key[A-Z]|Digit\d)$/.test(c);
    if (has('meta') && m.length === 1) return 'Win/⌘ + 按键 多为系统快捷键，可能无法生效';
    if (has('ctrl') && m.length === 1 && letter) return 'Ctrl + 字母/数字 多为浏览器快捷键，可能无法生效，建议改用 Alt';
    if (has('ctrl') && m.length === 1 && c === 'F5') return 'Ctrl+F5 是浏览器的强制刷新快捷键，可能无法生效';
    if (has('ctrl') && has('shift') && m.length === 2 && /^(KeyI|KeyJ|KeyC|KeyN|KeyT|KeyW|KeyR|KeyP|KeyQ|Delete)$/.test(c)) {
      return '该组合键是浏览器快捷键（开发者工具 / 新窗口 / 刷新等），可能无法生效';
    }
    if (has('alt') && m.length === 1 && /^(F4|ArrowLeft|ArrowRight|Home)$/.test(c)) return '该组合键是浏览器或系统快捷键，可能无法生效';
    return '';
  }

  /* ---------- 4b. 模板变量引擎 ---------- */
  // 语法：{{变量名[:格式][|偏移]}}
  //   {{date}}  {{date:YYYY年M月D日}}  {{datetime:YYYY-MM-DD HH:mm|+2h}}  {{date|+7d}}（一周后）
  //   偏移单位：y 年、M 月、w 周、d 天、h 小时、m 分钟、s 秒，可组合，如 +1M-1d
  //   格式：YYYY YY MM M DD D HH H mm m ss s dddd（星期五） ddd（周五） A a；[文字] 表示原样输出
  const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  const pad2 = (n) => String(n).padStart(2, '0');
  function applyOffset(d, offset) {
    const re = /([+-]?\d+)(y|M|w|d|h|m|s)/g;
    let m;
    while ((m = re.exec(String(offset || '')))) {
      const n = Number(m[1]);
      if (m[2] === 'y') d.setFullYear(d.getFullYear() + n);
      else if (m[2] === 'M') d.setMonth(d.getMonth() + n);
      else if (m[2] === 'w') d.setDate(d.getDate() + n * 7);
      else if (m[2] === 'd') d.setDate(d.getDate() + n);
      else if (m[2] === 'h') d.setHours(d.getHours() + n);
      else if (m[2] === 'm') d.setMinutes(d.getMinutes() + n);
      else if (m[2] === 's') d.setSeconds(d.getSeconds() + n);
    }
    return d;
  }
  function formatDate(d, fmt) {
    const map = {
      YYYY: String(d.getFullYear()), YY: pad2(d.getFullYear() % 100),
      MM: pad2(d.getMonth() + 1), M: String(d.getMonth() + 1), DD: pad2(d.getDate()), D: String(d.getDate()),
      HH: pad2(d.getHours()), H: String(d.getHours()), mm: pad2(d.getMinutes()), m: String(d.getMinutes()),
      ss: pad2(d.getSeconds()), s: String(d.getSeconds()),
      dddd: WEEKDAYS[d.getDay()], ddd: WEEKDAYS[d.getDay()].replace('星期', '周'),
      A: d.getHours() < 12 ? 'AM' : 'PM', a: d.getHours() < 12 ? 'am' : 'pm',
    };
    return String(fmt).replace(/\[([^\]]*)\]|YYYY|YY|dddd|ddd|MM|M|DD|D|HH|H|mm|m|ss|s|A|a/g, (t, lit) => (lit !== undefined ? lit : map[t]));
  }
  /** 基于"当前时间"的变量：参数为 "格式|偏移" */
  function dateVar(defaultFmt) {
    return (arg) => {
      const parts = String(arg || '').split('|');
      const d = applyOffset(new Date(), parts[1]);
      return formatDate(d, (parts[0] || '').trim() || defaultFmt);
    };
  }
  function isoWeek(d) {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return String(Math.ceil(((t - y0) / 86400000 + 1) / 7));
  }
  function uuid4() {
    const hex = '0123456789abcdef';
    let out = '';
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      for (let i = 0; i < 16; i++) {
        if (i === 6) bytes[i] = (bytes[i] & 15) | 64;
        if (i === 8) bytes[i] = (bytes[i] & 63) | 128;
        out += (i === 4 || i === 6 || i === 8 || i === 10 ? '-' : '') + hex[bytes[i] >> 4] + hex[bytes[i] & 15];
      }
      return out;
    }
    for (let i = 0; i < 36; i++) {
      if (i === 4 || i === 6 || i === 8 || i === 10) { out += '-'; continue; }
      let r = Math.floor(Math.random() * 16);
      if (i === 6) r = (r & 3) | 8;
      if (i === 8) r = (r & 3) | 8;
      out += hex[r];
    }
    return out;
  }
  /** 内置变量表。short 为 true 的会显示在编辑页的快捷标签中 */
  const BUILTIN_VARS = [
    { name: 'date', short: true, desc: '日期', fn: dateVar('YYYY-MM-DD') },
    { name: 'time', short: true, desc: '时间', fn: dateVar('HH:mm') },
    { name: 'datetime', short: true, desc: '日期和时间', fn: dateVar('YYYY-MM-DD HH:mm:ss') },
    { name: 'weekday', short: true, desc: '星期', fn: dateVar('dddd') },
    { name: 'year', short: true, desc: '年份', fn: dateVar('YYYY') },
    { name: 'month', short: true, desc: '月份（1-12）', fn: dateVar('M') },
    { name: 'day', short: true, desc: '日（1-31）', fn: dateVar('D') },
    { name: 'hour', desc: '小时（0-23）', fn: dateVar('H') },
    { name: 'minute', desc: '分钟（0-59）', fn: dateVar('m') },
    { name: 'second', desc: '秒（0-59）', fn: dateVar('s') },
    { name: 'week', desc: '年份中的第几周', fn: (arg) => isoWeek(applyOffset(new Date(), arg)) },
    { name: 'timestamp', desc: '时间戳（毫秒）', fn: (arg) => String(applyOffset(new Date(), arg).getTime()) },
    { name: 'uuid', desc: '随机 UUID', fn: () => uuid4() },
    { name: 'random', desc: '随机数字；冒号后可指定位数，默认 6 位', fn: (arg) => {
      const n = clamp(parseInt(arg, 10) || 6, 1, 16);
      let out = '';
      while (out.length < n) out += Math.floor(Math.random() * 10);
      return out;
    } },
  ];
  const BUILTIN_MAP = {};
  BUILTIN_VARS.forEach((b) => { BUILTIN_MAP[b.name] = b; });
  const VAR_RE = /\{\{([^{}]+)\}\}/g;
  const hasVars = (text) => /\{\{[^{}]+\}\}/.test(String(text));
  /**
   * 渲染模板：替换 {{变量}}。
   * 未知的变量原样保留；自定义变量可以引用其他变量，最多展开 8 层，遇到循环引用停止展开。
   */
  function renderTemplate(text, depth, stack) {
    depth = depth || 0;
    stack = stack || [];
    return String(text).replace(VAR_RE, (whole, expr) => {
      // 变量名[:格式][|偏移]，格式与偏移均可省略，如 {{date}}、{{date:YYYY年}}、{{date|+1d}}
      const m = /^([^\s:|]+)(?:\s*:\s*([^|]*))?(?:\s*\|\s*(.*))?$/.exec(expr.trim());
      if (!m) return whole;
      const name = m[1];
      const arg = (m[2] || '') + '|' + (m[3] || '');
      const b = BUILTIN_MAP[name];
      if (b) {
        try { return b.fn(arg); } catch (_) { return whole; }
      }
      const v = state.settings.variables.find((x) => x.name === name);
      if (!v) return whole;
      if (depth >= 8 || stack.indexOf(name) !== -1) return whole;
      return renderTemplate(v.value, depth + 1, stack.concat(name));
    });
  }

  /* ---------- 5. DOM 工具 ---------- */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'style') el.style.cssText = v;
        else if (k === 'text') el.textContent = v;
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'readOnly') el[k] = v;
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    appendKids(el, kids);
    return el;
  }
  function appendKids(el, kids) {
    for (const c of kids) {
      if (c == null || c === false || c === true) continue;
      if (Array.isArray(c)) appendKids(el, c);
      else el.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
    }
  }
  const ICONS = {
    add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
    close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
    edit: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34a.9959.9959 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
    delete: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
    chevron_right: 'M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
    input: 'M21 3.01H3c-1.1 0-2 .9-2 2V9h2V4.99h18v14.03H3V15H1v4.01c0 1.1.9 1.98 2 1.98h18c1.1 0 2-.88 2-1.98v-14c0-1.11-.9-2-2-2zM11 16l4-4-4-4v3H1v2h10v3z',
    settings: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
    arrow_back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
    check: 'M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
    info: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z',
    search: 'M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
    keyboard: 'M20 5H4c-1.1 0-1.99.9-1.99 2L2 17c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm-9 3h2v2h-2V8zm0 3h2v2h-2v-2zM8 8h2v2H8V8zm0 3h2v2H8v-2zm-1 2H5v-2h2v2zm0-3H5V8h2v2zm9 7H8v-2h8v2zm0-4h-2v-2h2v2zm0-3h-2V8h2v2zm3 3h-2v-2h2v2zm0-3h-2V8h2v2z',
    notes: 'M3 18h12v-2H3v2zM3 6v2h18V6H3zm0 7h18v-2H3v2z',
    error: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z',
    touch_app: 'M9 11.24V7.5C9 6.12 10.12 5 11.5 5S14 6.12 14 7.5v3.74c1.21-.81 2-2.18 2-3.74C16 5.01 13.99 3 11.5 3S7 5.01 7 7.5c0 1.56.79 2.93 2 3.74zm9.84 4.63l-4.54-2.26c-.17-.07-.35-.11-.54-.11H13v-6c0-.83-.67-1.5-1.5-1.5S10 6.67 10 7.5v10.74l-3.43-.72c-.08-.01-.15-.03-.24-.03-.31 0-.59.13-.79.33l-.79.8 4.94 4.94c.27.27.65.44 1.06.44h6.79c.75 0 1.33-.55 1.44-1.28l.75-5.27c.01-.07.02-.14.02-.2 0-.62-.38-1.16-.91-1.38z',
  };
  function icon(name, size = 24) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<path fill="currentColor" d="' + (ICONS[name] || '') + '"/>';
    return svg;
  }
  const iconButton = (name, label, onClick) => h('button', {
    class: 'icon-btn state', type: 'button', title: label, 'aria-label': label, onclick: onClick,
  }, icon(name));
  const button = (kind, label, onClick, iconName) => h('button', {
    class: 'btn btn-' + kind + ' state', type: 'button', onclick: onClick,
  }, iconName ? icon(iconName, 18) : null, h('span', { text: label }));

  /* ---------- 6. 样式（Material Design 3 令牌） ---------- */
  const LIGHT_TOKENS = [
    '--primary:#6750A4;--on-primary:#FFFFFF;--primary-container:#EADDFF;--on-primary-container:#21005D;',
    '--secondary:#625B71;--on-secondary:#FFFFFF;--secondary-container:#E8DEF8;--on-secondary-container:#1D192B;',
    '--tertiary:#7D5260;--on-tertiary:#FFFFFF;--tertiary-container:#FFD8E4;--on-tertiary-container:#31111D;',
    '--error:#B3261E;--on-error:#FFFFFF;--error-container:#F9DEDC;--on-error-container:#410E0B;',
    '--background:#FEF7FF;--on-background:#1D1B20;',
    '--surface:#FEF7FF;--on-surface:#1D1B20;--surface-variant:#E7E0EC;--on-surface-variant:#49454F;',
    '--surface-dim:#DED8E1;--surface-bright:#FEF7FF;',
    '--surface-container-lowest:#FFFFFF;--surface-container-low:#F7F2FA;--surface-container:#F3EDF7;',
    '--surface-container-high:#ECE6F0;--surface-container-highest:#E6E0E9;',
    '--inverse-surface:#322F35;--inverse-on-surface:#F5EFF7;--inverse-primary:#D0BCFF;',
    '--outline:#79747E;--outline-variant:#CAC4D0;--scrim:rgba(0,0,0,.32);color-scheme:light;',
  ].join('');
  const DARK_TOKENS = [
    '--primary:#D0BCFF;--on-primary:#381E72;--primary-container:#4F378B;--on-primary-container:#EADDFF;',
    '--secondary:#CCC2DC;--on-secondary:#332D41;--secondary-container:#4A4458;--on-secondary-container:#E8DEF8;',
    '--tertiary:#EFB8C8;--on-tertiary:#492532;--tertiary-container:#633B48;--on-tertiary-container:#FFD8E4;',
    '--error:#F2B8B5;--on-error:#601410;--error-container:#8C1D18;--on-error-container:#F9DEDC;',
    '--background:#141218;--on-background:#E6E0E9;',
    '--surface:#141218;--on-surface:#E6E0E9;--surface-variant:#49454F;--on-surface-variant:#CAC4D0;',
    '--surface-dim:#141218;--surface-bright:#3B383E;',
    '--surface-container-lowest:#0F0D13;--surface-container-low:#1D1B20;--surface-container:#211F26;',
    '--surface-container-high:#2B2930;--surface-container-highest:#36343B;',
    '--inverse-surface:#E6E0E9;--inverse-on-surface:#322F35;--inverse-primary:#6750A4;',
    '--outline:#938F99;--outline-variant:#49454F;--scrim:rgba(0,0,0,.52);color-scheme:dark;',
  ].join('');
  const CSS = `
*,*::before,*::after{box-sizing:border-box}
:host{${LIGHT_TOKENS}}
:host([data-theme="dark"]){${DARK_TOKENS}}
@media (prefers-color-scheme:dark){:host(:not([data-theme="light"])){${DARK_TOKENS}}}
:host{all:initial;font-family:Roboto,"Segoe UI",system-ui,-apple-system,"PingFang SC","Microsoft YaHei UI","Microsoft YaHei","Noto Sans SC",sans-serif;color:var(--on-surface);line-height:1.5;-webkit-font-smoothing:antialiased}
button,input,textarea,kbd{font:inherit;color:inherit}
button{background:none;border:0;padding:0;margin:0;cursor:pointer;-webkit-tap-highlight-color:transparent;text-align:left}
input,textarea{background:transparent;border:0;outline:0}
kbd{white-space:nowrap}
.icon{display:block;flex:none}
.spacer{flex:1}

/* 状态层与涟漪 */
.state{position:relative;overflow:hidden;isolation:isolate}
.state::before{content:"";position:absolute;inset:0;border-radius:inherit;background:currentColor;opacity:0;pointer-events:none;z-index:2;transition:opacity .15s linear}
.state:hover::before{opacity:.08}
.state:focus-visible::before,.state.active::before{opacity:.1}
.state:active::before{opacity:.1}
.state.active:hover::before{opacity:.12}
.ripple{position:absolute;border-radius:50%;background:currentColor;opacity:.14;transform:scale(0);animation:qf-ripple .55s var(--ease-dec) forwards;pointer-events:none;z-index:1}
@keyframes qf-ripple{to{transform:scale(1);opacity:0}}

/* 动效 */
:host{--ease-std:cubic-bezier(.2,0,0,1);--ease-dec:cubic-bezier(.05,.7,.1,1);--ease-acc:cubic-bezier(.3,0,.8,.15);
--elev-1:0 1px 2px rgba(0,0,0,.3),0 1px 3px 1px rgba(0,0,0,.15);--elev-2:0 1px 2px rgba(0,0,0,.3),0 2px 6px 2px rgba(0,0,0,.15);
--elev-3:0 1px 3px rgba(0,0,0,.3),0 4px 8px 3px rgba(0,0,0,.15);--elev-4:0 2px 3px rgba(0,0,0,.3),0 6px 10px 4px rgba(0,0,0,.15);
--elev-5:0 4px 4px rgba(0,0,0,.3),0 8px 12px 6px rgba(0,0,0,.15);
--shape-xs:4px;--shape-s:8px;--shape-m:12px;--shape-l:16px;--shape-xl:28px;--shape-full:9999px}
@keyframes qf-fade-in{from{opacity:0}}
@keyframes qf-fade-out{to{opacity:0}}
@keyframes qf-dialog-in{from{opacity:0;transform:translate(-50%,-50%) scale(.94)}}
@keyframes qf-picker-in{from{opacity:0;transform:translateX(-50%) translateY(16px)}}
@keyframes qf-snack-in{from{opacity:0;transform:translateY(8px)}}
/* 视图切换：MD3 Shared axis（X 轴用于同级界面，Z 轴用于父级 ↔ 子级） */
.dialog.animating{overflow:hidden;transition:height .25s var(--ease-dec)}
.view-out-x-fwd{animation:qf-out-x-fwd .09s var(--ease-acc) both}
.view-in-x-fwd{animation:qf-in-x-fwd .21s var(--ease-dec) both}
.view-out-x-back{animation:qf-out-x-back .09s var(--ease-acc) both}
.view-in-x-back{animation:qf-in-x-back .21s var(--ease-dec) both}
.view-out-z-fwd{animation:qf-out-z-fwd .09s var(--ease-acc) both}
.view-in-z-fwd{animation:qf-in-z-fwd .21s var(--ease-dec) both}
.view-out-z-back{animation:qf-out-z-back .09s var(--ease-acc) both}
.view-in-z-back{animation:qf-in-z-back .21s var(--ease-dec) both}
@keyframes qf-out-x-fwd{to{opacity:0;transform:translateX(-30px)}}
@keyframes qf-in-x-fwd{from{opacity:0;transform:translateX(30px)}}
@keyframes qf-out-x-back{to{opacity:0;transform:translateX(30px)}}
@keyframes qf-in-x-back{from{opacity:0;transform:translateX(-30px)}}
@keyframes qf-out-z-fwd{to{opacity:0;transform:scale(1.1)}}
@keyframes qf-in-z-fwd{from{opacity:0;transform:scale(.9)}}
@keyframes qf-out-z-back{to{opacity:0;transform:scale(.9)}}
@keyframes qf-in-z-back{from{opacity:0;transform:scale(1.1)}}
/* 顶栏在 Z 轴过渡中只做淡入淡出 */
.bar.view-out-z-fwd,.bar.view-out-z-back{animation-name:qf-fade-out}
.bar.view-in-z-fwd,.bar.view-in-z-back{animation-name:qf-fade-in}
.fab.view-out-fade{animation:qf-fade-out .09s var(--ease-acc) both}
.fab.view-in-fade{animation:qf-fade-in .21s var(--ease-dec) both}
@media (prefers-reduced-motion:reduce){*{animation-duration:0s!important;transition-duration:0s!important}.ripple{display:none}}

/* 按钮 */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;padding:0 24px;border-radius:var(--shape-full);font-size:14px;font-weight:500;letter-spacing:.1px;white-space:nowrap;user-select:none;transition:box-shadow .15s var(--ease-std)}
.btn:has(.icon){padding-left:16px}
.btn-filled{background:var(--primary);color:var(--on-primary)}
.btn-tonal{background:var(--secondary-container);color:var(--on-secondary-container)}
.btn-outlined{border:1px solid var(--outline);color:var(--primary);padding:0 23px}
.btn-text{color:var(--primary);padding:0 12px}
.btn-danger{color:var(--error)}
.btn-filled:active,.btn-tonal:active{box-shadow:var(--elev-1)}
.btn:focus-visible,.icon-btn:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
.btn:focus-visible{outline-color:currentColor}
.icon-btn{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:var(--shape-full);color:var(--on-surface-variant);flex:none}
.icon-btn.danger{color:var(--error)}

/* FAB */
.fab{display:flex;align-items:center;justify-content:center;width:56px;height:56px;border-radius:var(--shape-l);background:var(--primary-container);color:var(--on-primary-container);box-shadow:var(--elev-3);transition:box-shadow .2s var(--ease-std),transform .2s var(--ease-std)}
.fab:hover{box-shadow:var(--elev-4)}
.fab:active{box-shadow:var(--elev-3)}
.fab:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
.fab-floating{position:fixed;right:24px;bottom:24px;z-index:1;touch-action:none}
.fab-dragging{box-shadow:var(--elev-5);transform:scale(1.06)}
.fab-in-dialog{position:absolute;left:50%;bottom:24px;z-index:4;transform:translateX(-50%);animation:qf-fab-in .2s var(--ease-dec) both}
@keyframes qf-fab-in{from{opacity:0;transform:translateX(-50%) scale(.6)}}

/* 提示（Tooltip） */
.tooltip{position:fixed;z-index:6;background:var(--inverse-surface);color:var(--inverse-on-surface);font-size:12px;line-height:16px;letter-spacing:.4px;padding:6px 8px;border-radius:var(--shape-xs);box-shadow:var(--elev-2);pointer-events:none;transform:translate(-50%,-100%);white-space:nowrap;animation:qf-fade-in .15s var(--ease-dec) both}

/* 消息条（Snackbar） */
.snack{position:fixed;z-index:5;left:16px;bottom:16px;display:flex;align-items:center;gap:4px;min-width:min(400px,calc(100vw - 32px));max-width:min(600px,calc(100vw - 32px));min-height:48px;padding:8px 8px 8px 16px;border-radius:var(--shape-xs);background:var(--inverse-surface);color:var(--inverse-on-surface);box-shadow:var(--elev-3);font-size:14px;line-height:20px;letter-spacing:.25px;animation:qf-snack-in .15s var(--ease-dec) both}
.snack-text{flex:1;padding:6px 0;word-break:break-word}
.snack-action{color:var(--inverse-primary);font-size:14px;font-weight:500;letter-spacing:.1px;padding:10px 12px;border-radius:var(--shape-full);flex:none}
@media (max-width:600px){.snack{min-width:0}}

/* 对话框 */
.scrim{position:fixed;inset:0;z-index:2;background:var(--scrim);animation:qf-fade-in .2s var(--ease-dec) both}
.dialog{position:fixed;z-index:3;top:50%;left:50%;transform:translate(-50%,-50%);width:min(600px,calc(100vw - 32px));max-height:min(760px,calc(100vh - 32px));display:flex;flex-direction:column;outline:none;background:var(--surface-container-high);color:var(--on-surface);border-radius:var(--shape-xl);box-shadow:var(--elev-3);animation:qf-dialog-in .25s var(--ease-dec) both}
.layer{display:contents}
.layer.closing .scrim{animation:qf-fade-out .12s var(--ease-std) both}
.layer.closing .dialog{animation:qf-fade-out .12s var(--ease-std) both}
.bar{display:flex;align-items:center;gap:4px;min-height:64px;padding:12px 12px 4px 12px;flex:none}
.bar-icon{width:40px;height:40px;margin-left:4px;border-radius:var(--shape-full);display:flex;align-items:center;justify-content:center;background:var(--primary-container);color:var(--on-primary-container);flex:none}
.bar-title{flex:1;min-width:0;padding-left:12px;font-size:22px;line-height:28px;font-weight:400;color:var(--on-surface);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dialog-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--outline-variant) transparent}
.dialog-body::-webkit-scrollbar{width:8px}
.dialog-body::-webkit-scrollbar-thumb{background:var(--outline-variant);border-radius:4px}

/* 列表视图 */
.view-list{padding-bottom:88px}
.view-list.compact{padding-bottom:0}
.hint{display:flex;align-items:center;gap:16px;padding:0 32px 12px;color:var(--on-surface-variant);font-size:14px;line-height:20px;letter-spacing:.25px}
.hint .icon{width:20px;height:20px}
.search-wrap{position:sticky;top:0;z-index:3;padding:8px 16px;background:var(--surface-container-high);transition:box-shadow .2s var(--ease-std)}
.search-wrap.stuck{box-shadow:0 2px 4px rgba(0,0,0,.2),0 4px 10px rgba(0,0,0,.14)}
.search{display:flex;align-items:center;gap:12px;height:48px;padding:0 8px 0 16px;border-radius:var(--shape-full);background:var(--surface-container-highest);color:var(--on-surface-variant)}
.search input{flex:1;min-width:0;font-size:16px;line-height:24px;letter-spacing:.5px;color:var(--on-surface);caret-color:var(--primary)}
.list{display:flex;flex-direction:column;gap:2px}
.item{display:flex;align-items:center;gap:16px;min-height:72px;padding:8px 8px 8px 16px;border-radius:var(--shape-l);cursor:pointer;outline:none}
.item:focus-visible{outline:2px solid var(--primary);outline-offset:-2px}
.badge{display:inline-flex;align-items:center;justify-content:center;min-width:40px;height:40px;padding:0 8px;border-radius:var(--shape-s);background:var(--primary-container);color:var(--on-primary-container);font-size:14px;font-weight:500;letter-spacing:.1px;flex:none}
.item-text{flex:1;min-width:0;display:flex;flex-direction:column}
.item-title{font-size:16px;line-height:24px;letter-spacing:.5px;color:var(--on-surface);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.item-sub{font-size:14px;line-height:20px;letter-spacing:.25px;color:var(--on-surface-variant);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.item-actions{display:flex;align-items:center;gap:2px;flex:none}
.empty{display:flex;flex-direction:column;align-items:center;text-align:center;gap:4px;padding:40px 32px 48px;color:var(--on-surface-variant)}
.empty>.icon{width:56px;height:56px;color:var(--primary);margin-bottom:16px}
.empty-title{font-size:16px;line-height:24px;font-weight:500;letter-spacing:.15px;color:var(--on-surface)}
.empty-text{font-size:14px;line-height:20px;letter-spacing:.25px;max-width:380px}
.empty .btn{margin-top:24px}
.empty-sm{padding:24px 32px;text-align:center;color:var(--on-surface-variant);font-size:14px;line-height:20px}

/* 表单 */
.form{padding:0 24px 24px}
.section{padding:24px 16px 12px;font-size:16px;line-height:24px;font-weight:700;letter-spacing:.15px;color:var(--primary)}
.row+.field{margin-top:12px}
.field{margin-bottom:8px}
.field-box{position:relative;display:flex;align-items:center;min-height:56px;padding:0 16px;border-radius:var(--shape-xs);border:1px solid var(--outline);cursor:text;transition:border-color .1s var(--ease-std),box-shadow .1s var(--ease-std)}
.field-box:hover{border-color:var(--on-surface)}
.field-box:focus-within{border-color:var(--primary);box-shadow:inset 0 0 0 1px var(--primary)}
.field-label{position:absolute;left:12px;top:50%;transform:translateY(-50%);padding:0 4px;max-width:calc(100% - 32px);overflow:hidden;white-space:nowrap;text-overflow:ellipsis;background:var(--surface-container-high);color:var(--on-surface-variant);font-size:16px;line-height:24px;letter-spacing:.5px;pointer-events:none;transition:top .1s var(--ease-std),font-size .1s var(--ease-std),color .1s var(--ease-std)}
.field-box:hover .field-label{color:var(--on-surface)}
.field:focus-within .field-label,.field.has-value .field-label,.field.float .field-label{top:0;font-size:12px;line-height:16px;font-weight:500;letter-spacing:.5px}
.field:focus-within .field-label{color:var(--primary)}
.field-input{flex:1;min-width:0;padding:16px 0;font-size:16px;line-height:24px;letter-spacing:.5px;color:var(--on-surface);caret-color:var(--primary)}
textarea.field-input{display:block;padding:24px 0 10px;min-height:132px;resize:none;overflow:hidden}
.field-help{min-height:20px;padding:4px 16px 0;font-size:12px;line-height:16px;letter-spacing:.4px;color:var(--on-surface-variant)}
.field.error .field-box{border-color:var(--error);box-shadow:inset 0 0 0 1px var(--error)}
.field.error .field-label,.field.error .field-help{color:var(--error)}
.field-box .icon-btn{margin:0 -8px 0 8px}
.key-field .field-box{cursor:pointer}
.key-value{display:flex;align-items:center;gap:4px;flex-wrap:wrap;padding:14px 0}
.key-hint{font-size:16px;line-height:24px;letter-spacing:.5px;color:var(--on-surface-variant)}
.keycap{display:inline-flex;align-items:center;justify-content:center;min-width:28px;height:28px;padding:0 8px;border-radius:var(--shape-s);background:var(--surface-container-highest);color:var(--on-surface);font-size:12px;line-height:16px;font-weight:500;letter-spacing:.5px;box-shadow:0 1px 0 var(--outline-variant)}
.key-field.recording .field-box{border-color:var(--primary);box-shadow:inset 0 0 0 2px var(--primary)}
.key-field.recording .key-hint{color:var(--primary);animation:qf-blink 1s ease-in-out infinite}
@keyframes qf-blink{50%{opacity:.45}}
.actions{display:flex;align-items:center;gap:8px}
.dialog-footer{display:none;align-items:center;flex:none;padding:8px 24px 24px}
.dialog-footer:not(:empty){display:flex}

/* 设置行 / 开关 / 分段按钮 */
.row{display:flex;align-items:center;gap:16px;min-height:56px;padding:8px 16px 8px 24px;border-radius:var(--shape-l);cursor:pointer}
.row-static{cursor:default}
.row-text{flex:1;min-width:0;display:flex;flex-direction:column}
.row-title{font-size:16px;line-height:24px;letter-spacing:.5px;color:var(--on-surface)}
.row-desc{font-size:14px;line-height:20px;letter-spacing:.25px;color:var(--on-surface-variant)}
.switch{position:relative;display:inline-block;width:52px;height:32px;flex:none;cursor:pointer}
.switch input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}
.switch-track{position:absolute;inset:0;border-radius:var(--shape-full);background:var(--surface-container-highest);border:2px solid var(--outline);transition:background .2s var(--ease-std),border-color .2s var(--ease-std)}
.switch-handle{position:absolute;top:4px;left:4px;width:24px;height:24px;display:flex;align-items:center;justify-content:center;transition:transform .25s var(--ease-dec)}
.switch-handle::after{content:"";position:absolute;width:16px;height:16px;border-radius:var(--shape-full);background:var(--outline);transition:width .2s var(--ease-dec),height .2s var(--ease-dec),background .2s var(--ease-dec)}
.switch-handle .icon{position:relative;width:16px;height:16px;color:var(--on-primary);opacity:0;transition:opacity .1s var(--ease-std)}
.switch input:checked~.switch-track{background:var(--primary);border-color:transparent}
.switch input:checked~.switch-handle{transform:translateX(20px)}
.switch input:checked~.switch-handle::after{width:24px;height:24px;background:var(--on-primary)}
.switch input:checked~.switch-handle .icon{opacity:1}
.switch input:active~.switch-handle::after{width:28px;height:28px}
.switch input:focus-visible~.switch-track{outline:2px solid var(--primary);outline-offset:2px}
.seg{display:inline-flex;flex-wrap:wrap;flex:none}
.seg-btn{position:relative;display:inline-flex;align-items:center;justify-content:center;height:40px;margin-left:-1px;padding:0 12px;border:1px solid var(--outline);color:var(--on-surface);font-size:14px;font-weight:500;letter-spacing:.1px;cursor:pointer;white-space:nowrap}
.seg-btn:first-child{margin-left:0;border-radius:var(--shape-full) 0 0 var(--shape-full)}
.seg-btn:last-child{border-radius:0 var(--shape-full) var(--shape-full) 0}
.seg-btn input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}
.seg-btn:has(input:checked){background:var(--secondary-container);color:var(--on-secondary-container)}
.seg-btn:has(input:focus-visible){outline:2px solid var(--primary);outline-offset:2px;z-index:1}
.row .seg{margin-right:8px}
.row-value{flex:none;font-size:14px;line-height:20px;letter-spacing:.25px;color:var(--on-surface-variant)}
.row>.icon{color:var(--on-surface-variant)}

/* 模板变量：标签、预览、变量说明 */
.chips{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:4px 16px 8px}
.chips-caption{font-size:14px;line-height:20px;letter-spacing:.25px;color:var(--on-surface-variant);margin-right:4px}
.chip{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border:1px solid var(--outline);border-radius:var(--shape-s);font-size:13px;line-height:16px;font-weight:500;letter-spacing:.1px;color:var(--on-surface);white-space:nowrap;cursor:pointer}
.chip .icon{width:18px;height:18px;color:var(--on-surface-variant)}
.preview-box{margin:0 16px 8px;padding:12px 16px;border-radius:var(--shape-m);background:var(--surface-container-highest)}
.preview-box[hidden]{display:none}
.preview-label{margin-bottom:4px;font-size:12px;line-height:16px;font-weight:500;letter-spacing:.5px;color:var(--on-surface-variant)}
.preview-text{font-size:14px;line-height:20px;letter-spacing:.25px;color:var(--on-surface);white-space:pre-wrap;word-break:break-word;max-height:180px;overflow:auto}
code{font-family:ui-monospace,Consolas,"Courier New",monospace;font-size:13px}
.var-list{display:flex;flex-direction:column;gap:2px}
.var-row{display:flex;align-items:flex-start;gap:16px;min-height:56px;padding:8px 16px;border-radius:var(--shape-l)}
.var-name{flex:none;min-width:120px;padding-top:2px;font-size:14px;font-weight:500;color:var(--primary)}
.var-desc{font-size:14px;line-height:20px;letter-spacing:.25px;color:var(--on-surface)}
.var-ex{font-size:12px;line-height:16px;letter-spacing:.4px;color:var(--on-surface-variant)}
.var-note{padding:0 16px 12px;font-size:14px;line-height:20px;letter-spacing:.25px;color:var(--on-surface-variant)}
.var-custom{margin-top:8px}
.var-custom .item{cursor:default}
.var-custom .item-title code{font-size:16px;line-height:24px;font-weight:500}

/* 快速选择 */
.picker{position:fixed;z-index:3;left:50%;bottom:24px;transform:translateX(-50%);width:min(420px,calc(100vw - 32px));max-height:min(480px,calc(100vh - 48px));display:flex;flex-direction:column;background:var(--surface-container-high);color:var(--on-surface);border-radius:var(--shape-xl);box-shadow:var(--elev-3);overflow:hidden;animation:qf-picker-in .25s var(--ease-dec) both}
.picker-head{padding:16px 24px 8px;font-size:16px;line-height:24px;font-weight:500;letter-spacing:.15px}
.picker-list{flex:1;min-height:0;overflow:auto;padding:8px;scrollbar-width:thin;scrollbar-color:var(--outline-variant) transparent}
.pick-item{display:flex;align-items:center;gap:16px;min-height:64px;padding:8px 24px 8px 16px;border-radius:var(--shape-m);cursor:pointer}
.pick-key{display:flex;gap:4px;flex:none}
.pick-key .keycap{min-width:24px;height:24px;padding:0 6px}
.picker-foot{display:flex;justify-content:center;gap:24px;padding:8px 16px 12px;border-top:1px solid var(--outline-variant);color:var(--on-surface-variant);font-size:12px;line-height:16px;letter-spacing:.4px}

/* 页面元素拾取 */
.pick-hint{position:fixed;z-index:7;top:16px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:12px;padding:12px 20px 12px 16px;border-radius:var(--shape-full);background:var(--inverse-surface);color:var(--inverse-on-surface);box-shadow:var(--elev-3);font-size:14px;line-height:20px;letter-spacing:.25px;white-space:nowrap}
.pick-hint .esc{color:var(--inverse-primary);font-weight:500}
.pick-hl{position:fixed;z-index:6;pointer-events:none;border:2px solid var(--primary);border-radius:var(--shape-xs);background:color-mix(in srgb,var(--primary) 14%,transparent)}
`;

  /* ---------- 7. 宿主与全局组件 ---------- */
  function ensureHost() {
    if (host && host.isConnected) return;
    host = document.createElement(TAG);
    host.style.cssText = 'all:initial!important;position:fixed!important;top:0!important;left:0!important;width:0!important;height:0!important;z-index:2147483647!important;';
    root = host.attachShadow({ mode: 'open' });
    // 优先使用 constructed stylesheet（不受页面 CSP style-src 限制），失败则回退到 <style>
    let styled = false;
    try {
      if (typeof CSSStyleSheet === 'function' && CSSStyleSheet.prototype.replaceSync && Array.isArray(root.adoptedStyleSheets)) {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(CSS);
        root.adoptedStyleSheets = [sheet];
        styled = true;
      }
    } catch (_) { styled = false; }
    if (!styled) {
      const style = document.createElement('style');
      style.textContent = CSS;
      root.appendChild(style);
    }
    root.addEventListener('pointerdown', onRipple);
    document.documentElement.appendChild(host);
    // 宿主曾被页面移除：重建基础组件
    state.dialog = null; state.open = false; state.picker = null; state.fabEl = null; recorder = null;
    applySettings();
  }

  function onRipple(e) {
    const target = e.target && e.target.closest ? e.target.closest('.state') : null;
    if (!target || REDUCED) return;
    const r = target.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2.2;
    const s = h('span', { class: 'ripple' });
    s.style.width = s.style.height = size + 'px';
    s.style.left = (e.clientX - r.left - size / 2) + 'px';
    s.style.top = (e.clientY - r.top - size / 2) + 'px';
    target.appendChild(s);
    setTimeout(() => s.remove(), 600);
  }

  function buildFab() {
    if (!root) return;
    if (state.fabEl) { state.fabEl.remove(); state.fabEl = null; }
    if (!IS_TOP || !state.settings.showFab) return;
    const fab = h('button', { class: 'fab fab-floating state', type: 'button', 'aria-label': '打开快速填充' }, icon('keyboard'));
    let down = false, dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
    fab.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      down = true; dragging = false; sx = e.clientX; sy = e.clientY;
      const r = fab.getBoundingClientRect();
      ox = e.clientX - r.left; oy = e.clientY - r.top;
      try { fab.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    });
    fab.addEventListener('pointermove', (e) => {
      if (!down) return;
      if (!dragging && Math.hypot(e.clientX - sx, e.clientY - sy) > 6) { dragging = true; fab.classList.add('fab-dragging'); }
      if (dragging) { fab.style.left = (e.clientX - ox) + 'px'; fab.style.top = (e.clientY - oy) + 'px'; }
    });
    const finish = () => {
      if (!down) return;
      down = false; fab.classList.remove('fab-dragging');
      if (dragging) {
        dragging = false; suppressClick = true;
        const r = fab.getBoundingClientRect();
        state.settings.fabPos = { x: clamp(r.left, 8, innerWidth - r.width - 8), y: clamp(r.top, 8, innerHeight - r.height - 8) };
        applyFabPos(); persist();
      }
    };
    fab.addEventListener('pointerup', finish);
    fab.addEventListener('pointercancel', finish);
    fab.addEventListener('click', (e) => {
      if (suppressClick) { suppressClick = false; return; }
      openPanel();
    });
    root.appendChild(fab);
    state.fabEl = fab;
    applyFabPos();
    attachTooltip(fab, () => (state.settings.panelKey ? '快速填充 ' + keyLabel(state.settings.panelKey) : '快速填充'));
  }
  function applyFabPos() {
    const f = state.fabEl;
    if (!f) return;
    const p = state.settings.fabPos;
    if (p) {
      f.style.left = clamp(p.x, 8, innerWidth - 64) + 'px';
      f.style.top = clamp(p.y, 8, innerHeight - 64) + 'px';
      f.style.right = 'auto'; f.style.bottom = 'auto';
    } else {
      f.style.left = f.style.top = '';
      f.style.right = '24px'; f.style.bottom = '24px';
    }
  }

  function attachTooltip(el, text) {
    let tip = null, timer = 0;
    const hide = () => { clearTimeout(timer); if (tip) { tip.remove(); tip = null; } };
    const show = () => {
      if (tip) return;
      tip = h('div', { class: 'tooltip', role: 'tooltip', text: typeof text === 'function' ? text() : text });
      root.appendChild(tip);
      const r = el.getBoundingClientRect(), tr = tip.getBoundingClientRect();
      tip.style.left = clamp(r.left + r.width / 2, tr.width / 2 + 8, innerWidth - tr.width / 2 - 8) + 'px';
      tip.style.top = (r.top - 8) + 'px';
    };
    el.addEventListener('pointerenter', () => { timer = setTimeout(show, 500); });
    el.addEventListener('pointerleave', hide);
    el.addEventListener('pointerdown', hide);
    el.addEventListener('focus', () => { timer = setTimeout(show, 500); });
    el.addEventListener('blur', hide);
  }

  function showSnack(text, action, ms = 4000) {
    ensureHost();
    if (snackEl) { snackEl.remove(); snackEl = null; }
    clearTimeout(snackTimer);
    const hide = () => { if (snackEl === el) { el.remove(); snackEl = null; } };
    const el = h('div', { class: 'snack', role: 'status' },
      h('div', { class: 'snack-text', text }),
      action ? h('button', { class: 'snack-action state', type: 'button', onclick: () => { hide(); action.onClick(); } }, action.label) : null);
    snackEl = el;
    root.appendChild(el);
    snackTimer = setTimeout(hide, ms);
  }

  /* ---------- 8. 表单控件 ---------- */
  function autoGrow(t) {
    t.style.height = 'auto';
    t.style.height = t.scrollHeight + 'px';
  }
  function makeField(o) {
    const input = document.createElement(o.multiline ? 'textarea' : 'input');
    if (!o.multiline) input.type = o.type || 'text';
    input.className = 'field-input';
    input.value = o.value || '';
    if (o.attrs) for (const k in o.attrs) input.setAttribute(k, o.attrs[k]);
    const label = h('span', { class: 'field-label', text: o.label });
    const help = h('div', { class: 'field-help', text: o.helper || '' });
    const box = h('div', { class: 'field-box' }, label, input, o.trailing || null);
    const el = h('div', { class: 'field' + (o.multiline ? ' float' : '') }, box, help);
    const sync = () => {
      el.classList.toggle('has-value', !!input.value);
      if (o.multiline) autoGrow(input);
    };
    input.addEventListener('input', () => { sync(); if (o.onInput) o.onInput(input.value); });
    sync();
    return {
      el, input, box, help,
      get value() { return input.value; },
      setValue(v) { input.value = v; sync(); },
      setError(msg) { el.classList.toggle('error', !!msg); help.textContent = msg || o.helper || ''; },
    };
  }

  function startRecorder(fieldEl, box, help, baseHelper, onRecord) {
    stopRecorder();
    recorder = { field: fieldEl, box, help, baseHelper, onRecord };
    fieldEl.classList.add('recording');
    fieldEl.classList.remove('error');
    help.textContent = '请按下组合键（需包含 Ctrl / Alt / ⌘，Esc 取消）';
    box.addEventListener('blur', () => { if (recorder && recorder.box === box) stopRecorder(); }, { once: true });
  }
  function stopRecorder() {
    const r = recorder;
    recorder = null;
    if (r) { r.field.classList.remove('recording'); r.help.textContent = r.baseHelper; }
    return r;
  }
  function recorderKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); stopRecorder(); return; }
    e.preventDefault(); e.stopImmediatePropagation();
    if (isModifierKey(e)) return; // 等待主键
    const combo = { c: e.code || codeFromKey(e.key), m: MOD_ORDER.filter((m) => e[m + 'Key']), k: e.key };
    const r = stopRecorder();
    if (!r) return;
    if (!(e.ctrlKey || e.altKey || e.metaKey)) {
      r.field.classList.add('error');
      r.help.textContent = '快捷键必须包含 Ctrl、Alt 或 ⌘';
      return;
    }
    r.onRecord(combo);
  }

  function makeKeyField(o) {
    const label = h('span', { class: 'field-label', text: o.label });
    const valueEl = h('span', { class: 'key-value' });
    const help = h('div', { class: 'field-help', text: o.helper || '' });
    const clearBtn = iconButton('close', '清除快捷键', (e) => { e.stopPropagation(); value = null; paint(); o.onChange(null); });
    clearBtn.classList.add('key-clear');
    const box = h('div', { class: 'field-box', tabindex: '0', role: 'button', 'aria-label': o.label }, label, valueEl, clearBtn);
    const el = h('div', { class: 'field key-field float' }, box, help);
    let value = o.value || null;
    const paint = () => {
      valueEl.replaceChildren(...(value ? keycaps(value) : [h('span', { class: 'key-hint', text: '点击设置快捷键' })]));
      el.classList.toggle('has-value', !!value);
      clearBtn.style.display = value ? '' : 'none';
    };
    const start = () => startRecorder(el, box, help, o.helper || '', (combo) => { value = combo; paint(); o.onChange(combo); });
    box.addEventListener('click', (e) => { if (e.target.closest('.key-clear')) return; start(); });
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); start(); } });
    paint();
    return {
      el, box, help,
      get value() { return value; },
      setError(msg) { el.classList.toggle('error', !!msg); help.textContent = msg || o.helper || ''; },
      setHelper(text) { if (!el.classList.contains('error')) help.textContent = text || o.helper || ''; },
    };
  }

  function makeSwitch(o) {
    const input = h('input', { type: 'checkbox' });
    input.checked = !!o.checked;
    const sw = h('label', { class: 'switch' }, input, h('span', { class: 'switch-track' }),
      h('span', { class: 'switch-handle' }, icon('check', 16)));
    const row = h('div', {
      class: 'row state', role: 'switch', 'aria-checked': String(!!o.checked),
      onclick: (e) => {
        if (e.target.closest('.switch')) return;
        input.checked = !input.checked;
        row.setAttribute('aria-checked', String(input.checked));
        o.onChange(input.checked);
      },
    }, h('div', { class: 'row-text' }, h('div', { class: 'row-title', text: o.title }),
      o.desc ? h('div', { class: 'row-desc', text: o.desc }) : null), sw);
    input.addEventListener('change', () => { row.setAttribute('aria-checked', String(input.checked)); o.onChange(input.checked); });
    return { el: row, input };
  }

  function makeSeg(o) {
    const name = 'seg-' + (++uidCounter);
    return h('div', { class: 'seg', role: 'radiogroup' }, o.options.map(([v, l]) => h('label', { class: 'seg-btn' },
      h('input', { type: 'radio', name, value: v, checked: v === o.value, onchange: () => o.onChange(v) }),
      h('span', { text: l }))));
  }

  /* ---------- 9. 对话框 ---------- */
  function openPanel() {
    ensureHost();
    reloadData();
    if (state.open) return;
    closePicker();
    state.opener = getDeepActive();
    state.open = true; state.view = 'list'; state.search = '';
    state.varsForm = { name: '', value: '', editing: null }; state.varsReturn = 'general';
    const bar = h('div', { class: 'bar' });
    const body = h('div', { class: 'dialog-body' });
    const footer = h('div', { class: 'dialog-footer' });
    const dialog = h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': '快速填充', tabindex: '-1' }, bar, body, footer);
    const scrim = h('div', { class: 'scrim', onclick: closePanel });
    scrim.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
    const layer = h('div', { class: 'layer' }, scrim, dialog);
    root.appendChild(layer);
    state.dialog = { layer, scrim, dialog, bar, body, footer, fab: null };
    body.addEventListener('scroll', syncSearchStuck, { passive: true });
    renderDialog();
    dialog.focus({ preventScroll: true });
  }
  function closePanel() {
    const d = state.dialog;
    if (!d) return;
    stopRecorder();
    state.open = false; state.dialog = null;
    if (state.picking) finishPick(null);
    d.layer.classList.add('closing');
    setTimeout(() => d.layer.remove(), REDUCED ? 0 : 150);
    const op = state.opener;
    state.opener = null;
    if (op && op !== host && op !== document.body && op !== document.documentElement && op.isConnected) {
      try { op.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
    }
  }
  function goBack() {
    // 模板变量页返回到来路（编辑页或通用设置），其余视图返回列表
    if (state.view === 'vars') setView(state.varsReturn === 'editor' ? 'editor' : 'general');
    else setView('list');
  }
  /**
   * 切换对话框视图，使用 MD3 Shared axis 过渡：
   *  - 列表 ↔ 编辑（父级 ↔ 子级）：Z 轴，旧界面放大淡出 / 新界面由小放大淡入
   *  - 列表 ↔ 通用设置（同级）：X 轴，旧界面向一侧滑出 / 新界面从另一侧滑入
   * 旧界面退场 90ms，新界面入场 210ms，对话框高度同步过渡。
   */
  const VIEW_ANIM_CLASSES = ['view-out-x-fwd', 'view-in-x-fwd', 'view-out-x-back', 'view-in-x-back',
    'view-out-z-fwd', 'view-in-z-fwd', 'view-out-z-back', 'view-in-z-back', 'view-out-fade', 'view-in-fade'];
  function setView(next) {
    const d = state.dialog;
    if (!d) { state.view = next; return; }
    if (REDUCED || state.view === next) { state.view = next; renderDialog(); return; }
    const prev = state.view;
    // 前进：从列表进入下级；或从编辑页 / 通用设置进入模板变量页
    const forward = prev === 'list' || (next === 'vars' && (prev === 'editor' || prev === 'general'));
    // 同级切换（列表 ↔ 通用设置）用 X 轴，其余（父级 ↔ 子级）用 Z 轴
    const lateral = (next === 'general' || prev === 'general') && next !== 'vars' && prev !== 'vars';
    const axis = lateral ? 'x' : 'z';
    const outCls = 'view-out-' + axis + (forward ? '-fwd' : '-back');
    const inCls = 'view-in-' + axis + (forward ? '-fwd' : '-back');
    state.view = next;
    const token = (d.animToken = (d.animToken || 0) + 1);
    const oldH = d.dialog.offsetHeight;
    d.dialog.style.height = oldH + 'px';
    d.dialog.classList.add('animating');
    d.body.classList.remove(...VIEW_ANIM_CLASSES);
    d.bar.classList.remove(...VIEW_ANIM_CLASSES);
    d.body.classList.add(outCls);
    d.bar.classList.add(outCls);
    // FAB 属于列表界面：离开时一并淡出（仅淡入淡出，避免覆盖其居中用的 transform）
    if (d.fab && prev === 'list') d.fab.classList.add('view-out-fade');
    setTimeout(() => {
      if (d.animToken !== token) return;
      renderDialog();
      d.body.classList.remove(outCls);
      d.bar.classList.remove(outCls);
      d.body.classList.add(inCls);
      d.bar.classList.add(inCls);
      if (d.fab) {
        d.fab.classList.remove('view-out-fade');
        if (next === 'list') { d.fab.style.animation = 'none'; void d.fab.offsetWidth; d.fab.style.animation = ''; }
      }
      // 高度过渡：先测量新内容的自然高度，再从旧高度过渡过去
      d.dialog.style.height = 'auto';
      const newH = d.dialog.offsetHeight;
      d.dialog.style.height = oldH + 'px';
      void d.dialog.offsetHeight;
      d.dialog.style.height = newH + 'px';
      setTimeout(() => {
        if (d.animToken !== token || state.dialog !== d) return;
        d.dialog.style.height = '';
        d.dialog.classList.remove('animating');
        d.body.classList.remove(inCls);
        d.bar.classList.remove(inCls);
      }, 280);
    }, 90);
  }
  function renderDialog(keepScroll) {
    const d = state.dialog;
    if (!d) return;
    // 同一视图内更新（删除、撤销等）时保持滚动位置
    const scrollTop = keepScroll ? d.body.scrollTop : 0;
    d.bar.replaceChildren(...buildBar());
    const view = buildView();
    const viewEl = h('div', { class: state.view === 'list' ? 'view-list' : 'form' }, ...view.body);
    d.body.replaceChildren(viewEl);
    d.footer.replaceChildren(...view.footer);
    if (d.fab && !d.fab.isConnected) d.fab = null;
    if (state.view === 'list') {
      const showFab = state.snippets.length > 0;
      if (!d.fab) {
        d.fab = h('button', { class: 'fab fab-in-dialog state', type: 'button', 'aria-label': '添加填充项', onclick: () => openEditor(null) }, icon('add'));
        d.dialog.appendChild(d.fab);
      }
      // 空列表时首页已有居中的添加按钮，不再重复显示 FAB
      d.fab.style.display = showFab ? '' : 'none';
      viewEl.classList.toggle('compact', !showFab);
    } else if (d.fab) {
      d.fab.style.display = 'none';
    }
    requestAnimationFrame(() => d.body.querySelectorAll('textarea').forEach(autoGrow));
    if (state.view === 'editor') {
      const first = d.body.querySelector('input.field-input');
      if (first) first.focus({ preventScroll: true });
    } else {
      d.dialog.focus({ preventScroll: true });
    }
    if (keepScroll && scrollTop) d.body.scrollTop = scrollTop;
    syncSearchStuck();
  }
  /** 吸顶搜索栏：有内容滚动到其下方时显示阴影，表现"悬浮"效果 */
  function syncSearchStuck() {
    const d = state.dialog;
    const w = d && d.body.querySelector('.search-wrap');
    if (w) w.classList.toggle('stuck', d.body.scrollTop > 4);
  }
  function buildBar() {
    const view = state.view;
    const title = view === 'editor' ? (state.editId ? '编辑填充项' : '新建填充项')
      : view === 'general' ? '通用设置' : view === 'vars' ? '模板变量' : '快速填充';
    const lead = view === 'list'
      ? h('div', { class: 'bar-icon' }, icon('keyboard'))
      : iconButton('arrow_back', '返回', goBack);
    const trail = [];
    if (view === 'list') trail.push(iconButton('settings', '通用设置', () => setView('general')));
    trail.push(iconButton('close', '关闭', closePanel));
    return [lead, h('div', { class: 'bar-title', text: title }), ...trail];
  }
  /** 构建当前视图：body 为滚动区域内容，footer 为固定在底部的操作区 */
  function buildView() {
    if (state.view === 'editor') {
      const r = buildEditor();
      return { body: [r.view], footer: [r.footer] };
    }
    if (state.view === 'general') return { body: [buildGeneral()], footer: [] };
    if (state.view === 'vars') return { body: [buildVars()], footer: [] };
    return { body: [buildList()], footer: [] };
  }

  /* 列表视图 */
  function buildList() {
    const content = h('div', { class: 'list-content' });
    const kids = [content];
    let refresh = () => renderListContent(content);
    if (state.snippets.length >= 6) {
      // 输入过程中不重建搜索框（否则会打断输入法的中文输入，也会丢失焦点），只刷新下方的列表
      const clearBtn = iconButton('close', '清除搜索', () => { search.value = ''; state.search = ''; refresh(); search.focus(); });
      const search = h('input', {
        type: 'text', placeholder: '搜索填充项', 'aria-label': '搜索填充项', value: state.search,
        autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search',
        oninput: () => { state.search = search.value; refresh(); },
      });
      refresh = () => {
        clearBtn.style.display = state.search.trim() ? '' : 'none';
        renderListContent(content);
      };
      kids.unshift(h('div', { class: 'search-wrap' }, h('div', { class: 'search' }, icon('search', 20), search, clearBtn)));
    }
    refresh();
    return kids;
  }
  /** 刷新列表区域（空状态 / 提示 / 过滤后的填充项） */
  function renderListContent(container) {
    if (!state.snippets.length) {
      container.replaceChildren(h('div', { class: 'empty' }, icon('keyboard'),
        h('div', { class: 'empty-title', text: '还没有填充项' }),
        h('div', { class: 'empty-text', text: '添加一条常用内容并设置快捷键，之后在任何页面的输入框中按下快捷键，即可一键填充。' }),
        button('filled', '添加填充项', () => openEditor(null))));
      return;
    }
    const q = state.search.trim().toLowerCase();
    const list = q
      ? state.snippets.filter((s) => (s.name + '\n' + s.content + '\n' + keyLabel(s.key)).toLowerCase().includes(q))
      : state.snippets;
    const kids = [h('div', { class: 'hint' }, icon('info'), h('span', { text: '聚焦输入框后按下快捷键，即可一键填充对应的内容。' }))];
    if (!list.length) kids.push(h('div', { class: 'empty-sm', text: '没有匹配的填充项' }));
    else kids.push(h('div', { class: 'list' }, list.map(listItem)));
    container.replaceChildren(...kids);
  }
  function listItem(snip) {
    const preview = renderTemplate(snip.content.split('\n')[0]);
    const sub = (snip.key ? keyLabel(snip.key) + ' · ' : '') + preview;
    return h('div', { class: 'item state', role: 'button', tabindex: '0',
      onclick: () => openEditor(snip.id),
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEditor(snip.id); } } },
      h('div', { class: 'badge', title: snip.key ? keyLabel(snip.key) : '未设置快捷键' }, snip.key ? mainKeyLabel(snip.key) : icon('notes', 20)),
      h('div', { class: 'item-text' }, h('div', { class: 'item-title', text: snip.name }), h('div', { class: 'item-sub', text: sub })),
      h('div', { class: 'item-actions' },
        (() => { const b = iconButton('delete', '删除「' + snip.name + '」', (e) => { e.stopPropagation(); deleteSnippet(snip.id); }); b.classList.add('danger'); return b; })(),
        iconButton('edit', '编辑「' + snip.name + '」', (e) => { e.stopPropagation(); openEditor(snip.id); })));
  }
  /** 删除填充项，并通过消息条提供撤销 */
  function deleteSnippet(id) {
    const idx = state.snippets.findIndex((s) => s.id === id);
    if (idx < 0) return;
    const removed = state.snippets.splice(idx, 1)[0];
    persist();
    if (state.dialog) {
      if (state.view === 'editor') setView('list'); else renderDialog(true);
    }
    showSnack('已删除「' + removed.name + '」', { label: '撤销', onClick: () => {
      state.snippets.splice(Math.min(idx, state.snippets.length), 0, removed);
      persist();
      if (state.dialog && state.view === 'list') renderDialog(true);
    } }, 6000);
  }

  /* ---------- 模板变量相关组件 ---------- */
  /** MD3 辅助标签（assist chip） */
  function chip(label, iconName, onClick) {
    return h('button', { class: 'chip state', type: 'button', title: label, onclick: onClick },
      iconName ? icon(iconName, 18) : null, h('span', { text: label }));
  }
  /** 可插入的变量标签：内置变量（shortOnly 时仅常用项）+ 自定义变量 */
  function variableChips(onPick, shortOnly) {
    const list = BUILTIN_VARS.filter((b) => !shortOnly || b.short)
      .map((b) => chip('{{' + b.name + '}}', null, () => onPick('{{' + b.name + '}}')));
    state.settings.variables.forEach((v) => list.push(chip('{{' + v.name + '}}', null, () => onPick('{{' + v.name + '}}'))));
    return list;
  }
  /** 在输入框光标处插入文本（替换选区），并把光标移到插入内容之后 */
  function insertAtCaret(input, text) {
    input.focus({ preventScroll: true });
    const s = input.selectionStart == null ? input.value.length : input.selectionStart;
    const e = input.selectionEnd == null ? s : input.selectionEnd;
    try { input.setRangeText(text, s, e, 'end'); } catch (_) { input.value = input.value.slice(0, s) + text + input.value.slice(e); }
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function openVars(from) {
    state.varsReturn = from;
    setView('vars');
  }
  /* 模板变量视图：内置变量说明 + 自定义变量管理 */
  function buildVars() {
    const f = state.varsForm;
    const nameF = makeField({ label: '变量名', value: f.name, helper: '填入 {{}} 中使用的名称，可用字母、数字、下划线、中划线或中文',
      onInput: (v) => { f.name = v; } });
    const valueF = makeField({ label: '取值', value: f.value, helper: '可以包含其他变量，如 {{date}} 或另一个自定义变量',
      onInput: (v) => { f.value = v; } });
    const resetForm = () => { state.varsForm = { name: '', value: '', editing: null }; renderDialog(true); };
    function save() {
      const name = f.name.trim();
      if (!name) { nameF.setError('请输入变量名'); return; }
      if (/[{}:|\s]/.test(name)) { nameF.setError('变量名不能包含空格、花括号、冒号或竖线'); return; }
      if (BUILTIN_MAP[name]) { nameF.setError('「' + name + '」是内置变量，请换一个名称'); return; }
      if (f.editing !== name && state.settings.variables.some((v) => v.name === name)) { nameF.setError('已有同名变量'); return; }
      nameF.setError('');
      const list = state.settings.variables;
      const idx = list.findIndex((v) => v.name === f.editing);
      if (idx >= 0) list[idx] = { name, value: f.value }; else list.push({ name, value: f.value });
      persist();
      state.varsForm = { name: '', value: '', editing: null };
      renderDialog(true);
      showSnack((idx >= 0 ? '已修改变量 ' : '已添加变量 ') + '{{' + name + '}}');
    }
    function editVar(v) {
      state.varsForm = { name: v.name, value: v.value, editing: v.name };
      renderDialog(true);
      const inp = state.dialog && state.dialog.body.querySelector('input.field-input');
      if (inp) {
        inp.focus({ preventScroll: true });
        inp.scrollIntoView({ block: 'center', behavior: REDUCED ? 'auto' : 'smooth' });
      }
    }
    function deleteVar(name) {
      const idx = state.settings.variables.findIndex((v) => v.name === name);
      if (idx < 0) return;
      const removed = state.settings.variables.splice(idx, 1)[0];
      persist();
      if (state.varsForm.editing === name) state.varsForm = { name: '', value: '', editing: null };
      renderDialog(true);
      showSnack('已删除变量 {{' + name + '}}', { label: '撤销', onClick: () => {
        state.settings.variables.splice(Math.min(idx, state.settings.variables.length), 0, removed);
        persist();
        if (state.dialog && state.view === 'vars') renderDialog(true);
      } }, 6000);
    }
    const custom = state.settings.variables;
    const deleteBtn = (v) => { const b = iconButton('delete', '删除变量 ' + v.name, () => deleteVar(v.name)); b.classList.add('danger'); return b; };
    return h('div', { class: 'form' },
      h('div', { class: 'section', text: '自定义变量' }),
      h('div', { class: 'var-note', text: '把姓名、电话等常用信息定义为变量，在填充内容中用 {{名称}} 引用；修改变量后，所有引用处同步生效。' }),
      nameF.el, valueF.el,
      h('div', { class: 'chips' }, h('span', { class: 'chips-caption', text: '插入变量' }),
        ...variableChips((t) => insertAtCaret(valueF.input, t), false)),
      h('div', { class: 'actions' },
        f.editing ? button('text', '取消编辑', resetForm) : null,
        h('span', { class: 'spacer' }),
        button('filled', f.editing ? '保存修改' : '添加变量', save)),
      h('div', { class: 'list var-custom' },
        custom.length ? custom.map((v) => h('div', { class: 'item' },
          h('div', { class: 'item-text' },
            h('div', { class: 'item-title' }, h('code', { text: '{{' + v.name + '}}' })),
            h('div', { class: 'item-sub', text: renderTemplate(v.value) || '（空）' })),
          h('div', { class: 'item-actions' }, iconButton('edit', '编辑变量 ' + v.name, () => editVar(v)), deleteBtn(v))))
          : h('div', { class: 'empty-sm', text: '还没有自定义变量，在上方填写后点击「添加变量」。' })),
      h('div', { class: 'section', text: '内置变量（日期时间等）' }),
      h('div', { class: 'var-note', text: '写法：{{变量名:格式|偏移}}，格式和偏移都可省略。例如 {{date:YYYY年M月D日}} 输出 '
        + renderTemplate('{{date:YYYY年M月D日}}') + '，{{date|+7d}} 输出一周后的日期，{{datetime|+2h}} 输出两小时后的时间。' }),
      h('div', { class: 'var-list' }, BUILTIN_VARS.map((b) => h('div', { class: 'var-row' },
        h('code', { class: 'var-name', text: '{{' + b.name + '}}' }),
        h('div', { class: 'var-desc' }, h('div', { text: b.desc }),
          h('div', { class: 'var-ex', text: '示例：' + renderTemplate('{{' + b.name + '}}') }))))));
  }

  /* 编辑视图 */
  function openEditor(id) {
    const s = id ? state.snippets.find((x) => x.id === id) : null;
    state.editId = s ? s.id : null;
    state.draft = {
      id: s ? s.id : null,
      name: s ? s.name : '',
      content: s ? s.content : '',
      key: s && s.key ? { c: s.key.c, m: s.key.m.slice(), k: s.key.k } : null,
      mode: s ? s.mode : 'replace',
      selector: s ? s.selector : '',
    };
    if (!state.open) {
      // 面板尚未打开：直接以编辑视图打开，避免连续两段动画
      openPanel();
      state.view = 'editor';
      renderDialog();
    } else {
      setView('editor');
    }
  }
  function buildEditor() {
    const d = state.draft;
    const isExisting = state.snippets.some((s) => s.id === d.id);
    const name = makeField({ label: '名称', value: d.name, helper: '留空则使用内容的第一行', onInput: (v) => { d.name = v; } });
    const previewText = h('div', { class: 'preview-text' });
    const previewBox = h('div', { class: 'preview-box', hidden: true },
      h('div', { class: 'preview-label', text: '填充效果预览（按当前时间计算）' }), previewText);
    const syncPreview = () => {
      const show = hasVars(d.content);
      previewBox.hidden = !show;
      if (show) previewText.textContent = renderTemplate(d.content);
    };
    const content = makeField({ label: '内容', value: d.content, multiline: true, helper: '支持多行文本；可插入模板变量，如 {{date}} 表示当天日期',
      onInput: (v) => { d.content = v; syncPreview(); } });
    syncPreview();
    const keyField = makeKeyField({ label: '快捷键', value: d.key, helper: '需包含 Ctrl、Alt 或 ⌘ 修饰键；留空则不设置', onChange: (v) => { d.key = v; validateKey(); } });
    function validateKey() {
      if (!d.key) { keyField.setError(''); return true; }
      const other = state.snippets.find((s) => s.id !== d.id && sameKey(s.key, d.key));
      if (other) { keyField.setError('与「' + other.name + '」的快捷键冲突'); return false; }
      if (sameKey(d.key, state.settings.panelKey)) { keyField.setError('与「打开面板」快捷键冲突，可在通用设置中修改'); return false; }
      if (sameKey(d.key, state.settings.pickerKey)) { keyField.setError('与「快速选择」快捷键冲突，可在通用设置中修改'); return false; }
      keyField.setError('');
      keyField.setHelper(commonKeyWarning(d.key));
      return true;
    }
    const seg = makeSeg({ options: FILL_MODES, value: d.mode, onChange: (v) => { d.mode = v; } });
    const sel = makeField({ label: '目标输入框（可选）', value: d.selector, helper: '留空则填充当前聚焦的输入框；填写 CSS 选择器可固定填充目标',
      onInput: (v) => { d.selector = v; } });
    const pickBtn = iconButton('search', '从页面选择输入框', () => startPick((s) => { d.selector = s; sel.setValue(s || ''); }, sel.input));
    sel.box.appendChild(pickBtn);
    function save() {
      let ok = true;
      if (!d.content.trim()) { content.setError('内容不能为空'); ok = false; } else content.setError('');
      if (d.selector) {
        try { document.querySelector(d.selector); } catch (_) { sel.setError('CSS 选择器语法无效'); ok = false; }
      }
      if (!validateKey()) ok = false;
      if (!ok) return;
      const snip = normSnippet({ id: d.id || undefined, name: d.name, content: d.content, key: d.key, mode: d.mode, selector: d.selector });
      const idx = state.snippets.findIndex((s) => s.id === snip.id);
      if (idx >= 0) state.snippets[idx] = snip; else state.snippets.unshift(snip);
      persist();
      setView('list');
      showSnack('已保存「' + snip.name + '」');
    }
    function remove() { deleteSnippet(d.id); }
    return {      view: h('div', { class: 'form' },
        h('div', { class: 'section', text: '内容' }), name.el, content.el,
        h('div', { class: 'chips' }, h('span', { class: 'chips-caption', text: '插入变量' }),
          ...variableChips((t) => insertAtCaret(content.input, t), true),
          chip('管理变量', 'settings', () => openVars('editor'))),
        previewBox,
        h('div', { class: 'section', text: '快捷键与填充方式' }), keyField.el,
        h('div', { class: 'row row-static', style: 'padding-left:16px' }, seg),
        h('div', { class: 'section', text: '高级' }), sel.el),
      footer: h('div', { class: 'actions' },
        isExisting ? button('text danger', '删除', remove) : null,
        h('span', { class: 'spacer' }),
        button('text', '取消', goBack),
        button('filled', '保存', save)),
    };
  }

  /* 通用设置视图 */
  function buildGeneral() {
    const s = state.settings;
    const save = () => persist();
    const pk = makeKeyField({ label: '打开面板', value: s.panelKey, helper: '', onChange: (v) => { s.panelKey = v; validate(); save(); } });
    const kk = makeKeyField({ label: '快速选择', value: s.pickerKey, helper: '按下后弹出列表，用 ↑↓ 和 Enter 选择', onChange: (v) => { s.pickerKey = v; validate(); save(); } });
    function validate() {
      if (s.panelKey && s.pickerKey && sameKey(s.panelKey, s.pickerKey)) {
        pk.setError('与「快速选择」快捷键冲突'); kk.setError('与「打开面板」快捷键冲突');
        return;
      }
      pk.setError(''); kk.setError('');
      pk.setHelper(commonKeyWarning(s.panelKey));
      kk.setHelper(commonKeyWarning(s.pickerKey));
      if (s.panelKey) {
        const hit = state.snippets.find((x) => sameKey(x.key, s.panelKey));
        if (hit) pk.setError('与填充项「' + hit.name + '」冲突，面板快捷键优先生效');
      }
      if (s.pickerKey) {
        const hit = state.snippets.find((x) => sameKey(x.key, s.pickerKey));
        if (hit) kk.setError('与填充项「' + hit.name + '」冲突，快速选择快捷键优先生效');
      }
    }
    validate();
    const swEnabled = makeSwitch({ title: '启用快捷键', desc: '关闭后所有快捷键暂停响应', checked: s.enabled, onChange: (v) => { s.enabled = v; save(); } });
    const swFab = makeSwitch({ title: '显示悬浮按钮', desc: '页面右下角的快捷入口，可拖动', checked: s.showFab, onChange: (v) => { s.showFab = v; save(); } });
    const swNotify = makeSwitch({ title: '填充后显示提示', desc: '填充成功或失败时显示消息条', checked: s.notify, onChange: (v) => { s.notify = v; save(); } });
    const theme = makeSeg({ options: THEME_OPTIONS, value: s.theme, onChange: (v) => { s.theme = v; save(); } });
    return h('div', { class: 'form' },
      h('div', { class: 'section', text: '快捷键' }),
      swEnabled.el, pk.el, kk.el,
      h('div', { class: 'section', text: '外观与行为' }),
      swFab.el, swNotify.el,
      h('div', { class: 'row row-static' }, h('div', { class: 'row-text' }, h('div', { class: 'row-title', text: '外观' })), theme),
      h('div', { class: 'section', text: '模板变量' }),
      h('div', {
        class: 'row state', role: 'button', tabindex: '0',
        onclick: () => openVars('general'),
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openVars('general'); } },
      }, h('div', { class: 'row-text' },
        h('div', { class: 'row-title', text: '自定义变量' }),
        h('div', { class: 'row-desc', text: '在内容中用 {{名称}} 引用姓名、电话等常用信息，也可查看日期时间等内置变量' })),
        h('span', { class: 'row-value', text: s.variables.length ? s.variables.length + ' 个' : '' }), icon('chevron_right')));
  }

  /* ---------- 10. 快速选择 ---------- */
  function togglePicker() { if (state.picker) closePicker(); else openPicker(); }
  function openPicker() {
    ensureHost();
    reloadData();
    if (state.open) return;
    if (!state.snippets.length) {
      showSnack('还没有填充项，先添加一条吧', { label: '添加', onClick: () => openEditor(null) });
      return;
    }
    closePicker();
    const items = state.snippets;
    const list = h('div', { class: 'picker-list', role: 'listbox' }, items.map((s, i) => h('div', {
      class: 'pick-item state', role: 'option', 'data-i': i,
      onmousedown: (e) => e.preventDefault(),
      onclick: () => choosePick(s),
      onpointermove: () => setPickIndex(i),
    }, h('div', { class: 'item-text' }, h('div', { class: 'item-title', text: s.name }),
      h('div', { class: 'item-sub', text: renderTemplate(s.content.split('\n')[0]) })),
    s.key ? h('div', { class: 'pick-key' }, ...keycaps(s.key)) : null)));
    const el = h('div', { class: 'picker', role: 'dialog', 'aria-label': '快速选择填充项' },
      h('div', { class: 'picker-head', text: '选择要填充的内容' }), list,
      h('div', { class: 'picker-foot' }, h('span', { text: '↑↓ 选择' }), h('span', { text: 'Enter 填充' }), h('span', { text: 'Esc 关闭' })));
    root.appendChild(el);
    state.picker = { el, items, index: -1 };
    setPickIndex(0);
  }
  function closePicker() {
    if (state.picker) { state.picker.el.remove(); state.picker = null; }
  }
  function setPickIndex(i) {
    const p = state.picker;
    if (!p || !p.items.length) return;
    p.index = (i + p.items.length) % p.items.length;
    const nodes = p.el.querySelectorAll('.pick-item');
    nodes.forEach((n, j) => n.classList.toggle('active', j === p.index));
    if (nodes[p.index]) nodes[p.index].scrollIntoView({ block: 'nearest' });
  }
  function choosePick(s) { closePicker(); fillSnippet(s); }
  function handlePickerKey(e) {
    const p = state.picker;
    if (!p) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); e.stopImmediatePropagation();
      setPickIndex(p.index + (e.key === 'ArrowDown' ? 1 : -1));
      return true;
    }
    if (e.key === 'Enter') {
      if (p.index >= 0 && p.items[p.index]) {
        e.preventDefault(); e.stopImmediatePropagation();
        choosePick(p.items[p.index]);
        return true;
      }
      closePicker();
      return false;
    }
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closePicker(); return true; }
    // 用户继续输入：关闭选择器并把按键交还给输入框
    if (e.key === 'Tab' || e.key === 'Backspace' || e.key === 'Delete' || e.key.length === 1) { closePicker(); return false; }
    return false;
  }

  /* ---------- 11. 页面元素拾取 ---------- */
  let pickSession = null;
  function startPick(cb, focusAfter) {
    const d = state.dialog;
    if (!d || pickSession) return;
    stopRecorder();
    state.picking = true;
    d.dialog.style.visibility = 'hidden';
    d.scrim.style.pointerEvents = 'none';
    d.scrim.style.background = 'transparent';
    const hl = h('div', { class: 'pick-hl', style: 'display:none' });
    const hint = h('div', { class: 'pick-hint' }, icon('touch_app', 20), h('span', { text: '请点击要填充的输入框' }), h('span', { class: 'esc', text: 'Esc 取消' }));
    root.appendChild(hl); root.appendChild(hint);
    const session = {
      move: (e) => {
        const el = e.composedPath && e.composedPath()[0];
        if (!el || el.nodeType !== 1 || root.contains(el) || el === document.documentElement || el === document.body) { hl.style.display = 'none'; return; }
        const r = el.getBoundingClientRect();
        hl.style.display = '';
        Object.assign(hl.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      },
      click: (e) => {
        e.preventDefault(); e.stopImmediatePropagation();
        const el = e.composedPath && e.composedPath()[0];
        if (!el || el.nodeType !== 1 || root.contains(el)) return;
        finishPick(selectorOf(el));
      },
      key: (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); finishPick(null); }
      },
    };
    pickSession = { hl, hint, cb, session, focusAfter };
    window.addEventListener('pointermove', session.move, true);
    window.addEventListener('click', session.click, true);
    window.addEventListener('keydown', session.key, true);
  }
  function finishPick(selector) {
    const p = pickSession;
    if (!p) return;
    pickSession = null;
    window.removeEventListener('pointermove', p.session.move, true);
    window.removeEventListener('click', p.session.click, true);
    window.removeEventListener('keydown', p.session.key, true);
    p.hl.remove(); p.hint.remove();
    state.picking = false;
    const d = state.dialog;
    if (d) { d.dialog.style.visibility = ''; d.scrim.style.pointerEvents = ''; d.scrim.style.background = ''; }
    if (selector != null) p.cb(selector);
    if (d && p.focusAfter) p.focusAfter.focus({ preventScroll: true });
  }
  function selectorOf(el) {
    const esc = (s) => (window.CSS && CSS.escape) ? CSS.escape(s) : s.replace(/([^\w-])/g, '\\$1');
    if (el.id && document.querySelectorAll('#' + esc(el.id)).length === 1) return '#' + esc(el.id);
    for (const a of ['name', 'placeholder', 'aria-label', 'data-testid']) {
      const v = el.getAttribute(a);
      if (!v) continue;
      const s = el.tagName.toLowerCase() + '[' + a + '="' + v.replace(/"/g, '\\"') + '"]';
      try { if (document.querySelectorAll(s).length === 1) return s; } catch (_) { /* ignore */ }
    }
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && cur !== document.body && cur !== document.documentElement) {
      let part = cur.tagName.toLowerCase();
      if (cur.id) { parts.unshift('#' + esc(cur.id)); break; }
      const parent = cur.parentElement;
      if (parent) {
        const same = Array.prototype.filter.call(parent.children, (c) => c.tagName === cur.tagName);
        if (same.length > 1) part += ':nth-of-type(' + (same.indexOf(cur) + 1) + ')';
      }
      parts.unshift(part);
      cur = parent;
    }
    return parts.join(' > ');
  }

  /* ---------- 12. 填充逻辑 ---------- */
  function getDeepActive() {
    let el = document.activeElement, n = 0;
    while (el && n++ < 6) {
      if (el.tagName === 'IFRAME') {
        let inner = null;
        try { inner = el.contentDocument && el.contentDocument.activeElement; } catch (_) { /* 跨域 iframe */ }
        if (!inner || inner === el) break;
        el = inner;
        continue;
      }
      if (el.shadowRoot && el.shadowRoot.activeElement && el.shadowRoot.activeElement !== el) { el = el.shadowRoot.activeElement; continue; }
      break;
    }
    return el;
  }
  function isEditable(el) {
    if (!el || el.nodeType !== 1 || el.disabled || el.readOnly) return false;
    const tag = el.tagName;
    if (tag === 'TEXTAREA') return true;
    if (tag === 'INPUT') return !NON_TEXT_INPUTS.includes((el.type || 'text').toLowerCase());
    return el.isContentEditable === true;
  }
  const isVisible = (el) => !!el && el.isConnected && el.getClientRects().length > 0;
  function setValueNative(el, value) {
    let proto = el, setter = null;
    while (proto && !setter) {
      const d = Object.getOwnPropertyDescriptor(proto, 'value');
      if (d && d.set) setter = d.set;
      proto = Object.getPrototypeOf(proto);
    }
    if (setter) setter.call(el, value); else el.value = value;
  }
  function fire(el, type) {
    let ev;
    try { ev = type === 'input' ? new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertText', data: null }) : new Event(type, { bubbles: true, composed: true }); }
    catch (_) { ev = new Event(type, { bubbles: true, composed: true }); }
    el.dispatchEvent(ev);
  }
  /** 直接改值并派发事件（兼容 React / Vue 等受控输入）。@returns {string} 所用方式 */
  function fillBySetter(el, content, mode) {
    const cur = typeof el.value === 'string' ? el.value : '';
    let val = content, caret = content.length;
    if (mode === 'append') { val = cur + content; caret = val.length; }
    else if (mode === 'cursor') {
      let s = cur.length, t = cur.length;
      try { if (el.selectionStart != null) { s = el.selectionStart; t = el.selectionEnd == null ? s : el.selectionEnd; } } catch (_) { /* ignore */ }
      val = cur.slice(0, s) + content + cur.slice(t);
      caret = s + content.length;
    }
    setValueNative(el, val);
    try { if (typeof el.setSelectionRange === 'function') el.setSelectionRange(caret, caret); } catch (_) { /* ignore */ }
    fire(el, 'input');
    fire(el, 'change');
    return 'input-setter';
  }
  /**
   * 通过浏览器原生输入通道写入（等同用户键入）：依次触发 beforeinput → 值变更 → input，
   * 事件带有 inputType 与输入内容。画布类应用（在线表格、在线文档、代码编辑器）的隐藏输入框
   * 通常只认这种方式。仅对已聚焦的输入框有效；不支持时返回 false，由调用方回退。
   */
  function insertNative(el, content, mode) {
    if (typeof document.execCommand !== 'function') return false;
    let fired = false;
    const onInput = () => { fired = true; };
    el.addEventListener('input', onInput, true);
    try {
      const len = (el.value || '').length;
      if (mode === 'replace') el.select();
      else if (mode === 'append') el.setSelectionRange(len, len);
      const ok = document.execCommand('insertText', false, content) === true;
      return ok && fired;
    } catch (_) {
      return false;
    } finally {
      el.removeEventListener('input', onInput, true);
    }
  }
  /**
   * 向输入框 / 文本域写入内容。allowFocus 为 true 时（目标是用户正在操作的位置），
   * 会先聚焦目标再走原生输入通道；否则不改变焦点，直接改值。
   * @returns {string} 所用方式，供提示与诊断使用
   */
  function fillElement(el, content, mode, allowFocus) {
    if (el.isContentEditable) return fillContentEditable(el, content, mode);
    if (getDeepActive() !== el) {
      if (!allowFocus) return fillBySetter(el, content, mode);
      try { el.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
      if (getDeepActive() !== el) return fillBySetter(el, content, mode);
    }
    if (insertNative(el, content, mode)) return 'input-native';
    return fillBySetter(el, content, mode);
  }
  /**
   * 找不到可识别的输入框时的兜底，常见于画布类应用（在线表格、在线文档、白板）：
   * 向当前焦点派发一个粘贴事件，由应用自己的粘贴逻辑把内容写入（例如写入选中的单元格）。
   * 注意：这里刻意不使用 execCommand 直接写入——焦点不在输入框上时，它会作用于页面里
   * 别处残留的选区，可能把内容误写进上一个输入框。
   * @returns {string|null} 生效返回 'focus-paste'，应用未处理则返回 null
   */
  function insertAtFocus(content) {
    try {
      const dt = new DataTransfer();
      dt.setData('text/plain', content);
      let ev = null;
      try { ev = new ClipboardEvent('paste', { bubbles: true, cancelable: true, composed: true, clipboardData: dt }); } catch (_) { ev = null; }
      if (!ev) return null;
      if (!ev.clipboardData) Object.defineProperty(ev, 'clipboardData', { value: dt });
      const active = getDeepActive();
      const target = active && active.nodeType === 1 && active !== document.documentElement ? active : document.body;
      if (target && !target.dispatchEvent(ev)) return 'focus-paste'; // 应用调用了 preventDefault，表示已处理粘贴
    } catch (_) { /* ignore */ }
    return null;
  }
  function fillContentEditable(el, content, mode) {
    el.focus({ preventScroll: true });
    const sel = window.getSelection();
    let ok = false;
    try {
      const r = document.createRange();
      if (mode === 'replace') { r.selectNodeContents(el); sel.removeAllRanges(); sel.addRange(r); }
      else if (mode === 'append') { r.selectNodeContents(el); r.collapse(false); sel.removeAllRanges(); sel.addRange(r); }
      else if (!sel.rangeCount || !el.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        r.selectNodeContents(el); r.collapse(false); sel.removeAllRanges(); sel.addRange(r);
      }
      ok = document.execCommand('insertText', false, content) === true;
    } catch (_) { ok = false; }
    if (!ok) {
      const text = el.innerText || el.textContent || '';
      el.textContent = mode === 'replace' ? content : text + content;
      fire(el, 'input');
    }
    return 'contenteditable';
  }
  async function copyText(text) {
    try { if (typeof GM_setClipboard === 'function') { GM_setClipboard(text, 'text'); return true; } } catch (_) { /* ignore */ }
    try { await navigator.clipboard.writeText(text); return true; } catch (_) { /* ignore */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) { return false; }
  }
  /** 是否为脚本自身界面内的元素 */
  function insideOwnUi(el) {
    try { return !!el && typeof el.getRootNode === 'function' && el.getRootNode() === root; } catch (_) { return false; }
  }
  /** 诊断信息：简要描述一个元素的关键属性 */
  function describeEl(el) {
    if (!el || el.nodeType !== 1) return String(el ? el.nodeName : null);
    const r = el.getBoundingClientRect();
    const cls = String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : (el.className || '')).slice(0, 80);
    let inShadow = false;
    try { inShadow = el.getRootNode() !== document; } catch (_) { /* ignore */ }
    return '<' + el.tagName.toLowerCase() + '>' + (el.id ? '#' + el.id : '') + ' class=' + JSON.stringify(cls) +
      ' type=' + (el.type || '-') + ' contenteditable=' + el.isContentEditable + ' readonly=' + !!el.readOnly +
      ' disabled=' + !!el.disabled + ' tabindex=' + el.tabIndex + ' size=' + Math.round(r.width) + 'x' + Math.round(r.height) +
      ' inShadow=' + inShadow;
  }
  /** 生成诊断报告（配合油猴菜单中的「诊断」命令使用） */
  function buildDiagReport(e) {
    const ae = getDeepActive();
    const s = state.settings;
    const hit = state.snippets.find((x) => matchesKey(e, x.key));
    const which = matchesKey(e, s.panelKey) ? '打开面板' : matchesKey(e, s.pickerKey) ? '快速选择'
      : hit ? '填充项「' + hit.name + '」' : '无（未匹配任何快捷键）';
    return [
      '[QuickFill 诊断 v' + VERSION + ']',
      '页面: ' + location.href.slice(0, 120) + (IS_TOP ? '' : '（运行于 iframe 内）'),
      'iframe 数量: ' + document.querySelectorAll('iframe').length + '；快捷键总开关: ' + (s.enabled ? '开' : '关'),
      '按键: key=' + e.key + ' code=' + e.code + ' alt=' + e.altKey + ' ctrl=' + e.ctrlKey + ' shift=' + e.shiftKey +
        ' meta=' + e.metaKey + ' repeat=' + e.repeat + ' isComposing=' + e.isComposing,
      '匹配结果: ' + which,
      '当前焦点元素: ' + describeEl(ae),
      '焦点元素是否可输入: ' + isEditable(ae) + '；上次聚焦的输入框: ' + describeEl(state.lastEditable),
      '本次写入方式: ' + (state.lastFill || '无'),
      '原生输入通道可用: ' + (typeof document.execCommand === 'function'),
    ].join('\n');
  }
  function fillSnippet(snip) {
    let how = null, reason = '';
    const content = renderTemplate(snip.content); // 填充时才计算模板变量，保证日期时间是"当下"的值
    if (snip.selector) {
      // 指定了目标：固定填充该元素，不改变当前焦点
      let target = null;
      try { target = document.querySelector(snip.selector); } catch (_) { target = null; }
      if (isEditable(target)) {
        try { how = fillElement(target, content, snip.mode, false); } catch (_) { how = null; }
        if (!how) reason = '填充失败';
      } else reason = '未找到目标输入框「' + snip.selector + '」';
    } else {
      const ae = getDeepActive();
      const last = state.lastEditable;
      const tryFill = (el) => {
        if (!isEditable(el) || !isVisible(el)) return null;
        try { return fillElement(el, content, snip.mode, true); } catch (_) { return null; }
      };
      const lastUsable = isEditable(last) && isVisible(last) && last !== ae;
      // 焦点位于一个可聚焦但不可输入的控件上（如画布、表格网格），而不是脚本自身的界面
      const controlFocused = !!ae && ae !== document.body && ae !== document.documentElement && !insideOwnUi(ae) && ae.tabIndex >= 0;
      how = tryFill(ae);                                                  // 1) 当前聚焦的输入框
      if (!how && !controlFocused && lastUsable) how = tryFill(last);     // 2) 焦点在空白处：沿用上一次聚焦的输入框
      if (!how) how = insertAtFocus(content);                             // 3) 向当前位置发送粘贴事件（画布 / 网格类应用）
      if (!how && controlFocused && lastUsable) how = tryFill(last);      // 4) 仍未生效：回退到上一次聚焦的输入框
      if (!how) reason = (lastUsable || isEditable(ae)) ? '填充失败' : (controlFocused ? '当前位置无法直接写入' : '请先点击一个输入框');
    }
    state.lastFill = how || '无';
    if (how) {
      // 从设置面板中触发填充时，焦点不要留在面板背后的网页里
      if (state.open && state.dialog) { try { state.dialog.dialog.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
      if (state.settings.notify) showSnack('已填充「' + snip.name + '」');
    } else {
      copyText(content).then((ok) => showSnack(ok ? reason + '，已复制到剪贴板' : reason));
    }
  }

  /* ---------- 13. 键盘路由 ---------- */
  const consume = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  function onKeyDown(e) {
    handleKeyDown(e);
    // 诊断模式：记录激活后的下一次带修饰键的按键，并把现场信息复制到剪贴板
    if (state.diag && (e.altKey || e.ctrlKey || e.metaKey)) {
      state.diag = false;
      copyText(buildDiagReport(e)).then((ok) => showSnack(ok ? '诊断信息已复制到剪贴板，请粘贴发送给开发者' : '诊断信息复制失败', null, 8000));
    }
  }
  function handleKeyDown(e) {
    if (recorder) { recorderKey(e); return; }
    if (state.picking) return;
    if (state.picker && handlePickerKey(e)) return;
    if (state.open) {
      const d = state.dialog;
      // 焦点圈定：Tab / Shift+Tab 在对话框内循环
      if (e.key === 'Tab' && d) {
        const f = Array.prototype.filter.call(
          d.dialog.querySelectorAll('button, input, textarea, [tabindex]'),
          (n) => !n.disabled && n.tabIndex >= 0 && n.getClientRects().length > 0);
        const ae = root.activeElement;
        const idx = f.indexOf(ae);
        if (!f.length) { consume(e); return; }
        if (idx === -1) { consume(e); f[e.shiftKey ? f.length - 1 : 0].focus(); return; }
        if (!e.shiftKey && idx === f.length - 1) { consume(e); f[0].focus(); return; }
        if (e.shiftKey && idx === 0) { consume(e); f[f.length - 1].focus(); return; }
        return;
      }
      if (e.key === 'Escape' && !e.isComposing) { consume(e); if (state.view === 'list') closePanel(); else goBack(); return; }
      // 面板打开时再次按下面板快捷键 → 关闭（输入法组词期间的按键不处理）
      if (!e.isComposing && matchesKey(e, state.settings.panelKey)) { consume(e); closePanel(); }
      return;
    }
    if (e.isComposing || !(e.ctrlKey || e.altKey || e.metaKey)) return;
    const now = Date.now();
    if (now - lastSync > 200) { lastSync = now; reloadData(); }
    const s = state.settings;
    if (!s.enabled || e.repeat) return;
    if (matchesKey(e, s.panelKey)) { consume(e); openPanel(); return; }
    if (matchesKey(e, s.pickerKey)) { consume(e); togglePicker(); return; }
    const snip = state.snippets.find((x) => matchesKey(e, x.key));
    if (snip) { consume(e); closePicker(); fillSnippet(snip); }
  }
  function onFocusIn() {
    const el = getDeepActive();
    if (isEditable(el)) state.lastEditable = el;
  }

  /* ---------- 14. 初始化 ---------- */
  function startUi() {
    ensureHost();
    if (typeof MutationObserver === 'function' && document.documentElement) {
      new MutationObserver(() => { if (!host.isConnected) ensureHost(); }).observe(document.documentElement, { childList: true });
    }
  }
  function init() {
    // 脚本以 document-start 注入：最先注册键盘监听，抢在页面脚本之前，
    // 避免按键被应用在捕获阶段的监听器拦截（在线表格 / 文档类应用常见）
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('focusin', onFocusIn, true);
    reloadData();
    if (document.documentElement) startUi();
    else if (typeof MutationObserver === 'function') {
      const mo = new MutationObserver(() => { if (document.documentElement) { mo.disconnect(); startUi(); } });
      mo.observe(document, { childList: true });
    } else {
      document.addEventListener('DOMContentLoaded', startUi, { once: true });
    }
    window.addEventListener('resize', applyFabPos);
    window.addEventListener('focus', reloadData);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reloadData(); });
    if (!GM_OK) {
      window.addEventListener('storage', (ev) => { if (ev.key && ev.key.indexOf(LS_PREFIX) === 0) reloadData(); });
    }
    // 点击选择器外部时关闭
    window.addEventListener('pointerdown', (e) => {
      if (!state.picker) return;
      const t = e.composedPath ? e.composedPath()[0] : e.target;
      if (!state.picker.el.contains(t)) closePicker();
    }, true);
    if (typeof GM_registerMenuCommand === 'function') {
      GM_registerMenuCommand('打开设置面板', () => { ensureHost(); openPanel(); });
      GM_registerMenuCommand('快速选择填充项', () => { ensureHost(); reloadData(); openPicker(); });
      // 快捷键在某个网站上无效时，收集现场信息（焦点元素、匹配情况、写入方式）
      GM_registerMenuCommand('诊断：快捷键无效时点这里', () => {
        ensureHost();
        state.diag = true;
        showSnack('请在 10 秒内按下无法生效的快捷键，诊断信息将自动复制', null, 10000);
      });
    }
  }
  init();
})();
