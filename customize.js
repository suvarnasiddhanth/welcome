/* Wallet, shop, Customize panel and the background picker.
   Arcade.wallet                  -> the player's Gold (saved in the browser)
   Arcade.shop                    -> what is locked, what it costs, what is unlocked (prices: shop.config.js)
   Arcade.customize(stage)        -> adds a "Customize" button to a game's stage; returns { add, confirm, onDestroy, destroy }
   Arcade.backgrounds.attach(...) -> adds a Background section listing every image in /backgrounds */
const arcadeStorage = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked: it just won't persist */ } },
};

Arcade.wallet = (() => {
  const KEY = 'arcade.coin.gold', START = 10;
  const n = parseInt(arcadeStorage.get(KEY), 10);
  let balance = Number.isFinite(n) && n >= 0 ? n : START;
  const subs = new Set();
  const wallet = {
    START,
    get: () => balance,
    set(v) { balance = Math.max(0, Math.floor(v)); arcadeStorage.set(KEY, String(balance)); subs.forEach((f) => f(balance)); },
    spend(v) { if (v > balance) return false; wallet.set(balance - v); return true; },
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },   // returns an unsubscribe function
  };
  return wallet;
})();

Arcade.shop = (() => {
  const KEY = 'arcade.unlocked';
  // Keys: bg:<file name>, coin:<coin name>, mat:<metal id>. Anything not priced in shop.config.js costs this much:
  const DEFAULT_PRICE = { bg: 20, coin: 30, mat: 25 };
  const ALWAYS_FREE = new Set(['bg:default', 'mat:gold']);          // what every player starts with
  let cfg = { free: [], price: {} };
  const hints = {};                                                 // prices written in file names, e.g. Journey.price-40.png
  const owned = new Set();
  const subs = new Set();
  const emit = () => subs.forEach((f) => f());
  const save = () => arcadeStorage.set(KEY, JSON.stringify([...owned]));

  // Players who were here before the shop existed keep whatever they were already using.
  function grandfather() {
    const bg = arcadeStorage.get('arcade.background'), mat = arcadeStorage.get('arcade.coin.material'), faces = arcadeStorage.get('arcade.coin.faces');
    if (bg && bg !== 'default') owned.add('bg:' + bg);
    if (mat) owned.add('mat:' + mat);
    if (faces && faces.startsWith('img:')) owned.add('coin:' + faces.slice(4));
    save();
  }
  try {
    const list = JSON.parse(arcadeStorage.get(KEY));
    if (Array.isArray(list)) list.forEach((k) => owned.add(k)); else grandfather();
  } catch (e) { grandfather(); }

  // shop.config.js (optional) sets prices and which items start free
  const ready = new Promise((done) => {
    const s = document.createElement('script');
    s.src = 'shop.config.js?v=' + Date.now();
    s.onload = () => { const c = window.ARCADE_SHOP || {}; cfg = { free: c.free || [], price: c.price || {} }; done(); };
    s.onerror = () => done();
    document.head.append(s);
  });

  const price = (key) => {
    if (ALWAYS_FREE.has(key) || cfg.free.includes(key)) return 0;
    // shop.config.js beats a price in the file name, which beats the default for that kind of item
    for (const p of [cfg.price[key], hints[key]]) if (Number.isFinite(p) && p >= 0) return Math.floor(p);
    return DEFAULT_PRICE[key.split(':')[0]] ?? 25;
  };
  const isUnlocked = (key) => price(key) === 0 || owned.has(key);

  const LOCK_ICON = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><rect x="1.5" y="5.5" width="9" height="6" rx="1.2" fill="currentColor"/><path d="M3.5 5.5V4a2.5 2.5 0 015 0v1.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
  // Show (or remove) the lock and price on an option button.
  function badge(btn, key, label) {
    const locked = !isUnlocked(key);
    let tag = btn.querySelector('.lock');
    btn.classList.toggle('locked', locked);
    btn.title = locked ? `${label}: ${price(key)} Gold to unlock` : label;
    if (!locked) { if (tag) tag.remove(); return; }
    if (!tag) { tag = document.createElement('span'); tag.className = 'lock'; btn.append(tag); }
    tag.innerHTML = `${LOCK_ICON}<i class="gold-coin" aria-hidden="true"></i>${price(key)}`;
  }

  // Ask to buy an item (the panel shows a confirmation); resolves true once it is bought and unlocked.
  async function request(key, label, cz) {
    if (isUnlocked(key)) return true;
    const cost = price(key);
    const yes = await cz.confirm({ message: `Unlock ${label}?`, price: cost, have: Arcade.wallet.get() });
    if (!yes || !Arcade.wallet.spend(cost)) return false;
    owned.add(key); save(); emit();
    return true;
  }
  function lockAll() { owned.clear(); save(); emit(); }

  const hint = (key, p) => { if (Number.isFinite(p)) hints[key] = p; };
  return { ready, price, hint, isUnlocked, badge, request, lockAll, onChange(fn) { subs.add(fn); return () => subs.delete(fn); } };
})();

Arcade.customize = function (stage) {
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'cz-btn'; btn.textContent = '🎨 Customize';
  btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false');
  const panel = document.createElement('div');
  panel.className = 'cz-panel'; panel.hidden = true;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Customize');

  const head = document.createElement('div'), title = document.createElement('strong'), wal = document.createElement('span');
  head.className = 'cz-head'; title.textContent = 'Customize'; wal.className = 'cz-wallet';
  const walNum = document.createElement('b');
  wal.append(Object.assign(document.createElement('i'), { className: 'gold-coin' }), walNum, ' Gold');
  const showBalance = (n) => { walNum.textContent = n.toLocaleString(); };
  showBalance(Arcade.wallet.get());
  const offWallet = Arcade.wallet.onChange(showBalance);
  head.append(title, wal); panel.append(head);
  stage.append(btn, panel);

  // One confirmation at a time, shown at the bottom of the panel.
  let pending = null;
  function closeConfirm(result) {
    if (!pending) return;
    const p = pending; pending = null; p.bar.remove(); p.resolve(result);
  }
  function confirm({ message, detail, price, have, okLabel = 'Unlock' }) {
    closeConfirm(false);
    return new Promise((resolve) => {
      const bar = document.createElement('div'), msg = document.createElement('p'), sub = document.createElement('p'), acts = document.createElement('div');
      const ok = document.createElement('button'), cancel = document.createElement('button');
      const can = price == null || have >= price;
      bar.className = 'cz-confirm'; msg.className = 'cz-msg'; sub.className = 'cz-sub'; acts.className = 'cz-actions';
      msg.textContent = message;
      sub.textContent = price == null ? (detail || '')
        : `${price.toLocaleString()} Gold · you have ${have.toLocaleString()}` + (can ? '' : ` · need ${(price - have).toLocaleString()} more`);
      ok.type = cancel.type = 'button'; ok.className = 'cz-ok'; cancel.className = 'cz-cancel';
      ok.textContent = okLabel; cancel.textContent = 'Cancel'; ok.disabled = !can;
      ok.onclick = () => closeConfirm(true); cancel.onclick = () => closeConfirm(false);
      acts.append(ok, cancel); bar.append(msg, sub, acts); panel.append(bar);
      pending = { bar, resolve };
      (can ? ok : cancel).focus(); bar.scrollIntoView({ block: 'nearest' });
    });
  }

  const open = (on) => {
    if (!on) closeConfirm(false);
    panel.hidden = !on; btn.setAttribute('aria-expanded', String(on));
    if (on) { const t = panel.querySelector('[aria-checked="true"]') || panel.querySelector('button'); if (t) t.focus(); }
  };
  btn.onclick = () => open(panel.hidden);
  const away = (e) => { if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) open(false); };
  const esc = (e) => {
    if (e.key !== 'Escape' || panel.hidden) return;
    if (pending) { closeConfirm(false); return; }               // Escape backs out of a purchase first, then closes the panel
    open(false); btn.focus();
  };
  document.addEventListener('pointerdown', away);
  document.addEventListener('keydown', esc);

  const onDestroy = [];
  return {
    add(heading, node) {
      const sec = document.createElement('section'), h = document.createElement('h3');
      h.textContent = heading; sec.append(h, node); panel.append(sec);
    },
    confirm,
    onDestroy(fn) { onDestroy.push(fn); },              // run when the game is closed (remove page-level extras)
    destroy() {
      document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc);
      offWallet(); closeConfirm(false);
      onDestroy.forEach((fn) => fn());
    },
  };
};

Arcade.backgrounds = (() => {
  const KEY = 'arcade.background';
  const read = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  const write = (v) => { try { localStorage.setItem(KEY, v); } catch (e) { /* storage blocked: choice just won't persist */ } };
  // "reaching-hands.png" -> "Reaching Hands"
  const pretty = (f) => f.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  // backgrounds/manifest.js (generated by scripts/build-backgrounds.mjs) lists the image files
  let loading = null;
  const manifest = () => loading || (loading = new Promise((done) => {
    if (window.ARCADE_BACKGROUNDS) return done(window.ARCADE_BACKGROUNDS);
    const s = document.createElement('script');
    s.src = 'backgrounds/manifest.js?v=' + Date.now();   // tiny file: always fetch fresh
    s.onload = () => done(window.ARCADE_BACKGROUNDS || []);
    s.onerror = () => done([]);                      // no manifest: only the default is offered
    document.head.append(s);
  }));

  // A blurred copy of the chosen background fills the whole page, behind everything.
  // Two layers cross-fade when the choice changes; "Default" fades it out.
  function pageBackdrop() {
    const wrap = document.createElement('div');
    wrap.className = 'page-bg'; wrap.setAttribute('aria-hidden', 'true');
    const layers = [0, 1].map(() => { const d = document.createElement('div'); d.className = 'page-bg-layer'; wrap.append(d); return d; });
    document.body.prepend(wrap);
    let cur = 0, showing = false;
    return {
      show(src) {
        if (!src) { layers[cur].classList.remove('on'); showing = false; return; }
        const next = showing ? 1 - cur : cur;
        layers[next].style.backgroundImage = `url("${src}")`;
        layers[next].classList.add('on');
        if (next !== cur) layers[cur].classList.remove('on');
        cur = next; showing = true;
      },
      remove() { wrap.remove(); },
    };
  }

  function attach(stage, customize) {
    const shop = Arcade.shop, keyOf = (item) => 'bg:' + item.id;
    const backdrop = pageBackdrop();
    customize.onDestroy(() => backdrop.remove());
    const group = document.createElement('div');
    group.className = 'bg-grid'; group.setAttribute('role', 'radiogroup'); group.setAttribute('aria-label', 'Background');
    customize.add('Background', group);

    let items = [], buttons = [], current = null;

    function select(item, save) {
      current = item;
      buttons.forEach((b, i) => { const on = items[i] === item; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
      if (save) write(item.id);
      if (!item.src) { stage.classList.remove('has-bg'); stage.style.removeProperty('--stage-bg'); backdrop.show(null); return; }
      const img = new Image();                       // preload so the old background stays until the new one is ready
      img.onload = () => { if (current === item) { stage.style.setProperty('--stage-bg', `url("${item.src}")`); stage.classList.add('has-bg'); backdrop.show(item.src); } };
      img.onerror = () => { if (current === item) select(items[0], false); };
      img.src = item.src;
    }

    // locked options ask to be bought; unlocked ones are simply chosen
    function choose(item) {
      if (shop.isUnlocked(keyOf(item))) { select(item, true); return; }
      shop.request(keyOf(item), item.label, customize).then((ok) => { if (ok) select(item, true); });
    }
    function restore() {                             // the saved choice, if it is (still) unlocked
      const item = items.find((it) => it.id === read());
      if (item && item !== current && shop.isUnlocked(keyOf(item))) select(item, false);
    }
    function refresh() {
      buttons.forEach((b, i) => shop.badge(b, keyOf(items[i]), items[i].label));
      if (current && !shop.isUnlocked(keyOf(current))) select(items[0], true);      // e.g. after a progress reset
    }

    Promise.all([manifest(), shop.ready]).then(([files]) => {
      const entries = files.map((f) => (typeof f === 'string' ? { file: f, id: f } : f));
      items = [{ id: 'default', label: 'Default' }]
        .concat(entries.map((e) => ({ id: e.id, label: pretty(e.id), src: 'backgrounds/' + encodeURIComponent(e.file), price: e.price })));
      items.forEach((item) => shop.hint(keyOf(item), item.price));
      buttons = items.map((item, i) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'bg-opt';
        b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false');
        const thumb = document.createElement('span'); thumb.className = 'bg-thumb';
        if (item.src) { const im = new Image(); im.src = item.src; im.alt = ''; im.loading = 'lazy'; im.decoding = 'async'; thumb.append(im); }
        const name = document.createElement('span'); name.className = 'bg-name'; name.textContent = item.label;
        b.append(thumb, name);
        shop.badge(b, keyOf(item), item.label);
        b.onclick = () => choose(item);
        b.onkeydown = (e) => {                       // arrow keys move through the options (and pick them if unlocked)
          const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
          if (!d) return;
          e.preventDefault();
          const j = (i + d + items.length) % items.length;
          buttons[j].focus();
          if (shop.isUnlocked(keyOf(items[j]))) select(items[j], true);
        };
        group.append(b);
        return b;
      });
      select(items[0], false);
      restore();
      customize.onDestroy(shop.onChange(refresh));
    });
  }

  return { attach };
})();
