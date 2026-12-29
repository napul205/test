/* Studio4Core — shared interaction layer for every page (progressive enhancement). */
(function () {
  'use strict';

  var html = document.documentElement;
  var mq = function (q) { return !!(window.matchMedia && window.matchMedia(q).matches); };
  var reduceMotion = mq('(prefers-reduced-motion: reduce)');
  var finePointer = mq('(pointer: fine)') && mq('(hover: hover)');
  var store = {
    get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* private mode */ } }
  };
  html.classList.add('s4c-js');
  if (finePointer) html.classList.add('s4c-fine');

  /* ---------- page curtain (arrive / leave) ---------- */
  var curtain = document.createElement('div');
  curtain.className = 's4c-curtain';
  curtain.setAttribute('aria-hidden', 'true');
  curtain.innerHTML = '<span class="s4c-curtain-mark"><i></i><i></i></span><span class="s4c-curtain-word">Studio4Core</span>';
  document.body.appendChild(curtain);
  var loader = document.querySelector('.s4c-loader');
  if (html.classList.contains('s4c-arrive') && !loader && !reduceMotion) {
    curtain.classList.add('is-cover');
    html.classList.remove('s4c-arrive');
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { curtain.classList.remove('is-cover'); curtain.classList.add('is-out'); });
    });
  } else {
    html.classList.remove('s4c-arrive');
  }

  function internalTarget(a, e) {
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
    if (a.target && a.target !== '_self') return false;
    if (a.hasAttribute('download') || a.getAttribute('data-no-transition') !== null) return false;
    var href = a.getAttribute('href');
    if (!href || href.charAt(0) === '#' || /^(mailto:|tel:|javascript:)/i.test(href)) return false;
    var url;
    try { url = new URL(a.href, location.href); } catch (err) { return false; }
    if (url.origin !== location.origin) return false;
    if (url.pathname === location.pathname && url.search === location.search && url.hash) return false;
    return url.href;
  }
  if (!reduceMotion) {
    document.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('a[href]') : null;
      var dest = internalTarget(a, e);
      if (!dest) return;
      e.preventDefault();
      store.set('s4c-nav', '1');
      curtain.classList.remove('is-out', 'is-cover');
      curtain.classList.add('is-in');
      setTimeout(function () { location.href = dest; }, 520);
    });
  }
  window.addEventListener('pageshow', function (e) {
    if (e.persisted) { curtain.classList.remove('is-in', 'is-cover'); curtain.classList.add('is-out'); }
  });

  /* ---------- loader (home) ---------- */
  function markLoaded() {
    if (html.classList.contains('s4c-loaded')) return;
    html.classList.add('s4c-loaded');
    document.dispatchEvent(new CustomEvent('s4c:loaded'));
  }
  if (loader) {
    var countEl = loader.querySelector('[data-count]');
    var quick = !!store.get('s4c-seen') || reduceMotion;
    store.set('s4c-seen', '1');
    var shown = 0, cap = 90, startT = performance.now(), dur = quick ? 350 : 1500, finished = false;
    var needs3D = !!document.querySelector('.s4c-stage');
    var got3D = !needs3D || html.classList.contains('s4c-3d') || html.classList.contains('s4c-no3d');
    var gotFonts = !document.fonts;
    var done = function () { got3D = true; };
    document.addEventListener('s4c:3d-ready', done);
    document.addEventListener('s4c:3d-failed', done);
    if (document.fonts) document.fonts.ready.then(function () { gotFonts = true; });
    var limit = startT + (quick ? 2500 : 5000);
    (function step(now) {
      var p = Math.min(1, (now - startT) / dur);
      var ready = got3D && gotFonts && p >= 1;
      if (ready || now > limit) cap = 100;
      shown += ((cap * (cap === 100 ? 1 : p)) - shown) * (cap === 100 ? 0.25 : 0.2);
      if (cap === 100 && shown > 99.4) shown = 100;
      if (countEl) countEl.textContent = (shown < 10 ? '0' : '') + Math.floor(shown);
      loader.style.setProperty('--load', (shown / 100).toFixed(3));
      if (shown >= 100 && !finished) {
        finished = true;
        setTimeout(function () {
          markLoaded();
          loader.setAttribute('aria-hidden', 'true');
          setTimeout(function () { if (loader.parentNode) loader.parentNode.removeChild(loader); }, 1600);
        }, quick ? 60 : 220);
        return;
      }
      requestAnimationFrame(step);
    })(startT);
  } else {
    markLoaded();
  }

  /* ---------- scroll progress + header behaviour ---------- */
  var bar = document.createElement('div');
  bar.className = 's4c-progress';
  bar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(bar);
  var header = document.querySelector('.site-header');
  var nav = document.querySelector('.site-nav');
  var lastY = window.scrollY, ticking = false;
  function onScroll() {
    var y = window.scrollY, max = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, y / max) : 0).toFixed(4) + ')';
    if (header) {
      var navOpen = nav && nav.classList.contains('active');
      if (navOpen || y < 160 || y < lastY - 4) header.classList.remove('s4c-header-hide');
      else if (y > lastY + 6) header.classList.add('s4c-header-hide');
    }
    lastY = y;
    ticking = false;
  }
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  /* ---------- reveal on scroll ---------- */
  var REVEAL = [
    '[data-reveal]', '.section-heading > *', '.about-text > *', '.about-img', '.trace-cta h2', '.trace-row',
    '.footer-grid > div', '.main > h1', '.main > h2', '.main > p', '.main > hr', '#myBtnContainer', '.s4c-head-text > *',
    '.page-header > *', '.contact-info', '.contact-form-wrapper', '.faq-item', '.project-link',
    '.component-menu > div', '.img-text', '.single-img', '.single-text', '.gallery-grid img', '.paginationbox',
    '.values-section > *', '.team-header > *', '.team-card', '.project-header > *'
  ].join(',');
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
    var n = 0;
    entries.forEach(function (en) {
      if (!en.isIntersecting) return;
      en.target.style.setProperty('--rv-d', (Math.min(n++, 6) * 80) + 'ms');
      en.target.classList.add('is-in');
      io.unobserve(en.target);
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.01 }) : null;
  function revealScan(scope) {
    var list = (scope || document).querySelectorAll(REVEAL);
    [].forEach.call(list, function (el) {
      if (el.classList.contains('s4c-rv') || el.closest('.s4c-loader, .site-header')) return;
      el.classList.add('s4c-rv');
      if (io && !reduceMotion) io.observe(el); else el.classList.add('is-in');
    });
  }
  revealScan();
  ['project-container', 'dynamic-content', 'news-container', 'teamContainer'].forEach(function (id) {
    var box = document.getElementById(id);
    if (!box || !('MutationObserver' in window)) return;
    new MutationObserver(function () { revealScan(box); }).observe(box, { childList: true, subtree: true });
  });

  /* ---------- 3D tilt + glare ---------- */
  var TILT = '.service-card, .project-link .content, .news-card, .s4c-tilt';
  if (finePointer && !reduceMotion) {
    var tiltEl = null;
    document.addEventListener('pointermove', function (e) {
      var el = e.target.closest ? e.target.closest(TILT) : null;
      if (tiltEl && tiltEl !== el) resetTilt(tiltEl);
      tiltEl = el;
      if (!el || el.hasAttribute('data-no-tilt')) return;
      var r = el.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      var power = el.classList.contains('contact-form-wrapper') ? 2 : 7;
      el.classList.add('s4c-tilting');
      el.style.setProperty('--rx', ((0.5 - y) * power).toFixed(2) + 'deg');
      el.style.setProperty('--ry', ((x - 0.5) * power).toFixed(2) + 'deg');
      el.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
      el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
    }, { passive: true });
    document.addEventListener('pointerleave', function () { if (tiltEl) resetTilt(tiltEl); tiltEl = null; });
  }
  function resetTilt(el) {
    el.classList.remove('s4c-tilting');
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  }

  /* ---------- magnetic buttons ---------- */
  if (finePointer && !reduceMotion) {
    [].forEach.call(document.querySelectorAll('.trace-btn, .btn-primary, .s4c-magnetic'), function (b) {
      b.addEventListener('pointermove', function (e) {
        var r = b.getBoundingClientRect();
        var dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
        var s = b.classList.contains('btn-primary') ? 0.08 : 0.25;
        b.style.transform = 'translate(' + (dx * s).toFixed(1) + 'px,' + (dy * s * 1.4).toFixed(1) + 'px)';
      });
      b.addEventListener('pointerleave', function () { b.style.transform = ''; });
    });
  }

  /* ---------- cursor ring with contextual labels ---------- */
  if (finePointer && !reduceMotion) {
    var ring = document.createElement('div');
    ring.className = 's4c-cursor';
    ring.setAttribute('aria-hidden', 'true');
    ring.innerHTML = '<span class="s4c-cursor-label"></span>';
    document.body.appendChild(ring);
    var lbl = ring.firstChild;
    var cx = -100, cy = -100, rx = -100, ry = -100, seen = false;
    document.addEventListener('pointermove', function (e) {
      cx = e.clientX; cy = e.clientY;
      if (!seen) { seen = true; rx = cx; ry = cy; ring.classList.add('is-on'); }
      var t = e.target.closest ? e.target : null;
      var tagged = t && t.closest('[data-cursor]');
      var link = t && t.closest('a, button, select, label, .btn, input[type="range"]');
      var text = t && t.closest('input:not([type="range"]), textarea');
      var label = tagged ? tagged.getAttribute('data-cursor') : '';
      if (lbl.textContent !== label) lbl.textContent = label;
      ring.classList.toggle('has-label', !!label);
      ring.classList.toggle('is-link', !label && !!link);
      ring.classList.toggle('is-text', !!text);
    }, { passive: true });
    document.addEventListener('pointerdown', function () { ring.classList.add('is-down'); });
    document.addEventListener('pointerup', function () { ring.classList.remove('is-down'); });
    document.documentElement.addEventListener('mouseleave', function () { ring.classList.remove('is-on'); seen = false; });
    (function follow() {
      rx += (cx - rx) * 0.2; ry += (cy - ry) * 0.2;
      ring.style.transform = 'translate3d(' + rx.toFixed(1) + 'px,' + ry.toFixed(1) + 'px,0)';
      requestAnimationFrame(follow);
    })();
  }

  /* ---------- footer wordmark ---------- */
  var footer = document.getElementById('footer');
  if (footer && !footer.querySelector('.s4c-wordmark')) {
    var wm = document.createElement('div');
    wm.className = 's4c-wordmark';
    wm.setAttribute('aria-hidden', 'true');
    wm.innerHTML = '<span>Studio</span><em>4</em><span>Core</span>';
    var bottom = footer.querySelector('.footer-bottom');
    footer.insertBefore(wm, bottom || null);
    wm.setAttribute('data-reveal', '');
    revealScan(footer);
  }
})();
