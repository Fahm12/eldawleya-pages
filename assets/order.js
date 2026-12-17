/* الدولية — إرسال الطلب للداتابيز (المرحلة 1)

   اللي بيتبعت من المتصفح: كود الصنف والكمية وبيانات العميل وبس.
   السعر والإجمالي بيتحسبوا جوّه قاعدة البيانات (دالة place_order)
   عشان محدش يقدر يبعت سعر من عنده.

   الاستخدام:
     DWORDER.submit({p_name, p_phone, p_shop, p_note, p_items, p_source})
       .then(function (res) { res.order_no, res.total, res.items_count })
       .catch(function (err) { DWORDER.message(err) });
*/
(function () {
  var SB = window.DW_SUPA || {};
  /* 'preview' على نسخة التجربة، 'web' على الموقع الأساسي */
  var SOURCE = window.DW_ORDER_SOURCE ||
    (/^eldawleya-preview\.surge\.sh$/.test(location.hostname) ? 'preview' : 'web');

  var MSG = {
    NAME_REQUIRED: ['اكتب اسم حضرتك الأول.', 'Please write your name first.'],
    PHONE_INVALID: ['رقم الموبايل مش مظبوط — اكتب 11 رقم زي 01012345678.', 'That phone number does not look right — 11 digits, like 01012345678.'],
    CART_EMPTY: ['السلة فاضية.', 'Your cart is empty.'],
    CART_TOO_BIG: ['عدد الأصناف أكبر من اللازم في طلب واحد. قسّمه على طلبين.', 'That is too many items for one order. Split it into two orders.'],
    TOO_MANY: ['وصلنا طلبات كتير من نفس الرقم في وقت قصير. استنى 10 دقايق وجرّب تاني.', 'We got several orders from this number just now. Wait 10 minutes and try again.'],
    ITEM_NOT_FOUND: ['صنف في السلة بقى مش موجود على الموقع. شيبه من السلة وجرّب تاني.', 'An item in your cart is no longer listed. Remove it and try again.'],
    ITEM_UNAVAILABLE: ['صنف في السلة خلص خلاص. شيبه من السلة وجرّب تاني.', 'An item in your cart is out of stock. Remove it and try again.'],
    ITEM_NO_PRICE: ['صنف في السلة من غير سعر مسجّل. كلّمنا على تليفون الشركة ونقولك عليه.', 'An item in your cart has no price. Call us and we will tell you.'],
    ITEM_BAD: ['في صنف في السلة بياناته ناقصة. شيبه وجرّب تاني.', 'One item in your cart is missing data. Remove it and try again.'],
    ITEM_QTY_INVALID: ['الكمية مش مظبوطة. قلّل الكمية وجرّب تاني.', 'That quantity is not valid. Lower it and try again.'],
    NO_BACKEND: ['الطلب ماتسجلش — الموقع مش موصول بالداتابيز دلوقتي. جرّب تاني بعد شوية.', 'Your order was not saved — the site is not connected right now. Try again in a moment.'],
    NETWORK: ['مفيش نت أو السيرفر مش راد. الطلب ماتسجلش — جرّب تاني بعد شوية.', 'No connection, or the server is not answering. Your order was not saved — try again in a moment.'],
    EMPTY_RESPONSE: ['الطلب ماتسجلش — رد السيرفر كان غير واضح. جرّب تاني بعد شوية.', 'Your order was not saved — the server reply was unclear. Try again in a moment.']
  };

  function pick(ar, en) {
    return window.DWT ? window.DWT(ar, en) : ar;
  }

  /* نص عربي واضح لأي فشل، ومحدش بيشوف رسالة تقنية */
  function message(err) {
    var code = String((err && err.code) || '');
    var base = code.split(':')[0];
    var detail = code.indexOf(':') > -1 ? code.split(':').slice(1).join(':') : '';
    var m = MSG[base];
    if (!m) {
      return pick('الطلب ماتسجلش (' + (err && err.status ? 'خطأ ' + err.status : 'خطأ غير متوقع') + '). جرّب تاني بعد شوية.',
                  'Your order was not saved (' + (err && err.status ? 'error ' + err.status : 'unexpected error') + '). Try again in a moment.');
    }
    var txt = pick(m[0], m[1]);
    if (detail && (base === 'ITEM_NOT_FOUND' || base === 'ITEM_UNAVAILABLE' || base === 'ITEM_NO_PRICE')) {
      txt += pick(' (كود: ' + detail + ')', ' (code: ' + detail + ')');
    }
    return txt;
  }

  function submit(payload) {
    if (!SB.url || !SB.key) {
      var e0 = new Error('NO_BACKEND'); e0.code = 'NO_BACKEND';
      return Promise.reject(e0);
    }
    payload.p_source = SOURCE;
    return fetch(SB.url + '/rest/v1/rpc/place_order', {
      method: 'POST',
      headers: { apikey: SB.key, Authorization: 'Bearer ' + SB.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store'
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null;
        try { j = t ? JSON.parse(t) : null; } catch (e) { }
        if (!r.ok) {
          var code = (j && (j.message || j.error)) || ('HTTP_' + r.status);
          var err = new Error(code);
          err.code = code;
          err.status = r.status;
          throw err;
        }
        if (!j || !j.order_no) {
          var e2 = new Error('EMPTY_RESPONSE'); e2.code = 'EMPTY_RESPONSE'; throw e2;
        }
        return j;
      });
    }, function () {
      var e3 = new Error('NETWORK'); e3.code = 'NETWORK'; throw e3;
    });
  }

  window.DWORDER = { submit: submit, message: message, source: SOURCE };
})();
