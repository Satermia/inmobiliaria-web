/* Inmuebles en venta: lee data/index.json y data/anuncios/<id>.json (generados por la skill
   "actualizar-casas-web") y pinta las tarjetas y el panel flotante. Sin servidor: solo archivos estáticos. */
(function () {
  'use strict';

  var BASE = window.BASE || '';
  var T = window.T || function (s) { return s; };
  // traduce y rellena {marcadores}
  function F(s, v) { return T(s).replace(/\{(\w+)\}/g, function (m, k) { return v[k] != null ? v[k] : m; }); }
  var WA = '34649251472';
  var MAIL = 'acraventa@gmail.com';
  var propsEl = document.getElementById('props');
  var modal = document.getElementById('modal');
  var dialog = document.getElementById('m-dialog');
  var closeBtn = document.getElementById('m-close');
  var casas = {};          // id -> { d: datos del anuncio, n: nº de fotos }
  var lastFocus = null;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function eur(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' €'; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function img(id, name, alt, lazy) {
    var i = new Image();
    i.src = BASE + 'assets/casas/' + id + '/' + name + '.jpg';
    i.alt = alt || '';
    if (lazy) i.loading = 'lazy';
    i.decoding = 'async';
    return i;
  }

  /* ---------- datos derivados ---------- */
  function tipo(d) { return d.title.split(' en venta')[0]; }
  function lugar(d) {
    var z = d.zone || [];
    var pick = function (re) { return z.filter(function (x) { return re.test(x); })[0]; };
    var barrio = pick(/^Barrio /) || pick(/^Distrito /) || pick(/^Urb\. /);
    var muni = z.filter(function (x) { return !/^(Barrio|Distrito|Urb\.) /.test(x) && !/L'Alacantí/.test(x); })[0] || '';
    muni = muni.split(' / ')[0];
    barrio = barrio ? barrio.replace(/^(Barrio|Distrito|Urb\.) /, '') : '';
    return [barrio, muni].filter(Boolean).join(', ');
  }
  function num(list, re) {
    for (var i = 0; i < list.length; i++) { var m = re.exec(list[i]); if (m) return m[1]; }
    return null;
  }
  function datos(d) {
    var b = d.basics || [];
    var area = num(b, /^([\d.]+) m² construidos/) || num(d.chips || [], /^([\d.]+) m²$/);
    return {
      hab: num(b, /^(\d+) habitaci/) || num(d.chips || [], /^(\d+) hab\./),
      ban: num(b, /^(\d+) bañ/),
      area: area
    };
  }
  function descuento(d) {
    return d.oldPrice && d.oldPrice > d.price ? Math.round((1 - d.price / d.oldPrice) * 100) : 0;
  }

  /* ---------- tarjetas ---------- */
  function tarjeta(id) {
    var c = casas[id], d = c.d, x = datos(d), pct = descuento(d);
    var a = el('article', 'prop');
    a.tabIndex = 0;
    a.dataset.id = id;

    var ph = el('div', 'photo');
    if (c.n > 0) ph.appendChild(img(id, 'thumb', F(T('{tipo} en {dir}'), { tipo: T(tipo(d)), dir: d.address }), true));
    ph.appendChild(el('span', 'tag' + (pct ? ' down' : ''), pct ? F(T('Rebajado -{p}%'), { p: pct }) : T('En venta')));
    if (c.n > 1) ph.appendChild(el('span', 'count', F(T('{n} fotos'), { n: c.n })));
    a.appendChild(ph);

    var b = el('div', 'body');
    var pr = el('div', 'price-row');
    pr.appendChild(el('span', 'price', eur(d.price)));
    if (pct) pr.appendChild(el('span', 'old', eur(d.oldPrice)));
    b.appendChild(pr);
    b.appendChild(el('h3', null, T(tipo(d)) + ' · ' + d.address));
    b.appendChild(el('div', 'where', lugar(d)));

    var sp = el('div', 'specs');
    [[x.area, 'm²'], [x.hab, T('hab.')], [x.ban, x.ban === '1' ? T('baño') : T('baños')]].forEach(function (p) {
      if (!p[0]) return;
      var s = el('span'); s.appendChild(el('b', null, p[0])); s.appendChild(document.createTextNode(' ' + p[1])); sp.appendChild(s);
    });
    b.appendChild(sp);

    var ac = el('div', 'actions');
    var ver = el('button', 'btn btn-dark btn-sm', T('Ver detalles')); ver.type = 'button';
    ac.appendChild(ver);
    ac.appendChild(botonIdealista(d, 'btn btn-outline btn-sm'));
    b.appendChild(ac);
    a.appendChild(b);

    a.addEventListener('click', function (e) { if (!e.target.closest('a')) abrir(id); });
    a.addEventListener('keydown', function (e) {
      if (e.target === a && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); abrir(id); }
    });
    return a;
  }

  function botonIdealista(d, cls) {
    var a = el('a', cls, T('Ver en idealista'));
    a.href = d.url; a.target = '_blank'; a.rel = 'noopener';
    a.setAttribute('aria-label', T('Ver este anuncio en idealista (se abre en una pestaña nueva)'));
    a.insertAdjacentHTML('beforeend', '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>');
    return a;
  }

  /* ---------- panel flotante ---------- */
  var gal = { id: null, i: 0, n: 0, mainImg: null, count: null, thumbs: null };

  function galeria(id, n, alt) {
    var g = el('div', 'gallery');
    var main = el('div', 'g-main');
    gal.id = id; gal.n = n; gal.i = 0;
    gal.mainImg = img(id, '01', alt);
    main.appendChild(gal.mainImg);
    gal.mainImg.addEventListener('click', abrirVisor);
    var zb = el('button', 'g-zoom'); zb.type = 'button'; zb.setAttribute('aria-label', T('Ampliar foto'));
    zb.insertAdjacentHTML('beforeend', ICO_MAS);
    zb.addEventListener('click', abrirVisor);
    main.appendChild(zb);
    if (n > 1) {
      var pv = el('button', 'g-nav g-prev', '‹'); pv.type = 'button'; pv.setAttribute('aria-label', T('Foto anterior'));
      var nx = el('button', 'g-nav g-next', '›'); nx.type = 'button'; nx.setAttribute('aria-label', T('Foto siguiente'));
      pv.addEventListener('click', function () { irFoto(gal.i - 1); });
      nx.addEventListener('click', function () { irFoto(gal.i + 1); });
      main.appendChild(pv); main.appendChild(nx);
      var x0 = null;
      main.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
      main.addEventListener('touchend', function (e) {
        if (x0 == null) return;
        var dx = e.changedTouches[0].clientX - x0; x0 = null;
        if (Math.abs(dx) > 40) irFoto(gal.i + (dx < 0 ? 1 : -1));
      });
    }
    gal.count = el('span', 'g-count', '1 / ' + n);
    main.appendChild(gal.count);
    g.appendChild(main);

    if (n > 1) {
      gal.thumbs = el('div', 'g-thumbs');
      for (var k = 1; k <= n; k++) {
        (function (k) {
          var b = el('button'); b.type = 'button'; b.setAttribute('aria-label', F(T('Ver foto {n}'), { n: k }));
          b.appendChild(img(id, pad(k) + '-s', '', true));
          b.addEventListener('click', function () { irFoto(k - 1); });
          gal.thumbs.appendChild(b);
        })(k);
      }
      g.appendChild(gal.thumbs);
      marcarMiniatura();
    }
    return g;
  }
  function marcarMiniatura() {
    if (!gal.thumbs) return;
    var bs = gal.thumbs.children;
    for (var k = 0; k < bs.length; k++) bs[k].className = k === gal.i ? 'on' : '';
    var b = bs[gal.i];
    if (b) gal.thumbs.scrollTo({ left: b.offsetLeft - gal.thumbs.clientWidth / 2 + 36, behavior: 'smooth' });
  }
  function irFoto(i) {
    if (!gal.n) return;
    gal.i = (i + gal.n) % gal.n;
    gal.mainImg.src = BASE + 'assets/casas/' + gal.id + '/' + pad(gal.i + 1) + '.jpg';
    gal.count.textContent = (gal.i + 1) + ' / ' + gal.n;
    marcarMiniatura();
    new Image().src = BASE + 'assets/casas/' + gal.id + '/' + pad(((gal.i + 1) % gal.n) + 1) + '.jpg';
  }

  /* ---------- visor de foto ampliada (zoom) ---------- */
  var ICO_MAS = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2M11 8v6M8 11h6"/></svg>';
  var ICO_MENOS = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2M8 11h6"/></svg>';
  var vi = null;                      // elementos del visor (se crea la primera vez que se usa)
  var visor = { open: false, zoom: false, token: 0, drag: null, moved: false, x0: null, lastFocus: null };

  function ruta(nombre) { return BASE + 'assets/casas/' + gal.id + '/' + nombre + '.jpg'; }
  function boton2(cls, label, html) {
    var b = el('button', 'lb-btn ' + cls); b.type = 'button'; b.setAttribute('aria-label', label);
    b.insertAdjacentHTML('beforeend', html); return b;
  }
  function crearVisor() {
    if (vi) return vi;
    vi = {};
    vi.root = el('div', 'lightbox'); vi.root.hidden = true;
    vi.root.setAttribute('role', 'dialog'); vi.root.setAttribute('aria-modal', 'true'); vi.root.setAttribute('aria-label', T('Foto ampliada'));
    vi.stage = el('div', 'lb-stage');
    vi.img = new Image(); vi.img.className = 'lb-img'; vi.img.alt = ''; vi.img.draggable = false;
    vi.stage.appendChild(vi.img);
    vi.close = boton2('lb-close', T('Cerrar foto ampliada'), '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>');
    vi.zoom = boton2('lb-zoom', T('Acercar'), ICO_MAS);
    vi.prev = boton2('lb-prev', T('Foto anterior'), '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>');
    vi.next = boton2('lb-next', T('Foto siguiente'), '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>');
    vi.count = el('span', 'lb-count');
    [vi.stage, vi.close, vi.zoom, vi.prev, vi.next, vi.count].forEach(function (x) { vi.root.appendChild(x); });
    document.body.appendChild(vi.root);

    vi.close.addEventListener('click', cerrarVisor);
    vi.zoom.addEventListener('click', function () { zoomVisor(!visor.zoom); });
    vi.prev.addEventListener('click', function () { irVisor(-1); });
    vi.next.addEventListener('click', function () { irVisor(1); });

    // clic: acerca / aleja donde se pulsa; fuera de la foto cierra (o aleja si ya está acercada)
    vi.stage.addEventListener('click', function (e) {
      if (visor.moved) { visor.moved = false; return; }
      var r = vi.img.getBoundingClientRect();
      var dentro = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (dentro) zoomVisor(!visor.zoom, e);
      else if (visor.zoom) zoomVisor(false);
      else cerrarVisor();
    });
    // ratón: con la foto acercada se arrastra para moverla (en táctil se desliza con el dedo)
    vi.stage.addEventListener('pointerdown', function (e) {
      if (!visor.zoom || e.pointerType === 'touch' || e.button !== 0) return;
      visor.drag = { x: e.clientX, y: e.clientY, l: vi.stage.scrollLeft, t: vi.stage.scrollTop };
      visor.moved = false;
      vi.stage.setPointerCapture(e.pointerId);
      vi.root.classList.add('drag');
    });
    vi.stage.addEventListener('pointermove', function (e) {
      var d = visor.drag; if (!d) return;
      var dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) visor.moved = true;
      vi.stage.scrollLeft = d.l - dx; vi.stage.scrollTop = d.t - dy;
    });
    function soltar() { visor.drag = null; vi.root.classList.remove('drag'); }
    vi.stage.addEventListener('pointerup', soltar);
    vi.stage.addEventListener('pointercancel', soltar);
    // táctil: deslizar de lado cambia de foto (solo sin zoom)
    vi.stage.addEventListener('touchstart', function (e) { visor.x0 = (!visor.zoom && e.touches.length === 1) ? e.touches[0].clientX : null; }, { passive: true });
    vi.stage.addEventListener('touchend', function (e) {
      if (visor.x0 == null) return;
      var dx = e.changedTouches[0].clientX - visor.x0; visor.x0 = null;
      if (Math.abs(dx) > 50) { visor.moved = true; irVisor(dx < 0 ? 1 : -1); }
    });
    return vi;
  }
  function zoomVisor(on, ev) {
    if (!vi || on === visor.zoom) return;
    var r = vi.img.getBoundingClientRect();
    var fx = ev ? (ev.clientX - r.left) / r.width : 0.5;
    var fy = ev ? (ev.clientY - r.top) / r.height : 0.5;
    visor.zoom = on;
    vi.root.classList.toggle('zoomed', on);
    vi.zoom.innerHTML = on ? ICO_MENOS : ICO_MAS;
    vi.zoom.setAttribute('aria-label', on ? T('Alejar') : T('Acercar'));
    if (on) {
      var w = Math.max(r.width * 1.8, 1500);       // en móvil se llega al tamaño real de la foto (1500 px)
      vi.img.style.width = w + 'px';
      vi.stage.scrollLeft = vi.img.offsetLeft + fx * vi.img.offsetWidth - vi.stage.clientWidth / 2;
      vi.stage.scrollTop = vi.img.offsetTop + fy * vi.img.offsetHeight - vi.stage.clientHeight / 2;
    } else {
      vi.img.style.width = '';
      vi.stage.scrollLeft = 0; vi.stage.scrollTop = 0;
    }
  }
  function mostrarVisor() {
    var k = pad(gal.i + 1), token = ++visor.token;
    zoomVisor(false);
    vi.img.src = ruta(k);                           // la del panel (ya en caché) mientras llega la grande
    vi.img.alt = gal.mainImg.alt;
    vi.count.textContent = (gal.i + 1) + ' / ' + gal.n;
    var grande = new Image();
    grande.onload = function () { if (token === visor.token) vi.img.src = grande.src; };
    grande.src = ruta(k + '-xl');
    if (gal.n > 1) new Image().src = ruta(pad(((gal.i + 1) % gal.n) + 1) + '-xl');
  }
  function irVisor(delta) { irFoto(gal.i + delta); mostrarVisor(); }
  function abrirVisor() {
    if (!gal.id) return;
    crearVisor();
    visor.lastFocus = document.activeElement;
    vi.prev.hidden = vi.next.hidden = gal.n < 2;
    vi.count.hidden = gal.n < 2;
    mostrarVisor();
    vi.root.hidden = false; vi.root.classList.add('open'); visor.open = true;
    vi.close.focus();
  }
  function cerrarVisor() {
    if (!visor.open) return;
    visor.open = false; visor.token++;
    zoomVisor(false);
    vi.root.classList.remove('open'); vi.root.hidden = true;
    vi.img.removeAttribute('src');
    if (visor.lastFocus && visor.lastFocus.focus && document.contains(visor.lastFocus)) visor.lastFocus.focus();
  }
  function teclasVisor(e) {
    if (e.key === 'Escape') cerrarVisor();
    else if (e.key === 'ArrowRight' && gal.n > 1) irVisor(1);
    else if (e.key === 'ArrowLeft' && gal.n > 1) irVisor(-1);
    else if (e.key === '+' || e.key === '=') zoomVisor(true);
    else if (e.key === '-' || e.key === '_') zoomVisor(false);
    else if (e.key === 'Tab') {                      // el foco se queda dentro del visor
      var f = [vi.close, vi.zoom, vi.prev, vi.next].filter(function (b) { return !b.hidden; });
      var i = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  }

  function descripcion(texto) {
    var box = el('div', 'm-desc'), ul = null;
    T(texto).split('\n').forEach(function (l) {
      l = l.trim(); if (!l) return;
      var m = /^([-·•])\s*(.*)$/.exec(l);
      if (m) {
        if (!ul) { ul = el('ul'); box.appendChild(ul); }
        ul.appendChild(el('li', null, m[2]));
        return;
      }
      ul = null;
      box.appendChild(el('p', /:$/.test(l) ? 'sub' : null, l));
    });
    return box;
  }
  function lista(items) {
    var u = el('ul', 'feat');
    items.forEach(function (t) { u.appendChild(el('li', null, T(t))); });
    return u;
  }
  function seccion(titulo, contenido) {
    var s = el('section'); s.appendChild(el('h3', null, titulo)); s.appendChild(contenido); return s;
  }
  function boton(texto, href, cls, externo) {
    var a = el('a', cls, texto); a.href = href;
    if (externo) { a.target = '_blank'; a.rel = 'noopener'; }
    return a;
  }

  function mapa(d) {
    var box = el('div', 'm-map');
    var lat = d.lat, lon = d.lon;
    box.appendChild(el('p', 'note', T('Ubicación según el anuncio de idealista.')));
    var f = document.createElement('iframe');
    f.title = F(T('Mapa: {dir}'), { dir: d.address });
    f.loading = 'lazy';
    f.referrerPolicy = 'no-referrer';
    f.src = 'https://www.openstreetmap.org/export/embed.html?bbox=' +
      [lon - 0.006, lat - 0.003, lon + 0.006, lat + 0.003].join('%2C') + '&layer=mapnik&marker=' + lat + '%2C' + lon;
    box.appendChild(f);
    var l = el('div', 'map-links');
    l.appendChild(boton(T('Abrir en Google Maps'), 'https://www.google.com/maps?q=' + lat + ',' + lon, null, true));
    l.appendChild(boton(T('Abrir en OpenStreetMap'), 'https://www.openstreetmap.org/?mlat=' + lat + '&mlon=' + lon + '#map=17/' + lat + '/' + lon, null, true));
    box.appendChild(l);
    return box;
  }

  function construirPanel(id) {
    var c = casas[id], d = c.d, x = datos(d), pct = descuento(d);
    dialog.textContent = '';

    var top = el('div', 'm-top');
    if (c.n > 0) top.appendChild(galeria(id, c.n, F(T('{tipo} en {dir}'), { tipo: T(tipo(d)), dir: d.address })));
    else { top.style.gridTemplateColumns = '1fr'; gal.n = 0; }

    var sm = el('div', 'm-summary');
    var h = el('h2', null, F(T('{tipo} en {dir}'), { tipo: T(tipo(d)), dir: d.address })); h.id = 'm-title';
    sm.appendChild(h);
    sm.appendChild(el('div', 'where', lugar(d)));
    var pr = el('div', 'm-price-row');
    pr.appendChild(el('span', 'm-price', eur(d.price)));
    if (pct) { pr.appendChild(el('span', 'old', eur(d.oldPrice))); pr.appendChild(el('span', 'tag down', '-' + pct + '%')); }
    sm.appendChild(pr);
    var meta = [];
    if (pct) meta.push(T('Precio rebajado respecto al original'));
    if (d.pricePerM2) meta.push(eur(d.pricePerM2) + '/m²');
    if (meta.length) sm.appendChild(el('div', 'm-pm2', meta.join(' · ')));
    var chips = el('div', 'm-specs');
    (d.chips || []).forEach(function (t) { chips.appendChild(el('span', 'chip', T(t))); });
    if (x.ban) chips.appendChild(el('span', 'chip', x.ban + ' ' + (x.ban === '1' ? T('baño') : T('baños'))));
    sm.appendChild(chips);

    var ac = el('div', 'm-actions');
    var msg = F(T('Hola Adrián, me interesa el inmueble de {dir} ({lugar}), anuncio {id}. ¿Podemos hablar?'), { dir: d.address, lugar: lugar(d), id: d.id });
    ac.appendChild(boton(T('Preguntar por WhatsApp'), 'https://wa.me/' + WA + '?text=' + encodeURIComponent(msg), 'btn btn-dark', true));
    ac.appendChild(botonIdealista(d, 'btn btn-outline'));
    ac.appendChild(boton(T('Escribir un correo'), 'mailto:' + MAIL + '?subject=' + encodeURIComponent(F(T('Interés en {dir}'), { dir: d.address })) + '&body=' + encodeURIComponent(msg), 'btn btn-outline'));
    sm.appendChild(ac);
    sm.appendChild(el('div', 'm-ref', F(T('Referencia idealista: {id}'), { id: d.id })));
    top.appendChild(sm);
    dialog.appendChild(top);

    var sec = el('div', 'm-sections');
    if (d.description) sec.appendChild(seccion(T('Descripción'), descripcion(d.description)));
    if (d.basics && d.basics.length) sec.appendChild(seccion(T('Características'), lista(d.basics)));
    if (d.equipment && d.equipment.length) sec.appendChild(seccion(T('Equipamiento'), lista(d.equipment)));
    if (d.energy && d.energy.length) sec.appendChild(seccion(T('Certificado energético'), lista(d.energy)));
    if (typeof d.lat === 'number' && typeof d.lon === 'number') sec.appendChild(seccion(T('Ubicación'), mapa(d)));
    dialog.appendChild(sec);
    dialog.scrollTop = 0;
  }

  function abrir(id, sinHistorial) {
    if (!casas[id]) return;
    if (!modal.classList.contains('open')) lastFocus = document.activeElement;
    construirPanel(id);
    modal.hidden = false;
    modal.classList.add('open');
    document.body.classList.add('modal-open');
    if (!sinHistorial && location.hash !== '#casa-' + id) history.pushState(null, '', '#casa-' + id);
    closeBtn.focus();
  }
  function cerrarPanel() {
    cerrarVisor();
    modal.classList.remove('open');
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    dialog.textContent = '';       // descarta el mapa y las fotos del panel
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function cerrar() {
    if (/^#casa-/.test(location.hash)) history.back(); else cerrarPanel();
  }
  function segunHash() {
    var m = /^#casa-(\d+)$/.exec(location.hash);
    if (m && casas[m[1]]) abrir(m[1], true); else if (modal.classList.contains('open')) cerrarPanel();
  }

  closeBtn.addEventListener('click', cerrar);
  modal.addEventListener('click', function (e) { if (e.target === modal) cerrar(); });
  window.addEventListener('popstate', segunHash);
  document.addEventListener('keydown', function (e) {
    if (visor.open) { teclasVisor(e); return; }
    if (!modal.classList.contains('open')) return;
    if (e.key === 'Escape') cerrar();
    else if (e.key === 'ArrowRight') irFoto(gal.i + 1);
    else if (e.key === 'ArrowLeft') irFoto(gal.i - 1);
    else if (e.key === 'Tab') {            // mantiene el foco dentro del panel
      var f = [].slice.call(modal.querySelectorAll('a[href],button:not([disabled])')).filter(function (x) { return x.offsetParent !== null || x === closeBtn; });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  /* ---------- carga ---------- */
  function fallo() {
    propsEl.textContent = '';
    var p = el('p', 'props-msg');
    p.appendChild(document.createTextNode(T('No se han podido cargar los inmuebles ahora mismo.') + ' '));
    var a = el('a', null, T('Contáctame')); a.href = '#contacto';
    p.appendChild(a); p.appendChild(document.createTextNode(' ' + T('y te los enseño.')));
    propsEl.appendChild(p);
  }
  function json(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(url); return r.json(); });
  }

  function cargar() {
    if (window.CASAS_DATA) {          // data/casas.js (también funciona abriendo index.html desde el disco)
      return Promise.resolve((window.CASAS_DATA.casas || []).map(function (c) { return { id: c.id, d: c.d, n: c.fotos }; }));
    }
    return json(BASE + 'data/index.json').then(function (idx) {
      return Promise.all((idx.casas || []).map(function (c) {
        return json(BASE + 'data/anuncios/' + c.id + '.json').then(function (d) { return { id: c.id, d: d, n: c.fotos }; }).catch(function () { return null; });
      }));
    });
  }

  cargar().then(function (lista) {
    lista = lista.filter(Boolean);
    propsEl.textContent = '';
    if (!lista.length) { propsEl.appendChild(el('p', 'props-msg', T('Ahora mismo no hay inmuebles publicados. Escríbeme y te cuento lo que viene.'))); return; }
    lista.forEach(function (c) { casas[c.id] = c; propsEl.appendChild(tarjeta(c.id)); });
    segunHash();
  }).catch(fallo);
})();
