/* لوحة تحكم الدولية — صفحة #/admin
   تسجيل دخول المالك (Supabase Auth) + تعديل الأصناف والأسعار والصور والإعدادات */
(function () {
  var SB = window.DW_SUPA || {};
  var LS = 'dw_admin_sess_v1';
  var S = {
    sess: null, cats: [], groups: [], prods: [], settings: {},
    q: '', cat: 'all', tab: 'dash', shown: 0, page: 60, stats: [], sBusy: false, oq: '', ost: 'all',
    edit: null, editingId: null, root: null, orders: [], oloaded: false, oErr: null, oMore: false, oBusy: false, ordView: null, oPoll: null
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function norm(s) {
    return String(s || '').toLowerCase()
      .replace(/[\u064B-\u065F\u0670]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/\u0640/g, '')
      .replace(/\s+/g, ' ').trim();
  }
  function money(v) {
    if (v === null || v === undefined || v === '') return '';
    var n = Number(v);
    if (isNaN(n)) return String(v);
    return (Math.round(n * 100) / 100).toString();
  }

  function ordErrText(e) {
    var m = String((e && e.message) || e || '');
    if (m.indexOf('PLACEMENT_FAILED') > -1) return 'الصنف ماتضافش — القسم ما اتسجلش، جرّب تاني';
    if (m.indexOf('ORPHAN_PRODUCT') > -1) return 'الصنف اتضاف من غير قسم — امسحه من اللوحة';
    if (m.indexOf('duplicate') > -1) {
      if (m.indexOf('placement') > -1) return 'الصنف موجود بالفعل في القسم ده';
      return 'الكود مستخدم قبل كده';
    }
    return m;
  }

  /* ---------------- session ---------------- */
  function loadSession() {
    try { S.sess = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { S.sess = null; }
  }
  function saveSession(j) {
    S.sess = {
      access_token: j.access_token, refresh_token: j.refresh_token,
      expires_at: Date.now() + ((j.expires_in || 3600) * 1000),
      email: (j.user && j.user.email) || (S.sess && S.sess.email) || ''
    };
    try { localStorage.setItem(LS, JSON.stringify(S.sess)); } catch (e) { }
  }
  function clearSession() {
    S.sess = null;
    try { localStorage.removeItem(LS); } catch (e) { }
  }
  function tokenRequest(body, grant) {
    return fetch(SB.url + '/auth/v1/token?grant_type=' + grant, {
      method: 'POST',
      headers: { apikey: SB.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error(j.error_description || j.msg || j.error || 'تعذر الدخول');
        return j;
      });
    });
  }
  function signIn(email, pass) {
    return tokenRequest({ email: email, password: pass }, 'password').then(saveSession);
  }
  function refresh() {
    if (!S.sess || !S.sess.refresh_token) return Promise.reject(new Error('no session'));
    return tokenRequest({ refresh_token: S.sess.refresh_token }, 'refresh_token').then(saveSession);
  }
  function ensureAuth() {
    if (S.sess && S.sess.expires_at - Date.now() > 90000) return Promise.resolve();
    return refresh().catch(function () { clearSession(); throw new Error('expired'); });
  }

  /* ---------------- api ---------------- */
  function api(path, opts) {
    opts = opts || {};
    var headers = opts.headers || {};
    var isRaw = opts.raw === true;
    delete opts.raw;
    if (opts.body && !isRaw && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    var url = /^https?:/.test(path) ? path : SB.url + path;

    function send() {
      headers['apikey'] = SB.key;
      if (S.sess && S.sess.access_token) headers['Authorization'] = 'Bearer ' + S.sess.access_token;
      return fetch(url, {
        method: opts.method || 'GET',
        headers: headers,
        body: opts.body,
        cache: 'no-store'
      });
    }
    function parse(r) {
      return r.text().then(function (t) {
        if (!r.ok) throw new Error(t || ('HTTP ' + r.status));
        if (!t) return null;
        try { return JSON.parse(t); } catch (e) { return t; }
      });
    }
    // الجلسة بتنتهي بعد ساعة. لو الطلب رجع 401 بنجدّد التوكن مرة ونعيد الطلب،
    // بدل ما نطرد المالك برّه اللوحة ونضيّع السعر اللي هو بيكتبه.
    return send().then(function (r) {
      if (r.status !== 401) return parse(r);
      return refresh().then(send, function () { return null; }).then(function (r2) {
        if (r2 && r2.status !== 401) return parse(r2);
        clearSession();
        try { render(); } catch (e) { }
        throw new Error('انتهت الجلسة — سجّل الدخول تاني');
      });
    });
  }

  function loadAll() {
    return ensureAuth().then(function () {
      return Promise.all([
        api('/rest/v1/categories?select=id,section,name,sort&order=sort.asc'),
        api('/rest/v1/groups?select=id,category_id,name,sort&order=sort.asc'),
        api('/rest/v1/products?select=id,code,system_code,name,price,icon,image_path,active,available,sort_order,placements(group_id)&order=code.asc&limit=3000'),
        api('/rest/v1/settings?select=key,value'),
        loadStats(),
        loadOrders()
      ]);
    }).then(function (r) {
      S.cats = r[0] || [];
      S.groups = r[1] || [];
      S.prods = (r[2] || []).slice().sort(function (a, b) { return String(a.code).localeCompare(String(b.code), 'en', { numeric: true }); });
      S.settings = {};
      (r[3] || []).forEach(function (x) { if (x && x.key) S.settings[x.key] = x.value; });
      S.shown = S.page;
      S.prods.forEach(function (p) { delete p._cats; });
    });
  }

  function prodCatNames(p) {
    if (p._cats) return p._cats;
    var out = [], seen = {};
    (p.placements || []).forEach(function (pl) {
      var g = null, i;
      for (i = 0; i < S.groups.length; i++) if (S.groups[i].id === pl.group_id) { g = S.groups[i]; break; }
      if (!g) return;
      for (i = 0; i < S.cats.length; i++) if (S.cats[i].id === g.category_id) {
        if (!seen[S.cats[i].name]) { seen[S.cats[i].name] = 1; out.push(S.cats[i].name); }
        break;
      }
    });
    p._cats = out;
    return out;
  }

  function catOf(prod) {
    var g = (prod.placements || [])[0];
    if (!g) return null;
    var grp = S.groups.filter(function (x) { return x.id === g.group_id; })[0];
    if (!grp) return null;
    var c = S.cats.filter(function (x) { return x.id === grp.category_id; })[0];
    return c ? { cat: c, group: grp } : null;
  }

  /* ---------------- image handling ---------------- */
  function compress(file, maxSide, quality) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), fr = new FileReader();
      fr.onload = function () { img.src = fr.result; };
      fr.onerror = reject;
      img.onload = function () {
        var w = img.width, h = img.height, sc = Math.min(1, maxSide / Math.max(w, h));
        var cw = Math.round(w * sc), ch = Math.round(h * sc);
        var cv = document.createElement('canvas');
        cv.width = cw; cv.height = ch;
        var ctx = cv.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);
        cv.toBlob(function (b) { b ? resolve(b) : reject(new Error('compress')); }, 'image/jpeg', quality || 0.82);
      };
      img.onerror = reject;
      fr.readAsDataURL(file);
    });
  }
  function uploadImage(blob, name) {
    var path = name.replace(/[^A-Za-z0-9._-]/g, '') + '-' + Date.now() + '.jpg';
    return ensureAuth().then(function () {
      return api('/storage/v1/object/product-images/' + path, {
        method: 'POST', body: blob, raw: true,
        headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'true', 'cache-control': '31536000' }
      });
    }).then(function () {
      return SB.url + '/storage/v1/object/public/product-images/' + path;
    });
  }

  /* ---------------- ui helpers ---------------- */
  function toast(msg, bad) {
    var t = document.getElementById('dwToast');
    if (!t) return;
    t.textContent = msg;
    t.className = 'dw-toast on' + (bad ? ' bad' : '');
    clearTimeout(t._t);
    t._t = setTimeout(function () { t.className = 'dw-toast'; }, 2400);
  }
  function busy(on) {
    var b = document.getElementById('dwBusy');
    if (b) b.className = 'dw-busy' + (on ? ' on' : '');
  }

  var CSS = `
#dwAdmin{position:fixed;inset:0;z-index:900;background:#F7F4EA;color:#12211C;overflow-y:auto;-webkit-overflow-scrolling:touch;text-align:right;
  font-family:"Cairo","Segoe UI",system-ui,-apple-system,"Noto Naskh Arabic",Arial,sans-serif;direction:rtl}
#dwAdmin *{box-sizing:border-box}
#dwAdmin .dw-wrap{max-width:760px;margin:0 auto;padding:0 12px 130px}
#dwAdmin .dw-top{position:sticky;top:0;z-index:5;background:#0B2B22;color:#F4EFE2;padding:12px 14px;display:flex;align-items:center;gap:10px;
  box-shadow:0 10px 24px -18px rgba(0,0,0,.8)}
#dwAdmin .dw-top h1{margin:0;font-size:16px;font-weight:900;flex:1}
#dwAdmin .dw-top small{display:block;font-size:10.5px;opacity:.7;font-weight:600}
#dwAdmin .dw-out{background:rgba(255,255,255,.1);color:#F4EFE2;border:1px solid rgba(255,255,255,.22);border-radius:10px;
  padding:7px 11px;font:inherit;font-size:12px;font-weight:800;cursor:pointer}
#dwAdmin .dw-tabs{display:flex;gap:8px;padding:12px 0 6px}
#dwAdmin .dw-tab{flex:1;border:1px solid rgba(23,97,74,.18);background:#fff;border-radius:12px;padding:11px 6px;font:inherit;
  font-size:13px;font-weight:900;color:#0B2B22;cursor:pointer}
#dwAdmin .dw-tab.on{background:#0B2B22;color:#fff;border-color:#0B2B22}
#dwAdmin .dw-search{position:sticky;top:52px;z-index:4;background:#F7F4EA;padding:8px 0}
#dwAdmin .dw-search input{width:100%;height:44px;border-radius:12px;border:1px solid rgba(23,97,74,.2);background:#fff;
  font:inherit;font-size:14px;padding:0 12px;color:#12211C}
#dwAdmin .dw-chips{display:flex;gap:6px;overflow-x:auto;padding:6px 0 10px;scrollbar-width:none}
#dwAdmin .dw-chips::-webkit-scrollbar{display:none}
#dwAdmin .dw-chip{flex:none;border:1px solid rgba(23,97,74,.18);background:#fff;border-radius:999px;padding:7px 12px;
  font:inherit;font-size:12px;font-weight:800;color:#0B2B22;cursor:pointer;white-space:nowrap}
#dwAdmin .dw-chip.on{background:#17614A;color:#fff;border-color:#17614A}
#dwAdmin .dw-count{font-size:11.5px;color:#6B7A72;font-weight:700;padding:0 2px 8px}
#dwAdmin .dw-row{background:#fff;border:1px solid rgba(23,97,74,.12);border-radius:14px;padding:10px 11px;margin-bottom:8px;
  display:grid;grid-template-columns:auto 1fr;gap:9px;align-items:start}
#dwAdmin .dw-row.off{opacity:.55}
#dwAdmin .dw-th{width:48px;height:48px;border-radius:10px;background:#F4EFE3;display:grid;place-items:center;overflow:hidden;color:#17614A;font-size:11px;font-weight:900}
#dwAdmin .dw-th img{width:100%;height:100%;object-fit:cover}
#dwAdmin .dw-nm{font-size:13.5px;font-weight:800;line-height:1.4;margin:0 0 2px}
#dwAdmin .dw-meta{font-size:10.5px;color:#8A9A92;font-weight:700;margin:0 0 6px}
#dwAdmin .dw-price{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
#dwAdmin .dw-price input{width:86px;flex:none;height:34px;border:1px solid rgba(23,97,74,.22);border-radius:9px;font:inherit;
  font-size:13px;font-weight:800;text-align:center;padding:0 6px;background:#FDFCF7;color:#A2650A}
#dwAdmin .dw-price span{font-size:11px;color:#8A9A92;font-weight:700}
#dwAdmin .dw-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:7px}
#dwAdmin .dw-b{border:1px solid rgba(23,97,74,.2);background:#F7F4EA;border-radius:9px;padding:7px 11px;font:inherit;
  font-size:11.5px;font-weight:900;color:#0B2B22;cursor:pointer;white-space:nowrap;flex:none}
#dwAdmin .dw-b.pri{background:#0B2B22;color:#fff;border-color:#0B2B22}
#dwAdmin .dw-b.gold{background:#F2B334;border-color:#F2B334;color:#0B2B22}
#dwAdmin .dw-b.red{background:#fff;color:#A9502F;border-color:rgba(169,80,47,.35)}
#dwAdmin .dw-b:disabled{opacity:.45;cursor:default}
#dwAdmin .dw-fab{position:fixed;inset-inline-start:14px;bottom:16px;z-index:8;background:#0B2B22;color:#fff;border:0;
  border-radius:999px;padding:14px 20px;font:inherit;font-size:14px;font-weight:900;cursor:pointer;
  box-shadow:0 18px 34px -16px rgba(10,42,33,.9)}
#dwAdmin .dw-login{max-width:420px;margin:8vh auto;background:#fff;border:1px solid rgba(23,97,74,.14);border-radius:20px;padding:22px}
#dwAdmin .dw-login h2{margin:0 0 6px;font-size:19px;font-weight:900;color:#0B2B22}
#dwAdmin .dw-login p{margin:0 0 16px;font-size:12.5px;color:#6B7A72;line-height:1.7}
#dwAdmin label{display:block;font-size:11.5px;font-weight:900;color:#0B2B22;margin:10px 0 5px}
#dwAdmin input[type=text],#dwAdmin input[type=email],#dwAdmin input[type=password],#dwAdmin input[type=number],#dwAdmin textarea,#dwAdmin select{
  width:100%;height:44px;border:1px solid rgba(23,97,74,.2);border-radius:11px;font:inherit;font-size:14px;padding:0 11px;
  background:#FDFCF7;color:#12211C}
#dwAdmin textarea{height:74px;padding:10px 11px;line-height:1.6}
#dwAdmin .dw-btn{width:100%;height:46px;border:0;border-radius:12px;background:#0B2B22;color:#fff;font:inherit;
  font-size:14px;font-weight:900;cursor:pointer;margin-top:16px}
#dwAdmin .dw-sheet{position:fixed;inset:0;z-index:950;background:rgba(6,25,20,.55);display:flex;align-items:flex-end;justify-content:center}
#dwAdmin .dw-sheet-in{width:100%;max-width:560px;max-height:94vh;overflow-y:auto;background:#F7F4EA;border-radius:20px 20px 0 0;padding:16px 16px 28px}
#dwAdmin .dw-sheet-h{display:flex;align-items:center;gap:10px;margin-bottom:6px}
#dwAdmin .dw-sheet-h h3{margin:0;font-size:16px;font-weight:900;flex:1}
#dwAdmin .dw-x{border:0;background:#EFEADB;width:34px;height:34px;border-radius:50%;font-size:18px;font-weight:700;cursor:pointer;color:#12211C}
#dwAdmin .dw-prev{width:100%;height:150px;border-radius:14px;background:#EFEADB;display:grid;place-items:center;overflow:hidden;margin-top:8px;color:#8A9A92;font-size:12px;font-weight:800}
#dwAdmin .dw-prev img{width:100%;height:100%;object-fit:cover}
#dwAdmin .dw-toast{position:fixed;inset-inline:0;bottom:76px;margin:auto;width:max-content;max-width:88%;background:#0B2B22;color:#fff;
  padding:11px 18px;border-radius:999px;font-size:13px;font-weight:800;opacity:0;transform:translateY(10px);transition:.2s;z-index:980;pointer-events:none}
#dwAdmin .dw-toast.on{opacity:1;transform:none}
#dwAdmin .dw-toast.bad{background:#A9502F}
#dwAdmin .dw-busy{position:fixed;inset:0;background:rgba(247,244,234,.6);z-index:990;display:none;place-items:center}
#dwAdmin .dw-busy.on{display:grid}
#dwAdmin .dw-spin{width:34px;height:34px;border:3px solid rgba(11,43,34,.2);border-top-color:#0B2B22;border-radius:50%;animation:dwspin .8s linear infinite}
@keyframes dwspin{to{transform:rotate(360deg)}}
#dwAdmin .dw-hint{font-size:11px;color:#8A9A92;margin:6px 0 0;line-height:1.6}
#dwAdmin .dw-sec-title{font-size:13px;font-weight:900;color:#0B2B22;margin:18px 0 2px}
#dwAdmin .dw-ord{background:#fff;border:1px solid rgba(23,97,74,.14);border-radius:14px;padding:11px 12px;margin-bottom:9px}
#dwAdmin .dw-ord.new{border-color:rgba(242,179,52,.75);box-shadow:0 6px 16px -14px rgba(11,43,34,.9)}
#dwAdmin .dw-ord.cancelled{opacity:.6}
#dwAdmin .dw-ord-h{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:6px}
#dwAdmin .dw-ord-h b{font-size:13.5px;font-weight:900;color:#0B2B22;letter-spacing:.4px}
#dwAdmin .dw-ord-h time{font-size:11px;color:#8A9A92;font-weight:800;margin-inline-start:auto}
#dwAdmin .dw-ord-st{font-size:10.5px;font-weight:900;border-radius:999px;padding:3px 9px;background:#EFEADB;color:#6B5B2E}
#dwAdmin .dw-ord-st.new{background:#F2B334;color:#0B2B22}
#dwAdmin .dw-ord-st.confirmed{background:#17614A;color:#fff}
#dwAdmin .dw-ord-st.delivered{background:#E7F0EA;color:#17614A}
#dwAdmin .dw-ord-st.cancelled{background:#F7E9E3;color:#A9502F}
#dwAdmin .dw-ord-tag{font-size:10px;font-weight:900;border-radius:999px;padding:3px 8px;background:#E6ECF4;color:#274B72}
#dwAdmin .dw-ord-c{font-size:13px;font-weight:800;color:#12211C;line-height:1.5}
#dwAdmin .dw-ord-ph{display:flex;gap:12px;margin-top:3px}
#dwAdmin .dw-ord-ph a{font-size:12px;font-weight:800;color:#17614A;text-decoration:none;border-bottom:1px dashed rgba(23,97,74,.5)}
#dwAdmin .dw-ord-note{margin:6px 0 0;font-size:11.5px;font-weight:700;color:#6B7A72;line-height:1.6}
#dwAdmin .dw-ord-items{list-style:none;margin:8px 0 0;padding:8px 0 0;border-top:1px dashed rgba(14,59,46,.16)}
#dwAdmin .dw-ord-items li{display:flex;justify-content:space-between;gap:10px;font-size:11.5px;font-weight:700;color:#3D4A45;padding:2px 0}
#dwAdmin .dw-oi-n small{color:#8A9A92;font-weight:800}
#dwAdmin .dw-oi-p{white-space:nowrap;color:#6B7A72}
#dwAdmin .dw-oi-p b{color:#A2650A}
#dwAdmin .dw-ord-f{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:9px;padding-top:8px;border-top:1px solid rgba(23,97,74,.1);font-size:11.5px;font-weight:800;color:#3D4A45}
#dwAdmin .dw-ord-f b{color:#0B2B22;font-size:12.5px}
#dwAdmin .dw-ord-acts{display:flex;gap:6px;margin-inline-start:auto;flex-wrap:wrap}
#dwAdmin .dw-ord{cursor:pointer}
#dwAdmin .dw-ov{position:fixed;inset:0;z-index:40;background:rgba(8,26,20,.45);display:flex;align-items:flex-end;justify-content:center}
#dwAdmin .dw-ov-card{background:#fff;width:100%;max-width:560px;max-height:88vh;overflow:auto;border-radius:18px 18px 0 0;box-shadow:0 -8px 40px rgba(8,26,20,.25)}
@media(min-width:640px){#dwAdmin .dw-ov{align-items:center;padding:24px}#dwAdmin .dw-ov-card{border-radius:18px}}
#dwAdmin .dw-ov-h{display:flex;align-items:center;gap:8px;padding:14px 16px;border-bottom:1px solid rgba(23,97,74,.12);position:sticky;top:0;background:#fff;z-index:1}
#dwAdmin .dw-ov-h b{font-size:15px;color:#0B2B22}
#dwAdmin .dw-ov-x{margin-inline-start:auto;border:0;background:rgba(23,97,74,.08);width:32px;height:32px;border-radius:50%;font-size:18px;font-weight:900;color:#0B2B22;cursor:pointer}
#dwAdmin .dw-ov-b{padding:14px 16px calc(18px + env(safe-area-inset-bottom))}
#dwAdmin .dw-ov-kv{display:grid;grid-template-columns:auto 1fr;gap:6px 10px;margin:0 0 12px;font-size:13px}
#dwAdmin .dw-ov-kv dt{color:#6B7A72;font-weight:800}
#dwAdmin .dw-ov-kv dd{margin:0;color:#0B2B22;font-weight:800;word-break:break-word}
#dwAdmin .dw-ov-kv dd a{color:#17614A;text-decoration:underline}
#dwAdmin .dw-ov-t{width:100%;border-collapse:collapse;font-size:12.5px}
#dwAdmin .dw-ov-t th{text-align:start;color:#6B7A72;font-weight:800;padding:6px 4px;border-bottom:1px solid rgba(23,97,74,.14);font-size:11.5px}
#dwAdmin .dw-ov-t td{padding:7px 4px;border-bottom:1px solid rgba(23,97,74,.07);color:#12211C;font-weight:800}
#dwAdmin .dw-ov-t td small{display:block;color:#8A9A92;font-weight:700;font-size:10.5px}
#dwAdmin .dw-ov-t td.n{white-space:nowrap;color:#6B7A72}
#dwAdmin .dw-ov-t td.t{white-space:nowrap;color:#A2650A}
#dwAdmin .dw-ov-tot{margin-top:10px;font-size:13px;font-weight:800;color:#3D4A45}
#dwAdmin .dw-ov-tot b{color:#0B2B22;font-size:15px}
#dwAdmin .dw-ov-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:12px}
#dwAdmin .dw-kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}
#dwAdmin .dw-kpi{background:#FFFDF7;border:1px solid rgba(14,59,46,.12);border-radius:14px;padding:11px 12px}
#dwAdmin .dw-kpi small{display:block;font-size:11px;font-weight:800;color:#6B7A72;margin-bottom:3px}
#dwAdmin .dw-kpi b{display:block;font-size:20px;font-weight:900;color:#0B2B22;line-height:1.2}
#dwAdmin .dw-kpi span{display:block;font-size:11.5px;font-weight:800;color:#A2650A;margin-top:2px}
#dwAdmin .dw-card{background:#FFFDF7;border:1px solid rgba(14,59,46,.12);border-radius:14px;padding:12px;margin-bottom:10px}
#dwAdmin .dw-card-h{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
#dwAdmin .dw-card-h h3{margin:0;font-size:13.5px;font-weight:900;color:#0B2B22}
#dwAdmin .dw-card-h small{font-size:11px;font-weight:800;color:#8A9A92}
#dwAdmin .dw-card-h button{background:transparent;border:0;color:#17614A;font-family:inherit;font-size:12px;font-weight:900;cursor:pointer;padding:2px}
#dwAdmin .dw-bars{display:flex;align-items:flex-end;gap:6px;height:96px;padding-top:6px}
#dwAdmin .dw-bar{flex:1 1 0;display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0}
#dwAdmin .dw-bar i{display:block;width:100%;background:linear-gradient(180deg,#2E8B67,#17614A);border-radius:6px 6px 3px 3px;min-height:3px}
#dwAdmin .dw-bar.on i{background:linear-gradient(180deg,#F0B429,#D99A0B)}
#dwAdmin .dw-bar.zero i{background:#DDE6E0}
#dwAdmin .dw-bar b{font-size:10.5px;font-weight:900;color:#0B2B22}
#dwAdmin .dw-bar small{font-size:9.5px;font-weight:800;color:#8A9A92;white-space:nowrap}
#dwAdmin .dw-status{list-style:none;margin:0;padding:0}
#dwAdmin .dw-status li{display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px dashed rgba(14,59,46,.12);font-size:12.5px;font-weight:800;color:#3D4A45}
#dwAdmin .dw-status li:last-child{border-bottom:0}
#dwAdmin .dw-status .dw-st-n{flex:1 1 auto}
#dwAdmin .dw-status .dw-st-c{color:#0B2B22;font-weight:900}
#dwAdmin .dw-status .dw-st-t{color:#A2650A;font-weight:900;min-width:82px;text-align:end}
#dwAdmin .dw-recent{list-style:none;margin:0;padding:0}
#dwAdmin .dw-recent li{display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px dashed rgba(14,59,46,.12);cursor:pointer}
#dwAdmin .dw-recent li:last-child{border-bottom:0}
#dwAdmin .dw-recent .dw-rn{font-size:12.5px;font-weight:900;color:#0B2B22}
#dwAdmin .dw-recent .dw-rc{flex:1 1 auto;min-width:0;font-size:11.5px;font-weight:800;color:#6B7A72;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#dwAdmin .dw-recent .dw-rt{font-size:12px;font-weight:900;color:#A2650A;white-space:nowrap}
#dwAdmin .dw-ofilters{margin-bottom:8px}
#dwAdmin .dw-ofilters input{width:100%;height:42px;border-radius:12px;border:1px solid rgba(14,59,46,.18);background:#FFFDF7;
  padding:0 12px;font-family:inherit;font-size:13.5px;font-weight:700;color:#12211C}
#dwAdmin .dw-ofilters input:focus{outline:none;border-color:#17614A;box-shadow:0 0 0 3px rgba(23,97,74,.14)}
#dwAdmin .dw-ochips{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 2px}
#dwAdmin .dw-ochip{border:1px solid rgba(14,59,46,.16);background:#FFFDF7;color:#3D4A45;border-radius:999px;
  padding:6px 11px;font-family:inherit;font-size:12px;font-weight:800;cursor:pointer}
#dwAdmin .dw-ochip.on{background:#17614A;border-color:#17614A;color:#FFFDF7}
`;

  /* ---------------- الطلبات ---------------- */
  var OST = { new: 'جديد', confirmed: 'اتأكد', delivered: 'اتسلّم', cancelled: 'اتلغى' };
  function odate(s) {
    try {
      var d = new Date(s);
      var p = function (n) { return (n < 10 ? '0' : '') + n; };
      return p(d.getDate()) + '/' + p(d.getMonth() + 1) + ' — ' + p(d.getHours()) + ':' + p(d.getMinutes());
    } catch (e) { return String(s || ''); }
  }
  var O_PAGE = 100;
  function loadOrders(more, limit) {
    if (S.oBusy) return Promise.resolve();
    S.oBusy = true;
    var lim = limit || O_PAGE;
    var offset = more ? (S.orders || []).length : 0;
    var q = (S.oq || '').trim().replace(/[*(),]/g, '');
    var filt = '';
    if (S.ost && S.ost !== 'all') filt += '&status=eq.' + encodeURIComponent(S.ost);
    if (q) filt += '&or=' + encodeURIComponent('(order_no.ilike.*' + q + '*,customer_name.ilike.*' + q + '*,customer_phone.ilike.*' + q + '*)');
    return api('/rest/v1/orders?select=id,order_no,customer_name,customer_phone,shop_name,note,items_count,total,status,source,created_at,updated_at,order_items(code,name,unit_price,qty,line_total)&order=created_at.desc&limit=' + lim + filt + (offset ? '&offset=' + offset : ''))
      .then(function (rows) {
        rows = rows || [];
        S.orders = more ? (S.orders || []).concat(rows) : rows;
        S.oMore = rows.length === O_PAGE;
        S.oErr = null; S.oloaded = true; S.oBusy = false;
      }, function (e) {
        // لو التحميل فشل بنقول الحقيقة، مش «مفيش طلبات لسه»
        S.oBusy = false; S.oloaded = true;
        if (!more) S.orders = S.orders || [];
        S.oErr = (e && e.message) ? String(e.message) : 'تعذر تحميل الطلبات';
      });
  }
  function cairoKey(d) {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    } catch (e) {
      var p = function (n) { return (n < 10 ? '0' : '') + n; };
      return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    }
  }
  function loadStats() {
    if (S.sBusy) return Promise.resolve();
    S.sBusy = true;
    return api('/rest/v1/orders?select=id,status,total,created_at&order=created_at.desc&limit=2000')
      .then(function (rows) { S.stats = rows || []; S.sBusy = false; }, function () { S.sBusy = false; });
  }
  function statsCalc() {
    var now = new Date(), today = cairoKey(now), month = today.slice(0, 7), i, d;
    var days = [], dayMap = {};
    for (i = 6; i >= 0; i--) { d = new Date(now.getTime() - i * 86400000); var row = { k: cairoKey(d), n: 0, t: 0 }; days.push(row); dayMap[row.k] = row; }
    var out = { today: { n: 0, t: 0 }, week: { n: 0, t: 0 }, month: { n: 0, t: 0 }, all: { n: 0, t: 0 }, days: days, monthByStatus: {} };
    (S.stats || []).forEach(function (o) {
      var k = cairoKey(new Date(o.created_at));
      var tot = parseFloat(o.total || 0) || 0;
      var st = o.status || 'new';
      out.all.n++; out.all.t += tot;
      if (k === today) { out.today.n++; out.today.t += tot; }
      if (k.slice(0, 7) === month) {
        out.month.n++; out.month.t += tot;
        out.monthByStatus[st] = out.monthByStatus[st] || { n: 0, t: 0 };
        out.monthByStatus[st].n++; out.monthByStatus[st].t += tot;
      }
      if (dayMap[k]) { dayMap[k].n++; dayMap[k].t += tot; }
    });
    days.forEach(function (x) { out.week.n += x.n; out.week.t += x.t; });
    return out;
  }
  function dashboardHTML() {
    var st = statsCalc(), maxN = 1, today = cairoKey(new Date());
    st.days.forEach(function (d) { if (d.n > maxN) maxN = d.n; });
    var bars = st.days.map(function (d) {
      var h = Math.round((d.n / maxN) * 76);
      var lbl = d.k.slice(8, 10) + '/' + d.k.slice(5, 7);
      return '<div class="dw-bar' + (d.k === today ? ' on' : '') + (d.n ? '' : ' zero') + '" title="' + esc(d.k) + ' — ' + d.n + ' طلب · ' + money(d.t) + ' ج.م">' +
        '<b>' + (d.n || '') + '</b><i style="height:' + Math.max(3, h) + 'px"></i><small>' + lbl + '</small></div>';
    }).join('');
    var stRows = ['new', 'confirmed', 'delivered', 'cancelled'].map(function (k) {
      var x = st.monthByStatus[k] || { n: 0, t: 0 };
      return '<li><span class="dw-ord-st ' + k + '">' + (OST[k] || k) + '</span><span class="dw-st-n"></span>' +
        '<span class="dw-st-c">' + x.n + '</span><span class="dw-st-t">' + money(x.t) + ' ج.م</span></li>';
    }).join('');
    var recent = (S.orders || []).slice(0, 5).map(function (o) {
      return '<li data-oid="' + o.id + '"><span class="dw-rn">' + esc(o.order_no) + '</span>' +
        '<span class="dw-rc">' + esc(o.customer_name) + '</span>' +
        '<span class="dw-rt">' + money(o.total) + ' ج.م</span></li>';
    }).join('');
    return '<div id="dwDash">' +
      '<div class="dw-kpis">' +
      '<div class="dw-kpi"><small>النهارده</small><b>' + st.today.n + '</b><span>' + money(st.today.t) + ' ج.م</span></div>' +
      '<div class="dw-kpi"><small>آخر 7 أيام</small><b>' + st.week.n + '</b><span>' + money(st.week.t) + ' ج.م</span></div>' +
      '<div class="dw-kpi"><small>الشهر ده</small><b>' + st.month.n + '</b><span>' + money(st.month.t) + ' ج.م</span></div>' +
      '</div>' +
      '<div class="dw-card"><div class="dw-card-h"><h3>آخر 7 أيام</h3><small>عدد الطلبات في اليوم</small></div><div class="dw-bars">' + bars + '</div></div>' +
      '<div class="dw-card"><div class="dw-card-h"><h3>حالة الطلبات</h3><small>الشهر ده</small></div><ul class="dw-status">' + stRows + '</ul></div>' +
      '<div class="dw-card"><div class="dw-card-h"><h3>أحدث الطلبات</h3><button type="button" id="dwGoOrders">كل الطلبات</button></div>' +
      '<ul class="dw-recent" id="dwRecent">' + (recent || '<li style="cursor:default;color:#8A9A92;font-size:12.5px;font-weight:800">مفيش طلبات لسه</li>') + '</ul></div>' +
      '<div class="dw-card"><div class="dw-card-h"><h3>كل الطلبات المسجلة</h3></div>' +
      '<ul class="dw-status"><li><span class="dw-st-n">الإجمالي من أول يوم</span><span class="dw-st-c">' + st.all.n + '</span><span class="dw-st-t">' + money(st.all.t) + ' ج.م</span></li></ul></div>' +
      '</div>';
  }
  function bindDashboard() {
    var g = document.getElementById('dwGoOrders');
    if (g) g.addEventListener('click', function () { S.tab = 'orders'; render(); });
    document.querySelectorAll('#dwRecent li[data-oid]').forEach(function (li) {
      li.addEventListener('click', function () {
        var id = Number(li.getAttribute('data-oid'));
        S.tab = 'orders'; render();
        setTimeout(function () { openOrd(id); }, 60);
      });
    });
  }
  function repaintDash() {
    if (S.tab !== 'dash') return;
    var el = document.getElementById('dwDash');
    if (!el) { render(); return; }
    var tmp = document.createElement('div');
    tmp.innerHTML = dashboardHTML();
    el.parentNode.replaceChild(tmp.firstChild, el);
    bindDashboard();
  }
  function bindTabs() {
    document.querySelectorAll('#dwAdmin [data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { S.tab = b.getAttribute('data-tab'); render(); });
    });
  }
  function tabsHTML() {
    var fresh = (S.orders || []).filter(function (o) { return o.status === 'new'; }).length;
    return '<div class="dw-tabs">' +
      '<button class="dw-tab' + (S.tab === 'dash' ? ' on' : '') + '" data-tab="dash">لوحة</button>' +
      '<button class="dw-tab' + (S.tab === 'items' ? ' on' : '') + '" data-tab="items">الأصناف</button>' +
      '<button class="dw-tab' + (S.tab === 'orders' ? ' on' : '') + '" data-tab="orders">الطلبات' + (fresh ? ' <b>' + fresh + '</b>' : '') + '</button>' +
      '<button class="dw-tab' + (S.tab === 'settings' ? ' on' : '') + '" data-tab="settings">الإعدادات</button>' +
      '</div>';
  }
  function ordSig() {
    return (S.orders || []).map(function (o) {
      return o.id + ':' + o.status + ':' + o.total + ':' + o.items_count + ':' + (o.updated_at || '');
    }).join('|');
  }
  function ordCountText() {
    var list = S.orders || [];
    return S.oErr ? 'مش قادرين نحمّل الطلبات' : (list.length ? list.length + ' طلب — الأحدث الأول' : 'مفيش طلبات لسه');
  }
  function freshCount() {
    return (S.orders || []).filter(function (o) { return o.status === 'new'; }).length;
  }
  function refreshBadge() {
    var b = document.querySelector('#dwAdmin [data-tab="orders"]');
    if (!b) return;
    var f = freshCount();
    b.innerHTML = 'الطلبات' + (f ? ' <b>' + f + '</b>' : '');
  }
  function statusBtns(o) {
    return (o.status === 'new' ? '<button class="dw-b pri" data-st="confirmed" type="button">اتأكد</button>' : '') +
      (o.status !== 'delivered' && o.status !== 'cancelled' ? '<button class="dw-b" data-st="delivered" type="button">اتسلّم</button>' : '') +
      (o.status !== 'cancelled' ? '<button class="dw-b red" data-st="cancelled" type="button">إلغاء</button>' : '') +
      (o.status === 'cancelled' ? '<button class="dw-b" data-st="new" type="button">رجّعه جديد</button>' : '');
  }
  function waLink(ph) {
    return 'https://wa.me/' + String(ph || '').replace(/[^0-9]/g, '').replace(/^0+/, '20');
  }
  function ordCardHTML(o) {
    var items = (o.order_items || []).map(function (it) {
      return '<li><span class="dw-oi-n">' + esc(it.name) + ' <small>' + esc(it.code) + '</small></span>' +
        '<span class="dw-oi-p">' + it.qty + ' × ' + money(it.unit_price) + ' = <b>' + money(it.line_total) + '</b></span></li>';
    }).join('');
    var ph = String(o.customer_phone || '');
    return '<div class="dw-ord ' + esc(o.status) + '" data-oid="' + o.id + '">' +
      '<div class="dw-ord-h"><b>' + esc(o.order_no) + '</b>' +
      '<span class="dw-ord-st ' + esc(o.status) + '">' + (OST[o.status] || o.status) + '</span>' +
      (o.source === 'preview' ? '<span class="dw-ord-tag">تجريبي</span>' : '') +
      '<time>' + esc(odate(o.created_at)) + '</time></div>' +
      '<div class="dw-ord-c"><b>' + esc(o.customer_name) + '</b>' + (o.shop_name ? ' · ' + esc(o.shop_name) : '') +
      '<div class="dw-ord-ph"><a href="tel:' + esc(ph) + '">' + esc(ph) + '</a>' +
      '<a href="' + esc(waLink(ph)) + '" target="_blank" rel="noopener">واتساب</a></div></div>' +
      (o.note ? '<p class="dw-ord-note">ملاحظة: ' + esc(o.note) + '</p>' : '') +
      '<ul class="dw-ord-items">' + items + '</ul>' +
      '<div class="dw-ord-f"><span>' + o.items_count + ' صنف · الإجمالي <b>' + money(o.total) + ' ج.م</b></span>' +
      '<span class="dw-ord-acts">' + statusBtns(o) + '</span></div></div>';
  }
  function ordersHTML() {
    var list = S.orders || [];
    var chips = ['all', 'new', 'confirmed', 'delivered', 'cancelled'].map(function (k) {
      var label = k === 'all' ? 'الكل' : (OST[k] || k);
      return '<button class="dw-ochip' + ((S.ost || 'all') === k ? ' on' : '') + '" type="button" data-ost="' + k + '">' + label + '</button>';
    }).join('');
    var head = tabsHTML() +
      '<div class="dw-ofilters"><input id="dwOrdQ" type="text" placeholder="ابحث برقم الطلب أو الاسم أو الموبايل" value="' + esc(S.oq || '') + '">' +
      '<div class="dw-ochips" id="dwOrdChips">' + chips + '</div></div>' +
      '<div class="dw-count"><span id="dwOrdCount">' + ordCountText() + '</span>' +
      ' <button class="dw-b" id="dwOrdRefresh" type="button">تحديث</button></div>';
    if (S.oErr) {
      return head + '<div class="dw-login"><h2>مش قادرين نحمّل الطلبات</h2>' +
        '<p>' + esc(S.oErr) + '</p>' +
        '<p class="dw-hint">الطلبات نفسها مش ضايعة، دي مشكلة في التحميل بس.</p>' +
        '<button class="dw-btn" id="dwOrdRetry">جرّب تاني</button></div>';
    }
    if (!list.length) {
      return head + '<div id="dwOrders">' + emptyOrdersHTML() + '</div>';
    }
    return head + '<div id="dwOrders">' + list.map(ordCardHTML).join('') + '</div>' +
      (S.oMore ? '<button class="dw-b pri" id="dwOrdMore" style="width:100%;height:44px;margin-top:6px" type="button">عرض طلبات أقدم</button>' : '');
  }
  function ordViewHTML(o) {
    var ph = String(o.customer_phone || '');
    var rows = (o.order_items || []).map(function (it) {
      return '<tr><td>' + esc(it.name) + '<small>' + esc(it.code) + '</small></td>' +
        '<td class="n">' + it.qty + '</td>' +
        '<td class="n">' + money(it.unit_price) + '</td>' +
        '<td class="t">' + money(it.line_total) + '</td></tr>';
    }).join('');
    return '<div class="dw-ov" id="dwOrdView"><div class="dw-ov-card" role="dialog" aria-modal="true">' +
      '<div class="dw-ov-h"><b>' + esc(o.order_no) + '</b>' +
      '<span class="dw-ord-st ' + esc(o.status) + '">' + (OST[o.status] || o.status) + '</span>' +
      '<button class="dw-ov-x" id="dwOrdViewX" type="button" aria-label="اقفل">×</button></div>' +
      '<div class="dw-ov-b">' +
      '<dl class="dw-ov-kv">' +
      '<dt>العميل</dt><dd>' + esc(o.customer_name) + '</dd>' +
      '<dt>الموبايل</dt><dd><a href="tel:' + esc(ph) + '">' + esc(ph) + '</a> · <a href="' + esc(waLink(ph)) + '" target="_blank" rel="noopener">واتساب</a></dd>' +
      '<dt>المحل</dt><dd>' + (o.shop_name ? esc(o.shop_name) : '—') + '</dd>' +
      '<dt>ملاحظات</dt><dd>' + (o.note ? esc(o.note) : '—') + '</dd>' +
      '<dt>الوقت</dt><dd>' + esc(odate(o.created_at)) + '</dd>' +
      '</dl>' +
      '<table class="dw-ov-t"><thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="dw-ov-tot">' + o.items_count + ' صنف · الإجمالي <b>' + money(o.total) + ' ج.م</b></div>' +
      '<div class="dw-ov-acts">' + statusBtns(o) + '</div>' +
      '</div></div></div>';
  }
  function openOrd(id) {
    var o = (S.orders || []).filter(function (x) { return x.id === id; })[0];
    if (!o) return;
    S.ordView = id;
    paintOrdView();
  }
  function closeOrd() {
    S.ordView = null;
    var el = document.getElementById('dwOrdView');
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }
  function paintOrdView() {
    var o = (S.orders || []).filter(function (x) { return x.id === S.ordView; })[0];
    if (!o) { closeOrd(); return; }
    var host = document.getElementById('dwAdmin');
    if (!host) return;
    var el = document.getElementById('dwOrdView');
    var tmp = document.createElement('div');
    tmp.innerHTML = ordViewHTML(o);
    var fresh = tmp.firstChild;
    if (el && el.parentNode) el.parentNode.replaceChild(fresh, el);
    else host.appendChild(fresh);
    bindOrdView();
  }
  function bindOrdView() {
    var el = document.getElementById('dwOrdView');
    if (!el) return;
    var x = document.getElementById('dwOrdViewX');
    if (x) x.addEventListener('click', function (e) { e.preventDefault(); closeOrd(); });
    el.addEventListener('click', function (e) { if (e.target === el) closeOrd(); });
    el.querySelectorAll('[data-st]').forEach(function (btn) {
      btn.addEventListener('click', function (e) { e.stopPropagation(); setStatus(S.ordView, btn.getAttribute('data-st')); });
    });
  }
  function bindOrdCards() {
    document.querySelectorAll('#dwOrders .dw-ord').forEach(function (card) {
      var id = Number(card.getAttribute('data-oid'));
      card.addEventListener('click', function (e) {
        if (e.target.closest('button') || e.target.closest('a')) return;
        openOrd(id);
      });
      card.querySelectorAll('[data-st]').forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          setStatus(id, btn.getAttribute('data-st'));
        });
      });
    });
  }
  function setStatus(id, st) {
    var o = (S.orders || []).filter(function (x) { return x.id === id; })[0];
    if (!o) return;
    if (st === 'cancelled' && !confirm('تلغي الطلب ' + (o.order_no || '') + '؟')) return;
    busy(true);
    api('/rest/v1/orders?id=eq.' + id, {
      method: 'PATCH', body: JSON.stringify({ status: st, updated_at: new Date().toISOString() }),
      headers: { Prefer: 'return=representation' }
    }).then(function (rows) {
      o.status = st;
      if (rows && rows[0] && rows[0].updated_at) o.updated_at = rows[0].updated_at;
      busy(false);
      repaintOrders(); paintOrdView(); refreshBadge();
      toast('الطلب بقى: ' + (OST[st] || st));
    }).catch(function (e) { busy(false); toast('ماحصلش: ' + e.message, true); });
  }
  function emptyOrdersHTML() {
    if ((S.oq || '').trim() || (S.ost && S.ost !== 'all')) {
      return '<div class="dw-login"><h2>مفيش نتائج</h2><p>جرّب بحث تاني أو غيّر الفلتر.</p></div>';
    }
    return '<div class="dw-login"><h2>مفيش طلبات لسه</h2><p>أول ما عميل يبعت طلب من الموقع، هيظهر هنا باسمه ورقمه والأصناف والإجمالي.</p></div>';
  }
  function repaintOrders() {
    if (S.tab !== 'orders' || !S.sess) return;
    var sc = document.getElementById('dwAdmin');
    var top = sc ? sc.scrollTop : 0;
    var wrap = document.getElementById('dwOrders');
    var cnt = document.getElementById('dwOrdCount');
    if (!wrap || !cnt) { render(); return; }
    wrap.innerHTML = (S.orders || []).length ? (S.orders || []).map(ordCardHTML).join('') : emptyOrdersHTML();
    cnt.textContent = ordCountText();
    bindOrdCards();
    if (sc) sc.scrollTop = top;
  }
  function quietRefresh() {
    if (!S.sess || document.hidden || !S.oloaded) return;
    if (S.tab === 'dash') {
      if (S.oBusy) return;
      return Promise.all([loadStats(), loadOrders()]).then(function () { repaintDash(); refreshBadge(); });
    }
    if (S.oBusy || S.tab !== 'orders') return;
    var before = ordSig();
    var keep = Math.max(O_PAGE, (S.orders || []).length);
    loadOrders(false, keep).then(function () {
      if (S.oErr) { S.oErr = null; return; }
      if (ordSig() === before) return;
      repaintOrders(); paintOrdView(); refreshBadge();
    });
  }
  function bindOrders() {
    bindTabs();
    var qEl = document.getElementById('dwOrdQ');
    if (qEl) {
      var tmr = null;
      qEl.addEventListener('input', function () {
        S.oq = qEl.value;
        clearTimeout(tmr);
        tmr = setTimeout(function () {
          loadOrders().then(function () { repaintOrders(); refreshBadge(); });
        }, 350);
      });
    }
    document.querySelectorAll('#dwOrdChips [data-ost]').forEach(function (b) {
      b.addEventListener('click', function () {
        S.ost = b.getAttribute('data-ost');
        busy(true);
        loadOrders().then(function () { busy(false); render(); });
      });
    });
    var rf = document.getElementById('dwOrdRefresh');
    if (rf) rf.addEventListener('click', function () {
      busy(true);
      loadOrders().then(function () { busy(false); render(); });
    });
    var rt = document.getElementById('dwOrdRetry');
    if (rt) rt.addEventListener('click', function () {
      busy(true);
      loadOrders().then(function () { busy(false); render(); });
    });
    var mo = document.getElementById('dwOrdMore');
    if (mo) mo.addEventListener('click', function () {
      var sc = document.getElementById('dwAdmin');
      var top = sc ? sc.scrollTop : 0;
      busy(true);
      loadOrders(true).then(function () {
        busy(false); render();
        var sc2 = document.getElementById('dwAdmin');
        if (sc2) sc2.scrollTop = top;
      });
    });
    bindOrdCards();
  }

  /* ---------------- render ---------------- */
  function mount() {
    if (document.getElementById('dwAdmin')) return;
    document.body.classList.add('in-admin');
    var root = document.createElement('div');
    root.id = 'dwAdmin';
    root.innerHTML = '<style>' + CSS + '</style>' +
      '<div class="dw-top"><div style="flex:1"><h1>لوحة تحكم الدولية</h1><small id="dwWho"></small></div>' +
      '<button class="dw-out" id="dwOut">خروج</button></div>' +
      '<div class="dw-wrap" id="dwBody"></div>' +
      '<div class="dw-busy" id="dwBusy"><div class="dw-spin"></div></div>' +
      '<div class="dw-toast" id="dwToast"></div>';
    document.body.appendChild(root);
    S.root = root;
    document.getElementById('dwOut').addEventListener('click', function () {
      clearSession();
      render();
    });
    loadSession();
    render();
    if (S.oPoll) clearInterval(S.oPoll);
    S.oPoll = setInterval(quietRefresh, 18000);
    if (!S.onVis) {
      S.onVis = function () { if (!document.hidden) quietRefresh(); };
      document.addEventListener('visibilitychange', S.onVis);
    }
    if (!S.onEsc) {
      S.onEsc = function (e) { if (e.key === 'Escape' && S.ordView) closeOrd(); };
      document.addEventListener('keydown', S.onEsc);
    }
  }

  function unmount() {
    if (S.oPoll) { clearInterval(S.oPoll); S.oPoll = null; }
    if (S.onVis) { document.removeEventListener('visibilitychange', S.onVis); S.onVis = null; }
    if (S.onEsc) { document.removeEventListener('keydown', S.onEsc); S.onEsc = null; }
    closeOrd();
    var r = document.getElementById('dwAdmin');
    if (r && r.parentNode) r.parentNode.removeChild(r);
    document.body.classList.remove('in-admin');
    S.root = null;
  }

  function render() {
    if (!S.root) return;
    var body = document.getElementById('dwBody');
    var who = document.getElementById('dwWho');
    var outBtn = document.getElementById('dwOut');
    if (!S.sess) {
      who.textContent = 'دخول المالك';
      outBtn.style.display = 'none';
      body.innerHTML = loginHTML();
      bindLogin();
      return;
    }
    outBtn.style.display = '';
    who.textContent = S.sess.email || '';
    if (!S.cats.length) {
      body.innerHTML = '<div class="dw-login"><h2>بنحمّل البيانات…</h2><p>لحظة واحدة.</p></div>';
      busy(true);
      loadAll().then(function () { busy(false); render(); })
        .catch(function (e) { busy(false); renderErr(e); });
      return;
    }
    if (S.tab === 'orders') { body.innerHTML = ordersHTML(); bindOrders(); }
    else if (S.tab === 'dash') { body.innerHTML = tabsHTML() + dashboardHTML(); bindTabs(); bindDashboard(); }
    else if (S.tab === 'items') { body.innerHTML = itemsHTML(); bindItems(); }
    else { body.innerHTML = settingsHTML(); bindSettings(); }
  }

  function renderErr(e) {
    var body = document.getElementById('dwBody');
    if (!S.sess) { render(); return; }
    body.innerHTML = '<div class="dw-login"><h2>حصلت مشكلة في التحميل</h2><p>' + esc(String(e && e.message || e)) +
      '</p><button class="dw-btn" id="dwRetry">جرّب تاني</button></div>';
    var b = document.getElementById('dwRetry');
    if (b) b.addEventListener('click', function () { S.cats = []; render(); });
  }

  function loginHTML() {
    return '<div class="dw-login">' +
      '<h2>تسجيل الدخول</h2>' +
      '<p>ده حساب صاحب الموقع بس.</p>' +
      '<label for="dwEmail">الإيميل</label><input id="dwEmail" type="email" inputmode="email" autocomplete="username" value="fahmyw38@gmail.com">' +
      '<label for="dwPass">الباسورد</label><input id="dwPass" type="password" autocomplete="current-password">' +
      '<button class="dw-btn" id="dwLogin">دخول</button>' +
      '<p class="dw-hint">لو نسيت كلمة السر، كلّمنا على أرقام الشركة ونعملك واحدة جديدة.</p>' +
      '</div>';
  }

  function bindLogin() {
    var btn = document.getElementById('dwLogin');
    var go = function () {
      var email = document.getElementById('dwEmail').value.trim();
      var pass = document.getElementById('dwPass').value;
      if (!email || !pass) { toast('اكتب الإيميل والباسورد', true); return; }
      busy(true);
      signIn(email, pass).then(function () {
        busy(false); S.cats = []; render(); toast('أهلاً بيك');
      }).catch(function (e) {
        busy(false); toast('الإيميل أو الباسورد غلط', true);
      });
    };
    btn.addEventListener('click', go);
    document.getElementById('dwPass').addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
  }

  function filtered() {
    var q = norm(S.q);
    // كود كامل بالظبط = الصنف بتاعه بس، مش كل الأكواد اللي بتبدأ بيه
    if (q) {
      var exact = S.prods.filter(function (p) { return norm(p.code) === q || norm(p.system_code || '') === q; });
      if (exact.length) return exact;
    }
    return S.prods.filter(function (p) {
      if (!p.active && S.cat === 'all' && !q) { /* still show hidden ones in "all" */ }
      var c = catOf(p);
      if (S.cat !== 'all' && prodCatNames(p).indexOf(S.cat) < 0) return false;
      if (!q) return true;
      return norm(p.name).indexOf(q) > -1 || norm(p.code).indexOf(q) > -1 || norm(p.system_code || '').indexOf(q) > -1 || (c && norm(c.cat.name).indexOf(q) > -1);
    });
  }

  function itemsHTML() {
    var list = filtered();
    var chips = '<button class="dw-chip' + (S.cat === 'all' ? ' on' : '') + '" data-cat="all">الكل <b>' + S.prods.length + '</b></button>';
    var counts = {}, names = [], seenN = {};
    S.prods.forEach(function (p) {
      prodCatNames(p).forEach(function (nm) {
        counts[nm] = (counts[nm] || 0) + 1;
        if (!seenN[nm]) { seenN[nm] = 1; names.push(nm); }
      });
    });
    names.forEach(function (nm) {
      chips += '<button class="dw-chip' + (S.cat === nm ? ' on' : '') + '" data-cat="' + esc(nm) + '">' + esc(nm) + ' <b>' + (counts[nm] || 0) + '</b></button>';
    });
    var slice = list.slice(0, S.shown);
    var rows = slice.map(rowHTML).join('');
    return tabsHTML() +
      '<div class="dw-search"><input id="dwQ" type="text" placeholder="ابحث بالاسم أو كود السيستم أو القسم" value="' + esc(S.q) + '"></div>' +
      '<div class="dw-chips" id="dwChips">' + chips + '</div>' +
      '<div class="dw-count">' + list.length + ' صنف' + (S.cat === 'all' ? '' : ' في ' + esc(S.cat)) + '</div>' +
      '<div id="dwList">' + (rows || '<div class="dw-login"><h2>مفيش نتائج</h2><p>جرّب كلمة تانية.</p></div>') + '</div>' +
      (S.shown < list.length ? '<button class="dw-b pri" id="dwMore" style="width:100%;height:44px;margin-top:6px">عرض المزيد (' + (list.length - S.shown) + ')</button>' : '') +
      '<button class="dw-fab" id="dwAdd">+ صنف جديد</button>';
  }

  // الصور متخزنة بمسار من جذر الموقع، والصفحة دي جوه /admin/ فالمسار لازم يتظبط
  function imgSrc(u) {
    u = String(u || '');
    if (!u) return '';
    if (/^https?:/i.test(u) || u.charAt(0) === '/') return u;
    var base = location.pathname.replace(/[^/]*$/, '').replace(/admin\/$/, '');
    return base + u.replace(/^\/+/, '');
  }

  function thumbHTML(p) {
    if (p.image_path) return '<div class="dw-th"><img src="' + esc(imgSrc(p.image_path)) + '" alt="" loading="lazy"></div>';
    return '';
  }

  function rowHTML(p) {
    var c = catOf(p);
    var catName = c ? c.cat.name : 'بدون قسم';
    var grpName = c ? c.group.name : '';
    return '<div class="dw-row' + (p.active ? '' : ' off') + '" data-id="' + p.id + '">' +
      thumbHTML(p) +
      '<div>' +
      '<p class="dw-nm">' + esc(p.name) + '</p>' +
      '<p class="dw-meta">' + esc(p.system_code || p.code) + ' · ' + esc(catName) + (grpName ? ' · ' + esc(grpName) : '') + (p.active ? '' : ' · مخفي') + (p.available === false ? ' · غير متوفر' : '') + '</p>' +
      '<div class="dw-price"><input type="number" step="0.01" min="0" value="' + esc(money(p.price)) + '" data-price><span>ج.م</span>' +
      '<button class="dw-b pri" data-save disabled>حفظ السعر</button></div>' +
      '<div class="dw-acts">' +
      '<button class="dw-b" data-edit>تعديل</button>' +
      '<button class="dw-b" data-toggle>' + (p.active ? 'إخفاء' : 'إظهار') + '</button>' +
      '<button class="dw-b' + (p.available === false ? ' red' : '') + '" data-avail>' + (p.available === false ? 'متوفر؟ رجّعه' : 'علّمه غير متوفر') + '</button>' +
      '<button class="dw-b red" data-del>حذف</button>' +
      '</div></div></div>';
  }

  function bindItems() {
    document.querySelectorAll('#dwAdmin [data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { S.tab = b.getAttribute('data-tab'); render(); });
    });
    var q = document.getElementById('dwQ');
    var qt;
    q.addEventListener('input', function () {
      clearTimeout(qt);
      qt = setTimeout(function () { S.q = q.value; S.shown = S.page; render(); var n = document.getElementById('dwQ'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 220);
    });
    document.querySelectorAll('#dwChips .dw-chip').forEach(function (b) {
      b.addEventListener('click', function () { S.cat = b.getAttribute('data-cat'); S.shown = S.page; render(); });
    });
    var more = document.getElementById('dwMore');
    if (more) more.addEventListener('click', function () { S.shown += S.page; render(); });
    document.getElementById('dwAdd').addEventListener('click', function () { openSheet(null); });
    document.querySelectorAll('#dwList .dw-row').forEach(function (row) {
      var id = Number(row.getAttribute('data-id'));
      var p = S.prods.filter(function (x) { return x.id === id; })[0];
      var input = row.querySelector('[data-price]');
      var saveBtn = row.querySelector('[data-save]');
      input.addEventListener('input', function () {
        saveBtn.disabled = money(input.value) === money(p.price);
      });
      saveBtn.addEventListener('click', function () {
        var v = input.value === '' ? null : Number(input.value);
        if (v !== null && (isNaN(v) || v < 0)) { toast('سعر غير صالح', true); return; }
        busy(true);
        api('/rest/v1/products?id=eq.' + p.id, { method: 'PATCH', body: JSON.stringify({ price: v, updated_at: new Date().toISOString() }), headers: { Prefer: 'return=representation' } })
          .then(function () { p.price = v; busy(false); saveBtn.disabled = true; toast('السعر اتحدّث'); })
          .catch(function (e) { busy(false); toast('ماحصلش الحفظ: ' + e.message, true); });
      });
      row.querySelector('[data-edit]').addEventListener('click', function () { openSheet(p); });
      row.querySelector('[data-toggle]').addEventListener('click', function () {
        busy(true);
        api('/rest/v1/products?id=eq.' + p.id, { method: 'PATCH', body: JSON.stringify({ active: !p.active }), headers: { Prefer: 'return=representation' } })
          .then(function () { p.active = !p.active; busy(false); render(); toast(p.active ? 'الصنف ظاهر تاني' : 'الصنف اتخفي من الموقع'); })
          .catch(function (e) { busy(false); toast(e.message, true); });
      });
      row.querySelector('[data-avail]').addEventListener('click', function () {
        var next = !(p.available !== false);
        busy(true);
        api('/rest/v1/products?id=eq.' + p.id, { method: 'PATCH', body: JSON.stringify({ available: next, updated_at: new Date().toISOString() }), headers: { Prefer: 'return=representation' } })
          .then(function () { p.available = next; busy(false); render(); toast(next ? 'الصنف بقى متوفر' : 'الصنف اتعلّم غير متوفر'); })
          .catch(function (e) { busy(false); toast(e.message, true); });
      });
      row.querySelector('[data-del]').addEventListener('click', function () {
        if (!confirm('تحذف «' + p.name + '» خالص؟ لو عايز تخفيه بس من الموقع استخدم «إخفاء».')) return;
        busy(true);
        api('/rest/v1/products?id=eq.' + p.id, { method: 'DELETE' })
          .then(function () { S.prods = S.prods.filter(function (x) { return x.id !== p.id; }); busy(false); render(); toast('اتحذف'); })
          .catch(function (e) { busy(false); toast(e.message, true); });
      });
    });
  }

  function settingsHTML() {
    var s = S.settings;
    var f = function (key, label, hint, type) {
      return '<label for="st_' + key + '">' + label + '</label>' +
        (type === 'area'
          ? '<textarea id="st_' + key + '" data-key="' + key + '">' + esc(s[key] || '') + '</textarea>'
          : '<input id="st_' + key + '" data-key="' + key + '" type="text" inputmode="' + (type === 'tel' ? 'tel' : 'text') + '" value="' + esc(s[key] || '') + '">') +
        (hint ? '<p class="dw-hint">' + hint + '</p>' : '');
    };
    return tabsHTML() +
      '<div class="dw-sec-title">أرقام التواصل</div>' +
      f('wa_order', 'رقم واتساب التواصل', 'بيظهر في أزرار «تواصل على واتساب» — بالصيغة الدولية من غير + مثال: 201013377831', 'tel') +
      f('phone_landline', 'التليفون الأرضي', 'مثال: +20473101616', 'tel') +
      f('phone_mobile1', 'موبايل 1', 'مثال: +201097901594', 'tel') +
      f('phone_mobile2', 'موبايل 2', 'مثال: +201065008194', 'tel') +
      '<div class="dw-sec-title">التوصيل</div>' +
      f('delivery_chip', 'سطر التوصيل في الهيرو') +
      f('delivery_note1', 'التوصيل — سطر 1 (الفوتر)') +
      f('delivery_note2', 'التوصيل — سطر 2 (الفوتر)') +
      '<div class="dw-sec-title">صورة الهيرو</div>' +
      '<div class="dw-prev" id="dwHeroPrev">' + (s.hero_image ? '<img src="' + esc(s.hero_image) + '" alt="">' : 'مفيش صورة') + '</div>' +
      '<div class="dw-acts"><label class="dw-b" style="display:inline-block">تغيير صورة الهيرو<input id="dwHeroFile" type="file" accept="image/*" style="display:none"></label></div>' +
      '<p class="dw-hint">أفضل مقاس 2400×1200 (عرضي). الصورة بتتصغّر تلقائي قبل الرفع.</p>' +
      '<button class="dw-btn" id="dwSaveSettings">حفظ الإعدادات</button>' +
      '<div class="dw-sec-title">اختبار إشعارات الطلبات</div>' +
      '<p class="dw-hint">بيبعت إيميل تجريبي للعنوان المسجّل تحت، ويوريك رد Resend نفسه بدل ما يفضل «في الطابور».</p>' +
      '<button class="dw-btn" id="dwTestNotify" type="button" style="background:#17614A">ابعت إيميل تجريبي</button>' +
      '<pre id="dwTestOut" style="white-space:pre-wrap;font-size:11.5px;line-height:1.7;color:#12211C;background:#EFEADB;border-radius:10px;padding:10px;margin-top:10px;display:none"></pre>' +
      '<div class="dw-sec-title">كلمة سر اللوحة</div>' +
      '<p class="dw-hint">لو نسيتها، اكتب واحدة جديدة هنا مرتين واحفظها في مكان أمين.</p>' +
      '<label for="pwNew">كلمة السر الجديدة</label><input id="pwNew" type="password" autocomplete="new-password" minlength="8">' +
      '<label for="pwNew2">تأكيد كلمة السر</label><input id="pwNew2" type="password" autocomplete="new-password" minlength="8">' +
      '<button class="dw-btn" id="dwSavePass" type="button">حفظ كلمة السر الجديدة</button>';
  }

  function bindSettings() {
    document.querySelectorAll('#dwAdmin [data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { S.tab = b.getAttribute('data-tab'); render(); });
    });
    document.getElementById('dwSaveSettings').addEventListener('click', function () {
      var rows = [];
      document.querySelectorAll('#dwAdmin [data-key]').forEach(function (i) {
        rows.push({ key: i.getAttribute('data-key'), value: i.value.trim() });
      });
      busy(true);
      api('/rest/v1/settings', {
        method: 'POST', body: JSON.stringify(rows),
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' }
      }).then(function () {
        rows.forEach(function (r) { S.settings[r.key] = r.value; });
        busy(false); toast('الإعدادات اتحفظت');
      }).catch(function (e) { busy(false); toast('ماحصلش الحفظ: ' + e.message, true); });
    });
    var tn = document.getElementById('dwTestNotify');
    if (tn) tn.addEventListener('click', function () {
      var outp = document.getElementById('dwTestOut');
      tn.disabled = true;
      if (outp) { outp.style.display = 'block'; outp.textContent = 'بنبعت… (بنستنى رد Resend)'; }
      var show = function (lines, bad) {
        tn.disabled = false;
        if (outp) outp.textContent = lines.join('\n');
        toast(bad ? 'الإرسال ماحصلش — شوف الرد تحت' : 'الإيميل اتبعت ✓', bad);
        api('/rest/v1/rpc/notify_reconcile', { method: 'POST', body: '{}' }).catch(function () { });
      };
      api('/rest/v1/rpc/notify_test', { method: 'POST', body: '{}' }).then(function (res) {
        res = res || {};
        var head = [];
        if (res.from) head.push('من: ' + res.from);
        if (res.to) head.push('إلى: ' + res.to);
        if (res.error === 'NO_KEY') { show(head.concat(['مفيش مفتاح Resend محفوظ']), true); return; }
        if (!res.request) { show(head.concat(['مفيش رد واضح من الداتابيز']), true); return; }
        var tries = 0;
        var poll = function () {
          tries++;
          api('/rest/v1/rpc/notify_result', { method: 'POST', body: JSON.stringify({ p_request: res.request }) })
            .then(function (r) {
              r = r || {};
              if (r.done) {
                var lines = head.slice();
                lines.push(r.ok ? ('تم الإرسال ✓ (كود ' + r.status + ')') : ('Resend رفض الإرسال (كود ' + (r.status || '?') + ')'));
                if (r.body) lines.push('رد Resend: ' + r.body);
                if (r.error) lines.push('خطأ: ' + r.error);
                show(lines, !r.ok);
                return;
              }
              if (tries >= 20) { show(head.concat(['مفيش رد من Resend لحد دلوقتي — جرّب تاني بعد شوية']), true); return; }
              setTimeout(poll, 1500);
            }, function (e) {
              show(head.concat(['ماحصلش: ' + ((e && e.message) || '')]), true);
            });
        };
        setTimeout(poll, 1200);
      }, function (e) {
        tn.disabled = false;
        if (outp) outp.textContent = 'ماحصلش: ' + ((e && e.message) || '');
        toast('الاختبار ماحصلش', true);
      });
    });
    var passBtn = document.getElementById('dwSavePass');
    if (passBtn) passBtn.addEventListener('click', function () {
      var a = document.getElementById('pwNew').value,
          b = document.getElementById('pwNew2').value;
      if (a.length < 8) { toast('كلمة السر لازم 8 حروف أو أكتر', true); return; }
      if (a !== b) { toast('كلمتين السر مش زي بعض', true); return; }
      busy(true);
      api('/auth/v1/user', { method: 'PUT', body: JSON.stringify({ password: a }) })
        .then(function () {
          busy(false);
          document.getElementById('pwNew').value = '';
          document.getElementById('pwNew2').value = '';
          toast('كلمة السر اتغيرت ✓');
        })
        .catch(function (e) { busy(false); toast('ماحصلش: ' + e.message, true); });
    });
    var heroFile = document.getElementById('dwHeroFile');
    heroFile.addEventListener('change', function () {
      var file = heroFile.files && heroFile.files[0];
      if (!file) return;
      busy(true);
      compress(file, 2400, 0.85).then(function (blob) {
        return uploadImage(blob, 'hero');
      }).then(function (url) {
        return api('/rest/v1/settings', {
          method: 'POST', body: JSON.stringify([{ key: 'hero_image', value: url }]),
          headers: { Prefer: 'resolution=merge-duplicates,return=representation' }
        }).then(function () {
          S.settings.hero_image = url;
          busy(false); toast('صورة الهيرو اتغيرت'); render();
        });
      }).catch(function (e) { busy(false); toast('ماحصلش الرفع: ' + e.message, true); });
    });
  }

  /* ---------------- add / edit sheet ---------------- */
  function openSheet(p) {
    S.edit = p;
    var isNew = !p;
    var c = p ? catOf(p) : null;
    var curCat = c ? c.cat.id : (S.cats[0] && S.cats[0].id);
    var catOpts = S.cats.map(function (x) {
      return '<option value="' + x.id + '"' + (x.id === curCat ? ' selected' : '') + '>' + esc(x.name) + (x.section === 'cafe' ? ' (كافيهات)' : ' (مطاعم)') + '</option>';
    }).join('');
    var groupOpts = function (catId, sel) {
      return S.groups.filter(function (g) { return g.category_id === catId; }).map(function (g) {
        return '<option value="' + g.id + '"' + (g.id === sel ? ' selected' : '') + '>' + esc(g.name) + '</option>';
      }).join('');
    };
    var curGroup = c ? c.group.id : null;
    var box = document.createElement('div');
    box.className = 'dw-sheet';
    box.innerHTML = '<div class="dw-sheet-in">' +
      '<div class="dw-sheet-h"><h3>' + (isNew ? 'صنف جديد' : 'تعديل الصنف') + '</h3><button class="dw-x" data-x>×</button></div>' +
      '<label for="edName">الاسم</label><input id="edName" type="text" value="' + esc(p ? p.name : '') + '">' +
      '<label for="edPrice">السعر (ج.م)</label><input id="edPrice" type="number" step="0.01" min="0" value="' + esc(p ? money(p.price) : '') + '">' +
      (p && p.system_code ? '<label>كود السيستم</label><input type="text" value="' + esc(p.system_code) + '" readonly style="background:#F2F6F3;font-weight:700;direction:ltr;text-align:left">' : '') +
      '<label for="edCode">الكود الداخلي (اسم الصورة)</label><input id="edCode" type="text" value="' + esc(p ? p.code : nextCode()) + '">' +
      '<label for="edCat">القسم</label><select id="edCat">' + catOpts + '</select>' +
      '<label for="edGroup">المجموعة</label><select id="edGroup">' + groupOpts(curCat, curGroup) + '</select>' +
      '<label>الصورة</label><div class="dw-prev" id="edPrev">' + (p && p.image_path ? '<img src="' + esc(imgSrc(p.image_path)) + '" alt="">' : 'مفيش صورة') + '</div>' +
      '<div class="dw-acts"><label class="dw-b" style="display:inline-block">رفع صورة<input id="edFile" type="file" accept="image/*" style="display:none"></label>' +
      (p && p.image_path ? '<button class="dw-b red" id="edRmImg" type="button">شيل الصورة</button>' : '') + '</div>' +
      '<button class="dw-btn" id="edSave">' + (isNew ? 'إضافة الصنف' : 'حفظ التعديلات') + '</button>' +
      '</div>';
    (S.root || document.body).appendChild(box);
    var newImg = p ? (p.image_path || null) : null;
    var uploading = false;

    box.querySelector('[data-x]').addEventListener('click', function () { box.remove(); });
    box.addEventListener('click', function (e) { if (e.target === box) box.remove(); });

    var catSel = box.querySelector('#edCat'), grpSel = box.querySelector('#edGroup');
    catSel.addEventListener('change', function () {
      grpSel.innerHTML = groupOpts(Number(catSel.value), null);
    });

    box.querySelector('#edFile').addEventListener('change', function (ev) {
      var file = ev.target.files && ev.target.files[0];
      if (!file) return;
      uploading = true;
      busy(true);
      compress(file, 900, 0.82).then(function (blob) {
        return uploadImage(blob, (p ? p.code : box.querySelector('#edCode').value) || 'item');
      }).then(function (url) {
        newImg = url;
        box.querySelector('#edPrev').innerHTML = '<img src="' + esc(url) + '" alt="">';
        uploading = false; busy(false); toast('الصورة اترفعت');
      }).catch(function (e) { uploading = false; busy(false); toast('ماحصلش الرفع: ' + e.message, true); });
    });
    var rm = box.querySelector('#edRmImg');
    if (rm) rm.addEventListener('click', function () { newImg = ''; box.querySelector('#edPrev').innerHTML = 'مفيش صورة'; });

    box.querySelector('#edSave').addEventListener('click', function () {
      if (uploading) { toast('استنى الصورة تخلص', true); return; }
      var name = box.querySelector('#edName').value.trim();
      var priceRaw = box.querySelector('#edPrice').value;
      var code = box.querySelector('#edCode').value.trim();
      var groupId = Number(grpSel.value);
      if (!name) { toast('اكتب اسم الصنف', true); return; }
      if (!code) { toast('اكتب الكود', true); return; }
      if (!groupId) { toast('اختار المجموعة', true); return; }
      var price = priceRaw === '' ? null : Number(priceRaw);
      if (price !== null && (isNaN(price) || price < 0)) { toast('سعر غير صالح', true); return; }
      busy(true);
      if (isNew) {
        var payload = { code: code, name: name, price: price, image_path: newImg || null, active: true, sort_order: 0 };
        api('/rest/v1/products', { method: 'POST', body: JSON.stringify(payload), headers: { Prefer: 'return=representation' } })
          .then(function (rows) {
            var np = rows[0];
            return api('/rest/v1/placements', {
              method: 'POST', body: JSON.stringify([{ product_id: np.id, group_id: groupId, sort: 0 }]),
              headers: { Prefer: 'return=representation' }
            }).then(function (pl) { np.placements = pl; return np; }, function () {
              // القسم ما اتسجلش: نشيل الصنف تاني عشان ما يفضلش صنف من غير قسم في الداتابيز
              return api('/rest/v1/products?id=eq.' + np.id, { method: 'DELETE' }).then(
                function () { throw new Error('PLACEMENT_FAILED'); },
                function () { throw new Error('ORPHAN_PRODUCT'); }
              );
            });
          })
          .then(function (np) {
            S.prods.push(np);
            S.prods.sort(function (a, b) { return String(a.code).localeCompare(String(b.code), 'en', { numeric: true }); });
            S.q = np.code; S.cat = 'all'; S.shown = S.page;
            busy(false); box.remove(); render();
            var r = document.getElementById('dwAdmin'); if (r) r.scrollTop = 0;
            toast('الصنف اتضاف');
          })
          .catch(function (e) { busy(false); toast('ماحصلش: ' + ordErrText(e), true); });
      } else {
        var patch = { name: name, price: price, code: code, image_path: newImg === null ? p.image_path : (newImg || null), updated_at: new Date().toISOString() };
        api('/rest/v1/products?id=eq.' + p.id, { method: 'PATCH', body: JSON.stringify(patch), headers: { Prefer: 'return=representation' } })
          .then(function () {
            var oldGroup = c ? c.group.id : null;
            if (groupId !== oldGroup) {
              // بننقل القسم الموجود بدل ما نمسح كل أقسام الصنف ونعمل واحد جديد.
              // كده لو حصل خطأ الصنف بيفضل في قسمه القديم ومش بيختفي من الكتالوج.
              var moveUrl = '/rest/v1/placements?product_id=eq.' + p.id + (oldGroup ? '&group_id=eq.' + oldGroup : '');
              return api(moveUrl, {
                method: 'PATCH', body: JSON.stringify({ group_id: groupId }), headers: { Prefer: 'return=representation' }
              }).then(function (rows) {
                if (rows && rows.length) { p.placements = rows; return; }
                // مفيش صف قديم يتنقل (صنف من غير قسم) — نضيف القسم الجديد
                return api('/rest/v1/placements', {
                  method: 'POST', body: JSON.stringify([{ product_id: p.id, group_id: groupId, sort: 0 }]),
                  headers: { Prefer: 'return=representation' }
                }).then(function (pl) { p.placements = pl; });
              });
            }
          })
          .then(function () {
            p.name = name; p.price = price; p.code = code;
            p.image_path = patch.image_path;
            busy(false); box.remove(); render(); toast('التعديل اتحفظ');
          })
          .catch(function (e) { busy(false); toast('ماحصلش: ' + ordErrText(e), true); });
      }
    });
  }

  function nextCode() {
    var max = 0;
    S.prods.forEach(function (p) {
      var m = String(p.code || '').match(/^p0*(\d+)$/i);
      if (m) max = Math.max(max, Number(m[1]));
    });
    return 'p' + String(max + 1).padStart(4, '0');
  }

  /* ---------------- routing ---------------- */
  function route() {
    if (!SB.url || !SB.key) return;
    if (window.DW_ADMIN_STANDALONE) { document.title = 'لوحة التحكم · الدولية'; mount(); return; }
    if (location.hash.replace(/\/$/, '') === '#/admin') {
      // مسار نسبي، لأن الموقع ممكن يبقى تحت مجلد (زي نسخة GitHub Pages)
      var dir = location.pathname;
      if (!/\/$/.test(dir)) dir = /\.[a-z0-9]+$/i.test(dir) ? dir.replace(/[^/]*$/, '') : dir + '/';
      location.replace(dir + 'admin/');
      return;
    }
    unmount();
  }
  window.addEventListener('hashchange', route);
  if (document.readyState !== 'loading') route();
  else document.addEventListener('DOMContentLoaded', route);
})();
