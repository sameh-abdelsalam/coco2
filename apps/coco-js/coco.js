/*!
 * coco.js: connect any website to a CoCo Orders store with one line (storefront plan S6, 2026-11-29).
 *
 *   <script src="https://cocoorders.com/store/coco.js" data-key="pk_live_..." async></script>
 *
 * It records where the visit came from (campaign fields and ad click ids, kept 30 days), sends the
 * store's events to CoCo Orders (which forwards them from the server to the ad platforms), and offers the
 * cart and checkout in a few calls:
 *
 *   const cart = await Coco.cart.add('PRODUCT_ID', 'VARIANT_ID', 1);
 *   await Coco.cart.update({ governorate: 'القاهرة' });
 *   const order = await Coco.cart.checkout({ customerName, customerPhone, address });
 *
 * Every price and total comes from the server. Only the public key is used (safe in the browser);
 * it works only from the addresses the merchant allowed in Settings > ربط المتجر.
 */
(function () {
  'use strict';
  if (window.Coco && window.Coco.version) return;

  var script = document.currentScript || document.querySelector('script[data-key][src*="coco"]');
  var KEY = (script && script.getAttribute('data-key')) || '';
  var API = ((script && script.getAttribute('data-api')) || 'https://cocoorders.com/api/v1').replace(/\/$/, '');
  var KEEP_DAYS = 30;
  // The whole public key names the storage: two stores whose keys share their last
  // 8 characters must never share a cart on the same host site.
  var STORE = 'coco:' + KEY;
  var OLD_STORE = 'coco:' + KEY.slice(-8);
  var PARAMS = [['source', 'utm_source'], ['medium', 'utm_medium'], ['campaign', 'utm_campaign'], ['content', 'utm_content'],
    ['term', 'utm_term'], ['fbclid', 'fbclid'], ['ttclid', 'ttclid'], ['gclid', 'gclid'], ['sccid', 'ScCid']];

  function save(name, value) { try { localStorage.setItem(STORE + ':' + name, JSON.stringify(value)); } catch (e) { /* private mode */ } }
  function load(name) {
    try {
      var raw = localStorage.getItem(STORE + ':' + name);
      if (raw === null && OLD_STORE !== STORE) raw = localStorage.getItem(OLD_STORE + ':' + name); // carts saved before the full-key name
      return JSON.parse(raw || 'null');
    } catch (e) { return null; }
  }
  function cookie(name) { var m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)')); if (!m) return ''; try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; } }
  function uid() { return (window.crypto && crypto.randomUUID && crypto.randomUUID()) || String(Date.now()) + Math.random().toString(16).slice(2); }

  // Where the visit came from: an ad visit replaces an earlier one (last ad click wins).
  function captureAttribution() {
    var url = new URL(window.location.href);
    var now = {};
    PARAMS.forEach(function (p) { var v = url.searchParams.get(p[1]); if (v) now[p[0]] = v.slice(0, 300); });
    var fromAd = now.source || now.campaign || now.fbclid || now.ttclid || now.gclid || now.sccid;
    var saved = load('attribution');
    if (!fromAd && saved && Date.now() - saved.at < KEEP_DAYS * 86400000) return;
    if (!fromAd && document.referrer && document.referrer.indexOf(window.location.origin) !== 0) now.referrer = document.referrer.slice(0, 500);
    if (now.fbclid) now.fbc = 'fb.1.' + Date.now() + '.' + now.fbclid;
    now.landingPage = (url.origin + url.pathname).slice(0, 500);
    save('attribution', { at: Date.now(), value: now });
  }

  function attribution() {
    var saved = load('attribution');
    var a = Object.assign({}, (saved && Date.now() - saved.at < KEEP_DAYS * 86400000 && saved.value) || {});
    var fbp = cookie('_fbp'), fbc = cookie('_fbc'), ttp = cookie('_ttp'), ga = cookie('_ga');
    if (fbp) a.fbp = fbp;
    if (fbc) a.fbc = fbc;
    if (ttp) a.ttp = ttp;
    if (ga) a.gaClientId = ga.split('.').slice(-2).join('.');
    return a;
  }

  /** A failed call: the API's Arabic message and its per-field messages. */
  function CocoError(status, message, fields) {
    this.name = 'CocoError'; this.status = status; this.message = message; this.fields = fields || {};
  }
  CocoError.prototype = Object.create(Error.prototype);

  function call(method, path, body) {
    if (!KEY) return Promise.reject(new CocoError(0, 'coco.js: أضف data-key بالمفتاح العام للمتجر.'));
    var headers = { 'X-Store-Key': KEY };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    // A hung connection must not hang the host page's checkout button forever.
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 20000) : 0;
    return fetch(API + '/storefront' + path, { method: method, headers: headers, signal: ctl ? ctl.signal : undefined, body: body === undefined ? undefined : JSON.stringify(body) })
      .then(function (res) {
        if (res.status === 204) return null;
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) throw new CocoError(res.status, data.error || 'تعذر الاتصال بالمتجر.', data.fields);
          return data && data.data !== undefined ? data.data : data;
        });
      })
      .then(function (v) { clearTimeout(timer); return v; }, function (e) { clearTimeout(timer); throw e; });
  }

  /** Sends one store event (PageView, ViewContent, AddToCart, InitiateCheckout, AddPaymentInfo). */
  function track(name, payload) {
    payload = payload || {};
    return call('POST', '/events', { name: name, eventId: payload.eventId || uid(), url: window.location.href, cartId: payload.cartId || cartId(),
      value: payload.value, items: payload.items, attribution: attribution() }).catch(function () { return null; });
  }

  function cartId() { return load('cart') || ''; }

  // Cart writes run one at a time: each add reads the cart then patches the whole item
  // list, so two adds at once would otherwise erase each other (last writer wins).
  var queue = Promise.resolve();
  function inTurn(work) {
    var run = queue.then(work, work);
    queue = run.then(function () {}, function () {});
    return run;
  }
  function patchCart(c, patch) {
    return call('PATCH', '/carts/' + encodeURIComponent(c.id), Object.assign({ attribution: attribution() }, patch));
  }

  var cart = {
    /** The current cart (created on first use). Concurrent calls share one request, so two
        adds at once never create two carts and lose one of them. */
    get: function () {
      if (cart._getting) return cart._getting;
      var id = cartId();
      var work = id
        ? call('GET', '/carts/' + encodeURIComponent(id)).catch(function (e) { if (e.status === 404) { save('cart', ''); cart._getting = null; return cart.get(); } throw e; })
        : call('POST', '/carts', { items: [], attribution: attribution() }).then(function (c) { save('cart', c.id); return c; });
      cart._getting = work.then(function (c) { cart._getting = null; return c; }, function (e) { cart._getting = null; throw e; });
      return cart._getting;
    },
    /** Changes the cart: items, governorate, area, payment, plan, coupon, customerName, customerPhone. */
    update: function (patch) {
      return inTurn(function () { return cart.get().then(function (c) { return patchCart(c, patch); }); });
    },
    /** Adds pieces of a product (and variant) to the cart. */
    add: function (productId, variantId, quantity) {
      var qty = Math.floor(Number(quantity)) || 1;
      if (qty < 1) qty = 1;
      if (qty > 99) qty = 99;
      return inTurn(function () { return cart.get().then(function (c) {
        var items = (c.items || []).map(function (i) { return { productId: i.productId, variantId: i.variantId, quantity: i.quantity }; });
        var found = items.filter(function (i) { return i.productId === productId && (i.variantId || '') === (variantId || ''); })[0];
        if (found) found.quantity = Math.min(99, found.quantity + qty);
        else items.push({ productId: productId, variantId: variantId || undefined, quantity: qty });
        // Tracked after the server took the add, with the new cart's own totals: an add the
        // server refused (sold out) never reports, and the value is never the stale one.
        return patchCart(c, { items: items }).then(function (next) {
          var line = (next.items || []).filter(function (i) { return i.productId === productId && (i.variantId || '') === (variantId || ''); })[0];
          if (line && !(next.problems && next.problems.products))
            track('AddToCart', { cartId: next.id, value: line.unitPrice * qty, items: [{ id: productId, name: line.name, price: line.unitPrice, quantity: qty }] });
          return next;
        });
      }); });
    },
    /** Places the order: customerName, customerPhone, address (and optionally governorate, area, payment, plan, notes). */
    checkout: function (details) {
      // A double click shares the one in-flight checkout (the server also returns the same
      // order for an ordered cart, so no second order is ever made).
      if (cart._checkingOut) return cart._checkingOut;
      var work = inTurn(function () {
        return cart.get().then(function (c) {
          return call('POST', '/carts/' + encodeURIComponent(c.id) + '/checkout', details).then(function (order) { save('cart', ''); return order; });
        });
      });
      cart._checkingOut = work.then(function (o) { cart._checkingOut = null; return o; }, function (e) { cart._checkingOut = null; throw e; });
      return cart._checkingOut;
    },
  };

  captureAttribution();

  window.Coco = {
    version: '1.0.0',
    track: track,
    cart: cart,
    attribution: attribution,
    config: function () { return call('GET', '/config'); },
    products: function (query) { return call('GET', '/products' + (query ? '?' + new URLSearchParams(query).toString() : '')); },
    product: function (ref) { return call('GET', '/products/' + encodeURIComponent(ref)); },
    order: function (number, phone) { return call('GET', '/orders/' + encodeURIComponent(number) + '?phone=' + encodeURIComponent(phone)); },
    Error: CocoError,
  };
  track('PageView');
})();
