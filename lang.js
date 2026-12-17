/* الدولية — طبقة اللغة: عربي/إنجليزي، تبديل فوري، اتجاه RTL/LTR، وحفظ الاختيار */
(function () {
  var EN = (window.DWEN && window.DWEN.ui) || {};
  var CATS = (window.DWEN && window.DWEN.cats) || {};
  var GROUPS = (window.DWEN && window.DWEN.groups) || {};
  var PRD = window.DWPRD || {};
  var KEY = 'dw_lang_v1';
  var lang = 'ar';
  try { var s = localStorage.getItem(KEY); if (s === 'en' || s === 'ar') lang = s; } catch (e) {}

  /* قاموس موحّد: نصوص الواجهة + أسماء الأقسام والمجموعات */
  var DICT = {};
  function add(k, v) { if (k && v && !DICT[k]) DICT[k] = v; }
  Object.keys(CATS).forEach(function (k) { add(k, CATS[k]); });
  Object.keys(GROUPS).forEach(function (k) { add(k, GROUPS[k]); });
  Object.keys(EN).forEach(function (k) { add(k, EN[k]); });

  /* قواعد للنصوص المركّبة (أعداد/عدّادات) */
  var RULES = [
    [/^(\d+)\s*صنف\s*·\s*مطاعم$/, '$1 items · Restaurants'],
    [/^(\d+)\s*صنف\s*·\s*كافيهات$/, '$1 items · Cafés'],
    [/^(\d+)\s*صنف\s*في القسم$/, '$1 items in this category'],
    [/^(\d+)\s*صنف$/, '$1 items'],
    [/^(\d+)\s*نتيجة لـ\s*«(.+)»$/, '$1 results for “$2”'],
    [/^في السلة\s*×\s*(\d+)$/, 'In cart ×$1'],
    [/^في السلة:\s*(\d+)\s*—\s*زود كمية$/, 'In cart: $1 — add more'],
    [/^الكمية بقت\s*(\d+)\s*في السلة$/, 'Quantity is now $1 in the cart'],
    [/^كود:\s*([A-Za-z0-9]+)\s*·\s*(\S+)\s*ج\.م للواحد$/, 'Code: $1 · $2 EGP each'],
    [/^كود:\s*([A-Za-z0-9]+)\s*·\s*من غير سعر مطبوع$/, 'Code: $1 · price on request']
  ];

  function tr(text) {
    var t = String(text);
    var k = t.trim();
    if (!k) return null;
    if (DICT[k]) return t.replace(k, DICT[k]);
    for (var i = 0; i < RULES.length; i++) if (RULES[i][0].test(k)) return t.replace(k, k.replace(RULES[i][0], RULES[i][1]));
    return null;
  }

  var SKIP = /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|CODE|PRE)$/;
  var saved = [];
  function walk(root, fn) {
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var n;
    while ((n = w.nextNode())) {
      var p = n.parentNode;
      if (!p || SKIP.test(p.nodeName)) continue;
      if (p.closest && p.closest('[data-noi18n]')) continue;
      fn(n);
    }
  }

  function toEN(root) {
    var de = root.querySelectorAll ? root.querySelectorAll('[data-en]') : [];
    for (var k = 0; k < de.length; k++) { var el = de[k]; if (el.getAttribute('data-en')) { if (!el.getAttribute('data-ar-text')) el.setAttribute('data-ar-text', el.textContent); el.textContent = el.getAttribute('data-en'); } }
    walk(root, function (n) {
      var out = tr(n.nodeValue);
      if (out != null) { saved.push([n, n.nodeValue]); n.nodeValue = out; }
    });
    var attrs = [['placeholder', EN], ['aria-label', EN], ['title', EN], ['alt', EN]];
    attrs.forEach(function (a) {
      var els = (root.querySelectorAll ? root.querySelectorAll('[' + a[0] + ']') : []);
      for (var i = 0; i < els.length; i++) {
        var el = els[i], v = el.getAttribute(a[0]), o = tr(v);
        if (o != null) { el.setAttribute('data-ar-' + a[0], v); el.setAttribute(a[0], o); }
      }
    });
    document.title = tr(document.title) || document.title;
  }

  function toAR() {
    var de = document.querySelectorAll('[data-ar-text]');
    for (var k = 0; k < de.length; k++) { de[k].textContent = de[k].getAttribute('data-ar-text'); de[k].removeAttribute('data-ar-text'); }
    for (var i = saved.length - 1; i >= 0; i--) { try { saved[i][0].nodeValue = saved[i][1]; } catch (e) {} }
    saved = [];
    var els = document.querySelectorAll('[data-ar-placeholder],[data-ar-aria-label],[data-ar-title],[data-ar-alt]');
    for (var j = 0; j < els.length; j++) {
      ['placeholder', 'aria-label', 'title', 'alt'].forEach(function (a) {
        var v = els[j].getAttribute('data-ar-' + a);
        if (v != null) { els[j].setAttribute(a, v); els[j].removeAttribute('data-ar-' + a); }
      });
    }
  }

  function apply() {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl';
    document.body.classList.toggle('lang-en', lang === 'en');
    var b = document.getElementById('langBtn');
    if (b) {
      b.setAttribute('aria-label', lang === 'en' ? 'التبديل إلى العربية' : 'Switch to English');
      b.setAttribute('title', lang === 'en' ? 'العربية' : 'English');
      b.innerHTML = lang === 'en'
        ? '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18"/></svg><b>AR</b>'
        : '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18"/></svg><b>EN</b>';
    }
  }

  function refresh() {
    try { if (window.__DWREFRESH) window.__DWREFRESH(); } catch (e) {}
  }

  window.DWLANG = lang;
  window.DWT = function (ar, en) { return lang === 'en' ? en : ar; };
  window.DWCN = function (n) { return lang === 'en' ? (CATS[n] || GROUPS[n] || DICT[n] || n) : n; };
  window.DWGN = function (n) { return lang === 'en' ? (GROUPS[n] || n) : n; };
  window.DWPN = function (id, ar) {
    var p = PRD[id] || {};
    if (lang === 'en') return p.en || ar || id;
    return ar || p.en || id;
  };
  function capz(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  window.DWPD = function (id) {
    var p = PRD[id];
    if (!p) return '';
    return lang === 'en' ? capz(p.de || '') : (p.d || '');
  };
  window.DWSETLANG = function (next) {
    if (next === lang) return;
    lang = next; window.DWLANG = lang;
    try { localStorage.setItem(KEY, lang); } catch (e) {}
    if (lang === 'en') { toEN(document.body); } else { toAR(); }
    apply();
    refresh();
    if (lang === 'en') {
      // أي نص ديناميكي فات الترجمة في الرندر
      toEN(document.body);
    }
    apply();
  };
  window.DWI18N_APPLY = function () { if (lang === 'en') { toEN(document.body); apply(); } };

  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('#langBtn')) {
      e.preventDefault();
      window.DWSETLANG(lang === 'en' ? 'ar' : 'en');
    }
  });

  if (lang === 'en') { toEN(document.body); }
  apply();
})();
