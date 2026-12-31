/* Studio4Core — interactive 3D layer.
   three.js is loaded on demand; every page keeps working without it. */
(function () {
  'use strict';

  var html = document.documentElement;
  var THREE_SRC = [
    'https://cdn.jsdelivr.net/npm/three@0.164.1/build/three.module.js',
    'https://unpkg.com/three@0.164.1/build/three.module.js'
  ];
  var mq = function (q) { return !!(window.matchMedia && window.matchMedia(q).matches); };
  var reduceMotion = mq('(prefers-reduced-motion: reduce)');
  var finePointer = mq('(pointer: fine)');
  var threeP = null, villaP = null;
  var VILLA_SRC = (function () {
    var me = document.currentScript && document.currentScript.src;
    return me ? me.replace(/js\/s4c-3d\.js.*$/, 'models/villa.js') : '/assets/models/villa.js';
  })();

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function seeded(s) { return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

  function webglOK() {
    try {
      var c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch (e) { return false; }
  }

  function loadThree() {
    if (!threeP) {
      threeP = (function attempt(i) {
        return import(THREE_SRC[i]).catch(function (err) {
          if (i + 1 < THREE_SRC.length) return attempt(i + 1);
          throw err;
        });
      })(0);
    }
    return threeP;
  }

  /* The villa ships as a base64 GLB inside a script, so it also loads when a page is opened straight from disk. */
  function loadVilla() {
    if (!villaP) {
      villaP = new Promise(function (resolve, reject) {
        var tag = document.createElement('script');
        tag.async = true;
        tag.src = VILLA_SRC;
        tag.onload = function () {
          if (window.S4C_VILLA) resolve(window.S4C_VILLA); else reject(new Error('villa model is empty'));
          window.S4C_VILLA = null;
        };
        tag.onerror = function () { reject(new Error('villa model not found: ' + VILLA_SRC)); };
        document.head.appendChild(tag);
      }).then(readGLB);
    }
    return villaP;
  }

  function readGLB(b64) {
    var bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var head = new DataView(bytes.buffer), len = head.getUint32(12, true);
    var json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + len)));
    var body = bytes.buffer.slice(28 + len);
    return Promise.all((json.images || []).map(function (im) {
      return new Promise(function (resolve, reject) {
        var v = json.bufferViews[im.bufferView];
        var url = URL.createObjectURL(new Blob([new Uint8Array(body, v.byteOffset, v.byteLength)], { type: im.mimeType }));
        var img = new Image();
        img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('villa texture failed to decode')); };
        img.src = url;
      });
    })).then(function (images) { return { json: json, body: body, images: images }; });
  }

  var PAL = {
    ink: 0x15171a, glass: 0x9dbbc1, lawn: 0xd0d8c2, trunk: 0x6d5a47, city: 0xeae7e1
  };

  /* Scene states: target (tx,ty,tz), radius r, azimuth az, polar pol, screen offset sx/sy (desktop) and my (mobile),
     explode e, ghost g, blueprint b, structure s, trees t, city c. */
  var STATES = {
    hero:         { tx: 0.5, ty: 3.6, tz: 0, r: 62, az: 0.62, pol: 1.16, sx: 0.2, sy: 0.05, my: 0.17, e: 0, g: 0, b: 0, s: 0, t: 0.55, c: 0 },
    architecture: { tx: 0, ty: 4.2, tz: 0, r: 54, az: -0.55, pol: 1.2, sx: -0.2, sy: 0, my: 0.12, e: 0, g: 0, b: 0, s: 0, t: 0.35, c: 0 },
    interior:     { tx: 0, ty: 7.5, tz: 0, r: 66, az: 0.3, pol: 0.92, sx: -0.2, sy: 0, my: 0.12, e: 1, g: 1, b: 0, s: 0, t: 0.2, c: 0 },
    landscape:    { tx: 0, ty: 2, tz: 0, r: 82, az: 0.95, pol: 0.98, sx: -0.2, sy: 0, my: 0.12, e: 0, g: 0, b: 0, s: 0, t: 1, c: 0 },
    urban:        { tx: 0, ty: 0, tz: 0, r: 150, az: 0.25, pol: 0.78, sx: -0.2, sy: 0, my: 0.12, e: 0, g: 0, b: 0, s: 0, t: 1, c: 1 },
    context:      { tx: 0, ty: 1, tz: 0, r: 105, az: -0.75, pol: 0.86, sx: 0.2, sy: 0, my: 0.2, e: 0, g: 0, b: 0, s: 0, t: 1, c: 0.65 },
    precision:    { tx: 0, ty: 0, tz: 0, r: 66, az: 0, pol: 0.3, sx: 0.2, sy: 0, my: 0.2, e: 0, g: 0, b: 1, s: 0, t: 0, c: 0 },
    construction: { tx: 0, ty: 5.5, tz: 0, r: 64, az: 0.95, pol: 1.05, sx: 0.2, sy: 0, my: 0.2, e: 0.55, g: 0, b: 0, s: 1, t: 0, c: 0 },
    detail:       { tx: 7.5, ty: 5.6, tz: 6, r: 22, az: 0.38, pol: 1.38, sx: 0.2, sy: 0, my: 0.2, e: 0, g: 0, b: 0, s: 0, t: 0.3, c: 0 }
  };
  var KEYS = Object.keys(STATES.hero);

  /* Studio-light environment made from a few emissive panels, so glass and metal have something to reflect. */
  function makeEnv(THREE, renderer) {
    var env = new THREE.Scene();
    var room = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x84878b, side: THREE.BackSide }));
    room.scale.set(30, 16, 30); room.position.y = 7; env.add(room);
    function panel(w, h, x, y, z, rx, ry, v) {
      var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(v, v, v), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.rotation.set(rx, ry, 0); env.add(m);
    }
    panel(26, 26, 0, 14.8, 0, Math.PI / 2, 0, 2.4);
    panel(10, 4, -14.8, 6, 0, 0, Math.PI / 2, 4);
    panel(8, 3, 14.8, 4, 6, 0, -Math.PI / 2, 3);
    var g = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshBasicMaterial({ color: 0x47443e }));
    g.rotation.x = -Math.PI / 2; g.position.y = -0.9; env.add(g);
    var pm = new THREE.PMREMGenerator(renderer);
    var tex = pm.fromScene(env, 0.04).texture;
    pm.dispose();
    return tex;
  }

  /* Turns the studio's site-plan drawing into ink-on-transparent so it can sit on the page colour. */
  function inkTexture(THREE, url, cb) {
    var img = new Image();
    img.onload = function () {
      try {
        var w = 1024, h = Math.round(img.height * w / img.width);
        var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        var cx = cv.getContext('2d'); cx.drawImage(img, 0, 0, w, h);
        var d = cx.getImageData(0, 0, w, h), p = d.data;
        for (var i = 0; i < p.length; i += 4) {
          var l = (p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114) / 255;
          p[i + 3] = clamp((0.9 - l) * 2.4, 0, 1) * 255;
          p[i] = 21; p[i + 1] = 23; p[i + 2] = 26;
        }
        cx.putImageData(d, 0, 0);
        var tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
        cb(tex, w / h);
      } catch (e) { /* tainted canvas or decode error: blueprint simply shows without the drawing */ }
    };
    img.src = url;
  }

  function softDisk(THREE) {
    var cv = document.createElement('canvas'); cv.width = cv.height = 128;
    var cx = cv.getContext('2d');
    var gr = cx.createRadialGradient(64, 64, 10, 64, 64, 64);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.62, '#fff'); gr.addColorStop(1, '#000');
    cx.fillStyle = gr; cx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(cv);
  }

  /* The studio's villa, split by floor (site, stair core, ground floor, first floor, roof trim, roof) and by category
     so floors can separate and walls can fade, plus procedural trees, city blocks and the site drawing. */
  function buildModel(THREE, villa, opt) {
    opt = opt || {};
    var env = opt.env || null;
    var cats = {}, G = {};
    var root3 = new THREE.Group();
    var ORDER = ['site', 'core', 'f0', 'f1', 'f2', 'f3'];
    ORDER.forEach(function (k) { G[k] = new THREE.Group(); root3.add(G[k]); });
    var drop = { site: 0, core: 0, f0: 0, f1: 0, f2: 0, f3: 0 };

    var unit = new THREE.BoxGeometry(1, 1, 1);
    var ico = new THREE.IcosahedronGeometry(1, 0);

    function category(name, base, alwaysT) {
      if (!cats[name]) {
        cats[name] = {
          mats: [], meshes: [], base: base == null ? 1 : base, alwaysT: !!alwaysT, o: -1, cast: true,
          edge: new THREE.LineBasicMaterial({ color: PAL.ink, transparent: true, opacity: 0.2, depthWrite: false })
        };
      }
      return cats[name];
    }
    function mat(name, params, base, alwaysT) {
      var c = category(name, base, alwaysT);
      var m = new THREE.MeshStandardMaterial(params);
      m.userData.cat = name;
      c.mats.push(m);
      return m;
    }

    var SURFACE = {
      shell: { roughness: 0.93 }, slab: { roughness: 0.9 }, struct: { roughness: 0.93 }, core: { roughness: 0.9 },
      roof: { roughness: 0.9 }, wood: { roughness: 0.7 }, interior: { roughness: 0.85 }, curtain: { roughness: 0.95 },
      plant: { roughness: 0.95 }, frame: { roughness: 0.45, metalness: 0.3, envMap: env }
    };
    var glass = mat('glass', { color: PAL.glass, roughness: 0.05, metalness: 0.2, envMap: env, envMapIntensity: 1.25, transparent: true, opacity: 0.4, depthWrite: false, emissive: 0xffc27a, emissiveIntensity: 0 }, 0.4, true);

    var gltf = villa.json, texCache = {}, matCache = {};
    var ARRAY = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
    var SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
    function attribute(i) {
      var a = gltf.accessors[i], v = gltf.bufferViews[a.bufferView], T = ARRAY[a.componentType], n = SIZE[a.type];
      var stride = v.byteStride ? v.byteStride / T.BYTES_PER_ELEMENT : n;
      var data = new T(villa.body, v.byteOffset, a.count * stride);
      if (stride === n) return new THREE.BufferAttribute(data, n, !!a.normalized);
      return new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(data, stride), n, 0, !!a.normalized);
    }
    function texture(i) {
      if (!texCache[i]) {
        var t = texCache[i] = new THREE.Texture(villa.images[gltf.textures[i].source]);
        t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.flipY = false; t.anisotropy = 4; t.needsUpdate = true;
      }
      return texCache[i];
    }
    function surface(i) {
      var d = gltf.materials[i];
      if (d.name === 'glass') return glass;
      if (!matCache[i]) {
        var map = d.pbrMetallicRoughness.baseColorTexture, p = Object.assign({}, SURFACE[d.name]);
        if (map) p.map = texture(map.index); else p.vertexColors = true;
        if (d.doubleSided) p.side = THREE.DoubleSide;
        matCache[i] = mat(d.name, p);
      }
      return matCache[i];
    }
    gltf.nodes.forEach(function (node) {
      gltf.meshes[node.mesh].primitives.forEach(function (p) {
        var geo = new THREE.BufferGeometry(), o;
        geo.setAttribute('position', attribute(p.attributes.POSITION));
        geo.setIndex(attribute(p.indices));
        if (p.mode === 1) {
          o = new THREE.LineSegments(geo, category(gltf.materials[p.material].name).edge);
        } else {
          geo.setAttribute('normal', attribute(p.attributes.NORMAL));
          if (p.attributes.TEXCOORD_0 != null) geo.setAttribute('uv', attribute(p.attributes.TEXCOORD_0));
          if (p.attributes.COLOR_0 != null) geo.setAttribute('color', attribute(p.attributes.COLOR_0));
          o = new THREE.Mesh(geo, surface(p.material));
          o.castShadow = o.receiveShadow = true;
          cats[o.material.userData.cat].meshes.push(o);
        }
        o.scale.fromArray(node.scale);
        G[node.name].add(o);
      });
    });

    var rng = seeded(opt.seed || 7);
    var tmp = new THREE.Object3D(), tcol = new THREE.Color();

    /* shadow catcher: the page colour shows through, only shadows are drawn */
    var ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), new THREE.ShadowMaterial({ opacity: 0.13 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    root3.add(ground);

    var lawnMat = mat('lawn', { color: PAL.lawn, roughness: 1, transparent: true, depthWrite: false, alphaMap: softDisk(THREE) }, 0.9, true);
    var lawn = new THREE.Mesh(new THREE.CircleGeometry(40, 72), lawnMat);
    lawn.rotation.x = -Math.PI / 2; lawn.position.y = 0.01; lawn.receiveShadow = true;
    G.site.add(lawn);

    var trees = [], trunks = null, crowns = null;
    if (opt.trees !== false) {
      var tries = 0;
      while (trees.length < 46 && tries++ < 3000) {
        var a = rng() * Math.PI * 2, rad = 15 + Math.sqrt(rng()) * 22;
        var tx = Math.cos(a) * rad, tz = Math.sin(a) * rad, ok = true;
        if ((tz > 7 && Math.abs(tx) < 15) || (Math.abs(tx) < 14 && Math.abs(tz) < 13.5)) continue;
        for (var j = 0; j < trees.length; j++) {
          var dx = trees[j].x - tx, dz = trees[j].z - tz;
          if (dx * dx + dz * dz < 9) { ok = false; break; }
        }
        if (ok) trees.push({ x: tx, z: tz, h: 1.4 + rng() * 1.4, r: 1.3 + rng() * 1.5, d: rng() * 0.55, ry: rng() * 6.28 });
      }
      var trunkGeo = new THREE.CylinderGeometry(0.09, 0.14, 1, 6); trunkGeo.translate(0, 0.5, 0);
      trunks = new THREE.InstancedMesh(trunkGeo, mat('trees', { color: PAL.trunk, roughness: 0.9, flatShading: true }), trees.length);
      crowns = new THREE.InstancedMesh(ico, mat('trees', { color: 0xffffff, roughness: 0.85, flatShading: true }), trees.length);
      trees.forEach(function (t, i) {
        crowns.setColorAt(i, tcol.setHSL(0.2 + rng() * 0.09, 0.16 + rng() * 0.12, 0.4 + rng() * 0.12, THREE.SRGBColorSpace));
      });
      [trunks, crowns].forEach(function (m) { m.castShadow = true; m.receiveShadow = true; G.site.add(m); cats.trees.meshes.push(m); });
    }

    var blocks = [], city = null;
    if (opt.city !== false) {
      for (var gx = -10; gx <= 10; gx++) {
        for (var gz = -10; gz <= 10; gz++) {
          var bx = gx * 9.5, bz = gz * 9.5, dist = Math.sqrt(bx * bx + bz * bz);
          if (dist < 28 || dist > 92 || rng() < 0.22) continue;
          blocks.push({
            x: bx + (rng() - 0.5) * 1.5, z: bz + (rng() - 0.5) * 1.5, w: 4.5 + rng() * 3.5, d: 4.5 + rng() * 3.5,
            h: (3 + rng() * 9) * (rng() < 0.12 ? 2.6 : 1) * (1.25 - dist / 140), dl: (dist - 28) / 64 * 0.5
          });
        }
      }
      city = new THREE.InstancedMesh(unit, mat('city', { color: 0xffffff, roughness: 0.95 }), blocks.length);
      blocks.forEach(function (b, i) { city.setColorAt(i, tcol.setHex(PAL.city).offsetHSL(0, 0, (rng() - 0.5) * 0.05)); });
      city.receiveShadow = true; city.visible = false;
      G.site.add(city); cats.city.meshes.push(city);
    }

    /* blueprint layers: the studio's own site drawing and a drafting grid */
    var grid = new THREE.GridHelper(160, 80, PAL.ink, PAL.ink);
    grid.material.transparent = true; grid.material.opacity = 0; grid.material.depthWrite = false;
    grid.position.y = 0.02; grid.visible = false;
    root3.add(grid);
    var drawing = null;
    if (opt.drawing) {
      inkTexture(THREE, opt.drawing, function (tex, aspect) {
        drawing = new THREE.Mesh(new THREE.PlaneGeometry(46, 46 / aspect),
          new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false }));
        drawing.rotation.x = -Math.PI / 2; drawing.position.y = 0.03; drawing.visible = false;
        root3.add(drawing);
      });
    }

    function setCat(name, o) {
      var c = cats[name];
      if (!c) return;
      var op = clamp(o * c.base, 0, 1);
      if (Math.abs(c.o - op) < 0.002) return;
      c.o = op;
      var tr = c.alwaysT || op < 0.995;
      for (var i = 0; i < c.mats.length; i++) {
        var m = c.mats[i];
        if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; }
        m.opacity = op;
        m.depthWrite = !c.alwaysT && op > 0.6;
        m.visible = op > 0.01;
      }
      var cast = op > 0.55 && !c.alwaysT;
      if (name === 'glass' || name === 'lawn' || name === 'city') cast = false;
      if (c.cast !== cast) {
        c.cast = cast;
        for (i = 0; i < c.meshes.length; i++) c.meshes[i].castShadow = cast;
      }
    }

    var lastT = -1, lastC = -1;
    function growTrees(t) {
      if (!trunks || Math.abs(t - lastT) < 0.002) return;
      lastT = t;
      for (var i = 0; i < trees.length; i++) {
        var tr = trees[i], g = Math.max(easeOut(clamp((t - tr.d) / 0.45, 0, 1)), 0.0001);
        tmp.rotation.set(0, tr.ry, 0);
        tmp.position.set(tr.x, 0, tr.z); tmp.scale.set(g, tr.h * g, g); tmp.updateMatrix(); trunks.setMatrixAt(i, tmp.matrix);
        tmp.position.set(tr.x, (tr.h + tr.r * 0.55) * g, tr.z); tmp.scale.set(tr.r * g, tr.r * 1.15 * g, tr.r * g); tmp.updateMatrix(); crowns.setMatrixAt(i, tmp.matrix);
      }
      trunks.instanceMatrix.needsUpdate = true; crowns.instanceMatrix.needsUpdate = true;
      trunks.visible = crowns.visible = t > 0.002;
    }
    function raiseCity(c) {
      if (!city || Math.abs(c - lastC) < 0.002) return;
      lastC = c;
      city.visible = c > 0.002;
      tmp.rotation.set(0, 0, 0);
      for (var i = 0; i < blocks.length; i++) {
        var b = blocks[i], h = Math.max(b.h * smooth(b.dl, b.dl + 0.5, c), 0.001);
        tmp.position.set(b.x, h / 2, b.z); tmp.scale.set(b.w, h, b.d); tmp.updateMatrix(); city.setMatrixAt(i, tmp.matrix);
      }
      city.instanceMatrix.needsUpdate = true;
    }

    function update(st) {
      var g = st.g, b = st.b, s = st.s, e = st.e, n = st.n || 0, nb = 1 - b;
      setCat('shell', (1 - 0.9 * g) * nb * (1 - s));
      setCat('glass', (1 - 0.75 * g) * nb * (1 - s) * (1 + 0.8 * n));
      setCat('frame', (1 - 0.75 * g) * nb * (1 - s));
      setCat('slab', nb);
      setCat('struct', nb);
      setCat('interior', nb * (1 - s));
      setCat('curtain', (1 - 0.9 * g) * nb * (1 - s));
      setCat('roof', (1 - 0.9 * g) * nb * (1 - 0.8 * s));
      setCat('wood', (1 - 0.75 * g) * nb * (1 - 0.7 * s));
      setCat('core', (1 - 0.8 * Math.max(g, 0.6 * e)) * nb * (1 - 0.6 * s));
      setCat('plant', nb * (1 - 0.5 * s));
      setCat('trees', nb);
      setCat('lawn', st.t * nb);
      setCat('city', 1 - 0.8 * b);
      var eb = lerp(0.16, 0.6, b) + 0.14 * s + 0.16 * g;
      for (var key in cats) {
        var c = cats[key];
        if (key === 'trees' || key === 'lawn' || key === 'city' || key === 'plant') { c.edge.visible = false; continue; }
        c.edge.opacity = clamp(eb * clamp(Math.max(c.o, 0) * 3 + b + 0.25 * Math.max(g, s), 0, 1), 0, 1);
        c.edge.visible = c.edge.opacity > 0.01;
      }
      G.site.position.y = drop.site;
      G.core.position.y = drop.core;
      G.f0.position.y = drop.f0;
      G.f1.position.y = 3.4 * e + drop.f1;
      G.f2.position.y = 6.8 * e + drop.f2;
      G.f3.position.y = 10.2 * e + drop.f3;
      glass.emissiveIntensity = n * 1.1;
      growTrees(st.t);
      raiseCity(st.c);
      grid.material.opacity = 0.3 * b; grid.visible = b > 0.01;
      if (drawing) { drawing.material.opacity = 0.85 * b; drawing.visible = b > 0.01; }
      ground.material.opacity = 0.13 * (1 - 0.6 * b);
    }

    return { root: root3, G: G, cats: cats, order: ORDER, drop: drop, update: update };
  }

  var SKY = [[5.5, '#0f131b'], [6.0, '#33354b'], [6.5, '#e3b796'], [7.5, '#ebe3d6'], [12, '#edefed'], [16, '#f1ece3'],
    [18.2, '#efcda4'], [18.9, '#b57a6a'], [19.4, '#2b2e44'], [20, '#121722'], [21.5, '#0d1118']];

  function makeLighting(THREE, scene, shadowSize) {
    var hemi = new THREE.HemisphereLight(0xf6f3ec, 0xa59d90, 1.1);
    var sun = new THREE.DirectionalLight(0xffffff, 2.3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    var sc = sun.shadow.camera;
    sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 1; sc.far = 200;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    scene.add(hemi, sun, sun.target);
    var C = {
      sunWarm: new THREE.Color('#ffbf8a'), sunDay: new THREE.Color('#fff3e4'), moon: new THREE.Color('#9fb4d6'),
      hSkyDay: new THREE.Color('#f6f3ec'), hSkyNight: new THREE.Color('#2a3550'),
      hGndDay: new THREE.Color('#a59d90'), hGndNight: new THREE.Color('#1a1c22')
    };
    var sunDir = new THREE.Vector3(), moonDir = new THREE.Vector3(-0.45, 0.8, 0.35).normalize(), dir = new THREE.Vector3();
    var info = { alt: 0, az: 0, n: 0 };
    function set(h) {
      var phi = (h - 6.1) / 12.7 * Math.PI;
      var sinEl = Math.sin(phi) * 0.93;
      var el = Math.asin(clamp(sinEl, -1, 1));
      var ce = Math.cos(Math.max(el, 0.06));
      sunDir.set(Math.cos(phi) * ce, Math.max(Math.sin(el), 0.06), 0.6 * Math.sin(phi) * ce + 0.25).normalize();
      var d = smooth(-0.1, 0.16, sinEl);
      dir.copy(moonDir).lerp(sunDir, d).normalize();
      sun.position.copy(dir).multiplyScalar(90);
      sun.intensity = lerp(0.35, 2.3 * (0.45 + 0.55 * smooth(0, 0.55, sinEl)), d);
      sun.color.copy(C.sunWarm).lerp(C.sunDay, smooth(0.05, 0.5, sinEl)).lerp(C.moon, 1 - d);
      hemi.intensity = lerp(0.3, 1.1, d);
      hemi.color.copy(C.hSkyNight).lerp(C.hSkyDay, d);
      hemi.groundColor.copy(C.hGndNight).lerp(C.hGndDay, d);
      info.alt = el * 180 / Math.PI;
      info.az = 90 + clamp(phi, 0, Math.PI) / Math.PI * 180;
      info.n = 1 - d;
      return info;
    }
    return { set: set, sun: sun, hemi: hemi };
  }

  function skyAt(THREE, h, out) {
    var i = 0;
    while (i < SKY.length - 2 && h > SKY[i + 1][0]) i++;
    var a = SKY[i], b = SKY[i + 1];
    var t = clamp((h - a[0]) / (b[0] - a[0]), 0, 1);
    return out.set(a[1]).lerp(new THREE.Color(b[1]), t);
  }

  function fmtHour(h) {
    var hh = Math.floor(h), mm = Math.round((h - hh) * 60);
    if (mm === 60) { hh++; mm = 0; }
    return (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
  }

  function fail(err) {
    html.classList.add('s4c-no3d');
    if (err && window.console) console.warn('[S4C3D] 3D disabled:', err);
    document.dispatchEvent(new CustomEvent('s4c:3d-failed'));
  }

  function initHome(stageEl) {
    if (!webglOK()) { fail(); return; }
    Promise.all([loadThree(), loadVilla()]).then(function (r) {
      try { startHome(r[0], r[1], stageEl); } catch (e) { fail(e); }
    }, fail);
  }

  function startHome(THREE, villa, stageEl) {
    var anchors = [].slice.call(document.querySelectorAll('[data-scene]')).filter(function (el) { return STATES[el.getAttribute('data-scene')]; });
    if (!anchors.length) return;
    var heroEl = anchors[0];
    var W = stageEl.clientWidth || window.innerWidth, H = stageEl.clientHeight || window.innerHeight;
    var small = W < 768;

    var renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75));
    renderer.setSize(W, H, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    stageEl.appendChild(renderer.domElement);

    var scene = new THREE.Scene();
    var pageBg = new THREE.Color().setStyle(getComputedStyle(document.body).backgroundColor || '#f3f1ec');
    var sky = new THREE.Color();
    scene.background = pageBg.clone();
    scene.fog = new THREE.Fog(scene.background, 50, 170);
    var camera = new THREE.PerspectiveCamera(32, W / H, 0.5, 900);
    var light = makeLighting(THREE, scene, small ? 1024 : 2048);
    var model = buildModel(THREE, villa, { env: makeEnv(THREE, renderer), drawing: stageEl.getAttribute('data-drawing') });
    scene.add(model.root);

    var cur = {}, tgt = {};
    KEYS.forEach(function (k) { cur[k] = STATES.hero[k]; });
    var heroW = 1, hoverScene = null, lastHover = null, hoverW = 0;
    var userAz = 0, userPol = 0, vAz = 0, vPol = 0, drag = null, lastInput = 0;
    var px = 0, py = 0, pxT = 0, pyT = 0;
    var sunInput = document.getElementById('s4cSun');
    var sunOut = document.getElementById('s4cSunTime');
    var sunAlt = document.getElementById('s4cSunAlt');
    var hourT = sunInput ? parseFloat(sunInput.value) || 16 : 16, hourCur = hourT;
    var introStart = null, readyAt = 0, readySent = false;

    function scrollPair() {
      var mid = window.innerHeight * 0.5, n = anchors.length, ds = [], i, r;
      for (i = 0; i < n; i++) { r = anchors[i].getBoundingClientRect(); ds.push(r.top + r.height * 0.5 - mid); }
      if (ds[0] >= 0) return { a: 0, b: 0, f: 0 };
      for (i = 0; i < n - 1; i++) {
        if (ds[i] < 0 && ds[i + 1] >= 0) return { a: i, b: i + 1, f: smooth(0.18, 0.82, -ds[i] / (ds[i + 1] - ds[i])) };
      }
      return { a: n - 1, b: n - 1, f: 0 };
    }

    /* sun study */
    function paintSlider() {
      if (!sunInput) return;
      var mn = parseFloat(sunInput.min) || 5.5, mx = parseFloat(sunInput.max) || 21.5;
      sunInput.style.setProperty('--v', ((hourT - mn) / (mx - mn) * 100).toFixed(2) + '%');
      if (sunOut) sunOut.textContent = fmtHour(hourT);
    }
    if (sunInput) {
      sunInput.addEventListener('input', function () { hourT = parseFloat(sunInput.value); lastInput = performance.now(); paintSlider(); });
      paintSlider();
    }
    var nowBtn = document.getElementById('s4cSunNow');
    if (nowBtn) {
      nowBtn.addEventListener('click', function () {
        var d = new Date();
        hourT = clamp(d.getHours() + d.getMinutes() / 60, 5.5, 21.5);
        if (sunInput) sunInput.value = hourT;
        paintSlider();
      });
    }

    /* drag to orbit on the hero */
    heroEl.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || e.target.closest('a,button,input,label,output,.s4c-sun')) return;
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
      vAz = vPol = 0;
      html.classList.add('s4c-dragging', 's4c-dragged');
    });
    window.addEventListener('pointermove', function (e) {
      if (finePointer) { pxT = e.clientX / window.innerWidth - 0.5; pyT = e.clientY / window.innerHeight - 0.5; }
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
      vAz = -dx * 0.0065; vPol = -dy * 0.004;
      userAz += vAz; userPol = clamp(userPol + vPol, -0.7, 0.32);
      lastInput = performance.now();
    }, { passive: true });
    function endDrag() { drag = null; html.classList.remove('s4c-dragging'); }
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    /* hovering a service card previews its scene */
    if (finePointer) {
      [].forEach.call(document.querySelectorAll('.service-card[data-scene]'), function (card) {
        card.addEventListener('pointerenter', function () { hoverScene = lastHover = card.getAttribute('data-scene'); });
        card.addEventListener('pointerleave', function () { hoverScene = null; });
      });
    }

    function resize() {
      var w = stageEl.clientWidth || window.innerWidth, h = stageEl.clientHeight || window.innerHeight;
      if (w === W && h === H) return;
      W = w; H = h; small = W < 768;
      renderer.setSize(W, H, false);
      camera.aspect = W / H;
      kick();
    }
    window.addEventListener('resize', resize);

    function tick(dt, now) {
      var k = 1 - Math.exp(-dt * (reduceMotion ? 30 : 3.6));
      var sp = scrollPair();
      var A = STATES[anchors[sp.a].getAttribute('data-scene')], B = STATES[anchors[sp.b].getAttribute('data-scene')];
      var hw = sp.a === 0 ? (sp.b === 0 ? 1 : 1 - sp.f) : 0;
      hoverW += ((hoverScene ? 1 : 0) - hoverW) * (1 - Math.exp(-dt * 5));
      var Hs = lastHover ? STATES[lastHover] : null;
      for (var i = 0; i < KEYS.length; i++) {
        var key = KEYS[i], v = lerp(A[key], B[key], sp.f);
        if (Hs && hoverW > 0.001) v = lerp(v, Hs[key], hoverW);
        tgt[key] = v;
        cur[key] += (v - cur[key]) * k;
      }
      heroW += (hw - heroW) * k;

      if (!drag) {
        var fr = Math.pow(0.92, dt * 60);
        userAz += vAz; userPol = clamp(userPol + vPol, -0.7, 0.32);
        vAz *= fr; vPol *= fr;
        if (!reduceMotion && heroW > 0.5 && now - lastInput > 2500) userAz += dt * 0.03;
      }
      if (userAz > Math.PI) userAz -= Math.PI * 2;
      if (userAz < -Math.PI) userAz += Math.PI * 2;
      px += (pxT - px) * k; py += (pyT - py) * k;

      if (introStart === null && (html.classList.contains('s4c-loaded') || (readyAt && now - readyAt > 6000))) introStart = now;
      var it = reduceMotion ? 99 : introStart === null ? 0 : (now - introStart) / 1000;
      for (i = 0; i < model.order.length; i++) {
        var gk = model.order[i], p = clamp((it - i * 0.26) / 1.05, 0, 1);
        model.drop[gk] = (1 - easeOut(p)) * 11;
        model.G[gk].visible = p > 0;
      }
      var ip = easeOut(clamp((it - 0.2) / 2.8, 0, 1));

      hourCur += (hourT - hourCur) * (1 - Math.exp(-dt * 6));
      var hourEff = lerp(16, hourCur, heroW);
      var info = light.set(hourEff);
      if (sunAlt) {
        var txt = info.alt > 0 ? 'Alt ' + Math.round(info.alt) + '\u00b0 \u00b7 Az ' + Math.round(info.az) + '\u00b0' : 'Night \u00b7 lights on';
        if (sunAlt.textContent !== txt) sunAlt.textContent = txt;
      }
      html.classList.toggle('s4c-night', heroW > 0.5 && info.n > 0.55);
      skyAt(THREE, hourEff, sky);
      scene.background.copy(pageBg).lerp(sky, heroW);

      cur.n = info.n;
      model.update(cur);

      var aspect = W / H;
      var fit = aspect < 1.5 ? Math.min(2.6, Math.pow(1.5 / aspect, 0.8)) : 1;
      var r = cur.r * fit * lerp(1.35, 1, ip);
      var az = cur.az + userAz * heroW + lerp(-0.55, 0, ip) + px * 0.08;
      var pol = clamp(cur.pol + userPol * heroW + py * 0.05, 0.1, 1.48);
      camera.position.set(cur.tx + r * Math.sin(pol) * Math.sin(az), cur.ty + r * Math.cos(pol), cur.tz + r * Math.sin(pol) * Math.cos(az));
      camera.lookAt(cur.tx, cur.ty, cur.tz);
      camera.aspect = aspect;
      camera.setViewOffset(W, H, small ? 0 : -cur.sx * W, (small ? cur.my : cur.sy) * H, W, H);
      scene.fog.near = r * 0.92; scene.fog.far = r + 120;
    }

    /* render only while a 3D section is on screen (browsers already pause rAF in background tabs) */
    var visible = new Set(), running = false, last = 0;
    function active() { return visible.size > 0; }
    function frame(now) {
      if (!active()) { running = false; return; }
      var dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      tick(dt, now);
      renderer.render(scene, camera);
      if (!readySent) {
        readySent = true; readyAt = now;
        html.classList.add('s4c-3d');
        document.dispatchEvent(new CustomEvent('s4c:3d-ready'));
      }
      requestAnimationFrame(frame);
    }
    function kick() {
      if (running || !active()) return;
      running = true; last = performance.now();
      requestAnimationFrame(frame);
    }
    var windows = document.querySelectorAll('[data-3d-window]');
    if ('IntersectionObserver' in window && windows.length) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) visible.add(en.target); else visible.delete(en.target); });
        stageEl.style.visibility = visible.size ? 'visible' : 'hidden';
        kick();
      }, { rootMargin: '10% 0px' });
      [].forEach.call(windows, function (w) { io.observe(w); });
    } else {
      visible.add(stageEl);
    }
    document.addEventListener('visibilitychange', kick);

    tick(0.016, performance.now());
    renderer.compile(scene, camera);
    kick();

    window.S4C3D.home = {
      setHour: function (h) { hourT = clamp(h, 5.5, 21.5); if (sunInput) sunInput.value = hourT; paintSlider(); },
      state: function () { return { cur: cur, heroW: heroW, hour: hourCur, user: [userAz, userPol] }; },
      renderer: renderer
    };
  }

  var MINI_MODES = [
    { name: 'Massing', st: {} },
    { name: 'Exploded', st: { e: 1 } },
    { name: 'Interior', st: { e: 0.7, g: 1 } },
    { name: 'Structure', st: { e: 0.45, s: 1 } },
    { name: 'Blueprint', st: { b: 1 } }
  ];

  function initMini(el) {
    if (el.getAttribute('data-s4c-ready')) return;
    el.setAttribute('data-s4c-ready', '1');
    if (!webglOK()) { el.classList.add('s4c-mini--off'); return; }
    Promise.all([loadThree(), loadVilla()]).then(function (r) {
      try { startMini(r[0], r[1], el); } catch (e) { el.classList.add('s4c-mini--off'); if (window.console) console.warn('[S4C3D]', e); }
    }, function () { el.classList.add('s4c-mini--off'); });
  }

  function startMini(THREE, villa, el) {
    var W = el.clientWidth || 400, H = el.clientHeight || 300;
    var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(W, H, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);
    el.appendChild(renderer.domElement);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(30, W / H, 0.5, 400);
    var light = makeLighting(THREE, scene, 1024);
    light.set(15.4);
    var model = buildModel(THREE, villa, { env: makeEnv(THREE, renderer), trees: false, city: false, drawing: el.getAttribute('data-drawing') });
    scene.add(model.root);

    var names = MINI_MODES.map(function (m) { return m.name.toLowerCase(); });
    var mi = Math.max(0, names.indexOf((el.getAttribute('data-s4c-mini') || '').toLowerCase()));
    var cap = document.createElement('button');
    cap.type = 'button';
    cap.className = 's4c-mini-cap';
    el.appendChild(cap);
    function label() {
      cap.innerHTML = '<span class="s4c-mini-mode">' + MINI_MODES[mi].name + '</span><span class="s4c-mini-hint">' +
        (mi + 1) + ' / ' + MINI_MODES.length + ' \u00b7 click to change view</span>';
    }
    label();
    el.addEventListener('click', function () { mi = (mi + 1) % MINI_MODES.length; label(); });

    var cur = { e: 0, g: 0, b: 0, s: 0, t: 0, c: 0, n: 0 }, hover = 0, hoverT = 0, rot = 0.6, pxT = 0, pyT = 0, px = 0, py = 0;
    el.addEventListener('pointerenter', function () { hoverT = 1; });
    el.addEventListener('pointerleave', function () { hoverT = 0; pxT = pyT = 0; });
    el.addEventListener('pointermove', function (e) {
      var r = el.getBoundingClientRect();
      pxT = (e.clientX - r.left) / r.width - 0.5; pyT = (e.clientY - r.top) / r.height - 0.5;
    });

    var visible = false, running = false, last = 0, started = null;
    function tick(dt, now) {
      var k = 1 - Math.exp(-dt * (reduceMotion ? 30 : 4));
      hover += (hoverT - hover) * k;
      var st = MINI_MODES[mi].st;
      ['e', 'g', 'b', 's'].forEach(function (key) {
        var v = st[key] || 0;
        if (key === 'e') v = Math.min(1, v + 0.5 * hover);
        cur[key] += (v - cur[key]) * k;
      });
      if (started === null) started = now;
      var it = reduceMotion ? 99 : (now - started) / 1000;
      for (var i = 0; i < model.order.length; i++) {
        var gk = model.order[i], p = clamp((it - i * 0.2) / 0.9, 0, 1);
        model.drop[gk] = (1 - easeOut(p)) * 9;
        model.G[gk].visible = p > 0;
      }
      model.update(cur);
      if (!reduceMotion) rot += dt * 0.12 * (1 - hover * 0.7);
      px += (pxT - px) * k; py += (pyT - py) * k;
      var aspect = W / H, r = 68 * (aspect < 1.3 ? Math.min(2, Math.pow(1.3 / aspect, 0.8)) : 1);
      var az = rot + px * 0.9, pol = clamp(1.05 + py * 0.35 - cur.b * 0.6, 0.3, 1.4);
      var ty = 4.5 + cur.e * 4;
      camera.position.set(r * Math.sin(pol) * Math.sin(az), ty + r * Math.cos(pol), r * Math.sin(pol) * Math.cos(az));
      camera.lookAt(0, ty, 0);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
    function frame(now) {
      if (!visible) { running = false; return; }
      var dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      tick(dt, now);
      renderer.render(scene, camera);
      requestAnimationFrame(frame);
    }
    function kick() { if (running || !visible) return; running = true; last = performance.now(); requestAnimationFrame(frame); }
    new IntersectionObserver(function (en) { visible = en[0].isIntersecting; kick(); }).observe(el);
    document.addEventListener('visibilitychange', kick);
    window.addEventListener('resize', function () {
      W = el.clientWidth || W; H = el.clientHeight || H;
      renderer.setSize(W, H, false);
      kick();
    });
    el.classList.add('s4c-mini--on');
  }

  window.S4C3D = { loadThree: loadThree, loadVilla: loadVilla, buildModel: buildModel, states: STATES, webglOK: webglOK };

  function boot() {
    var stage = document.querySelector('.s4c-stage');
    if (stage) initHome(stage);
    var minis = document.querySelectorAll('[data-s4c-mini]');
    if (!minis.length) return;
    if (!('IntersectionObserver' in window)) { [].forEach.call(minis, initMini); return; }
    var lazy = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { lazy.unobserve(en.target); initMini(en.target); } });
    }, { rootMargin: '300px 0px' });
    [].forEach.call(minis, function (m) { lazy.observe(m); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
