/* Studio4Core — home page choreography (services HUD, approach, showreel, works ring, marquee). */
(function () {
  'use strict';

  var html = document.documentElement;
  var mq = function (q) { return !!(window.matchMedia && window.matchMedia(q).matches); };
  var reduceMotion = mq('(prefers-reduced-motion: reduce)');
  var hasIO = 'IntersectionObserver' in window;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ---------- services HUD ---------- */
  var cards = [].slice.call(document.querySelectorAll('#services .service-card'));
  var hud = document.querySelector('.s4c-hud');
  function setService(i) {
    cards.forEach(function (c, j) { c.classList.toggle('is-current', j === i); });
    if (!hud) return;
    var c = cards[i];
    if (!c) return;
    var title = c.querySelector('.card-title'), desc = c.querySelector('.card-desc');
    hud.querySelector('[data-hud-num]').textContent = '0' + (i + 1);
    hud.querySelector('[data-hud-title]').textContent = title ? title.textContent : '';
    hud.querySelector('[data-hud-desc]').textContent = desc ? desc.textContent : '';
    hud.querySelector('[data-hud-link]').setAttribute('href', c.getAttribute('href'));
    hud.style.setProperty('--hud-p', ((i + 1) / cards.length).toFixed(3));
    hud.classList.remove('is-swap'); void hud.offsetWidth; hud.classList.add('is-swap');
  }
  if (cards.length && hasIO) {
    var cardIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) setService(cards.indexOf(en.target)); });
    }, { rootMargin: '-45% 0px -45% 0px' });
    cards.forEach(function (c) { cardIO.observe(c); });
  }
  if (cards.length) setService(0);

  /* ---------- approach chapters ---------- */
  var chapters = [].slice.call(document.querySelectorAll('.s4c-chapter'));
  var dots = [].slice.call(document.querySelectorAll('.s4c-approach-nav li'));
  if (chapters.length && hasIO) {
    var chIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var i = chapters.indexOf(en.target);
        chapters.forEach(function (c, j) { c.classList.toggle('is-current', j === i); });
        dots.forEach(function (d, j) { d.classList.toggle('is-current', j === i); });
      });
    }, { rootMargin: '-40% 0px -40% 0px' });
    chapters.forEach(function (c) { chIO.observe(c); });
  }

  /* ---------- showreel: plays only while on screen ---------- */
  var reel = document.querySelector('.s4c-reel');
  if (reel) {
    var frame = reel.querySelector('.s4c-reel-frame');
    var vids = [].slice.call(reel.querySelectorAll('video'));
    var userPaused = false, onScreen = false;
    var visibleVid = function () {
      for (var i = 0; i < vids.length; i++) if (vids[i].offsetParent !== null || getComputedStyle(vids[i]).display !== 'none') return vids[i];
      return vids[0];
    };
    var sync = function () {
      var v = visibleVid();
      vids.forEach(function (o) { if (o !== v && !o.paused) o.pause(); });
      if (!v) return;
      if (onScreen && !userPaused) {
        if (v.preload === 'none') v.preload = 'auto';
        var p = v.play();
        if (p && p.catch) p.catch(function () { /* autoplay refused: stays on first frame */ });
        reel.classList.add('is-playing');
      } else {
        v.pause();
        reel.classList.remove('is-playing');
      }
    };
    if (hasIO) {
      new IntersectionObserver(function (en) { onScreen = en[0].isIntersecting; sync(); }, { threshold: 0.2 }).observe(reel);
    }
    if (frame) {
      frame.addEventListener('click', function () {
        userPaused = !userPaused;
        frame.setAttribute('data-cursor', userPaused ? 'Play' : 'Pause');
        sync();
      });
    }
    window.addEventListener('resize', sync);
    var onReelScroll = function () {
      var r = reel.getBoundingClientRect(), vh = window.innerHeight;
      var p = clamp((vh - r.top) / (vh * 0.9), 0, 1);
      reel.style.setProperty('--p', p.toFixed(3));
    };
    if (!reduceMotion) { window.addEventListener('scroll', onReelScroll, { passive: true }); onReelScroll(); }
    else reel.style.setProperty('--p', '1');
  }

  /* ---------- marquee driven by scroll velocity ---------- */
  var mTrack = document.querySelector('.s4c-marquee-track');
  if (mTrack) {
    mTrack.innerHTML += mTrack.innerHTML;
    var mx = 0, vel = 0, lastSY = window.scrollY, lastT = performance.now(), mVisible = true;
    if (hasIO) new IntersectionObserver(function (en) { mVisible = en[0].isIntersecting; }).observe(mTrack);
    (function loop(now) {
      var dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
      var sy = window.scrollY, dv = (sy - lastSY) / Math.max(dt, 0.001); lastSY = sy;
      vel += (dv - vel) * 0.1;
      if (mVisible) {
        var half = mTrack.scrollWidth / 2;
        if (!reduceMotion) mx -= (40 + Math.abs(vel) * 0.25) * dt * (vel < -5 ? -1 : 1);
        if (half > 0) { if (mx <= -half) mx += half; if (mx > 0) mx -= half; }
        var skew = reduceMotion ? 0 : clamp(vel * -0.006, -8, 8);
        mTrack.style.transform = 'translate3d(' + mx.toFixed(1) + 'px,0,0) skewX(' + skew.toFixed(2) + 'deg)';
      }
      requestAnimationFrame(loop);
    })(lastT);
  }

  /* ---------- selected works: CSS 3D ring fed by the same Google Sheet as the projects page ---------- */
  var ringWrap = document.getElementById('s4cRing');
  if (ringWrap) buildRing(ringWrap);

  function driveThumb(url) {
    if (!url) return '';
    url = url.trim();
    if (url.indexOf('drive.google.com') > -1) {
      var m = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
      if (m && m[1]) return 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w800';
    }
    return url;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function buildRing(wrap) {
    var track = wrap.querySelector('.s4c-ring-track');
    var sheet = wrap.getAttribute('data-sheet');
    var base = wrap.getAttribute('data-link-base') || '';
    if (!track || !sheet) return;
    fetch(sheet).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then(function (csv) {
      var rows = window.Papa ? window.Papa.parse(csv, { header: false }).data : [];
      var items = [];
      for (var i = 2; i < rows.length; i++) {
        var row = rows[i] || [];
        var cat = (row[1] || '').trim(), title = (row[2] || '').trim();
        if (!title || title.toLowerCase() === 'title' || cat.toLowerCase() === 'category') continue;
        items.push({ cat: cat.replace(/_/g, ' '), title: title, img: driveThumb(row[3]), desc: (row[4] || '').trim() });
      }
      if (!items.length) throw new Error('no rows');
      mount(items);
    }).catch(function (err) {
      wrap.classList.add('is-failed');
      if (window.console) console.warn('[S4C] works ring:', err);
    });

    function mount(items) {
      var n = items.length;
      track.innerHTML = items.map(function (it, i) {
        return '<a class="s4c-work" href="' + base + encodeURIComponent(it.title) + '" data-cursor="Open" style="--i:' + i + '">' +
          '<span class="s4c-work-img"><img src="' + esc(it.img) + '" alt="' + esc(it.title) + '" loading="lazy" decoding="async" ' +
          'onerror="this.parentNode.classList.add(\'is-missing\');this.remove()"></span>' +
          '<span class="s4c-work-meta"><span class="s4c-work-cat">' + esc(it.cat) + '</span>' +
          '<span class="s4c-work-title">' + esc(it.title) + '</span></span>' +
          '<span class="s4c-work-num">' + (i < 9 ? '0' : '') + (i + 1) + '</span></a>';
      }).join('');
      var works = [].slice.call(track.children);
      var step = 360 / n;
      var counter = wrap.querySelector('[data-ring-count]');
      var titleOut = wrap.querySelector('[data-ring-title]');
      var radius = 0;
      function layout() {
        var w = works[0].offsetWidth || 300;
        radius = Math.round((w / 2) / Math.tan(Math.PI / n) + Math.max(28, w * 0.12));
        if (n < 3) radius = w;
        works.forEach(function (el, i) { el.style.transform = 'rotateY(' + (i * step) + 'deg) translateZ(' + radius + 'px)'; });
        track.style.setProperty('--r', radius + 'px');
      }
      layout();
      window.addEventListener('resize', layout);
      wrap.classList.add('is-ready');

      var rot = 0, vel = 0, target = null, dragging = false, moved = 0, lastX = 0, idleAt = 0, front = -1, inView = true;
      if (hasIO) new IntersectionObserver(function (en) { inView = en[0].isIntersecting; }).observe(wrap);
      var stage = wrap.querySelector('.s4c-ring-stage') || wrap;
      stage.addEventListener('pointerdown', function (e) {
        if (e.button !== 0) return;
        dragging = true; moved = 0; lastX = e.clientX; vel = 0; target = null;
        wrap.classList.add('is-dragging');
      });
      window.addEventListener('pointermove', function (e) {
        if (!dragging) return;
        var dx = e.clientX - lastX; lastX = e.clientX; moved += Math.abs(dx);
        var d = dx * 0.22;
        rot += d; vel = d;
      }, { passive: true });
      var end = function () { if (!dragging) return; dragging = false; idleAt = performance.now(); wrap.classList.remove('is-dragging'); };
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
      track.addEventListener('click', function (e) { if (moved > 6) { e.preventDefault(); e.stopPropagation(); } }, true);
      track.addEventListener('dragstart', function (e) { e.preventDefault(); });
      function goTo(i) { target = -i * step; idleAt = performance.now(); }
      function nearest() { return Math.round(-rot / step); }
      var prev = wrap.querySelector('[data-ring-prev]'), next = wrap.querySelector('[data-ring-next]');
      if (prev) prev.addEventListener('click', function () { goTo(nearest() - 1); });
      if (next) next.addEventListener('click', function () { goTo(nearest() + 1); });
      works.forEach(function (el, i) {
        el.addEventListener('focus', function () {
          var k = nearest(), off = ((i - k) % n + n) % n;
          if (off > n / 2) off -= n;
          goTo(k + off);
        });
      });

      var lastT = performance.now();
      (function loop(now) {
        var dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
        if (inView) {
          if (!dragging) {
            if (target !== null) {
              rot += (target - rot) * (1 - Math.exp(-dt * 7));
              if (Math.abs(target - rot) < 0.05) { rot = target; target = null; }
            } else if (Math.abs(vel) > 0.02) {
              rot += vel; vel *= Math.pow(0.93, dt * 60);
            } else if (!reduceMotion && now - idleAt > 2600) {
              rot -= dt * 6;
            }
          }
          track.style.transform = 'translateZ(' + (-radius) + 'px) rotateY(' + rot.toFixed(2) + 'deg)';
          for (var i = 0; i < n; i++) {
            var a = ((i * step + rot) % 360 + 540) % 360 - 180;
            var f = Math.max(0, Math.cos(a * Math.PI / 180));
            works[i].style.setProperty('--f', f.toFixed(3));
            works[i].style.zIndex = Math.round(f * 100);
          }
          var k = ((nearest() % n) + n) % n;
          if (k !== front) {
            front = k;
            works.forEach(function (el, j) { el.classList.toggle('is-front', j === k); el.tabIndex = 0; });
            if (counter) counter.textContent = (k < 9 ? '0' : '') + (k + 1) + ' / ' + (n < 10 ? '0' : '') + n;
            if (titleOut) titleOut.textContent = items[k].title + ' \u2014 ' + items[k].cat;
          }
        }
        requestAnimationFrame(loop);
      })(lastT);
    }
  }
})();
