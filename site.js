/* الدولية — طبقة البيانات: بتقرأ الأصناف والإعدادات من قاعدة البيانات، ولو فشلت بتكمل ببيانات النسخة الثابتة */
(function () {
  var SB = window.DW_SUPA || {};
  var started = false;

  function start() {
    if (started) return;
    started = true;
    try {
      if (typeof window.__DWBOOT === 'function') window.__DWBOOT();
    } catch (e) { if (window.console) console.error(e); }
  }

  function bySort(a, b) {
    var sa = (a && a.sort != null) ? a.sort : 0, sb = (b && b.sort != null) ? b.sort : 0;
    if (sa !== sb) return sa - sb;
    return String((a && (a.name || a.n)) || '').localeCompare(String((b && (b.name || b.n)) || ''), 'ar');
  }

  function displayPhone(v) {
    var d = String(v || '').replace(/[^0-9+]/g, '');
    if (d.indexOf('+20') === 0) return '0' + d.slice(3);
    if (d.indexOf('0020') === 0) return '0' + d.slice(4);
    if (d.length === 12 && d.indexOf('20') === 0) return '0' + d.slice(2);
    return d;
  }

  function setText(el, v) {
    var t = el.querySelector('bdi') || el.querySelector('span');
    if (t) { t.textContent = v; return; }
    if (!el.hasAttribute('data-nolabel')) el.textContent = v;
  }

  // صورة الهيرو الافتراضية بقت متوفرة بصيغ أخف بنفس الشكل (WebP ثم JPEG)
  function heroCss(u, base) {
    u = String(u || '');
    if (u !== base) return 'url("' + u + '")';
    var jpeg = 'url("' + base + '")';
    try {
      if (typeof CSS === 'undefined' || !CSS.supports || !CSS.supports('background-image', 'image-set(url("x.jpg") type("image/jpeg"))')) return jpeg;
    } catch (e) { return jpeg; }
    var dot = base.lastIndexOf('.');
    var stem = dot > 0 ? base.slice(0, dot) : base;
    return 'image-set(url("' + stem + '.webp") type("image/webp"),' + jpeg + ')';
  }

  function applySettings(s) {
    if (!s) return;
    var C = window.CONFIG;
    if (C) {
      if (s.wa_order) C.whatsapp = String(s.wa_order).replace(/[^0-9]/g, '');
      if (s.cart_intro) C.cartIntro = s.cart_intro;
      if (s.order_intro) C.orderIntro = s.order_intro;
    }
    var els = document.querySelectorAll('[data-set]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i], k = el.getAttribute('data-set'), v = s[k];
      if (v == null || v === '') continue;
      if (k === 'wa_order') {
        var num = String(v).replace(/[^0-9]/g, '');
        if (el.tagName === 'A') { el.href = 'https://wa.me/' + num; el.target = '_blank'; el.rel = 'noopener'; }
        if (!el.hasAttribute('data-nolabel')) setText(el, displayPhone(num));
      } else if (k.indexOf('phone_') === 0) {
        var d = String(v).replace(/[^0-9+]/g, '');
        if (el.tagName === 'A') el.href = 'tel:' + d;
        setText(el, displayPhone(d));
      } else {
        setText(el, v);
      }
    }
    if (s.hero_image) document.documentElement.style.setProperty('--hero-img', heroCss(s.hero_image, 'assets/brand/hero.jpg'));
    if (s.hero_image_mobile) document.documentElement.style.setProperty('--hero-img-sm', heroCss(s.hero_image_mobile, 'assets/brand/hero-sm.jpg'));
    // JSON-LD phone numbers stay in sync
    try {
      var ld = document.querySelector('script[type="application/ld+json"]');
      if (ld && (s.phone_landline || s.phone_mobile1 || s.phone_mobile2)) {
        var j = JSON.parse(ld.textContent), tels = [];
        if (s.phone_landline) tels.push(String(s.phone_landline).replace(/[^0-9+]/g, ''));
        if (s.phone_mobile1) tels.push(String(s.phone_mobile1).replace(/[^0-9+]/g, ''));
        if (s.phone_mobile2) tels.push(String(s.phone_mobile2).replace(/[^0-9+]/g, ''));
        if (tels.length) { j.telephone = tels; ld.textContent = JSON.stringify(j); }
      }
    } catch (e) { }
  }

  function buildSection(rows, sec) {
    var cats = rows.filter(function (r) { return r.section === sec; }).sort(bySort);
    var out = [];
    cats.forEach(function (c) {
      var gs = [];
      (c.groups || []).slice().sort(bySort).forEach(function (g) {
        var items = [];
        (g.placements || []).slice().sort(bySort).forEach(function (pl) {
          var p = pl.products;
          if (!p || p.active === false) return;
          items.push([p.code, p.name, (p.price == null ? '' : String(p.price)), p.icon || '', p.image_path || '', (p.available === false ? 0 : 1)]);
        });
        if (items.length) gs.push([g.name, items]);
      });
      if (!gs.length) return;
      var tot = 0;
      gs.forEach(function (g) { tot += g[1].length; });
      out.push({ n: c.name, ic: c.icon || 'box', tot: tot, g: gs });
    });
    return {
      base: sec === 'rest' ? 'restaurants' : 'cafes',
      label: sec === 'rest' ? 'مطاعم' : 'كافيهات',
      cats: out
    };
  }

  function applyCatalog(rows) {
    if (!rows || !rows.length) return false;
    var rest = buildSection(rows, 'rest'), cafe = buildSection(rows, 'cafe');
    var ok = false;
    if (rest.cats.length) { window.DATA.rest = rest; ok = true; }
    if (cafe.cats.length) { window.DATA.cafe = cafe; ok = true; }
    return ok;
  }

  function get(path) {
    return fetch(SB.url + '/rest/v1/' + path, {
      headers: { apikey: SB.key, Authorization: 'Bearer ' + SB.key },
      cache: 'no-store'
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  // never leave the site empty: boot with the built-in data if the network is slow or down
  var guard = setTimeout(start, 2200);

  if (!SB.url || !SB.key) { clearTimeout(guard); start(); return; }

  Promise.all([
    get('categories?select=section,name,icon,sort,groups(name,sort,placements(sort,products(code,name,price,icon,image_path,active,available)))'),
    get('settings?select=key,value')
  ]).then(function (res) {
    clearTimeout(guard);
    var rows = res[0] || [], setRows = res[1] || [];
    var settings = {};
    setRows.forEach(function (r) { if (r && r.key) settings[r.key] = r.value; });
    var hadData = applyCatalog(rows);
    if (hadData) window.__DWV = (window.__DWV || 0) + 1;
    applySettings(settings);
    start();
    if (hadData) {
      if (window.__DWREBUILD) { try { window.__DWREBUILD(); } catch (e) { } }
      if (window.__DWROUTE) { try { window.__DWROUTE(); } catch (e) { } }
    }
    // second pass: some settings target markup the app renders on boot
    setTimeout(function () { applySettings(settings); }, 60);
  }).catch(function () {
    clearTimeout(guard);
    start();
  });
})();
