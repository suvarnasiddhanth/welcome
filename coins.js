/* Coin customisation: material, face symbols, custom text, and image coins from /coins.
   Arcade.coins.attach(stage, customize) adds two sections to the Customize panel and
   returns { sparks } so the spark effects can match the coin's metal. */
Arcade.coins = (() => {
  const KEY = { streak: 'arcade.coin.streak', moon: 'arcade.coin.moon', trail: 'arcade.coin.trail', material: 'arcade.coin.material', faces: 'arcade.coin.faces', custom: 'arcade.coin.custom',
    size: 'arcade.coin.size', thick: 'arcade.coin.thickness', edge: 'arcade.coin.edge' };
  const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked: choice won't persist */ } };
  const pretty = (f) => f.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  // ---- materials: colours for the face, rim, edge and engraved symbol, plus matching spark colours ----
  const M = (id, label, face, rim, edge, eb, glyph, shadow, ring, inner, glow, sparks) => ({
    id, label, sparks,
    swatch: `radial-gradient(circle at 32% 28%, ${face[0]}, ${face[1]} 45%, ${face[2]} 85%)`,
    vars: { '--cn-1': face[0], '--cn-2': face[1], '--cn-3': face[2], '--cn-rim': rim, '--cn-e1': edge[0], '--cn-e2': edge[1],
      '--cn-eb': eb, '--cn-glyph': glyph, '--cn-glyph-shadow': shadow, '--cn-ring': ring, '--cn-inner': inner, '--cn-glow': glow },
  });
  const NO_GLOW = '0 0 0 transparent';
  const MATERIALS = [
    M('gold', 'Gold', ['#fff0a8', '#ffcf3f', '#d9a400'], '#e3ac00', ['#e8b92a', '#a87800'], '#8f6500', '#a26f00',
      '0 2px 0 #ffeaa0,0 -1px 0 rgba(90,60,0,.5)', 'rgba(130,90,0,.45)', 'rgba(120,80,0,.45)', NO_GLOW, ['#ffcf3f', '#ffe58a']),
    M('silver', 'Silver', ['#ffffff', '#d5dae3', '#8d96a8'], '#aeb6c6', ['#dfe4ee', '#7f889b'], '#6b7488', '#5b6478',
      '0 2px 0 #ffffff,0 -1px 0 rgba(40,50,70,.5)', 'rgba(70,80,100,.5)', 'rgba(40,50,70,.45)', NO_GLOW, ['#e6ebf5', '#ffffff']),
    M('bronze', 'Bronze', ['#f3c59a', '#cd7f32', '#8a4f17'], '#a8611d', ['#c98a4b', '#7a4510'], '#5e3409', '#6a3c0e',
      '0 2px 0 #f6d3ad,0 -1px 0 rgba(60,30,5,.5)', 'rgba(90,50,10,.5)', 'rgba(70,35,5,.5)', NO_GLOW, ['#cd7f32', '#f0a860']),
    M('rose-gold', 'Rose Gold', ['#ffe0dc', '#f0a8a0', '#c46f6a'], '#d98b85', ['#efb2aa', '#a85a55'], '#8a4743', '#8f4a46',
      '0 2px 0 #fff0ee,0 -1px 0 rgba(100,40,36,.5)', 'rgba(120,60,55,.5)', 'rgba(110,45,40,.45)', NO_GLOW, ['#f0a8a0', '#ffd5d0']),
    M('obsidian', 'Obsidian', ['#4a5170', '#1e2236', '#0a0c16'], '#2c3350', ['#2f3552', '#0c0f1d'], '#05060d', '#7fd8ff',
      '0 0 10px rgba(90,209,255,.8),0 0 2px #7fd8ff', 'rgba(127,216,255,.45)', 'rgba(0,0,0,.7)', '0 0 14px rgba(90,209,255,.25)', ['#5ad1ff', '#b388ff']),
    M('neon', 'Neon', ['#ffd0f5', '#ff4fd8', '#a1089b'], '#ff7be8', ['#ff6fe0', '#8a0885'], '#6b0667', '#ffffff',
      '0 0 10px #fff,0 0 4px #ffd0f5', 'rgba(255,255,255,.5)', 'rgba(80,0,70,.5)', '0 0 18px 2px rgba(255,79,216,.55)', ['#ff4fd8', '#ffd0f5']),
  ];

  // ---- the Lunar coin: moon phases on heads, the far side on tails. Earned by reaching 10,000 km. ----
  const MOON = { FULL: 4, MULT: 3, BONUS_CAP: 10,
    PHASES: ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'] };
  const LUNAR_KEY = 'coin:lunar';
  const LUNAR_HINT = 'Reach 10,000 km: turn on Ricochet and keep knocking the coin higher, until it leaves the atmosphere.';
  const LUNAR_RULE = `Full moon bonus: the moon changes phase with every toss, and every 8th toss is a full moon. A winning bet then pays triple instead of double (the extra is capped at +${MOON.BONUS_CAP} Gold).`;
  const LUNAR_RGB = [138, 142, 158];                                    // silver-grey edge
  const FULL_GLOW = '0 0 24px 5px rgba(205,222,255,.6)';

  const rng = (seed) => () => {                                         // small seeded random numbers: the same craters every time
    seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const svgUrl = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  const PHASE_K = [0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25];            // how much of the disc is lit, per phase

  // The lit part of the moon: the bright limb plus the curved line between day and night (the terminator).
  function litPath(i, c, R) {
    if (i === 0) return '';
    const k = PHASE_K[i], rx = R * Math.abs(1 - 2 * k);
    return `M${c} ${c - R}A${R} ${R} 0 0 1 ${c} ${c + R}A${rx} ${R} 0 0 ${k > 0.5 ? 1 : 0} ${c} ${c - R}Z`;
  }
  function moonTexture(near, R) {                                       // craters, plus dark "seas" on the near side
    const r = rng(near ? 7 : 21), seas = near
      ? [[-22, -28, 30, 22, -20], [16, -34, 22, 16, 10], [-34, 4, 24, 18, 0], [10, 6, 34, 24, 15], [34, -8, 16, 12, 0], [-6, 34, 26, 15, -10]]
      : [[28, -14, 13, 10, 0], [-26, 26, 9, 7, 0]];
    let m = seas.map(([x, y, rx, ry, rot]) => `<ellipse cx="${128 + x}" cy="${128 + y}" rx="${rx}" ry="${ry}" transform="rotate(${rot} ${128 + x} ${128 + y})" fill="${near ? '#76736e' : '#2c2d38'}" opacity="${near ? 0.55 : 0.6}" filter="url(#soft)"/>`).join('');
    for (let n = near ? 16 : 36; n > 0; n--) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * (R - 8), cr = 2 + r() * (near ? 7 : 6);
      const x = (128 + Math.cos(a) * d).toFixed(1), y = (128 + Math.sin(a) * d).toFixed(1);
      m += `<circle cx="${x}" cy="${y}" r="${cr.toFixed(1)}" fill="#000" opacity=".16"/><circle cx="${(x - 0.8).toFixed(1)}" cy="${(y - 0.8).toFixed(1)}" r="${cr.toFixed(1)}" fill="none" stroke="#fff" stroke-opacity="${near ? 0.35 : 0.22}"/>`;
    }
    return m;
  }
  // phase 0..7 for heads, or null for the far side on tails. bare: just the moon (for small icons).
  function moonSvg(phase, bare) {
    const R = 84, near = phase !== null, p = near ? phase : 4, r = rng(99);
    let stars = '';
    if (!bare) for (let n = 0; n < 34; n++) { const a = r() * 6.283, d = 94 + r() * 14; stars += `<circle cx="${(128 + Math.cos(a) * d).toFixed(1)}" cy="${(128 + Math.sin(a) * d).toFixed(1)}" r="${(0.4 + r() * 1.1).toFixed(2)}" fill="#fff" opacity="${(0.4 + r() * 0.6).toFixed(2)}"/>`; }
    const mirror = p > 4 ? ' transform="translate(256 0) scale(-1 1)"' : '';       // waning phases are lit on the left
    const tex = moonTexture(near, R);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><defs>
      <radialGradient id="sp" cx=".5" cy=".5" r=".75"><stop offset="0" stop-color="#1b2140"/><stop offset="1" stop-color="#05060d"/></radialGradient>
      <radialGradient id="lg" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="${near ? '#f4f2ec' : '#a9aab6'}"/><stop offset="1" stop-color="${near ? '#b9b5aa' : '#464857'}"/></radialGradient>
      <radialGradient id="sh" cx=".5" cy=".5" r=".5"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${near ? '.5' : '.78'}"/></radialGradient>
      <filter id="soft"><feGaussianBlur stdDeviation="3"/></filter>
      <clipPath id="disc"><circle cx="128" cy="128" r="${R}"/></clipPath>
      <clipPath id="litc"><path d="${litPath(p, 128, R)}"${mirror}/></clipPath></defs>
      ${bare ? '' : `<rect width="256" height="256" fill="url(#sp)"/>${stars}<circle cx="128" cy="128" r="118" fill="none" stroke="#c9d3ea" stroke-opacity=".55" stroke-width="3"/><circle cx="128" cy="128" r="111" fill="none" stroke="#c9d3ea" stroke-opacity=".2"/>`}
      <g clip-path="url(#disc)"><circle cx="128" cy="128" r="${R}" fill="#14172a"/><g opacity=".12">${tex}</g>
        <g clip-path="url(#litc)"><circle cx="128" cy="128" r="${R}" fill="url(#lg)"/>${tex}</g>
        <circle cx="128" cy="128" r="${R}" fill="url(#sh)"/></g></svg>`;
  }
  // ---- the Diamond coin: a gem on both sides ("100%" carved on tails). Earned by owning every other coin. ----
  const DIAMOND_KEY = 'coin:diamond';
  const DIAMOND = { CAP: 8 };                                           // the next win can pay up to x8
  const DIAMOND_RULE = `Hot streak: every winning bet in a row raises the next payout by one multiple (×2, ×3, ×4 … up to ×${DIAMOND.CAP}). A loss resets it, and tosses without a bet don't count.`;
  const DIAMOND_RGB = [160, 205, 235];                                  // icy edge
  const DIAMOND_GLOW = '0 0 20px 3px rgba(170,230,255,.5)';

  const spark4 = (x, y, r) => `<path d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z" fill="#fff"/>`;
  function gemSvg(side, bare) {                                         // side: 'heads' or 'tails'; bare: just the gem (small icons)
    const P = { A: [38, 100], E: [98, 100], M: [128, 100], F: [158, 100], D: [218, 100], B: [76, 64], G: [128, 64], C: [180, 64], K: [128, 208] };
    const poly = (keys, fill) => `<polygon points="${keys.map((k) => P[k].join(',')).join(' ')}" fill="${fill}" stroke="#fff" stroke-opacity=".85" stroke-width="1.6" stroke-linejoin="round"/>`;
    const facets = [['A', 'B', 'E', '#c4f0ff'], ['B', 'G', 'M', 'E', '#f6fdff'], ['G', 'C', 'F', 'M', '#d8f5ff'], ['C', 'D', 'F', '#8fd0f0'],
      ['A', 'E', 'K', '#7cc4ea'], ['E', 'M', 'K', '#c2eafc'], ['M', 'F', 'K', '#5aa8dd'], ['F', 'D', 'K', '#3d86c6']]
      .map((f) => poly(f.slice(0, -1), f[f.length - 1])).join('');
    const stroke = (d, w) => `<path d="${d}" fill="none" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
    // "100%" drawn as strokes (so it doesn't depend on any font), carved: a light edge under a dark groove
    const digits = stroke('M5 10L12 3V32', 5) + stroke('M28 2H38A8 8 0 0 1 46 10V24A8 8 0 0 1 38 32H28A8 8 0 0 1 20 24V10A8 8 0 0 1 28 2Z', 5)
      + `<g transform="translate(26 0)">${stroke('M28 2H38A8 8 0 0 1 46 10V24A8 8 0 0 1 38 32H28A8 8 0 0 1 20 24V10A8 8 0 0 1 28 2Z', 5)}</g>`
      + `<g transform="translate(26 0)">${stroke('M92 3L68 31', 5)}<circle cx="71" cy="9" r="4.5" fill="none" stroke-width="5"/><circle cx="90" cy="26" r="4.5" fill="none" stroke-width="5"/></g>`;
    const carved = side === 'tails'
      ? `<g transform="translate(76 106) scale(.98)"><g stroke="#fff" stroke-opacity=".75" transform="translate(1.4 1.6)">${digits}</g><g stroke="#123a5c" stroke-opacity=".92">${digits}</g></g>` : '';
    const gem = `<g transform="translate(0 -8)">${facets}${carved}
      <polygon points="78,66 128,66 100,98 56,98" fill="#fff" opacity=".28"/>
      ${spark4(188, 70, 17)}${spark4(66, 156, 9)}${spark4(204, 156, 7)}${spark4(96, 56, 6)}${spark4(150, 226, 8)}</g>`;
    if (bare) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="20 40 216 190">${gem}</svg>`;
    const r = rng(5); let stars = '';
    for (let n = 0; n < 30; n++) { const a = r() * 6.283, d = 100 + r() * 11; stars += `<circle cx="${(128 + Math.cos(a) * d).toFixed(1)}" cy="${(128 + Math.sin(a) * d).toFixed(1)}" r="${(0.4 + r() * 1.1).toFixed(2)}" fill="#fff" opacity="${(0.4 + r() * 0.6).toFixed(2)}"/>`; }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><defs>
      <radialGradient id="bg" cx=".5" cy=".5" r=".75"><stop offset="0" stop-color="#14507d"/><stop offset="1" stop-color="#04121f"/></radialGradient>
      <radialGradient id="aura" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#bfeaff" stop-opacity=".55"/><stop offset="1" stop-color="#bfeaff" stop-opacity="0"/></radialGradient></defs>
      <rect width="256" height="256" fill="url(#bg)"/>${stars}<circle cx="128" cy="128" r="118" fill="none" stroke="#bfeaff" stroke-opacity=".6" stroke-width="3"/>
      <circle cx="128" cy="128" r="111" fill="none" stroke="#bfeaff" stroke-opacity=".22"/><circle cx="128" cy="128" r="100" fill="url(#aura)"/>${gem}</svg>`;
  }

  const artCache = {};
  const moonFaceUrl = (phase) => artCache['p' + phase] || (artCache['p' + phase] = svgUrl(moonSvg(phase, false)));
  const moonIconUrl = (phase) => artCache['i' + phase] || (artCache['i' + phase] = svgUrl(moonSvg(phase, true)));
  const farSideUrl = () => artCache.far || (artCache.far = svgUrl(moonSvg(null, false)));
  const gemFaceUrl = (side) => artCache['g' + side] || (artCache['g' + side] = svgUrl(gemSvg(side, false)));
  const gemIconUrl = () => artCache.gi || (artCache.gi = svgUrl(gemSvg('heads', true)));

  // ---- face symbols ----
  const SYMBOLS = [['H', 'T'], ['★', '☾'], ['♛', '⚓'], ['🙂', '🙃'], ['☀️', '🌙']];
  const seg = window.Intl && Intl.Segmenter ? new Intl.Segmenter() : null;
  const chars = (s) => (seg ? [...seg.segment(s)].map((x) => x.segment) : [...s]);
  const clip = (s) => chars(s.trim()).slice(0, 3).join('');            // up to 3 characters per face
  const scale = (n) => (n <= 1 ? 1 : n === 2 ? 0.75 : 0.55);            // longer text gets a smaller font

  // coins/manifest.js (generated by scripts/build-backgrounds.mjs) lists the image coins
  let loading = null;
  const manifest = () => loading || (loading = new Promise((done) => {
    if (window.ARCADE_COINS) return done(window.ARCADE_COINS);
    const s = document.createElement('script');
    s.src = 'coins/manifest.js?v=' + Date.now();   // tiny file: always fetch fresh
    s.onload = () => done(window.ARCADE_COINS || []);
    s.onerror = () => done([]);
    document.head.append(s);
  }));
  const loadImg = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

  // Is this a photo of a whole coin (opaque all the way out to its own rim)? If so, report the rim's average colour.
  // Artwork on a transparent background (like the sample sun/moon) is not a photo: the metal shows through it.
  function analyse(img) {
    try {
      const N = 96, cv = document.createElement('canvas');
      cv.width = cv.height = N;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, N, N);
      const d = ctx.getImageData(0, 0, N, N).data;
      let ring = 0, opaque = 0, rim = 0, R = 0, G = 0, B = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const r = Math.hypot(((x + 0.5) / N) * 2 - 1, ((y + 0.5) / N) * 2 - 1), i = (y * N + x) * 4, a = d[i + 3];
        if (r >= 0.78 && r <= 0.88) { ring++; if (a >= 240) opaque++; }
        if (r >= 0.84 && r <= 0.95 && a >= 200) { rim++; R += d[i]; G += d[i + 1]; B += d[i + 2]; }
      }
      return { photo: opaque / ring > 0.9 && rim > 0, rgb: rim ? [R / rim, G / rim, B / rim] : null };
    } catch (e) {
      return { photo: false, rgb: null };            // e.g. opened from file://, where browsers block reading pixels
    }
  }
  // near-square pictures are stretched to fill the circle; anything else is cropped to fit
  const fitOf = (img) => (img.naturalWidth && img.naturalHeight && Math.abs(img.naturalWidth / img.naturalHeight - 1) < 0.1 ? '100% 100%' : 'cover');

  // A radiogroup of buttons with arrow-key navigation. With opts.key, an option can be locked (see Arcade.shop):
  // choosing a locked option asks to buy it, and the arrow keys only move focus onto it.
  function radios(label, items, render, { cz, key = () => null } = {}) {
    const shop = Arcade.shop;
    const el = document.createElement('div');
    el.className = 'bg-grid'; el.setAttribute('role', 'radiogroup'); el.setAttribute('aria-label', label);
    let handler = () => {};
    const unlocked = (it) => { const k = key(it); return !k || shop.isUnlocked(k); };
    const choose = (it) => {
      const k = key(it);
      if (!k || shop.isUnlocked(k)) { handler(it, true); return; }
      shop.request(k, it.label, cz).then((ok) => { if (ok) handler(it, true); });
    };
    const btns = items.map((it, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'bg-opt'; b.title = it.label;
      b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false');
      render(b, it);
      const k = key(it); if (k) shop.badge(b, k, it.label);
      b.onclick = () => choose(it);
      b.onkeydown = (e) => {
        const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!d) return;
        e.preventDefault();
        const j = (i + d + items.length) % items.length;
        btns[j].focus();
        if (unlocked(items[j])) handler(items[j], true);
      };
      el.append(b);
      return b;
    });
    return {
      el, unlocked,
      mark(item) { btns.forEach((b, i) => { const on = items[i] === item; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }); },
      onPick(fn) { handler = fn; },
      refresh() { btns.forEach((b, i) => { const k = key(items[i]); if (k) shop.badge(b, k, items[i].label); }); },   // re-draw locks and prices
    };
  }
  const span = (cls, text) => { const s = document.createElement('span'); s.className = cls; if (text != null) s.textContent = text; return s; };

  function attach(stage, cz, opts = {}) {
    const shop = Arcade.shop, notify = opts.notify || (() => {});
    const coinEl = stage.querySelector('.coin');
    const glyphH = stage.querySelector('.face.front .rim span'), glyphT = stage.querySelector('.face.back .rim span');
    let curMat = MATERIALS[0], photo = null, photoImg = null;           // photo: colours taken from an image coin's own rim
    const note = document.createElement('p');
    note.className = 'cn-note'; note.hidden = true;
    note.textContent = "This coin's picture sets its own colours, so the material is ignored.";

    // material
    const mats = radios('Coin material', MATERIALS, (b, m) => {
      const sw = span('sw'); sw.style.background = m.swatch;
      b.append(sw, span('bg-name', m.label));
    }, { cz, key: (m) => 'mat:' + m.id });
    const matBox = document.createElement('div');
    matBox.append(mats.el, note);
    cz.add('Coin material', matBox);
    function paint() {                                  // material colours first, then an image coin's own colours over them
      Object.entries(curMat.vars).forEach(([k, v]) => stage.style.setProperty(k, v));
      if (photo) Object.entries(photo.vars).forEach(([k, v]) => stage.style.setProperty(k, v));
      note.hidden = !photo;
    }
    function setMaterial(m, save) {
      curMat = m; paint(); mats.mark(m);
      if (save) write(KEY.material, m.id);
    }
    function setPhoto(rgb, img, glow) {
      photoImg = rgb ? img : null;
      if (!rgb) photo = null;
      else {
        const k = (f) => 'rgb(' + rgb.map((v) => Math.min(255, Math.round(v * f))).join(',') + ')';
        photo = {
          vars: { '--cn-1': k(1.6), '--cn-3': k(0.8), '--cn-e1': k(1.25), '--cn-e2': k(0.55), '--cn-eb': k(0.35), '--cn-glow': glow || NO_GLOW },
          sparks: [k(2.6), k(3.4)],
        };
      }
      paint();
    }
    mats.onPick(setMaterial);
    setMaterial(MATERIALS[0], false);
    const restoreMat = () => {                            // the saved metal, if it is unlocked
      const m = MATERIALS.find((x) => x.id === read(KEY.material));
      if (m && m !== curMat && mats.unlocked(m)) setMaterial(m, false);
    };
    restoreMat();
    shop.ready.then(() => { mats.refresh(); restoreMat(); });         // prices and free items come from shop.config.js
    cz.onDestroy(shop.onChange(() => { mats.refresh(); if (!mats.unlocked(curMat)) setMaterial(MATERIALS[0], true); }));

    // faces
    let custom = ['', ''];
    try { const c = JSON.parse(read(KEY.custom)); if (Array.isArray(c) && c.length === 2) custom = [String(c[0]), String(c[1])]; } catch (e) { /* none saved */ }

    const holder = document.createElement('div');
    const row = document.createElement('div'); row.className = 'cn-custom'; row.hidden = true;
    const field = (label, i, ph) => {
      const l = document.createElement('label'), inp = document.createElement('input');
      l.append(label, inp); inp.type = 'text'; inp.placeholder = ph; inp.value = custom[i]; inp.autocomplete = 'off';
      inp.oninput = () => {
        custom[i] = clip(inp.value); write(KEY.custom, JSON.stringify(custom));
        if (current && current.kind === 'custom') showText(custom[0], custom[1]);
      };
      return l;
    };
    row.append(field('Heads', 0, 'H'), field('Tails', 1, 'T'));
    holder.append(row);
    cz.add('Coin faces', holder);

    let faces = null, items = [], current = null;

    // ---- the Lunar coin (earned by reaching 10,000 km) ----
    shop.special(LUNAR_KEY, { label: '???', tag: '10,000 km', hint: LUNAR_HINT });
    let phase = parseInt(read(KEY.moon), 10);
    if (!(phase >= 0 && phase <= 7)) phase = 2;                       // a new player starts two tosses from a full moon
    let lunarOn = false, diamondOn = false;
    const tiles = {};                                                   // the picker tiles of the earn-only coins, by kind
    let streak = parseInt(read(KEY.streak), 10);
    if (!(streak >= 0 && streak < 1000)) streak = 0;

    function makeHud() {                                                // a small pill with an icon, a line of text, and the rule on hover / tap
      const el = document.createElement('button');
      el.type = 'button'; el.className = 'moon-hud'; el.hidden = true;
      const ico = document.createElement('img'), txt = span('moon-txt'), tp = span('moon-tip');
      ico.className = 'moon-ico'; ico.alt = ''; tp.setAttribute('role', 'tooltip');
      el.append(ico, txt, tp);
      el.onclick = () => el.classList.toggle('open');
      stage.append(el);
      return { el, ico, txt, tip: tp };
    }
    const moonHud = makeHud(), streakHud = makeHud();
    const hud = moonHud.el, hudIco = moonHud.ico, hudTxt = moonHud.txt, hudTip = moonHud.tip;

    const tip = document.createElement('p');                           // rule / hint shown while hovering the Lunar tile
    tip.className = 'cn-tip'; holder.append(tip);
    // what each earn-only coin shows: its name, the live art for its tile, and the text for hover (rule once earned, hint before)
    const coinProgress = () => {                                         // how many of the other coins you own
      const keys = items.filter((x) => x.kind === 'img').map((x) => 'coin:' + x.coin).concat([LUNAR_KEY]);
      return items.length ? { have: keys.filter((k) => shop.isUnlocked(k)).length, total: keys.length } : { have: 0, total: 0 };
    };
    const SPECIAL = {
      lunar: { key: LUNAR_KEY, name: 'Lunar Coin', art: () => moonFaceUrl(phase), text: () => (shop.isUnlocked(LUNAR_KEY) ? LUNAR_RULE : LUNAR_HINT) },
      diamond: { key: DIAMOND_KEY, name: 'Diamond Coin', art: () => gemFaceUrl('heads'),
        text: () => (shop.isUnlocked(DIAMOND_KEY) ? DIAMOND_RULE : diamondHint()) },
    };
    const diamondHint = () => { const p = coinProgress(); return `Own every other coin${p.total ? ` (${p.have} of ${p.total} so far)` : ''}: buy all the image coins, and bring back the Lunar Coin.`; };
    shop.special(DIAMOND_KEY, { label: '???', get tag() { const p = coinProgress(); return p.total ? `${p.have}/${p.total}` : 'all coins'; }, get hint() { return diamondHint(); } });
    // hover or focus on a tile shows its text; otherwise the equipped earn-only coin's rule stays visible
    function showTip(kind) { const k = kind || (current && SPECIAL[current.kind] ? current.kind : null); tip.textContent = k ? SPECIAL[k].text() : ''; }

    function renderMoon() {
      const toFull = (MOON.FULL - phase + 8) % 8;
      hudIco.src = moonIconUrl(phase);
      const long = toFull === 0 ? 'Full moon: bonus toss!' : toFull === 1 ? 'Full moon next toss' : `Full moon in ${toFull} tosses`;
      const short = toFull === 0 ? 'Full moon!' : toFull === 1 ? 'Full next' : `Full in ${toFull}`;       // small screens: keep clear of the coin
      hudTxt.innerHTML = `<span class="long">${long}</span><span class="short">${short}</span>`;
      hudTip.textContent = `${MOON.PHASES[phase]}. ${LUNAR_RULE}`;
      hud.setAttribute('aria-label', `${MOON.PHASES[phase]}. ${long}`);
      updateTile('lunar');
    }
    function updateTile(kind) {                                          // a mystery tile until earned, then the coin itself
      const t = tiles[kind]; if (!t) return;
      const got = shop.isUnlocked(SPECIAL[kind].key);
      t.thumb.classList.toggle('mystery', !got);
      t.thumb.replaceChildren();
      if (got) { const im = new Image(); im.src = SPECIAL[kind].art(); im.alt = ''; t.thumb.append(im); } else t.thumb.textContent = '?';
      t.name.textContent = got ? SPECIAL[kind].name : '???';
    }
    const updateTiles = () => Object.keys(tiles).forEach(updateTile);
    function applyLunarArt() {
      stage.style.setProperty('--cn-img-h', `url("${moonFaceUrl(phase)}")`);
      stage.style.setProperty('--cn-img-t', `url("${farSideUrl()}")`);
      stage.style.setProperty('--cn-fit-h', '100% 100%'); stage.style.setProperty('--cn-fit-t', '100% 100%');
      coinEl.classList.add('img', 'photo'); coinEl.classList.remove('sil');
      setPhoto(LUNAR_RGB, null, phase === MOON.FULL ? FULL_GLOW : null);      // the coin glows on a full moon
    }
    function setLunar(on) {
      if (on === lunarOn) return;
      lunarOn = on; hud.hidden = !on; hud.classList.remove('open');
      if (window.Arcade && Arcade.backgrounds) Arcade.backgrounds.setStars(on);   // starfield behind the page
      if (on) renderMoon();
    }
    function renderStreak() {
      const next = Math.min(2 + streak, DIAMOND.CAP);
      streakHud.ico.src = gemIconUrl();
      streakHud.txt.innerHTML = `<span class="long">Streak ${streak} · next win ×${next}</span><span class="short">×${next} next</span>`;
      streakHud.tip.textContent = DIAMOND_RULE;
      streakHud.el.setAttribute('aria-label', `Win streak ${streak}. Next win pays ×${next}.`);
    }
    function applyDiamondArt() {
      stage.style.setProperty('--cn-img-h', `url("${gemFaceUrl('heads')}")`);
      stage.style.setProperty('--cn-img-t', `url("${gemFaceUrl('tails')}")`);
      stage.style.setProperty('--cn-fit-h', '100% 100%'); stage.style.setProperty('--cn-fit-t', '100% 100%');
      coinEl.classList.add('img', 'photo'); coinEl.classList.remove('sil');
      setPhoto(DIAMOND_RGB, null, DIAMOND_GLOW);
    }
    function setDiamond(on) {
      if (on === diamondOn) return;
      diamondOn = on; streakHud.el.hidden = !on; streakHud.el.classList.remove('open');
      coinEl.classList.toggle('holo', on);                               // the holographic foil + glints (CSS)
      if (on) renderStreak();
    }
    // the foil sweep and the glints live on each face and are shown only while the Diamond coin is equipped
    stage.querySelectorAll('.face').forEach((f) => f.insertAdjacentHTML('beforeend', '<i class="foil"></i><i class="glint g1"></i><i class="glint g2"></i><i class="glint g3"></i><i class="glint g4"></i><i class="glint g5"></i>'));
    const diamond = {
      CAP: DIAMOND.CAP,
      get active() { return diamondOn; },
      get streak() { return streak; },
      win() { streak++; write(KEY.streak, String(streak)); renderStreak(); },     // a winning bet
      lose() { streak = 0; write(KEY.streak, String(streak)); renderStreak(); },  // a losing bet
    };
    // all other coins owned: the Diamond coin is yours
    function checkDiamond() {
      const p = coinProgress();
      if (shop.isUnlocked(DIAMOND_KEY) || !p.total || p.have < p.total) return;
      if (shop.award(DIAMOND_KEY)) notify('You unlocked the Diamond Coin', 'You own every coin.', { label: 'Equip now', run: () => equipSpecial('diamond') });
    }

    // what the game reads: is the Lunar coin in play, and which phase is the next toss?
    const moon = {
      FULL: MOON.FULL, MULT: MOON.MULT, BONUS_CAP: MOON.BONUS_CAP,
      get active() { return lunarOn; },
      get phase() { return phase; },
      advance() {                                                      // call once after every landed toss
        phase = (phase + 1) % 8; write(KEY.moon, String(phase));
        if (lunarOn) applyLunarArt();
        renderMoon();
      },
    };
    cz.onDestroy(() => { hud.remove(); streakHud.el.remove(); if (window.Arcade && Arcade.backgrounds) Arcade.backgrounds.setStars(false); });
    function glyph(el, text) { el.textContent = text; el.style.setProperty('--cn-gk', scale(chars(text).length)); }
    function showText(h, t) { coinEl.classList.remove('img', 'photo', 'sil'); setPhoto(null); glyph(glyphH, h || 'H'); glyph(glyphT, t || 'T'); }

    function setFaces(item, save) {
      current = item; faces.mark(item); row.hidden = item.kind !== 'custom';
      if (save) write(KEY.faces, item.id);
      if (item.kind !== 'lunar') setLunar(false);
      if (item.kind !== 'diamond') setDiamond(false);
      showTip(null);
      if (item.kind === 'lunar') { setLunar(true); applyLunarArt(); }
      else if (item.kind === 'diamond') { setDiamond(true); applyDiamondArt(); }
      else if (item.kind === 'sym') showText(item.h, item.t);
      else if (item.kind === 'custom') showText(custom[0], custom[1]);
      else {                                           // image coin: preload both faces, then swap
        Promise.all([loadImg(item.heads), loadImg(item.tails)]).then(([ih, it]) => {
          if (current !== item) return;
          const a = analyse(ih), b = analyse(it), whole = a.photo && b.photo && a.rgb && b.rgb;
          stage.style.setProperty('--cn-img-h', `url("${item.heads}")`);
          stage.style.setProperty('--cn-img-t', `url("${item.tails}")`);
          stage.style.setProperty('--cn-fit-h', fitOf(ih));
          stage.style.setProperty('--cn-fit-t', fitOf(it));
          coinEl.classList.add('img');
          coinEl.classList.toggle('photo', !!whole);     // whole-coin photo: no metal frame, edge colour from the picture
          setPhoto(whole ? a.rgb.map((v, i) => (v + b.rgb[i]) / 2) : null, ih);
          refreshSil();
        }).catch(() => { if (current === item) setFaces(items[0], false); });
      }
    }

    Promise.all([manifest(), shop.ready]).then(([coins]) => {
      items = SYMBOLS.map(([h, t], i) => ({ id: 'sym:' + i, kind: 'sym', h, t, label: h + ' / ' + t }))
        .concat([{ id: 'custom', kind: 'custom', label: 'Custom' }])
        .concat(coins.map((c) => ({
          id: 'img:' + c.id, kind: 'img', coin: c.id, label: pretty(c.id), price: c.price,
          heads: 'coins/' + encodeURIComponent(c.heads), tails: 'coins/' + encodeURIComponent(c.tails),
        })))
        .concat(Object.keys(SPECIAL).map((kind) => ({ id: kind, kind, get label() { return shop.isUnlocked(SPECIAL[kind].key) ? SPECIAL[kind].name : '???'; } })));
      items.forEach((it) => { if (it.kind === 'img') shop.hint('coin:' + it.coin, it.price); });
      faces = radios('Coin faces', items, (b, it) => {
        const thumb = span('face-thumb');
        if (it.kind === 'sym') thumb.textContent = it.h + ' ' + it.t;
        else if (it.kind === 'custom') thumb.textContent = '✎';
        else if (SPECIAL[it.kind]) { tiles[it.kind] = { thumb, name: null, btn: b }; }
        else for (const src of [it.heads, it.tails]) { const im = new Image(); im.src = src; im.alt = ''; im.loading = 'lazy'; im.decoding = 'async'; thumb.append(im); }
        const nameEl = span('bg-name', it.label);
        b.append(thumb, nameEl);
        if (SPECIAL[it.kind]) { tiles[it.kind].name = nameEl; updateTile(it.kind); }
      }, { cz, key: (it) => (it.kind === 'img' ? 'coin:' + it.coin : SPECIAL[it.kind] ? SPECIAL[it.kind].key : null) });   // image coins are for sale; the Lunar coin is earned
      faces.onPick(setFaces);
      holder.prepend(faces.el);
      Object.keys(tiles).forEach((kind) => {                                        // hover / focus shows the rule (or the hint while locked)
        const tb = tiles[kind].btn;
        tb.addEventListener('mouseenter', () => showTip(kind)); tb.addEventListener('focus', () => showTip(kind));
        tb.addEventListener('mouseleave', () => showTip(null)); tb.addEventListener('blur', () => showTip(null));
      });
      checkDiamond();
      setFaces(items[0], false);
      const it = items.find((x) => x.id === read(KEY.faces));                       // the saved coin, if it is unlocked
      if (it && it !== current && faces.unlocked(it)) setFaces(it, false);
      cz.onDestroy(shop.onChange(() => { checkDiamond(); faces.refresh(); updateTiles(); showTip(null); if (!faces.unlocked(current)) setFaces(items[0], true); }));
    });

    function equipSpecial(kind) {                                                    // used by the "you brought back / unlocked" banners
      const it = items.find((x) => x.kind === kind);
      if (!it || !shop.isUnlocked(SPECIAL[kind].key)) return false;
      setFaces(it, true); return true;
    }

    // ---- shape: size, thickness, edge style ----
    const DEFAULT = { size: 1, thick: 1, edge: 'smooth' };
    const EDGES = [{ id: 'smooth', label: 'Smooth' }, { id: 'reeded', label: 'Reeded' }, { id: 'coarse', label: 'Coarse' }, { id: 'banded', label: 'Banded' }, { id: 'gear', label: 'Gear' }, { id: 'cap', label: 'Bottle cap' }];
    const num = (k, d, lo, hi) => { const v = parseFloat(read(k)); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
    const shape = {
      size: num(KEY.size, DEFAULT.size, 0.4, 1.5),
      thick: num(KEY.thick, DEFAULT.thick, 0.4, 3),
      edge: (EDGES.find((e) => e.id === read(KEY.edge)) || EDGES[0]).id,
    };

    // Gear and Bottle cap: the toothed / fluted outline is drawn as thin SVG plates stacked through the coin's
    // thickness, behind a slightly smaller face. They are plain pre-drawn textures (no clip-path or mask), so
    // they are cheap to spin, and they look right from both sides.
    const GEAR_TEETH = 16, CAP_FLUTES = 21;
    const pt = (a, r) => `${(50 + Math.cos(a) * r * 100).toFixed(2)},${(50 + Math.sin(a) * r * 100).toFixed(2)}`;
    function gearPath() {                                 // square-ish teeth between a root and a tip radius
      const pts = [];
      for (let i = 0; i < GEAR_TEETH; i++) {
        for (const [f, r] of [[0, 0.42], [0.1, 0.5], [0.4, 0.5], [0.5, 0.42]]) pts.push(pt(((i + f) / GEAR_TEETH) * 2 * Math.PI - Math.PI / 2, r));
      }
      return 'M' + pts.join('L') + 'Z';
    }
    function capPath() {                                  // 21 rounded pleats, like a crown cap's crimped skirt
      const pts = [];
      for (let i = 0; i < CAP_FLUTES; i++) {
        for (let j = 0; j < 10; j++) {
          const u = j / 10, r = 0.465 + 0.035 * Math.sqrt(1 - (2 * u - 1) ** 2);
          pts.push(pt(((i + u) / CAP_FLUTES) * 2 * Math.PI - Math.PI / 2, r));
        }
      }
      return 'M' + pts.join('L') + 'Z';
    }
    const PATHS = { gear: gearPath(), cap: capPath() };
    function plateMarkup(kind, detail) {
      let m = `<path d="${PATHS[kind]}" style="fill:var(--cn-e1);stroke:var(--cn-eb);stroke-width:.6;stroke-linejoin:round"/>`;
      if (detail && kind === 'cap') {                     // pleat shading: a dark crease and a light ridge per flute
        for (let i = 0; i < CAP_FLUTES; i++) {
          const v = (i / CAP_FLUTES) * 2 * Math.PI - Math.PI / 2, k = ((i + 0.5) / CAP_FLUTES) * 2 * Math.PI - Math.PI / 2;
          m += `<path d="M${pt(v, 0.4)}L${pt(v, 0.465)}" style="stroke:var(--cn-eb);stroke-width:.7;opacity:.55;fill:none"/>`;
          m += `<path d="M${pt(k, 0.4)}L${pt(k, 0.497)}" style="stroke:var(--cn-1);stroke-width:1.5;stroke-linecap:round;opacity:.45;fill:none"/>`;
        }
      }
      if (detail) m += `<circle cx="50" cy="50" r="${kind === 'cap' ? 39.5 : 42}" style="fill:none;stroke:var(--cn-eb);stroke-width:.6;opacity:.5"/>`;
      return m;
    }

    // Whole-coin photos (like a bottle-cap picture) have their own outline, so the side of the coin is the picture's
    // silhouette, stacked: each disc becomes a flat texture painted in the edge colour (with the edge pattern).
    function silhouette(img, c1, c2, pattern) {
      try {
        const N = 256, cv = document.createElement('canvas');
        cv.width = cv.height = N;
        const ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0, N, N);
        ctx.globalCompositeOperation = 'source-in';       // keep only the picture's opaque shape
        const g = ctx.createLinearGradient(0, 0, 0, N);
        g.addColorStop(0, c1); g.addColorStop(1, c2);
        ctx.fillStyle = g; ctx.fillRect(0, 0, N, N);
        if (pattern && ctx.createConicGradient) {
          const n = { reeded: 60, coarse: 20, cap: 21 }[pattern], cg = ctx.createConicGradient(0, N / 2, N / 2);
          for (let i = 0; i < n; i++) {
            if (pattern === 'cap') { cg.addColorStop(i / n, 'rgba(0,0,0,.5)'); cg.addColorStop((i + 0.5) / n, 'rgba(255,255,255,.18)'); }
            else {
              cg.addColorStop(i / n, 'rgba(0,0,0,.45)'); cg.addColorStop((i + 0.5) / n - 1e-4, 'rgba(0,0,0,.45)');
              cg.addColorStop((i + 0.5) / n, 'rgba(0,0,0,0)'); cg.addColorStop((i + 1) / n - 1e-4, 'rgba(0,0,0,0)');
            }
          }
          cg.addColorStop(1, pattern === 'cap' ? 'rgba(0,0,0,.5)' : 'rgba(0,0,0,0)');
          ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = cg; ctx.fillRect(0, 0, N, N);
        }
        return cv.toDataURL('image/png');
      } catch (e) { return null; }                        // e.g. opened from file://: fall back to round discs
    }
    function refreshSil() {
      let url = null, mid = null;
      if (photo && photoImg) {
        const pattern = { reeded: 'reeded', coarse: 'coarse', cap: 'cap' }[shape.edge] || null;
        url = silhouette(photoImg, photo.vars['--cn-e1'], photo.vars['--cn-e2'], pattern);
        mid = shape.edge === 'banded' ? silhouette(photoImg, photo.vars['--cn-1'], photo.vars['--cn-3'], null) : url;
      }
      if (url) { stage.style.setProperty('--cn-sil', `url("${url}")`); stage.style.setProperty('--cn-sil-mid', `url("${mid}")`); }
      coinEl.classList.toggle('sil', !!url);
    }

    // The coin's side is a stack of discs; thicker coins get more discs so there are no visible gaps.
    const HALF = 0.047;
    function buildEdges() {
      const n = Math.max(8, Math.min(36, Math.round(14 * shape.thick)));
      coinEl.querySelectorAll('.edge, .crown').forEach((e) => e.remove());
      const frag = document.createDocumentFragment();
      for (let i = 0; i < n; i++) {
        const k = -HALF + (2 * HALF * i) / (n - 1), e = document.createElement('i');
        e.className = 'edge' + (Math.abs(k) < HALF / 3 ? ' mid' : '');   // middle discs: the "band" in Banded
        e.style.setProperty('--k', k.toFixed(4));
        frag.append(e);
      }
      if (shape.edge === 'gear' || shape.edge === 'cap') {                // toothed plates through the thickness
        const m = Math.max(4, Math.min(16, Math.round(7 * shape.thick)));
        for (let i = 0; i < m; i++) {
          const k = -HALF + (2 * HALF * i) / (m - 1), e = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          e.setAttribute('class', 'crown'); e.setAttribute('viewBox', '0 0 100 100'); e.setAttribute('aria-hidden', 'true');
          e.style.setProperty('--k', k.toFixed(4));
          e.innerHTML = plateMarkup(shape.edge, i === 0 || i === m - 1);  // detail only on the two outer plates
          frag.append(e);
        }
      }
      coinEl.prepend(frag);
    }
    let edgeRaf = 0;
    const rebuildSoon = () => { cancelAnimationFrame(edgeRaf); edgeRaf = requestAnimationFrame(buildEdges); };
    const resized = () => stage.dispatchEvent(new Event('coinresize'));    // the game re-fits the coin

    const slider = (label, min, max, step, fmt, key, onInput) => {
      const l = document.createElement('label'), out = document.createElement('output'), inp = document.createElement('input');
      l.className = 'cn-slider'; inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step;
      const show = () => { out.textContent = fmt(+inp.value); };
      inp.oninput = () => { show(); write(key, inp.value); onInput(+inp.value); };
      l.append(span('', label), out, inp);
      return { el: l, set(v) { inp.value = v; show(); } };
    };
    const sizeCtl = slider('Size', 0.4, 1.5, 0.05, (v) => Math.round(v * 100) + '%', KEY.size, (v) => { shape.size = v; resized(); });
    const thickCtl = slider('Thickness', 0.4, 3, 0.1, (v) => v.toFixed(1) + '×', KEY.thick, (v) => {
      shape.thick = v; stage.style.setProperty('--cn-th', v); rebuildSoon();
    });
    const edgeCtl = radios('Edge style', EDGES, (b, e) => { const t = span('edge-thumb'); t.dataset.edge = e.id; b.append(t, span('bg-name', e.label)); });
    function setEdge(e, save) {
      EDGES.forEach((x) => coinEl.classList.remove('edge-' + x.id));
      if (e.id !== 'smooth') coinEl.classList.add('edge-' + e.id);
      shape.edge = e.id; edgeCtl.mark(e);
      buildEdges(); refreshSil();
      if (save) write(KEY.edge, e.id);
    }
    edgeCtl.onPick(setEdge);

    const reset = document.createElement('button');
    reset.type = 'button'; reset.className = 'cn-reset'; reset.textContent = 'Reset shape';
    reset.onclick = () => {
      Object.assign(shape, DEFAULT);
      sizeCtl.set(shape.size); thickCtl.set(shape.thick);
      [KEY.size, KEY.thick].forEach((k) => write(k, ''));
      stage.style.setProperty('--cn-th', shape.thick); buildEdges(); setEdge(EDGES[0], true); resized();
    };

    const box = document.createElement('div');
    box.append(sizeCtl.el, thickCtl.el, edgeCtl.el, reset);
    cz.add('Coin shape', box);
    sizeCtl.set(shape.size); thickCtl.set(shape.thick);
    stage.style.setProperty('--cn-th', shape.thick);
    buildEdges();
    setEdge(EDGES.find((e) => e.id === shape.edge), false);
    resized();

    // ---- effects ----
    let trail = read(KEY.trail) !== '0';                // on unless the visitor switched it off
    const sw = document.createElement('label'), cb = document.createElement('input');
    sw.className = 'switch'; cb.type = 'checkbox'; cb.setAttribute('role', 'switch'); cb.checked = trail;
    const knob = span('knob'); knob.setAttribute('aria-hidden', 'true');
    sw.append(cb, knob, 'Trail');
    cb.onchange = () => { trail = cb.checked; write(KEY.trail, trail ? '1' : '0'); };
    cz.add('Coin effects', sw);

    return { get sparks() { return photo ? photo.sparks : curMat.sparks; }, get sizeScale() { return shape.size; }, get trail() { return trail; }, moon, diamond, equipLunar: () => equipSpecial('lunar'), equipDiamond: () => equipSpecial('diamond') };
  }

  return { attach, MOON, art: { moonFaceUrl, moonIconUrl, farSideUrl, gemFaceUrl, gemIconUrl } };
})();
